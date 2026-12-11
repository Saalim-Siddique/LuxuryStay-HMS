import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { settingsService } from '../services';

export const DEFAULT_BRAND_SETTINGS = {
  brandName: 'LuxuryStay Hospitality',
  supportEmail: 'concierge@luxurystay.com',
  supportPhone: null,
  supportAddress: {
    street: '',
    city: '',
    state: '',
    postalCode: '',
    country: '',
  },
};

export const formatBrandAddress = (address = {}) =>
  [address?.street, address?.city, address?.state, address?.postalCode, address?.country]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ');

export const getBrandMonogram = (brandName = '') => {
  const clean = String(brandName || '').trim();
  if (!clean) return 'LS';
  if (/^luxurystay\b/i.test(clean)) return 'LS';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
};

const normalizeBrand = (raw = {}) => {
  const addr = raw?.supportAddress && typeof raw.supportAddress === 'object' ? raw.supportAddress : {};
  const supportAddress = {
    street: String(addr.street || '').trim(),
    city: String(addr.city || '').trim(),
    state: String(addr.state || '').trim(),
    postalCode: String(addr.postalCode || '').trim(),
    country: String(addr.country || '').trim(),
  };
  const brandName = String(raw?.brandName || '').trim() || DEFAULT_BRAND_SETTINGS.brandName;
  const isConfigured = Boolean(raw?.id || raw?._id || raw?.isConfigured);
  return {
    brandName,
    monogram: getBrandMonogram(brandName),
    supportEmail: String(raw?.supportEmail || '').trim() || DEFAULT_BRAND_SETTINGS.supportEmail,
    supportPhone: String(raw?.supportPhone || '').trim() || null,
    supportAddress,
    supportAddressText: formatBrandAddress(supportAddress),
    isConfigured,
  };
};

const BrandContext = createContext(null);

export const BrandProvider = ({ children }) => {
  const [brand, setBrand] = useState(() => normalizeBrand(DEFAULT_BRAND_SETTINGS));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refreshBrand = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const saved = await settingsService.getPublicBrand();
      if (saved && typeof saved === 'object') {
        setBrand(normalizeBrand(saved));
      }
    } catch (err) {
      // Safe defaults remain visible when the settings endpoint is unavailable.
      setError(err?.message || 'Unable to load brand settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  const syncBrand = useCallback((updated) => {
    if (!updated || typeof updated !== 'object') return;
    setBrand(normalizeBrand(updated));
    setError(null);
  }, []);

  useEffect(() => {
    refreshBrand();
  }, [refreshBrand]);

  const value = useMemo(
    () => ({
      brand,
      supportAddressText: brand.supportAddressText,
      loading,
      error,
      refreshBrand,
      syncBrand,
    }),
    [brand, loading, error, refreshBrand, syncBrand]
  );

  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
};

export const useBrand = () => {
  const context = useContext(BrandContext);
  if (!context) throw new Error('useBrand must be used within BrandProvider');
  return context;
};
