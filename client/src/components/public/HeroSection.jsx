import { Link } from 'react-router-dom';
import { FiArrowRight } from 'react-icons/fi';
import { useBrand } from '../../context/BrandContext';
import HotelSearchForm from './HotelSearchForm';

/**
 * HeroSection – Static editorial hero with the existing hotel search form.
 */
const HeroSection = () => {
  const { brand } = useBrand();
  const brandName = brand?.brandName || 'LuxuryStay';

  return (
    <section className="ls-public-hero" aria-label={`${brandName} Hotels`}>
      <img
        className="ls-public-hero__media"
        src="/images/public/hero-grand-courtyard.jpg"
        alt="A grand hotel courtyard illuminated at dusk"
      />
      <div className="ls-public-hero__scrim" aria-hidden="true" />
      <div className="ls-public-hero__content">
        <div className="ls-public-container">
          <div className="d-flex flex-wrap align-items-end justify-content-between gap-4 mb-4">
            <div>
              <span className="ls-public-hero__eyebrow">
                The {brandName} Collection
              </span>
              <h1 className="ls-public-hero__title">
                Thoughtful Stays in Remarkable Places
              </h1>
              <p className="ls-public-hero__desc">
                Discover serene accommodations, attentive service, and direct reservations tailored to every stay.
              </p>
            </div>

            <Link
              to="/hotels"
              className="d-none d-lg-inline-flex align-items-center gap-2 ls-public-hero__cta-link text-decoration-none pb-2"
              style={{
                fontSize: 'var(--text-xs)',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                borderBottom: '1px solid rgba(200, 164, 93, 0.55)',
              }}
            >
              <span>Explore the Collection</span>
              <FiArrowRight size={13} className="text-gold" aria-hidden="true" />
            </Link>
          </div>

          <HotelSearchForm
            variant="hero"
            submitLabel="Check Availability"
            bookingNavigation
          />
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
