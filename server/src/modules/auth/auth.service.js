'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const AppError = require('../../utils/AppError');
const { BCRYPT_SALT_ROUNDS } = require('../../config/env');
const { TOKEN_TYPE, normalizeRoleAndGroups } = require('../../config/constants');
const {
  signAccessToken,
  generateRefreshToken,
  hashToken,
  refreshTokenExpiryDate,
} = require('../../utils/tokens');
const RefreshToken = require('./auth.model');
const User = require('../users/users.model');
const Guest = require('../guests/guests.model');
const { presentStaffUser, findStaffByIdentifier } = require('../users/users.service');
const { presentGuest } = require('../guests/guests.service');

// A real bcrypt hash keeps failed-login timing close to a successful check,
// reducing account enumeration through response timing.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), BCRYPT_SALT_ROUNDS);

const INVALID_CREDENTIALS = 'Invalid email/username or password.';

const typeToModel = (type) => (type === TOKEN_TYPE.GUEST ? Guest : User);
const typeToRefreshUserType = (type) => (type === TOKEN_TYPE.GUEST ? 'Guest' : 'User');

const presentAccount = (type, account) =>
  (type === TOKEN_TYPE.GUEST ? presentGuest(account) : presentStaffUser(account));

/**
 * issueSession – creates an access token plus a rotating refresh token.
 * The raw refresh token is returned to the controller for the httpOnly cookie
 * and is never serialised into a response body.
 */
const issueSession = async ({ account, type, ip, userAgent, family }) => {
  const accessToken = signAccessToken({
    id: account._id,
    role: type === TOKEN_TYPE.GUEST ? 'guest' : normalizeRoleAndGroups(account).role,
    type,
    tokenVersion: account.tokenVersion || 0,
  });

  const rawRefreshToken = generateRefreshToken();
  const expiresAt = refreshTokenExpiryDate();

  await RefreshToken.create({
    tokenHash: hashToken(rawRefreshToken),
    userId: account._id,
    userType: typeToRefreshUserType(type),
    family: family || crypto.randomUUID(),
    expiresAt,
    createdByIp: ip || null,
    userAgent: userAgent || null,
  });

  return { accessToken, refreshToken: rawRefreshToken, refreshExpiresAt: expiresAt };
};

const revokeFamily = (family) =>
  RefreshToken.updateMany(
    { family, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

const revokeAllForAccount = (accountId) =>
  RefreshToken.updateMany(
    { userId: accountId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

const completeLogin = async (account, type, { ip, userAgent }) => {
  account.lastLogin = new Date();
  await account.save({ validateBeforeSave: false });

  const session = await issueSession({ account, type, ip, userAgent });

  return {
    user: presentAccount(type, account),
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    refreshExpiresAt: session.refreshExpiresAt,
  };
};

/**
 * loginStaff – email or username + password.
 */
const loginStaff = async ({ identifier, password, ip, userAgent }) => {
  const user = await findStaffByIdentifier(identifier);

  if (!user) {
    await bcrypt.compare(String(password || ''), DUMMY_PASSWORD_HASH);
    throw new AppError(INVALID_CREDENTIALS, 401);
  }

  const matches = await user.verifyPassword(password);
  if (!matches) {
    await bcrypt.compare(String(password || ''), DUMMY_PASSWORD_HASH);
    throw new AppError(INVALID_CREDENTIALS, 401);
  }

  if (user.isActive === false) {
    throw new AppError('This account has been deactivated. Contact an administrator.', 403);
  }

  return completeLogin(user, TOKEN_TYPE.STAFF, { ip, userAgent });
};

/**
 * loginGuest – guest portal sign-in.
 */
const loginGuest = async ({ identifier, password, ip, userAgent }) => {
  const normalized = String(identifier || '').trim().toLowerCase();
  const guest = await Guest.findOne({ $or: [{ email: normalized }, { username: normalized }] })
    .select('+passwordHash +tokenVersion');

  if (!guest || !guest.passwordHash) {
    await bcrypt.compare(String(password || ''), DUMMY_PASSWORD_HASH);
    throw new AppError(INVALID_CREDENTIALS, 401);
  }

  const matches = await guest.verifyPassword(password);
  if (!matches) {
    await bcrypt.compare(String(password || ''), DUMMY_PASSWORD_HASH);
    throw new AppError(INVALID_CREDENTIALS, 401);
  }

  if (guest.isActive === false) {
    throw new AppError('This guest account has been deactivated. Contact the hotel.', 403);
  }

  return completeLogin(guest, TOKEN_TYPE.GUEST, { ip, userAgent });
};

/**
 * registerGuest – creates a guest profile with portal credentials and signs
 * the new guest in. Email addresses are unique across staff and guests.
 */
const registerGuest = async ({ payload, ip, userAgent }) => {
  const email = String(payload.email).trim().toLowerCase();
  const username = payload.username ? String(payload.username).trim().toLowerCase() : null;

  const [staffWithEmail, guestWithEmail] = await Promise.all([
    User.exists({ email }),
    Guest.exists({ email }),
  ]);

  if (staffWithEmail || guestWithEmail) {
    throw new AppError('An account with that email address already exists.', 409, [
      { field: 'email', message: 'This email address is already registered.' },
    ]);
  }

  if (username) {
    const [staffWithUsername, guestWithUsername] = await Promise.all([
      User.exists({ username }),
      Guest.exists({ username }),
    ]);
    if (staffWithUsername || guestWithUsername) {
      throw new AppError('That username is already taken.', 409, [
        { field: 'username', message: 'This username is already taken.' },
      ]);
    }
  }

  const guest = await Guest.create({
    firstName: payload.firstName,
    lastName: payload.lastName,
    email,
    ...(username ? { username } : {}),
    passwordHash: payload.password,
    phone: payload.phone || null,
  });

  const session = await issueSession({ account: guest, type: TOKEN_TYPE.GUEST, ip, userAgent });

  return {
    user: presentGuest(guest),
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    refreshExpiresAt: session.refreshExpiresAt,
  };
};

/**
 * refreshSession – validates the opaque refresh token server-side, rotates it,
 * and detects reuse of an already-rotated token.
 */
const refreshSession = async ({ rawToken, ip, userAgent }) => {
  if (!rawToken) {
    throw new AppError('No active session was found. Please sign in again.', 401);
  }

  const tokenHash = hashToken(rawToken);
  const existing = await RefreshToken.findOne({ tokenHash });

  if (!existing) {
    throw new AppError('Your session has expired. Please sign in again.', 401);
  }

  if (existing.revokedAt) {
    // Reuse of a rotated/revoked token: assume theft and kill the family.
    await revokeFamily(existing.family);
    throw new AppError('Your session is no longer valid. Please sign in again.', 401);
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    throw new AppError('Your session has expired. Please sign in again.', 401);
  }

  const consumed = await RefreshToken.findOneAndUpdate(
    { _id: existing._id, revokedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { revokedAt: new Date(), lastUsedAt: new Date() } },
    { returnDocument: 'after' }
  );

  if (!consumed) {
    await revokeFamily(existing.family);
    throw new AppError('Your session is no longer valid. Please sign in again.', 401);
  }

  const type = existing.userType === 'Guest' ? TOKEN_TYPE.GUEST : TOKEN_TYPE.STAFF;
  const Model = typeToModel(type);
  const account = await Model.findById(existing.userId).select('+tokenVersion');

  if (!account || account.isActive === false) {
    await revokeFamily(existing.family);
    throw new AppError('This account is no longer active.', 401);
  }

  const session = await issueSession({
    account,
    type,
    ip,
    userAgent,
    family: existing.family,
  });

  await RefreshToken.updateOne(
    { _id: consumed._id },
    { $set: { replacedByHash: hashToken(session.refreshToken) } }
  );

  return {
    user: presentAccount(type, account),
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    refreshExpiresAt: session.refreshExpiresAt,
  };
};

/**
 * logout – revokes the presented token's whole rotation family.
 */
const logout = async ({ rawToken }) => {
  if (!rawToken) return;

  const existing = await RefreshToken.findOne({ tokenHash: hashToken(rawToken) });
  if (!existing) return;

  await revokeFamily(existing.family);
};

/**
 * changePassword – verifies the current password, re-hashes the new one,
 * invalidates every access token (tokenVersion) and every refresh token.
 */
const changePassword = async ({ account, currentPassword, newPassword }) => {
  const Model = typeToModel(account.type);
  const doc = await Model.findById(account.id).select('+passwordHash +tokenVersion');

  if (!doc) throw new AppError('Account not found.', 404);
  if (!doc.passwordHash) {
    throw new AppError('Password sign-in is not enabled for this account.', 400);
  }

  const matches = await doc.verifyPassword(currentPassword);
  if (!matches) throw new AppError('Your current password is incorrect.', 401);

  const samePassword = await doc.verifyPassword(newPassword);
  if (samePassword) {
    throw new AppError('Choose a password different from your current one.', 422, [
      { field: 'newPassword', message: 'The new password must differ from the current password.' },
    ]);
  }

  // The model's pre-save hook hashes plain-text values exactly once.
  doc.passwordHash = newPassword;
  doc.tokenVersion = (doc.tokenVersion || 0) + 1;
  await doc.save();

  await revokeAllForAccount(doc._id);

  return true;
};

module.exports = {
  loginStaff,
  loginGuest,
  registerGuest,
  refreshSession,
  logout,
  changePassword,
  INVALID_CREDENTIALS,
};
