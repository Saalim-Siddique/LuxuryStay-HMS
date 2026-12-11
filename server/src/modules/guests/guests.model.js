'use strict';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const { AUTH } = require('../../config/constants');
const { BCRYPT_SALT_ROUNDS } = require('../../config/env');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$/;

const guestSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: [true, 'First name is required.'],
      trim: true,
      maxlength: [AUTH.NAME_MAX_LENGTH, 'First name is too long.'],
    },
    lastName: {
      type: String,
      required: [true, 'Last name is required.'],
      trim: true,
      maxlength: [AUTH.NAME_MAX_LENGTH, 'Last name is too long.'],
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
    username: {
      type: String,
      trim: true,
      lowercase: true,
      minlength: [3, 'Username must be at least 3 characters.'],
      maxlength: [40, 'Username cannot exceed 40 characters.'],
      match: [/^[a-z0-9._-]+$/, 'Username may only contain letters, numbers, dot, underscore or dash.'],
    },
    passwordHash: {
      type: String,
      select: false,
      default: null,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: null,
    },
    dateOfBirth: { type: Date, default: null },
    gender: {
      type: String,
      enum: {
        values: ['male', 'female', 'other', 'preferNotToSay'],
        message: 'Invalid gender value.',
      },
      default: null,
    },
    nationality: { type: String, trim: true, maxlength: 80, default: null },
    idType: {
      type: String,
      enum: {
        values: ['passport', 'nationalId', 'driversLicense', 'other'],
        message: 'Invalid identification document type.',
      },
      default: null,
    },
    idNumber: { type: String, trim: true, maxlength: 60, default: null },
    idExpiry: { type: Date, default: null },
    address: {
      street: { type: String, trim: true, maxlength: 200, default: '' },
      city: { type: String, trim: true, maxlength: 100, default: '' },
      country: { type: String, trim: true, maxlength: 100, default: '' },
      postalCode: { type: String, trim: true, maxlength: 20, default: '' },
    },
    preferences: {
      roomType: { type: String, trim: true, maxlength: 80, default: null },
      floorLevel: { type: String, trim: true, maxlength: 40, default: null },
      smokingRoom: { type: Boolean, default: false },
      specialRequests: { type: String, trim: true, maxlength: 1000, default: null },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      default: null,
      index: true,
    },
    hotelIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Hotel' }],
      default: [],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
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
guestSchema.index({ phone: 1 });
guestSchema.index({ idNumber: 1 }, { sparse: true });
guestSchema.index({ lastName: 1, firstName: 1 });
guestSchema.index({ isActive: 1 });
guestSchema.index({ hotelIds: 1 });
guestSchema.index(
  { username: 1 },
  { unique: true, partialFilterExpression: { username: { $type: 'string' } } }
);

// ── Password handling ───────────────────────────────────────────────────────
guestSchema.pre('save', async function hashPassword() {
  if (!this.isModified('passwordHash') || !this.passwordHash) return;
  if (BCRYPT_HASH_PATTERN.test(this.passwordHash)) return;

  this.passwordHash = await bcrypt.hash(this.passwordHash, BCRYPT_SALT_ROUNDS);
});

guestSchema.methods.verifyPassword = async function verifyPassword(plainPassword) {
  if (!this.passwordHash || typeof plainPassword !== 'string') return false;
  return bcrypt.compare(plainPassword, this.passwordHash);
};

guestSchema.virtual('fullName').get(function fullName() {
  return `${this.firstName || ''} ${this.lastName || ''}`.trim();
});

guestSchema.virtual('hasPortalAccess').get(function hasPortalAccess() {
  return Boolean(this.passwordHash);
});

guestSchema.statics.hashPassword = (plainPassword) => bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);

module.exports = mongoose.models.Guest || mongoose.model('Guest', guestSchema);
