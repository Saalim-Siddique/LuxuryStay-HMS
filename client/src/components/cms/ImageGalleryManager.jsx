import { useState } from 'react';
import {
  FiArrowDown,
  FiArrowUp,
  FiImage,
  FiPlus,
  FiRefreshCw,
  FiStar,
  FiTrash2,
} from 'react-icons/fi';
import { Badge, Button } from '../index';
import MediaLibraryModal from './MediaLibraryModal';

const normalizeGallery = (items = []) =>
  (Array.isArray(items) ? items : [])
    .map((entry, idx) =>
      typeof entry === 'string'
        ? { url: entry, alt: '', caption: '', isPrimary: idx === 0, order: idx }
        : {
            mediaId: entry.mediaId || null,
            url: entry.url,
            publicId: entry.publicId || null,
            alt: entry.alt || '',
            caption: entry.caption || '',
            isPrimary: Boolean(entry.isPrimary),
            order: idx,
          }
    )
    .filter((item) => Boolean(item.url));

/**
 * ImageGalleryManager – Reusable multi-image gallery manager:
 * upload/pick, preview, replace, delete, reorder, edit alt/caption, and choose primary image.
 */
const ImageGalleryManager = ({
  label = 'Photo Gallery',
  images = [],
  onChange,
  scope = 'hotel',
  hotelId = null,
  defaultTag = 'hotel',
}) => {
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [replaceIndex, setReplaceIndex] = useState(null);

  const list = normalizeGallery(images);

  const commit = (nextList) => {
    const clean = nextList.map((item, idx) => ({
      ...item,
      order: idx,
    }));
    if (clean.length > 0 && !clean.some((item) => item.isPrimary)) {
      clean[0].isPrimary = true;
    }
    onChange?.(clean);
  };

  const handleAddOrReplace = (picked) => {
    if (replaceIndex !== null) {
      const target = list[replaceIndex];
      const updated = list.map((item, idx) =>
        idx === replaceIndex
          ? {
              ...item,
              mediaId: picked.mediaId || null,
              url: picked.url,
              publicId: picked.publicId || null,
              alt: picked.alt || item.alt || '',
              caption: picked.caption || item.caption || '',
              isPrimary: target?.isPrimary || false,
            }
          : item
      );
      setReplaceIndex(null);
      commit(updated);
      return;
    }

    const pickedArray = Array.isArray(picked) ? picked : [picked];
    const additions = pickedArray.map((item, idx) => ({
      mediaId: item.mediaId || null,
      url: item.url,
      publicId: item.publicId || null,
      alt: item.alt || '',
      caption: item.caption || '',
      isPrimary: list.length === 0 && idx === 0,
      order: list.length + idx,
    }));
    commit([...list, ...additions]);
  };

  const handleSetPrimary = (targetIdx) => {
    commit(
      list.map((item, idx) => ({
        ...item,
        isPrimary: idx === targetIdx,
      }))
    );
  };

  const handleMove = (idx, direction) => {
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= list.length) return;
    const copy = [...list];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    commit(copy);
  };

  const handleDelete = (targetIdx) => {
    commit(list.filter((_, idx) => idx !== targetIdx));
  };

  const handleMetaEdit = (targetIdx, field, val) => {
    commit(
      list.map((item, idx) =>
        idx === targetIdx ? { ...item, [field]: val } : item
      )
    );
  };

  return (
    <div className="cms-gallery-manager">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div>
          <strong className="d-block text-navy">{label}</strong>
          <small className="text-muted">
            Upload, reorder, replace, or select the primary cover image.
          </small>
        </div>
        <Button
          type="button"
          variant="primary"
          size="sm"
          leftIcon={<FiPlus />}
          onClick={() => {
            setReplaceIndex(null);
            setLibraryOpen(true);
          }}
        >
          Add Photos
        </Button>
      </div>

      {list.length === 0 ? (
        <div className="text-center p-4 border rounded bg-white">
          <FiImage size={26} className="text-muted mb-2" />
          <p className="text-muted mb-2" style={{ fontSize: '0.85rem' }}>
            No gallery photos added yet.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setReplaceIndex(null);
              setLibraryOpen(true);
            }}
          >
            Choose or Upload Photos
          </Button>
        </div>
      ) : (
        <div className="cms-gallery-list">
          {list.map((item, idx) => (
            <div key={`${item.url}-${idx}`} className="cms-gallery-item">
              <div className="cms-gallery-item__thumb">
                <img src={item.url} alt={item.alt || `Photo ${idx + 1}`} />
                {item.isPrimary && (
                  <span className="cms-gallery-item__badge">
                    <Badge variant="gold" size="sm">
                      Primary
                    </Badge>
                  </span>
                )}
              </div>

              <div className="cms-gallery-item__fields">
                <div className="row g-2">
                  <div className="col-md-6">
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={item.caption || ''}
                      onChange={(e) => handleMetaEdit(idx, 'caption', e.target.value)}
                      placeholder="Photo caption"
                    />
                  </div>
                  <div className="col-md-6">
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={item.alt || ''}
                      onChange={(e) => handleMetaEdit(idx, 'alt', e.target.value)}
                      placeholder="Alt description"
                    />
                  </div>
                </div>

                <div className="d-flex flex-wrap align-items-center gap-2 mt-2">
                  {!item.isPrimary && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      leftIcon={<FiStar />}
                      onClick={() => handleSetPrimary(idx)}
                    >
                      Set Primary
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    leftIcon={<FiRefreshCw />}
                    onClick={() => {
                      setReplaceIndex(idx);
                      setLibraryOpen(true);
                    }}
                  >
                    Replace
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    aria-label="Move photo up"
                  >
                    <FiArrowUp size={14} />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={idx === list.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    aria-label="Move photo down"
                  >
                    <FiArrowDown size={14} />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    leftIcon={<FiTrash2 />}
                    onClick={() => handleDelete(idx)}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <MediaLibraryModal
        isOpen={libraryOpen}
        onClose={() => {
          setLibraryOpen(false);
          setReplaceIndex(null);
        }}
        scope={scope}
        hotelId={hotelId}
        multiple={replaceIndex === null}
        defaultTag={defaultTag}
        onSelect={handleAddOrReplace}
        title={replaceIndex !== null ? 'Replace Gallery Photo' : 'Add Gallery Photos'}
      />
    </div>
  );
};

export default ImageGalleryManager;
