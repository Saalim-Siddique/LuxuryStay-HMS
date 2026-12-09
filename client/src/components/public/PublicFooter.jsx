import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiMail, FiMapPin, FiPhone } from 'react-icons/fi';
import { CURRENT_YEAR } from '../../data/public';
import useCms from '../../hooks/useCms';
import { hotelService } from '../../services';

/**
 * PublicFooter – Navy footer powered by CMS brand, links, contact details, and live hotels.
 */
const PublicFooter = () => {
  const { siteConfig } = useCms();
  const [collectionLinks, setCollectionLinks] = useState([]);

  const brand = siteConfig?.brand || {};
  const footer = siteConfig?.footer || {};
  const concierge = footer.concierge || {};
  const reservationsLinks = (footer.reservationsLinks || [])
    .filter((l) => l.isVisible !== false)
    .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
  const bottomLinks = (footer.bottomLinks || [])
    .filter((l) => l.isVisible !== false)
    .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));

  useEffect(() => {
    let active = true;
    hotelService
      .getPublic({ limit: 5, sort: '-starRating' })
      .then((res) => {
        if (!active) return;
        const items = (res?.items || [])
          .filter((hotel) => hotel?.slug && hotel?.name)
          .slice(0, 5)
          .map((hotel) => ({
            label: hotel.address?.city ? `${hotel.name} · ${hotel.address.city}` : hotel.name,
            to: `/hotels/${hotel.slug}`,
          }));
        setCollectionLinks(items);
      })
      .catch(() => {
        if (active) setCollectionLinks([]);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <footer className="ls-public-footer">
      <div className="ls-public-container">
        <div className="row g-5">
          <div className="col-lg-4">
            <div className="d-flex align-items-center gap-3 mb-3">
              {brand.logoImage ? (
                <img
                  src={brand.logoImage}
                  alt={brand.name || 'LuxuryStay'}
                  style={{ height: '38px', width: 'auto', objectFit: 'contain' }}
                />
              ) : (
                <span className="ls-public-brand__mark" aria-hidden="true">
                  {brand.monogram || 'LS'}
                </span>
              )}
              <div>
                <div className="font-display text-white" style={{ fontSize: '1.35rem', lineHeight: 1.1 }}>
                  {brand.name || 'LuxuryStay'}
                </div>
                <div
                  style={{
                    fontSize: '0.625rem',
                    letterSpacing: '0.2em',
                    textTransform: 'uppercase',
                    color: 'var(--color-gold)',
                    marginTop: '3px',
                  }}
                >
                  {brand.subtitle || 'Hotels & Resorts'}
                </div>
              </div>
            </div>

            <p style={{ fontSize: 'var(--text-sm)', lineHeight: 'var(--leading-relaxed)', maxWidth: '36ch' }}>
              {brand.footerTagline ||
                'A collection of welcoming hotels and resorts designed for comfort, calm spaces, and thoughtful service.'}
            </p>
          </div>

          <div className="col-6 col-md-4 col-lg-3">
            <h4 className="ls-public-footer__heading">{footer.collectionHeading || 'Our Hotels'}</h4>
            <ul className="ls-public-footer__links">
              <li>
                <Link to="/hotels" className="ls-public-footer__link">
                  {footer.allPropertiesLabel || 'All Hotels'}
                </Link>
              </li>
              {collectionLinks.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className="ls-public-footer__link">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-6 col-md-4 col-lg-2">
            <h4 className="ls-public-footer__heading">{footer.reservationsHeading || 'Quick Links'}</h4>
            <ul className="ls-public-footer__links">
              {reservationsLinks.map((link) => (
                <li key={link.id || link.to}>
                  <Link to={link.to} className="ls-public-footer__link">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-md-4 col-lg-3">
            <h4 className="ls-public-footer__heading">{footer.conciergeHeading || 'Contact & Support'}</h4>
            <ul className="ls-public-footer__links">
              {concierge.address && (
                <li className="d-flex align-items-start gap-2" style={{ fontSize: 'var(--text-sm)' }}>
                  <FiMapPin size={15} className="text-gold flex-shrink-0 mt-1" aria-hidden="true" />
                  <span>{concierge.address}</span>
                </li>
              )}
              {concierge.phone && (
                <li className="d-flex align-items-center gap-2" style={{ fontSize: 'var(--text-sm)' }}>
                  <FiPhone size={15} className="text-gold flex-shrink-0" aria-hidden="true" />
                  <a href={`tel:${concierge.phone.replace(/\s+/g, '')}`} className="ls-public-footer__link">
                    {concierge.phone}
                  </a>
                </li>
              )}
              {concierge.email && (
                <li className="d-flex align-items-center gap-2" style={{ fontSize: 'var(--text-sm)' }}>
                  <FiMail size={15} className="text-gold flex-shrink-0" aria-hidden="true" />
                  <a href={`mailto:${concierge.email}`} className="ls-public-footer__link">
                    {concierge.email}
                  </a>
                </li>
              )}
              {concierge.hoursNote && (
                <li style={{ fontSize: 'var(--text-xs)', color: 'rgba(255,255,255,0.58)', marginTop: '0.25rem' }}>
                  {concierge.hoursNote}
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="ls-public-footer__bottom">
          <span>
            © {CURRENT_YEAR} {brand.copyrightText || 'LuxuryStay Hospitality. All rights reserved.'}
          </span>
          <div className="d-flex align-items-center gap-4">
            {bottomLinks.map((item) => (
              <Link key={item.id || item.to} to={item.to} className="ls-public-footer__link">
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default PublicFooter;
