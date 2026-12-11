import { useEffect } from 'react';
import { useBrand } from '../../context/BrandContext';
import { getImageUrl } from '../../utils/publicHelpers';
import { STATIC_SITE_CONFIG } from '../../data/public/siteContent';

const setMetaTag = (attr, key, content) => {
  if (!content) return;
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
};

/**
 * SeoHead – Applies metadata for the active public or workspace page using centralized brand settings.
 */
const SeoHead = ({ title = '', description = '', ogImage = '' }) => {
  const { brand } = useBrand();

  useEffect(() => {
    const seo = STATIC_SITE_CONFIG.seo;
    const brandName = brand?.brandName || STATIC_SITE_CONFIG.brand.name;
    const finalTitle = title || `${brandName} — Hotels & Resorts`;
    const finalDesc = description || seo.defaultDescription;
    const finalImage = getImageUrl(ogImage);

    document.title = finalTitle;
    if (finalDesc) {
      setMetaTag('name', 'description', finalDesc);
      setMetaTag('property', 'og:description', finalDesc);
    }
    setMetaTag('property', 'og:title', finalTitle);
    if (finalImage) {
      setMetaTag('property', 'og:image', finalImage);
    } else {
      document.querySelector('meta[property="og:image"]')?.remove();
    }

    const faviconUrl = STATIC_SITE_CONFIG.brand.faviconUrl;
    if (faviconUrl) {
      const iconLink = document.querySelector('link[rel="icon"]');
      if (iconLink) iconLink.setAttribute('href', faviconUrl);
    }
  }, [brand?.brandName, title, description, ogImage]);

  return null;
};

export default SeoHead;
