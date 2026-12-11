import {
  HOUSEKEEPING_PRIORITY,
  HOUSEKEEPING_TASK_TYPE,
  MAINTENANCE_CATEGORY,
  MAINTENANCE_PRIORITY,
  PAYMENT_METHOD,
  ROLES,
  SERVICE_CATEGORY,
  hasAnyPermission,
} from '../../utils/constants';

export const PORTAL_CONFIG = {
  [ROLES.SUPER_ADMIN]: {
    base: '/super-admin',
    label: 'Chain Management',
    title: 'Super Admin',
    links: [
      ['overview', 'Dashboard'],
      ['hotels', 'Hotels'],
      ['guests', 'Guest Management'],
      ['users', 'Users'],
      ['reports', 'Reports'],
      ['notifications', 'Notifications'],
      ['settings', 'Settings'],
    ],
    extraSections: ['profile', 'audit'],
  },
  [ROLES.HOTEL_ADMIN]: {
    base: '/hotel-admin',
    label: 'Hotel Management',
    title: 'Hotel Admin',
    links: [
      ['overview', 'Dashboard'],
      ['reservations', 'Reservations'],
      ['rooms', 'Rooms'],
      ['guests', 'Guests'],
      ['users', 'Staff'],
      ['housekeeping', 'Housekeeping'],
      ['maintenance', 'Maintenance'],
      ['services', 'Services'],
      ['billing', 'Invoices & Payments'],
      ['reports', 'Reports'],
      ['feedback', 'Feedback'],
      ['settings', 'Settings'],
    ],
    extraSections: ['notifications', 'profile'],
  },
  [ROLES.STAFF]: {
    base: '/staff',
    label: 'Hotel Staff',
    title: 'Staff Portal',
    links: [
      ['overview', 'Dashboard'],
      ['reservations', 'Reservations'],
      ['rooms', 'Rooms'],
      ['guests', 'Guests'],
      ['housekeeping', 'Housekeeping'],
      ['maintenance', 'Maintenance'],
      ['services', 'Services'],
      ['billing', 'Invoices & Payments'],
      ['reports', 'Reports'],
      ['notifications', 'Notifications'],
      ['profile', 'My Profile'],
    ],
    extraSections: [],
  },
  [ROLES.GUEST]: {
    base: '/guest',
    label: 'Guest Portal',
    title: 'Guest',
    links: [
      ['overview', 'Dashboard'],
      ['bookings', 'My Bookings'],
      ['find-hotel', 'Find a Hotel'],
      ['services', 'Services'],
      ['invoices', 'Invoices'],
      ['profile', 'My Profile'],
      ['feedback', 'Feedback'],
    ],
    extraSections: ['notifications'],
  },
};

export const STAFF_SECTION_PERMISSIONS = {
  overview: [], // Always accessible to authenticated Staff
  reservations: ['bookings:read'],
  rooms: ['rooms:read'],
  guests: ['guests:read'],
  housekeeping: ['housekeeping:read', 'housekeeping:write', 'housekeeping:supervise'],
  maintenance: ['maintenance:read', 'maintenance:write', 'maintenance:supervise'],
  services: ['serviceRequests:read', 'services:read'],
  billing: ['invoices:read', 'payments:read'],
  reports: ['reports:read'],
  notifications: ['notifications:read'],
  profile: [],
};

export const canAccessPortalSection = (user, sectionKey) => {
  if (!user) return false;
  if (user.role === ROLES.SUPER_ADMIN || user.role === ROLES.HOTEL_ADMIN || user.role === ROLES.GUEST) {
    return true;
  }
  if (user.role === ROLES.STAFF) {
    const reqPerms = STAFF_SECTION_PERMISSIONS[sectionKey];
    if (!reqPerms) return false;
    if (reqPerms.length === 0) return true;
    return hasAnyPermission(user, reqPerms);
  }
  return false;
};

export const getVisiblePortalLinks = (user) => {
  if (!user) return [];
  const cfg = PORTAL_CONFIG[user.role];
  if (!cfg) return [];
  if (user.role !== ROLES.STAFF) return cfg.links;
  return cfg.links.filter(([key]) => canAccessPortalSection(user, key));
};

export const resolveSectionAlias = (rawSection, role) => {
  const key = rawSection || 'overview';
  if (key === 'chain') return { section: 'hotels' };
  if (key === 'staff' || key === 'permissions') return { section: 'users' };
  if (key === 'bookings' && role !== ROLES.GUEST) return { section: 'reservations' };
  if (['availability', 'check-in', 'check-out', 'cancellations'].includes(key)) {
    return {
      section: 'reservations',
      subTab: key === 'availability' ? 'availability' : key === 'check-in' ? 'arrivals' : key === 'check-out' ? 'inHouse' : 'all',
    };
  }
  if (key === 'room-types') return { section: 'rooms', subTab: 'room-types' };
  if (key === 'occupancy') return { section: 'rooms' };
  if (key === 'service-requests') return { section: 'services', subTab: 'requests' };
  if (key === 'revenue') return { section: role === ROLES.SUPER_ADMIN ? 'reports' : 'billing' };
  if ((key === 'invoices' || key === 'payments') && role !== ROLES.GUEST) {
    if (role === ROLES.SUPER_ADMIN) return { section: 'reports' };
    return { section: 'billing', subTab: key };
  }
  if (key === 'payments' && role === ROLES.GUEST) {
    return { section: 'invoices', subTab: 'payments' };
  }
  if (['tasks', 'history', 'operations'].includes(key)) return { section: 'housekeeping' };
  if (key === 'audit') return { section: 'settings', subTab: 'audit' };
  return { section: key };
};

export const TITLES = {
  overview: ['Dashboard', 'Your daily priorities at a glance.'],
  hotels: ['Hotels', 'Manage registered hotel properties and settings.'],
  users: ['Staff & Users', 'Manage accounts and staff permission groups.'],
  guests: ['Guests', 'Search guest profiles and stay history.'],
  rooms: ['Rooms & Room Types', 'Manage rooms, cleaning status, and categories.'],
  reservations: ['Reservations', 'Create bookings, check availability, assign rooms, and process check-in/out.'],
  bookings: ['My Bookings', 'View your upcoming, active, and past stays.'],
  'find-hotel': ['Find a Hotel', 'Explore registered hotels and book your next stay.'],
  billing: ['Invoices & Payments', 'Review guest bills, apply adjustments, and record PKR payments.'],
  invoices: ['Invoices & Payments', 'Review your stay bills and payment history.'],
  services: ['Services', 'Coordinate additional services and handle guest requests.'],
  housekeeping: ['Housekeeping', 'Track room cleaning tasks and verify completed rooms.'],
  maintenance: ['Maintenance', 'Report, assign, and resolve property maintenance issues.'],
  feedback: ['Feedback', 'View guest reviews and stay ratings.'],
  reports: ['Reports', 'View occupancy, booking, and PKR revenue summaries.'],
  settings: ['Settings', 'Manage operational settings, security, and system logs.'],
  notifications: ['Notifications', 'Recent updates relevant to your role.'],
  profile: ['My Profile', 'Keep your personal contact details and preferences up to date.'],
};

export const FEATURE_MATRIX_LABELS = [
  ['frontDesk', 'Front Desk'],
  ['housekeeping', 'Housekeeping'],
  ['operations', 'Operations'],
];

export const TASK_TYPE_OPTIONS = [
  [HOUSEKEEPING_TASK_TYPE.REGULAR_CLEANING, 'Regular Cleaning'],
  [HOUSEKEEPING_TASK_TYPE.CHECKOUT_CLEANING, 'Checkout Cleaning'],
  [HOUSEKEEPING_TASK_TYPE.DEEP_CLEANING, 'Deep Cleaning'],
  [HOUSEKEEPING_TASK_TYPE.INSPECTION, 'Inspection'],
  [HOUSEKEEPING_TASK_TYPE.MAINTENANCE_CLEANING, 'Maintenance Cleaning'],
  [HOUSEKEEPING_TASK_TYPE.TURNDOWN, 'Turndown'],
  [HOUSEKEEPING_TASK_TYPE.OTHER, 'Other'],
];

export const SERVICE_CATEGORY_OPTIONS = [
  [SERVICE_CATEGORY.ROOM_SERVICE, 'Room Service'],
  [SERVICE_CATEGORY.LAUNDRY, 'Laundry'],
  [SERVICE_CATEGORY.RESTAURANT, 'Restaurant'],
  [SERVICE_CATEGORY.DINING, 'Dining'],
  [SERVICE_CATEGORY.SPA, 'Spa'],
  [SERVICE_CATEGORY.TRANSPORT, 'Transport'],
  [SERVICE_CATEGORY.ACTIVITY, 'Activity'],
  [SERVICE_CATEGORY.OTHER, 'Other'],
];

export const MAINTENANCE_CATEGORY_OPTIONS = [
  [MAINTENANCE_CATEGORY.PLUMBING, 'Plumbing'],
  [MAINTENANCE_CATEGORY.ELECTRICAL, 'Electrical'],
  [MAINTENANCE_CATEGORY.HVAC, 'HVAC'],
  [MAINTENANCE_CATEGORY.FURNITURE, 'Furniture'],
  [MAINTENANCE_CATEGORY.APPLIANCE, 'Appliance'],
  [MAINTENANCE_CATEGORY.STRUCTURAL, 'Structural'],
  [MAINTENANCE_CATEGORY.SAFETY, 'Safety'],
  [MAINTENANCE_CATEGORY.IT, 'IT'],
  [MAINTENANCE_CATEGORY.CLEANING, 'Cleaning'],
  [MAINTENANCE_CATEGORY.OTHER, 'Other'],
];

export const MAINTENANCE_PRIORITY_OPTIONS = [
  [MAINTENANCE_PRIORITY.LOW, 'Low'],
  [MAINTENANCE_PRIORITY.MEDIUM, 'Medium'],
  [MAINTENANCE_PRIORITY.HIGH, 'High'],
  [MAINTENANCE_PRIORITY.CRITICAL, 'Critical'],
];

export const HOUSEKEEPING_PRIORITY_OPTIONS = [
  [HOUSEKEEPING_PRIORITY.LOW, 'Low'],
  [HOUSEKEEPING_PRIORITY.MEDIUM, 'Medium'],
  [HOUSEKEEPING_PRIORITY.HIGH, 'High'],
  [HOUSEKEEPING_PRIORITY.URGENT, 'Urgent'],
];

export const PAYMENT_METHOD_OPTIONS = [
  [PAYMENT_METHOD.CARD, 'Card'],
  [PAYMENT_METHOD.CASH, 'Cash'],
  [PAYMENT_METHOD.BANK_TRANSFER, 'Bank Transfer'],
  [PAYMENT_METHOD.ONLINE, 'Online'],
  [PAYMENT_METHOD.VOUCHER, 'Voucher'],
];

export const cleanLabel = (value) =>
  String(value ?? '—')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (letter) => letter.toUpperCase());

export const formatMoney = (amount, currency = 'PKR') => {
  const cur = currency || 'PKR';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: cur,
    minimumFractionDigits: cur === 'PKR' ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
};

export const toLocalDateInput = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const shiftDateInput = (dateValue, days) => {
  const date = new Date(`${dateValue}T00:00:00`);
  date.setDate(date.getDate() + days);
  return toLocalDateInput(date);
};

export const FORM_FIELDS = {
  hotels: [
    ['name', 'Property name', 'text', true],
    ['city', 'City', 'text', true],
    ['country', 'Country', 'text', true],
    ['phone', 'Phone', 'tel', true],
    ['email', 'Email', 'email', true],
    ['currency', 'Currency (3-letter)', 'text', false],
    ['starRating', 'Star rating (1-5)', 'number', false],
    ['coverImageFile', 'Cover image', 'file', false],
  ],
  users: [
    ['fullName', 'Full name', 'text', true],
    ['email', 'Email', 'email', true],
    ['password', 'Temporary password', 'password', true],
    ['role', 'Role', 'role', true],
    ['permissionGroups', 'Staff permission groups', 'permissionGroups', false],
    ['hotelId', 'Hotel assignment', 'hotel', false],
    ['phone', 'Phone', 'tel', false],
  ],
  guests: [
    ['firstName', 'First name', 'text', true],
    ['lastName', 'Last name', 'text', true],
    ['email', 'Email', 'email', true],
    ['password', 'Guest portal password', 'password', true],
    ['phone', 'Phone', 'tel', true],
    ['nationality', 'Nationality', 'text', false],
    ['idType', 'ID type', 'idType', false],
    ['idNumber', 'ID number', 'text', false],
  ],
  rooms: [
    ['roomNumber', 'Room number', 'text', true],
    ['roomTypeId', 'Room type', 'roomType', true],
    ['floor', 'Floor', 'number', false],
    ['status', 'Status', 'roomStatus', false],
    ['notes', 'Notes', 'text', false],
    ['roomImageFiles', 'Room photographs', 'file-multiple', false],
  ],
  roomTypes: [
    ['name', 'Room type name', 'text', true],
    ['basePrice', 'Nightly rate', 'number', true],
    ['maxOccupancy', 'Max occupancy', 'number', true],
    ['bedConfiguration', 'Bed configuration', 'text', false],
    ['size', 'Size (m²)', 'number', false],
    ['description', 'Description', 'textarea', false],
    ['roomImageFiles', 'Room photographs', 'file-multiple', false],
  ],
  bookings: [
    ['guestId', 'Guest', 'guest', true],
    ['hotelId', 'Property', 'hotel', true],
    ['roomTypeId', 'Room type', 'roomType', true],
    ['checkInDate', 'Check-in', 'date', true],
    ['checkOutDate', 'Check-out', 'date', true],
    ['roomId', 'Room (optional)', 'availableRoom', false],
    ['adults', 'Adults', 'number', true],
    ['children', 'Children', 'number', false],
    ['source', 'Source', 'bookingSource', false],
    ['specialRequests', 'Special requests', 'text', false],
  ],
  services: [
    ['name', 'Service name', 'text', true],
    ['category', 'Category', 'serviceCategory', true],
    ['price', 'Price', 'number', true],
    ['unit', 'Price unit', 'text', false],
    ['description', 'Description', 'text', false],
    ['eligibleForServiceCharge', 'Eligible for service charge', 'checkbox', false],
    ['isTaxable', 'Subject to standard tax', 'checkbox', false],
  ],
  serviceRequests: [
    ['bookingId', 'Active stay', 'guestStayBooking', true],
    ['serviceId', 'Service', 'service', true],
    ['quantity', 'Quantity', 'number', true],
    ['notes', 'Notes', 'text', false],
  ],
  housekeeping: [
    ['roomId', 'Room', 'room', true],
    ['taskType', 'Task type', 'taskType', true],
    ['priority', 'Priority', 'hkPriority', true],
    ['assignedTo', 'Assign attendant', 'housekeeper', false],
    ['notes', 'Notes', 'text', false],
  ],
  maintenance: [
    ['roomId', 'Room (optional)', 'room', false],
    ['location', 'Location', 'text', false],
    ['category', 'Category', 'maintCategory', true],
    ['priority', 'Priority', 'maintPriority', true],
    ['issue', 'Describe the issue', 'textarea', true],
    ['blocksRoom', 'Block room from bookings', 'checkbox', false],
  ],
  feedback: [
    ['bookingId', 'Completed stay', 'checkedOutBooking', true],
    ['overallRating', 'Rating out of 5', 'rating', true],
    ['title', 'Title', 'text', true],
    ['comment', 'Your feedback', 'textarea', true],
  ],
};

export const SECTION_COLLECTION = {
  hotels: 'hotels',
  'find-hotel': 'hotels',
  users: 'users',
  guests: 'guests',
  rooms: 'rooms',
  reservations: 'bookings',
  bookings: 'bookings',
  billing: 'invoices',
  invoices: 'invoices',
  services: 'serviceRequests',
  housekeeping: 'housekeeping',
  maintenance: 'maintenance',
  feedback: 'feedback',
  notifications: 'notifications',
  settings: 'settings',
};

export const SECTION_CREATE = {
  hotels: ['Add hotel', 'hotels'],
  users: ['Add user', 'users'],
  guests: ['Register guest', 'guests'],
  rooms: ['Add room', 'rooms'],
  reservations: ['New reservation', 'bookings'],
  bookings: ['New reservation', 'bookings'],
  services: ['Add service', 'services'],
  housekeeping: ['Create task', 'housekeeping'],
  maintenance: ['Report issue', 'maintenance'],
  feedback: ['Leave feedback', 'feedback'],
};

export const COLUMN_PRESETS = {
  hotels: ['coverImage', 'name', 'city', 'country', 'currency', 'starRating', 'isActive'],
  users: ['fullName', 'email', 'roleLabel', 'isActive'],
  guests: ['firstName', 'lastName', 'email', 'phone', 'associatedHotels', 'totalReservations', 'portalAccountStatus', 'portalAccountCreatedAt'],
  rooms: ['coverImage', 'roomNumber', 'roomTypeName', 'floor', 'status', 'housekeepingStatus', 'isActive'],
  roomTypes: ['coverImage', 'name', 'basePrice', 'maxOccupancy', 'bedConfiguration', 'isActive'],
  bookings: [
    'bookingNumber',
    'guestName',
    'roomNumber',
    'checkInDate',
    'checkOutDate',
    'status',
    'feesTotal',
    'taxAmount',
    'totalAmount',
  ],
  invoices: [
    'invoiceNumber',
    'bookingNumber',
    'guestName',
    'subtotal',
    'feesTotal',
    'taxAmount',
    'totalAmount',
    'balanceDue',
    'status',
  ],
  payments: ['referenceNumber', 'bookingNumber', 'invoiceNumber', 'amount', 'method', 'status', 'paidAt'],
  services: ['name', 'category', 'price', 'unit', 'isActive'],
  serviceRequests: ['requestNumber', 'serviceName', 'bookingNumber', 'status', 'totalPrice', 'requestedAt'],
  housekeeping: ['taskNumber', 'roomNumber', 'taskType', 'priority', 'status', 'checklistItems', 'assignedStaffName'],
  maintenance: ['ticketNumber', 'roomNumber', 'location', 'issue', 'priority', 'status', 'createdAt'],
  feedback: ['title', 'guestName', 'overallRating', 'comment', 'managementReply', 'moderationStatus'],
  notifications: ['title', 'message', 'isRead', 'createdAt'],
  audit: ['actorEmail', 'actorRole', 'action', 'targetCollection', 'createdAt'],
};

export const COLUMN_LABELS = {
  coverImage: 'Image',
  guestName: 'Guest',
  roomNumber: 'Room',
  roomTypeName: 'Room type',
  bookingNumber: 'Reservation',
  invoiceNumber: 'Invoice',
  serviceName: 'Service',
  assignedStaffName: 'Assigned',
  feesTotal: 'Fees',
  taxAmount: 'Tax',
};

export const MONEY_DISPLAY_FIELDS = new Set([
  'totalAmount',
  'amount',
  'balanceDue',
  'totalPrice',
  'price',
  'basePrice',
  'netAmount',
  'subtotal',
  'feesTotal',
  'taxAmount',
  'discountAmount',
  'serviceChargeAmount',
  'resortFeeAmount',
  'cityTaxAmount',
]);
