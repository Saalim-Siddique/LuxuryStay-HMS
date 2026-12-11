import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiCalendar, FiSearch } from 'react-icons/fi';
import { Button, Input, Select } from '../index';
import { TODAY_ISO, getDefaultStayDates, toIsoDate } from '../../utils/publicHelpers';
import { calcNights } from '../../utils/formatters';
import { STATIC_SITE_CONFIG } from '../../data/public/siteContent';
import { hotelService } from '../../services';

const GUEST_OPTIONS = [
  { value: '1', label: '1 Guest' },
  { value: '2', label: '2 Guests' },
  { value: '3', label: '3 Guests' },
  { value: '4', label: '4 Guests' },
  { value: '5', label: '5 Guests' },
  { value: '6', label: '6 Guests' },
];

/**
 * HotelSearchForm – Destination, stay dates, and guest search bar.
 * Routes cleanly to `/hotels` with query params or fires custom `onSearch`.
 */
const HotelSearchForm = ({
  initialValues = {},
  onSearch = null,
  variant = 'hero',
  submitLabel = '',
  className = '',
  bookingNavigation = false,
}) => {
  const navigate = useNavigate();
  const searchCopy = STATIC_SITE_CONFIG.pageCopy.searchBar;
  const [defaults] = useState(() => getDefaultStayDates(14, 3));

  const [destination, setDestination] = useState(
    String(initialValues.location || initialValues.search || '').trim()
  );
  const [checkIn, setCheckIn] = useState(initialValues.checkIn || defaults.checkIn);
  const [checkOut, setCheckOut] = useState(initialValues.checkOut || defaults.checkOut);
  const [guests, setGuests] = useState(String(initialValues.guests || '2'));
  const [error, setError] = useState('');
  const [cities, setCities] = useState([]);
  const [citiesLoading, setCitiesLoading] = useState(true);
  const [citiesError, setCitiesError] = useState('');
  const [publicHotels, setPublicHotels] = useState([]);

  useEffect(() => {
    let active = true;
    const loadCities = async () => {
      setCitiesLoading(true);
      setCitiesError('');
      try {
        const [rawCities, hotelsResult] = await Promise.all([
          hotelService.getPublicCities(),
          bookingNavigation ? hotelService.getAllPublic() : Promise.resolve(null),
        ]);
        if (!active) return;
        setPublicHotels(hotelsResult?.items || []);
        const normalized = new Map();
        (Array.isArray(rawCities) ? rawCities : []).forEach((item) => {
          const city = String(item || '').replace(/\s+/g, ' ').trim();
          if (city) {
            const key = city.toLocaleLowerCase();
            if (!normalized.has(key)) normalized.set(key, city);
          }
        });
        setCities(
          [...normalized.values()]
            .sort((a, b) => a.localeCompare(b))
            .map((city) => ({ value: city, label: city }))
        );
      } catch (err) {
        if (active) {
          setCities([]);
          setCitiesError(err?.message || 'Unable to load destinations.');
        }
      } finally {
        if (active) setCitiesLoading(false);
      }
    };
    loadCities();
    return () => {
      active = false;
    };
  }, [bookingNavigation]);

  const handleCheckInChange = (e) => {
    const nextIn = e.target.value;
    setCheckIn(nextIn);
    setError('');
    if (nextIn && checkOut && new Date(checkOut) <= new Date(nextIn)) {
      const bumped = new Date(nextIn);
      bumped.setDate(bumped.getDate() + 1);
      setCheckOut(toIsoDate(bumped));
    }
  };

  const handleCheckOutChange = (e) => {
    setCheckOut(e.target.value);
    setError('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (checkIn && checkOut && calcNights(checkIn, checkOut) < 1) {
      setError('Check-out date must be at least one night after check-in.');
      return;
    }

    const cleanDestination = destination.trim();
    const payload = {
      location: cleanDestination,
      search: cleanDestination,
      checkIn,
      checkOut,
      guests: Number(guests) || 2,
    };

    if (onSearch) {
      onSearch(payload);
      return;
    }

    const params = new URLSearchParams();
    if (bookingNavigation) {
      if (payload.checkIn) params.set('checkIn', payload.checkIn);
      if (payload.checkOut) params.set('checkOut', payload.checkOut);
      if (payload.guests) params.set('guests', String(payload.guests));
      if (payload.location) {
        const destination = payload.location.trim().toLowerCase();
        const matchingHotel = publicHotels.find(
          (hotel) =>
            String(hotel.address?.city || '').trim().toLowerCase() === destination ||
            String(hotel.address?.country || '').trim().toLowerCase() === destination ||
            String(hotel.name || '').trim().toLowerCase() === destination
        );
        if (matchingHotel) {
          params.set('hotel', String(matchingHotel.id || matchingHotel._id || matchingHotel.slug));
        }
      }
      navigate(`/booking?${params.toString()}`);
      return;
    }

    if (payload.location) params.set('location', payload.location);
    if (payload.checkIn) params.set('checkIn', payload.checkIn);
    if (payload.checkOut) params.set('checkOut', payload.checkOut);
    if (payload.guests) params.set('guests', String(payload.guests));

    navigate(`/hotels?${params.toString()}`);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={[
        'ls-public-search-bar',
        variant === 'inline' && 'ls-public-search-bar--inline',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      noValidate
    >
      <div className="ls-public-search-grid">
        <div className="ls-public-search-field ls-public-search-field--destination">
          <Select
            label={searchCopy.destinationLabel === 'Destination or Hotel' ? 'Destination' : searchCopy.destinationLabel || 'Destination'}
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            options={cities}
            disabled={citiesLoading || Boolean(citiesError)}
            error={citiesError}
            placeholder={
              citiesLoading
                ? 'Loading destinations…'
                : citiesError
                  ? 'Destinations unavailable'
                  : cities.length === 0
                    ? 'No destinations available'
                    : 'Select a destination'
            }
            size="md"
          />
        </div>

        <div className="ls-public-search-field">
          <Input
            label={searchCopy.checkInLabel || 'Check-in'}
            type="date"
            min={TODAY_ISO}
            value={checkIn}
            onChange={handleCheckInChange}
            leftIcon={<FiCalendar />}
            size="md"
          />
        </div>

        <div className="ls-public-search-field">
          <Input
            label={searchCopy.checkOutLabel || 'Check-out'}
            type="date"
            min={checkIn || TODAY_ISO}
            value={checkOut}
            onChange={handleCheckOutChange}
            leftIcon={<FiCalendar />}
            size="md"
          />
        </div>

        <div className="ls-public-search-field">
          <Select
            label={searchCopy.guestsLabel || 'Guests'}
            value={guests}
            onChange={(e) => setGuests(e.target.value)}
            options={GUEST_OPTIONS}
            placeholder=""
            size="md"
          />
        </div>

        <div className="ls-public-search-field">
          <Button
            type="submit"
            variant="secondary"
            size="md"
            fullWidth
            leftIcon={<FiSearch />}
            style={{ height: '40px' }}
          >
            {submitLabel || searchCopy.heroSubmitLabel || 'Search Hotels'}
          </Button>
        </div>
      </div>

      {error && (
        <div className="ls-public-search-error" role="alert">
          {error}
        </div>
      )}
    </form>
  );
};

export default HotelSearchForm;

