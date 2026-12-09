import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiArrowRight,
  FiCheck,
  FiClock,
  FiCopy,
  FiMail,
  FiMapPin,
  FiPhone,
  FiStar,
} from 'react-icons/fi';
import { Badge, Button, EmptyState, ErrorState, LoadingSpinner, Modal } from '../../components';
import {
  HeroSection,
  HotelCard,
  PublicLayout,
  SectionHeading,
  SeoHead,
} from '../../components/public';
import useCms from '../../hooks/useCms';
import { hotelService, roomTypeService } from '../../services';
import { FALLBACK_HOTEL_IMAGE, applyImageFallback, normalizePublicHotel } from '../../utils/publicHelpers';

/**
 * HomePage – Fully CMS-driven public landing page with ordered, toggleable sections and fallbacks.
 */
const HomePage = () => {
  const { siteConfig, contentByType } = useCms();
  const [liveHotels, setLiveHotels] = useState([]);
  const [totalHotelsCount, setTotalHotelsCount] = useState(0);
  const [loadingHotels, setLoadingHotels] = useState(true);
  const [hotelsError, setHotelsError] = useState('');
  const [selectedGalleryItem, setSelectedGalleryItem] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  const orderedHotels = useMemo(() => {
    const copy = [...liveHotels];
    copy.sort(
      (a, b) =>
        Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)) ||
        Number(a.displayOrder || 0) - Number(b.displayOrder || 0) ||
        Number(b.starRating || 0) - Number(a.starRating || 0)
    );
    return copy;
  }, [liveHotels]);

  const resolveLiveHotelForSlug = (slug) =>
    liveHotels.find((hotel) => hotel.slug === slug) || orderedHotels[0] || null;

  useEffect(() => {
    let active = true;
    const loadFeatured = async () => {
      setLoadingHotels(true);
      setHotelsError('');
      try {
        const [hotelsRes, roomTypesRes] = await Promise.all([
          hotelService.getPublic({ limit: 24, sort: 'displayOrder' }),
          roomTypeService.getPublic({ limit: 100 }),
        ]);
        if (!active) return;
        const normalized = (hotelsRes.items || []).map((hotel) =>
          normalizePublicHotel(hotel, roomTypesRes.items || [])
        );
        setLiveHotels(normalized);
        setTotalHotelsCount(hotelsRes.meta?.totalCount ?? normalized.length);
      } catch (err) {
        if (!active) return;
        setHotelsError(err?.message || 'Unable to load hotels.');
      } finally {
        if (active) setLoadingHotels(false);
      }
    };

    loadFeatured();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Offer code ${code} copied to clipboard`);
    } catch {
      toast.success(`Use code ${code} during booking`);
    }
  };

  const homeSeo = siteConfig?.seo?.pages?.home || {};
  const orderedSections = useMemo(
    () =>
      (siteConfig?.sections || [])
        .filter((sec) => sec.isVisible !== false)
        .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0)),
    [siteConfig?.sections]
  );

  const experiences = contentByType?.experience || [];
  const facilities = contentByType?.facility || [];
  const offers = contentByType?.offer || [];
  const testimonials = contentByType?.testimonial || [];
  const banners = contentByType?.banner || [];
  const galleryPlates = contentByType?.gallery_plate || [];

  const renderSection = (sec) => {
    switch (sec.type) {
      case 'hero':
        return (
          <HeroSection
            key={sec.id}
            section={sec}
            featuredHotel={orderedHotels[0] || null}
            totalHotelsCount={totalHotelsCount}
          />
        );

      case 'featured_hotels': {
        const maxCount = Number(sec.maxItems || 3);
        const featuredHotels = orderedHotels.slice(0, maxCount);
        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'featured-hotels'}
            className="ls-public-section ls-public-section--ivory"
            aria-labelledby="featured-hotels-heading"
          >
            <div className="ls-public-container">
              <SectionHeading
                eyebrow={sec.eyebrow || 'Featured Hotels'}
                title={sec.title || 'Places Built for Comfort and Calm'}
                description={sec.description}
                action={
                  <Link to={sec.ctaTo || '/hotels'} className="ls-btn ls-btn--outline ls-btn--md">
                    <span>
                      {sec.ctaLabel || 'View All Hotels'}
                      {totalHotelsCount > 0 ? ` (${totalHotelsCount})` : ''}
                    </span>
                    <FiArrowRight size={15} aria-hidden="true" />
                  </Link>
                }
              />

              {loadingHotels ? (
                <LoadingSpinner size="md" showLabel label="Loading hotels…" />
              ) : hotelsError ? (
                <ErrorState message={hotelsError} onRetry={() => setReloadTick((t) => t + 1)} />
              ) : featuredHotels.length === 0 ? (
                <EmptyState
                  title={sec.emptyTitle || 'No active hotels available right now'}
                  description={sec.emptyDescription || 'Hotels added by the administrator will appear here.'}
                />
              ) : (
                <div className="row g-4" id="featured-hotels-heading">
                  {featuredHotels.map((hotel) => (
                    <div key={hotel._id || hotel.id} className="col-md-6 col-lg-4">
                      <HotelCard hotel={hotel} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        );
      }

      case 'about_philosophy':
        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'about'}
            className="ls-public-section ls-public-section--white"
            aria-labelledby="philosophy-heading"
          >
            <div className="ls-public-container">
              <div className="row g-5 align-items-center">
                <div className="col-lg-5">
                  <div className="ls-public-philosophy-frame">
                    <img
                      src={sec.image || '/images/public/editorial-lobby-salon.jpg'}
                      alt={sec.imageAlt || sec.title || 'LuxuryStay guest lounge'}
                      onError={applyImageFallback(FALLBACK_HOTEL_IMAGE)}
                    />
                  </div>
                  {sec.imageCaption && (
                    <p
                      className="text-slate mt-3 mb-0"
                      style={{ fontSize: 'var(--text-xs)', letterSpacing: '0.04em' }}
                    >
                      {sec.imageCaption}
                    </p>
                  )}
                </div>

                <div className="col-lg-7">
                  <SectionHeading
                    eyebrow={sec.eyebrow || 'About Us'}
                    title={sec.title || 'Warm Hospitality Designed Around Your Comfort'}
                    description={sec.description}
                    className="mb-4"
                  />

                  {sec.body && (
                    <p
                      id="philosophy-heading"
                      className="text-slate mb-4"
                      style={{ fontSize: 'var(--text-base)', lineHeight: 'var(--leading-relaxed)', maxWidth: '62ch' }}
                    >
                      {sec.body}
                    </p>
                  )}

                  {Array.isArray(sec.pillars) && sec.pillars.length > 0 && (
                    <div className="ls-public-pillar-list">
                      {sec.pillars.map((pillar, idx) => (
                        <div key={`${pillar.number}-${idx}`} className="ls-public-pillar-item">
                          <span className="ls-public-pillar-num">{pillar.number}</span>
                          <div>
                            <h3
                              className="font-display mb-1"
                              style={{ fontSize: '1.2rem', color: 'var(--color-navy)' }}
                            >
                              {pillar.title}
                            </h3>
                            <p
                              className="text-slate mb-0"
                              style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--leading-relaxed)' }}
                            >
                              {pillar.description}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-5 d-flex flex-wrap gap-3">
                    {sec.ctaLabel && (
                      <Link to={sec.ctaTo || '/hotels'} className="ls-btn ls-btn--primary ls-btn--md">
                        <span>{sec.ctaLabel}</span>
                        <FiArrowRight size={15} aria-hidden="true" />
                      </Link>
                    )}
                    {sec.secondaryCtaLabel && (
                      <Link to={sec.secondaryCtaTo || '/booking'} className="ls-btn ls-btn--outline ls-btn--md">
                        <span>{sec.secondaryCtaLabel}</span>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        );

      case 'facilities': {
        const list = facilities.slice(0, Number(sec.maxItems || 4));
        if (list.length === 0) return null;
        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'facilities'}
            className="ls-public-section ls-public-section--ivory"
            aria-labelledby="facilities-heading"
          >
            <div className="ls-public-container">
              <SectionHeading
                eyebrow={sec.eyebrow || 'Facilities & Dining'}
                title={sec.title || 'Restaurants, Spa, Gym & Guest Spaces'}
                description={sec.description}
                action={
                  sec.ctaLabel && (
                    <Link to={sec.ctaTo || '/hotels'} className="ls-btn ls-btn--outline ls-btn--md">
                      <span>{sec.ctaLabel}</span>
                      <FiArrowRight size={15} aria-hidden="true" />
                    </Link>
                  )
                }
              />

              <div className="row g-4" id="facilities-heading">
                {list.map((fac) => (
                  <div key={fac.id || fac._id} className="col-sm-6 col-lg-3">
                    <article className="bg-white border h-100 d-flex flex-column" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)', overflow: 'hidden' }}>
                      {fac.primaryImage?.url && (
                        <div style={{ aspectRatio: '16 / 10', overflow: 'hidden' }}>
                          <img
                            src={fac.primaryImage.url}
                            alt={fac.primaryImage.alt || fac.title}
                            onError={applyImageFallback(FALLBACK_HOTEL_IMAGE)}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          />
                        </div>
                      )}
                      <div className="p-4 d-flex flex-column flex-grow-1">
                        {fac.eyebrow && <span className="ls-eyebrow mb-1">{fac.eyebrow}</span>}
                        <h3 className="font-display mb-1" style={{ fontSize: '1.25rem', color: 'var(--color-navy)' }}>
                          {fac.title}
                        </h3>
                        {fac.subtitle && (
                          <p className="fw-medium mb-2" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-accent)' }}>
                            {fac.subtitle}
                          </p>
                        )}
                        <p className="text-slate mb-3" style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--leading-relaxed)' }}>
                          {fac.description}
                        </p>
                        {(fac.metadata?.hours || fac.metadata?.location) && (
                          <div className="mt-auto pt-2 border-top text-slate" style={{ borderColor: 'var(--border-subtle)', fontSize: 'var(--text-xs)' }}>
                            {fac.metadata?.hours && <div>Hours: {fac.metadata.hours}</div>}
                            {fac.metadata?.location && <div>Location: {fac.metadata.location}</div>}
                          </div>
                        )}
                      </div>
                    </article>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'experiences': {
        const list = experiences.slice(0, Number(sec.maxItems || 4));
        if (list.length === 0) return null;
        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'experiences'}
            className="ls-public-section ls-public-section--navy"
            aria-labelledby="experiences-heading"
          >
            <div className="ls-public-container">
              <SectionHeading
                eyebrow={sec.eyebrow || 'Guest Experiences'}
                title={sec.title || 'Memorable Moments at Every Destination'}
                description={sec.description}
                action={
                  sec.ctaLabel && (
                    <Link to={sec.ctaTo || '/hotels'} className="ls-btn ls-btn--secondary ls-btn--md">
                      <span>{sec.ctaLabel}</span>
                      <FiArrowRight size={15} aria-hidden="true" />
                    </Link>
                  )
                }
              />

              <div className="row g-4" id="experiences-heading">
                {list.map((exp) => {
                  const amenityFilter = exp.metadata?.amenityFilter;
                  const targetUrl = amenityFilter
                    ? `/hotels?amenity=${encodeURIComponent(amenityFilter)}`
                    : exp.metadata?.hotelSlug
                    ? `/hotels/${exp.metadata.hotelSlug}`
                    : '/hotels';

                  return (
                    <div key={exp.id || exp._id} className="col-sm-6 col-xl-3">
                      <article className="ls-public-exp-card">
                        <div className="ls-public-exp-card__media">
                          <img
                            src={exp.primaryImage?.url || FALLBACK_HOTEL_IMAGE}
                            alt={exp.primaryImage?.alt || exp.title}
                            onError={applyImageFallback(FALLBACK_HOTEL_IMAGE)}
                            className="ls-public-exp-card__img"
                          />
                        </div>

                        <div className="ls-public-exp-card__body">
                          <span className="ls-public-exp-card__cat">{exp.eyebrow || 'Experience'}</span>
                          <h3 className="ls-public-exp-card__title">{exp.title}</h3>
                          <p className="ls-public-exp-card__desc">{exp.description}</p>

                          <Link to={targetUrl} className="ls-public-exp-card__link">
                            <span>{exp.metadata?.ctaLabel || 'Explore Properties'}</span>
                            <FiArrowRight size={13} aria-hidden="true" />
                          </Link>
                        </div>
                      </article>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );
      }

      case 'offers': {
        const list = offers.slice(0, Number(sec.maxItems || 3));
        if (list.length === 0) return null;
        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'offers'}
            className="ls-public-section ls-public-section--ivory"
            aria-labelledby="offers-heading"
          >
            <div className="ls-public-container">
              <SectionHeading
                eyebrow={sec.eyebrow || 'Special Offers'}
                title={sec.title || 'Seasonal Packages & Direct Savings'}
                description={sec.description}
              />

              <div className="row g-4" id="offers-heading">
                {list.map((offer) => {
                  const meta = offer.metadata || {};
                  const code = meta.code || '';
                  const inclusions = Array.isArray(meta.inclusions) ? meta.inclusions : [];
                  const targetHotel = resolveLiveHotelForSlug(meta.featuredHotelSlug);
                  const bookingParams = new URLSearchParams();
                  if (code) bookingParams.set('offer', code);
                  if (targetHotel?.slug) bookingParams.set('hotel', targetHotel.slug);

                  return (
                    <div key={offer.id || offer._id} className="col-lg-4">
                      <article className="ls-public-offer-card">
                        {offer.primaryImage?.url && (
                          <div
                            className="mb-3 overflow-hidden"
                            style={{ borderRadius: 'var(--radius-sm)', aspectRatio: '16 / 9' }}
                          >
                            <img
                              src={offer.primaryImage.url}
                              alt={offer.primaryImage.alt || offer.title}
                              onError={applyImageFallback(FALLBACK_HOTEL_IMAGE)}
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                          </div>
                        )}

                        <div className="ls-public-offer-card__top">
                          <span className="ls-eyebrow">{meta.badgeLabel || offer.eyebrow}</span>
                          {code && (
                            <button
                              type="button"
                              onClick={() => handleCopyCode(code)}
                              className="ls-public-offer-code d-inline-flex align-items-center gap-1"
                              title="Copy offer code"
                              aria-label={`Copy offer code ${code}`}
                            >
                              <span>{code}</span>
                              <FiCopy size={11} aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <h3 className="font-display mb-1" style={{ fontSize: '1.5rem', color: 'var(--color-navy)' }}>
                          {offer.title}
                        </h3>
                        {offer.subtitle && (
                          <p className="fw-medium mb-3" style={{ fontSize: 'var(--text-sm)', color: 'var(--text-accent)' }}>
                            {offer.subtitle}
                          </p>
                        )}
                        <p className="text-slate mb-0" style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--leading-relaxed)' }}>
                          {offer.description}
                        </p>

                        {inclusions.length > 0 && (
                          <ul className="ls-public-offer-inclusions">
                            {inclusions.map((inc) => (
                              <li key={inc}>
                                <FiCheck size={14} className="text-gold-aa flex-shrink-0" aria-hidden="true" />
                                <span>{inc}</span>
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="mt-auto pt-3 border-top d-flex align-items-center justify-content-between gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
                          <span className="text-slate" style={{ fontSize: 'var(--text-xs)' }}>
                            {meta.validThrough ? `Valid through ${meta.validThrough}` : 'Limited-time offer'}
                          </span>
                          <Link
                            to={`/booking${bookingParams.toString() ? `?${bookingParams.toString()}` : ''}`}
                            className="ls-btn ls-btn--primary ls-btn--sm"
                          >
                            <span>{meta.ctaLabel || sec.ctaLabel || 'Reserve Offer'}</span>
                            <FiArrowRight size={13} aria-hidden="true" />
                          </Link>
                        </div>
                      </article>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );
      }

      case 'promotional_banner': {
        const activeBanner = banners[0] || null;
        const bannerTitle = activeBanner?.title || sec.title;
        const bannerDesc = activeBanner?.description || sec.description;
        const bannerEyebrow = activeBanner?.eyebrow || sec.eyebrow;
        const bannerImage = activeBanner?.primaryImage?.url || sec.image || FALLBACK_HOTEL_IMAGE;
        const bannerImageAlt = activeBanner?.primaryImage?.alt || sec.imageAlt || bannerTitle;
        const bannerBadge = activeBanner?.metadata?.badgeText || sec.badgeText;
        const bannerCtaLabel = activeBanner?.metadata?.ctaLabel || sec.ctaLabel || 'Reserve Your Stay';
        const bannerCtaTo = activeBanner?.metadata?.ctaTo || sec.ctaTo || '/booking';

        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'promotions'}
            className="ls-public-section ls-public-section--white ls-public-section--compact"
          >
            <div className="ls-public-container">
              <div
                className="border overflow-hidden"
                style={{
                  borderColor: 'var(--border-subtle)',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--color-navy)',
                  color: '#fff',
                }}
              >
                <div className="row g-0 align-items-center">
                  <div className="col-lg-7 p-4 p-md-5">
                    {bannerBadge && (
                      <Badge variant="gold" size="sm" className="mb-3">
                        {bannerBadge}
                      </Badge>
                    )}
                    {bannerEyebrow && (
                      <div className="ls-eyebrow mb-2" style={{ color: 'var(--color-gold)' }}>
                        {bannerEyebrow}
                      </div>
                    )}
                    <h2 className="font-display text-white mb-3" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.25rem)' }}>
                      {bannerTitle}
                    </h2>
                    <p className="mb-4" style={{ color: 'rgba(255,255,255,0.8)', maxWidth: '54ch', lineHeight: 'var(--leading-relaxed)' }}>
                      {bannerDesc}
                    </p>
                    <Link to={bannerCtaTo} className="ls-btn ls-btn--secondary ls-btn--md">
                      <span>{bannerCtaLabel}</span>
                      <FiArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                  <div className="col-lg-5" style={{ minHeight: '260px', height: '100%' }}>
                    <img
                      src={bannerImage}
                      alt={bannerImageAlt}
                      onError={applyImageFallback(FALLBACK_HOTEL_IMAGE)}
                      style={{ width: '100%', height: '100%', minHeight: '260px', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 'testimonials': {
        const list = testimonials.slice(0, Number(sec.maxItems || 3));
        if (list.length === 0) return null;
        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'testimonials'}
            className="ls-public-section ls-public-section--ivory"
            aria-labelledby="testimonials-heading"
          >
            <div className="ls-public-container">
              <SectionHeading
                eyebrow={sec.eyebrow || 'Guest Stories'}
                title={sec.title || 'What Our Guests Say'}
                description={sec.description}
              />

              <div className="row g-4" id="testimonials-heading">
                {list.map((t) => {
                  const meta = t.metadata || {};
                  const rating = Number(meta.rating || 5);
                  return (
                    <div key={t.id || t._id} className="col-lg-4">
                      <article
                        className="bg-white border p-4 h-100 d-flex flex-column"
                        style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
                      >
                        <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                          <span className="ls-eyebrow">{t.eyebrow || 'Verified Stay'}</span>
                          <span className="d-inline-flex align-items-center gap-1 text-gold-aa fw-semibold" style={{ fontSize: 'var(--text-xs)' }}>
                            <FiStar size={12} aria-hidden="true" />
                            <span>{rating} / 5</span>
                          </span>
                        </div>
                        <h3 className="font-display mb-2" style={{ fontSize: '1.25rem', color: 'var(--color-navy)' }}>
                          {t.title}
                        </h3>
                        <p className="text-slate mb-4" style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--leading-relaxed)' }}>
                          “{t.description}”
                        </p>
                        <div className="mt-auto pt-3 border-top" style={{ borderColor: 'var(--border-subtle)', fontSize: 'var(--text-xs)' }}>
                          <strong className="text-navy d-block">{meta.authorName || 'Guest'}</strong>
                          <span className="text-slate">
                            {[meta.authorOrigin, t.subtitle].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      </article>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );
      }

      case 'editorial_gallery': {
        const list = galleryPlates.slice(0, Number(sec.maxItems || 4));
        if (list.length === 0) return null;
        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'gallery'}
            className="ls-public-section ls-public-section--white"
            aria-labelledby="editorial-heading"
          >
            <div className="ls-public-container">
              <SectionHeading
                eyebrow={sec.eyebrow || 'Photo Showcase'}
                title={sec.title || 'Inside Our Hotels Around the World'}
                description={sec.description}
              />

              <div className="ls-public-editorial-grid" id="editorial-heading">
                {list.map((item) => {
                  const meta = item.metadata || {};
                  const variant = meta.variant || 'standard';
                  const location = meta.location || item.subtitle || item.eyebrow || '';
                  const imgUrl = item.primaryImage?.url || FALLBACK_HOTEL_IMAGE;

                  const tileClass = [
                    'ls-public-editorial-tile',
                    variant === 'lead' && 'ls-public-editorial-tile--lead',
                    variant === 'wide' && 'ls-public-editorial-tile--wide',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return (
                    <button
                      key={item.id || item._id}
                      type="button"
                      className={tileClass}
                      onClick={() =>
                        setSelectedGalleryItem({
                          title: item.title,
                          location,
                          caption: item.description,
                          image: imgUrl,
                          hotelSlug: meta.hotelSlug,
                        })
                      }
                      aria-label={`Inspect ${item.title}${location ? ` (${location})` : ''}`}
                    >
                      <img
                        src={imgUrl}
                        alt={item.primaryImage?.alt || `${item.title} — ${location}`}
                        onError={applyImageFallback(FALLBACK_HOTEL_IMAGE)}
                      />
                      <div className="ls-public-editorial-tile__caption">
                        <span className="ls-public-editorial-tile__loc">{location}</span>
                        <span className="ls-public-editorial-tile__title">{item.title}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        );
      }

      case 'contact':
        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'contact'}
            className="ls-public-section ls-public-section--ivory"
            aria-labelledby="contact-heading"
          >
            <div className="ls-public-container">
              <div className="row g-5 align-items-center">
                <div className="col-lg-6">
                  <SectionHeading
                    eyebrow={sec.eyebrow || 'Contact & Reservations'}
                    title={sec.title || 'Need Help Planning Your Stay?'}
                    description={sec.description}
                    className="mb-4"
                  />

                  <div className="d-flex flex-column gap-3 mb-4" style={{ fontSize: 'var(--text-sm)' }}>
                    {sec.address && (
                      <div className="d-flex align-items-start gap-3">
                        <FiMapPin size={18} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <div className="fw-semibold text-navy">Head Office</div>
                          <div className="text-slate">{sec.address}</div>
                        </div>
                      </div>
                    )}
                    {sec.phone && (
                      <div className="d-flex align-items-start gap-3">
                        <FiPhone size={18} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <div className="fw-semibold text-navy">Telephone</div>
                          <a href={`tel:${sec.phone.replace(/\s+/g, '')}`} className="text-slate text-decoration-none">
                            {sec.phone}
                          </a>
                        </div>
                      </div>
                    )}
                    {sec.email && (
                      <div className="d-flex align-items-start gap-3">
                        <FiMail size={18} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <div className="fw-semibold text-navy">Email</div>
                          <a href={`mailto:${sec.email}`} className="text-slate text-decoration-none">
                            {sec.email}
                          </a>
                        </div>
                      </div>
                    )}
                    {sec.hours && (
                      <div className="d-flex align-items-start gap-3">
                        <FiClock size={18} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <div className="fw-semibold text-navy">Support Hours</div>
                          <div className="text-slate">{sec.hours}</div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="d-flex flex-wrap gap-3">
                    {sec.ctaLabel && (
                      <Link to={sec.ctaTo || '/booking'} className="ls-btn ls-btn--primary ls-btn--md">
                        <span>{sec.ctaLabel}</span>
                        <FiArrowRight size={15} aria-hidden="true" />
                      </Link>
                    )}
                    {sec.secondaryCtaLabel && (
                      <Link to={sec.secondaryCtaTo || '/hotels'} className="ls-btn ls-btn--outline ls-btn--md">
                        <span>{sec.secondaryCtaLabel}</span>
                      </Link>
                    )}
                  </div>
                </div>

                <div className="col-lg-6">
                  <div className="overflow-hidden border" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)', aspectRatio: '16 / 10' }}>
                    <img
                      src={sec.image || '/images/public/hotel-geneva-meridian.jpg'}
                      alt={sec.imageAlt || 'LuxuryStay reservations support'}
                      onError={applyImageFallback(FALLBACK_HOTEL_IMAGE)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  return (
    <PublicLayout>
      <SeoHead
        title={homeSeo.title}
        description={homeSeo.description}
        ogImage={siteConfig?.seo?.ogImage}
      />

      {orderedSections.map(renderSection)}

      <Modal
        isOpen={Boolean(selectedGalleryItem)}
        onClose={() => setSelectedGalleryItem(null)}
        title={selectedGalleryItem?.title}
        subtitle={selectedGalleryItem?.location}
        size="lg"
        footer={
          selectedGalleryItem ? (
            <div className="w-100 d-flex align-items-center justify-content-between gap-3">
              <Button variant="ghost" size="sm" onClick={() => setSelectedGalleryItem(null)}>
                Close
              </Button>
              <Link
                to={(() => {
                  const exactMatch = liveHotels.find(
                    (hotel) => hotel.slug === selectedGalleryItem.hotelSlug
                  );
                  return exactMatch ? `/hotels/${exactMatch.slug}` : '/hotels';
                })()}
                className="ls-btn ls-btn--primary ls-btn--sm"
                onClick={() => setSelectedGalleryItem(null)}
              >
                <span>
                  {liveHotels.some((hotel) => hotel.slug === selectedGalleryItem.hotelSlug)
                    ? 'Explore Property'
                    : 'Explore Hotels'}
                </span>
                <FiArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          ) : null
        }
      >
        {selectedGalleryItem && (
          <div>
            <div
              className="overflow-hidden mb-3"
              style={{ borderRadius: 'var(--radius-sm)', aspectRatio: '16 / 10' }}
            >
              <img
                src={selectedGalleryItem.image}
                alt={selectedGalleryItem.title}
                onError={applyImageFallback(FALLBACK_HOTEL_IMAGE)}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <p className="text-slate mb-0" style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--leading-relaxed)' }}>
              {selectedGalleryItem.caption}
            </p>
          </div>
        )}
      </Modal>
    </PublicLayout>
  );
};

export default HomePage;
