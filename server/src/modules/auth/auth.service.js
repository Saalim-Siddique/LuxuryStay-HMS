'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const AppError = require('../../utils/AppError');
const { BCRYPT_SALT_ROUNDS } = require('../../config/env');
const { TOKEN_TYPE, ROLES, normalizeRoleAndGroups } = require('../../config/constants');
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
const { runWithTransaction, withResourceLock, sessionOpts } = require('../../utils/transaction');

// A real bcrypt hash keeps failed-login timing close to a successful check,
// reducing account enumeration through response timing.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), BCRYPT_SALT_ROUNDS);

const INVALID_CREDENTIALS = 'Invalid email/username or password.';

const typeToRefreshUserType = (type, account) =>
  type === TOKEN_TYPE.GUEST
    ? (account && account.role === ROLES.GUEST ? 'User' : 'Guest')
    : 'User';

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
    userType: typeToRefreshUserType(type, account),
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

const completeLogin = async (account, type, { ip, userAgent, presentedAccount = null }) => {
  account.lastLogin = new Date();
  await account.save({ validateBeforeSave: false });

  const session = await issueSession({ account, type, ip, userAgent });

  return {
    user: presentedAccount || presentAccount(type, account),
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
  const user = await User.findOne({
    role: ROLES.GUEST,
    $or: [{ email: normalized }, { username: normalized }],
  }).select('+passwordHash +tokenVersion');

  if (user) {
    if (!user.guestId) {
      await bcrypt.compare(String(password || ''), DUMMY_PASSWORD_HASH);
      throw new AppError(INVALID_CREDENTIALS, 401);
    }
    const guest = await Guest.findById(user.guestId).select('+passwordHash +tokenVersion');
    if (!guest || guest.isActive === false) {
      await bcrypt.compare(String(password || ''), DUMMY_PASSWORD_HASH);
      throw new AppError(INVALID_CREDENTIALS, 401);
    }
    const matches = await user.verifyPassword(password);
    if (!matches) {
      await bcrypt.compare(String(password || ''), DUMMY_PASSWORD_HASH);
      throw new AppError(INVALID_CREDENTIALS, 401);
    }
    if (user.isActive === false) {
      throw new AppError('This guest account has been deactivated. Contact the hotel.', 403);
    }
    return completeLogin(user, TOKEN_TYPE.GUEST, { ip, userAgent, presentedAccount: presentGuest(guest) });
  }

  // Legacy fallback: migrate an existing Guest passwordHash to the User collection.
  const legacyGuest = await Guest.findOne({ $or: [{ email: normalized }, { username: normalized }] })
    .select('+passwordHash +tokenVersion');

  if (!legacyGuest || !legacyGuest.passwordHash) {
    await bcrypt.compare(String(password || ''), DUMMY_PASSWORD_HASH);
    throw new AppError(INVALID_CREDENTIALS, 401);
  }

  const matches = await legacyGuest.verifyPassword(password);
  if (!matches) {
    await bcrypt.compare(String(password || ''), DUMMY_PASSWORD_HASH);
    throw new AppError(INVALID_CREDENTIALS, 401);
  }

  if (legacyGuest.isActive === false) {
    throw new AppError('This guest account has been deactivated. Contact the hotel.', 403);
  }

  const migratedUser = await User.findOne({ email: legacyGuest.email, role: ROLES.GUEST });
  if (migratedUser) {
    if (!migratedUser.guestId) {
      migratedUser.guestId = legacyGuest._id;
      legacyGuest.userId = migratedUser._id;
      await Promise.all([migratedUser.save(), legacyGuest.save({ validateBeforeSave: false })]);
    }
  } else {
    const createdUser = await User.create({
      fullName: `${legacyGuest.firstName || ''} ${legacyGuest.lastName || ''}`.trim(),
      email: legacyGuest.email,
      ...(legacyGuest.username ? { username: legacyGuest.username } : {}),
      passwordHash: legacyGuest.passwordHash,
      role: ROLES.GUEST,
      phone: legacyGuest.phone || null,
      hotelIds: legacyGuest.hotelIds || [],
      guestId: legacyGuest._id,
    });
    legacyGuest.userId = createdUser._id;
    await legacyGuest.save({ validateBeforeSave: false });
  }

  const migrated = migratedUser
    ? await User.findById(migratedUser._id).select('+passwordHash +tokenVersion')
    : await User.findOne({ guestId: legacyGuest._id }).select('+passwordHash +tokenVersion');

  return completeLogin(migrated, TOKEN_TYPE.GUEST, { ip, userAgent, presentedAccount: presentGuest(legacyGuest) });
};

/**
 * registerGuest – creates a guest profile with portal credentials and signs
 * the new guest in. Email addresses are unique across staff and guests.
 */
const registerGuest = async ({ payload, ip, userAgent }) => {
  const email = String(payload.email).trim().toLowerCase();
  const username = payload.username ? String(payload.username).trim().toLowerCase() : null;
  const accountOwnerMessage = 'An account with that email address already exists. Please log in or use password recovery.';

  return withResourceLock([`guest-register:${email}`], async () =>
    runWithTransaction(async (session) => {
      const opts = sessionOpts(session);
      const existingUsers = await User.find({ email })
        .limit(2)
        .select('+passwordHash +tokenVersion')
        .setOptions(opts);
      const existingProfiles = await Guest.find({ email }).limit(2).setOptions(opts);

      if (existingProfiles.length > 1) {
        throw new AppError(
          'Multiple guest profiles share this email. Contact hotel support so your identity can be resolved.',
          409,
          [{ field: 'email', message: 'This email matches multiple guest profiles.' }]
        );
      }

      if (existingUsers.length > 0) {
        const existingUser = existingUsers[0];
        if (existingUser.role !== ROLES.GUEST) {
          throw new AppError(accountOwnerMessage, 409, [
            { field: 'email', message: 'This email belongs to a staff account. It cannot be used for guest registration.' },
          ]);
        }

        if (!existingUser.guestId && existingProfiles.length === 1) {
          existingUser.guestId = existingProfiles[0]._id;
          existingProfiles[0].userId = existingUser._id;
          await existingProfiles[0].save({ ...opts, validateBeforeSave: false });
          await existingUser.save({ ...opts, validateBeforeSave: false });
        }

        throw new AppError(accountOwnerMessage, 409, [
          { field: 'email', message: 'A guest account already exists for this email.' },
        ]);
      }

      if (username) {
        const staffWithUsername = await User.exists({ username }).setOptions(opts);
        const guestWithUsername = await Guest.exists({ username }).setOptions(opts);
        if (staffWithUsername || guestWithUsername) {
          throw new AppError('That username is already taken.', 409, [
            { field: 'username', message: 'This username is already taken.' },
          ]);
        }
      }

      let guest = existingProfiles[0] || null;

      if (!guest) {
        const createdGuests = await Guest.create([{
          firstName: payload.firstName,
          lastName: payload.lastName,
          email,
          ...(username ? { username } : {}),
          phone: payload.phone || null,
        }], opts);
        guest = createdGuests[0];
      } else {
        let changed = false;
        if (!guest.phone && payload.phone) {
          guest.phone = payload.phone;
          changed = true;
        }
        if (!guest.username && username) {
          guest.username = username;
          changed = true;
        }
        if (changed) await guest.save({ ...opts, validateBeforeSave: false });
      }

      const fullName = guest
        ? `${guest.firstName || payload.firstName || ''} ${guest.lastName || payload.lastName || ''}`.trim()
        : `${payload.firstName} ${payload.lastName}`.trim();

      let user;
      try {
        const createdUsers = await User.create([{
          fullName,
          email,
          ...(guest.username || username ? { username: guest.username || username } : {}),
          passwordHash: payload.password,
          role: ROLES.GUEST,
          phone: guest.phone || payload.phone || null,
          hotelIds: guest.hotelIds || [],
          guestId: guest._id,
        }], opts);
        user = createdUsers[0];
      } catch (error) {
        if (error.code === 11000) {
          throw new AppError(accountOwnerMessage, 409, [
            { field: 'email', message: 'A guest account already exists for this email.' },
          ]);
        }
        throw error;
      }

      guest.userId = user._id;
      await guest.save({ ...opts, validateBeforeSave: false });

      const sessionResult = await issueSession({
        account: user,
        type: TOKEN_TYPE.GUEST,
        ip,
        userAgent,
      });

      return {
        user: presentGuest(guest),
        accessToken: sessionResult.accessToken,
        refreshToken: sessionResult.refreshToken,
        refreshExpiresAt: sessionResult.refreshExpiresAt,
      };
    })
  );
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

  let type = existing.userType === 'Guest' ? TOKEN_TYPE.GUEST : TOKEN_TYPE.STAFF;
  let account = existing.userType === 'Guest'
    ? await Guest.findById(existing.userId).select('+tokenVersion')
    : await User.findById(existing.userId).select('+tokenVersion');
  let presentedAccount = null;

  if (existing.userType === 'User' && account && account.role === ROLES.GUEST) {
    type = TOKEN_TYPE.GUEST;
    const guest = account.guestId ? await Guest.findById(account.guestId) : null;
    if (!guest) {
      account = null;
    } else {
      presentedAccount = presentGuest(guest);
    }
  }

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
    user: presentedAccount || presentAccount(type, account),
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
  const doc = await User.findById(account.id).select('+passwordHash +tokenVersion');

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
