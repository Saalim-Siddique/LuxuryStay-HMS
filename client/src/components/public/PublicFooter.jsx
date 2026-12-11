import { Link } from 'react-router-dom';
import { FiMail, FiMapPin, FiPhone } from 'react-icons/fi';
import { STATIC_SITE_CONFIG } from '../../data/public/siteContent';
import { useBrand } from '../../context/BrandContext';

const CURRENT_YEAR = new Date().getFullYear();

const PublicFooter = () => {
  const { brand: liveBrand, supportAddressText } = useBrand();
  const { brand, footer } = STATIC_SITE_CONFIG;
  const concierge = footer.concierge || {};
  const address =
    supportAddressText || (!liveBrand.isConfigured ? concierge.address || '' : '');
  const phone =
    liveBrand.supportPhone || (!liveBrand.isConfigured ? concierge.phone || '' : '');
  const email =
    liveBrand.supportEmail || (!liveBrand.isConfigured ? concierge.email || '' : '');

  return (
    <footer className="ls-public-footer">
      <div className="ls-public-container">
        <div className="row g-5">
          <div className="col-lg-4">
            <div className="d-flex align-items-center gap-3 mb-3">
              <span className="ls-public-brand__mark" aria-hidden="true">
                {liveBrand.monogram || brand.monogram}
              </span>
              <div>
                <div className="font-display text-white" style={{ fontSize: '1.35rem', lineHeight: 1.1 }}>
                  {liveBrand.brandName || brand.name || 'LuxuryStay'}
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
              {brand.footerTagline}
            </p>
          </div>

          <div className="col-6 col-md-4 col-lg-3">
            <h4 className="ls-public-footer__heading">{footer.collectionHeading}</h4>
            <ul className="ls-public-footer__links">
              <li>
                <Link to="/hotels" className="ls-public-footer__link">
                  {footer.allPropertiesLabel}
                </Link>
              </li>
            </ul>
          </div>

          <div className="col-6 col-md-4 col-lg-2">
            <h4 className="ls-public-footer__heading">{footer.reservationsHeading}</h4>
            <ul className="ls-public-footer__links">
              {footer.reservationsLinks.map((link) => (
                <li key={link.id || link.to}>
                  <Link to={link.to} className="ls-public-footer__link">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-md-4 col-lg-3">
            <h4 className="ls-public-footer__heading">{footer.conciergeHeading}</h4>
            <ul className="ls-public-footer__links">
              {address && (
                <li className="d-flex align-items-start gap-2" style={{ fontSize: 'var(--text-sm)' }}>
                  <FiMapPin size={15} className="text-gold flex-shrink-0 mt-1" aria-hidden="true" />
                  <span>{address}</span>
                </li>
              )}
              {phone && (
                <li className="d-flex align-items-center gap-2" style={{ fontSize: 'var(--text-sm)' }}>
                  <FiPhone size={15} className="text-gold flex-shrink-0" aria-hidden="true" />
                  <a href={`tel:${phone.replace(/\s+/g, '')}`} className="ls-public-footer__link">
                    {phone}
                  </a>
                </li>
              )}
              {email && (
                <li className="d-flex align-items-center gap-2" style={{ fontSize: 'var(--text-sm)' }}>
                  <FiMail size={15} className="text-gold flex-shrink-0" aria-hidden="true" />
                  <a href={`mailto:${email}`} className="ls-public-footer__link">
                    {email}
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
            © {CURRENT_YEAR} {liveBrand.brandName || brand.name || 'LuxuryStay Hospitality'}. All rights reserved.
          </span>
          <div className="d-flex align-items-center gap-4">
            {footer.bottomLinks.map((item) => (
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
