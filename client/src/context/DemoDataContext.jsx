import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AUDIT_LOGS_SEED,
  BOOKINGS_SEED,
  CHECKINS_SEED,
  DEMO_ACCOUNTS,
  FEEDBACK_SEED,
  GUESTS_SEED,
  HOUSEKEEPING_SEED,
  HOTEL_SETTINGS_SEED,
  HOTELS_SEED,
  INVOICES_SEED,
  MAINTENANCE_SEED,
  NOTIFICATIONS_SEED,
  PAYMENTS_SEED,
  ROOMS_SEED,
  ROOM_TYPES_SEED,
  SERVICE_REQUESTS_SEED,
  SERVICES_SEED,
  SYSTEM_SETTINGS_SEED,
  USERS_SEED,
} from '../data';

const STORAGE_KEY = 'luxurystay_demo_data_v1';
const SEED = {
  hotels: HOTELS_SEED,
  users: USERS_SEED,
  guests: GUESTS_SEED,
  rooms: ROOMS_SEED,
  roomTypes: ROOM_TYPES_SEED,
  bookings: BOOKINGS_SEED,
  checkins: CHECKINS_SEED,
  invoices: INVOICES_SEED,
  payments: PAYMENTS_SEED,
  services: SERVICES_SEED,
  serviceRequests: SERVICE_REQUESTS_SEED,
  housekeeping: HOUSEKEEPING_SEED,
  maintenance: MAINTENANCE_SEED,
  feedback: FEEDBACK_SEED,
  notifications: NOTIFICATIONS_SEED,
  audit: AUDIT_LOGS_SEED,
  hotelSettings: HOTEL_SETTINGS_SEED,
  systemSettings: SYSTEM_SETTINGS_SEED,
};

const DemoDataContext = createContext(null);
const makeId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export const DemoDataProvider = ({ children }) => {
  const [data, setData] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return saved ? { ...SEED, ...saved } : SEED;
    } catch {
      return SEED;
    }
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data]);

  const addRecord = useCallback((collection, record) => {
    const saved = { ...record, _id: record._id || makeId(collection.slice(0, -1)) };
    setData((current) => ({ ...current, [collection]: [saved, ...(current[collection] || [])] }));
    return saved;
  }, []);

  const updateRecord = useCallback((collection, id, updates) => {
    setData((current) => ({
      ...current,
      [collection]: (current[collection] || []).map((record) =>
        record._id === id ? { ...record, ...updates } : record
      ),
    }));
  }, []);

  const updateSettings = useCallback((collection, id, updates) => {
    setData((current) => ({
      ...current,
      [collection]: Array.isArray(current[collection])
        ? current[collection].map((record) => (record._id === id ? { ...record, ...updates } : record))
        : { ...current[collection], ...updates },
    }));
  }, []);

  const resetDemo = useCallback(() => {
    setData(SEED);
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  return (
    <DemoDataContext.Provider value={{ data, addRecord, updateRecord, updateSettings, resetDemo }}>
      {children}
    </DemoDataContext.Provider>
  );
};

export const useDemoData = () => {
  const context = useContext(DemoDataContext);
  if (!context) throw new Error('useDemoData must be used within <DemoDataProvider>');
  return context;
};

export { DEMO_ACCOUNTS };
export default DemoDataContext;
