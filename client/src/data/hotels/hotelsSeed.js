import { HOTELS_DATA } from '../public/hotels';

/**
 * Date offset helper returning YYYY-MM-DD relative to current local date.
 */
export const offsetIsoDate = (days = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export const offsetIsoDateTime = (days = 0, hour = 14, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

export const HOTELS_SEED = HOTELS_DATA.map((hotel, idx) => ({
  ...hotel,
  code: ['GVA', 'KYO', 'RAV', 'PAR', 'MIL', 'ZMT', 'ULH', 'NYC', 'MAH'][idx] || `H0${idx + 1}`,
  generalManagerName: [
    'Claire Beaumont',
    'Kenji Takahashi',
    'Matteo Conti',
    'Camille Laurent',
    'Lorenzo Visconti',
    'Lukas Keller',
    'Tariq Al-Harbi',
    'Arthur Pendelton',
    'Sofia Marín',
  ][idx] || 'Branch Manager',
  totalRoomsCount: [13, 11, 12, 12, 11, 9, 11, 13, 12][idx] || 10,
}));

export const HOTEL_SETTINGS_SEED = HOTELS_SEED.map((hotel) => ({
  _id: `settings-${hotel._id}`,
  hotelId: hotel._id,
  bookingPolicy: {
    minAdvanceBookingHours: 2,
    maxAdvanceBookingDays: 365,
    cancellationWindowHours: hotel.slug.includes('zermatt') ? 336 : 48,
    cancellationFeePercent: 20,
  },
  invoicePrefix: `INV-${hotel.code}`,
  bookingPrefix: `BK-${hotel.code}`,
  defaultCurrency: hotel.currency || 'USD',
  taxRate: hotel.taxRate ?? 10,
  resortFeePerNight: hotel.resortFeePerNight ?? 0,
  cityTaxPerGuestNight: hotel.cityTaxPerGuestNight ?? 0,
  checkInTime: hotel.checkInTime || '15:00',
  checkOutTime: hotel.checkOutTime || '12:00',
  loyaltyPointsPerDollar: 2,
  emailNotifications: true,
  smsNotifications: true,
  autoAssignHousekeepingOnCheckout: true,
  updatedAt: offsetIsoDateTime(-4, 10, 15),
}));

export const SYSTEM_SETTINGS_SEED = {
  brandName: 'LuxuryStay Hospitality',
  supportEmail: 'concierge@luxurystay.com',
  defaultCurrency: 'USD',
  defaultTaxRate: 10,
  defaultCancellationWindowHours: 48,
  loyaltyProgramName: 'LuxuryStay Privé',
  auditRetentionDays: 730,
  notificationRetentionDays: 90,
  maintenanceAutoBlockRoom: true,
  requireSupervisorVerificationForHousekeeping: true,
  allowGuestSelfRegistration: true,
};
