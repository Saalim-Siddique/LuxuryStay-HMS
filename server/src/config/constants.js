'use strict';

// ── Roles ────────────────────────────────────────────────────────────────────
const ROLES = Object.freeze({
  SUPER_ADMIN: 'superAdmin',
  HOTEL_ADMIN: 'hotelAdmin',
  STAFF: 'staff',
  GUEST: 'guest',
});

// Roles stored on staff accounts (guests live in their own collection).
const STAFF_ROLES = Object.freeze([
  ROLES.SUPER_ADMIN,
  ROLES.HOTEL_ADMIN,
  ROLES.STAFF,
]);

const USER_ROLES = Object.freeze([
  ...STAFF_ROLES,
  ROLES.GUEST,
]);

// Legacy role mapping for backward-compatible reads and non-destructive migration.
const LEGACY_ROLES = Object.freeze({
  MANAGER: 'manager',
  RECEPTIONIST: 'receptionist',
  HOUSEKEEPING: 'housekeeping',
});

const ROLE_LABELS = Object.freeze({
  [ROLES.SUPER_ADMIN]: 'Super Admin',
  [ROLES.HOTEL_ADMIN]: 'Hotel Admin',
  [ROLES.STAFF]: 'Staff',
  [ROLES.GUEST]: 'Guest',
});

// Role hierarchy: higher index = higher privilege
const ROLE_HIERARCHY = [
  ROLES.GUEST,
  ROLES.STAFF,
  ROLES.HOTEL_ADMIN,
  ROLES.SUPER_ADMIN,
];

// ── Staff Permission Groups ──────────────────────────────────────────────────
const PERMISSION_GROUPS = Object.freeze({
  FRONT_DESK: 'frontDesk',
  HOUSEKEEPING: 'housekeeping',
  OPERATIONS: 'operations',
});

const PERMISSION_GROUP_LIST = Object.freeze([
  PERMISSION_GROUPS.FRONT_DESK,
  PERMISSION_GROUPS.HOUSEKEEPING,
  PERMISSION_GROUPS.OPERATIONS,
]);

const PERMISSION_GROUP_META = Object.freeze({
  [PERMISSION_GROUPS.FRONT_DESK]: Object.freeze({
    key: PERMISSION_GROUPS.FRONT_DESK,
    label: 'Front Desk',
    description: 'Guest profiles, reservations, room assignment, check-in/out, invoices, and payments.',
  }),
  [PERMISSION_GROUPS.HOUSEKEEPING]: Object.freeze({
    key: PERMISSION_GROUPS.HOUSEKEEPING,
    label: 'Housekeeping',
    description: 'Assigned rooms, cleaning tasks, room cleaning status, and maintenance reporting.',
  }),
  [PERMISSION_GROUPS.OPERATIONS]: Object.freeze({
    key: PERMISSION_GROUPS.OPERATIONS,
    label: 'Operations',
    description: 'Service requests, maintenance coordination, additional services, and housekeeping supervision.',
  }),
});

const LEGACY_ROLE_MIGRATION_MAP = Object.freeze({
  [LEGACY_ROLES.MANAGER]: Object.freeze({
    role: ROLES.STAFF,
    permissionGroups: Object.freeze([PERMISSION_GROUPS.OPERATIONS]),
  }),
  [LEGACY_ROLES.RECEPTIONIST]: Object.freeze({
    role: ROLES.STAFF,
    permissionGroups: Object.freeze([PERMISSION_GROUPS.FRONT_DESK]),
  }),
  [LEGACY_ROLES.HOUSEKEEPING]: Object.freeze({
    role: ROLES.STAFF,
    permissionGroups: Object.freeze([PERMISSION_GROUPS.HOUSEKEEPING]),
  }),
});

// ── Token types ──────────────────────────────────────────────────────────────
const TOKEN_TYPE = Object.freeze({
  STAFF: 'staff',
  GUEST: 'guest',
});

// ── Permissions ──────────────────────────────────────────────────────────────
const PERMISSIONS = Object.freeze({
  HOTEL_READ: 'hotels:read',
  HOTEL_WRITE: 'hotels:write',
  HOTEL_DELETE: 'hotels:delete',

  USER_READ: 'users:read',
  USER_WRITE: 'users:write',
  USER_DELETE: 'users:delete',

  GUEST_READ: 'guests:read',
  GUEST_WRITE: 'guests:write',
  GUEST_DELETE: 'guests:delete',

  ROOM_READ: 'rooms:read',
  ROOM_WRITE: 'rooms:write',

  BOOKING_READ: 'bookings:read',
  BOOKING_WRITE: 'bookings:write',

  PAYMENT_READ: 'payments:read',
  PAYMENT_WRITE: 'payments:write',
  PAYMENT_REFUND: 'payments:refund',

  INVOICE_READ: 'invoices:read',
  INVOICE_WRITE: 'invoices:write',
  INVOICE_ADMIN: 'invoices:admin',

  HOUSEKEEPING_READ: 'housekeeping:read',
  HOUSEKEEPING_WRITE: 'housekeeping:write',
  HOUSEKEEPING_SUPERVISE: 'housekeeping:supervise',

  MAINTENANCE_READ: 'maintenance:read',
  MAINTENANCE_WRITE: 'maintenance:write',
  MAINTENANCE_SUPERVISE: 'maintenance:supervise',

  SERVICE_READ: 'services:read',
  SERVICE_WRITE: 'services:write',

  SERVICE_REQUEST_READ: 'serviceRequests:read',
  SERVICE_REQUEST_WRITE: 'serviceRequests:write',

  NOTIFICATION_READ: 'notifications:read',
  NOTIFICATION_WRITE: 'notifications:write',

  FEEDBACK_READ: 'feedback:read',
  FEEDBACK_WRITE: 'feedback:write',

  SETTINGS_READ: 'settings:read',
  SETTINGS_WRITE: 'settings:write',
  CMS_READ: 'cms:read',
  CMS_WRITE: 'cms:write',
  CMS_PUBLISH: 'cms:publish',
  MEDIA_WRITE: 'media:write',
  AUDIT_READ: 'auditLogs:read',
  REPORT_READ: 'reports:read',
  DASHBOARD_READ: 'dashboard:read',

  SELF_READ: 'self:read',
  SELF_WRITE: 'self:write',
});

const PERMISSION_GROUP_PERMISSIONS = Object.freeze({
  [PERMISSION_GROUPS.FRONT_DESK]: Object.freeze([
    PERMISSIONS.HOTEL_READ,
    PERMISSIONS.GUEST_READ,
    PERMISSIONS.GUEST_WRITE,
    PERMISSIONS.ROOM_READ,
    PERMISSIONS.BOOKING_READ,
    PERMISSIONS.BOOKING_WRITE,
    PERMISSIONS.INVOICE_READ,
    PERMISSIONS.INVOICE_WRITE,
    PERMISSIONS.PAYMENT_READ,
    PERMISSIONS.PAYMENT_WRITE,
    PERMISSIONS.SERVICE_READ,
    PERMISSIONS.SERVICE_REQUEST_READ,
    PERMISSIONS.SERVICE_REQUEST_WRITE,
    PERMISSIONS.NOTIFICATION_READ,
    PERMISSIONS.NOTIFICATION_WRITE,
    PERMISSIONS.FEEDBACK_READ,
    PERMISSIONS.DASHBOARD_READ,
  ]),
  [PERMISSION_GROUPS.HOUSEKEEPING]: Object.freeze([
    PERMISSIONS.ROOM_READ,
    PERMISSIONS.HOUSEKEEPING_READ,
    PERMISSIONS.HOUSEKEEPING_WRITE,
    PERMISSIONS.MAINTENANCE_READ,
    PERMISSIONS.MAINTENANCE_WRITE,
    PERMISSIONS.NOTIFICATION_READ,
    PERMISSIONS.DASHBOARD_READ,
  ]),
  [PERMISSION_GROUPS.OPERATIONS]: Object.freeze([
    PERMISSIONS.HOTEL_READ,
    PERMISSIONS.ROOM_READ,
    PERMISSIONS.SERVICE_READ,
    PERMISSIONS.SERVICE_WRITE,
    PERMISSIONS.SERVICE_REQUEST_READ,
    PERMISSIONS.SERVICE_REQUEST_WRITE,
    PERMISSIONS.MAINTENANCE_READ,
    PERMISSIONS.MAINTENANCE_WRITE,
    PERMISSIONS.MAINTENANCE_SUPERVISE,
    PERMISSIONS.HOUSEKEEPING_READ,
    PERMISSIONS.HOUSEKEEPING_WRITE,
    PERMISSIONS.HOUSEKEEPING_SUPERVISE,
    PERMISSIONS.NOTIFICATION_READ,
    PERMISSIONS.NOTIFICATION_WRITE,
    PERMISSIONS.DASHBOARD_READ,
  ]),
});

// Explicit individual permissions a Hotel Admin or Super Admin may optionally grant to Staff.
const STAFF_GRANTABLE_PERMISSIONS = Object.freeze([
  PERMISSIONS.GUEST_READ,
  PERMISSIONS.GUEST_WRITE,
  PERMISSIONS.ROOM_READ,
  PERMISSIONS.ROOM_WRITE,
  PERMISSIONS.BOOKING_READ,
  PERMISSIONS.BOOKING_WRITE,
  PERMISSIONS.INVOICE_READ,
  PERMISSIONS.INVOICE_WRITE,
  PERMISSIONS.INVOICE_ADMIN,
  PERMISSIONS.PAYMENT_READ,
  PERMISSIONS.PAYMENT_WRITE,
  PERMISSIONS.PAYMENT_REFUND,
  PERMISSIONS.HOUSEKEEPING_READ,
  PERMISSIONS.HOUSEKEEPING_WRITE,
  PERMISSIONS.HOUSEKEEPING_SUPERVISE,
  PERMISSIONS.MAINTENANCE_READ,
  PERMISSIONS.MAINTENANCE_WRITE,
  PERMISSIONS.MAINTENANCE_SUPERVISE,
  PERMISSIONS.SERVICE_READ,
  PERMISSIONS.SERVICE_WRITE,
  PERMISSIONS.SERVICE_REQUEST_READ,
  PERMISSIONS.SERVICE_REQUEST_WRITE,
  PERMISSIONS.FEEDBACK_READ,
  PERMISSIONS.FEEDBACK_WRITE,
  PERMISSIONS.NOTIFICATION_READ,
  PERMISSIONS.NOTIFICATION_WRITE,
  PERMISSIONS.REPORT_READ,
]);

// Base role permissions. '*' means every permission.
const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.SUPER_ADMIN]: ['*'],
  [ROLES.HOTEL_ADMIN]: [
    PERMISSIONS.HOTEL_READ,
    PERMISSIONS.HOTEL_WRITE,
    PERMISSIONS.USER_READ,
    PERMISSIONS.USER_WRITE,
    PERMISSIONS.GUEST_READ,
    PERMISSIONS.GUEST_WRITE,
    PERMISSIONS.ROOM_READ,
    PERMISSIONS.ROOM_WRITE,
    PERMISSIONS.BOOKING_READ,
    PERMISSIONS.BOOKING_WRITE,
    PERMISSIONS.PAYMENT_READ,
    PERMISSIONS.PAYMENT_WRITE,
    PERMISSIONS.PAYMENT_REFUND,
    PERMISSIONS.INVOICE_READ,
    PERMISSIONS.INVOICE_WRITE,
    PERMISSIONS.INVOICE_ADMIN,
    PERMISSIONS.HOUSEKEEPING_READ,
    PERMISSIONS.HOUSEKEEPING_WRITE,
    PERMISSIONS.HOUSEKEEPING_SUPERVISE,
    PERMISSIONS.MAINTENANCE_READ,
    PERMISSIONS.MAINTENANCE_WRITE,
    PERMISSIONS.MAINTENANCE_SUPERVISE,
    PERMISSIONS.SERVICE_READ,
    PERMISSIONS.SERVICE_WRITE,
    PERMISSIONS.SERVICE_REQUEST_READ,
    PERMISSIONS.SERVICE_REQUEST_WRITE,
    PERMISSIONS.NOTIFICATION_READ,
    PERMISSIONS.NOTIFICATION_WRITE,
    PERMISSIONS.FEEDBACK_READ,
    PERMISSIONS.FEEDBACK_WRITE,
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.SETTINGS_WRITE,
    PERMISSIONS.CMS_READ,
    PERMISSIONS.CMS_WRITE,
    PERMISSIONS.CMS_PUBLISH,
    PERMISSIONS.MEDIA_WRITE,
    PERMISSIONS.AUDIT_READ,
    PERMISSIONS.REPORT_READ,
    PERMISSIONS.DASHBOARD_READ,
  ],
  [ROLES.STAFF]: [PERMISSIONS.DASHBOARD_READ, PERMISSIONS.NOTIFICATION_READ],
  [ROLES.GUEST]: [
    PERMISSIONS.SELF_READ,
    PERMISSIONS.SELF_WRITE,
    PERMISSIONS.SERVICE_READ,
    PERMISSIONS.SERVICE_REQUEST_READ,
    PERMISSIONS.SERVICE_REQUEST_WRITE,
    PERMISSIONS.NOTIFICATION_READ,
    PERMISSIONS.FEEDBACK_READ,
    PERMISSIONS.FEEDBACK_WRITE,
    PERMISSIONS.DASHBOARD_READ,
  ],
});

const normalizeRoleAndGroups = (accountOrRole, permissionGroups = [], customPermissions = []) => {
  const rawRole =
    accountOrRole && typeof accountOrRole === 'object' ? accountOrRole.role : accountOrRole;
  const rawGroups =
    accountOrRole && typeof accountOrRole === 'object'
      ? accountOrRole.permissionGroups || []
      : permissionGroups || [];
  const rawCustom =
    accountOrRole && typeof accountOrRole === 'object'
      ? accountOrRole.customPermissions || []
      : customPermissions || [];

  const legacy = LEGACY_ROLE_MIGRATION_MAP[rawRole];
  if (legacy) {
    const groups = rawGroups.length > 0 ? rawGroups : legacy.permissionGroups;
    return {
      role: legacy.role,
      permissionGroups: groups.filter((g) => PERMISSION_GROUP_LIST.includes(g)),
      customPermissions: rawCustom.filter((p) => STAFF_GRANTABLE_PERMISSIONS.includes(p)),
    };
  }

  return {
    role: rawRole,
    permissionGroups: (Array.isArray(rawGroups) ? rawGroups : []).filter((g) =>
      PERMISSION_GROUP_LIST.includes(g)
    ),
    customPermissions: (Array.isArray(rawCustom) ? rawCustom : []).filter((p) =>
      STAFF_GRANTABLE_PERMISSIONS.includes(p)
    ),
  };
};

const resolveUserPermissions = (accountOrRole, permissionGroups = [], customPermissions = []) => {
  const normalized = normalizeRoleAndGroups(accountOrRole, permissionGroups, customPermissions);
  if (!normalized.role) return [];
  if (normalized.role === ROLES.SUPER_ADMIN) return ['*'];
  if (normalized.role === ROLES.HOTEL_ADMIN || normalized.role === ROLES.GUEST) {
    return [...(ROLE_PERMISSIONS[normalized.role] || [])];
  }
  if (normalized.role === ROLES.STAFF) {
    const set = new Set([PERMISSIONS.DASHBOARD_READ]);
    for (const group of normalized.permissionGroups) {
      for (const perm of PERMISSION_GROUP_PERMISSIONS[group] || []) {
        set.add(perm);
      }
    }
    for (const perm of normalized.customPermissions) {
      set.add(perm);
    }
    return [...set];
  }
  return [];
};

const hasPermission = (accountOrRole, permission) => {
  if (!accountOrRole) return false;
  const granted = resolveUserPermissions(accountOrRole);
  return granted.includes('*') || granted.includes(permission);
};

const hasAnyPermission = (accountOrRole, permissions = []) =>
  permissions.some((p) => hasPermission(accountOrRole, p));

const hasPermissionGroup = (account, group) => {
  if (!account) return false;
  const normalized = normalizeRoleAndGroups(account);
  if (normalized.role === ROLES.SUPER_ADMIN || normalized.role === ROLES.HOTEL_ADMIN) return true;
  return normalized.permissionGroups.includes(group);
};

// ── Auth limits ──────────────────────────────────────────────────────────────
const AUTH = Object.freeze({
  PASSWORD_MIN_LENGTH: 8,
  PASSWORD_MAX_LENGTH: 128,
  SUPER_ADMIN_PASSWORD_MIN_LENGTH: 12,
  IDENTIFIER_MAX_LENGTH: 254,
  NAME_MAX_LENGTH: 60,
});

// ── Booking statuses ─────────────────────────────────────────────────────────
const BOOKING_STATUS = Object.freeze({
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  CHECKED_IN: 'checkedIn',
  CHECKED_OUT: 'checkedOut',
  CANCELLED: 'cancelled',
  NO_SHOW: 'noShow',
});

const BOOKING_SOURCE = Object.freeze({
  WALK_IN: 'walk-in',
  ONLINE: 'online',
  PHONE: 'phone',
  OTA: 'ota',
});

// ── Invoice statuses & line item categories ───────────────────────────────────
const INVOICE_STATUS = Object.freeze({
  DRAFT: 'draft',
  ISSUED: 'issued',
  PARTIALLY_PAID: 'partiallyPaid',
  PAID: 'paid',
  VOID: 'void',
});

const INVOICE_LINE_CATEGORY = Object.freeze({
  ROOM: 'room',
  SERVICE: 'service',
  FOOD: 'food',
  LAUNDRY: 'laundry',
  RESTAURANT: 'restaurant',
  SERVICE_CHARGE: 'serviceCharge',
  RESORT_FEE: 'resortFee',
  CITY_TAX: 'cityTax',
  CANCELLATION_FEE: 'cancellationFee',
  TAX: 'tax',
  DISCOUNT: 'discount',
  OTHER: 'other',
});

const ADDITIONAL_SERVICE_LINE_CATEGORIES = Object.freeze([
  INVOICE_LINE_CATEGORY.SERVICE,
  INVOICE_LINE_CATEGORY.FOOD,
  INVOICE_LINE_CATEGORY.LAUNDRY,
  INVOICE_LINE_CATEGORY.RESTAURANT,
  INVOICE_LINE_CATEGORY.OTHER,
]);

const PRICING_POLICY_ENUMS = Object.freeze({
  SERVICE_CHARGE_APPLIES_TO: Object.freeze({
    ROOM_ONLY: 'roomOnly',
    ROOM_AND_SERVICES: 'roomAndServices',
  }),
  RESORT_FEE_BASIS: Object.freeze({
    PER_ROOM_PER_NIGHT: 'perRoomPerNight',
    PER_GUEST_PER_NIGHT: 'perGuestPerNight',
  }),
  CITY_TAX_BASIS: Object.freeze({
    PER_ADULT_PER_NIGHT: 'perAdultPerNight',
    PER_CHILD_PER_NIGHT: 'perChildPerNight',
    PER_GUEST_PER_NIGHT: 'perGuestPerNight',
  }),
  CANCELLATION_FEE_BASIS: Object.freeze({
    ROOM_SUBTOTAL: 'roomSubtotal',
    DISCOUNTED_ROOM_SUBTOTAL: 'discountedRoomSubtotal',
    TOTAL_BOOKING_AMOUNT: 'totalBookingAmount',
  }),
  DISCOUNT_APPLICATION: Object.freeze({
    BEFORE_SERVICE_CHARGE: 'beforeServiceCharge',
    AFTER_SERVICE_CHARGE: 'afterServiceCharge',
  }),
  DISCOUNT_TAX_APPLICATION: Object.freeze({
    BEFORE_TAX: 'beforeTax',
    AFTER_TAX: 'afterTax',
  }),
});

// ── Room statuses ─────────────────────────────────────────────────────────────
const ROOM_STATUS = Object.freeze({
  AVAILABLE: 'available',
  OCCUPIED: 'occupied',
  RESERVED: 'reserved',
  MAINTENANCE: 'maintenance',
  OUT_OF_ORDER: 'outOfOrder',
});

// ── Housekeeping statuses & tasks ────────────────────────────────────────────
const HOUSEKEEPING_STATUS = Object.freeze({
  CLEAN: 'clean',
  DIRTY: 'dirty',
  INSPECTING: 'inspecting',
  OUT_OF_SERVICE: 'outOfService',
});

const HOUSEKEEPING_TASK_TYPE = Object.freeze({
  CHECKOUT_CLEANING: 'checkoutCleaning',
  REGULAR_CLEANING: 'regularCleaning',
  DEEP_CLEANING: 'deepCleaning',
  INSPECTION: 'inspection',
  MAINTENANCE_CLEANING: 'maintenanceCleaning',
  TURNDOWN: 'turndown',
  OTHER: 'other',
});

const HOUSEKEEPING_PRIORITY = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  URGENT: 'urgent',
});

const HOUSEKEEPING_TASK_STATUS = Object.freeze({
  PENDING: 'pending',
  IN_PROGRESS: 'inProgress',
  COMPLETED: 'completed',
  VERIFIED: 'verified',
  SKIPPED: 'skipped',
  CANCELLED: 'cancelled',
});

// ── Maintenance enums ────────────────────────────────────────────────────────
const MAINTENANCE_PRIORITY = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
});

const MAINTENANCE_CATEGORY = Object.freeze({
  PLUMBING: 'plumbing',
  ELECTRICAL: 'electrical',
  HVAC: 'hvac',
  FURNITURE: 'furniture',
  APPLIANCE: 'appliance',
  STRUCTURAL: 'structural',
  SAFETY: 'safety',
  IT: 'it',
  CLEANING: 'cleaning',
  OTHER: 'other',
});

const MAINTENANCE_STATUS = Object.freeze({
  OPEN: 'open',
  ASSIGNED: 'assigned',
  IN_PROGRESS: 'inProgress',
  ON_HOLD: 'onHold',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

// ── Services & service requests ──────────────────────────────────────────────
const SERVICE_CATEGORY = Object.freeze({
  ROOM_SERVICE: 'roomService',
  LAUNDRY: 'laundry',
  RESTAURANT: 'restaurant',
  DINING: 'dining',
  SPA: 'spa',
  TRANSPORT: 'transport',
  ACTIVITY: 'activity',
  OTHER: 'other',
});

const SERVICE_REQUEST_STATUS = Object.freeze({
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  ASSIGNED: 'assigned',
  IN_PROGRESS: 'inProgress',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
});

// ── Notifications ────────────────────────────────────────────────────────────
const NOTIFICATION_TYPE = Object.freeze({
  BOOKING: 'booking',
  PAYMENT: 'payment',
  INVOICE: 'invoice',
  HOUSEKEEPING: 'housekeeping',
  MAINTENANCE: 'maintenance',
  SERVICE: 'service',
  SERVICE_REQUEST: 'serviceRequest',
  FEEDBACK: 'feedback',
  SYSTEM: 'system',
});

const NOTIFICATION_RECIPIENT_TYPE = Object.freeze({
  USER: 'user',
  GUEST: 'guest',
});

// ── Payment methods ──────────────────────────────────────────────────────────
const PAYMENT_METHOD = Object.freeze({
  CASH: 'cash',
  CARD: 'card',
  BANK_TRANSFER: 'bankTransfer',
  ONLINE: 'online',
  VOUCHER: 'voucher',
});

// ── Payment statuses ─────────────────────────────────────────────────────────
const PAYMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  COMPLETED: 'completed',
  FAILED: 'failed',
  PARTIALLY_REFUNDED: 'partiallyRefunded',
  REFUNDED: 'refunded',
});

// ── Pagination defaults ──────────────────────────────────────────────────────
const PAGINATION = Object.freeze({
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
});

// ── Default settings ─────────────────────────────────────────────────────────
const DEFAULT_SETTINGS = Object.freeze({
  MIN_ADVANCE_BOOKING_HOURS: 2,
  MAX_ADVANCE_BOOKING_DAYS: 365,
  CANCELLATION_WINDOW_HOURS: 24,
  CANCELLATION_FEE_PERCENT: 0,
  INVOICE_PREFIX: 'INV',
  BOOKING_PREFIX: 'BK',
  DEFAULT_CURRENCY: 'PKR',
  TAX_RATE: 0,
  SERVICE_CHARGE_RATE: 0,
  CHECK_IN_TIME: '14:00',
  CHECK_OUT_TIME: '11:00',
});

const DEFAULT_PRICING_POLICY = Object.freeze({
  standardTax: Object.freeze({
    enabled: false,
    rate: 0,
    applyToServiceCharge: false,
    applyToResortFee: false,
    applyToCityTax: false,
    applyToAdditionalServices: true,
  }),
  serviceCharge: Object.freeze({
    enabled: false,
    rate: 0,
    appliesTo: PRICING_POLICY_ENUMS.SERVICE_CHARGE_APPLIES_TO.ROOM_ONLY,
    taxable: false,
  }),
  resortFee: Object.freeze({
    enabled: false,
    amount: 0,
    basis: PRICING_POLICY_ENUMS.RESORT_FEE_BASIS.PER_ROOM_PER_NIGHT,
    taxable: false,
  }),
  cityTax: Object.freeze({
    enabled: false,
    amount: 0,
    basis: PRICING_POLICY_ENUMS.CITY_TAX_BASIS.PER_GUEST_PER_NIGHT,
    exemptChildren: false,
    taxable: false,
  }),
  cancellationFee: Object.freeze({
    enabled: false,
    percentage: 0,
    basis: PRICING_POLICY_ENUMS.CANCELLATION_FEE_BASIS.ROOM_SUBTOTAL,
    freeCancellationHours: 24,
  }),
  calculationPreferences: Object.freeze({
    includeAdditionalServicesInServiceCharge: false,
    discountApplication: PRICING_POLICY_ENUMS.DISCOUNT_APPLICATION.AFTER_SERVICE_CHARGE,
    discountTaxApplication: PRICING_POLICY_ENUMS.DISCOUNT_TAX_APPLICATION.AFTER_TAX,
    eligibleServiceCategories: Object.freeze([...ADDITIONAL_SERVICE_LINE_CATEGORIES]),
  }),
});

// ── CMS enums ─────────────────────────────────────────────────────────────────
const CMS_SCOPE = Object.freeze({
  GLOBAL: 'global',
  HOTEL: 'hotel',
});

const CMS_STATUS = Object.freeze({
  DRAFT: 'draft',
  PUBLISHED: 'published',
});

const CMS_CONTENT_TYPE = Object.freeze({
  EXPERIENCE: 'experience',
  OFFER: 'offer',
  FACILITY: 'facility',
  TESTIMONIAL: 'testimonial',
  BANNER: 'banner',
  GALLERY_PLATE: 'gallery_plate',
  INFO_BLOCK: 'info_block',
});

module.exports = {
  ROLES,
  STAFF_ROLES,
  USER_ROLES,
  LEGACY_ROLES,
  LEGACY_ROLE_MIGRATION_MAP,
  ROLE_LABELS,
  ROLE_HIERARCHY,
  PERMISSION_GROUPS,
  PERMISSION_GROUP_LIST,
  PERMISSION_GROUP_META,
  PERMISSION_GROUP_PERMISSIONS,
  STAFF_GRANTABLE_PERMISSIONS,
  TOKEN_TYPE,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  normalizeRoleAndGroups,
  resolveUserPermissions,
  hasPermission,
  hasAnyPermission,
  hasPermissionGroup,
  AUTH,
  BOOKING_STATUS,
  BOOKING_SOURCE,
  INVOICE_STATUS,
  INVOICE_LINE_CATEGORY,
  ADDITIONAL_SERVICE_LINE_CATEGORIES,
  PRICING_POLICY_ENUMS,
  ROOM_STATUS,
  HOUSEKEEPING_STATUS,
  HOUSEKEEPING_TASK_TYPE,
  HOUSEKEEPING_PRIORITY,
  HOUSEKEEPING_TASK_STATUS,
  MAINTENANCE_PRIORITY,
  MAINTENANCE_CATEGORY,
  MAINTENANCE_STATUS,
  SERVICE_CATEGORY,
  SERVICE_REQUEST_STATUS,
  NOTIFICATION_TYPE,
  NOTIFICATION_RECIPIENT_TYPE,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  PAGINATION,
  DEFAULT_SETTINGS,
  DEFAULT_PRICING_POLICY,
  CMS_SCOPE,
  CMS_STATUS,
  CMS_CONTENT_TYPE,
};
