import { Link } from 'react-router-dom';
import { FiArrowRight } from 'react-icons/fi';
import useCms from '../../hooks/useCms';
import HotelSearchForm from './HotelSearchForm';

/**
 * HeroSection – Full-width hero powered by CMS hero config & live hotel collection.
 */
const HeroSection = ({ featuredHotel = null, totalHotelsCount = 0, section = null }) => {
  const { siteConfig } = useCms();
  const heroCfg = section || (siteConfig?.sections || []).find((s) => s.type === 'hero') || {};
  const searchCopy = siteConfig?.pageCopy?.searchBar || {};

  const heroTarget = featuredHotel?.slug ? `/hotels/${featuredHotel.slug}` : heroCfg.ctaTo || '/hotels';
  const heroTargetLabel = featuredHotel
    ? `Featured: ${featuredHotel.name}${featuredHotel.address?.city ? `, ${featuredHotel.address.city}` : ''}`
    : heroCfg.ctaLabel || 'Explore the Collection';
  const collectionCountLabel =
    totalHotelsCount > 0
      ? `${totalHotelsCount} ${totalHotelsCount === 1 ? 'Hotel' : 'Hotels'}`
      : 'Our Hotels';

  return (
    <section className="ls-public-hero" aria-label={heroCfg.title || 'LuxuryStay Hotels'}>
      <img
        src={heroCfg.image || '/images/public/hero-grand-courtyard.jpg'}
        alt={heroCfg.imageAlt || 'LuxuryStay hotel courtyard and pool illuminated in the evening'}
        className="ls-public-hero__media"
      />
      <div className="ls-public-hero__scrim" aria-hidden="true" />

      <div className="ls-public-hero__content">
        <div className="ls-public-container">
          <div className="d-flex flex-wrap align-items-end justify-content-between gap-4 mb-4">
            <div>
              <span className="ls-public-hero__eyebrow">
                {heroCfg.eyebrow || 'The LuxuryStay Collection'} · {collectionCountLabel}
              </span>
              <h1 className="ls-public-hero__title">
                {heroCfg.title || 'Thoughtful Stays in Remarkable Places'}
              </h1>
              <p className="ls-public-hero__desc">
                {heroCfg.description ||
                  'From peaceful lakeside hotels in Geneva to quiet garden stays in Kyoto, enjoy comfortable rooms, warm hospitality, and direct booking.'}
              </p>
            </div>

            <Link
              to={heroTarget}
              className="d-none d-lg-inline-flex align-items-center gap-2 text-ivory text-decoration-none pb-2"
              style={{
                fontSize: 'var(--text-xs)',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                borderBottom: '1px solid rgba(200, 164, 93, 0.55)',
              }}
            >
              <span>{heroTargetLabel}</span>
              <FiArrowRight size={13} className="text-gold" aria-hidden="true" />
            </Link>
          </div>

          <HotelSearchForm
            variant="hero"
            submitLabel={searchCopy.heroSubmitLabel || 'Check Availability'}
          />
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
