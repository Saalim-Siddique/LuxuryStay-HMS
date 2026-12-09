'use strict';

const mongoose = require('mongoose');
const {
  MAINTENANCE_PRIORITY,
  MAINTENANCE_CATEGORY,
  MAINTENANCE_STATUS,
} = require('../../config/constants');

const workHistoryEntrySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    status: {
      type: String,
      enum: Object.values(MAINTENANCE_STATUS),
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 1500,
      default: null,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    performedByName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    performedByRole: {
      type: String,
      trim: true,
      maxlength: 40,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const maintenanceSchema = new mongoose.Schema(
  {
    ticketNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      required: [true, 'Hotel is required.'],
      index: true,
    },
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      default: null,
      index: true,
    },
    location: {
      type: String,
      required: [true, 'Location is required.'],
      trim: true,
      maxlength: [200, 'Location cannot exceed 200 characters.'],
    },
    category: {
      type: String,
      enum: {
        values: Object.values(MAINTENANCE_CATEGORY),
        message: 'Invalid maintenance category.',
      },
      default: MAINTENANCE_CATEGORY.OTHER,
    },
    issue: {
      type: String,
      required: [true, 'Issue description is required.'],
      trim: true,
      maxlength: [1000, 'Issue summary cannot exceed 1000 characters.'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [2000, 'Detailed description cannot exceed 2000 characters.'],
      default: null,
    },
    priority: {
      type: String,
      enum: {
        values: Object.values(MAINTENANCE_PRIORITY),
        message: 'Invalid maintenance priority.',
      },
      default: MAINTENANCE_PRIORITY.MEDIUM,
    },
    status: {
      type: String,
      enum: {
        values: Object.values(MAINTENANCE_STATUS),
        message: 'Invalid maintenance status.',
      },
      default: MAINTENANCE_STATUS.OPEN,
    },
    blocksRoom: {
      type: Boolean,
      default: false,
    },
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reporter is required.'],
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    assignedAt: {
      type: Date,
      default: null,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    completedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    resolutionNotes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: null,
    },
    verificationNotes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: null,
    },
    images: {
      type: [String],
      default: [],
    },
    workHistory: {
      type: [workHistoryEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

maintenanceSchema.index({ hotelId: 1, status: 1 });
maintenanceSchema.index({ hotelId: 1, priority: 1 });
maintenanceSchema.index({ hotelId: 1, category: 1 });
maintenanceSchema.index({ roomId: 1, status: 1, blocksRoom: 1 });

module.exports =
  mongoose.models.MaintenanceRequest ||
  mongoose.model('MaintenanceRequest', maintenanceSchema, 'maintenance');
