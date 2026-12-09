import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { cmsService } from '../services';
import { useAuth } from './AuthContext';
import { DEFAULT_GLOBAL_SITE_CONFIG } from '../data/public/cmsDefaults';

const CmsContext = createContext(null);

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const deepMerge = (base = {}, override = {}) => {
  const out = { ...base };
  for (const [k, v] of Object.entries(override || {})) {
    if (isPlainObject(v) && isPlainObject(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
};

export const CmsProvider = ({ children }) => {
  const { loading: authLoading } = useAuth();
  const [cmsState, setCmsState] = useState({
    siteConfig: DEFAULT_GLOBAL_SITE_CONFIG,
    contentByType: {
      experience: [],
      offer: [],
      facility: [],
      testimonial: [],
      banner: [],
      gallery_plate: [],
      info_block: [],
    },
    previewMode: false,
    loaded: false,
  });

  const isPreviewRequested = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('cmsPreview') === '1';
    } catch {
      return false;
    }
  }, []);

  const refreshCms = useCallback(async () => {
    if (isPreviewRequested && authLoading) return;
    try {
      const res = await cmsService.getPublicSite(
        isPreviewRequested ? { preview: 'draft' } : {}
      );
      if (!res) return;
      setCmsState({
        siteConfig: deepMerge(DEFAULT_GLOBAL_SITE_CONFIG, res.siteConfig || {}),
        contentByType: res.contentByType || {
          experience: [],
          offer: [],
          facility: [],
          testimonial: [],
          banner: [],
          gallery_plate: [],
          info_block: [],
        },
        previewMode: Boolean(res.previewMode),
        loaded: true,
      });
    } catch {
      setCmsState((prev) => ({ ...prev, loaded: true }));
    }
  }, [isPreviewRequested, authLoading]);

  useEffect(() => {
    refreshCms();
  }, [refreshCms]);

  const amenityCatalog = useMemo(() => {
    const raw =
      cmsState.siteConfig?.amenityCatalog?.length > 0
        ? cmsState.siteConfig.amenityCatalog
        : DEFAULT_GLOBAL_SITE_CONFIG.amenityCatalog;
    return raw.filter((item) => item.isVisible !== false).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  }, [cmsState.siteConfig?.amenityCatalog]);

  const amenityMap = useMemo(
    () => Object.fromEntries(amenityCatalog.map((item) => [item.key, item])),
    [amenityCatalog]
  );

  const filterableAmenities = useMemo(
    () => amenityCatalog.filter((item) => item.isFilterable),
    [amenityCatalog]
  );

  const getAmenityMeta = useCallback(
    (key) => amenityMap[key] || { key, label: key, category: 'Amenities', iconKey: 'check' },
    [amenityMap]
  );

  const getSection = useCallback(
    (idOrType) =>
      (cmsState.siteConfig?.sections || []).find(
        (s) => s.id === idOrType || s.type === idOrType
      ) || null,
    [cmsState.siteConfig?.sections]
  );

  const value = useMemo(
    () => ({
      ...cmsState,
      isPreviewRequested,
      amenityCatalog,
      amenityMap,
      filterableAmenities,
      getAmenityMeta,
      getSection,
      refreshCms,
    }),
    [
      cmsState,
      isPreviewRequested,
      amenityCatalog,
      amenityMap,
      filterableAmenities,
      getAmenityMeta,
      getSection,
      refreshCms,
    ]
  );

  return <CmsContext.Provider value={value}>{children}</CmsContext.Provider>;
};

export const useCmsContext = () => {
  const ctx = useContext(CmsContext);
  if (!ctx) {
    return {
      siteConfig: DEFAULT_GLOBAL_SITE_CONFIG,
      contentByType: {
        experience: [],
        offer: [],
        facility: [],
        testimonial: [],
        banner: [],
        gallery_plate: [],
        info_block: [],
      },
      previewMode: false,
      loaded: true,
      amenityCatalog: DEFAULT_GLOBAL_SITE_CONFIG.amenityCatalog,
      amenityMap: Object.fromEntries(
        DEFAULT_GLOBAL_SITE_CONFIG.amenityCatalog.map((i) => [i.key, i])
      ),
      filterableAmenities: DEFAULT_GLOBAL_SITE_CONFIG.amenityCatalog.filter(
        (i) => i.isFilterable
      ),
      getAmenityMeta: (key) => ({ key, label: key, category: 'Amenities', iconKey: 'check' }),
      getSection: (idOrType) =>
        DEFAULT_GLOBAL_SITE_CONFIG.sections.find(
          (s) => s.id === idOrType || s.type === idOrType
        ) || null,
      refreshCms: async () => {},
    };
  }
  return ctx;
};

export default CmsContext;
