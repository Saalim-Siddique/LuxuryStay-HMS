'use strict';

const mongoose = require('mongoose');

/**
 * RefreshToken – one document per issued refresh token.
 *
 * Only a SHA-256 hash of the opaque token is stored, so a database leak cannot
 * be replayed against the API. Tokens are grouped into a `family`; rotating a
 * token revokes the previous one in the same family. Reuse of an already
 * rotated token revokes the whole family (reuse detection).
 */
const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: 'userType',
      index: true,
    },
    userType: {
      type: String,
      required: true,
      enum: ['User', 'Guest'],
    },
    family: {
      type: String,
      required: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    replacedByHash: {
      type: String,
      default: null,
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
    createdByIp: {
      type: String,
      default: null,
      maxlength: 64,
    },
    userAgent: {
      type: String,
      default: null,
      maxlength: 512,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        delete ret.tokenHash;
        delete ret.replacedByHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Expired tokens are removed automatically by MongoDB's TTL monitor.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshTokenSchema.index({ userId: 1, userType: 1, revokedAt: 1 });

module.exports = mongoose.models.RefreshToken || mongoose.model('RefreshToken', refreshTokenSchema);
