import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import '../../styles/public.css';
import useCms from '../../hooks/useCms';
import PublicNavbar from './PublicNavbar';
import PublicFooter from './PublicFooter';

/**
 * PublicLayout – Shared public shell handling scoped CSS, draft preview banner, and hash scrolling.
 */
const PublicLayout = ({ children, previewBanner = false }) => {
  const { pathname, hash } = useLocation();
  const { previewMode } = useCms();

  useEffect(() => {
    if (hash) {
      const targetId = hash.replace('#', '');
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return (
    <div className="ls-public-shell">
      <a href="#main-content" className="visually-hidden-focusable p-3 bg-navy text-white">
        Skip to main content
      </a>

      {(previewMode || previewBanner) && (
        <div
          role="status"
          className="text-center py-2 px-3 small fw-semibold"
          style={{
            backgroundColor: '#C8A45D',
            color: '#101B2D',
            letterSpacing: '0.02em',
          }}
        >
          Draft Preview Mode — You are viewing unpublished CMS changes. Public visitors still see the published version.
        </div>
      )}

      <PublicNavbar />

      <main id="main-content" className="ls-public-main">
        {children}
      </main>

      <PublicFooter />
    </div>
  );
};

export default PublicLayout;

