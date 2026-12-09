import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { ROLES } from '../utils/constants';

const HotelContext = createContext(null);

export const HotelProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [selectedHotel, setSelectedHotel] = useState(null);

  const selectHotel = useCallback((hotel) => {
    setSelectedHotel(hotel);
    if (hotel) {
      localStorage.setItem('hms_active_hotel', JSON.stringify(hotel));
    } else {
      localStorage.removeItem('hms_active_hotel');
    }
  }, []);

  const clearHotel = useCallback(() => {
    setSelectedHotel(null);
    localStorage.removeItem('hms_active_hotel');
  }, []);

  const activeHotel = useMemo(() => {
    if (!isAuthenticated || !user || !selectedHotel) return null;
    if (user.role !== ROLES.SUPER_ADMIN) {
      const hotelId = String(selectedHotel.id || selectedHotel._id || '');
      if (hotelId && !(user.hotelIds || []).includes(hotelId)) {
        return null;
      }
    }
    return selectedHotel;
  }, [isAuthenticated, user, selectedHotel]);

  useEffect(() => {
    if (!activeHotel) {
      localStorage.removeItem('hms_active_hotel');
    }
  }, [activeHotel]);

  return (
    <HotelContext.Provider value={{ activeHotel, selectHotel, clearHotel }}>
      {children}
    </HotelContext.Provider>
  );
};

export const useHotel = () => {
  const ctx = useContext(HotelContext);
  if (!ctx) throw new Error('useHotel must be used within <HotelProvider>');
  return ctx;
};

export default HotelContext;
