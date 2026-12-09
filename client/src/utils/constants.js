// ── Roles (4 Primary Roles) ──────────────────────────────────────────────────
export const ROLES = {
  SUPER_ADMIN: 'superAdmin',
  HOTEL_ADMIN: 'hotelAdmin',
  STAFF:       'staff',
  GUEST:       'guest',
};

export const ROLE_LABELS = {
  [ROLES.SUPER_ADMIN]: 'Super Admin',
  [ROLES.HOTEL_ADMIN]: 'Hotel Admin',
  [ROLES.STAFF]:       'Staff',
  [ROLES.GUEST]:       'Guest',
};

export const PERMISSION_GROUPS = {
  FRONT_DESK:   'frontDesk',
  HOUSEKEEPING: 'housekeeping',
  OPERATIONS:   'operations',
};

export const PERMISSION_GROUP_LIST = [
  PERMISSION_GROUPS.FRONT_DESK,
  PERMISSION_GROUPS.HOUSEKEEPING,
  PERMISSION_GROUPS.OPERATIONS,
];

export const PERMISSION_GROUP_LABELS = {
  [PERMISSION_GROUPS.FRONT_DESK]:   'Front Desk',
  [PERMISSION_GROUPS.HOUSEKEEPING]: 'Housekeeping',
  [PERMISSION_GROUPS.OPERATIONS]:   'Operations',
};

export const PERMISSION_GROUP_DESCRIPTIONS = {
  [PERMISSION_GROUPS.FRONT_DESK]:   'Guests, reservations, check-in/out, room assignment, invoices, and payments.',
  [PERMISSION_GROUPS.HOUSEKEEPING]: 'Assigned rooms, cleaning tasks, room cleaning status, and maintenance issue reporting.',
  [PERMISSION_GROUPS.OPERATIONS]:   'Service requests, maintenance supervision, housekeeping coordination, and operational tasks.',
};

export const PERMISSION_GROUP_PERMISSIONS = {
  [PERMISSION_GROUPS.FRONT_DESK]: [
    'hotels:read',
    'rooms:read',
    'guests:read',
    'guests:write',
    'bookings:read',
    'bookings:write',
    'invoices:read',
    'invoices:write',
    'payments:read',
    'payments:write',
    'services:read',
    'serviceRequests:read',
    'serviceRequests:write',
    'notifications:read',
    'notifications:write',
    'feedback:read',
    'dashboard:read',
  ],
  [PERMISSION_GROUPS.HOUSEKEEPING]: [
    'rooms:read',
    'housekeeping:read',
    'housekeeping:write',
    'maintenance:read',
    'maintenance:write',
    'notifications:read',
    'dashboard:read',
  ],
  [PERMISSION_GROUPS.OPERATIONS]: [
    'hotels:read',
    'rooms:read',
    'housekeeping:read',
    'housekeeping:write',
    'housekeeping:supervise',
    'maintenance:read',
    'maintenance:write',
    'maintenance:supervise',
    'services:read',
    'services:write',
    'serviceRequests:read',
    'serviceRequests:write',
    'notifications:read',
    'notifications:write',
    'dashboard:read',
  ],
};

const HOTEL_ADMIN_PERMISSIONS = [
  'hotels:read',
  'hotels:write',
  'users:read',
  'users:write',
  'guests:read',
  'guests:write',
  'rooms:read',
  'rooms:write',
  'bookings:read',
  'bookings:write',
  'invoices:read',
  'invoices:write',
  'invoices:admin',
  'payments:read',
  'payments:write',
  'payments:refund',
  'housekeeping:read',
  'housekeeping:write',
  'housekeeping:supervise',
  'maintenance:read',
  'maintenance:write',
  'maintenance:supervise',
  'services:read',
  'services:write',
  'serviceRequests:read',
  'serviceRequests:write',
  'feedback:read',
  'feedback:write',
  'notifications:read',
  'notifications:write',
  'reports:read',
  'auditLogs:read',
  'settings:read',
  'settings:write',
  'cms:read',
  'cms:write',
  'dashboard:read',
];

export const resolveUserPermissions = (user) => {
  if (!user) return [];
  if (user.role === ROLES.SUPER_ADMIN) return ['*'];
  if (user.role === ROLES.HOTEL_ADMIN) {
    return Array.from(new Set([...HOTEL_ADMIN_PERMISSIONS, ...(user.permissions || [])]));
  }
  if (user.role === ROLES.STAFF) {
    const fromGroups = (user.permissionGroups || []).flatMap(
      (group) => PERMISSION_GROUP_PERMISSIONS[group] || []
    );
    return Array.from(
      new Set([
        ...fromGroups,
        ...(Array.isArray(user.customPermissions) ? user.customPermissions : []),
        ...(Array.isArray(user.permissions) ? user.permissions : []),
      ])
    );
  }
  return Array.isArray(user.permissions) ? user.permissions : [];
};

export const hasPermission = (user, permission) => {
  if (!user || !permission) return false;
  if (user.role === ROLES.SUPER_ADMIN) return true;
  const perms = resolveUserPermissions(user);
  return perms.includes('*') || perms.includes(permission);
};

export const hasAnyPermission = (user, permissions = []) => {
  if (!user) return false;
  if (user.role === ROLES.SUPER_ADMIN) return true;
  const list = Array.isArray(permissions) ? permissions : [permissions];
  return list.some((perm) => hasPermission(user, perm));
};

export const hasPermissionGroup = (user, group) => {
  if (!user) return false;
  if (user.role === ROLES.SUPER_ADMIN || user.role === ROLES.HOTEL_ADMIN) return true;
  return Array.isArray(user.permissionGroups) && user.permissionGroups.includes(group);
};

// ── Booking statuses & sources ────────────────────────────────────────────────
export const BOOKING_STATUS = {
  PENDING:     'pending',
  CONFIRMED:   'confirmed',
  CHECKED_IN:  'checkedIn',
  CHECKED_OUT: 'checkedOut',
  CANCELLED:   'cancelled',
  NO_SHOW:     'noShow',
};

export const BOOKING_SOURCE = {
  WALK_IN: 'walk-in',
  ONLINE:  'online',
  PHONE:   'phone',
  OTA:     'ota',
};

// ── Room statuses ─────────────────────────────────────────────────────────────
export const ROOM_STATUS = {
  AVAILABLE:    'available',
  OCCUPIED:     'occupied',
  RESERVED:     'reserved',
  MAINTENANCE:  'maintenance',
  OUT_OF_ORDER: 'outOfOrder',
};

// ── Housekeeping statuses & tasks ─────────────────────────────────────────────
export const HOUSEKEEPING_STATUS = {
  CLEAN:          'clean',
  DIRTY:          'dirty',
  INSPECTING:     'inspecting',
  OUT_OF_SERVICE: 'outOfService',
};

export const HOUSEKEEPING_TASK_TYPE = {
  CHECKOUT_CLEANING:    'checkoutCleaning',
  REGULAR_CLEANING:     'regularCleaning',
  DEEP_CLEANING:        'deepCleaning',
  INSPECTION:           'inspection',
  MAINTENANCE_CLEANING: 'maintenanceCleaning',
  TURNDOWN:             'turndown',
  OTHER:                'other',
};

export const HOUSEKEEPING_TASK_STATUS = {
  PENDING:     'pending',
  IN_PROGRESS: 'inProgress',
  COMPLETED:   'completed',
  VERIFIED:    'verified',
  SKIPPED:     'skipped',
  CANCELLED:   'cancelled',
};

export const HOUSEKEEPING_PRIORITY = {
  LOW:    'low',
  MEDIUM: 'medium',
  HIGH:   'high',
  URGENT: 'urgent',
};

// ── Maintenance statuses, priorities & categories ─────────────────────────────
export const MAINTENANCE_STATUS = {
  OPEN:        'open',
  ASSIGNED:    'assigned',
  IN_PROGRESS: 'inProgress',
  ON_HOLD:     'onHold',
  COMPLETED:   'completed',
  CANCELLED:   'cancelled',
};

export const MAINTENANCE_PRIORITY = {
  LOW:      'low',
  MEDIUM:   'medium',
  HIGH:     'high',
  CRITICAL: 'critical',
};

export const MAINTENANCE_CATEGORY = {
  PLUMBING:   'plumbing',
  ELECTRICAL: 'electrical',
  HVAC:       'hvac',
  FURNITURE:  'furniture',
  APPLIANCE:  'appliance',
  STRUCTURAL: 'structural',
  SAFETY:     'safety',
  IT:         'it',
  CLEANING:   'cleaning',
  OTHER:      'other',
};

// ── Invoices & Payments ───────────────────────────────────────────────────────
export const INVOICE_STATUS = {
  DRAFT:          'draft',
  ISSUED:         'issued',
  PARTIALLY_PAID: 'partiallyPaid',
  PAID:           'paid',
  VOID:           'void',
};

export const PAYMENT_METHOD = {
  CASH:          'cash',
  CARD:          'card',
  BANK_TRANSFER: 'bankTransfer',
  ONLINE:        'online',
  VOUCHER:       'voucher',
};

export const PAYMENT_STATUS = {
  PENDING:            'pending',
  COMPLETED:          'completed',
  FAILED:             'failed',
  PARTIALLY_REFUNDED: 'partiallyRefunded',
  REFUNDED:           'refunded',
};

// ── Services & Service Requests ───────────────────────────────────────────────
export const SERVICE_CATEGORY = {
  ROOM_SERVICE: 'roomService',
  LAUNDRY:      'laundry',
  RESTAURANT:   'restaurant',
  DINING:       'dining',
  SPA:          'spa',
  TRANSPORT:    'transport',
  ACTIVITY:     'activity',
  OTHER:        'other',
};

export const SERVICE_REQUEST_STATUS = {
  PENDING:     'pending',
  ACCEPTED:    'accepted',
  ASSIGNED:    'assigned',
  IN_PROGRESS: 'inProgress',
  COMPLETED:   'completed',
  REJECTED:    'rejected',
  CANCELLED:   'cancelled',
};

// ── Portal route prefixes ─────────────────────────────────────────────────────
export const PORTAL_PATHS = {
  PUBLIC:       '/',
  AUTH:         '/login',
  GUEST:        '/guest',
  STAFF:        '/staff',
  HOTEL_ADMIN:  '/hotel-admin',
  SUPER_ADMIN:  '/super-admin',
};

// Role → default portal mapping (used after login)
export const ROLE_DEFAULT_PATH = {
  [ROLES.SUPER_ADMIN]: PORTAL_PATHS.SUPER_ADMIN,
  [ROLES.HOTEL_ADMIN]: PORTAL_PATHS.HOTEL_ADMIN,
  [ROLES.STAFF]:       PORTAL_PATHS.STAFF,
  [ROLES.GUEST]:       PORTAL_PATHS.GUEST,
};

// ── Pagination ────────────────────────────────────────────────────────────────
export const PAGINATION = {
  DEFAULT_LIMIT: 20,
};

// ── Pricing & Tax Policy Defaults ─────────────────────────────────────────────
export const ADDITIONAL_SERVICE_CATEGORIES = [
  ['service', 'General Services'],
  ['food', 'Room Service & Food'],
  ['laundry', 'Laundry & Pressing'],
  ['restaurant', 'Restaurant & Dining'],
  ['other', 'Other Eligible Charges'],
];

export const DEFAULT_PRICING_POLICY = {
  standardTax: {
    enabled: false,
    rate: 0,
    applyToServiceCharge: false,
    applyToResortFee: false,
    applyToCityTax: false,
    applyToAdditionalServices: true,
  },
  serviceCharge: {
    enabled: false,
    rate: 0,
    appliesTo: 'roomOnly',
    taxable: false,
  },
  resortFee: {
    enabled: false,
    amount: 0,
    basis: 'perRoomPerNight',
    taxable: false,
  },
  cityTax: {
    enabled: false,
    amount: 0,
    basis: 'perGuestPerNight',
    exemptChildren: false,
    taxable: false,
  },
  cancellationFee: {
    enabled: false,
    percentage: 0,
    basis: 'roomSubtotal',
    freeCancellationHours: 24,
  },
  calculationPreferences: {
    includeAdditionalServicesInServiceCharge: false,
    discountApplication: 'afterServiceCharge',
    discountTaxApplication: 'afterTax',
    eligibleServiceCategories: ['service', 'food', 'laundry', 'restaurant', 'other'],
  },
};
