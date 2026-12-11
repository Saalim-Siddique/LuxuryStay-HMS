import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiArrowRight,
  FiClock,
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
import { EDITORIAL_GALLERY, EXPERIENCES_DATA, PHILOSOPHY_PILLARS } from '../../data/public/experiences';
import { useBrand } from '../../context/BrandContext';
import { feedbackService, hotelService, roomTypeService } from '../../services';
import { normalizePublicHotel } from '../../utils/publicHelpers';

const EXPERIENCE_CARDS = EXPERIENCES_DATA.map((experience) => ({
  id: experience._id,
  eyebrow: experience.category,
  title: experience.title,
  description: experience.description,
  image: experience.image,
  metadata: {
    amenityFilter: experience.amenityFilter,
    hotelSlug: experience.hotelSlug,
  },
}));

const GALLERY_CARDS = EDITORIAL_GALLERY.map((item) => ({
  id: item.id,
  title: item.title,
  description: item.caption,
  subtitle: item.location,
  image: item.image,
  metadata: {
    location: item.location,
    variant: item.variant,
    hotelSlug: item.hotelSlug,
  },
}));

const DESTINATIONS = [
  {
    id: 'geneva',
    name: 'Geneva',
    country: 'Switzerland',
    description: 'Lakeside calm, grand promenades, and considered city stays.',
    image: '/images/public/hotel-geneva-meridian.jpg',
  },
  {
    id: 'kyoto',
    name: 'Kyoto',
    country: 'Japan',
    description: 'Quiet gardens, cedar interiors, and a slower rhythm.',
    image: '/images/public/hotel-kyoto-kaze.jpg',
  },
  {
    id: 'amalfi',
    name: 'Amalfi Coast',
    country: 'Italy',
    description: 'Sunlit terraces and coastal villages above the sea.',
    image: '/images/public/hotel-amalfi-belvedere.jpg',
    searchLocation: 'Ravello',
  },
  {
    id: 'alula',
    name: 'AlUla',
    country: 'Saudi Arabia',
    description: 'Desert horizons, sandstone canyons, and quiet nights.',
    image: '/images/public/hotel-alula-rimal.jpg',
  },
  {
    id: 'menorca',
    name: 'Menorca',
    country: 'Spain',
    description: 'A slower island escape with sheltered coves and sea air.',
    image: '/images/public/hotel-menorca-brisa.jpg',
  },
  {
    id: 'milan',
    name: 'Milan',
    country: 'Italy',
    description: 'Design, culture, and thoughtful city-centre hospitality.',
    image: '/images/public/hotel-milan-aurelia.jpg',
  },
  {
    id: 'new-york',
    name: 'New York',
    country: 'United States',
    description: 'A welcoming city retreat close to the energy of Manhattan.',
    image: '/images/public/hotel-ny-pemberton.jpg',
  },
  {
    id: 'paris',
    name: 'Paris',
    country: 'France',
    description: 'Historic avenues, intimate salons, and enduring style.',
    image: '/images/public/hotel-paris-lumiere.jpg',
  },
  {
    id: 'zermatt',
    name: 'Zermatt',
    country: 'Switzerland',
    description: 'Alpine air, mountain views, and restorative days outdoors.',
    image: '/images/public/hotel-zermatt-valmont.jpg',
  },
];

const HOMEPAGE_SECTIONS = [
  { id: 'hero', type: 'hero' },
  {
    id: 'featured-hotels',
    type: 'featured_hotels',
    anchorId: 'featured-hotels',
    eyebrow: 'Featured Hotels',
    title: 'Places Built for Comfort and Calm',
    description: 'Explore our featured hotels with live property details and direct booking.',
    ctaLabel: 'View All Hotels',
    ctaTo: '/hotels',
  },
  {
    id: 'about',
    type: 'about_philosophy',
    anchorId: 'about',
    eyebrow: 'About LuxuryStay',
    title: 'Warm Hospitality Designed Around Your Comfort',
    description:
      'We believe a great hotel stay comes down to peaceful rooms, honest local food, and helpful staff who take care of the details.',
    body:
      'Each LuxuryStay hotel reflects its city and surroundings—whether a lakeside townhouse in Geneva, a garden stay in Kyoto, or a sunlit coastal retreat in Italy.',
    ctaLabel: 'Browse All Hotels',
    ctaTo: '/hotels',
    secondaryCtaLabel: 'Book a Room',
    secondaryCtaTo: '/booking',
    pillars: PHILOSOPHY_PILLARS,
  },
  {
    id: 'destinations',
    type: 'destinations',
    anchorId: 'destinations',
    eyebrow: 'Explore the Collection',
    title: 'Find Your Place in the World',
    description: 'A considered collection of stays shaped by the character of each destination.',
    cards: DESTINATIONS,
  },
  {
    id: 'experiences',
    type: 'experiences',
    anchorId: 'experiences',
    eyebrow: 'Guest Experiences',
    title: 'Memorable Moments at Every Destination',
    description:
      'Guided local outings, wellness sessions, and private dining experiences arranged for our guests.',
    ctaLabel: 'Browse by Experience',
    ctaTo: '/hotels',
    cards: EXPERIENCE_CARDS,
  },
  {
    id: 'promotional-banner',
    type: 'promotional_banner',
    anchorId: 'promotions',
    eyebrow: 'Direct Booking Advantage',
    title: 'Book Direct for Flexible Check-In & Best Available Rates',
    description:
      'Reserve directly on our website for instant room confirmation, clear pricing with no hidden fees, and 24-hour guest support.',
    badgeText: 'Direct Rate Guarantee',
    ctaLabel: 'Reserve Your Stay',
    ctaTo: '/booking',
  },
  {
    id: 'testimonials',
    type: 'guest_reviews',
    anchorId: 'testimonials',
    eyebrow: 'Guest Stories',
    title: 'Guest Reviews',
    description: 'Read approved feedback from guests who have stayed with us.',
  },
  {
    id: 'editorial-gallery',
    type: 'editorial_gallery',
    anchorId: 'gallery',
    eyebrow: 'Property Stories',
    title: 'Inside Our Hotels Around the World',
    description: 'Select a story to learn more about the featured destination.',
    cards: GALLERY_CARDS,
  },
  {
    id: 'contact',
    type: 'contact',
    anchorId: 'contact',
    eyebrow: 'Contact & Reservations',
    title: 'Need Help Planning Your Stay?',
    description:
      'Our reservations team is available 24 hours a day to help you pick a hotel, arrange airport transfers, or answer questions.',
    address: 'Quai du Mont-Blanc 28, 1201 Geneva, Switzerland',
    phone: '+41 22 555 0100',
    email: 'concierge@luxurystay.com',
    hours: 'Open 24 hours daily · Worldwide Guest Support',
    ctaLabel: 'Book Online',
    ctaTo: '/booking',
    secondaryCtaLabel: 'Browse Hotels',
    secondaryCtaTo: '/hotels',
  },
];

/**
 * HomePage – Static editorial content with live hotel and guest review data.
 */
const HomePage = () => {
  const { brand, supportAddressText } = useBrand();
  const brandName = brand?.brandName || 'LuxuryStay';
  const [featuredHotels, setFeaturedHotels] = useState([]);
  const [visibleHotelCount, setVisibleHotelCount] = useState(12);
  const [loadingHotels, setLoadingHotels] = useState(true);
  const [hotelsError, setHotelsError] = useState('');
  const [hotelRetry, setHotelRetry] = useState(0);
  const [reviews, setReviews] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [reviewsError, setReviewsError] = useState('');
  const [selectedGalleryItem, setSelectedGalleryItem] = useState(null);
  const [reviewRetry, setReviewRetry] = useState(0);

  useEffect(() => {
    let active = true;

    const loadHotels = async () => {
      setLoadingHotels(true);
      setHotelsError('');
      try {
        const [hotelsResult, roomTypesResult] = await Promise.all([
          hotelService.getAllPublic(),
          roomTypeService.getAllPublic(),
        ]);
        if (!active) return;

        const roomTypeList = roomTypesResult.items || [];
        const featured = (hotelsResult.items || [])
          .sort(
            (a, b) =>
              Number(a.displayOrder || 0) - Number(b.displayOrder || 0) ||
              Number(b.starRating || 0) - Number(a.starRating || 0) ||
              String(a.name || '').localeCompare(String(b.name || ''))
          )
          .map((hotel) => normalizePublicHotel(hotel, roomTypeList));

        setFeaturedHotels(featured);
        setVisibleHotelCount(12);
      } catch (err) {
        if (!active) return;
        setHotelsError(err?.message || 'Unable to load featured hotels.');
      } finally {
        if (active) setLoadingHotels(false);
      }
    };

    loadHotels();
    return () => {
      active = false;
    };
  }, [hotelRetry]);

  useEffect(() => {
    let active = true;
    const loadReviews = async (showLoading = false) => {
      if (showLoading) setLoadingReviews(true);
      try {
        const result = await feedbackService.getPublicLatest({ limit: 3 });
        if (!active) return;
        setReviews(result.items || []);
        setReviewsError('');
      } catch (err) {
        if (!active) return;
        setReviewsError(err?.message || 'Unable to load guest reviews.');
      } finally {
        if (active && showLoading) setLoadingReviews(false);
      }
    };

    loadReviews(true);
    const refreshTimer = window.setInterval(() => loadReviews(), 60_000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [reviewRetry]);

  const renderSection = (sec) => {
    switch (sec.type) {
      case 'hero':
        return <HeroSection key={sec.id} />;

      case 'featured_hotels':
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
                    </span>
                    <FiArrowRight size={15} aria-hidden="true" />
                  </Link>
                }
              />

              {loadingHotels ? (
                <LoadingSpinner size="md" showLabel label="Loading featured hotels…" />
              ) : hotelsError ? (
                <ErrorState
                  message={hotelsError}
                  onRetry={() => setHotelRetry((current) => current + 1)}
                />
              ) : featuredHotels.length === 0 ? (
                <EmptyState
                  title="No featured hotels are available"
                  description="Please explore the full collection or check back soon."
                />
              ) : (
                <>
                  <div className="row g-4" id="featured-hotels-heading">
                    {featuredHotels.slice(0, visibleHotelCount).map((hotel) => (
                      <div key={hotel._id || hotel.id} className="col-md-6 col-lg-4">
                        <HotelCard hotel={hotel} />
                      </div>
                    ))}
                  </div>
                  {featuredHotels.length > visibleHotelCount && (
                    <div className="d-flex justify-content-center mt-5">
                      <Button
                        variant="outline"
                        size="md"
                        onClick={() => setVisibleHotelCount((prev) => prev + 12)}
                      >
                        Show More Hotels ({featuredHotels.length - visibleHotelCount} remaining)
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        );
      case 'about_philosophy': {
        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'about'}
            className="ls-public-section ls-public-section--white"
            aria-labelledby="philosophy-heading"
          >
            <div className="ls-public-container">
              <div className="row g-5 align-items-stretch">
                <div className="col-12 col-lg-5 d-flex">
                  <img
                    className="w-100 d-block"
                    src="/images/public/editorial-lobby-salon.jpg"
                    alt="A warm, light-filled hotel lounge with elegant seating"
                    loading="lazy"
                    decoding="async"
                    style={{ minHeight: '280px', height: '100%', objectFit: 'cover', borderRadius: 'var(--radius-sm)' }}
                  />
                </div>
                <div className="col-12 col-lg-7">
                  <SectionHeading
                    eyebrow={`About ${brandName}`}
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
                      {`Each ${brandName} hotel reflects its city and surroundings—thoughtful interiors, restful rooms, and attentive local hospitality.`}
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
      }

      case 'destinations':
        return (
          <section
            key={sec.id}
            id={sec.anchorId}
            className="ls-public-section ls-public-section--white"
            aria-labelledby="destinations-heading"
          >
            <div className="ls-public-container">
              <SectionHeading
                eyebrow={sec.eyebrow}
                title={sec.title}
                description={sec.description}
              />
              <div className="row g-4" id="destinations-heading">
                {sec.cards.map((destination) => (
                  <div key={destination.id} className="col-md-4">
                    <article className="h-100 bg-white border" style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)', overflow: 'hidden' }}>
                      <div style={{ aspectRatio: '4 / 3', overflow: 'hidden' }}>
                        <img
                          src={destination.image}
                          alt={`${destination.name}, ${destination.country}`}
                          loading="lazy"
                          decoding="async"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      </div>
                      <div className="p-4">
                        <span className="ls-eyebrow">{destination.country}</span>
                        <h3 className="font-display mt-1 mb-2" style={{ fontSize: '1.45rem', color: 'var(--color-navy)' }}>
                          {destination.name}
                        </h3>
                        <p className="text-slate mb-3" style={{ fontSize: 'var(--text-sm)' }}>
                          {destination.description}
                        </p>
                        <Link
                          to={`/hotels?location=${encodeURIComponent(destination.searchLocation || destination.name)}`}
                          className="ls-public-exp-card__link"
                        >
                          <span>Explore destination</span>
                          <FiArrowRight size={13} aria-hidden="true" />
                        </Link>
                      </div>
                    </article>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );

      case 'experiences': {
        const list = sec.cards || [];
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
                  const targetUrl = exp.metadata?.hotelSlug
                    ? `/hotels/${exp.metadata.hotelSlug}`
                    : '/hotels';

                  return (
                    <div key={exp.id || exp._id} className="col-sm-6 col-xl-3">
                      <article className="ls-public-exp-card">
                        <div className="ls-public-exp-card__media">
                          <img
                            className="ls-public-exp-card__img"
                            src={exp.image}
                            alt={exp.title}
                            loading="lazy"
                            decoding="async"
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

      case 'promotional_banner': {
        const bannerTitle = sec.title || 'Book Direct for Flexible Check-In & Best Available Rates';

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
                <div className="row g-0 align-items-stretch">
                  <div className="col-lg-5" style={{ minHeight: '240px' }}>
                    <img
                      src="/images/public/hotel-ny-pemberton.jpg"
                      alt="A refined city hotel ready for a direct-booking stay"
                      loading="lazy"
                      decoding="async"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                  <div className="col-12 col-lg-7 p-4 p-md-5">
                    {sec.badgeText && (
                      <Badge variant="gold" size="sm" className="mb-3">
                        {sec.badgeText}
                      </Badge>
                    )}
                    {sec.eyebrow && (
                      <div className="ls-eyebrow mb-2" style={{ color: 'var(--color-gold)' }}>
                        {sec.eyebrow}
                      </div>
                    )}
                    <h2 className="font-display text-white mb-3" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.25rem)' }}>
                      {bannerTitle}
                    </h2>
                    {sec.description && (
                      <p className="mb-4" style={{ color: 'rgba(255,255,255,0.8)', maxWidth: '54ch', lineHeight: 'var(--leading-relaxed)' }}>
                        {sec.description}
                      </p>
                    )}
                    {sec.ctaLabel && (
                      <Link to={sec.ctaTo || '/booking'} className="ls-btn ls-btn--secondary ls-btn--md">
                        <span>{sec.ctaLabel}</span>
                        <FiArrowRight size={15} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 'guest_reviews': {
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
                title={sec.title || 'Guest Reviews'}
                description={sec.description}
              />

              {loadingReviews ? (
                <LoadingSpinner size="md" showLabel label="Loading guest reviews…" />
              ) : reviewsError ? (
                <ErrorState
                  message={reviewsError}
                  onRetry={() => setReviewRetry((current) => current + 1)}
                />
              ) : reviews.length === 0 ? (
                <EmptyState
                  title="No published reviews yet"
                  description="Approved guest reviews will appear here."
                />
              ) : (
                <div className="row g-4" id="testimonials-heading">
                  {reviews.map((review) => {
                    const rating = Number(review.overallRating);
                    return (
                      <div key={review.id || review._id} className="col-lg-4">
                        <article
                          className="bg-white border p-4 h-100 d-flex flex-column"
                          style={{ borderColor: 'var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
                        >
                          <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                            <span className="ls-eyebrow">
                              {review.isVerified ? 'Verified Stay' : 'Guest Review'}
                            </span>
                            <span className="d-inline-flex align-items-center gap-1 text-gold-aa fw-semibold" style={{ fontSize: 'var(--text-xs)' }}>
                              <FiStar size={12} aria-hidden="true" />
                              <span>{rating} / 5</span>
                            </span>
                          </div>
                          {review.title && (
                            <h3 className="font-display mb-2" style={{ fontSize: '1.25rem', color: 'var(--color-navy)' }}>
                              {review.title}
                            </h3>
                          )}
                          <p className="text-slate mb-4" style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--leading-relaxed)' }}>
                            {review.comment}
                          </p>
                          <div className="mt-auto pt-3 border-top" style={{ borderColor: 'var(--border-subtle)', fontSize: 'var(--text-xs)' }}>
                            <strong className="text-navy d-block">{review.guestDisplayName || 'Guest'}</strong>
                            <span className="text-slate">{review.hotel?.name || ''}</span>
                          </div>
                        </article>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        );
      }

      case 'editorial_gallery': {
        const list = sec.cards || [];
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
                          hotelSlug: meta.hotelSlug,
                        })
                      }
                      aria-label={`Inspect ${item.title}${location ? ` (${location})` : ''}`}
                    >
                      <img
                        src={item.image}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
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

      case 'contact': {
        const contactAddress =
          supportAddressText || (!brand?.isConfigured ? sec.address || '' : '');
        const contactPhone =
          brand?.supportPhone || (!brand?.isConfigured ? sec.phone || '' : '');
        const contactEmail =
          brand?.supportEmail || (!brand?.isConfigured ? sec.email || '' : '');

        return (
          <section
            key={sec.id}
            id={sec.anchorId || 'contact'}
            className="ls-public-section ls-public-section--ivory"
            aria-labelledby="contact-heading"
          >
            <div className="ls-public-container">
              <div className="row g-5 align-items-center">
                <div className="col-12 col-lg-5">
                  <img
                    className="w-100 h-100"
                    src="/images/public/hotel-paris-lumiere.jpg"
                    alt={`Reception entrance at ${brandName}`}
                    loading="lazy"
                    decoding="async"
                    style={{ minHeight: '260px', maxHeight: '460px', objectFit: 'cover', borderRadius: 'var(--radius-sm)' }}
                  />
                </div>
                <div className="col-12 col-lg-7">
                  <SectionHeading
                    eyebrow={sec.eyebrow || 'Contact & Reservations'}
                    title={sec.title || 'Need Help Planning Your Stay?'}
                    description={sec.description}
                    className="mb-4"
                  />

                  <div className="d-flex flex-column gap-3 mb-4" style={{ fontSize: 'var(--text-sm)' }}>
                    {contactAddress && (
                      <div className="d-flex align-items-start gap-3">
                        <FiMapPin size={18} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <div className="fw-semibold text-navy">Head Office</div>
                          <div className="text-slate">{contactAddress}</div>
                        </div>
                      </div>
                    )}
                    {contactPhone && (
                      <div className="d-flex align-items-start gap-3">
                        <FiPhone size={18} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <div className="fw-semibold text-navy">Telephone</div>
                          <a href={`tel:${contactPhone.replace(/\s+/g, '')}`} className="text-slate text-decoration-none">
                            {contactPhone}
                          </a>
                        </div>
                      </div>
                    )}
                    {contactEmail && (
                      <div className="d-flex align-items-start gap-3">
                        <FiMail size={18} className="text-gold-aa flex-shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <div className="fw-semibold text-navy">Email</div>
                          <a href={`mailto:${contactEmail}`} className="text-slate text-decoration-none">
                            {contactEmail}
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

              </div>
            </div>
          </section>
        );
      }

      default:
        return null;
    }
  };

  return (
    <PublicLayout>
      <SeoHead
        title={`${brandName} — Hotels & Resorts`}
        description="Discover welcoming hotels, spacious suites, dining, spa wellness, and easy online room reservations."
      />

      {HOMEPAGE_SECTIONS.map(renderSection)}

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
                to={
                  selectedGalleryItem.hotelSlug
                    ? `/hotels/${selectedGalleryItem.hotelSlug}`
                    : '/hotels'
                }
                className="ls-btn ls-btn--primary ls-btn--sm"
                onClick={() => setSelectedGalleryItem(null)}
              >
                <span>
                  {selectedGalleryItem.hotelSlug ? 'Explore Property' : 'Explore Hotels'}
                </span>
                <FiArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          ) : null
        }
      >
        {selectedGalleryItem && (
          <div>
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
