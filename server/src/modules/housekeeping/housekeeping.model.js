'use strict';

const mongoose = require('mongoose');
const {
  HOUSEKEEPING_TASK_TYPE,
  HOUSEKEEPING_PRIORITY,
  HOUSEKEEPING_TASK_STATUS,
} = require('../../config/constants');

const checklistItemSchema = new mongoose.Schema(
  {
    item: {
      type: String,
      required: [true, 'Checklist item label is required.'],
      trim: true,
      maxlength: 250,
    },
    isDone: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true }
);

const housekeepingHistorySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    status: {
      type: String,
      enum: Object.values(HOUSEKEEPING_TASK_STATUS),
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    changedByName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    changedByRole: {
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

const housekeepingSchema = new mongoose.Schema(
  {
    taskNumber: {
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
      required: [true, 'Room is required.'],
      index: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    checkInId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CheckIn',
      default: null,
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
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    taskType: {
      type: String,
      enum: {
        values: Object.values(HOUSEKEEPING_TASK_TYPE),
        message: 'Invalid housekeeping task type.',
      },
      required: [true, 'Task type is required.'],
      default: HOUSEKEEPING_TASK_TYPE.REGULAR_CLEANING,
    },
    priority: {
      type: String,
      enum: {
        values: Object.values(HOUSEKEEPING_PRIORITY),
        message: 'Invalid housekeeping priority.',
      },
      default: HOUSEKEEPING_PRIORITY.MEDIUM,
    },
    status: {
      type: String,
      enum: {
        values: Object.values(HOUSEKEEPING_TASK_STATUS),
        message: 'Invalid housekeeping task status.',
      },
      default: HOUSEKEEPING_TASK_STATUS.PENDING,
    },
    scheduledDate: {
      type: Date,
      required: [true, 'Scheduled date is required.'],
      default: Date.now,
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
    checklistItems: {
      type: [checklistItemSchema],
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [2000, 'Cleaning notes cannot exceed 2000 characters.'],
      default: null,
    },
    supervisorNotes: {
      type: String,
      trim: true,
      maxlength: [2000, 'Supervisor notes cannot exceed 2000 characters.'],
      default: null,
    },
    history: {
      type: [housekeepingHistorySchema],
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

housekeepingSchema.index({ hotelId: 1, scheduledDate: -1 });
housekeepingSchema.index({ hotelId: 1, status: 1 });
housekeepingSchema.index({ hotelId: 1, assignedTo: 1, status: 1 });
housekeepingSchema.index({ roomId: 1, createdAt: -1 });

module.exports =
  mongoose.models.HousekeepingTask ||
  mongoose.model('HousekeepingTask', housekeepingSchema, 'housekeeping');
