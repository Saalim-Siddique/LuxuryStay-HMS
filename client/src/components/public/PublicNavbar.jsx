import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { FiArrowRight, FiMenu, FiX } from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';
import useCms from '../../hooks/useCms';
import { ROLE_DEFAULT_PATH } from '../../utils/constants';

/**
 * PublicNavbar – Responsive header powered by CMS brand and navigation settings.
 */
const PublicNavbar = () => {
  const { user, isAuthenticated } = useAuth();
  const { siteConfig } = useCms();
  const { pathname, hash } = useLocation();
  const isHome = pathname === '/';
  const routeKey = `${pathname}${hash}`;

  const [scrolled, setScrolled] = useState(false);
  const [openRouteKey, setOpenRouteKey] = useState(null);
  const mobileOpen = openRouteKey === routeKey;

  const brand = siteConfig?.brand || {};
  const nav = siteConfig?.navigation || {};
  const navItems = (nav.items || [])
    .filter((item) => item.isVisible !== false)
    .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));

  const portalTarget = isAuthenticated && user ? ROLE_DEFAULT_PATH[user.role] || '/dashboard' : '/login';
  const portalLabel =
    isAuthenticated && user
      ? nav.portalLoggedInLabel || 'My Portal'
      : nav.portalSignInLabel || 'Portal Sign In';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 44);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const headerClasses = [
    'ls-public-navbar',
    isHome && 'ls-public-navbar--overlay',
    (scrolled || !isHome || mobileOpen) && 'ls-public-navbar--scrolled',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <header className={headerClasses}>
      <div className="ls-public-container">
        <div className="ls-public-navbar__inner">
          <Link to="/" className="ls-public-brand" aria-label={`${brand.name || 'LuxuryStay'} Home`}>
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
            <span className="ls-public-brand__text">
              <span className="ls-public-brand__title">{brand.name || 'LuxuryStay'}</span>
              <span className="ls-public-brand__sub">{brand.subtitle || 'Hotels & Resorts'}</span>
            </span>
          </Link>

          <nav aria-label="Primary navigation">
            <ul className="ls-public-nav-links">
              {navItems.map((item) => (
                <li key={item.id || item.to}>
                  {item.type === 'route' ? (
                    <NavLink
                      to={item.to}
                      className={({ isActive }) =>
                        ['ls-public-nav-link', isActive && 'is-active'].filter(Boolean).join(' ')
                      }
                    >
                      {item.label}
                    </NavLink>
                  ) : (
                    <Link
                      to={item.to}
                      className={[
                        'ls-public-nav-link',
                        isHome && hash === item.to.replace('/', '') && 'is-active',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {item.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>

          <div className="ls-public-nav-actions">
            <Link to={portalTarget} className="ls-public-nav-signin">
              {portalLabel}
            </Link>
            <Link to={nav.primaryCtaTo || '/booking'} className="ls-btn ls-btn--secondary ls-btn--sm">
              <span>{nav.primaryCtaLabel || 'Book a Stay'}</span>
              <FiArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>

          <button
            type="button"
            className="ls-public-nav-toggle"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            aria-controls="ls-public-mobile-nav"
            onClick={() => setOpenRouteKey(mobileOpen ? null : routeKey)}
          >
            {mobileOpen ? <FiX size={20} /> : <FiMenu size={20} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div id="ls-public-mobile-nav" className="ls-public-mobile-menu d-lg-none">
          <div className="ls-public-container">
            <nav aria-label="Mobile navigation" className="ls-public-mobile-menu__links">
              {navItems.map((item) => (
                <Link
                  key={item.id || item.to}
                  to={item.to}
                  onClick={() => setOpenRouteKey(null)}
                  className={[
                    'ls-public-mobile-menu__link',
                    pathname === item.to && 'is-active',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span>{item.label}</span>
                  <FiArrowRight size={14} className="text-gold-aa" aria-hidden="true" />
                </Link>
              ))}
              <Link
                to={portalTarget}
                onClick={() => setOpenRouteKey(null)}
                className="ls-public-mobile-menu__link"
              >
                <span>
                  {isAuthenticated
                    ? nav.mobilePortalLoggedInLabel || 'Open My Portal'
                    : nav.mobilePortalGuestLabel || 'Guest & Staff Portal'}
                </span>
                <FiArrowRight size={14} className="text-gold-aa" aria-hidden="true" />
              </Link>
            </nav>

            <Link
              to={nav.primaryCtaTo || '/booking'}
              onClick={() => setOpenRouteKey(null)}
              className="ls-btn ls-btn--secondary ls-btn--md ls-btn--full"
            >
              <span>{nav.primaryCtaLabel || 'Book a Stay'}</span>
              <FiArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};

export default PublicNavbar;
