'use strict';

const mongoose = require('mongoose');

const { ROOM_STATUS, HOUSEKEEPING_STATUS } = require('../../config/constants');
const RoomType = require('../roomTypes/roomTypes.model');

const roomSchema = new mongoose.Schema(
  {
    hotelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hotel',
      required: [true, 'Hotel is required.'],
      index: true,
    },
    roomTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoomType',
      required: [true, 'Room type is required.'],
      index: true,
    },
    roomNumber: {
      type: String,
      required: [true, 'Room number is required.'],
      trim: true,
      uppercase: true,
      maxlength: [20, 'Room number cannot exceed 20 characters.'],
    },
    floor: {
      type: Number,
      min: [-5, 'Floor cannot be below -5.'],
      max: [200, 'Floor cannot exceed 200.'],
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: Object.values(ROOM_STATUS),
        message: 'Invalid room status.',
      },
      default: ROOM_STATUS.AVAILABLE,
    },
    housekeepingStatus: {
      type: String,
      enum: {
        values: Object.values(HOUSEKEEPING_STATUS),
        message: 'Invalid housekeeping status.',
      },
      default: HOUSEKEEPING_STATUS.CLEAN,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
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
  }
);

// Room numbers are unique within a hotel.
roomSchema.index({ hotelId: 1, roomNumber: 1 }, { unique: true });
roomSchema.index({ hotelId: 1, status: 1 });
roomSchema.index({ hotelId: 1, housekeepingStatus: 1 });
roomSchema.index({ hotelId: 1, roomTypeId: 1 });

// Guard against allocating a room to a room type from another hotel.
roomSchema.pre('validate', async function ensureRoomTypeBelongsToHotel() {
  if (!this.hotelId || !this.roomTypeId) return;

  const roomType = await RoomType.findOne({ _id: this.roomTypeId }).select('hotelId').lean();
  if (!roomType) throw new Error('The selected room type does not exist.');
  if (String(roomType.hotelId) !== String(this.hotelId)) {
    throw new Error('The selected room type belongs to a different hotel.');
  }
});

module.exports = mongoose.models.Room || mongoose.model('Room', roomSchema);
