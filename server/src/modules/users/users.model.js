'use strict';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const {
  USER_ROLES,
  ROLES,
  AUTH,
  PERMISSION_GROUP_LIST,
  STAFF_GRANTABLE_PERMISSIONS,
} = require('../../config/constants');
const { BCRYPT_SALT_ROUNDS } = require('../../config/env');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$/;

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required.'],
      trim: true,
      maxlength: [100, 'Full name cannot exceed 100 characters.'],
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      minlength: [3, 'Username must be at least 3 characters.'],
      maxlength: [40, 'Username cannot exceed 40 characters.'],
      match: [/^[a-z0-9._-]+$/, 'Username may only contain letters, numbers, dot, underscore or dash.'],
    },
    email: {
      type: String,
      required: [true, 'Email is required.'],
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: [AUTH.IDENTIFIER_MAX_LENGTH, 'Email is too long.'],
      match: [EMAIL_PATTERN, 'Email must be a valid email address.'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required.'],
      select: false,
    },
    role: {
      type: String,
      required: [true, 'Role is required.'],
      enum: {
        values: USER_ROLES,
        message: 'Invalid user role.',
      },
    },
    permissionGroups: {
      type: [{ type: String, enum: PERMISSION_GROUP_LIST }],
      default: [],
    },
    customPermissions: {
      type: [{ type: String, enum: STAFF_GRANTABLE_PERMISSIONS }],
      default: [],
    },
    migratedFromRole: {
      type: String,
      default: null,
      select: false,
    },
    hotelIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Hotel' }],
      default: [],
    },
    guestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Guest',
      default: null,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: null,
    },
    avatar: {
      type: String,
      trim: true,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLogin: {
      type: Date,
      default: null,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      select: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.passwordHash;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.passwordHash;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// ── Indexes ──────────────────────────────────────────────────────────────────
userSchema.index({ role: 1 });
userSchema.index({ permissionGroups: 1 });
userSchema.index({ hotelIds: 1 });
userSchema.index({ isActive: 1 });
userSchema.index(
  { guestId: 1 },
  { unique: true, partialFilterExpression: { guestId: { $type: 'objectId' } } }
);
// Sparse-unique: staff may sign in with email only.
userSchema.index(
  { username: 1 },
  { unique: true, partialFilterExpression: { username: { $type: 'string' } } }
);

// ── Password hashing ─────────────────────────────────────────────────────────
// Plain-text values assigned to passwordHash (registration, seeding, password
// change) are hashed exactly once. Pre-hashed values are left untouched.
userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('passwordHash') || !this.passwordHash) return;
  if (BCRYPT_HASH_PATTERN.test(this.passwordHash)) return;

  this.passwordHash = await bcrypt.hash(this.passwordHash, BCRYPT_SALT_ROUNDS);
});

userSchema.methods.verifyPassword = async function verifyPassword(plainPassword) {
  if (!this.passwordHash || typeof plainPassword !== 'string') return false;
  return bcrypt.compare(plainPassword, this.passwordHash);
};

userSchema.methods.hasHotelAccess = function hasHotelAccess(hotelId) {
  if (this.role === ROLES.SUPER_ADMIN) return true;
  return (this.hotelIds || []).some((id) => String(id) === String(hotelId));
};

userSchema.statics.hashPassword = (plainPassword) => bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
