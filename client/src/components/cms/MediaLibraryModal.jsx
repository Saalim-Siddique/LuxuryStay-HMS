import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  FiCheck,
  FiImage,
  FiRefreshCw,
  FiSearch,
  FiTrash2,
  FiUploadCloud,
} from 'react-icons/fi';
import { Button, LoadingSpinner, Modal } from '../index';
import { cmsService } from '../../services';

const TAG_FILTERS = [
  { value: '', label: 'All Images' },
  { value: 'hero', label: 'Hero & Banners' },
  { value: 'hotel', label: 'Hotels' },
  { value: 'room', label: 'Rooms & Suites' },
  { value: 'dining', label: 'Dining' },
  { value: 'spa', label: 'Spa & Pool' },
  { value: 'gym', label: 'Gym & Fitness' },
  { value: 'experience', label: 'Experiences' },
  { value: 'offer', label: 'Offers' },
];

/**
 * MediaLibraryModal – Reusable scoped media browser, uploader, replacer, and picker.
 */
const MediaLibraryModal = ({
  isOpen,
  onClose,
  scope = 'global',
  hotelId = null,
  multiple = false,
  defaultTag = '',
  onSelect,
  title = 'Media Library',
}) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState(defaultTag);
  const [uploadTag, setUploadTag] = useState(defaultTag || 'hotel');
  const [selectedIds, setSelectedIds] = useState([]);
  const [activeAsset, setActiveAsset] = useState(null);
  const [metaDraft, setMetaDraft] = useState({ alt: '', caption: '', tags: '' });
  const [savingMeta, setSavingMeta] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef(null);
  const replaceInputRef = useRef(null);

  const loadMedia = useCallback(async () => {
    if (!isOpen) return;
    if (scope === 'hotel' && !hotelId) return;
    setLoading(true);
    try {
      const res = await cmsService.listMedia({
        scope,
        ...(scope === 'hotel' && hotelId ? { hotelId } : {}),
        ...(tagFilter ? { tag: tagFilter } : {}),
        ...(search.trim() ? { q: search.trim() } : {}),
        limit: 60,
      });
      setItems(res.items || []);
    } catch (err) {
      toast.error(err?.message || 'Could not load images.');
    } finally {
      setLoading(false);
    }
  }, [isOpen, scope, hotelId, tagFilter, search]);

  useEffect(() => {
    if (isOpen) {
      setSelectedIds([]);
      setActiveAsset(null);
      loadMedia();
    }
  }, [isOpen, loadMedia]);

  const handleFilesUpload = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      toast.error('Please select valid image files (JPG, PNG, WebP, or AVIF).');
      return;
    }

    setUploading(true);
    try {
      const uploaded = await cmsService.uploadMedia(files, {
        scope,
        hotelId: scope === 'hotel' ? hotelId : null,
        folder: uploadTag || 'library',
        tags: uploadTag,
      });
      toast.success(`${uploaded.length} image(s) uploaded.`);
      setItems((prev) => [...uploaded, ...prev]);
      if (uploaded[0]) {
        setActiveAsset(uploaded[0]);
        setMetaDraft({
          alt: uploaded[0].alt || '',
          caption: uploaded[0].caption || '',
          tags: (uploaded[0].tags || []).join(', '),
        });
        setSelectedIds(
          multiple ? uploaded.map((u) => u.id) : [uploaded[0].id]
        );
      }
    } catch (err) {
      toast.error(err?.message || 'Image upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleToggleSelect = (asset) => {
    setActiveAsset(asset);
    setMetaDraft({
      alt: asset.alt || '',
      caption: asset.caption || '',
      tags: (asset.tags || []).join(', '),
    });

    if (multiple) {
      setSelectedIds((prev) =>
        prev.includes(asset.id)
          ? prev.filter((id) => id !== asset.id)
          : [...prev, asset.id]
      );
    } else {
      setSelectedIds([asset.id]);
    }
  };

  const handleSaveMeta = async () => {
    if (!activeAsset) return;
    setSavingMeta(true);
    try {
      const updated = await cmsService.updateMedia(activeAsset.id, metaDraft);
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setActiveAsset(updated);
      toast.success('Image details updated.');
    } catch (err) {
      toast.error(err?.message || 'Could not update image details.');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleReplaceFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeAsset) return;
    setUploading(true);
    try {
      const updated = await cmsService.replaceMedia(activeAsset.id, file, {
        alt: metaDraft.alt,
        caption: metaDraft.caption,
      });
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setActiveAsset(updated);
      toast.success('Image replaced.');
    } catch (err) {
      toast.error(err?.message || 'Could not replace image.');
    } finally {
      setUploading(false);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleDeleteAsset = async (asset) => {
    if (!asset) return;
    try {
      await cmsService.deleteMedia(asset.id);
      setItems((prev) => prev.filter((it) => it.id !== asset.id));
      setSelectedIds((prev) => prev.filter((id) => id !== asset.id));
      if (activeAsset?.id === asset.id) setActiveAsset(null);
      toast.success('Image deleted.');
    } catch (err) {
      toast.error(err?.message || 'Could not delete image.');
    }
  };

  const handleConfirmSelection = () => {
    const chosen = items.filter((it) => selectedIds.includes(it.id));
    if (chosen.length === 0) return;
    const normalized = chosen.map((asset) => ({
      mediaId: asset.id,
      url: asset.url,
      publicId: asset.publicId,
      alt: asset.alt || asset.originalName || '',
      caption: asset.caption || '',
    }));
    onSelect?.(multiple ? normalized : normalized[0]);
    onClose?.();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={
        scope === 'global'
          ? 'Global Website Media Library'
          : 'Hotel Media Library (isolated to this property)'
      }
      size="xl"
      footer={
        onSelect ? (
          <div className="w-100 d-flex align-items-center justify-content-between gap-3">
            <span className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
              {selectedIds.length} image{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <div className="d-flex gap-2">
              <Button variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={selectedIds.length === 0}
                onClick={handleConfirmSelection}
              >
                Use Selected Image{multiple && selectedIds.length > 1 ? 's' : ''}
              </Button>
            </div>
          </div>
        ) : null
      }
    >
      <div className="cms-media-modal">
        {/* Upload Dropzone */}
        <div
          className={`cms-dropzone ${dragOver ? 'is-drag-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFilesUpload(e.dataTransfer.files);
          }}
        >
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div className="d-flex align-items-center gap-3">
              <FiUploadCloud size={26} className="text-gold-aa" aria-hidden="true" />
              <div>
                <strong className="d-block text-navy" style={{ fontSize: '0.9rem' }}>
                  Drag and drop images here, or browse files
                </strong>
                <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                  Supports JPG, PNG, WebP, and AVIF up to 8 MB each.
                </span>
              </div>
            </div>

            <div className="d-flex align-items-center gap-2">
              <select
                className="form-select form-select-sm"
                value={uploadTag}
                onChange={(e) => setUploadTag(e.target.value)}
                aria-label="Category tag for upload"
                style={{ width: 'auto' }}
              >
                {TAG_FILTERS.filter((t) => t.value).map((tag) => (
                  <option key={tag.value} value={tag.value}>
                    Tag: {tag.label}
                  </option>
                ))}
              </select>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="d-none"
                onChange={(e) => handleFilesUpload(e.target.files)}
              />
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                Upload Images
              </Button>
            </div>
          </div>
        </div>

        {/* Search & Tag Filter Bar */}
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 my-3">
          <div className="d-flex align-items-center gap-2 flex-grow-1" style={{ maxWidth: '340px' }}>
            <FiSearch size={15} className="text-muted" />
            <input
              type="search"
              className="form-control form-control-sm"
              placeholder="Search image name, alt text, or tag..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="d-flex align-items-center gap-2">
            <select
              className="form-select form-select-sm"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              aria-label="Filter media by tag"
            >
              {TAG_FILTERS.map((tag) => (
                <option key={tag.value} value={tag.value}>
                  {tag.label}
                </option>
              ))}
            </select>
            <Button variant="outline" size="sm" onClick={loadMedia}>
              Refresh
            </Button>
          </div>
        </div>

        <div className="cms-media-workspace">
          {/* Grid */}
          <div className="cms-media-grid-wrap">
            {loading ? (
              <LoadingSpinner size="md" showLabel label="Loading images…" />
            ) : items.length === 0 ? (
              <div className="text-center p-5 border rounded bg-light">
                <FiImage size={30} className="text-muted mb-2" />
                <p className="mb-0 text-muted" style={{ fontSize: '0.85rem' }}>
                  No uploaded images found here yet. Upload images above to get started.
                </p>
              </div>
            ) : (
              <div className="cms-media-grid">
                {items.map((asset) => {
                  const selected = selectedIds.includes(asset.id);
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      className={`cms-media-card ${selected ? 'is-selected' : ''}`}
                      onClick={() => handleToggleSelect(asset)}
                    >
                      <div className="cms-media-card__thumb">
                        <img src={asset.url} alt={asset.alt || asset.originalName || 'Media asset'} />
                        {selected && (
                          <span className="cms-media-card__check">
                            <FiCheck size={14} />
                          </span>
                        )}
                      </div>
                      <div className="cms-media-card__meta">
                        <span className="text-truncate d-block fw-medium">
                          {asset.alt || asset.originalName || 'Image'}
                        </span>
                        <small className="text-muted text-uppercase">
                          {asset.provider} {asset.format ? `· ${asset.format}` : ''}
                        </small>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Inspector Sidebar */}
          {activeAsset && (
            <aside className="cms-media-inspector">
              <div className="cms-media-inspector__preview">
                <img src={activeAsset.url} alt={activeAsset.alt || 'Selected preview'} />
              </div>

              <div className="d-grid gap-2 mt-3">
                <label className="small fw-semibold">
                  Alt Text (Accessibility)
                  <input
                    type="text"
                    className="form-control form-control-sm mt-1"
                    value={metaDraft.alt}
                    onChange={(e) => setMetaDraft((p) => ({ ...p, alt: e.target.value }))}
                    placeholder="Describe what is in this photo"
                  />
                </label>

                <label className="small fw-semibold">
                  Caption
                  <input
                    type="text"
                    className="form-control form-control-sm mt-1"
                    value={metaDraft.caption}
                    onChange={(e) => setMetaDraft((p) => ({ ...p, caption: e.target.value }))}
                    placeholder="Optional photo caption"
                  />
                </label>

                <label className="small fw-semibold">
                  Tags (comma-separated)
                  <input
                    type="text"
                    className="form-control form-control-sm mt-1"
                    value={metaDraft.tags}
                    onChange={(e) => setMetaDraft((p) => ({ ...p, tags: e.target.value }))}
                    placeholder="hero, hotel, spa"
                  />
                </label>

                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={savingMeta}
                  onClick={handleSaveMeta}
                >
                  Save Details
                </Button>

                <div className="d-flex gap-2 pt-2 border-top">
                  <input
                    ref={replaceInputRef}
                    type="file"
                    accept="image/*"
                    className="d-none"
                    onChange={handleReplaceFile}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    leftIcon={<FiRefreshCw />}
                    loading={uploading}
                    onClick={() => replaceInputRef.current?.click()}
                  >
                    Replace
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    leftIcon={<FiTrash2 />}
                    onClick={() => handleDeleteAsset(activeAsset)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default MediaLibraryModal;
