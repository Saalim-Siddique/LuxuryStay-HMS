import { useState } from 'react';
import { FiImage, FiTrash2, FiUpload } from 'react-icons/fi';
import { Button } from '../index';
import MediaLibraryModal from './MediaLibraryModal';

/**
 * MediaPickerField – Reusable single-image picker with preview, alt/caption inputs, and Media Library modal.
 */
const MediaPickerField = ({
  label = 'Image',
  value = null,
  onChange,
  scope = 'global',
  hotelId = null,
  defaultTag = '',
  showCaption = true,
}) => {
  const [libraryOpen, setLibraryOpen] = useState(false);

  const normalized =
    typeof value === 'string'
      ? value
        ? { url: value, alt: '', caption: '' }
        : null
      : value && value.url
      ? value
      : null;

  const handleSelect = (picked) => {
    onChange?.({
      mediaId: picked.mediaId || null,
      url: picked.url,
      publicId: picked.publicId || null,
      alt: picked.alt || normalized?.alt || '',
      caption: picked.caption || normalized?.caption || '',
      isPrimary: true,
      order: 0,
    });
  };

  return (
    <div className="cms-media-picker">
      <div className="d-flex align-items-center justify-content-between mb-2">
        <span className="fw-semibold small text-navy">{label}</span>
        <div className="d-flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<FiUpload />}
            onClick={() => setLibraryOpen(true)}
          >
            {normalized ? 'Change Image' : 'Choose / Upload Image'}
          </Button>
          {normalized && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<FiTrash2 />}
              onClick={() => onChange?.(null)}
            >
              Remove
            </Button>
          )}
        </div>
      </div>

      <div className="cms-media-picker__body">
        <div className="cms-media-picker__thumb">
          {normalized?.url ? (
            <img src={normalized.url} alt={normalized.alt || label} />
          ) : (
            <div className="cms-media-picker__empty">
              <FiImage size={22} />
              <span>No image selected</span>
            </div>
          )}
        </div>

        <div className="cms-media-picker__fields">
          <label className="small text-muted d-block">
            Image URL
            <input
              type="text"
              className="form-control form-control-sm mt-1"
              value={normalized?.url || ''}
              onChange={(e) => {
                const url = e.target.value;
                if (!url) {
                  onChange?.(null);
                } else {
                  onChange?.({
                    ...(normalized || {}),
                    url,
                  });
                }
              }}
              placeholder="Upload via Media Library or paste image URL"
            />
          </label>

          <label className="small text-muted d-block">
            Alt Text
            <input
              type="text"
              className="form-control form-control-sm mt-1"
              value={normalized?.alt || ''}
              onChange={(e) =>
                onChange?.({
                  ...(normalized || { url: '' }),
                  alt: e.target.value,
                })
              }
              placeholder="Describe the image for accessibility"
            />
          </label>

          {showCaption && (
            <label className="small text-muted d-block">
              Caption
              <input
                type="text"
                className="form-control form-control-sm mt-1"
                value={normalized?.caption || ''}
                onChange={(e) =>
                  onChange?.({
                    ...(normalized || { url: '' }),
                    caption: e.target.value,
                  })
                }
                placeholder="Optional caption shown on the page"
              />
            </label>
          )}
        </div>
      </div>

      <MediaLibraryModal
        isOpen={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        scope={scope}
        hotelId={hotelId}
        multiple={false}
        defaultTag={defaultTag}
        onSelect={handleSelect}
        title={`Select ${label}`}
      />
    </div>
  );
};

export default MediaPickerField;
