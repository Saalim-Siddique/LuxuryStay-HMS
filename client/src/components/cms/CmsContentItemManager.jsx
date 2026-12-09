import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  FiArrowDown,
  FiArrowUp,
  FiCheckCircle,
  FiEdit2,
  FiEye,
  FiEyeOff,
  FiPlus,
  FiTrash2,
} from 'react-icons/fi';
import { Badge, Button, LoadingSpinner } from '../index';
import { cmsService } from '../../services';
import MediaPickerField from './MediaPickerField';
import ImageGalleryManager from './ImageGalleryManager';

const TYPE_OPTIONS = [
  { value: 'experience', label: 'Experiences' },
  { value: 'facility', label: 'Dining, Spa, Gym & Facilities' },
  { value: 'offer', label: 'Special Offers' },
  { value: 'testimonial', label: 'Testimonials' },
  { value: 'banner', label: 'Promotional Banners' },
  { value: 'gallery_plate', label: 'Photo Showcase Plates' },
  { value: 'info_block', label: 'About / Info Blocks' },
];

const EMPTY_FORM = {
  title: '',
  eyebrow: '',
  subtitle: '',
  description: '',
  status: 'draft',
  isVisible: true,
  isFeatured: false,
  primaryImage: null,
  gallery: [],
  metadata: {},
};

/**
 * CmsContentItemManager – Reusable CRUD, Draft/Publish, Visibility, Gallery, and Reorder manager
 * for both Global CMS items (Super Admin) and Hotel CMS items (Super Admin / Hotel Admin).
 */
const CmsContentItemManager = ({
  scope = 'global',
  hotelId = null,
  allowedTypes = TYPE_OPTIONS.map((t) => t.value),
  hotelsList = [],
}) => {
  const visibleTypeOptions = TYPE_OPTIONS.filter((t) => allowedTypes.includes(t.value));
  const [activeType, setActiveType] = useState(visibleTypeOptions[0]?.value || 'experience');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadItems = useCallback(async () => {
    if (scope === 'hotel' && !hotelId) return;
    setLoading(true);
    try {
      const res = await cmsService.listItems({
        scope,
        ...(scope === 'hotel' && hotelId ? { hotelId } : {}),
        type: activeType,
        limit: 100,
      });
      setItems(res.items || []);
    } catch (err) {
      toast.error(err?.message || 'Unable to load content items.');
    } finally {
      setLoading(false);
    }
  }, [scope, hotelId, activeType]);

  useEffect(() => {
    setFormOpen(false);
    setEditingId(null);
    loadItems();
  }, [loadItems]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, metadata: {} });
    setFormOpen(true);
  };

  const openEdit = (item) => {
    setEditingId(item.id);
    setForm({
      title: item.title || '',
      eyebrow: item.eyebrow || '',
      subtitle: item.subtitle || '',
      description: item.description || '',
      status: item.status || 'draft',
      isVisible: item.isVisible !== false,
      isFeatured: Boolean(item.isFeatured),
      primaryImage: item.primaryImage || null,
      gallery: item.gallery || [],
      metadata: { ...(item.metadata || {}) },
    });
    setFormOpen(true);
  };

  const updateMeta = (key, value) => {
    setForm((prev) => ({
      ...prev,
      metadata: { ...(prev.metadata || {}), [key]: value },
    }));
  };

  const handleSave = async (e, publishImmediately = false) => {
    e?.preventDefault();
    if (!form.title.trim()) {
      toast.error('Title is required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        scope,
        ...(scope === 'hotel' ? { hotelId } : {}),
        type: activeType,
        title: form.title.trim(),
        eyebrow: form.eyebrow.trim(),
        subtitle: form.subtitle.trim(),
        description: form.description.trim(),
        status: publishImmediately ? 'published' : form.status,
        isVisible: form.isVisible,
        isFeatured: form.isFeatured,
        primaryImage: form.primaryImage,
        gallery: form.gallery,
        metadata: form.metadata,
      };

      if (editingId) {
        await cmsService.updateItem(editingId, payload);
        toast.success(publishImmediately ? 'Updated and published.' : 'Changes saved.');
      } else {
        await cmsService.createItem(payload);
        toast.success(publishImmediately ? 'Created and published.' : 'Draft created.');
      }

      setFormOpen(false);
      setEditingId(null);
      loadItems();
    } catch (err) {
      toast.error(err?.message || 'Could not save content item.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (item) => {
    try {
      if (item.status === 'published') {
        await cmsService.unpublishItem(item.id);
        toast.success('Moved to draft (hidden from public site).');
      } else {
        await cmsService.publishItem(item.id);
        toast.success('Published to live website.');
      }
      loadItems();
    } catch (err) {
      toast.error(err?.message || 'Failed to update publish status.');
    }
  };

  const handleToggleVisibility = async (item) => {
    try {
      await cmsService.updateItem(item.id, { isVisible: item.isVisible === false });
      toast.success(item.isVisible === false ? 'Item shown.' : 'Item hidden.');
      loadItems();
    } catch (err) {
      toast.error(err?.message || 'Failed to update visibility.');
    }
  };

  const handleMove = async (idx, delta) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const reordered = [...items];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    setItems(reordered);

    try {
      await cmsService.reorderItems({
        scope,
        ...(scope === 'hotel' ? { hotelId } : {}),
        type: activeType,
        orderedIds: reordered.map((it) => it.id),
      });
      toast.success('Display order updated.');
    } catch (err) {
      toast.error(err?.message || 'Failed to reorder items.');
      loadItems();
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.title}"? This cannot be undone.`)) return;
    try {
      await cmsService.deleteItem(item.id);
      toast.success('Item deleted.');
      loadItems();
    } catch (err) {
      toast.error(err?.message || 'Could not delete item.');
    }
  };

  return (
    <div className="d-grid gap-3">
      {/* Sub-tabs by content type */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div className="cms-pill-tabs">
          {visibleTypeOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`cms-pill-tab ${activeType === opt.value ? 'is-active' : ''}`}
              onClick={() => setActiveType(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <Button type="button" variant="primary" size="sm" leftIcon={<FiPlus />} onClick={openCreate}>
          Add {visibleTypeOptions.find((t) => t.value === activeType)?.label.replace(/s$/, '') || 'Item'}
        </Button>
      </div>

      {/* Create / Edit Form */}
      {formOpen && (
        <form onSubmit={(e) => handleSave(e, false)} className="cms-editor-panel">
          <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
            <strong className="text-navy">
              {editingId ? 'Edit Content Item' : 'Create Content Item'}
            </strong>
            <Button type="button" size="sm" variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
          </div>

          <div className="row g-3">
            <div className="col-md-6">
              <label className="small fw-semibold d-block">
                Title *
                <input
                  type="text"
                  required
                  className="form-control form-control-sm mt-1"
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                />
              </label>
            </div>

            <div className="col-md-6">
              <label className="small fw-semibold d-block">
                Category / Eyebrow Label
                <input
                  type="text"
                  className="form-control form-control-sm mt-1"
                  value={form.eyebrow}
                  onChange={(e) => setForm((p) => ({ ...p, eyebrow: e.target.value }))}
                  placeholder="e.g. Dining, Wellness, 20% Off"
                />
              </label>
            </div>

            <div className="col-12">
              <label className="small fw-semibold d-block">
                Subtitle
                <input
                  type="text"
                  className="form-control form-control-sm mt-1"
                  value={form.subtitle}
                  onChange={(e) => setForm((p) => ({ ...p, subtitle: e.target.value }))}
                />
              </label>
            </div>

            <div className="col-12">
              <label className="small fw-semibold d-block">
                Description
                <textarea
                  rows={3}
                  className="form-control form-control-sm mt-1"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                />
              </label>
            </div>

            {/* Type-specific metadata fields */}
            {activeType === 'offer' && (
              <>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Offer Code
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.code || ''}
                      onChange={(e) => updateMeta('code', e.target.value.toUpperCase())}
                      placeholder="e.g. SUMMER20"
                    />
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Badge Label
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.badgeLabel || ''}
                      onChange={(e) => updateMeta('badgeLabel', e.target.value)}
                      placeholder="e.g. 20% Savings · 3+ Nights"
                    />
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Valid Through
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.validThrough || ''}
                      onChange={(e) => updateMeta('validThrough', e.target.value)}
                      placeholder="e.g. 30 September 2027"
                    />
                  </label>
                </div>
                <div className="col-md-6">
                  <label className="small fw-semibold d-block">
                    Featured Hotel (Optional)
                    <select
                      className="form-select form-select-sm mt-1"
                      value={form.metadata.featuredHotelSlug || ''}
                      onChange={(e) => updateMeta('featuredHotelSlug', e.target.value)}
                    >
                      <option value="">Any Hotel</option>
                      {hotelsList.map((h) => (
                        <option key={h.id || h._id} value={h.slug}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="col-md-6">
                  <label className="small fw-semibold d-block">
                    Button Label
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.ctaLabel || 'Reserve Offer'}
                      onChange={(e) => updateMeta('ctaLabel', e.target.value)}
                    />
                  </label>
                </div>
                <div className="col-12">
                  <label className="small fw-semibold d-block">
                    Included Perks (one per line)
                    <textarea
                      rows={3}
                      className="form-control form-control-sm mt-1"
                      value={(form.metadata.inclusions || []).join('\n')}
                      onChange={(e) =>
                        updateMeta(
                          'inclusions',
                          e.target.value
                            .split('\n')
                            .map((line) => line.trim())
                            .filter(Boolean)
                        )
                      }
                    />
                  </label>
                </div>
              </>
            )}

            {activeType === 'facility' && (
              <>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Facility Type
                    <select
                      className="form-select form-select-sm mt-1"
                      value={form.metadata.category || 'dining'}
                      onChange={(e) => updateMeta('category', e.target.value)}
                    >
                      <option value="dining">Restaurant & Dining</option>
                      <option value="spa">Spa & Wellness</option>
                      <option value="gym">Fitness & Gym</option>
                      <option value="pool">Swimming Pool</option>
                      <option value="lounge">Lounge & Bar</option>
                      <option value="other">Other Facility</option>
                    </select>
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Opening Hours
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.hours || ''}
                      onChange={(e) => updateMeta('hours', e.target.value)}
                      placeholder="e.g. 07:00 – 22:00"
                    />
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Location Inside Hotel
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.location || ''}
                      onChange={(e) => updateMeta('location', e.target.value)}
                      placeholder="e.g. Ground Floor Courtyard"
                    />
                  </label>
                </div>
              </>
            )}

            {activeType === 'experience' && (
              <>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Amenity Filter Key
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.amenityFilter || ''}
                      onChange={(e) => updateMeta('amenityFilter', e.target.value)}
                      placeholder="e.g. thermal-spa"
                    />
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Linked Hotel (Optional)
                    <select
                      className="form-select form-select-sm mt-1"
                      value={form.metadata.hotelSlug || ''}
                      onChange={(e) => updateMeta('hotelSlug', e.target.value)}
                    >
                      <option value="">All Hotels</option>
                      {hotelsList.map((h) => (
                        <option key={h.id || h._id} value={h.slug}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Button Label
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.ctaLabel || 'Explore Properties'}
                      onChange={(e) => updateMeta('ctaLabel', e.target.value)}
                    />
                  </label>
                </div>
              </>
            )}

            {activeType === 'testimonial' && (
              <>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Guest Name
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.authorName || ''}
                      onChange={(e) => updateMeta('authorName', e.target.value)}
                    />
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    City / Country
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.authorOrigin || ''}
                      onChange={(e) => updateMeta('authorOrigin', e.target.value)}
                    />
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Rating (1–5)
                    <input
                      type="number"
                      min={1}
                      max={5}
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.rating ?? 5}
                      onChange={(e) => updateMeta('rating', Number(e.target.value) || 5)}
                    />
                  </label>
                </div>
              </>
            )}

            {activeType === 'banner' && (
              <>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Badge Text
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.badgeText || ''}
                      onChange={(e) => updateMeta('badgeText', e.target.value)}
                    />
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Button Label
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.ctaLabel || ''}
                      onChange={(e) => updateMeta('ctaLabel', e.target.value)}
                    />
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Button Link
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.ctaTo || '/booking'}
                      onChange={(e) => updateMeta('ctaTo', e.target.value)}
                    />
                  </label>
                </div>
              </>
            )}

            {activeType === 'gallery_plate' && (
              <>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Location Caption
                    <input
                      type="text"
                      className="form-control form-control-sm mt-1"
                      value={form.metadata.location || ''}
                      onChange={(e) => updateMeta('location', e.target.value)}
                    />
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Tile Size Variant
                    <select
                      className="form-select form-select-sm mt-1"
                      value={form.metadata.variant || 'standard'}
                      onChange={(e) => updateMeta('variant', e.target.value)}
                    >
                      <option value="lead">Lead (Large)</option>
                      <option value="standard">Standard</option>
                      <option value="wide">Wide</option>
                    </select>
                  </label>
                </div>
                <div className="col-md-4">
                  <label className="small fw-semibold d-block">
                    Linked Hotel
                    <select
                      className="form-select form-select-sm mt-1"
                      value={form.metadata.hotelSlug || ''}
                      onChange={(e) => updateMeta('hotelSlug', e.target.value)}
                    >
                      <option value="">Collection Directory</option>
                      {hotelsList.map((h) => (
                        <option key={h.id || h._id} value={h.slug}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            )}

            <div className="col-12">
              <MediaPickerField
                label="Primary Image"
                value={form.primaryImage}
                onChange={(picked) => setForm((p) => ({ ...p, primaryImage: picked }))}
                scope={scope}
                hotelId={hotelId}
                defaultTag={activeType === 'facility' ? 'dining' : activeType}
              />
            </div>

            {['facility', 'experience', 'banner'].includes(activeType) && (
              <div className="col-12">
                <ImageGalleryManager
                  label="Additional Photos (Optional)"
                  images={form.gallery}
                  onChange={(next) => setForm((p) => ({ ...p, gallery: next }))}
                  scope={scope}
                  hotelId={hotelId}
                  defaultTag={activeType === 'facility' ? 'dining' : activeType}
                />
              </div>
            )}

            <div className="col-12 d-flex flex-wrap align-items-center gap-4 pt-2 border-top">
              <label className="d-flex align-items-center gap-2 small fw-semibold">
                <input
                  type="checkbox"
                  checked={form.isVisible}
                  onChange={(e) => setForm((p) => ({ ...p, isVisible: e.target.checked }))}
                />
                Show on Website when Published
              </label>

              <label className="d-flex align-items-center gap-2 small fw-semibold">
                <input
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={(e) => setForm((p) => ({ ...p, isFeatured: e.target.checked }))}
                />
                Featured Item
              </label>
            </div>
          </div>

          <div className="d-flex flex-wrap gap-2 mt-3 pt-3 border-top">
            <Button type="submit" variant="outline" size="sm" loading={saving}>
              Save as Draft
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={saving}
              leftIcon={<FiCheckCircle />}
              onClick={() => handleSave(null, true)}
            >
              Save &amp; Publish
            </Button>
          </div>
        </form>
      )}

      {/* Items List */}
      {loading ? (
        <LoadingSpinner size="md" showLabel label="Loading items…" />
      ) : items.length === 0 ? (
        <div className="p-4 text-center border rounded bg-white">
          <p className="text-muted mb-2">No items in this category yet.</p>
          <Button type="button" size="sm" variant="outline" onClick={openCreate}>
            Create First Item
          </Button>
        </div>
      ) : (
        <div className="d-grid gap-2">
          {items.map((item, idx) => (
            <div key={item.id} className="cms-item-row">
              <div className="cms-item-row__thumb">
                {item.primaryImage?.url ? (
                  <img src={item.primaryImage.url} alt={item.title} />
                ) : (
                  <div className="cms-item-row__placeholder">No Image</div>
                )}
              </div>

              <div className="cms-item-row__content">
                <div className="d-flex flex-wrap align-items-center gap-2">
                  <strong className="text-navy">{item.title}</strong>
                  <Badge
                    variant={item.status === 'published' ? 'success' : 'warning'}
                    size="sm"
                  >
                    {item.status === 'published' ? 'Published' : 'Draft'}
                  </Badge>
                  {!item.isVisible && (
                    <Badge variant="neutral" size="sm">
                      Hidden
                    </Badge>
                  )}
                </div>
                <p className="text-muted mb-0 small text-truncate" style={{ maxWidth: '58ch' }}>
                  {item.subtitle || item.description || item.eyebrow || '—'}
                </p>
              </div>

              <div className="cms-item-row__actions">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={idx === 0}
                  onClick={() => handleMove(idx, -1)}
                  aria-label="Move up"
                >
                  <FiArrowUp size={14} />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={idx === items.length - 1}
                  onClick={() => handleMove(idx, 1)}
                  aria-label="Move down"
                >
                  <FiArrowDown size={14} />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={item.isVisible ? <FiEyeOff /> : <FiEye />}
                  onClick={() => handleToggleVisibility(item)}
                >
                  {item.isVisible ? 'Hide' : 'Show'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={item.status === 'published' ? 'outline' : 'primary'}
                  onClick={() => handleTogglePublish(item)}
                >
                  {item.status === 'published' ? 'Unpublish' : 'Publish'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={<FiEdit2 />}
                  onClick={() => openEdit(item)}
                >
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  leftIcon={<FiTrash2 />}
                  onClick={() => handleDelete(item)}
                >
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CmsContentItemManager;
