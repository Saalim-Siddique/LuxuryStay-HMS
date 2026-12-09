import { useEffect } from 'react';
import useCms from '../../hooks/useCms';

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
 * SeoHead – Dynamically updates document.title, meta description, OpenGraph tags, and favicon from CMS.
 */
const SeoHead = ({ title = '', description = '', ogImage = '' }) => {
  const { siteConfig } = useCms();

  useEffect(() => {
    const seo = siteConfig?.seo || {};
    const finalTitle = title || seo.defaultTitle || 'LuxuryStay — Hotels & Resorts';
    const finalDesc = description || seo.defaultDescription || '';
    const finalImage = ogImage || seo.ogImage || '';

    document.title = finalTitle;
    if (finalDesc) {
      setMetaTag('name', 'description', finalDesc);
      setMetaTag('property', 'og:description', finalDesc);
    }
    setMetaTag('property', 'og:title', finalTitle);
    if (finalImage) {
      setMetaTag('property', 'og:image', finalImage);
    }

    const faviconUrl = siteConfig?.brand?.faviconUrl;
    if (faviconUrl) {
      const iconLink = document.querySelector('link[rel="icon"]');
      if (iconLink) iconLink.setAttribute('href', faviconUrl);
    }
  }, [title, description, ogImage, siteConfig]);

  return null;
};

export default SeoHead;
