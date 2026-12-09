import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FiFilter, FiSearch, FiSliders, FiX } from 'react-icons/fi';
import {
  Breadcrumb,
  Button,
  EmptyState,
  ErrorState,
  LoadingSpinner,
  Pagination,
  Select,
} from '../../components';
import { HotelCard, HotelSearchForm, PublicLayout, SeoHead } from '../../components/public';
import useCms from '../../hooks/useCms';
import { bookingService, hotelService, roomTypeService } from '../../services';
import { calcNights } from '../../utils/formatters';
import { normalizePublicHotel } from '../../utils/publicHelpers';

const SORT_OPTIONS = [
  { value: 'recommended', label: 'Recommended Order' },
  { value: 'price-asc', label: 'Nightly Tariff: Low to High' },
  { value: 'price-desc', label: 'Nightly Tariff: High to Low' },
  { value: 'rating-desc', label: 'Star Rating: Highest First' },
  { value: 'name-asc', label: 'Property Name: A–Z' },
];

const PAGE_LIMIT = 6;

/**
 * HotelsPage – Searchable, filterable, sortable, paginated portfolio directory at `/hotels`.
 */
const HotelsPage = () => {
  const { siteConfig, amenityMap, filterableAmenities } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [allHotels, setAllHotels] = useState([]);
  const [availableHotelIds, setAvailableHotelIds] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const hotelsPageCopy = siteConfig?.pageCopy?.hotelsPage || {};
  const searchCopy = siteConfig?.pageCopy?.searchBar || {};
  const hotelsSeo = siteConfig?.seo?.pages?.hotels || {};

  const q = searchParams.get('q') || '';
  const locationFilter = searchParams.get('location') || 'all';
  const starFilter = searchParams.get('stars') || 'all';
  const amenitiesParam = searchParams.get('amenity') || '';
  const selectedAmenities = useMemo(
    () => (amenitiesParam ? amenitiesParam.split(',').filter(Boolean) : []),
    [amenitiesParam]
  );
  const checkIn = searchParams.get('checkIn') || '';
  const checkOut = searchParams.get('checkOut') || '';
  const guests = Number(searchParams.get('guests')) || 0;
  const sort = searchParams.get('sort') || 'recommended';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  useEffect(() => {
    let active = true;

    const loadHotels = async () => {
      setLoading(true);
      setError('');
      try {
        const hasValidDates = Boolean(checkIn && checkOut && calcNights(checkIn, checkOut) > 0);
        const [hotelsRes, roomTypesRes, availRes] = await Promise.all([
          hotelService.getPublic({ limit: 100 }),
          roomTypeService.getPublic({ limit: 100 }),
          hasValidDates || guests > 0
            ? bookingService
                .checkAvailability({
                  ...(hasValidDates ? { checkInDate: checkIn, checkOutDate: checkOut } : {}),
                  ...(guests > 0 ? { adults: guests } : {}),
                  limit: 100,
                })
                .catch(() => ({ items: [] }))
            : Promise.resolve(null),
        ]);

        if (!active) return;

        const normalized = (hotelsRes.items || []).map((hotel) =>
          normalizePublicHotel(hotel, roomTypesRes.items || [])
        );
        setAllHotels(normalized);

        if (availRes) {
          setAvailableHotelIds(new Set((availRes.items || []).map((room) => String(room.hotelId))));
        } else {
          setAvailableHotelIds(null);
        }
      } catch (err) {
        if (!active) return;
        setError(err?.message || 'Unable to load hotels from the server.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadHotels();
    return () => {
      active = false;
    };
  }, [checkIn, checkOut, guests, reloadTick]);

  const filterOptions = useMemo(() => {
    const cities = Array.from(new Set(allHotels.map((h) => h.address?.city).filter(Boolean))).sort();
    const countries = Array.from(
      new Set(allHotels.map((h) => h.address?.country).filter(Boolean))
    ).sort();
    return { cities, countries, amenityOptions: filterableAmenities };
  }, [allHotels, filterableAmenities]);

  const results = useMemo(() => {
    let list = [...allHotels];

    const normalizedSearch = q.trim().toLowerCase();
    if (normalizedSearch) {
      list = list.filter((h) => {
        const hay = [
          h.name,
          h.description,
          h.address?.city,
          h.address?.country,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(normalizedSearch);
      });
    }

    if (locationFilter !== 'all') {
      list = list.filter(
        (h) =>
          h.address?.city?.toLowerCase() === locationFilter.toLowerCase() ||
          h.address?.country?.toLowerCase() === locationFilter.toLowerCase()
      );
    }

    if (starFilter !== 'all') {
      list = list.filter((h) => String(h.starRating) === starFilter);
    }

    if (selectedAmenities.length > 0) {
      list = list.filter((h) =>
        selectedAmenities.every((key) => (h.amenities || []).includes(key))
      );
    }

    if (availableHotelIds) {
      list = list.filter((h) => availableHotelIds.has(String(h.id || h._id)));
    }

    switch (sort) {
      case 'price-asc':
        list.sort((a, b) => Number(a.startingPrice || 0) - Number(b.startingPrice || 0));
        break;
      case 'price-desc':
        list.sort((a, b) => Number(b.startingPrice || 0) - Number(a.startingPrice || 0));
        break;
      case 'rating-desc':
        list.sort((a, b) => Number(b.starRating || 0) - Number(a.starRating || 0));
        break;
      case 'name-asc':
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
      default:
        list.sort(
          (a, b) =>
            Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)) ||
            Number(a.displayOrder || 0) - Number(b.displayOrder || 0) ||
            Number(b.starRating || 0) - Number(a.starRating || 0)
        );
        break;
    }

    const totalCount = list.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_LIMIT));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * PAGE_LIMIT;
    return {
      items: list.slice(start, start + PAGE_LIMIT),
      totalCount,
      totalPages,
      page: safePage,
      limit: PAGE_LIMIT,
    };
  }, [allHotels, q, locationFilter, starFilter, selectedAmenities, availableHotelIds, sort, page]);

  const updateParams = (updates, resetPage = true) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, val]) => {
      if (val == null || val === '' || val === 'all' || (Array.isArray(val) && val.length === 0)) {
        next.delete(key);
      } else if (Array.isArray(val)) {
        next.set(key, val.join(','));
      } else {
        next.set(key, String(val));
      }
    });
    if (resetPage) next.delete('page');
    setSearchParams(next);
  };

  const locationSelectOptions = useMemo(
    () => [
      { value: 'all', label: 'All Destinations' },
      ...filterOptions.countries.map((country) => ({ value: country, label: country })),
      ...filterOptions.cities.map((city) => ({ value: city, label: city })),
    ],
    [filterOptions]
  );

  const starOptions = [
    { value: 'all', label: 'All Star Ratings' },
    { value: '5', label: '5 Stars' },
    { value: '4', label: '4 Stars' },
    { value: '3', label: '3 Stars' },
  ];

  const handleSearchBarSubmit = (values) => {
    updateParams({
      q: values.search,
      checkIn: values.checkIn,
      checkOut: values.checkOut,
      guests: values.guests,
    });
  };

  const toggleAmenity = (key) => {
    const next = selectedAmenities.includes(key)
      ? selectedAmenities.filter((item) => item !== key)
      : [...selectedAmenities, key];
    updateParams({ amenity: next });
  };

  const handleClearAll = () => {
    setSearchParams(new URLSearchParams());
  };

  const handlePageChange = (nextPage) => {
    updateParams({ page: nextPage > 1 ? nextPage : null }, false);
    window.scrollTo({ top: 180, behavior: 'smooth' });
  };

  const stayQueryString = useMemo(() => {
    const p = new URLSearchParams();
    if (checkIn) p.set('checkIn', checkIn);
    if (checkOut) p.set('checkOut', checkOut);
    if (guests) p.set('guests', String(guests));
    return p.toString();
  }, [checkIn, checkOut, guests]);

  const activeFiltersCount =
    (q ? 1 : 0) +
    (locationFilter !== 'all' ? 1 : 0) +
    (starFilter !== 'all' ? 1 : 0) +
    (guests > 0 ? 1 : 0) +
    selectedAmenities.length;

  const filterPanelContent = (
    <div className="ls-public-filter-panel">
      <div className="d-flex align-items-center justify-content-between gap-2">
        <div className="d-flex align-items-center gap-2">
          <FiSliders size={15} className="text-gold-aa" aria-hidden="true" />
          <h2 className="h6 mb-0 text-navy">{hotelsPageCopy.filterTitle || 'Filter Hotels'}</h2>
        </div>
        {activeFiltersCount > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className="btn btn-link p-0 text-decoration-none text-gold-aa"
            style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}
          >
            Reset ({activeFiltersCount})
          </button>
        )}
      </div>

      <div className="ls-public-filter-group">
        <Select
          label="Location / Country"
          options={locationSelectOptions}
          value={locationFilter}
          onChange={(e) => updateParams({ location: e.target.value })}
          placeholder=""
          size="md"
        />
      </div>

      <div className="ls-public-filter-group">
        <Select
          label="Star Rating"
          options={starOptions}
          value={starFilter}
          onChange={(e) => updateParams({ stars: e.target.value })}
          placeholder=""
          size="md"
        />
      </div>

      <div className="ls-public-filter-group">
        <h3 className="ls-public-filter-group__title">Amenities & Facilities</h3>
        <div className="ls-public-check-list">
          {filterOptions.amenityOptions.map((amenity) => {
            const checked = selectedAmenities.includes(amenity.key);
            return (
              <label key={amenity.key} className="ls-public-check-item">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleAmenity(amenity.key)}
                />
                <span>{amenity.label}</span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <PublicLayout>
      <SeoHead
        title={hotelsSeo.title || 'All Hotels — LuxuryStay'}
        description={hotelsSeo.description}
      />
      {/* Editorial Banner & Inline Search */}
      <section className="ls-public-page-banner">
        <div className="ls-public-container">
          <Breadcrumb
            items={[
              { label: 'Home', to: '/' },
              { label: hotelsPageCopy.title || 'Our Hotels & Resorts' },
            ]}
            className="mb-3"
          />

          <div className="d-flex flex-wrap align-items-end justify-content-between gap-4 mb-4">
            <div>
              <span className="ls-eyebrow">{hotelsPageCopy.eyebrow || 'Hotel Directory'}</span>
              <h1 className="ls-public-page-banner__title">
                {hotelsPageCopy.title || 'Our Hotels & Resorts'}
              </h1>
              <p className="ls-public-page-banner__desc">
                {hotelsPageCopy.description ||
                  'Search live room availability by city, stay dates, star rating, or hotel facilities.'}
              </p>
            </div>
            <div className="text-slate tabular-nums" style={{ fontSize: 'var(--text-sm)' }}>
              <strong>{results.totalCount}</strong>{' '}
              {results.totalCount === 1 ? 'property' : 'properties'} matching criteria
            </div>
          </div>

          <HotelSearchForm
            key={`${q}-${checkIn}-${checkOut}-${guests}`}
            variant="inline"
            submitLabel={searchCopy.directorySubmitLabel || 'Update Search'}
            initialValues={{ search: q, checkIn, checkOut, guests: guests || 2 }}
            onSearch={handleSearchBarSubmit}
          />
        </div>
      </section>

      {/* Main Filter + Grid Content */}
      <section className="ls-public-section ls-public-section--ivory ls-public-section--compact">
        <div className="ls-public-container">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
            <div className="d-flex flex-wrap align-items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<FiFilter />}
                className="d-lg-none"
                onClick={() => setMobileFiltersOpen((prev) => !prev)}
                aria-expanded={mobileFiltersOpen}
              >
                {mobileFiltersOpen ? 'Hide Filters' : `Filters${activeFiltersCount ? ` (${activeFiltersCount})` : ''}`}
              </Button>

              {q && (
                <button
                  type="button"
                  className="ls-public-chip"
                  onClick={() => updateParams({ q: '' })}
                >
                  <span>Search: “{q}”</span>
                  <FiX size={12} aria-hidden="true" />
                </button>
              )}

              {locationFilter !== 'all' && (
                <button
                  type="button"
                  className="ls-public-chip"
                  onClick={() => updateParams({ location: 'all' })}
                >
                  <span>Location: {locationFilter}</span>
                  <FiX size={12} aria-hidden="true" />
                </button>
              )}

              {starFilter !== 'all' && (
                <button
                  type="button"
                  className="ls-public-chip"
                  onClick={() => updateParams({ stars: 'all' })}
                >
                  <span>{starFilter} Stars</span>
                  <FiX size={12} aria-hidden="true" />
                </button>
              )}

              {guests > 0 && (
                <button
                  type="button"
                  className="ls-public-chip"
                  onClick={() => updateParams({ guests: null })}
                >
                  <span>{guests}+ Guests</span>
                  <FiX size={12} aria-hidden="true" />
                </button>
              )}

              {selectedAmenities.map((key) => {
                const meta = amenityMap[key];
                return (
                  <button
                    key={key}
                    type="button"
                    className="ls-public-chip"
                    onClick={() => toggleAmenity(key)}
                  >
                    <span>{meta?.label || key}</span>
                    <FiX size={12} aria-hidden="true" />
                  </button>
                );
              })}
            </div>

            <div style={{ minWidth: '235px' }}>
              <Select
                aria-label="Sort properties"
                options={SORT_OPTIONS}
                value={sort}
                onChange={(e) => updateParams({ sort: e.target.value })}
                placeholder=""
                size="sm"
              />
            </div>
          </div>

          {mobileFiltersOpen && (
            <div className="d-lg-none mb-4">{filterPanelContent}</div>
          )}

          <div className="row g-4 align-items-start">
            <aside className="col-lg-3 d-none d-lg-block ls-public-sticky-panel" aria-label="Property filters">
              {filterPanelContent}
            </aside>

            <div className="col-lg-9">
              {loading ? (
                <LoadingSpinner size="md" showLabel label="Loading sanctuaries…" />
              ) : error ? (
                <ErrorState message={error} onRetry={() => setReloadTick((t) => t + 1)} />
              ) : results.items.length === 0 ? (
                <EmptyState
                  icon={<FiSearch />}
                  title={hotelsPageCopy.emptyTitle || 'No hotels match your search'}
                  description={
                    hotelsPageCopy.emptyDescription ||
                    'Try clearing some filters, changing your dates, or searching a different city.'
                  }
                  action={{
                    label: hotelsPageCopy.resetButtonLabel || 'Reset All Filters',
                    variant: 'primary',
                    onClick: handleClearAll,
                  }}
                />
              ) : (
                <>
                  <div className="row g-4">
                    {results.items.map((hotel) => (
                      <div key={hotel._id || hotel.id} className="col-md-6">
                        <HotelCard hotel={hotel} searchQueryString={stayQueryString} />
                      </div>
                    ))}
                  </div>

                  {results.totalPages > 1 && (
                    <Pagination
                      page={results.page}
                      totalPages={results.totalPages}
                      totalCount={results.totalCount}
                      limit={results.limit}
                      onPageChange={handlePageChange}
                      className="mt-5 pt-3 border-top"
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

export default HotelsPage;
