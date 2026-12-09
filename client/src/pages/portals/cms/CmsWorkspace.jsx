import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  FiArrowDown,
  FiArrowUp,
  FiCheckCircle,
  FiExternalLink,
  FiEye,
  FiImage,
  FiPlus,
  FiRotateCcw,
  FiSave,
  FiStar,
  FiTrash2,
} from 'react-icons/fi';
import { Badge, Button, Card, LoadingSpinner } from '../../../components';
import {
  CmsContentItemManager,
  ImageGalleryManager,
  MediaLibraryModal,
  MediaPickerField,
  SectionOrderManager,
} from '../../../components/cms';
import {
  cmsService,
  feedbackService,
  hotelService,
  roomTypeService,
  serviceCatalogService,
} from '../../../services';
import { ROLES } from '../../../utils/constants';

const GLOBAL_TABS = [
  { id: 'brand', label: 'Brand, Nav & Footer' },
  { id: 'sections', label: 'Homepage Sections' },
  { id: 'seo', label: 'SEO, Page Copy & Amenities' },
  { id: 'items', label: 'Global Content Studio' },
  { id: 'media', label: 'Global Media Library' },
];

const HOTEL_TABS = [
  { id: 'hotel-sections', label: 'Page Layout & SEO' },
  { id: 'hotel-profile', label: 'Hotel Copy & Gallery' },
  { id: 'rooms', label: 'Rooms & Suites Media' },
  { id: 'services', label: 'Dining, Spa & Services' },
  { id: 'hotel-items', label: 'Offers, Experiences & Reviews' },
  { id: 'hotel-media', label: 'Hotel Media Library' },
];

const normalizeToMediaObjects = (record) => {
  if (Array.isArray(record?.media) && record.media.length > 0) {
    return record.media;
  }
  const urls = Array.isArray(record?.images) ? record.images : [];
  if (urls.length > 0) {
    return urls.map((url, idx) => ({
      url,
      alt: record?.name || '',
      caption: '',
      isPrimary: record?.coverImage ? url === record.coverImage : idx === 0,
      order: idx,
    }));
  }
  if (record?.coverImage) {
    return [
      {
        url: record.coverImage,
        alt: record?.name || '',
        caption: '',
        isPrimary: true,
        order: 0,
      },
    ];
  }
  return [];
};

/**
 * CmsWorkspace – Complete multi-hotel CMS dashboard for Super Admin & Hotel Admin.
 */
const CmsWorkspace = ({ user, hotelsList = [], currentHotelId = '' }) => {
  const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;

  const [scopeMode, setScopeMode] = useState(isSuperAdmin ? 'global' : 'hotel');
  const [activeHotelId, setActiveHotelId] = useState(() => {
    if (!isSuperAdmin) return currentHotelId || user?.hotelIds?.[0] || '';
    return currentHotelId || hotelsList[0]?.id || hotelsList[0]?._id || '';
  });

  useEffect(() => {
    if (!isSuperAdmin) {
      setScopeMode('hotel');
      setActiveHotelId(currentHotelId || user?.hotelIds?.[0] || '');
    } else if (!activeHotelId && hotelsList.length > 0) {
      setActiveHotelId(currentHotelId || hotelsList[0]?.id || hotelsList[0]?._id || '');
    }
  }, [isSuperAdmin, currentHotelId, hotelsList, user?.hotelIds, activeHotelId]);

  const [globalTab, setGlobalTab] = useState('brand');
  const [hotelTab, setHotelTab] = useState('hotel-sections');

  // Config state (Global or Hotel)
  const [configDoc, setConfigDoc] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // Hotel entities state
  const [hotelDetail, setHotelDetail] = useState(null);
  const [hotelSaving, setHotelSaving] = useState(false);
  const [roomTypes, setRoomTypes] = useState([]);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [roomDraft, setRoomDraft] = useState(null);
  const [roomSaving, setRoomSaving] = useState(false);
  const [services, setServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [serviceDraft, setServiceDraft] = useState(null);
  const [serviceSaving, setServiceSaving] = useState(false);
  const [reviews, setReviews] = useState([]);
  const [loadingHotelEntities, setLoadingHotelEntities] = useState(false);

  const [mediaModalOpen, setMediaModalOpen] = useState(false);

  const activeHotel = useMemo(
    () => hotelsList.find((h) => String(h.id || h._id) === String(activeHotelId)) || null,
    [hotelsList, activeHotelId]
  );

  // Load Config (Global or Hotel)
  const loadConfig = useCallback(async () => {
    if (scopeMode === 'global' && !isSuperAdmin) return;
    if (scopeMode === 'hotel' && !activeHotelId) return;

    setLoadingConfig(true);
    try {
      const cfg =
        scopeMode === 'global'
          ? await cmsService.getGlobalConfig()
          : await cmsService.getHotelConfig(activeHotelId);
      setConfigDoc(cfg);
      setDraft(cfg?.draftData || {});
    } catch (err) {
      toast.error(err?.message || 'Unable to load CMS configuration.');
    } finally {
      setLoadingConfig(false);
    }
  }, [scopeMode, isSuperAdmin, activeHotelId]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Load Hotel Business Models for Hotel CMS editing
  const loadHotelEntities = useCallback(async () => {
    if (scopeMode !== 'hotel' || !activeHotelId) return;
    setLoadingHotelEntities(true);
    try {
      const [h, rtRes, svcRes, fbRes] = await Promise.all([
        hotelService.getOne(activeHotelId),
        roomTypeService.getAll({ hotelId: activeHotelId, limit: 100 }),
        serviceCatalogService.getAll({ hotelId: activeHotelId, limit: 100 }),
        feedbackService.getAll({ hotelId: activeHotelId, limit: 20 }).catch(() => ({ items: [] })),
      ]);
      if (h) {
        setHotelDetail({
          ...h,
          media: normalizeToMediaObjects(h),
          highlightsText: (h.highlights || []).join('\n'),
        });
      }
      const rts = rtRes.items || [];
      setRoomTypes(rts);
      if (rts.length > 0) {
        setSelectedRoomId((prevId) => {
          const currentRt = rts.find((r) => String(r.id) === String(prevId)) || rts[0];
          setRoomDraft({
            ...currentRt,
            media: normalizeToMediaObjects(currentRt),
          });
          return currentRt.id;
        });
      } else {
        setSelectedRoomId('');
        setRoomDraft(null);
      }

      const svcs = svcRes.items || [];
      setServices(svcs);
      if (svcs.length > 0) {
        setSelectedServiceId((prevId) => {
          const currentSvc = svcs.find((s) => String(s.id) === String(prevId)) || svcs[0];
          setServiceDraft({ ...currentSvc });
          return currentSvc.id;
        });
      } else {
        setSelectedServiceId('');
        setServiceDraft(null);
      }

      setReviews(fbRes.items || []);
    } catch (err) {
      toast.error(err?.message || 'Unable to load hotel content.');
    } finally {
      setLoadingHotelEntities(false);
    }
  }, [scopeMode, activeHotelId]);

  useEffect(() => {
    loadHotelEntities();
  }, [loadHotelEntities]);

  // Config Actions
  const handleSaveDraft = async () => {
    if (!draft) return;
    setSavingConfig(true);
    try {
      const updated =
        scopeMode === 'global'
          ? await cmsService.saveGlobalDraft(draft)
          : await cmsService.saveHotelDraft(activeHotelId, draft);
      setConfigDoc(updated);
      setDraft(updated?.draftData || draft);
      toast.success('Draft saved. Preview or publish when ready.');
    } catch (err) {
      toast.error(err?.message || 'Could not save draft.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handlePublish = async () => {
    setSavingConfig(true);
    try {
      // Save latest unsaved draft edits before publishing
      if (draft) {
        if (scopeMode === 'global') await cmsService.saveGlobalDraft(draft);
        else await cmsService.saveHotelDraft(activeHotelId, draft);
      }
      const updated =
        scopeMode === 'global'
          ? await cmsService.publishGlobal()
          : await cmsService.publishHotel(activeHotelId);
      setConfigDoc(updated);
      setDraft(updated?.draftData || draft);
      toast.success('Changes published to the live website.');
    } catch (err) {
      toast.error(err?.message || 'Could not publish changes.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleUnpublish = async () => {
    setSavingConfig(true);
    try {
      const updated =
        scopeMode === 'global'
          ? await cmsService.unpublishGlobal()
          : await cmsService.unpublishHotel(activeHotelId);
      setConfigDoc(updated);
      toast.success('Unpublished. Public site will use default fallbacks.');
    } catch (err) {
      toast.error(err?.message || 'Could not unpublish.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDiscardDraft = async () => {
    if (scopeMode !== 'global') return;
    setSavingConfig(true);
    try {
      const updated = await cmsService.discardGlobalDraft();
      setConfigDoc(updated);
      setDraft(updated?.draftData || {});
      toast.success('Draft reverted to last published version.');
    } catch (err) {
      toast.error(err?.message || 'Could not discard draft.');
    } finally {
      setSavingConfig(false);
    }
  };

  const previewUrl =
    scopeMode === 'global'
      ? '/?cmsPreview=1'
      : activeHotel?.slug
      ? `/hotels/${activeHotel.slug}?cmsPreview=1`
      : '/';

  // Draft nested helpers
  const patchDraft = (sectionKey, patch) => {
    setDraft((prev) => ({
      ...(prev || {}),
      [sectionKey]: {
        ...(prev?.[sectionKey] || {}),
        ...patch,
      },
    }));
  };

  // Nav & Footer List Helpers
  const updateNavItem = (idx, patch) => {
    const items = [...(draft?.navigation?.items || [])];
    items[idx] = { ...items[idx], ...patch };
    patchDraft('navigation', { items });
  };

  const moveNavItem = (idx, delta) => {
    const items = [...(draft?.navigation?.items || [])];
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    const [moved] = items.splice(idx, 1);
    items.splice(nextIdx, 0, moved);
    patchDraft('navigation', {
      items: items.map((it, i) => ({ ...it, order: i })),
    });
  };

  const addNavItem = () => {
    const items = [...(draft?.navigation?.items || [])];
    items.push({
      id: `nav-${Date.now()}`,
      label: 'New Link',
      to: '/hotels',
      type: 'route',
      isVisible: true,
      order: items.length,
    });
    patchDraft('navigation', { items });
  };

  const removeNavItem = (idx) => {
    const items = (draft?.navigation?.items || []).filter((_, i) => i !== idx);
    patchDraft('navigation', {
      items: items.map((it, i) => ({ ...it, order: i })),
    });
  };

  // Save Hotel Profile & Gallery
  const handleSaveHotelProfile = async (e) => {
    e.preventDefault();
    if (!hotelDetail || !activeHotelId) return;
    setHotelSaving(true);
    try {
      const highlights = String(hotelDetail.highlightsText || '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const updated = await hotelService.update(activeHotelId, {
        name: hotelDetail.name,
        slug: hotelDetail.slug,
        tagline: hotelDetail.tagline,
        propertyType: hotelDetail.propertyType,
        region: hotelDetail.region,
        description: hotelDetail.description,
        editorialStory: hotelDetail.editorialStory,
        highlights,
        policies: hotelDetail.policies,
        amenities: hotelDetail.amenities,
        isFeatured: Boolean(hotelDetail.isFeatured),
        displayOrder: Number(hotelDetail.displayOrder || 0),
        seo: hotelDetail.seo,
        media: hotelDetail.media,
        phone: hotelDetail.phone,
        email: hotelDetail.email,
      });

      setHotelDetail({
        ...updated,
        media: normalizeToMediaObjects(updated),
        highlightsText: (updated.highlights || []).join('\n'),
      });
      toast.success('Hotel content and gallery saved.');
    } catch (err) {
      toast.error(err?.message || 'Could not save hotel content.');
    } finally {
      setHotelSaving(false);
    }
  };

  // Save Room Type Content & Gallery
  const handleSaveRoomType = async (e) => {
    e.preventDefault();
    if (!roomDraft) return;
    setRoomSaving(true);
    try {
      const updated = await roomTypeService.update(roomDraft.id, {
        name: roomDraft.name,
        slug: roomDraft.slug,
        category: roomDraft.category,
        tagline: roomDraft.tagline,
        description: roomDraft.description,
        view: roomDraft.view,
        floorRange: roomDraft.floorRange,
        bedConfiguration: roomDraft.bedConfiguration,
        size: roomDraft.size ? Number(roomDraft.size) : null,
        isFeatured: Boolean(roomDraft.isFeatured),
        displayOrder: Number(roomDraft.displayOrder || 0),
        seo: roomDraft.seo,
        media: roomDraft.media,
      });
      setRoomTypes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setRoomDraft({ ...updated, media: normalizeToMediaObjects(updated) });
      toast.success('Room type content and gallery updated.');
    } catch (err) {
      toast.error(err?.message || 'Could not save room type.');
    } finally {
      setRoomSaving(false);
    }
  };

  // Save Service Public Showcase
  const handleSaveService = async (e) => {
    e.preventDefault();
    if (!serviceDraft) return;
    setServiceSaving(true);
    try {
      const updated = await serviceCatalogService.update(serviceDraft.id, {
        name: serviceDraft.name,
        subtitle: serviceDraft.subtitle,
        location: serviceDraft.location,
        description: serviceDraft.description,
        availabilityHours: serviceDraft.availabilityHours,
        showOnPublicWebsite: Boolean(serviceDraft.showOnPublicWebsite),
        displayOrder: Number(serviceDraft.displayOrder || 0),
        media: serviceDraft.media,
        image: serviceDraft.media?.url || serviceDraft.image || null,
      });
      setServices((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setServiceDraft({ ...updated });
      toast.success('Service showcase updated.');
    } catch (err) {
      toast.error(err?.message || 'Could not save service.');
    } finally {
      setServiceSaving(false);
    }
  };

  const handleToggleReviewFeature = async (rev) => {
    try {
      const updated = await feedbackService.setFeatured(rev.id, !rev.isFeatured);
      setReviews((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      toast.success(updated.isFeatured ? 'Review featured on hotel page.' : 'Removed from featured reviews.');
    } catch (err) {
      toast.error(err?.message || 'Could not update review.');
    }
  };

  return (
    <div className="d-grid gap-3">
      {/* Top Scope & Publish Control Bar */}
      <Card>
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div className="d-flex flex-wrap align-items-center gap-2">
            {isSuperAdmin && (
              <div className="cms-pill-tabs">
                <button
                  type="button"
                  className={`cms-pill-tab ${scopeMode === 'global' ? 'is-active' : ''}`}
                  onClick={() => setScopeMode('global')}
                >
                  Global Website
                </button>
                <button
                  type="button"
                  className={`cms-pill-tab ${scopeMode === 'hotel' ? 'is-active' : ''}`}
                  onClick={() => setScopeMode('hotel')}
                >
                  Hotel Content ({hotelsList.length})
                </button>
              </div>
            )}

            {scopeMode === 'hotel' && (
              <select
                className="form-select form-select-sm"
                style={{ width: 'auto', minWidth: '220px' }}
                value={activeHotelId}
                onChange={(e) => setActiveHotelId(e.target.value)}
                disabled={!isSuperAdmin && hotelsList.length <= 1}
                aria-label="Select hotel to manage"
              >
                {hotelsList.map((h) => (
                  <option key={h.id || h._id} value={h.id || h._id}>
                    {h.name} {h.address?.city ? `· ${h.address.city}` : ''}
                  </option>
                ))}
              </select>
            )}

            {configDoc && (
              <div className="d-flex align-items-center gap-2 ms-1">
                <Badge
                  variant={configDoc.status === 'published' ? 'success' : 'warning'}
                  size="sm"
                >
                  {configDoc.status === 'published' ? 'Live Published' : 'Unpublished Draft'}
                </Badge>
                {configDoc.hasUnpublishedChanges && (
                  <Badge variant="warning" size="sm">
                    Unsaved / Draft Changes
                  </Badge>
                )}
              </div>
            )}
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="ls-btn ls-btn--outline ls-btn--sm"
            >
              <FiEye size={14} />
              <span>Preview Draft</span>
              <FiExternalLink size={12} />
            </a>

            <Button
              type="button"
              size="sm"
              variant="outline"
              leftIcon={<FiSave />}
              loading={savingConfig}
              onClick={handleSaveDraft}
            >
              Save Draft
            </Button>

            <Button
              type="button"
              size="sm"
              variant="primary"
              leftIcon={<FiCheckCircle />}
              loading={savingConfig}
              onClick={handlePublish}
            >
              Publish Live
            </Button>

            {configDoc?.status === 'published' && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={savingConfig}
                onClick={handleUnpublish}
              >
                Unpublish
              </Button>
            )}

            {scopeMode === 'global' && configDoc?.hasUnpublishedChanges && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                leftIcon={<FiRotateCcw />}
                loading={savingConfig}
                onClick={handleDiscardDraft}
              >
                Discard Draft
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Main Tab Bar */}
      <div className="cms-main-tabs">
        {(scopeMode === 'global' ? GLOBAL_TABS : HOTEL_TABS).map((tab) => {
          const current = scopeMode === 'global' ? globalTab : hotelTab;
          return (
            <button
              key={tab.id}
              type="button"
              className={`cms-main-tab ${current === tab.id ? 'is-active' : ''}`}
              onClick={() =>
                scopeMode === 'global' ? setGlobalTab(tab.id) : setHotelTab(tab.id)
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ── GLOBAL TABS (Super Admin ONLY) ──────────────────────────────────── */}
      {scopeMode === 'global' && isSuperAdmin && (
        <>
          {loadingConfig || !draft ? (
            <Card>
              <LoadingSpinner size="md" showLabel label="Loading global CMS…" />
            </Card>
          ) : (
            <>
              {globalTab === 'brand' && (
                <div className="d-grid gap-3">
                  <Card title="Brand Identity" subtitle="Logo, name, subtitle, and footer brand copy.">
                    <div className="row g-3">
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Brand Name
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.brand?.name || ''}
                            onChange={(e) => patchDraft('brand', { name: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Brand Subtitle
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.brand?.subtitle || ''}
                            onChange={(e) => patchDraft('brand', { subtitle: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Monogram (2–3 letters)
                          <input
                            type="text"
                            maxLength={4}
                            className="form-control form-control-sm mt-1"
                            value={draft.brand?.monogram || ''}
                            onChange={(e) => patchDraft('brand', { monogram: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="col-12">
                        <label className="small fw-semibold d-block">
                          Footer Tagline
                          <textarea
                            rows={2}
                            className="form-control form-control-sm mt-1"
                            value={draft.brand?.footerTagline || ''}
                            onChange={(e) =>
                              patchDraft('brand', { footerTagline: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Copyright Text
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.brand?.copyrightText || ''}
                            onChange={(e) =>
                              patchDraft('brand', { copyrightText: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-12">
                        <MediaPickerField
                          label="Custom Brand Logo Image (Optional — replaces monogram if set)"
                          value={
                            draft.brand?.logoImage
                              ? { url: draft.brand.logoImage, alt: draft.brand.name }
                              : null
                          }
                          onChange={(picked) =>
                            patchDraft('brand', { logoImage: picked?.url || '' })
                          }
                          scope="global"
                          defaultTag="hero"
                          showCaption={false}
                        />
                      </div>
                    </div>
                  </Card>

                  <Card
                    title="Header Navigation Links"
                    subtitle="Edit labels, destination URLs, visibility, and order of top navigation links."
                  >
                    <div className="d-flex justify-content-end mb-2">
                      <Button type="button" size="sm" variant="outline" leftIcon={<FiPlus />} onClick={addNavItem}>
                        Add Navigation Link
                      </Button>
                    </div>
                    <div className="d-grid gap-2 mb-3">
                      {(draft.navigation?.items || []).map((nav, idx) => (
                        <div key={nav.id || idx} className="p-2 border rounded bg-light">
                          <div className="row g-2 align-items-center">
                            <div className="col-md-3">
                              <input
                                type="text"
                                className="form-control form-control-sm"
                                value={nav.label || ''}
                                onChange={(e) => updateNavItem(idx, { label: e.target.value })}
                                placeholder="Label"
                              />
                            </div>
                            <div className="col-md-3">
                              <input
                                type="text"
                                className="form-control form-control-sm"
                                value={nav.to || ''}
                                onChange={(e) => updateNavItem(idx, { to: e.target.value })}
                                placeholder="/hotels or /#about"
                              />
                            </div>
                            <div className="col-md-2">
                              <select
                                className="form-select form-select-sm"
                                value={nav.type || 'route'}
                                onChange={(e) => updateNavItem(idx, { type: e.target.value })}
                              >
                                <option value="route">Page Route</option>
                                <option value="hash">Section Anchor</option>
                              </select>
                            </div>
                            <div className="col-md-2">
                              <label className="small d-flex align-items-center gap-1">
                                <input
                                  type="checkbox"
                                  checked={nav.isVisible !== false}
                                  onChange={(e) =>
                                    updateNavItem(idx, { isVisible: e.target.checked })
                                  }
                                />
                                Visible
                              </label>
                            </div>
                            <div className="col-md-2 d-flex justify-content-end gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={idx === 0}
                                onClick={() => moveNavItem(idx, -1)}
                              >
                                <FiArrowUp size={14} />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={idx === (draft.navigation?.items?.length || 1) - 1}
                                onClick={() => moveNavItem(idx, 1)}
                              >
                                <FiArrowDown size={14} />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => removeNavItem(idx)}
                              >
                                <FiTrash2 size={14} />
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="row g-3 pt-2 border-top">
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Primary Header CTA Label
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.navigation?.primaryCtaLabel || ''}
                            onChange={(e) =>
                              patchDraft('navigation', { primaryCtaLabel: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Sign-In Link Label
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.navigation?.portalSignInLabel || ''}
                            onChange={(e) =>
                              patchDraft('navigation', { portalSignInLabel: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Logged-In Portal Label
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.navigation?.portalLoggedInLabel || ''}
                            onChange={(e) =>
                              patchDraft('navigation', { portalLoggedInLabel: e.target.value })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  </Card>

                  <Card title="Footer Text & Contact Details" subtitle="Update footer headings, links, phone, email, and address.">
                    <div className="row g-3">
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Hotels Column Heading
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.footer?.collectionHeading || ''}
                            onChange={(e) =>
                              patchDraft('footer', { collectionHeading: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Quick Links Heading
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.footer?.reservationsHeading || ''}
                            onChange={(e) =>
                              patchDraft('footer', { reservationsHeading: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Contact Column Heading
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.footer?.conciergeHeading || ''}
                            onChange={(e) =>
                              patchDraft('footer', { conciergeHeading: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Address
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.footer?.concierge?.address || ''}
                            onChange={(e) =>
                              patchDraft('footer', {
                                concierge: {
                                  ...(draft.footer?.concierge || {}),
                                  address: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-3">
                        <label className="small fw-semibold d-block">
                          Phone
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.footer?.concierge?.phone || ''}
                            onChange={(e) =>
                              patchDraft('footer', {
                                concierge: {
                                  ...(draft.footer?.concierge || {}),
                                  phone: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-3">
                        <label className="small fw-semibold d-block">
                          Email
                          <input
                            type="email"
                            className="form-control form-control-sm mt-1"
                            value={draft.footer?.concierge?.email || ''}
                            onChange={(e) =>
                              patchDraft('footer', {
                                concierge: {
                                  ...(draft.footer?.concierge || {}),
                                  email: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-12">
                        <label className="small fw-semibold d-block">
                          Support Hours Note
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.footer?.concierge?.hoursNote || ''}
                            onChange={(e) =>
                              patchDraft('footer', {
                                concierge: {
                                  ...(draft.footer?.concierge || {}),
                                  hoursNote: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  </Card>
                </div>
              )}

              {globalTab === 'sections' && (
                <Card
                  title="Homepage Section Order, Visibility & Content"
                  subtitle="Show or hide sections, reorder them on the homepage, and edit headings, buttons, and images."
                >
                  <SectionOrderManager
                    sections={draft.sections || []}
                    onChange={(nextSections) =>
                      setDraft((prev) => ({ ...prev, sections: nextSections }))
                    }
                    scope="global"
                  />
                </Card>
              )}

              {globalTab === 'seo' && (
                <div className="d-grid gap-3">
                  <Card title="SEO Titles & Meta Descriptions" subtitle="Manage browser titles and search descriptions for each public page.">
                    <div className="row g-3">
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Home Page SEO Title
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.seo?.pages?.home?.title || ''}
                            onChange={(e) =>
                              patchDraft('seo', {
                                pages: {
                                  ...(draft.seo?.pages || {}),
                                  home: {
                                    ...(draft.seo?.pages?.home || {}),
                                    title: e.target.value,
                                  },
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Home Page SEO Description
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.seo?.pages?.home?.description || ''}
                            onChange={(e) =>
                              patchDraft('seo', {
                                pages: {
                                  ...(draft.seo?.pages || {}),
                                  home: {
                                    ...(draft.seo?.pages?.home || {}),
                                    description: e.target.value,
                                  },
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Hotels Directory SEO Title
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.seo?.pages?.hotels?.title || ''}
                            onChange={(e) =>
                              patchDraft('seo', {
                                pages: {
                                  ...(draft.seo?.pages || {}),
                                  hotels: {
                                    ...(draft.seo?.pages?.hotels || {}),
                                    title: e.target.value,
                                  },
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Hotels Directory SEO Description
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.seo?.pages?.hotels?.description || ''}
                            onChange={(e) =>
                              patchDraft('seo', {
                                pages: {
                                  ...(draft.seo?.pages || {}),
                                  hotels: {
                                    ...(draft.seo?.pages?.hotels || {}),
                                    description: e.target.value,
                                  },
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Booking Page SEO Title
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.seo?.pages?.booking?.title || ''}
                            onChange={(e) =>
                              patchDraft('seo', {
                                pages: {
                                  ...(draft.seo?.pages || {}),
                                  booking: {
                                    ...(draft.seo?.pages?.booking || {}),
                                    title: e.target.value,
                                  },
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Booking Page SEO Description
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.seo?.pages?.booking?.description || ''}
                            onChange={(e) =>
                              patchDraft('seo', {
                                pages: {
                                  ...(draft.seo?.pages || {}),
                                  booking: {
                                    ...(draft.seo?.pages?.booking || {}),
                                    description: e.target.value,
                                  },
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  </Card>

                  <Card title="Hotels Directory, Booking & Search Bar Text" subtitle="Edit headings and descriptions across directory, search, and reservation pages.">
                    <div className="row g-3">
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Directory Eyebrow
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.pageCopy?.hotelsPage?.eyebrow || ''}
                            onChange={(e) =>
                              patchDraft('pageCopy', {
                                hotelsPage: {
                                  ...(draft.pageCopy?.hotelsPage || {}),
                                  eyebrow: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-8">
                        <label className="small fw-semibold d-block">
                          Directory Heading
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.pageCopy?.hotelsPage?.title || ''}
                            onChange={(e) =>
                              patchDraft('pageCopy', {
                                hotelsPage: {
                                  ...(draft.pageCopy?.hotelsPage || {}),
                                  title: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-12">
                        <label className="small fw-semibold d-block">
                          Directory Description
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.pageCopy?.hotelsPage?.description || ''}
                            onChange={(e) =>
                              patchDraft('pageCopy', {
                                hotelsPage: {
                                  ...(draft.pageCopy?.hotelsPage || {}),
                                  description: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Booking Page Title
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.pageCopy?.bookingPage?.title || ''}
                            onChange={(e) =>
                              patchDraft('pageCopy', {
                                bookingPage: {
                                  ...(draft.pageCopy?.bookingPage || {}),
                                  title: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-8">
                        <label className="small fw-semibold d-block">
                          Booking Page Subtitle
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.pageCopy?.bookingPage?.subtitle || ''}
                            onChange={(e) =>
                              patchDraft('pageCopy', {
                                bookingPage: {
                                  ...(draft.pageCopy?.bookingPage || {}),
                                  subtitle: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Search Placeholder
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.pageCopy?.searchBar?.destinationPlaceholder || ''}
                            onChange={(e) =>
                              patchDraft('pageCopy', {
                                searchBar: {
                                  ...(draft.pageCopy?.searchBar || {}),
                                  destinationPlaceholder: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Hero Search Button Text
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.pageCopy?.searchBar?.heroSubmitLabel || ''}
                            onChange={(e) =>
                              patchDraft('pageCopy', {
                                searchBar: {
                                  ...(draft.pageCopy?.searchBar || {}),
                                  heroSubmitLabel: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  </Card>

                  <Card title="Public Amenity Labels" subtitle="Customize amenity names shown in hotel filters and room details.">
                    <div className="d-grid gap-2">
                      {(draft.amenityCatalog || []).map((am, idx) => (
                        <div key={am.key} className="row g-2 align-items-center border-bottom pb-2">
                          <div className="col-md-3 small text-muted">{am.key}</div>
                          <div className="col-md-4">
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              value={am.label || ''}
                              onChange={(e) => {
                                const list = [...(draft.amenityCatalog || [])];
                                list[idx] = { ...list[idx], label: e.target.value };
                                setDraft((prev) => ({ ...prev, amenityCatalog: list }));
                              }}
                            />
                          </div>
                          <div className="col-md-3">
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              value={am.category || ''}
                              onChange={(e) => {
                                const list = [...(draft.amenityCatalog || [])];
                                list[idx] = { ...list[idx], category: e.target.value };
                                setDraft((prev) => ({ ...prev, amenityCatalog: list }));
                              }}
                            />
                          </div>
                          <div className="col-md-2">
                            <label className="small d-flex align-items-center gap-1">
                              <input
                                type="checkbox"
                                checked={Boolean(am.isFilterable)}
                                onChange={(e) => {
                                  const list = [...(draft.amenityCatalog || [])];
                                  list[idx] = { ...list[idx], isFilterable: e.target.checked };
                                  setDraft((prev) => ({ ...prev, amenityCatalog: list }));
                                }}
                              />
                              Filterable
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                </div>
              )}

              {globalTab === 'items' && (
                <Card
                  title="Global Content Studio"
                  subtitle="Create, edit, publish, unpublish, hide, or reorder Experiences, Facilities, Offers, Testimonials, Banners, and Photo Showcase Plates."
                >
                  <CmsContentItemManager scope="global" hotelsList={hotelsList} />
                </Card>
              )}

              {globalTab === 'media' && (
                <Card title="Global Media Library" subtitle="Upload, preview, replace, and organize global website images.">
                  <Button
                    type="button"
                    variant="primary"
                    leftIcon={<FiImage />}
                    onClick={() => setMediaModalOpen(true)}
                  >
                    Open Global Media Library
                  </Button>
                </Card>
              )}
            </>
          )}
        </>
      )}

      {/* ── HOTEL TABS (Super Admin & Hotel Admin for own hotel) ────────────── */}
      {scopeMode === 'hotel' && (
        <>
          {!activeHotelId ? (
            <Card>
              <p className="text-muted mb-0">No hotel selected or assigned to your account.</p>
            </Card>
          ) : loadingConfig || loadingHotelEntities ? (
            <Card>
              <LoadingSpinner size="md" showLabel label="Loading hotel CMS…" />
            </Card>
          ) : (
            <>
              {hotelTab === 'hotel-sections' && draft && (
                <div className="d-grid gap-3">
                  <Card title="Hotel Page SEO & Banner" subtitle="Customize search metadata and optional page banner text.">
                    <div className="row g-3">
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Hotel SEO Title
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.seo?.title || ''}
                            onChange={(e) => patchDraft('seo', { title: e.target.value })}
                            placeholder={activeHotel?.name || ''}
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Hotel SEO Description
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.seo?.description || ''}
                            onChange={(e) =>
                              patchDraft('seo', { description: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Booking Card Heading
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.sidebar?.title || ''}
                            onChange={(e) => patchDraft('sidebar', { title: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Booking Card Subtitle
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={draft.sidebar?.description || ''}
                            onChange={(e) =>
                              patchDraft('sidebar', { description: e.target.value })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  </Card>

                  <Card title="Hotel Page Sections & Display Order" subtitle="Control which sections appear on this hotel's page and in what order.">
                    <SectionOrderManager
                      sections={draft.sections || []}
                      onChange={(nextSections) =>
                        setDraft((prev) => ({ ...prev, sections: nextSections }))
                      }
                      scope="hotel"
                      hotelId={activeHotelId}
                    />
                  </Card>
                </div>
              )}

              {hotelTab === 'hotel-profile' && hotelDetail && (
                <Card title={`Hotel Content & Gallery · ${hotelDetail.name}`}>
                  <form onSubmit={handleSaveHotelProfile} className="d-grid gap-3">
                    <div className="row g-3">
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Hotel Name
                          <input
                            type="text"
                            required
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.name || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({ ...p, name: e.target.value }))
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-3">
                        <label className="small fw-semibold d-block">
                          Property Type
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.propertyType || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({ ...p, propertyType: e.target.value }))
                            }
                            placeholder="e.g. Boutique Hotel, Resort"
                          />
                        </label>
                      </div>
                      <div className="col-md-3">
                        <label className="small fw-semibold d-block">
                          Region
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.region || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({ ...p, region: e.target.value }))
                            }
                            placeholder="e.g. Europe, Asia"
                          />
                        </label>
                      </div>
                      <div className="col-12">
                        <label className="small fw-semibold d-block">
                          Short Tagline
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.tagline || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({ ...p, tagline: e.target.value }))
                            }
                          />
                        </label>
                      </div>
                      <div className="col-12">
                        <label className="small fw-semibold d-block">
                          Main Description
                          <textarea
                            rows={3}
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.description || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({ ...p, description: e.target.value }))
                            }
                          />
                        </label>
                      </div>
                      <div className="col-12">
                        <label className="small fw-semibold d-block">
                          Hotel Story / About Section
                          <textarea
                            rows={3}
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.editorialStory || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({ ...p, editorialStory: e.target.value }))
                            }
                          />
                        </label>
                      </div>
                      <div className="col-12">
                        <label className="small fw-semibold d-block">
                          Hotel Highlights (one per line)
                          <textarea
                            rows={3}
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.highlightsText || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({ ...p, highlightsText: e.target.value }))
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Cancellation Note
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.policies?.cancellation || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({
                                ...p,
                                policies: { ...(p.policies || {}), cancellation: e.target.value },
                              }))
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Children Policy
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.policies?.children || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({
                                ...p,
                                policies: { ...(p.policies || {}), children: e.target.value },
                              }))
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Pets Policy
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.policies?.pets || ''}
                            onChange={(e) =>
                              setHotelDetail((p) => ({
                                ...p,
                                policies: { ...(p.policies || {}), pets: e.target.value },
                              }))
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Display Order (Homepage & Directory)
                          <input
                            type="number"
                            className="form-control form-control-sm mt-1"
                            value={hotelDetail.displayOrder || 0}
                            onChange={(e) =>
                              setHotelDetail((p) => ({
                                ...p,
                                displayOrder: Number(e.target.value) || 0,
                              }))
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-6 d-flex align-items-end">
                        <label className="small fw-semibold d-flex align-items-center gap-2 pb-1">
                          <input
                            type="checkbox"
                            checked={Boolean(hotelDetail.isFeatured)}
                            onChange={(e) =>
                              setHotelDetail((p) => ({ ...p, isFeatured: e.target.checked }))
                            }
                          />
                          Feature this hotel on the Homepage
                        </label>
                      </div>
                    </div>

                    <ImageGalleryManager
                      label="Hotel Cover & Gallery Photos"
                      images={hotelDetail.media}
                      onChange={(nextMedia) =>
                        setHotelDetail((p) => ({ ...p, media: nextMedia }))
                      }
                      scope="hotel"
                      hotelId={activeHotelId}
                      defaultTag="hotel"
                    />

                    <div>
                      <Button type="submit" variant="primary" loading={hotelSaving}>
                        Save Hotel Content &amp; Gallery
                      </Button>
                    </div>
                  </form>
                </Card>
              )}

              {hotelTab === 'rooms' && (
                <Card title="Room Types Content & Galleries" subtitle="Edit room names, descriptions, views, and room photo galleries.">
                  {roomTypes.length === 0 ? (
                    <p className="text-muted mb-0">No room types created for this hotel yet.</p>
                  ) : (
                    <>
                      <div className="mb-3" style={{ maxWidth: '380px' }}>
                        <label className="small fw-semibold d-block">
                          Select Room Type
                          <select
                            className="form-select form-select-sm mt-1"
                            value={selectedRoomId}
                            onChange={(e) => {
                              const rt = roomTypes.find((r) => r.id === e.target.value);
                              setSelectedRoomId(e.target.value);
                              setRoomDraft(
                                rt ? { ...rt, media: normalizeToMediaObjects(rt) } : null
                              );
                            }}
                          >
                            {roomTypes.map((rt) => (
                              <option key={rt.id} value={rt.id}>
                                {rt.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {roomDraft && (
                        <form onSubmit={handleSaveRoomType} className="d-grid gap-3">
                          <div className="row g-3">
                            <div className="col-md-6">
                              <label className="small fw-semibold d-block">
                                Room Name
                                <input
                                  type="text"
                                  required
                                  className="form-control form-control-sm mt-1"
                                  value={roomDraft.name || ''}
                                  onChange={(e) =>
                                    setRoomDraft((p) => ({ ...p, name: e.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-3">
                              <label className="small fw-semibold d-block">
                                Category
                                <input
                                  type="text"
                                  className="form-control form-control-sm mt-1"
                                  value={roomDraft.category || ''}
                                  onChange={(e) =>
                                    setRoomDraft((p) => ({ ...p, category: e.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-3">
                              <label className="small fw-semibold d-block">
                                View / Aspect
                                <input
                                  type="text"
                                  className="form-control form-control-sm mt-1"
                                  value={roomDraft.view || ''}
                                  onChange={(e) =>
                                    setRoomDraft((p) => ({ ...p, view: e.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-8">
                              <label className="small fw-semibold d-block">
                                Short Tagline
                                <input
                                  type="text"
                                  className="form-control form-control-sm mt-1"
                                  value={roomDraft.tagline || ''}
                                  onChange={(e) =>
                                    setRoomDraft((p) => ({ ...p, tagline: e.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-4">
                              <label className="small fw-semibold d-block">
                                Floor Range
                                <input
                                  type="text"
                                  className="form-control form-control-sm mt-1"
                                  value={roomDraft.floorRange || ''}
                                  onChange={(e) =>
                                    setRoomDraft((p) => ({ ...p, floorRange: e.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-12">
                              <label className="small fw-semibold d-block">
                                Room Description
                                <textarea
                                  rows={3}
                                  className="form-control form-control-sm mt-1"
                                  value={roomDraft.description || ''}
                                  onChange={(e) =>
                                    setRoomDraft((p) => ({ ...p, description: e.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-6">
                              <label className="small fw-semibold d-block">
                                Room SEO Title
                                <input
                                  type="text"
                                  className="form-control form-control-sm mt-1"
                                  value={roomDraft.seo?.title || ''}
                                  onChange={(e) =>
                                    setRoomDraft((p) => ({
                                      ...p,
                                      seo: { ...(p.seo || {}), title: e.target.value },
                                    }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-6">
                              <label className="small fw-semibold d-block">
                                Room SEO Description
                                <input
                                  type="text"
                                  className="form-control form-control-sm mt-1"
                                  value={roomDraft.seo?.description || ''}
                                  onChange={(e) =>
                                    setRoomDraft((p) => ({
                                      ...p,
                                      seo: { ...(p.seo || {}), description: e.target.value },
                                    }))
                                  }
                                />
                              </label>
                            </div>
                          </div>

                          <ImageGalleryManager
                            label={`Photos for ${roomDraft.name}`}
                            images={roomDraft.media}
                            onChange={(nextMedia) =>
                              setRoomDraft((p) => ({ ...p, media: nextMedia }))
                            }
                            scope="hotel"
                            hotelId={activeHotelId}
                            defaultTag="room"
                          />

                          <div>
                            <Button type="submit" variant="primary" loading={roomSaving}>
                              Save Room Content &amp; Gallery
                            </Button>
                          </div>
                        </form>
                      )}
                    </>
                  )}
                </Card>
              )}

              {hotelTab === 'services' && (
                <Card
                  title="Dining, Spa & Guest Services Showcase"
                  subtitle="Manage how your hotel's services, restaurants, and spa offerings appear on the public hotel page."
                >
                  {services.length === 0 ? (
                    <p className="text-muted mb-0">
                      No services configured for this hotel yet. Add services in the Services section or create editorial facilities in the Offers, Experiences &amp; Reviews tab.
                    </p>
                  ) : (
                    <>
                      <div className="mb-3" style={{ maxWidth: '380px' }}>
                        <label className="small fw-semibold d-block">
                          Select Service / Venue
                          <select
                            className="form-select form-select-sm mt-1"
                            value={selectedServiceId}
                            onChange={(e) => {
                              const svc = services.find((s) => s.id === e.target.value);
                              setSelectedServiceId(e.target.value);
                              setServiceDraft(svc ? { ...svc } : null);
                            }}
                          >
                            {services.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.category})
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {serviceDraft && (
                        <form onSubmit={handleSaveService} className="d-grid gap-3">
                          <div className="row g-3">
                            <div className="col-md-6">
                              <label className="small fw-semibold d-block">
                                Display Name
                                <input
                                  type="text"
                                  required
                                  className="form-control form-control-sm mt-1"
                                  value={serviceDraft.name || ''}
                                  onChange={(e) =>
                                    setServiceDraft((p) => ({ ...p, name: e.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-6">
                              <label className="small fw-semibold d-block">
                                Subtitle
                                <input
                                  type="text"
                                  className="form-control form-control-sm mt-1"
                                  value={serviceDraft.subtitle || ''}
                                  onChange={(e) =>
                                    setServiceDraft((p) => ({ ...p, subtitle: e.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-4">
                              <label className="small fw-semibold d-block">
                                Opening Hours
                                <input
                                  type="text"
                                  className="form-control form-control-sm mt-1"
                                  value={serviceDraft.availabilityHours || ''}
                                  onChange={(e) =>
                                    setServiceDraft((p) => ({
                                      ...p,
                                      availabilityHours: e.target.value,
                                    }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-4">
                              <label className="small fw-semibold d-block">
                                Location in Hotel
                                <input
                                  type="text"
                                  className="form-control form-control-sm mt-1"
                                  value={serviceDraft.location || ''}
                                  onChange={(e) =>
                                    setServiceDraft((p) => ({ ...p, location: e.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-md-4 d-flex align-items-end">
                              <label className="small fw-semibold d-flex align-items-center gap-2 pb-1">
                                <input
                                  type="checkbox"
                                  checked={serviceDraft.showOnPublicWebsite !== false}
                                  onChange={(e) =>
                                    setServiceDraft((p) => ({
                                      ...p,
                                      showOnPublicWebsite: e.target.checked,
                                    }))
                                  }
                                />
                                Show on Public Hotel Page
                              </label>
                            </div>
                            <div className="col-12">
                              <label className="small fw-semibold d-block">
                                Description
                                <textarea
                                  rows={2}
                                  className="form-control form-control-sm mt-1"
                                  value={serviceDraft.description || ''}
                                  onChange={(e) =>
                                    setServiceDraft((p) => ({
                                      ...p,
                                      description: e.target.value,
                                    }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="col-12">
                              <MediaPickerField
                                label="Service / Dining / Spa Image"
                                value={serviceDraft.media || (serviceDraft.image ? { url: serviceDraft.image } : null)}
                                onChange={(picked) =>
                                  setServiceDraft((p) => ({
                                    ...p,
                                    media: picked,
                                    image: picked?.url || null,
                                  }))
                                }
                                scope="hotel"
                                hotelId={activeHotelId}
                                defaultTag="dining"
                              />
                            </div>
                          </div>

                          <div>
                            <Button type="submit" variant="primary" loading={serviceSaving}>
                              Save Service Showcase
                            </Button>
                          </div>
                        </form>
                      )}
                    </>
                  )}
                </Card>
              )}

              {hotelTab === 'hotel-items' && (
                <div className="d-grid gap-3">
                  <Card
                    title="Hotel Content Items"
                    subtitle="Create and publish hotel-specific dining venues, spa/gym facilities, experiences, offers, banners, and testimonials."
                  >
                    <CmsContentItemManager
                      scope="hotel"
                      hotelId={activeHotelId}
                      allowedTypes={[
                        'facility',
                        'experience',
                        'offer',
                        'banner',
                        'testimonial',
                        'info_block',
                      ]}
                      hotelsList={hotelsList}
                    />
                  </Card>

                  <Card
                    title="Verified Guest Reviews"
                    subtitle="Pin verified guest reviews so they appear first on your hotel's public page."
                  >
                    {reviews.length === 0 ? (
                      <p className="text-muted mb-0">No guest reviews recorded yet for this hotel.</p>
                    ) : (
                      <div className="d-grid gap-2">
                        {reviews.map((rev) => (
                          <div key={rev.id} className="d-flex align-items-center justify-content-between gap-3 p-2 border rounded bg-white">
                            <div>
                              <strong className="text-navy">{rev.title}</strong>{' '}
                              <span className="text-muted small">({rev.overallRating}/5)</span>
                              <p className="mb-0 small text-muted">{rev.comment}</p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant={rev.isFeatured ? 'primary' : 'outline'}
                              leftIcon={<FiStar />}
                              onClick={() => handleToggleReviewFeature(rev)}
                            >
                              {rev.isFeatured ? 'Featured' : 'Feature'}
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </div>
              )}

              {hotelTab === 'hotel-media' && (
                <Card
                  title={`Hotel Media Library · ${activeHotel?.name || ''}`}
                  subtitle="Images uploaded here belong exclusively to this hotel."
                >
                  <Button
                    type="button"
                    variant="primary"
                    leftIcon={<FiImage />}
                    onClick={() => setMediaModalOpen(true)}
                  >
                    Open Hotel Media Library
                  </Button>
                </Card>
              )}
            </>
          )}
        </>
      )}

      <MediaLibraryModal
        isOpen={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        scope={scopeMode}
        hotelId={scopeMode === 'hotel' ? activeHotelId : null}
        title={
          scopeMode === 'global'
            ? 'Global Website Media Library'
            : `${activeHotel?.name || 'Hotel'} Media Library`
        }
      />
    </div>
  );
};

export default CmsWorkspace;
