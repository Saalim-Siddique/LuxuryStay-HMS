import { useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiBell, FiChevronRight, FiLogOut, FiMenu } from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';
import { useHotel } from '../../context/HotelContext';
import { useBrand } from '../../context/BrandContext';
import {
  adminService,
  auditLogService,
  bookingService,
  checkInService,
  dashboardService,
  feedbackService,
  guestService,
  hotelService,
  housekeepingService,
  invoiceService,
  maintenanceService,
  notificationService,
  paymentService,
  reportService,
  roomService,
  roomTypeService,
  serviceCatalogService,
  serviceRequestService,
  settingsService,
  userService,
} from '../../services';
import {
  BOOKING_STATUS,
  HOUSEKEEPING_TASK_STATUS,
  INVOICE_STATUS,
  MAINTENANCE_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  PERMISSION_GROUPS,
  PERMISSION_GROUP_LABELS,
  PERMISSION_GROUP_LIST,
  ROLES,
  ROOM_STATUS,
  SERVICE_REQUEST_STATUS,
  hasAnyPermission,
  hasPermission,
  hasPermissionGroup,
} from '../../utils/constants';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import Card from '../../components/common/Card';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import EmptyState from '../../components/common/EmptyState';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import PageHeader from '../../components/common/PageHeader';
import Pagination from '../../components/common/Pagination';
import Table from '../../components/tables/Table';
import Input from '../../components/forms/Input';
import ImageUploadField from '../../components/forms/ImageUploadField';
import SearchInput from '../../components/forms/SearchInput';
import PortalOverview from './PortalOverview';
import {
  PortalPermissionsView,
  PortalReportsView,
  PortalSettingsView,
} from './PortalReportsAndSettings';
import { GuestProfileView, StaffProfileView } from './PortalProfileAndForms';
import GuestDetailsModal from './GuestDetailsModal';
import GuestSelectorField from './GuestSelectorField';
import PrintableDocument from './PrintableDocument';
import PricingBreakdownModal from './PricingBreakdownModal';
import { mergePolicyDefaults, validatePricingPolicy } from '../../utils/pricingPolicy';
import {
  COLUMN_LABELS,
  COLUMN_PRESETS,
  FORM_FIELDS,
  MONEY_DISPLAY_FIELDS,
  SECTION_COLLECTION,
  SECTION_CREATE,
  canAccessPortalSection,
  cleanLabel,
  formatMoney,
  getVisiblePortalLinks,
  HOUSEKEEPING_PRIORITY_OPTIONS,
  MAINTENANCE_CATEGORY_OPTIONS,
  MAINTENANCE_PRIORITY_OPTIONS,
  PAYMENT_METHOD_OPTIONS,
  PORTAL_CONFIG,
  resolveSectionAlias,
  SERVICE_CATEGORY_OPTIONS,
  shiftDateInput,
  TASK_TYPE_OPTIONS,
  TITLES,
  toLocalDateInput,
} from './portalConfig';

const getDefaultSubTab = (section, user) => {
  if (section === 'reservations') return 'all';
  if (section === 'rooms') return 'rooms';
  if (section === 'users') return 'users';
  if (section === 'services') {
    if (user.role === ROLES.GUEST) return 'requests';
    if (!hasPermission(user, 'serviceRequests:read') && hasPermission(user, 'services:read')) return 'catalog';
    return 'requests';
  }
  if (section === 'billing') {
    if (!hasPermission(user, 'invoices:read') && hasPermission(user, 'payments:read')) return 'payments';
    return 'invoices';
  }
  if (section === 'invoices') return 'invoices';
  if (section === 'settings') return 'general';
  return '';
};

const PortalPage = () => {
  const { user, logout, updateProfile, changePassword } = useAuth();
  const { selectHotel } = useHotel();
  const { brand, refreshBrand, syncBrand } = useBrand();
  const brandName = brand?.brandName || 'LuxuryStay Hospitality';
  const brandSlug = brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hotel';
  const location = useLocation();
  const navigate = useNavigate();

  const config = PORTAL_CONFIG[user.role];
  const visibleLinks = useMemo(() => getVisiblePortalLinks(user), [user]);
  const allowedSectionKeys = useMemo(
    () => [...config.links.map(([k]) => k), ...(config.extraSections || [])],
    [config]
  );

  const rawSection = location.pathname.replace(/\/+$/, '').split('/').pop() || 'overview';
  const aliased = resolveSectionAlias(rawSection, user.role);
  const selectedSection = allowedSectionKeys.includes(aliased.section) ? aliased.section : 'overview';
  const hasSectionAccess = canAccessPortalSection(user, selectedSection);

  const [subTab, setSubTab] = useState(() => aliased.subTab || getDefaultSubTab(selectedSection, user));

  // UI & layout state
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, limit: 20, totalCount: 0, totalPages: 1 });
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(selectedSection === 'overview');
  const [error, setError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // Hotel context for staff
  const [hotelsList, setHotelsList] = useState([]);
  const allowedHotelIds = useMemo(() => user.hotelIds || [], [user.hotelIds]);
  const [selectedHotelId, setSelectedHotelId] = useState(() => {
    try {
      const saved = localStorage.getItem(`hms_branch_${user.userId}`);
      if (user.role === ROLES.SUPER_ADMIN) return saved || '';
      return allowedHotelIds.includes(saved) ? saved : allowedHotelIds[0] || '';
    } catch {
      return allowedHotelIds[0] || '';
    }
  });

  const currentHotelId =
    user.role === ROLES.SUPER_ADMIN
      ? selectedHotelId
      : selectedHotelId || allowedHotelIds[0] || '';
  const currentHotel = useMemo(
    () => hotelsList.find((h) => (h.id || h._id) === currentHotelId) || null,
    [hotelsList, currentHotelId]
  );

  useEffect(() => {
    if (currentHotel) {
      selectHotel({
        _id: currentHotel.id || currentHotel._id,
        id: currentHotel.id || currentHotel._id,
        name: currentHotel.name,
        slug: currentHotel.slug,
        currency: currentHotel.currency,
        taxRate: currentHotel.taxRate,
      });
    }
  }, [currentHotel, selectHotel]);

  // Reference lookups (for create/edit forms & dropdowns)
  const [lookupData, setLookupData] = useState({
    roomTypes: [],
    rooms: [],
    availableRooms: [],
    guests: [],
    staff: [],
    services: [],
    bookings: [],
    rolesMeta: [],
  });

  // Notifications badge & recent updates
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState([]);

  // Overview, Reports, Settings, Profile states
  const [dashboardData, setDashboardData] = useState(null);
  const [systemHealth, setSystemHealth] = useState(null);
  const [occupancyReport, setOccupancyReport] = useState(null);
  const [revenueReport, setRevenueReport] = useState(null);
  const [bookingReport, setBookingReport] = useState(null);
  const [housekeepingReport, setHousekeepingReport] = useState(null);
  const [maintenanceReport, setMaintenanceReport] = useState(null);
  const [settingsValues, setSettingsValues] = useState(null);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [guestProfile, setGuestProfile] = useState(null);

  // Filters & dates
  const [dateRange, setDateRange] = useState(() => {
    const today = toLocalDateInput(new Date());
    return { from: shiftDateInput(today, -30), to: today };
  });
  const [reportHotelId, setReportHotelId] = useState('all');
  const [availabilityDates, setAvailabilityDates] = useState(() => {
    const today = toLocalDateInput(new Date());
    return { checkIn: today, checkOut: shiftDateInput(today, 2) };
  });
  const [availableRoomsList, setAvailableRoomsList] = useState([]);
  const [bookingAvailRooms, setBookingAvailRooms] = useState({});
  const [hkStatusFilter, setHkStatusFilter] = useState('');
  const [hkPriorityFilter, setHkPriorityFilter] = useState('');
  const [guestHotelFilter, setGuestHotelFilter] = useState('all');
  const [guestAccountFilter, setGuestAccountFilter] = useState('');
  const [guestDetails, setGuestDetails] = useState(null);
  const [guestBookings, setGuestBookings] = useState([]);
  const [guestDetailsLoading, setGuestDetailsLoading] = useState(false);
  const [guestDetailsError, setGuestDetailsError] = useState('');
  const [guestDetailsOpen, setGuestDetailsOpen] = useState(false);

  // Form / modal states
  const [formOpen, setFormOpen] = useState(false);
  const [formValues, setFormValues] = useState({});
  const [editingRecord, setEditingRecord] = useState(null);
  const [confirmation, setConfirmation] = useState(null);

  // Front desk & billing inline workflows
  const [checkInBooking, setCheckInBooking] = useState(null);
  const [checkInValues, setCheckInValues] = useState({
    idType: 'passport',
    idNumber: '',
    idVerified: false,
    roomId: '',
    notes: '',
    overrideDateCheck: false,
  });
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInValues, setWalkInValues] = useState(() => ({
    guestId: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    roomId: '',
    checkOutDate: shiftDateInput(toLocalDateInput(new Date()), 1),
    adults: 1,
    children: 0,
    idType: 'passport',
    idNumber: '',
    idVerified: false,
    notes: '',
  }));

  const [chargeInvoice, setChargeInvoice] = useState(null);
  const [chargeValues, setChargeValues] = useState({
    serviceId: '',
    description: '',
    unitPrice: '',
    quantity: '1',
    category: 'service',
    eligibleForServiceCharge: true,
    isTaxable: true,
  });
  const [paymentInvoice, setPaymentInvoice] = useState(null);
  const [paymentValues, setPaymentValues] = useState({
    amount: '',
    method: PAYMENT_METHOD.CARD,
    notes: '',
  });
  const [replyFeedback, setReplyFeedback] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [discountInvoice, setDiscountInvoice] = useState(null);
  const [discountValues, setDiscountValues] = useState({ discountAmount: '', reason: '' });
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundValues, setRefundValues] = useState({ amount: '', reason: '' });
  const [breakdownTarget, setBreakdownTarget] = useState(null);
  const [printDoc, setPrintDoc] = useState(null);

  const refreshAll = useCallback(() => setReloadTick((t) => t + 1), []);
  const flash = (msg) => toast.success(msg);
  const fail = (msg) => toast.error(msg);

  const openGuestDetails = async (record) => {
    const id = record?.id || record?._id;
    if (!id) return;
    setGuestDetailsOpen(true);
    setGuestDetailsLoading(true);
    setGuestDetailsError('');
    setGuestDetails(null);
    setGuestBookings([]);
    try {
      const [detail, history] = await Promise.all([
        guestService.getOne(id),
        guestService.getBookings(id, { page: 1, limit: 100 }),
      ]);
      if (!detail || String(detail.id || detail._id) !== String(id)) {
        setGuestDetailsError('Requested guest record could not be verified or was not found.');
        return;
      }
      setGuestDetails(detail);
      setGuestBookings(history.items || []);
    } catch (err) {
      setGuestDetailsError(err?.message || 'Unable to load guest details.');
      fail(err?.message || 'Unable to load guest details.');
    } finally {
      setGuestDetailsLoading(false);
    }
  };

  // Reset pagination/forms when section changes
  useEffect(() => {
    const searchTab = new URLSearchParams(location.search).get('tab');
    setSubTab(searchTab || aliased.subTab || getDefaultSubTab(selectedSection, user));
    setPage(1);
    setQuery('');
    setAppliedQuery('');
    setFormOpen(false);
    setEditingRecord(null);
    setFormValues({});
    setCheckInBooking(null);
    setWalkInOpen(false);
    setChargeInvoice(null);
    setPaymentInvoice(null);
    setReplyFeedback(null);
    setDiscountInvoice(null);
    setRefundTarget(null);
    setBreakdownTarget(null);
    setSettingsSaved(false);
    setGuestHotelFilter('all');
    setGuestAccountFilter('');
    setGuestDetails(null);
    setGuestBookings([]);
  }, [selectedSection, rawSection, aliased.subTab, location.search, user]);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedQuery(query.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Load authorized hotels for staff & superAdmin (never called by Guest)
  useEffect(() => {
    if (user.role === ROLES.GUEST) return;
    let active = true;

    hotelService
      .getAll({ limit: 100 })
      .then(({ items }) => {
        if (!active) return;
        setHotelsList(items);
        if (user.role !== ROLES.SUPER_ADMIN && !currentHotelId && items.length > 0) {
          setSelectedHotelId(items[0].id || items[0]._id);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [user.role, currentHotelId]);

  useEffect(() => {
    let active = true;
    notificationService
      .getUnreadCount()
      .then((count) => {
        if (active) setUnreadCount(count);
      })
      .catch(() => {
        // ignore badge fetch errors
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  // Load lookup options needed for forms on demand
  useEffect(() => {
    if (!hasSectionAccess) return;
    let active = true;
    const targetHotel = formValues.hotelId || currentHotelId;

    const loadLookups = async () => {
      try {
        if (user.role === ROLES.GUEST) {
          if (['services', 'feedback'].includes(selectedSection)) {
            const { items: bookings } = await guestService.getMyBookings({ limit: 50 });
            const hotelIdsFromBookings = [...new Set(bookings.map((b) => b.hotelId).filter(Boolean))];
            let services = [];
            if (selectedSection === 'services' && hotelIdsFromBookings.length > 0) {
              const resList = await Promise.all(
                hotelIdsFromBookings.map((hId) =>
                  serviceCatalogService.getPublic({ hotelId: hId, limit: 100 }).catch(() => ({ items: [] }))
                )
              );
              services = resList.flatMap((r) => r.items);
            }
            if (active) setLookupData((prev) => ({ ...prev, bookings, services }));
          }
          return;
        }

        // Permission-gated staff lookups
        const needsRooms =
          hasPermission(user, 'rooms:read') &&
          ['rooms', 'housekeeping', 'maintenance', 'reservations'].includes(selectedSection);
        const needsRoomTypes =
          hasAnyPermission(user, ['rooms:read', 'bookings:read']) &&
          ['rooms', 'reservations'].includes(selectedSection);
        const needsGuests =
          hasAnyPermission(user, ['guests:read', 'bookings:write']) &&
          selectedSection === 'reservations';
        const needsStaff =
          hasAnyPermission(user, ['users:read', 'housekeeping:supervise', 'maintenance:supervise']) &&
          ['housekeeping', 'maintenance', 'users'].includes(selectedSection);
        const needsServices =
          hasPermission(user, 'services:read') && ['billing', 'services'].includes(selectedSection);

        const tasks = [];
        if (needsRoomTypes) {
          tasks.push(
            roomTypeService
              .getAll({ ...(targetHotel ? { hotelId: targetHotel } : {}), limit: 100 })
              .then(({ items }) => ({ key: 'roomTypes', items }))
              .catch(() => ({ key: 'roomTypes', items: [] }))
          );
        }
        if (needsRooms) {
          tasks.push(
            roomService
              .getAll({ ...(targetHotel ? { hotelId: targetHotel } : {}), limit: 100 })
              .then(({ items }) => ({ key: 'rooms', items }))
              .catch(() => ({ key: 'rooms', items: [] }))
          );
        }
        if (needsGuests) {
          tasks.push(
            guestService
              .search('', { limit: 100 })
              .then(({ items }) => ({ key: 'guests', items }))
              .catch(() => ({ key: 'guests', items: [] }))
          );
        }
        if (needsStaff) {
          tasks.push(
            userService
              .getAll({ ...(targetHotel ? { hotelId: targetHotel } : {}), limit: 100 })
              .then(({ items }) => ({ key: 'staff', items }))
              .catch(() => ({ key: 'staff', items: [] }))
          );
        }
        if (selectedSection === 'users' && hasPermission(user, 'users:read')) {
          tasks.push(
            userService
              .getRoles()
              .then((rolesMeta) => ({ key: 'rolesMeta', items: rolesMeta }))
              .catch(() => ({ key: 'rolesMeta', items: { roles: [], permissionGroups: [] } }))
          );
        }
        if (needsServices) {
          tasks.push(
            serviceCatalogService
              .getAll({ ...(currentHotelId ? { hotelId: currentHotelId } : {}), limit: 100, isActive: true })
              .then(({ items }) => ({ key: 'services', items }))
              .catch(() => ({ key: 'services', items: [] }))
          );
        }

        if (tasks.length === 0) return;
        const resolved = await Promise.all(tasks);
        if (!active) return;
        setLookupData((prev) => {
          const next = { ...prev };
          resolved.forEach(({ key, items }) => {
            next[key] = items;
          });
          return next;
        });
      } catch {
        // ignore lookup errors
      }
    };

    loadLookups();
    return () => {
      active = false;
    };
  }, [user, hasSectionAccess, selectedSection, currentHotelId, formValues.hotelId, reloadTick]);

  const canBookWrite = hasPermission(user, 'bookings:write');

  // Load available rooms dynamically for booking form & check-in/walk-in forms
  useEffect(() => {
    if (!canBookWrite) {
      return;
    }
    let active = true;

    const loadAvailableForBooking = async () => {
      if (formOpen && selectedSection === 'reservations') {
        const hId = formValues.hotelId || currentHotelId;
        const checkInDate = formValues.checkInDate;
        const checkOutDate = formValues.checkOutDate;
        if (!hId || !checkInDate || !checkOutDate || checkOutDate <= checkInDate) {
          if (active) setLookupData((p) => ({ ...p, availableRooms: [] }));
          return;
        }
        try {
          const { items } = await roomService.getAvailable({
            hotelId: hId,
            ...(formValues.roomTypeId ? { roomTypeId: formValues.roomTypeId } : {}),
            checkInDate,
            checkOutDate,
            limit: 100,
          });
          if (active) setLookupData((p) => ({ ...p, availableRooms: items }));
        } catch {
          if (active) setLookupData((p) => ({ ...p, availableRooms: [] }));
        }
      } else if (checkInBooking) {
        try {
          const { items } = await roomService.getAvailable({
            hotelId: checkInBooking.hotelId,
            ...(checkInBooking.roomTypeId ? { roomTypeId: checkInBooking.roomTypeId } : {}),
            checkInDate: String(checkInBooking.checkInDate).slice(0, 10),
            checkOutDate: String(checkInBooking.checkOutDate).slice(0, 10),
            limit: 100,
          });
          if (active) setLookupData((p) => ({ ...p, availableRooms: items }));
        } catch {
          if (active) setLookupData((p) => ({ ...p, availableRooms: [] }));
        }
      } else if (walkInOpen && currentHotelId) {
        try {
          const today = toLocalDateInput(new Date());
          const { items } = await roomService.getAvailable({
            hotelId: currentHotelId,
            checkInDate: today,
            checkOutDate: walkInValues.checkOutDate || shiftDateInput(today, 1),
            limit: 100,
          });
          if (active) setLookupData((p) => ({ ...p, availableRooms: items }));
        } catch {
          if (active) setLookupData((p) => ({ ...p, availableRooms: [] }));
        }
      }
    };

    loadAvailableForBooking();
    return () => {
      active = false;
    };
  }, [
    canBookWrite,
    selectedSection,
    formOpen,
    formValues.hotelId,
    formValues.roomTypeId,
    formValues.checkInDate,
    formValues.checkOutDate,
    checkInBooking,
    walkInOpen,
    walkInValues.checkOutDate,
    currentHotelId,
  ]);

  const validDateRange = Boolean(dateRange.from && dateRange.to && dateRange.from <= dateRange.to);

  // Main section data loader
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const requestOptions = { signal: controller.signal };
    const hotelParam =
      user.role === ROLES.SUPER_ADMIN
        ? selectedSection === 'guests'
          ? guestHotelFilter !== 'all'
            ? guestHotelFilter
            : undefined
          : reportHotelId !== 'all' && selectedSection === 'reports'
            ? reportHotelId
            : currentHotelId || undefined
        : currentHotelId || undefined;

    const commonQuery = {
      page,
      limit: 20,
      ...(appliedQuery ? { q: appliedQuery } : {}),
      ...(hotelParam ? { hotelId: hotelParam } : {}),
    };

    const loadSection = async () => {
      if (!hasSectionAccess) {
        setRecords([]);
        setLoading(false);
        setError('');
        return;
      }

      setLoading(true);
      setError('');

      try {
        // 1. Overview
        if (selectedSection === 'overview') {
          const canSeeRevenue =
            user.role === ROLES.SUPER_ADMIN || user.role === ROLES.HOTEL_ADMIN;
          const [dash, notifRes, revRes, healthRes] = await Promise.all([
            dashboardService.getForRole(
              user.role,
              currentHotelId ? { hotelId: currentHotelId } : {},
              requestOptions
            ),
            notificationService
              .getMyNotifications({ limit: 5 }, requestOptions)
              .catch(() => ({ items: [] })),
            canSeeRevenue
              ? reportService
                  .getRevenue({
                    ...(currentHotelId ? { hotelId: currentHotelId } : {}),
                    groupBy: 'month',
                  }, requestOptions)
                  .catch(() => null)
              : Promise.resolve(null),
            user.role === ROLES.SUPER_ADMIN
              ? adminService.getHealth(requestOptions).catch(() => null)
              : Promise.resolve(null),
          ]);
          if (!active) return;
          setDashboardData(dash);
          setRecentNotifications(notifRes.items || []);
          setRevenueReport(revRes);
          setSystemHealth(healthRes);
          return;
        }

        // 2. Reports
        if (selectedSection === 'reports') {
          if (!validDateRange) {
            setLoading(false);
            return;
          }
          const repParams = {
            from: dateRange.from,
            to: dateRange.to,
            ...(user.role === ROLES.SUPER_ADMIN
              ? reportHotelId !== 'all'
                ? { hotelId: reportHotelId }
                : {}
              : currentHotelId
                ? { hotelId: currentHotelId }
                : {}),
          };
          const [occ, rev, bk, hk, maint] = await Promise.all([
            reportService.getOccupancy(repParams, requestOptions).catch(() => null),
            reportService.getRevenue({ ...repParams, groupBy: 'month' }, requestOptions).catch(() => null),
            reportService.getBookings({ ...repParams, limit: 20 }, requestOptions).catch(() => null),
            reportService.getHousekeeping({ ...repParams, limit: 20 }, requestOptions).catch(() => null),
            reportService.getMaintenance({ ...repParams, limit: 20 }, requestOptions).catch(() => null),
          ]);
          if (!active) return;
          setOccupancyReport(occ);
          setRevenueReport(rev);
          setBookingReport(bk?.data || null);
          setHousekeepingReport(hk);
          setMaintenanceReport(maint);
          return;
        }

        // 3. Settings & Activity Logs
        if (selectedSection === 'settings') {
          if (subTab === 'audit') {
            const res = await auditLogService.getAll(commonQuery);
            if (!active) return;
            setRecords(res.items || []);
            setMeta(res.meta || { page: 1, limit: 20, totalCount: 0, totalPages: 1 });
            return;
          }
          if (user.role === ROLES.SUPER_ADMIN) {
            const [sys, health] = await Promise.all([
              settingsService.getSystem(),
              adminService.getHealth().catch(() => null),
            ]);
            if (!active) return;
            setSettingsValues(sys);
            setSystemHealth(health);
          } else {
            const hotelSettings = await settingsService.getHotel(currentHotelId);
            if (!active) return;
            setSettingsValues(hotelSettings);
          }
          return;
        }

        // 4. Profile & Find a Hotel
        if (selectedSection === 'profile') {
          if (user.role === ROLES.GUEST) {
            const profile = await guestService.getProfile();
            if (!active) return;
            setGuestProfile(profile);
          } else {
            const me = await userService.getProfile();
            if (!active) return;
            setGuestProfile(me);
          }
          return;
        }

        if (selectedSection === 'find-hotel') {
          const res = await hotelService.getPublic({
            limit: 50,
            ...(appliedQuery ? { q: appliedQuery } : {}),
          });
          if (!active) return;
          setRecords(res.items || []);
          setMeta(res.meta || { page: 1, limit: 50, totalCount: 0, totalPages: 1 });
          return;
        }

        // 5. Reservations Availability Tab
        if (selectedSection === 'reservations' && subTab === 'availability') {
          const availValid = availabilityDates.checkIn && availabilityDates.checkOut > availabilityDates.checkIn;
          const [availRes, arrivalsRes] = await Promise.all([
            availValid
              ? roomService.getAvailable({
                  ...(currentHotelId ? { hotelId: currentHotelId } : {}),
                  checkInDate: availabilityDates.checkIn,
                  checkOutDate: availabilityDates.checkOut,
                  limit: 50,
                })
              : Promise.resolve({ items: [] }),
            bookingService.getAll({
              ...(currentHotelId ? { hotelId: currentHotelId } : {}),
              limit: 50,
            }),
          ]);
          if (!active) return;
          setAvailableRoomsList(availRes.items || []);
          const pendingOrConfirmed = (arrivalsRes.items || []).filter((b) =>
            [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED].includes(b.status)
          );
          setRecords(pendingOrConfirmed);
          setMeta(arrivalsRes.meta);

          const roomMap = {};
          await Promise.all(
            pendingOrConfirmed.slice(0, 15).map(async (b) => {
              try {
                const { items } = await roomService.getAvailable({
                  hotelId: b.hotelId,
                  ...(b.roomTypeId ? { roomTypeId: b.roomTypeId } : {}),
                  excludeBookingId: b.id || b._id,
                  checkInDate: String(b.checkInDate).slice(0, 10),
                  checkOutDate: String(b.checkOutDate).slice(0, 10),
                  limit: 50,
                });
                roomMap[b.id || b._id] = items;
              } catch {
                roomMap[b.id || b._id] = [];
              }
            })
          );
          if (active) setBookingAvailRooms(roomMap);
          return;
        }

        // 6. Standard collection sections
        let res = { items: [], meta: { page: 1, limit: 20, totalCount: 0, totalPages: 1 } };

        if (selectedSection === 'hotels') {
          res = await hotelService.getAll({ page, limit: 20, ...(appliedQuery ? { q: appliedQuery } : {}) });
        } else if (selectedSection === 'users') {
          res = await userService.getAll(commonQuery);
        } else if (selectedSection === 'guests') {
          res = await guestService.getAll({
            ...commonQuery,
            ...(guestAccountFilter ? { accountStatus: guestAccountFilter } : {}),
          });
        } else if (selectedSection === 'rooms') {
          res =
            subTab === 'room-types'
              ? await roomTypeService.getAll(commonQuery)
              : await roomService.getAll(commonQuery);
        } else if (['bookings', 'reservations'].includes(selectedSection)) {
          if (user.role === ROLES.GUEST) {
            res = await guestService.getMyBookings({ page, limit: 20 });
          } else {
            const statusFilter =
              subTab === 'arrivals'
                ? BOOKING_STATUS.CONFIRMED
                : subTab === 'inHouse'
                  ? BOOKING_STATUS.CHECKED_IN
                  : undefined;
            res = await bookingService.getAll({
              ...commonQuery,
              ...(statusFilter ? { status: statusFilter } : {}),
            });
            const roomMap = {};
            await Promise.all(
              res.items
                .filter((b) => [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED].includes(b.status))
                .slice(0, 15)
                .map(async (b) => {
                  try {
                    const avail = await roomService.getAvailable({
                      hotelId: b.hotelId,
                      ...(b.roomTypeId ? { roomTypeId: b.roomTypeId } : {}),
                      excludeBookingId: b.id || b._id,
                      checkInDate: String(b.checkInDate).slice(0, 10),
                      checkOutDate: String(b.checkOutDate).slice(0, 10),
                      limit: 50,
                    });
                    roomMap[b.id || b._id] = avail.items;
                  } catch {
                    roomMap[b.id || b._id] = [];
                  }
                })
            );
            if (active) setBookingAvailRooms(roomMap);
          }
        } else if (selectedSection === 'billing' || selectedSection === 'invoices') {
          if (user.role === ROLES.GUEST) {
            res =
              subTab === 'payments'
                ? await guestService.getMyPayments({ page, limit: 20 })
                : await guestService.getMyInvoices({ page, limit: 20 });
          } else {
            res =
              subTab === 'payments'
                ? await paymentService.getAll(commonQuery)
                : await invoiceService.getAll(commonQuery);
          }
        } else if (selectedSection === 'services') {
          if (user.role === ROLES.GUEST) {
            res = await serviceRequestService.getMy({ page, limit: 20 });
          } else {
            res =
              subTab === 'catalog'
                ? await serviceCatalogService.getAll(commonQuery)
                : await serviceRequestService.getAll(commonQuery);
          }
        } else if (selectedSection === 'housekeeping') {
          const hkQuery = {
            page,
            limit: 20,
            ...(currentHotelId ? { hotelId: currentHotelId } : {}),
            ...(hkStatusFilter ? { status: hkStatusFilter } : {}),
            ...(hkPriorityFilter ? { priority: hkPriorityFilter } : {}),
          };
          const canSuperviseHk = hasPermission(user, 'housekeeping:supervise');
          res = !canSuperviseHk
            ? await housekeepingService.getMyTasks(hkQuery)
            : await housekeepingService.getAll(hkQuery);
        } else if (selectedSection === 'maintenance') {
          res = await maintenanceService.getAll(commonQuery);
        } else if (selectedSection === 'feedback') {
          res =
            user.role === ROLES.GUEST
              ? await feedbackService.getMy({ page, limit: 20 })
              : await feedbackService.getAll(commonQuery);
        } else if (selectedSection === 'notifications') {
          res = await notificationService.getMyNotifications({ page, limit: 20 });
          if (active && res.unreadCount !== undefined) setUnreadCount(res.unreadCount);
        }

        if (!active) return;
        setRecords(res.items || []);
        setMeta(res.meta || { page: 1, limit: 20, totalCount: 0, totalPages: 1 });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(err?.message || 'Unable to load records from the server.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadSection();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    user,
    hasSectionAccess,
    selectedSection,
    subTab,
    currentHotelId,
    reportHotelId,
    guestHotelFilter,
    guestAccountFilter,
    page,
    appliedQuery,
    dateRange.from,
    dateRange.to,
    validDateRange,
    availabilityDates.checkIn,
    availabilityDates.checkOut,
    hkStatusFilter,
    hkPriorityFilter,
    reloadTick,
  ]);

  const currentCollection = useMemo(() => {
    if (selectedSection === 'rooms' && subTab === 'room-types') return 'roomTypes';
    if (selectedSection === 'services') {
      if (user.role === ROLES.GUEST) return 'serviceRequests';
      return subTab === 'catalog' ? 'services' : 'serviceRequests';
    }
    if ((selectedSection === 'billing' || selectedSection === 'invoices') && subTab === 'payments') {
      return 'payments';
    }
    if (selectedSection === 'settings' && subTab === 'audit') return 'audit';
    return SECTION_COLLECTION[selectedSection] || 'bookings';
  }, [selectedSection, subTab, user.role]);

  const startEditing = (record, collection) => {
    const values = {};
    (FORM_FIELDS[collection] || []).forEach(([name]) => {
      if (collection === 'hotels' && ['city', 'country'].includes(name)) {
        values[name] = record.address?.[name] ?? '';
      } else if (name === 'hotelId') {
        values[name] = record.hotelId || record.hotelIds?.[0] || currentHotelId;
      } else if (name === 'checkInDate' || name === 'checkOutDate') {
        values[name] = record[name] ? String(record[name]).slice(0, 10) : '';
      } else if (name === 'permissionGroups') {
        values[name] = Array.isArray(record.permissionGroups) ? record.permissionGroups : [];
      } else if (name === 'password' || name === 'coverImageFile' || name === 'roomImageFiles') {
        values[name] = name === 'roomImageFiles' ? [] : '';
      } else {
        values[name] = record[name] ?? '';
      }
    });
    values.removeCoverImage = false;
    setEditingRecord({ record, collection });
    setFormValues(values);
    setFormOpen(true);
  };

  const handleCreateOrUpdate = async (event) => {
    event.preventDefault();
    if (actionBusy) return;
    const [, createCollection] = SECTION_CREATE[selectedSection] || [];
    const collection =
      editingRecord?.collection ||
      (user.role === ROLES.GUEST && selectedSection === 'services'
        ? 'serviceRequests'
        : selectedSection === 'rooms'
          ? currentCollection
          : createCollection);
    if (!collection) return;

    const recordId = editingRecord?.record?.id || editingRecord?.record?._id;
    const targetHotelId = formValues.hotelId || currentHotelId;

    setActionBusy(true);
    try {
      if (collection === 'hotels') {
        const payload = {
          name: formValues.name?.trim(),
          address: {
            ...(editingRecord?.record?.address || {}),
            city: formValues.city?.trim(),
            country: formValues.country?.trim(),
          },
          phone: formValues.phone?.trim(),
          email: formValues.email?.trim(),
          ...(formValues.currency ? { currency: formValues.currency.trim().toUpperCase() } : {}),
          ...(formValues.starRating ? { starRating: Number(formValues.starRating) } : {}),
        };
        let savedHotel;
        if (editingRecord) savedHotel = await hotelService.update(recordId, payload);
        else savedHotel = await hotelService.create(payload);
        if (savedHotel) {
          if (formValues.coverImageFile) {
            savedHotel = await hotelService.uploadCover(savedHotel.id || savedHotel._id, formValues.coverImageFile);
          } else if (editingRecord && formValues.removeCoverImage) {
            savedHotel = await hotelService.removeCover(savedHotel.id || savedHotel._id);
          }
        }
      } else if (collection === 'users') {
        const selectedRole = formValues.role || ROLES.STAFF;
        const groups =
          selectedRole === ROLES.STAFF
            ? Array.isArray(formValues.permissionGroups) && formValues.permissionGroups.length > 0
              ? formValues.permissionGroups
              : [PERMISSION_GROUPS.FRONT_DESK]
            : [];
        if (editingRecord) {
          const payload = {
            fullName: formValues.fullName?.trim(),
            email: formValues.email?.trim(),
            ...(formValues.phone ? { phone: formValues.phone.trim() } : {}),
          };
          await userService.update(recordId, payload);
          if (selectedRole && selectedRole !== editingRecord.record.role) {
            await userService.assignRole(recordId, selectedRole, groups);
          } else if (
            selectedRole === ROLES.STAFF &&
            JSON.stringify(groups) !== JSON.stringify(editingRecord.record.permissionGroups || [])
          ) {
            await userService.assignPermissions(recordId, { permissionGroups: groups });
          }
          if (formValues.hotelId && !(editingRecord.record.hotelIds || []).includes(formValues.hotelId)) {
            await userService.assignHotels(recordId, [formValues.hotelId]);
          }
        } else {
          await userService.create({
            fullName: formValues.fullName?.trim(),
            email: formValues.email?.trim(),
            password: formValues.password,
            role: selectedRole,
            ...(selectedRole === ROLES.STAFF ? { permissionGroups: groups } : {}),
            ...(targetHotelId ? { hotelIds: [targetHotelId] } : {}),
            ...(formValues.phone ? { phone: formValues.phone.trim() } : {}),
          });
        }
      } else if (collection === 'guests') {
        const payload = {
          firstName: formValues.firstName?.trim(),
          lastName: formValues.lastName?.trim(),
          email: formValues.email?.trim(),
          ...(!editingRecord && formValues.password ? { password: formValues.password } : {}),
          ...(formValues.phone ? { phone: formValues.phone.trim() } : {}),
          ...(formValues.nationality ? { nationality: formValues.nationality.trim() } : {}),
          ...(formValues.idType ? { idType: formValues.idType } : {}),
          ...(formValues.idNumber ? { idNumber: formValues.idNumber.trim() } : {}),
          ...(!editingRecord && targetHotelId ? { hotelId: targetHotelId } : {}),
        };
        if (editingRecord) {
          await guestService.update(recordId, payload);
        } else {
          if (!payload.password || !payload.phone) {
            setActionBusy(false);
            return fail('Guest phone number and initial Guest Portal password are required.');
          }
          const createdGuest = await guestService.create(payload);
          if (createdGuest?.onboardingStatus === 'reused_existing') {
            flash('Existing guest with portal account found and preserved without overwriting password.');
          } else if (createdGuest?.onboardingStatus === 'linked_existing_guest') {
            flash('Existing guest profile linked to a new Guest Portal account.');
          }
        }
      } else if (collection === 'roomTypes') {
        const payload = {
          ...(!editingRecord && targetHotelId ? { hotelId: targetHotelId } : {}),
          name: formValues.name?.trim(),
          basePrice: Number(formValues.basePrice),
          maxOccupancy: Number(formValues.maxOccupancy || 2),
          ...(formValues.bedConfiguration ? { bedConfiguration: formValues.bedConfiguration.trim() } : {}),
          ...(formValues.size ? { size: Number(formValues.size) } : {}),
          ...(formValues.description ? { description: formValues.description.trim() } : {}),
        };
        let savedRoomType;
        if (editingRecord) savedRoomType = await roomTypeService.update(recordId, payload);
        else savedRoomType = await roomTypeService.create(payload);
        if (savedRoomType && Array.isArray(formValues.roomImageFiles) && formValues.roomImageFiles.length > 0) {
          await roomTypeService.uploadMedia(
            savedRoomType.id || savedRoomType._id,
            formValues.roomImageFiles
          );
        }
      } else if (collection === 'rooms') {
        const payload = {
          ...(!editingRecord && targetHotelId ? { hotelId: targetHotelId } : {}),
          roomNumber: formValues.roomNumber?.trim(),
          roomTypeId: formValues.roomTypeId,
          ...(formValues.floor !== '' && formValues.floor !== undefined ? { floor: Number(formValues.floor) } : {}),
          ...(formValues.status ? { status: formValues.status } : {}),
          ...(formValues.notes ? { notes: formValues.notes.trim() } : {}),
        };
        let savedRoom;
        if (editingRecord) savedRoom = await roomService.update(recordId, payload);
        else savedRoom = await roomService.create(payload);
        if (savedRoom && Array.isArray(formValues.roomImageFiles) && formValues.roomImageFiles.length > 0) {
          await roomService.uploadMedia(
            savedRoom.id || savedRoom._id,
            formValues.roomImageFiles
          );
        }
      } else if (collection === 'bookings') {
        if (editingRecord) {
          await bookingService.update(recordId, {
            roomTypeId: formValues.roomTypeId,
            ...(formValues.roomId ? { roomId: formValues.roomId } : {}),
            checkInDate: formValues.checkInDate,
            checkOutDate: formValues.checkOutDate,
            adults: Number(formValues.adults || 1),
            children: Number(formValues.children || 0),
            ...(formValues.specialRequests ? { specialRequests: formValues.specialRequests } : {}),
          });
        } else {
          await bookingService.create({
            hotelId: targetHotelId,
            guestId: formValues.guestId,
            roomTypeId: formValues.roomTypeId,
            ...(formValues.roomId ? { roomId: formValues.roomId, status: BOOKING_STATUS.CONFIRMED } : {}),
            checkInDate: formValues.checkInDate,
            checkOutDate: formValues.checkOutDate,
            adults: Number(formValues.adults || 1),
            children: Number(formValues.children || 0),
            source: formValues.source || 'online',
            ...(formValues.specialRequests ? { specialRequests: formValues.specialRequests } : {}),
          });
        }
      } else if (collection === 'services') {
        const payload = {
          ...(!editingRecord && targetHotelId ? { hotelId: targetHotelId } : {}),
          name: formValues.name?.trim(),
          category: formValues.category,
          price: Number(formValues.price),
          ...(formValues.unit ? { unit: formValues.unit.trim() } : {}),
          ...(formValues.description ? { description: formValues.description.trim() } : {}),
          eligibleForServiceCharge: formValues.eligibleForServiceCharge !== false,
          isTaxable: formValues.isTaxable !== false,
        };
        if (editingRecord) await serviceCatalogService.update(recordId, payload);
        else await serviceCatalogService.create(payload);
      } else if (collection === 'serviceRequests') {
        await serviceRequestService.create({
          bookingId: formValues.bookingId,
          serviceId: formValues.serviceId,
          quantity: Number(formValues.quantity || 1),
          ...(formValues.notes ? { notes: formValues.notes.trim() } : {}),
        });
      } else if (collection === 'housekeeping') {
        await housekeepingService.create({
          hotelId: targetHotelId,
          roomId: formValues.roomId,
          taskType: formValues.taskType,
          priority: formValues.priority,
          ...(formValues.assignedTo ? { assignedTo: formValues.assignedTo } : {}),
          ...(formValues.notes ? { notes: formValues.notes.trim() } : {}),
        });
      } else if (collection === 'maintenance') {
        await maintenanceService.create({
          ...(targetHotelId ? { hotelId: targetHotelId } : {}),
          ...(formValues.roomId ? { roomId: formValues.roomId } : {}),
          ...(formValues.location ? { location: formValues.location.trim() } : {}),
          category: formValues.category || 'other',
          priority: formValues.priority || 'medium',
          issue: formValues.issue?.trim(),
          blocksRoom: Boolean(formValues.blocksRoom),
        });
      } else if (collection === 'feedback') {
        await feedbackService.submit({
          bookingId: formValues.bookingId,
          overallRating: Number(formValues.overallRating),
          title: formValues.title?.trim(),
          comment: formValues.comment?.trim(),
        });
      }

      setFormValues({});
      setEditingRecord(null);
      setFormOpen(false);
      flash(editingRecord ? 'Record updated successfully.' : 'Record saved successfully.');
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Unable to save record.');
    } finally {
      setActionBusy(false);
    }
  };

  const executeAction = async (record, action) => {
    if (actionBusy) return;
    const id = record?.id || record?._id;
    setActionBusy(true);

    try {
      if (action === 'confirmBooking') {
        await bookingService.confirm(id, record.roomId ? { roomId: record.roomId } : {});
        flash(`Reservation ${record.bookingNumber} confirmed.`);
      } else if (action === 'checkIn') {
        setCheckInBooking(record);
        setCheckInValues({
          idType: record.guest?.idType || 'nationalId',
          idNumber: record.guest?.idNumber || '',
          idVerified: false,
          roomId: record.roomId || '',
          notes: '',
          overrideDateCheck: false,
        });
        setActionBusy(false);
        return;
      } else if (action === 'checkOut') {
        await bookingService.checkOut(id, {});
        flash(`Checked out ${record.bookingNumber}; housekeeping turnover scheduled.`);
      } else if (action === 'cancel') {
        await bookingService.cancel(id, 'Cancelled from portal');
        flash(`Reservation ${record.bookingNumber} cancelled.`);
      } else if (action === 'noShow') {
        await bookingService.markNoShow(id);
        flash(`Reservation ${record.bookingNumber} marked as no-show.`);
      } else if (action === 'generateInvoice') {
        await invoiceService.generate({ bookingId: id, issueImmediately: true });
        flash(`Invoice generated for ${record.bookingNumber}.`);
      } else if (action === 'issueInvoice') {
        await invoiceService.issue(id);
        flash(`Invoice ${record.invoiceNumber} issued.`);
      } else if (action === 'voidInvoice') {
        await invoiceService.void(id, 'Voided by management');
        flash(`Invoice ${record.invoiceNumber} voided.`);
      } else if (action === 'charge') {
        setChargeInvoice(record);
        setChargeValues({
          serviceId: '',
          description: '',
          unitPrice: '',
          quantity: '1',
          category: 'service',
          eligibleForServiceCharge: true,
          isTaxable: true,
        });
        setActionBusy(false);
        return;
      } else if (action === 'pay') {
        setPaymentInvoice(record);
        setPaymentValues({
          amount: String(record.balanceDue ?? ''),
          method: PAYMENT_METHOD.CARD,
          notes: `Payment for ${record.invoiceNumber}`,
        });
        setActionBusy(false);
        return;
      } else if (action === 'discount') {
        setDiscountInvoice(record);
        setDiscountValues({ discountAmount: String(record.discountAmount || ''), reason: '' });
        setActionBusy(false);
        return;
      } else if (action === 'refund') {
        setRefundTarget(record);
        setRefundValues({
          amount: String(record.netAmount ?? record.amount ?? ''),
          reason: '',
        });
        setActionBusy(false);
        return;
      } else if (action === 'taskStart') {
        await housekeepingService.updateStatus(id, { status: HOUSEKEEPING_TASK_STATUS.IN_PROGRESS });
        flash('Task started.');
      } else if (action === 'taskComplete') {
        await housekeepingService.updateStatus(id, { status: HOUSEKEEPING_TASK_STATUS.COMPLETED });
        flash('Task completed and sent for supervisor verification.');
      } else if (action === 'verifyTask') {
        await housekeepingService.verify(id, { approved: true, supervisorNotes: `Verified by ${user.fullName}.` });
        flash('Task verified and room readiness updated.');
      } else if (action === 'notificationRead') {
        await notificationService.markRead(id);
        flash('Notification marked as read.');
      } else if (action === 'markAllRead') {
        await notificationService.markAllRead();
        flash('All notifications marked as read.');
      } else if (action === 'toggleHotel') {
        if (record.isActive === false) await hotelService.activate(id);
        else await hotelService.deactivate(id);
        flash('Property status updated.');
      } else if (action === 'toggleUser') {
        if (record.isActive === false) await userService.activate(id);
        else await userService.deactivate(id);
        flash('Staff account status updated.');
      } else if (action === 'toggleRoomType') {
        if (record.isActive === false) await roomTypeService.activate(id);
        else await roomTypeService.deactivate(id);
        flash('Room type status updated.');
      } else if (action === 'toggleRoomActive') {
        if (record.isActive === false) await roomService.activate(id);
        else await roomService.deactivate(id);
        flash('Room status updated.');
      } else if (action === 'roomMaintenance') {
        const nextStatus =
          record.status === ROOM_STATUS.MAINTENANCE ? ROOM_STATUS.AVAILABLE : ROOM_STATUS.MAINTENANCE;
        await roomService.updateStatus(id, nextStatus);
        flash(`Room ${record.roomNumber} marked ${cleanLabel(nextStatus).toLowerCase()}.`);
      } else if (action === 'toggleService') {
        if (record.isActive === false) await serviceCatalogService.activate(id);
        else await serviceCatalogService.deactivate(id);
        flash('Service status updated.');
      } else if (action === 'requestProgress') {
        if (record.status === SERVICE_REQUEST_STATUS.PENDING) {
          await serviceRequestService.updateStatus(id, { status: SERVICE_REQUEST_STATUS.IN_PROGRESS });
          flash('Service request started.');
        } else {
          await serviceRequestService.complete(id, { postToInvoice: true });
          flash('Service request completed and posted to folio.');
        }
      } else if (action === 'postToInvoice') {
        await serviceRequestService.postToInvoice(id);
        flash('Service request charge posted to invoice.');
      } else if (action === 'cancelRequest') {
        await serviceRequestService.cancel(id, 'Cancelled by request');
        flash('Service request cancelled.');
      } else if (action === 'maintProgress') {
        if (record.status === MAINTENANCE_STATUS.OPEN || record.status === MAINTENANCE_STATUS.ASSIGNED) {
          await maintenanceService.updateStatus(id, { status: MAINTENANCE_STATUS.IN_PROGRESS });
          flash('Maintenance ticket moved to in progress.');
        } else if (record.status === MAINTENANCE_STATUS.IN_PROGRESS) {
          await maintenanceService.complete(id, { resolutionNotes: 'Work completed.' });
          flash('Maintenance ticket completed.');
        }
      } else if (action === 'maintVerify') {
        await maintenanceService.verify(id, { approved: true, verificationNotes: `Verified by ${user.fullName}` });
        flash('Maintenance ticket verified.');
      } else if (action === 'maintCancel') {
        await maintenanceService.cancel(id, 'Cancelled by supervisor');
        flash('Maintenance ticket cancelled.');
      } else if (action === 'respondFeedback') {
        setReplyFeedback(record);
        setReplyText(record.managementReply || '');
        setActionBusy(false);
        return;
      } else if (action === 'moderateFeedback') {
        const nextMod = record.moderationStatus === 'hidden' ? 'published' : 'hidden';
        await feedbackService.moderate(id, {
          moderationStatus: nextMod,
          isPublic: nextMod === 'published',
        });
        flash(`Review ${nextMod === 'published' ? 'published' : 'hidden'}.`);
      }

      refreshAll();
    } catch (err) {
      fail(err?.message || 'Action could not be completed.');
    } finally {
      setActionBusy(false);
    }
  };

  const performAction = (record, action) => {
    const destructive = [
      'cancel',
      'noShow',
      'voidInvoice',
      'toggleHotel',
      'toggleUser',
      'toggleRoomType',
      'toggleRoomActive',
      'toggleService',
      'cancelRequest',
      'maintCancel',
    ];
    const isDeactivate =
      ['toggleHotel', 'toggleUser', 'toggleRoomType', 'toggleRoomActive', 'toggleService'].includes(action) &&
      record?.isActive !== false;

    if (destructive.includes(action) && (!action.startsWith('toggle') || isDeactivate)) {
      const subject =
        record?.name ||
        record?.fullName ||
        record?.bookingNumber ||
        record?.invoiceNumber ||
        record?.roomNumber ||
        record?.requestNumber ||
        record?.ticketNumber ||
        'this record';

      const labels = {
        cancel: ['Cancel reservation?', `Cancel ${subject}?`, 'Cancel reservation'],
        noShow: ['Mark no-show?', `Mark ${subject} as a no-show?`, 'Mark no-show'],
        voidInvoice: ['Void invoice?', `Void invoice ${subject}? This cannot be undone.`, 'Void invoice'],
        cancelRequest: ['Cancel request?', `Cancel service request ${subject}?`, 'Cancel request'],
        maintCancel: ['Cancel ticket?', `Cancel maintenance ticket ${subject}?`, 'Cancel ticket'],
      };
      const [title, message, confirmLabel] = labels[action] || [
        'Deactivate record?',
        `Deactivate ${subject}? It will no longer be available for active use.`,
        'Deactivate',
      ];
      setConfirmation({ record, action, title, message, confirmLabel });
      return;
    }

    executeAction(record, action);
  };

  const allocateRoom = async (booking, roomId) => {
    if (!roomId || actionBusy) return;
    setActionBusy(true);
    try {
      await bookingService.assignRoom(booking.id || booking._id, roomId);
      flash(`Room assigned to ${booking.bookingNumber}.`);
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Unable to assign room.');
    } finally {
      setActionBusy(false);
    }
  };

  const assignHousekeeper = async (task, staffId) => {
    if (!staffId || actionBusy) return;
    setActionBusy(true);
    try {
      await housekeepingService.assign(task.id || task._id, { assignedTo: staffId });
      flash(`Assigned ${task.taskNumber}.`);
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Unable to assign staff.');
    } finally {
      setActionBusy(false);
    }
  };

  const toggleChecklistItem = async (task, index, checked) => {
    if (actionBusy) return;
    const checklistItems = (task.checklistItems || []).map((item, idx) =>
      idx === index ? { item: item.item, isDone: checked } : { item: item.item, isDone: Boolean(item.isDone) }
    );
    setActionBusy(true);
    try {
      await housekeepingService.updateStatus(task.id || task._id, { checklistItems });
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Unable to update checklist.');
    } finally {
      setActionBusy(false);
    }
  };

  const submitCheckIn = async (event) => {
    event.preventDefault();
    if (!checkInBooking || actionBusy) return;
    if (!checkInValues.idVerified || !checkInValues.idNumber.trim()) {
      return fail('Verify guest identity and enter their document number before check-in.');
    }
    setActionBusy(true);
    try {
      await checkInService.checkIn({
        bookingId: checkInBooking.id || checkInBooking._id,
        ...(checkInValues.roomId ? { roomId: checkInValues.roomId } : {}),
        idType: checkInValues.idType,
        idNumber: checkInValues.idNumber.trim(),
        idVerified: true,
        ...(checkInValues.notes.trim() ? { notes: checkInValues.notes.trim() } : {}),
        ...(checkInValues.overrideDateCheck && hasPermission(user, 'invoices:admin')
          ? { overrideDateCheck: true }
          : {}),
      });
      flash(`Checked in ${checkInBooking.bookingNumber}.`);
      setCheckInBooking(null);
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Check-in failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const submitWalkIn = async (event) => {
    event.preventDefault();
    if (actionBusy) return;
    if (!walkInValues.guestId) {
      return fail('Select an existing guest or add a new guest before completing walk-in check-in.');
    }
    const selectedWalkInGuest = (lookupData.guests || []).find(
      (g) => String(g.id || g._id) === String(walkInValues.guestId)
    );
    const needsPortalLinkPassword =
      selectedWalkInGuest && !selectedWalkInGuest.hasPortalAccess;
    if (needsPortalLinkPassword && !walkInValues.password) {
      return fail('This existing guest profile has no portal account. Enter an initial portal password to link it.');
    }
    if (!walkInValues.idVerified || !walkInValues.idNumber.trim() || !walkInValues.roomId) {
      return fail('Select an available room, verify guest ID, and enter the document number.');
    }
    const selectedRoom = (lookupData.availableRooms || []).find(
      (r) => String(r.id || r._id) === String(walkInValues.roomId)
    );
    const resolvedHotelId = currentHotelId || selectedRoom?.hotelId || '';
    if (!resolvedHotelId) {
      return fail('Select a property before performing walk-in check-in.');
    }
    setActionBusy(true);
    try {
      await checkInService.walkIn({
        hotelId: resolvedHotelId,
        guestId: walkInValues.guestId,
        ...(needsPortalLinkPassword && walkInValues.password
          ? { password: walkInValues.password }
          : {}),
        roomId: walkInValues.roomId,
        checkOutDate: walkInValues.checkOutDate,
        adults: Number(walkInValues.adults || 1),
        children: Number(walkInValues.children || 0),
        idType: walkInValues.idType,
        idNumber: walkInValues.idNumber.trim(),
        idVerified: true,
        ...(walkInValues.notes.trim() ? { notes: walkInValues.notes.trim() } : {}),
      });
      flash('Walk-in guest checked in successfully.');
      setWalkInOpen(false);
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Walk-in check-in failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const submitServiceCharge = async (event) => {
    event.preventDefault();
    if (!chargeInvoice || actionBusy) return;
    const selectedService = lookupData.services.find((s) => (s.id || s._id) === chargeValues.serviceId);
    const description = selectedService ? selectedService.name : chargeValues.description.trim();
    const unitPrice = selectedService ? Number(selectedService.price) : Number(chargeValues.unitPrice);
    const quantity = Number(chargeValues.quantity || 1);

    if (!description || !Number.isFinite(unitPrice) || unitPrice < 0 || quantity <= 0) {
      return fail('Provide a valid service description, price, and quantity.');
    }

    setActionBusy(true);
    try {
      await invoiceService.addServiceCharge(chargeInvoice.id || chargeInvoice._id, {
        description,
        quantity,
        unitPrice,
        category: chargeValues.category || 'service',
        eligibleForServiceCharge: Boolean(chargeValues.eligibleForServiceCharge),
        isTaxable: Boolean(chargeValues.isTaxable),
      });
      flash(`Charge added to ${chargeInvoice.invoiceNumber}.`);
      setChargeInvoice(null);
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Unable to add service charge.');
    } finally {
      setActionBusy(false);
    }
  };

  const submitPayment = async (event) => {
    event.preventDefault();
    if (!paymentInvoice || actionBusy) return;
    const amount = Number(paymentValues.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return fail('Enter a payment amount greater than zero.');
    }
    setActionBusy(true);
    try {
      await paymentService.record({
        invoiceId: paymentInvoice.id || paymentInvoice._id,
        bookingId: paymentInvoice.bookingId,
        amount,
        method: paymentValues.method,
        ...(paymentValues.notes.trim() ? { notes: paymentValues.notes.trim() } : {}),
      });
      flash(`Payment recorded for ${paymentInvoice.invoiceNumber}.`);
      setPaymentInvoice(null);
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Payment could not be recorded.');
    } finally {
      setActionBusy(false);
    }
  };

  const submitDiscount = async (event) => {
    event.preventDefault();
    if (!discountInvoice || actionBusy) return;
    setActionBusy(true);
    try {
      await invoiceService.applyDiscount(discountInvoice.id || discountInvoice._id, {
        discountAmount: Number(discountValues.discountAmount),
        reason: discountValues.reason.trim() || 'Authorized management discount',
      });
      flash(`Discount applied to ${discountInvoice.invoiceNumber}.`);
      setDiscountInvoice(null);
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Unable to apply discount.');
    } finally {
      setActionBusy(false);
    }
  };

  const submitRefund = async (event) => {
    event.preventDefault();
    if (!refundTarget || actionBusy) return;
    setActionBusy(true);
    try {
      await paymentService.refund(refundTarget.id || refundTarget._id, {
        ...(refundValues.amount ? { amount: Number(refundValues.amount) } : {}),
        reason: refundValues.reason.trim(),
      });
      flash(`Refund processed for ${refundTarget.referenceNumber}.`);
      setRefundTarget(null);
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Unable to process refund.');
    } finally {
      setActionBusy(false);
    }
  };

  const submitFeedbackReply = async (event) => {
    event.preventDefault();
    if (!replyFeedback || actionBusy) return;
    setActionBusy(true);
    try {
      await feedbackService.respond(replyFeedback.id || replyFeedback._id, replyText.trim());
      flash('Feedback response saved.');
      setReplyFeedback(null);
      refreshAll();
    } catch (err) {
      fail(err?.message || 'Unable to save response.');
    } finally {
      setActionBusy(false);
    }
  };

  const printInvoice = async (invoice) => {
    const id = invoice?.id || invoice?._id;
    if (!id || actionBusy) return;
    setActionBusy(true);
    try {
      const printable = await invoiceService.getPrintable(id);
      if (!printable) throw new Error('Invoice could not be loaded.');
      setPrintDoc({ kind: 'invoice', payload: printable });
    } catch (err) {
      fail(err?.message || 'Unable to prepare printable invoice.');
    } finally {
      setActionBusy(false);
    }
  };

  const printPayment = async (payment) => {
    const id = payment?.id || payment?._id;
    if (!id || actionBusy) return;
    setActionBusy(true);
    try {
      const printable = await paymentService.getPrintable(id);
      if (!printable) throw new Error('Payment receipt could not be loaded.');
      setPrintDoc({ kind: 'payment', payload: printable });
    } catch (err) {
      fail(err?.message || 'Unable to prepare printable payment receipt.');
    } finally {
      setActionBusy(false);
    }
  };

  const exportCsv = (rows) => {
    const csvRows = [
      ['Property', 'City', 'Rooms', 'Period Occupancy', 'Billed Revenue', 'Net Payments', 'Outstanding', 'From', 'To'],
    ];
    rows.forEach((row) =>
      csvRows.push([
        row.name,
        row.city,
        row.activeRoomsCount ?? 0,
        row.occupancyLabel,
        row.billedRevenueLabel,
        row.netPaymentsLabel,
        row.outstandingLabel,
        dateRange.from,
        dateRange.to,
      ])
    );
    const csv = csvRows
      .map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    anchor.download = `${brandSlug}-report-${dateRange.from}-to-${dateRange.to}.csv`;
    anchor.click();
    URL.revokeObjectURL(anchor.href);
    flash('Report CSV downloaded.');
  };

  const handleSettingsSave = async (event) => {
    event.preventDefault();
    if (actionBusy || !settingsValues) return;

    const policyToValidate =
      user.role === ROLES.SUPER_ADMIN
        ? settingsValues.defaultPricingPolicy
        : settingsValues.pricingPolicy;
    const policyErr = validatePricingPolicy(policyToValidate);
    if (policyErr) {
      return fail(policyErr);
    }

    setActionBusy(true);
    try {
      if (user.role === ROLES.SUPER_ADMIN) {
        const cleanBrandName = String(settingsValues.brandName || '').trim();
        const cleanSupportEmail = String(settingsValues.supportEmail || '').trim();
        const cleanSupportPhone = String(settingsValues.supportPhone || '').trim();
        if (cleanBrandName.length < 2) {
          setActionBusy(false);
          return fail('Brand name must be at least 2 characters.');
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanSupportEmail)) {
          setActionBusy(false);
          return fail('Please enter a valid brand email address.');
        }
        if (cleanSupportPhone && (cleanSupportPhone.length < 3 || cleanSupportPhone.length > 30 || !/^[+\d\s().-]+$/.test(cleanSupportPhone))) {
          setActionBusy(false);
          return fail('Contact phone number must be 3 to 30 valid phone characters.');
        }
        const normalizedDefaultPolicy = mergePolicyDefaults(settingsValues.defaultPricingPolicy);
        const updated = await settingsService.updateSystem({
          brandName: cleanBrandName,
          supportEmail: cleanSupportEmail,
          supportPhone: cleanSupportPhone || null,
          supportAddress: {
            street: String(settingsValues.supportAddress?.street || '').trim(),
            city: String(settingsValues.supportAddress?.city || '').trim(),
            state: String(settingsValues.supportAddress?.state || '').trim(),
            postalCode: String(settingsValues.supportAddress?.postalCode || '').trim(),
            country: String(settingsValues.supportAddress?.country || '').trim(),
          },
          defaultCurrency: settingsValues.defaultCurrency,
          defaultTaxRate: normalizedDefaultPolicy.standardTax.enabled
            ? Number(normalizedDefaultPolicy.standardTax.rate ?? 0)
            : 0,
          defaultServiceChargeRate: Number(normalizedDefaultPolicy.serviceCharge.rate ?? 0),
          defaultCancellationWindowHours: Number(
            normalizedDefaultPolicy.cancellationFee.freeCancellationHours ?? 24
          ),
          defaultCancellationFeePercent: Number(
            normalizedDefaultPolicy.cancellationFee.percentage ?? 0
          ),
          defaultPricingPolicy: normalizedDefaultPolicy,
          allowGuestSelfRegistration: Boolean(settingsValues.allowGuestSelfRegistration),
          emailNotifications: Boolean(settingsValues.emailNotifications),
        });
        setSettingsValues(updated);
        syncBrand(updated);
        await refreshBrand();
      } else {
        const normalizedHotelPolicy = mergePolicyDefaults(settingsValues.pricingPolicy);
        const updated = await settingsService.updateHotel(currentHotelId, {
          invoicePrefix: settingsValues.invoicePrefix,
          bookingPrefix: settingsValues.bookingPrefix,
          defaultCurrency: settingsValues.defaultCurrency || settingsValues.currency,
          taxRate: normalizedHotelPolicy.standardTax.enabled
            ? Number(normalizedHotelPolicy.standardTax.rate ?? 0)
            : 0,
          serviceChargeRate: Number(normalizedHotelPolicy.serviceCharge.rate ?? 0),
          resortFeePerNight: Number(normalizedHotelPolicy.resortFee.amount ?? 0),
          cityTaxPerGuestNight: Number(normalizedHotelPolicy.cityTax.amount ?? 0),
          checkInTime: settingsValues.checkInTime,
          checkOutTime: settingsValues.checkOutTime,
          bookingPolicy: {
            cancellationWindowHours: Number(
              normalizedHotelPolicy.cancellationFee.freeCancellationHours ?? 24
            ),
            cancellationFeePercent: Number(
              normalizedHotelPolicy.cancellationFee.percentage ?? 0
            ),
          },
          pricingPolicy: normalizedHotelPolicy,
          emailNotifications: Boolean(settingsValues.emailNotifications),
          requireSupervisorVerificationForHousekeeping: Boolean(
            settingsValues.requireSupervisorVerificationForHousekeeping
          ),
          maintenanceAutoBlockRoom: Boolean(settingsValues.maintenanceAutoBlockRoom),
          allowWalkInCheckIn: Boolean(settingsValues.allowWalkInCheckIn),
        });
        setSettingsValues(updated);
      }
      setSettingsSaved(true);
      flash('Settings saved.');
    } catch (err) {
      fail(err?.message || 'Unable to save settings.');
    } finally {
      setActionBusy(false);
    }
  };

  // Option builders for forms
  const getOptions = (type) => {
    if (type === 'role') {
      return [
        [ROLES.STAFF, 'Staff'],
        ...(user.role === ROLES.SUPER_ADMIN
          ? [
              [ROLES.HOTEL_ADMIN, 'Hotel Admin'],
              [ROLES.SUPER_ADMIN, 'Super Admin'],
            ]
          : []),
      ];
    }
    if (type === 'hotel') {
      return hotelsList.map((h) => [h.id || h._id, h.name]);
    }
    if (type === 'guest') {
      return lookupData.guests.map((g) => [g.id || g._id, `${g.firstName} ${g.lastName} (${g.email})`]);
    }
    if (type === 'roomType') {
      return lookupData.roomTypes.map((rt) => [rt.id || rt._id, `${rt.name} (${formatMoney(rt.basePrice, currentHotel?.currency)})`]);
    }
    if (type === 'availableRoom') {
      return lookupData.availableRooms.map((r) => [r.id || r._id, `Room ${r.roomNumber}`]);
    }
    if (type === 'room') {
      return lookupData.rooms.map((r) => [r.id || r._id, `Room ${r.roomNumber}`]);
    }
    if (type === 'housekeeper') {
      const hkList = lookupData.staff.filter(
        (s) =>
          s.isActive !== false &&
          s.role === ROLES.STAFF &&
          (hasPermissionGroup(s, PERMISSION_GROUPS.HOUSEKEEPING) || hasPermission(s, 'housekeeping:write'))
      );
      return (hkList.length > 0 ? hkList : lookupData.staff.filter((s) => s.role === ROLES.STAFF && s.isActive !== false)).map(
        (s) => [s.id || s._id, s.fullName]
      );
    }
    if (type === 'service') {
      return lookupData.services.map((s) => [
        s.id || s._id,
        `${s.name} (${formatMoney(s.price, s.currency)})`,
      ]);
    }
    if (type === 'guestStayBooking') {
      return lookupData.bookings
        .filter((b) => [BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.CONFIRMED].includes(b.status))
        .sort((a, b) => Number(b.status === BOOKING_STATUS.CHECKED_IN) - Number(a.status === BOOKING_STATUS.CHECKED_IN))
        .map((b) => [b.id || b._id, `${b.bookingNumber} · ${b.hotel?.name || ''} (${cleanLabel(b.status)})`]);
    }
    if (type === 'checkedOutBooking') {
      return lookupData.bookings
        .filter((b) => b.status === BOOKING_STATUS.CHECKED_OUT)
        .map((b) => [b.id || b._id, `${b.bookingNumber} · ${b.hotel?.name || ''}`]);
    }
    if (type === 'roomStatus') {
      return [
        [ROOM_STATUS.AVAILABLE, 'Available'],
        [ROOM_STATUS.MAINTENANCE, 'Maintenance'],
        [ROOM_STATUS.OUT_OF_ORDER, 'Out of Order'],
      ];
    }
    if (type === 'idType') {
      return [
        ['passport', 'Passport'],
        ['driversLicense', 'Driver’s license'],
        ['nationalId', 'National ID'],
        ['other', 'Other'],
      ];
    }
    if (type === 'bookingSource') {
      return [
        ['online', 'Online'],
        ['walk-in', 'Walk-in'],
        ['phone', 'Phone'],
        ['ota', 'OTA'],
      ];
    }
    if (type === 'taskType') return TASK_TYPE_OPTIONS;
    if (type === 'hkPriority') return HOUSEKEEPING_PRIORITY_OPTIONS;
    if (type === 'maintCategory') return MAINTENANCE_CATEGORY_OPTIONS;
    if (type === 'maintPriority') return MAINTENANCE_PRIORITY_OPTIONS;
    if (type === 'serviceCategory') return SERVICE_CATEGORY_OPTIONS;
    return [];
  };

  const formCollection = editingRecord?.collection || currentCollection;

  const formFields = (FORM_FIELDS[formCollection] || []).filter(
    ([name]) =>
      !(editingRecord && formCollection === 'users' && name === 'password') &&
      !(editingRecord && formCollection === 'guests' && name === 'password')
  );

  const renderFormInput = (field) => {
    const [name, , type, required] = field;
    const isRequired =
      editingRecord && ['users', 'guests'].includes(formCollection) && name === 'password'
        ? false
        : editingRecord && formCollection === 'guests' && name === 'phone'
          ? false
          : required;
    const value = formValues[name] ?? (name === 'hotelId' ? currentHotelId : name === 'role' ? ROLES.STAFF : '');

    if (type === 'guest') {
      return (
        <GuestSelectorField
          hotelId={formValues.hotelId || currentHotelId}
          value={value}
          initialGuests={lookupData.guests || []}
          required={isRequired}
          disabled={Boolean(editingRecord) || actionBusy}
          onSelectGuest={(guestId, guestObj) => {
            setFormValues((prev) => ({ ...prev, guestId }));
            if (guestObj) {
              setLookupData((prev) => ({
                ...prev,
                guests: [
                  guestObj,
                  ...(prev.guests || []).filter(
                    (g) => String(g.id || g._id) !== String(guestId)
                  ),
                ],
              }));
            }
          }}
          onGuestCreated={(created) => {
            const createdId = created?.id || created?._id;
            if (!createdId) return;
            setLookupData((prev) => ({
              ...prev,
              guests: [
                created,
                ...(prev.guests || []).filter(
                  (g) => String(g.id || g._id) !== String(createdId)
                ),
              ],
            }));
          }}
        />
      );
    }

    if (type === 'permissionGroups') {
      const selectedRole = formValues.role || ROLES.STAFF;
      if (selectedRole !== ROLES.STAFF) {
        return <span className="portal-muted">Full access included for {cleanLabel(selectedRole)}.</span>;
      }
      const selected = Array.isArray(formValues.permissionGroups) ? formValues.permissionGroups : [];
      return (
        <div className="portal-checkbox-group">
          {PERMISSION_GROUP_LIST.map((grp) => (
            <label key={grp} className="portal-toggle">
              <input
                type="checkbox"
                checked={selected.includes(grp)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...new Set([...selected, grp])]
                    : selected.filter((g) => g !== grp);
                  setFormValues({ ...formValues, permissionGroups: next });
                }}
              />
              {PERMISSION_GROUP_LABELS[grp]}
            </label>
          ))}
        </div>
      );
    }

    if (
      [
        'role',
        'hotel',
        'roomType',
        'availableRoom',
        'room',
        'housekeeper',
        'service',
        'guestStayBooking',
        'checkedOutBooking',
        'roomStatus',
        'idType',
        'bookingSource',
        'taskType',
        'hkPriority',
        'maintCategory',
        'maintPriority',
        'serviceCategory',
      ].includes(type)
    ) {
      return (
        <select
          required={isRequired}
          value={value}
          onChange={(e) => setFormValues({ ...formValues, [name]: e.target.value })}
        >
          <option value="">Select…</option>
          {getOptions(type).map(([id, label]) => (
            <option value={id} key={id}>
              {label}
            </option>
          ))}
        </select>
      );
    }
    if (type === 'password') {
      return (
        <Input
          type="password"
          placeholder="Enter your password"
          required={isRequired}
          value={value}
          onChange={(e) => setFormValues({ ...formValues, [name]: e.target.value })}
        />
      );
    }
    if (type === 'textarea') {
      return (
        <textarea
          required={isRequired}
          rows="3"
          value={value}
          onChange={(e) => setFormValues({ ...formValues, [name]: e.target.value })}
        />
      );
    }
    if (type === 'rating') {
      return (
        <select
          required
          value={value}
          onChange={(e) => setFormValues({ ...formValues, [name]: e.target.value })}
        >
          <option value="">Choose rating…</option>
          {[5, 4, 3, 2, 1].map((rating) => (
            <option key={rating} value={rating}>
              {rating} / 5
            </option>
          ))}
        </select>
      );
    }
    if (type === 'checkbox') {
      const checkedValue =
        formValues[name] === undefined && ['eligibleForServiceCharge', 'isTaxable'].includes(name)
          ? true
          : Boolean(value);
      return (
        <input
          type="checkbox"
          checked={checkedValue}
          onChange={(e) => setFormValues({ ...formValues, [name]: e.target.checked })}
        />
      );
    }
    if (type === 'file' || type === 'file-multiple') {
      const targetCollection = editingRecord?.collection || currentCollection;
      const mediaService = targetCollection === 'rooms' ? roomService : roomTypeService;
      const recordId = editingRecord?.record?.id || editingRecord?.record?._id;
      return (
        <ImageUploadField
          multiple={type === 'file-multiple'}
          existingUrl={type === 'file' ? editingRecord?.record?.coverImage || null : null}
          existingMedia={
            type === 'file-multiple' ? editingRecord?.record?.media || [] : []
          }
          markedForRemoval={Boolean(formValues.removeCoverImage)}
          onToggleRemoveExisting={(next) =>
            setFormValues((prev) => ({ ...prev, removeCoverImage: next }))
          }
          selectedFiles={formValues[name] ?? (type === 'file-multiple' ? [] : null)}
          onChangeFiles={(nextFiles) =>
            setFormValues((prev) => ({ ...prev, [name]: nextFiles }))
          }
          onRemoveExistingMedia={
            type === 'file-multiple' && recordId
              ? async (publicId) => {
                  try {
                    const updated = await mediaService.removeMedia(recordId, publicId);
                    setEditingRecord((current) =>
                      current ? { ...current, record: updated || current.record } : current
                    );
                    refreshAll();
                  } catch (err) {
                    fail(err?.message || 'Unable to remove room photograph.');
                  }
                }
              : null
          }
          onReplaceExistingMedia={
            type === 'file-multiple' && recordId
              ? async (publicId, file) => {
                  try {
                    const updated = await mediaService.replaceMedia(recordId, publicId, file);
                    setEditingRecord((current) =>
                      current ? { ...current, record: updated || current.record } : current
                    );
                    refreshAll();
                    flash('Room photograph replaced.');
                  } catch (err) {
                    fail(err?.message || 'Unable to replace room photograph.');
                  }
                }
              : null
          }
          busy={actionBusy}
        />
      );
    }
    return (
      <input
        required={isRequired}
        type={type}
        step={type === 'number' && ['price', 'basePrice', 'size'].includes(name) ? 'any' : undefined}
        min={
          type === 'number'
            ? ['children', 'floor', 'price', 'basePrice'].includes(name)
              ? '0'
              : '1'
            : undefined
        }
        value={value}
        onChange={(e) => setFormValues({ ...formValues, [name]: e.target.value })}
      />
    );
  };

  // Display formatting for table cells using backend-populated objects
  const displayValue = (key, value, record) => {
    if (key === 'coverImage') {
      const thumb = value || record.images?.[0] || null;
      return thumb ? (
        <img
          src={thumb}
          alt={record.name || (record.roomNumber ? `Room ${record.roomNumber}` : 'Property thumbnail')}
          className="portal-table-thumb"
        />
      ) : (
        <span className="portal-table-thumb--empty">No img</span>
      );
    }
    if (key === 'city') return record.address?.city || '—';
    if (key === 'country') return record.address?.country || '—';
    if (key === 'id') return value || record._id || '—';
    if (key === 'associatedHotels') {
      const names = (value || []).map((hotel) => hotel.name).filter(Boolean);
      return names.length ? names.join(', ') : 'No associated hotel';
    }
    if (key === 'portalAccountStatus') {
      return (
        <Badge
          status={value === 'Portal Account Created' ? 'active' : 'inactive'}
          label={value || 'No Portal Account'}
          size="sm"
        />
      );
    }
    if (key === 'guestName') {
      return record.guest?.fullName || record.guestSnapshot?.fullName || value || '—';
    }
    if (key === 'roomNumber') {
      return record.room?.roomNumber || record.bookingSnapshot?.roomNumber || value || 'Unassigned';
    }
    if (key === 'roomTypeName') {
      return record.roomType?.name || value || '—';
    }
    if (key === 'bookingNumber') {
      return record.booking?.bookingNumber || record.bookingSnapshot?.bookingNumber || value || '—';
    }
    if (key === 'invoiceNumber') {
      return record.invoice?.invoiceNumber || value || '—';
    }
    if (key === 'serviceName') {
      return record.service?.name || record.serviceSnapshot?.name || value || '—';
    }
    if (key === 'assignedStaffName') {
      return record.assignedStaff?.fullName || 'Unassigned';
    }
    if (key === 'reportedByName') {
      return record.reportedBy?.fullName || record.reportedByName || '—';
    }
    if (value === undefined || value === null || value === '') return '—';
    if (MONEY_DISPLAY_FIELDS.has(key)) {
      return formatMoney(value, record.currency || record.hotel?.currency || currentHotel?.currency || 'PKR');
    }
    if (['status', 'priority', 'housekeepingStatus'].includes(key)) {
      return <Badge status={String(value)} size="sm" />;
    }
    if (key === 'isActive') return <Badge status={value ? 'active' : 'inactive'} size="sm" />;
    if (key === 'isRead') {
      return <Badge status={value ? 'read' : 'active'} label={value ? 'Read' : 'Unread'} size="sm" />;
    }
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (/At$|Date$/.test(key) && !Number.isNaN(Date.parse(value))) {
      return new Date(value).toLocaleDateString();
    }
    return cleanLabel(value);
  };

  const renderRecordActions = (key, record) => {
    const btn = (label, action, variant = 'outline', disabled = false) => (
      <Button
        key={action}
        size="sm"
        variant={variant}
        disabled={actionBusy || disabled}
        onClick={() => performAction(record, action)}
      >
        {label}
      </Button>
    );

    if (key === 'guests') {
      return (
        <Button size="sm" variant="outline" onClick={() => openGuestDetails(record)}>
          View details
        </Button>
      );
    }

    if (key === 'bookings') {
      const canWriteBooking = user.role !== ROLES.GUEST && hasPermission(user, 'bookings:write');
      const canCheckInPerm = canWriteBooking;
      const canInvoicePerm = user.role !== ROLES.GUEST && hasPermission(user, 'invoices:write');
      const canCheckIn = canCheckInPerm && record.status === BOOKING_STATUS.CONFIRMED;
      const canConfirm = canWriteBooking && record.status === BOOKING_STATUS.PENDING;
      const canCheckOut = canCheckInPerm && record.status === BOOKING_STATUS.CHECKED_IN;
      const canCancel =
        (user.role === ROLES.GUEST || canWriteBooking) &&
        [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED].includes(record.status);
      const canNoShow = canWriteBooking && record.status === BOOKING_STATUS.CONFIRMED;
      const canInvoice =
        canInvoicePerm &&
        [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.CHECKED_OUT].includes(
          record.status
        );

      return (
        <>
          <Button
            key="breakdown"
            size="sm"
            variant="outline"
            onClick={() => setBreakdownTarget({ type: 'booking', record })}
          >
            Breakdown
          </Button>
          {canConfirm && btn('Confirm', 'confirmBooking', 'primary')}
          {canCheckIn && btn('Check in', 'checkIn', 'primary')}
          {canCheckOut && btn('Check out', 'checkOut', 'primary')}
          {canInvoice && btn('Invoice', 'generateInvoice')}
          {canNoShow && btn('No-show', 'noShow')}
          {canCancel && btn('Cancel', 'cancel', 'ghost-danger')}
        </>
      );
    }

    if (key === 'invoices') {
      const canWriteInv = user.role !== ROLES.GUEST && hasPermission(user, 'invoices:write');
      const canPay = user.role !== ROLES.GUEST && hasPermission(user, 'payments:write');
      const canAdminInv = user.role !== ROLES.GUEST && hasPermission(user, 'invoices:admin');
      return (
        <>
          <Button
            key="breakdown"
            size="sm"
            variant="outline"
            onClick={() => setBreakdownTarget({ type: 'invoice', record })}
          >
            Breakdown
          </Button>
          {canWriteInv && record.status === INVOICE_STATUS.DRAFT && btn('Issue', 'issueInvoice')}
          {canWriteInv && record.status !== INVOICE_STATUS.VOID && btn('Add charge', 'charge')}
          {canPay &&
            record.status !== INVOICE_STATUS.VOID &&
            Number(record.balanceDue) > 0 &&
            btn('Record payment', 'pay', 'primary')}
          {canAdminInv && record.status !== INVOICE_STATUS.VOID && btn('Discount', 'discount')}
          {canAdminInv &&
            record.status !== INVOICE_STATUS.VOID &&
            Number(record.amountPaid || 0) === 0 &&
            btn('Void', 'voidInvoice', 'ghost-danger')}
          <Button size="sm" variant="outline" onClick={() => printInvoice(record)}>
            Print
          </Button>
        </>
      );
    }

    if (key === 'payments') {
      const canRefund = user.role !== ROLES.GUEST && hasPermission(user, 'payments:refund');
      return (
        <>
          {canRefund &&
            [PAYMENT_STATUS.COMPLETED, PAYMENT_STATUS.PARTIALLY_REFUNDED].includes(record.status) &&
            Number(record.netAmount ?? record.amount) > 0 &&
            btn('Refund', 'refund', 'ghost-danger')}
          <Button size="sm" variant="outline" onClick={() => printPayment(record)}>
            Print
          </Button>
        </>
      );
    }

    if (key === 'housekeeping') {
      const isSupervisor = hasPermission(user, 'housekeeping:supervise');
      const canWorkHk = hasPermission(user, 'housekeeping:write');
      const isAssigned = !record.assignedTo || String(record.assignedTo) === String(user.userId);
      const staffOptions = isSupervisor ? getOptions('housekeeper') : [];

      return (
        <>
          {isSupervisor &&
            ![HOUSEKEEPING_TASK_STATUS.VERIFIED, HOUSEKEEPING_TASK_STATUS.CANCELLED, HOUSEKEEPING_TASK_STATUS.SKIPPED].includes(
              record.status
            ) && (
              <select
                aria-label={`Assign housekeeping task ${record.taskNumber}`}
                disabled={actionBusy}
                value={record.assignedTo || ''}
                onChange={(e) => assignHousekeeper(record, e.target.value)}
                style={{ maxWidth: 150 }}
              >
                <option value="">Assign staff…</option>
                {staffOptions.map(([sId, sName]) => (
                  <option key={sId} value={sId}>
                    {sName}
                  </option>
                ))}
              </select>
            )}
          {record.status === HOUSEKEEPING_TASK_STATUS.COMPLETED && !record.verifiedBy && (
            isSupervisor ? (
              btn('Verify clean', 'verifyTask', 'primary')
            ) : (
              <Badge status="pending" label="Awaiting verification" size="sm" />
            )
          )}
          {record.status === HOUSEKEEPING_TASK_STATUS.VERIFIED && (
            <Badge status="verified" label="Verified" size="sm" />
          )}
          {canWorkHk && isAssigned && record.status === HOUSEKEEPING_TASK_STATUS.PENDING &&
            btn('Start cleaning', 'taskStart', 'primary')}
          {canWorkHk && isAssigned && record.status === HOUSEKEEPING_TASK_STATUS.IN_PROGRESS &&
            btn(
              record.checklistItems?.some((item) => !item.isDone) ? 'Finish checklist' : 'Complete task',
              'taskComplete',
              'primary',
              record.checklistItems?.some((item) => !item.isDone)
            )}
        </>
      );
    }

    if (key === 'maintenance') {
      const isSupervisor = hasPermission(user, 'maintenance:supervise');
      const canWriteMaint = hasPermission(user, 'maintenance:write');
      return (
        <>
          {canWriteMaint &&
            [MAINTENANCE_STATUS.OPEN, MAINTENANCE_STATUS.ASSIGNED, MAINTENANCE_STATUS.IN_PROGRESS].includes(
              record.status
            ) &&
            btn(
              record.status === MAINTENANCE_STATUS.IN_PROGRESS ? 'Complete' : 'Start work',
              'maintProgress',
              'primary'
            )}
          {isSupervisor &&
            record.status === MAINTENANCE_STATUS.COMPLETED &&
            !record.verifiedBy &&
            btn('Verify', 'maintVerify', 'primary')}
          {isSupervisor &&
            ![MAINTENANCE_STATUS.COMPLETED, MAINTENANCE_STATUS.CANCELLED].includes(record.status) &&
            btn('Cancel', 'maintCancel', 'ghost-danger')}
        </>
      );
    }

    if (key === 'serviceRequests') {
      if (user.role === ROLES.GUEST) {
        if (record.status === SERVICE_REQUEST_STATUS.PENDING) {
          return btn('Cancel request', 'cancelRequest', 'ghost-danger');
        }
        return <span className="text-muted">—</span>;
      }
      return (
        <>
          {![SERVICE_REQUEST_STATUS.COMPLETED, SERVICE_REQUEST_STATUS.CANCELLED, SERVICE_REQUEST_STATUS.REJECTED].includes(
            record.status
          ) &&
            btn(
              record.status === SERVICE_REQUEST_STATUS.PENDING ? 'Start service' : 'Complete & charge',
              'requestProgress',
              'primary'
            )}
          {record.status === SERVICE_REQUEST_STATUS.COMPLETED &&
            !record.postedToInvoice &&
            btn('Post to invoice', 'postToInvoice')}
        </>
      );
    }

    if (key === 'hotels') return btn(record.isActive === false ? 'Activate' : 'Deactivate', 'toggleHotel');
    if (key === 'users') {
      if (String(record.id || record._id) === String(user.userId)) return <span className="text-muted">Self</span>;
      return btn(record.isActive === false ? 'Activate' : 'Deactivate', 'toggleUser');
    }
    if (key === 'roomTypes') return btn(record.isActive === false ? 'Activate' : 'Deactivate', 'toggleRoomType');
    if (key === 'services') return btn(record.isActive === false ? 'Activate' : 'Deactivate', 'toggleService');
    if (key === 'rooms') {
      const canManageRooms = hasPermission(user, 'rooms:write');
      const isAdmin = [ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN].includes(user.role);
      return (
        <>
          {canManageRooms &&
            record.status === ROOM_STATUS.AVAILABLE &&
            btn('Mark maintenance', 'roomMaintenance')}
          {canManageRooms &&
            record.status === ROOM_STATUS.MAINTENANCE &&
            btn('Return to service', 'roomMaintenance')}
          {isAdmin && btn(record.isActive === false ? 'Activate' : 'Deactivate', 'toggleRoomActive')}
        </>
      );
    }
    if (key === 'feedback' && ([ROLES.SUPER_ADMIN, ROLES.HOTEL_ADMIN].includes(user.role) || hasPermission(user, 'feedback:write'))) {
      return (
        <>
          {btn(record.managementReply ? 'Edit reply' : 'Reply', 'respondFeedback')}
          {btn(record.moderationStatus === 'hidden' ? 'Publish' : 'Hide', 'moderateFeedback')}
        </>
      );
    }
    if (key === 'notifications') {
      return !record.isRead ? btn('Mark read', 'notificationRead') : <span className="text-muted">Read</span>;
    }

    return <span className="text-muted">—</span>;
  };

  const tableColumns = (key) => {
    const fields = COLUMN_PRESETS[key] || ['name', 'status', 'createdAt'];
    const cols = fields.map((field) => ({
      key: field,
      label: COLUMN_LABELS[field] || cleanLabel(field),
      render: (value, record) =>
        field === 'checklistItems' ? (
          <div className="portal-task-checklist">
            {(value || []).map((item, idx) => (
              <label key={`${record.id || record._id}-${item.item}-${idx}`}>
                <input
                  type="checkbox"
                  checked={Boolean(item.isDone)}
                  disabled={
                    actionBusy ||
                    !hasPermission(user, 'housekeeping:write') ||
                    [HOUSEKEEPING_TASK_STATUS.COMPLETED, HOUSEKEEPING_TASK_STATUS.VERIFIED].includes(
                      record.status
                    )
                  }
                  onChange={(e) => toggleChecklistItem(record, idx, e.target.checked)}
                />
                {item.item}
              </label>
            ))}
          </div>
        ) : (
          displayValue(field, value, record)
        ),
    }));

    if (selectedSection === 'reservations' && user.role !== ROLES.GUEST) {
      cols.push({
        key: 'roomAllocation',
        label: 'Room allocation',
        render: (_v, record) => {
          if (![BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED].includes(record.status)) {
            return record.room?.roomNumber ? `Room ${record.room.roomNumber}` : '—';
          }
          const freeRooms = bookingAvailRooms[record.id || record._id] || [];
          return (
            <select
              aria-label={`Allocate room for ${record.bookingNumber}`}
              disabled={actionBusy}
              value={record.roomId || ''}
              onChange={(e) => allocateRoom(record, e.target.value)}
            >
              <option value="">
                {record.room?.roomNumber ? `Room ${record.room.roomNumber}` : 'Assign room…'}
              </option>
              {freeRooms.map((r) => (
                <option key={r.id || r._id} value={r.id || r._id}>
                  Room {r.roomNumber}
                </option>
              ))}
            </select>
          );
        },
      });
    }

    const editable =
      user.role !== ROLES.GUEST &&
      ((key === 'hotels' && hasPermission(user, 'hotels:write')) ||
        (key === 'users' && hasPermission(user, 'users:write')) ||
        (key === 'guests' && hasPermission(user, 'guests:write')) ||
        ((key === 'rooms' || key === 'roomTypes') && hasPermission(user, 'rooms:write')) ||
        (key === 'services' && hasPermission(user, 'services:write')) ||
        (key === 'bookings' && hasPermission(user, 'bookings:write')));

    cols.push({
      key: 'actions',
      label: 'Actions',
      render: (_v, record) => {
        const canEditRow =
          editable &&
          !(
            key === 'bookings' &&
            [BOOKING_STATUS.CHECKED_OUT, BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW].includes(
              record.status
            )
          );
        return (
          <div className="portal-actions">
            {canEditRow && (
              <Button size="sm" variant="outline" disabled={actionBusy} onClick={() => startEditing(record, key)}>
                Edit
              </Button>
            )}
            {renderRecordActions(key, record)}
          </div>
        );
      },
    });

    return cols;
  };

  const titleAndSubtitle = TITLES[selectedSection] || TITLES.overview;
  const [greeting] = useState(() => (new Date().getHours() < 12 ? 'morning' : 'afternoon'));
  const heading =
    selectedSection === 'overview'
      ? [`Good ${greeting}, ${user.fullName.split(' ')[0]}`, titleAndSubtitle[1]]
      : selectedSection === 'bookings' && user.role === ROLES.GUEST
        ? ['My reservations', 'Manage the stays attached to your guest account.']
        : titleAndSubtitle;

  const pageTitleText = heading[0];
  useEffect(() => {
    document.title = `${pageTitleText} | ${brandName}`;
  }, [pageTitleText, brandName]);

  const createOptions = useMemo(() => {
    if (!hasSectionAccess) return null;
    if (selectedSection === 'hotels' && hasPermission(user, 'hotels:write')) return ['Add hotel', 'hotels'];
    if (selectedSection === 'users' && subTab === 'users' && hasPermission(user, 'users:write')) return ['Add staff / user', 'users'];
    if (selectedSection === 'guests' && hasPermission(user, 'guests:write')) return ['Register guest', 'guests'];
    if (selectedSection === 'rooms' && hasPermission(user, 'rooms:write')) {
      return subTab === 'room-types' ? ['Add room type', 'roomTypes'] : ['Add room', 'rooms'];
    }
    if (selectedSection === 'reservations' && subTab !== 'availability' && hasPermission(user, 'bookings:write')) {
      return ['New reservation', 'bookings'];
    }
    if (selectedSection === 'services') {
      if (user.role === ROLES.GUEST) return ['Request service', 'serviceRequests'];
      if (subTab === 'catalog' && hasPermission(user, 'services:write')) return ['Add service', 'services'];
      return null;
    }
    if (selectedSection === 'housekeeping' && hasPermission(user, 'housekeeping:supervise')) {
      return ['Create task', 'housekeeping'];
    }
    if (selectedSection === 'maintenance' && hasPermission(user, 'maintenance:write')) {
      return ['Report issue', 'maintenance'];
    }
    if (selectedSection === 'feedback' && user.role === ROLES.GUEST) {
      return ['Leave feedback', 'feedback'];
    }
    return null;
  }, [hasSectionAccess, selectedSection, subTab, user]);

  const renderAvailability = () => {
    const availValid = availabilityDates.checkIn && availabilityDates.checkOut > availabilityDates.checkIn;
    return (
      <>
        <Card
          title="Check availability for a stay"
          subtitle="Rooms are queried live from /api/v1/rooms/available with maintenance, housekeeping, and overlap rules enforced."
        >
          <div className="portal-date-filters" aria-label="Room availability dates">
            <label>
              Check-in
              <input
                type="date"
                value={availabilityDates.checkIn}
                max={availabilityDates.checkOut || undefined}
                onChange={(e) => setAvailabilityDates((d) => ({ ...d, checkIn: e.target.value }))}
              />
            </label>
            <label>
              Check-out
              <input
                type="date"
                value={availabilityDates.checkOut}
                min={availabilityDates.checkIn || undefined}
                onChange={(e) => setAvailabilityDates((d) => ({ ...d, checkOut: e.target.value }))}
              />
            </label>
            {!availValid && (
              <span role="alert" className="portal-filter-error">
                Choose a check-out date after check-in.
              </span>
            )}
          </div>
          <Table
            data={availableRoomsList}
            loading={loading}
            error={error}
            onRetry={refreshAll}
            columns={[
              { key: 'roomNumber', label: 'Room' },
              { key: 'roomTypeName', label: 'Room type' },
              { key: 'floor', label: 'Floor' },
              { key: 'housekeepingStatus', label: 'Readiness', render: (v) => <Badge status={String(v)} size="sm" /> },
            ]}
            emptyTitle="No rooms available for these dates"
            emptyMessage="Try another stay window or check housekeeping/maintenance status."
          />
        </Card>

        <Card
          title="Reservations ready for allocation"
          subtitle="Assign a clean room returned by the backend for each reservation's stay window."
        >
          <Table
            data={records}
            loading={loading}
            columns={[
              { key: 'bookingNumber', label: 'Reservation' },
              { key: 'guestName', label: 'Guest', render: (v, r) => displayValue('guestName', v, r) },
              { key: 'checkInDate', label: 'Arrival', render: (v, r) => displayValue('checkInDate', v, r) },
              { key: 'checkOutDate', label: 'Departure', render: (v, r) => displayValue('checkOutDate', v, r) },
              {
                key: 'allocation',
                label: 'Room allocation',
                render: (_v, booking) => {
                  const freeRooms = bookingAvailRooms[booking.id || booking._id] || [];
                  return (
                    <select
                      aria-label={`Allocate room for ${booking.bookingNumber}`}
                      disabled={actionBusy}
                      value={booking.roomId || ''}
                      onChange={(e) => allocateRoom(booking, e.target.value)}
                    >
                      <option value="">
                        {booking.room?.roomNumber ? `Room ${booking.room.roomNumber}` : 'Assign room…'}
                      </option>
                      {freeRooms.map((r) => (
                        <option key={r.id || r._id} value={r.id || r._id}>
                          Room {r.roomNumber}
                        </option>
                      ))}
                    </select>
                  );
                },
              },
              {
                key: 'actions',
                label: 'Actions',
                render: (_v, booking) => <div className="portal-actions">{renderRecordActions('bookings', booking)}</div>,
              },
            ]}
            emptyTitle="No arrivals to allocate"
            emptyMessage="Confirmed and pending reservations will appear here."
          />
        </Card>
      </>
    );
  };

  const renderInvoiceActionForms = () => (
    <>
      {chargeInvoice && ['billing', 'invoices'].includes(selectedSection) && (
        <form className="portal-create-form" onSubmit={submitServiceCharge}>
          <div className="portal-create-form__heading">
            <strong>Add service charge · {chargeInvoice.invoiceNumber}</strong>
            <span>Charges recalculate invoice taxes and balance on the server.</span>
          </div>
          <div className="portal-form-grid">
            <label>
              Catalog service (optional)
              <select
                value={chargeValues.serviceId}
                onChange={(e) => {
                  const svc = lookupData.services.find((s) => (s.id || s._id) === e.target.value);
                  const categoryMap = {
                    roomService: 'food',
                    dining: 'food',
                    laundry: 'laundry',
                    restaurant: 'restaurant',
                    other: 'other',
                  };
                  setChargeValues({
                    ...chargeValues,
                    serviceId: e.target.value,
                    description: svc ? svc.name : chargeValues.description,
                    unitPrice: svc ? String(svc.price) : chargeValues.unitPrice,
                    category: svc ? categoryMap[svc.category] || 'service' : chargeValues.category,
                    eligibleForServiceCharge: svc
                      ? svc.eligibleForServiceCharge !== false
                      : chargeValues.eligibleForServiceCharge,
                    isTaxable: svc ? svc.isTaxable !== false : chargeValues.isTaxable,
                  });
                }}
              >
                <option value="">Custom charge…</option>
                {lookupData.services.map((s) => (
                  <option key={s.id || s._id} value={s.id || s._id}>
                    {s.name} · {formatMoney(s.price, s.currency)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Description
              <input
                required
                value={chargeValues.description}
                onChange={(e) => setChargeValues({ ...chargeValues, description: e.target.value })}
              />
            </label>
            <label>
              Category
              <select
                value={chargeValues.category}
                onChange={(e) => setChargeValues({ ...chargeValues, category: e.target.value })}
              >
                <option value="service">Service</option>
                <option value="food">Food &amp; Dining</option>
                <option value="laundry">Laundry</option>
                <option value="restaurant">Restaurant</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>
              Unit price
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={chargeValues.unitPrice}
                onChange={(e) => setChargeValues({ ...chargeValues, unitPrice: e.target.value })}
              />
            </label>
            <label>
              Quantity
              <input
                required
                type="number"
                min="1"
                step="1"
                value={chargeValues.quantity}
                onChange={(e) => setChargeValues({ ...chargeValues, quantity: e.target.value })}
              />
            </label>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={Boolean(chargeValues.eligibleForServiceCharge)}
                onChange={(e) =>
                  setChargeValues({ ...chargeValues, eligibleForServiceCharge: e.target.checked })
                }
              />
              Eligible for service charge
            </label>
            <label className="portal-toggle">
              <input
                type="checkbox"
                checked={Boolean(chargeValues.isTaxable)}
                onChange={(e) =>
                  setChargeValues({ ...chargeValues, isTaxable: e.target.checked })
                }
              />
              Subject to standard tax
            </label>
          </div>
          <div className="portal-form-actions">
            <Button type="submit" loading={actionBusy}>
              Add charge
            </Button>
            <Button type="button" variant="outline" onClick={() => setChargeInvoice(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {paymentInvoice && ['billing', 'invoices'].includes(selectedSection) && (
        <form className="portal-create-form" onSubmit={submitPayment}>
          <div className="portal-create-form__heading">
            <strong>Record payment · {paymentInvoice.invoiceNumber}</strong>
            <span>
              Outstanding balance: {formatMoney(paymentInvoice.balanceDue, paymentInvoice.currency)}
            </span>
          </div>
          <div className="portal-form-grid">
            <label>
              Amount
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                max={paymentInvoice.balanceDue}
                value={paymentValues.amount}
                onChange={(e) => setPaymentValues({ ...paymentValues, amount: e.target.value })}
              />
            </label>
            <label>
              Payment method
              <select
                required
                value={paymentValues.method}
                onChange={(e) => setPaymentValues({ ...paymentValues, method: e.target.value })}
              >
                {PAYMENT_METHOD_OPTIONS.map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Notes
              <input
                value={paymentValues.notes}
                onChange={(e) => setPaymentValues({ ...paymentValues, notes: e.target.value })}
              />
            </label>
          </div>
          <div className="portal-form-actions">
            <Button type="submit" loading={actionBusy}>
              Record payment
            </Button>
            <Button type="button" variant="outline" onClick={() => setPaymentInvoice(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {discountInvoice && ['billing', 'invoices'].includes(selectedSection) && (
        <form className="portal-create-form" onSubmit={submitDiscount}>
          <div className="portal-create-form__heading">
            <strong>Apply discount · {discountInvoice.invoiceNumber}</strong>
            <span>Authorized for Hotel Admin and Super Admin.</span>
          </div>
          <div className="portal-form-grid">
            <label>
              Discount amount
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={discountValues.discountAmount}
                onChange={(e) =>
                  setDiscountValues({ ...discountValues, discountAmount: e.target.value })
                }
              />
            </label>
            <label>
              Reason
              <input
                value={discountValues.reason}
                onChange={(e) => setDiscountValues({ ...discountValues, reason: e.target.value })}
              />
            </label>
          </div>
          <div className="portal-form-actions">
            <Button type="submit" loading={actionBusy}>
              Apply discount
            </Button>
            <Button type="button" variant="outline" onClick={() => setDiscountInvoice(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </>
  );

  const renderSectionTabs = () => {
    let tabs = [];
    if (selectedSection === 'reservations' && user.role !== ROLES.GUEST) {
      tabs = [
        ['all', 'All Reservations'],
        ['arrivals', 'Arrivals / Check-In'],
        ['inHouse', 'In-House / Check-Out'],
        ['availability', 'Check Availability'],
      ];
    } else if (selectedSection === 'rooms') {
      tabs = [
        ['rooms', 'Rooms'],
        ['room-types', 'Room Types'],
      ];
    } else if (selectedSection === 'users' && hasPermission(user, 'users:read')) {
      tabs = [
        ['users', 'Accounts'],
        ['permissions', 'Staff Permissions'],
      ];
    } else if (selectedSection === 'services' && user.role !== ROLES.GUEST) {
      if (hasPermission(user, 'serviceRequests:read')) tabs.push(['requests', 'Service Requests']);
      if (hasPermission(user, 'services:read')) tabs.push(['catalog', 'Services Catalog']);
    } else if (selectedSection === 'billing' || (selectedSection === 'invoices' && user.role === ROLES.GUEST)) {
      if (user.role === ROLES.GUEST || hasPermission(user, 'invoices:read')) tabs.push(['invoices', 'Invoices']);
      if (user.role === ROLES.GUEST || hasPermission(user, 'payments:read')) tabs.push(['payments', 'Payments']);
    } else if (selectedSection === 'settings') {
      tabs = [
        ['general', user.role === ROLES.SUPER_ADMIN ? 'Global Settings' : 'Hotel Settings'],
        ...(hasPermission(user, 'auditLogs:read') ? [['audit', 'Activity Logs']] : []),
      ];
    }

    if (tabs.length <= 1) return null;
    return (
      <div className="portal-subtabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={subTab === key}
            className={`portal-subtab${subTab === key ? ' is-active' : ''}`}
            onClick={() => {
              setSubTab(key);
              setPage(1);
              setFormOpen(false);
              setEditingRecord(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    );
  };

  const renderSelectedContent = () => {
    if (!hasSectionAccess) {
      return (
        <EmptyState
          title="Access Restricted"
          message="Your assigned Staff permission groups do not allow access to this module. Contact your Hotel Admin if you need access."
          action={<Button onClick={() => navigate(config.base)}>Back to Dashboard</Button>}
        />
      );
    }

    if (selectedSection === 'overview') {
      return (
        <PortalOverview
          role={user.role}
          user={user}
          hotel={currentHotel}
          dashboard={dashboardData}
          revenueReport={revenueReport}
          notifications={recentNotifications}
          systemHealth={systemHealth}
          loading={loading}
          error={error}
          onRetry={refreshAll}
          portalBase={config.base}
        />
      );
    }

    if (selectedSection === 'reports') {
      return (
        <PortalReportsView
          role={user.role}
          hotels={hotelsList}
          currentHotel={currentHotel}
          dateRange={dateRange}
          setDateRange={setDateRange}
          reportHotelId={reportHotelId}
          setReportHotelId={setReportHotelId}
          validDateRange={validDateRange}
          occupancyReport={occupancyReport}
          revenueReport={revenueReport}
          bookingReport={bookingReport}
          housekeepingReport={housekeepingReport}
          maintenanceReport={maintenanceReport}
          loading={loading}
          error={error}
          onRetry={refreshAll}
          onExportCsv={exportCsv}
        />
      );
    }

    if (selectedSection === 'users' && subTab === 'permissions') {
      return (
        <>
          {renderSectionTabs()}
          <PortalPermissionsView
            staff={records}
            rolesMeta={lookupData.rolesMeta}
            currentUserId={user.userId}
            loading={loading}
            error={error}
            busyId={actionBusy ? 'busy' : null}
            onRetry={refreshAll}
            onRoleChange={async (person, newRole) => {
              setActionBusy(true);
              try {
                await userService.assignRole(
                  person.id || person._id,
                  newRole,
                  newRole === ROLES.STAFF ? (person.permissionGroups?.length ? person.permissionGroups : [PERMISSION_GROUPS.FRONT_DESK]) : []
                );
                flash(`Updated ${person.fullName} to ${cleanLabel(newRole)}.`);
                refreshAll();
              } catch (err) {
                fail(err?.message || 'Unable to change role.');
              } finally {
                setActionBusy(false);
              }
            }}
            onPermissionGroupsChange={async (person, nextGroups) => {
              setActionBusy(true);
              try {
                await userService.assignPermissions(person.id || person._id, {
                  permissionGroups: nextGroups,
                });
                flash(`Updated permissions for ${person.fullName}.`);
                refreshAll();
              } catch (err) {
                fail(err?.message || 'Unable to update permission groups.');
              } finally {
                setActionBusy(false);
              }
            }}
          />
        </>
      );
    }

    if (selectedSection === 'settings' && subTab === 'general') {
      return (
        <>
          {renderSectionTabs()}
          <PortalSettingsView
            role={user.role}
            hotel={currentHotel}
            settings={settingsValues}
            systemHealth={systemHealth}
            loading={loading}
            error={error}
            saving={actionBusy}
            savedFlag={settingsSaved}
            onChange={(key, val) => {
              setSettingsValues((prev) => ({ ...(prev || {}), [key]: val }));
              setSettingsSaved(false);
            }}
            onSave={handleSettingsSave}
            onRetry={refreshAll}
          />
        </>
      );
    }

    if (selectedSection === 'find-hotel') {
      return (
        <Card
          title={`Explore ${brandName}`}
          subtitle="Choose a hotel to view suites or book your next stay."
          actions={
            <SearchInput
              className="portal-card-search"
              ariaLabel="Search hotels"
              placeholder="Search city or hotel…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onClear={() => setQuery('')}
            />
          }
        >
          {loading ? (
            <LoadingSpinner size="md" showLabel label="Loading hotels…" />
          ) : records.length === 0 ? (
            <EmptyState title="No hotels match your search" message="Try clearing the search box." />
          ) : (
            <div className="portal-hotel-cards">
              {records.map((h) => (
                <article key={h.id || h._id} className="portal-hotel-card">
                  <div>
                    {h.coverImage ? (
                      <div className="portal-hotel-card__media mb-2">
                        <img src={h.coverImage} alt={h.name} />
                      </div>
                    ) : (
                      <div className="portal-hotel-card__media--empty mb-2">
                        No cover image
                      </div>
                    )}
                    <small className="portal-eyebrow">{h.address?.city || h.region || 'Destination'}</small>
                    <h3 style={{ margin: '4px 0', color: 'var(--color-navy)', fontSize: '1.05rem' }}>{h.name}</h3>
                    <p className="portal-muted mb-3">{h.tagline || h.description || 'Comfortable accommodation and direct booking.'}</p>
                  </div>
                  <div className="d-flex gap-2 flex-wrap">
                    <Button size="sm" onClick={() => navigate(`/booking?hotel=${h.slug || h.id || h._id}`)}>
                      Book Stay
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => navigate(`/hotels/${h.slug || h.id || h._id}`)}>
                      Details
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Card>
      );
    }

    if (selectedSection === 'profile' && user.role !== ROLES.GUEST) {
      return (
        <StaffProfileView
          profile={guestProfile}
          loading={loading}
          error={error}
          saving={actionBusy}
          onRetry={refreshAll}
          onSaveProfile={async (updates) => {
            setActionBusy(true);
            try {
              const updated = await userService.updateProfile(updates);
              setGuestProfile(updated);
              updateProfile({
                fullName: updated.fullName,
                phone: updated.phone,
                avatar: updated.avatar,
                hotels: updated.hotels,
              });
              flash('Your staff profile was updated.');
            } catch (err) {
              fail(err?.message || 'Unable to update staff profile.');
            } finally {
              setActionBusy(false);
            }
          }}
          onUploadAvatar={async (file) => {
            try {
              const updated = await userService.uploadAvatar(file);
              setGuestProfile(updated);
              updateProfile({ avatar: updated.avatar });
              flash('Profile photograph updated.');
            } catch (err) {
              fail(err?.message || 'Unable to upload profile photograph.');
            }
          }}
          onRemoveAvatar={async () => {
            try {
              const updated = await userService.removeAvatar();
              setGuestProfile(updated);
              updateProfile({ avatar: null });
              flash('Profile photograph removed.');
            } catch (err) {
              fail(err?.message || 'Unable to remove profile photograph.');
            }
          }}
          onChangePassword={async (curr, next) => {
            await changePassword(curr, next);
            toast.success('Password updated. Please sign in again.');
            navigate('/login', { replace: true });
          }}
        />
      );
    }

    if (selectedSection === 'profile' && user.role === ROLES.GUEST) {
      return (
        <GuestProfileView
          profile={guestProfile}
          loading={loading}
          error={error}
          saving={actionBusy}
          onRetry={refreshAll}
          onSaveProfile={async (updates) => {
            setActionBusy(true);
            try {
              const updated = await guestService.updateProfile(updates);
              setGuestProfile(updated);
              updateProfile({
                firstName: updated.firstName,
                lastName: updated.lastName,
                fullName: updated.fullName,
                phone: updated.phone,
              });
              flash('Your profile was updated.');
            } catch (err) {
              fail(err?.message || 'Unable to update profile.');
            } finally {
              setActionBusy(false);
            }
          }}
          onChangePassword={async (curr, next) => {
            await changePassword(curr, next);
            toast.success('Password updated. Please sign in again.');
            navigate('/login', { replace: true });
          }}
        />
      );
    }

    if (selectedSection === 'reservations' && subTab === 'availability') {
      return (
        <>
          {renderSectionTabs()}
          {renderAvailability()}
        </>
      );
    }

    return (
      <>
        {renderSectionTabs()}
        {selectedSection === 'services' && user.role === ROLES.GUEST && (
          <Card
            title="Available property services"
            subtitle="Services offered at properties included in your reservations."
          >
            <Table
              data={lookupData.services}
              columns={[
                { key: 'name', label: 'Service' },
                { key: 'category', label: 'Category', render: (v) => cleanLabel(v) },
                { key: 'price', label: 'Price', render: (v, s) => formatMoney(v, s.currency) },
                { key: 'unit', label: 'Unit' },
              ]}
              emptyTitle="No active services listed"
              emptyMessage="Book a stay to browse property-specific offerings."
            />
          </Card>
        )}

        {selectedSection === 'housekeeping' && (
          <div className="portal-date-filters" aria-label="Task filters">
            <label>
              Status
              <select
                value={hkStatusFilter}
                onChange={(e) => {
                  setHkStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                <option value={HOUSEKEEPING_TASK_STATUS.PENDING}>Pending</option>
                <option value={HOUSEKEEPING_TASK_STATUS.IN_PROGRESS}>In progress</option>
                <option value={HOUSEKEEPING_TASK_STATUS.COMPLETED}>Completed (awaiting verification)</option>
                <option value={HOUSEKEEPING_TASK_STATUS.VERIFIED}>Verified</option>
              </select>
            </label>
            <label>
              Priority
              <select
                value={hkPriorityFilter}
                onChange={(e) => {
                  setHkPriorityFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All priorities</option>
                {HOUSEKEEPING_PRIORITY_OPTIONS.map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <Card
          title={
            selectedSection === 'housekeeping' && !hasPermission(user, 'housekeeping:supervise')
              ? 'My Cleaning Tasks'
              : selectedSection === 'feedback' && user.role === ROLES.GUEST
                ? 'Your feedback'
                : cleanLabel(currentCollection)
          }
          subtitle={
            selectedSection === 'housekeeping' && !hasPermission(user, 'housekeeping:supervise')
              ? 'Only tasks assigned to your staff account are shown.'
              : 'Search, review, and manage records authorized for your account.'
          }
          actions={
            <div className="portal-table-tools">
              {selectedSection !== 'notifications' && (
                <SearchInput
                  ariaLabel="Search records"
                  placeholder={selectedSection === 'guests' ? 'Search guests by name, email, or phone…' : 'Search…'}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onClear={() => setQuery('')}
                />
              )}
              {selectedSection === 'guests' && user.role === ROLES.SUPER_ADMIN && (
                <select
                  aria-label="Filter guests by hotel"
                  value={guestHotelFilter}
                  onChange={(e) => {
                    setGuestHotelFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All hotels</option>
                  {hotelsList.map((hotel) => (
                    <option key={hotel.id || hotel._id} value={hotel.id || hotel._id}>
                      {hotel.name}
                    </option>
                  ))}
                </select>
              )}
              {selectedSection === 'guests' && (
                <select
                  aria-label="Filter guests by portal account status"
                  value={guestAccountFilter}
                  onChange={(e) => {
                    setGuestAccountFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All account statuses</option>
                  <option value="portalAccountCreated">Portal Account Created</option>
                  <option value="noPortalAccount">No Portal Account</option>
                </select>
              )}
              {selectedSection === 'notifications' && unreadCount > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={actionBusy}
                  onClick={() => executeAction(null, 'markAllRead')}
                >
                  Mark all read
                </Button>
              )}
              {selectedSection === 'reservations' &&
                hasPermission(user, 'bookings:write') && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setWalkInOpen((prev) => !prev);
                      setCheckInBooking(null);
                    }}
                  >
                    {walkInOpen ? 'Close walk-in' : 'Walk-in Check-In'}
                  </Button>
                )}
              {createOptions && (
                <Button
                  onClick={() => {
                    setFormOpen(!formOpen);
                    setEditingRecord(null);
                    setFormValues(
                      currentCollection === 'users'
                        ? { role: ROLES.STAFF, permissionGroups: [PERMISSION_GROUPS.FRONT_DESK] }
                        : {}
                    );
                  }}
                >
                  {formOpen ? 'Close form' : createOptions[0]}
                </Button>
              )}
            </div>
          }
        >
          {checkInBooking && ['reservations', 'bookings'].includes(selectedSection) && (
            <form className="portal-create-form" onSubmit={submitCheckIn}>
              <div className="portal-create-form__heading">
                <strong>Verify guest identity · {checkInBooking.bookingNumber}</strong>
                <span>Government ID inspection is required before check-in.</span>
              </div>
              <div className="portal-form-grid">
                <label>
                  Guest
                  <input value={checkInBooking.guest?.fullName || 'Guest'} readOnly />
                </label>
                <label>
                  Room
                  <select
                    value={checkInValues.roomId}
                    onChange={(e) => setCheckInValues({ ...checkInValues, roomId: e.target.value })}
                  >
                    <option value="">
                      {checkInBooking.room?.roomNumber
                        ? `Keep Room ${checkInBooking.room.roomNumber}`
                        : 'Select clean room…'}
                    </option>
                    {lookupData.availableRooms.map((r) => (
                      <option key={r.id || r._id} value={r.id || r._id}>
                        Room {r.roomNumber}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Identity document type
                  <select
                    required
                    value={checkInValues.idType}
                    onChange={(e) => setCheckInValues({ ...checkInValues, idType: e.target.value })}
                  >
                    <option value="passport">Passport</option>
                    <option value="driversLicense">Driver’s license</option>
                    <option value="nationalId">National ID</option>
                    <option value="other">Other government ID</option>
                  </select>
                </label>
                <label>
                  Document number
                  <input
                    required
                    value={checkInValues.idNumber}
                    onChange={(e) => setCheckInValues({ ...checkInValues, idNumber: e.target.value })}
                    autoComplete="off"
                  />
                </label>
                <label>
                  Check-in notes
                  <input
                    value={checkInValues.notes}
                    onChange={(e) => setCheckInValues({ ...checkInValues, notes: e.target.value })}
                  />
                </label>
                <label className="portal-toggle">
                  <input
                    type="checkbox"
                    checked={checkInValues.idVerified}
                    onChange={(e) => setCheckInValues({ ...checkInValues, idVerified: e.target.checked })}
                  />
                  Guest document inspected &amp; verified
                </label>
                {hasPermission(user, 'invoices:admin') && (
                  <label className="portal-toggle">
                    <input
                      type="checkbox"
                      checked={checkInValues.overrideDateCheck}
                      onChange={(e) =>
                        setCheckInValues({ ...checkInValues, overrideDateCheck: e.target.checked })
                      }
                    />
                    Override arrival-window date check
                  </label>
                )}
              </div>
              <div className="portal-form-actions">
                <Button type="submit" loading={actionBusy}>
                  Complete verified check-in
                </Button>
                <Button type="button" variant="outline" onClick={() => setCheckInBooking(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {walkInOpen && selectedSection === 'reservations' && (() => {
            const selectedWalkInGuest = (lookupData.guests || []).find(
              (g) => String(g.id || g._id) === String(walkInValues.guestId)
            );
            const walkInNeedsPortalPassword =
              selectedWalkInGuest && !selectedWalkInGuest.hasPortalAccess;

            return (
            <form className="portal-create-form" onSubmit={submitWalkIn}>
              <div className="portal-create-form__heading">
                <strong>Walk-in check-in</strong>
                <span>Search any existing guest across properties or register a new guest with a Guest Portal account, then complete verified check-in.</span>
              </div>
              <div className="portal-form-grid">
                <div style={{ gridColumn: '1 / -1' }}>
                  <div className="ls-field__label mb-1" style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                    Guest (Search All Properties or Add New Guest) *
                  </div>
                  <GuestSelectorField
                    hotelId={currentHotelId}
                    value={walkInValues.guestId}
                    initialGuests={lookupData.guests || []}
                    required
                    disabled={actionBusy}
                    onSelectGuest={(guestId, guestObj) => {
                      setWalkInValues((prev) => ({
                        ...prev,
                        guestId,
                        password: '',
                        ...(guestObj?.idType && !prev.idNumber ? { idType: guestObj.idType } : {}),
                        ...(guestObj?.idNumber && !prev.idNumber ? { idNumber: guestObj.idNumber } : {}),
                      }));
                      if (guestObj) {
                        setLookupData((prev) => ({
                          ...prev,
                          guests: [
                            guestObj,
                            ...(prev.guests || []).filter(
                              (g) => String(g.id || g._id) !== String(guestId)
                            ),
                          ],
                        }));
                      }
                    }}
                    onGuestCreated={(created) => {
                      const createdId = created?.id || created?._id;
                      if (!createdId) return;
                      setLookupData((prev) => ({
                        ...prev,
                        guests: [
                          created,
                          ...(prev.guests || []).filter(
                            (g) => String(g.id || g._id) !== String(createdId)
                          ),
                        ],
                      }));
                    }}
                  />
                </div>
                {walkInNeedsPortalPassword && (
                  <Input
                    label="Initial Guest Portal password *"
                    type="password"
                    placeholder="Create initial password for existing guest"
                    autoComplete="new-password"
                    required
                    value={walkInValues.password}
                    onChange={(e) => setWalkInValues({ ...walkInValues, password: e.target.value })}
                  />
                )}
                {selectedWalkInGuest?.hasPortalAccess && (
                  <div style={{ gridColumn: '1 / -1' }} className="portal-muted">
                    This guest already has an active Guest Portal account; their existing password is preserved.
                  </div>
                )}
                <label>
                  Check-out date
                  <input
                    type="date"
                    required
                    value={walkInValues.checkOutDate}
                    onChange={(e) => setWalkInValues({ ...walkInValues, checkOutDate: e.target.value })}
                  />
                </label>
                <label>
                  Adults
                  <input
                    type="number"
                    required
                    min="1"
                    max="20"
                    value={walkInValues.adults}
                    onChange={(e) => setWalkInValues({ ...walkInValues, adults: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Children
                  <input
                    type="number"
                    min="0"
                    max="20"
                    value={walkInValues.children}
                    onChange={(e) => setWalkInValues({ ...walkInValues, children: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Available clean room
                  <select
                    required
                    value={walkInValues.roomId}
                    onChange={(e) => setWalkInValues({ ...walkInValues, roomId: e.target.value })}
                  >
                    <option value="">Select clean room…</option>
                    {lookupData.availableRooms.map((r) => (
                      <option key={r.id || r._id} value={r.id || r._id}>
                        Room {r.roomNumber} · {r.roomType?.name || ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  ID type
                  <select
                    value={walkInValues.idType}
                    onChange={(e) => setWalkInValues({ ...walkInValues, idType: e.target.value })}
                  >
                    <option value="passport">Passport</option>
                    <option value="driversLicense">Driver’s license</option>
                    <option value="nationalId">National ID</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label>
                  ID number
                  <input
                    required
                    value={walkInValues.idNumber}
                    onChange={(e) => setWalkInValues({ ...walkInValues, idNumber: e.target.value })}
                  />
                </label>
                <label className="portal-toggle">
                  <input
                    type="checkbox"
                    checked={walkInValues.idVerified}
                    onChange={(e) => setWalkInValues({ ...walkInValues, idVerified: e.target.checked })}
                  />
                  Identity verified
                </label>
              </div>
              <div className="portal-form-actions">
                <Button type="submit" loading={actionBusy}>
                  Complete walk-in check-in
                </Button>
                <Button type="button" variant="outline" onClick={() => setWalkInOpen(false)}>
                  Cancel
                </Button>
              </div>
            </form>
            );
          })()}

          {renderInvoiceActionForms()}

          {refundTarget && currentCollection === 'payments' && (
            <form className="portal-create-form" onSubmit={submitRefund}>
              <div className="portal-create-form__heading">
                <strong>Issue refund · {refundTarget.referenceNumber}</strong>
                <span>Remaining refundable net amount: {formatMoney(refundTarget.netAmount ?? refundTarget.amount, refundTarget.currency)}</span>
              </div>
              <div className="portal-form-grid">
                <label>
                  Refund amount
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={refundTarget.netAmount ?? refundTarget.amount}
                    value={refundValues.amount}
                    onChange={(e) => setRefundValues({ ...refundValues, amount: e.target.value })}
                  />
                </label>
                <label>
                  Reason
                  <input
                    required
                    minLength={3}
                    value={refundValues.reason}
                    onChange={(e) => setRefundValues({ ...refundValues, reason: e.target.value })}
                  />
                </label>
              </div>
              <div className="portal-form-actions">
                <Button type="submit" variant="danger" loading={actionBusy}>
                  Process refund
                </Button>
                <Button type="button" variant="outline" onClick={() => setRefundTarget(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {replyFeedback && selectedSection === 'feedback' && (
            <form className="portal-create-form" onSubmit={submitFeedbackReply}>
              <div className="portal-create-form__heading">
                <strong>Management reply · {replyFeedback.title}</strong>
                <span>Guest ratings and comments remain immutable.</span>
              </div>
              <div className="portal-form-grid">
                <label style={{ gridColumn: '1 / -1' }}>
                  Response
                  <textarea
                    required
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                  />
                </label>
              </div>
              <div className="portal-form-actions">
                <Button type="submit" loading={actionBusy}>
                  Save response
                </Button>
                <Button type="button" variant="outline" onClick={() => setReplyFeedback(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {formOpen && (createOptions || editingRecord) && (
            <form className="portal-create-form" onSubmit={handleCreateOrUpdate}>
              <div className="portal-create-form__heading">
                <strong>
                  {editingRecord
                    ? `Edit ${cleanLabel(editingRecord.collection.replace(/s$/, ''))}`
                    : createOptions[0]}
                </strong>
                <span>Validated and persisted via the {brandName} API.</span>
              </div>
              <div className="portal-form-grid">
                {formFields.map((field) => {
                  const [fieldName, fieldLabel, fieldType] = field;
                  if (['guest', 'file', 'file-multiple', 'password'].includes(fieldType)) {
                    const spanFull = ['guest', 'file-multiple'].includes(fieldType);
                    return (
                      <div key={fieldName} style={spanFull ? { gridColumn: '1 / -1' } : undefined}>
                        <div className="ls-field__label mb-1" style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                          {fieldLabel}
                        </div>
                        {renderFormInput(field)}
                      </div>
                    );
                  }
                  return (
                    <label key={fieldName}>
                      {fieldLabel}
                      {renderFormInput(field)}
                    </label>
                  );
                })}
              </div>
              <div className="portal-form-actions">
                <Button type="submit" loading={actionBusy}>
                  {editingRecord ? 'Update record' : 'Save record'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingRecord(null);
                    setFormValues({});
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          <Table
            data={records}
            loading={loading}
            error={error}
            onRetry={refreshAll}
            columns={tableColumns(currentCollection)}
            emptyTitle="Nothing to show yet"
            emptyMessage={appliedQuery ? 'Try another search term.' : 'No records match this role, property, or filter.'}
          />

          {meta.totalPages > 1 && (
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              totalCount={meta.totalCount}
              limit={meta.limit}
              onPageChange={setPage}
              className="mt-3"
            />
          )}
        </Card>
      </>
    );
  };

  return (
    <div className="portal-shell">
      <aside className={`portal-sidebar ${menuOpen ? 'portal-sidebar--open' : ''}`} aria-label="Portal navigation">
        <div className="portal-brand">
          <span className="portal-brand__mark">{brand?.monogram || 'LS'}</span>
          <span>
            <strong>{brandName}</strong>
            <small>{config.label}</small>
          </span>
        </div>
        <div className="portal-profile">
          <span className="portal-profile__avatar">{user.avatarInitials}</span>
          <span>
            <strong>{user.fullName}</strong>
            <small>{user.roleLabel || config.title}</small>
          </span>
        </div>
        <nav className="portal-nav" aria-label="Main menu">
          <span className="portal-nav__label">Workspace</span>
          {visibleLinks.map(([key, label]) => (
            <NavLink
              key={key}
              to={`${config.base}/${key === 'overview' ? '' : key}`}
              end={key === 'overview'}
              className={({ isActive }) => `portal-nav__link${isActive ? ' is-active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              <span>{label}</span>
              <FiChevronRight size={14} aria-hidden="true" />
            </NavLink>
          ))}
        </nav>
        <div className="portal-sidebar__bottom">
          <span className="portal-demo-indicator">
            <i /> Live API connected
          </span>
          <button
            type="button"
            className="portal-signout"
            onClick={async () => {
              await logout();
              navigate('/login', { replace: true });
            }}
          >
            <FiLogOut aria-hidden="true" /> Sign out
          </button>
        </div>
      </aside>

      <main className="portal-main">
        <header className="portal-topbar">
          <button
            type="button"
            className="portal-menu-button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menuOpen}
          >
            <FiMenu />
          </button>

          <div className="portal-topbar__location">
            <span>
              {currentHotel?.name ||
                (user.role === ROLES.SUPER_ADMIN
                  ? 'Global collection'
                  : user.role === ROLES.GUEST
                    ? 'Private guest view'
                    : 'Assigned property')}
            </span>
            {hotelsList.length > 1 && user.role !== ROLES.GUEST && (
              <select
                className="portal-branch-select"
                aria-label="Select property"
                value={currentHotelId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedHotelId(nextId);
                  setPage(1);
                  try {
                    localStorage.setItem(`hms_branch_${user.userId}`, nextId);
                  } catch {
                    // ignore storage errors
                  }
                }}
              >
                {user.role === ROLES.SUPER_ADMIN && <option value="">All properties</option>}
                {hotelsList.map((hotel) => (
                  <option value={hotel.id || hotel._id} key={hotel.id || hotel._id}>
                    {hotel.name}
                  </option>
                ))}
              </select>
            )}
            <span className="portal-topbar__separator">/</span>
            <strong>{config.title}</strong>
          </div>

          <div className="portal-topbar__tools">
            <span className="portal-local-pill">LIVE · MONGODB API</span>
            <NavLink to={`${config.base}/notifications`} className="portal-bell" aria-label="Notifications">
              <FiBell />
              <span>{unreadCount}</span>
            </NavLink>
            <button
              type="button"
              className="portal-user-button"
              title="Sign out"
              onClick={async () => {
                await logout();
                navigate('/login', { replace: true });
              }}
            >
              {user.avatarInitials || 'LS'}
            </button>
          </div>
        </header>

        <div className="portal-content">
          <PageHeader eyebrow={`${config.title} workspace`} title={heading[0]} subtitle={heading[1]} />
          {renderSelectedContent()}
          <footer className="portal-footer">
            {brandName} HMS · Connected to live Express &amp; MongoDB API
          </footer>
        </div>
      </main>

      {menuOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="portal-backdrop"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <GuestDetailsModal
        isOpen={guestDetailsOpen}
        guest={guestDetails}
        bookings={guestBookings}
        loading={guestDetailsLoading}
        error={guestDetailsError}
        onClose={() => {
          setGuestDetailsOpen(false);
          setGuestDetails(null);
          setGuestBookings([]);
          setGuestDetailsError('');
        }}
      />

      {printDoc && (
        <PrintableDocument
          doc={printDoc}
          brand={brand}
          onClose={() => setPrintDoc(null)}
        />
      )}

      {breakdownTarget && (
        <PricingBreakdownModal
          target={breakdownTarget}
          userRole={user.role}
          busy={actionBusy}
          onClose={() => setBreakdownTarget(null)}
          onReprice={async (booking, payload) => {
            setActionBusy(true);
            try {
              const updated = await bookingService.reprice(booking.id || booking._id, payload);
              flash(`Reservation ${updated.bookingNumber} repriced.`);
              setBreakdownTarget({ type: 'booking', record: updated });
              refreshAll();
            } catch (err) {
              fail(err?.message || 'Unable to reprice reservation.');
            } finally {
              setActionBusy(false);
            }
          }}
        />
      )}

      {confirmation && (
        <ConfirmDialog
          isOpen
          title={confirmation.title}
          message={confirmation.message}
          confirmLabel={confirmation.confirmLabel}
          onClose={() => setConfirmation(null)}
          onConfirm={() => {
            const pending = confirmation;
            setConfirmation(null);
            executeAction(pending.record, pending.action);
          }}
        />
      )}
    </div>
  );
};

export default PortalPage;
