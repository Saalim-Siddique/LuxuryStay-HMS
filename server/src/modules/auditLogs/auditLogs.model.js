'use strict';

const mongoose = require('mongoose');

const AUDIT_RETENTION_DAYS = 730; // 2 years

const auditLogSchema = new mongoose.Schema(
  {
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      default: null,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    actorType: {
      type: String,
      enum: ['staff', 'guest', 'system'],
      default: 'staff',
    },
    actorRole: {
      type: String,
      required: [true, 'Actor role is required.'],
    },
    actorEmail: {
      type: String,
      default: null,
    },
    action: {
      type: String,
      required: [true, 'Audit action is required.'],
      trim: true,
      maxlength: 120,
    },
    targetCollection: {
      type: String,
      required: [true, 'Target collection is required.'],
      trim: true,
      maxlength: 80,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    changes: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    ipAddress: {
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
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// ── Indexes ──────────────────────────────────────────────────────────────────
auditLogSchema.index({ hotelId: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ targetCollection: 1, targetId: 1 });
// Regulatory retention window; MongoDB's TTL monitor performs the deletion.
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: AUDIT_RETENTION_DAYS * 24 * 60 * 60 });

// ── Immutability ─────────────────────────────────────────────────────────────
// Audit entries are append-only: no updates or deletes through Mongoose.
// Mongoose 9 / Kareem 3 middleware is promise-based (no `next` callback).
const rejectMutation = function rejectMutation() {
  throw new Error('Audit logs are immutable and cannot be modified.');
};

auditLogSchema.pre('save', function preventUpdate() {
  if (!this.isNew) rejectMutation();
});
auditLogSchema.pre('updateOne', rejectMutation);
auditLogSchema.pre('updateMany', rejectMutation);
auditLogSchema.pre('findOneAndUpdate', rejectMutation);
auditLogSchema.pre('deleteOne', rejectMutation);
auditLogSchema.pre('deleteMany', rejectMutation);

module.exports = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
