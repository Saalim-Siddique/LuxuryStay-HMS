import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { FiImage, FiRefreshCw, FiTrash2, FiUpload, FiX } from 'react-icons/fi';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

const DEFAULT_MAX_MB = 8;

const formatBytes = (bytes = 0) => {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const validateImageFile = (file, maxSizeMb = DEFAULT_MAX_MB) => {
  if (!file) return 'No file selected.';
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return `"${file.name}" is not a supported format. Use JPG, PNG, WebP, AVIF, or GIF.`;
  }
  if (file.size > maxSizeMb * 1024 * 1024) {
    return `"${file.name}" exceeds the ${maxSizeMb} MB size limit.`;
  }
  return '';
};

/**
 * ImageUploadField – Cloudinary-ready single or multi-image upload control with
 * type/size validation, live previews, and replace/remove actions.
 */
const ImageUploadField = ({
  multiple = false,
  existingUrl = null,
  existingMedia = [],
  markedForRemoval = false,
  onToggleRemoveExisting = null,
  selectedFiles = null,
  onChangeFiles,
  onRemoveExistingMedia = null,
  onReplaceExistingMedia = null,
  busy = false,
  maxSizeMb = DEFAULT_MAX_MB,
  emptyLabel = multiple ? 'No room photographs uploaded yet.' : 'No cover image uploaded.',
}) => {
  const inputId = useId();
  const mainInputRef = useRef(null);
  const replaceInputRef = useRef(null);
  const [replaceTargetPublicId, setReplaceTargetPublicId] = useState(null);
  const [validationError, setValidationError] = useState('');
  const [mediaBusyKey, setMediaBusyKey] = useState('');

  const fileList = useMemo(
    () =>
      multiple
        ? Array.isArray(selectedFiles)
          ? selectedFiles
          : []
        : selectedFiles instanceof File
          ? [selectedFiles]
          : [],
    [multiple, selectedFiles]
  );

  const previews = useMemo(
    () =>
      fileList.map((file) => ({
        file,
        url: URL.createObjectURL(file),
      })),
    [fileList]
  );

  useEffect(() => {
    return () => {
      previews.forEach((item) => URL.revokeObjectURL(item.url));
    };
  }, [previews]);

  const handleFilesChosen = (chosen) => {
    const candidates = Array.from(chosen || []);
    if (candidates.length === 0) return;

    const errors = [];
    const valid = [];
    candidates.forEach((file) => {
      const err = validateImageFile(file, maxSizeMb);
      if (err) errors.push(err);
      else valid.push(file);
    });

    setValidationError(errors[0] || '');
    if (valid.length === 0) return;

    if (multiple) {
      onChangeFiles([...fileList, ...valid]);
    } else {
      onChangeFiles(valid[0]);
      if (markedForRemoval && onToggleRemoveExisting) {
        onToggleRemoveExisting(false);
      }
    }
  };

  const triggerReplaceExisting = (publicId) => {
    setReplaceTargetPublicId(publicId);
    if (replaceInputRef.current) {
      replaceInputRef.current.value = '';
      replaceInputRef.current.click();
    }
  };

  const handleReplaceFileChosen = async (event) => {
    const file = event.target.files?.[0];
    const targetId = replaceTargetPublicId;
    setReplaceTargetPublicId(null);
    if (!file || !targetId || !onReplaceExistingMedia) return;

    const err = validateImageFile(file, maxSizeMb);
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError('');
    setMediaBusyKey(targetId);
    try {
      await onReplaceExistingMedia(targetId, file);
    } finally {
      setMediaBusyKey('');
    }
  };

  const handleRemoveExisting = async (publicId) => {
    if (!publicId || !onRemoveExistingMedia) return;
    setValidationError('');
    setMediaBusyKey(publicId);
    try {
      await onRemoveExistingMedia(publicId);
    } finally {
      setMediaBusyKey('');
    }
  };

  const hasExistingSingle = !multiple && Boolean(existingUrl);
  const hasExistingMulti = multiple && Array.isArray(existingMedia) && existingMedia.length > 0;
  const hasPending = previews.length > 0;

  return (
    <div className="ls-upload-field">
      <input
        ref={mainInputRef}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
        multiple={multiple}
        disabled={busy}
        className="visually-hidden"
        onChange={(e) => {
          handleFilesChosen(e.target.files);
          e.target.value = '';
        }}
      />

      {multiple && onReplaceExistingMedia && (
        <input
          ref={replaceInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
          disabled={busy || Boolean(mediaBusyKey)}
          className="visually-hidden"
          onChange={handleReplaceFileChosen}
        />
      )}

      {!multiple && (
        <div className="ls-upload-single">
          {hasPending ? (
            <div className="ls-upload-preview-card">
              <img
                src={previews[0].url}
                alt="Selected hotel cover preview"
                className="ls-upload-preview-img"
              />
              <div className="ls-upload-preview-meta">
                <strong>{previews[0].file.name}</strong>
                <span>{formatBytes(previews[0].file.size)} · Ready to upload</span>
              </div>
              <div className="ls-upload-preview-actions">
                <button
                  type="button"
                  className="ls-btn ls-btn--outline ls-btn--sm"
                  disabled={busy}
                  onClick={() => mainInputRef.current?.click()}
                >
                  <FiRefreshCw size={13} aria-hidden="true" />
                  <span>Replace</span>
                </button>
                <button
                  type="button"
                  className="ls-btn ls-btn--ghost ls-btn--sm"
                  disabled={busy}
                  onClick={() => {
                    setValidationError('');
                    onChangeFiles(null);
                  }}
                >
                  <FiX size={14} aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ) : hasExistingSingle && !markedForRemoval ? (
            <div className="ls-upload-preview-card">
              <img
                src={existingUrl}
                alt="Current hotel cover"
                className="ls-upload-preview-img"
              />
              <div className="ls-upload-preview-meta">
                <strong>Saved cover image</strong>
                <span>Preserved unless replaced or removed</span>
              </div>
              <div className="ls-upload-preview-actions">
                <button
                  type="button"
                  className="ls-btn ls-btn--outline ls-btn--sm"
                  disabled={busy}
                  onClick={() => mainInputRef.current?.click()}
                >
                  <FiRefreshCw size={13} aria-hidden="true" />
                  <span>Replace</span>
                </button>
                {onToggleRemoveExisting && (
                  <button
                    type="button"
                    className="ls-btn ls-btn--ghost ls-btn--sm text-danger"
                    disabled={busy}
                    onClick={() => onToggleRemoveExisting(true)}
                  >
                    <FiTrash2 size={13} aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="ls-upload-empty">
              <FiImage size={20} aria-hidden="true" />
              <span>
                {markedForRemoval ? 'Existing cover image marked for removal on save.' : emptyLabel}
              </span>
              <div className="d-flex flex-wrap gap-2 mt-1">
                <button
                  type="button"
                  className="ls-btn ls-btn--outline ls-btn--sm"
                  disabled={busy}
                  onClick={() => mainInputRef.current?.click()}
                >
                  <FiUpload size={13} aria-hidden="true" />
                  <span>{markedForRemoval ? 'Choose replacement image' : 'Select image'}</span>
                </button>
                {markedForRemoval && onToggleRemoveExisting && (
                  <button
                    type="button"
                    className="ls-btn ls-btn--ghost ls-btn--sm"
                    disabled={busy}
                    onClick={() => onToggleRemoveExisting(false)}
                  >
                    <span>Undo remove</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {multiple && (
        <div className="ls-upload-multi">
          {hasExistingMulti && (
            <div className="ls-upload-grid">
              {existingMedia.map((item, idx) => {
                const key = item.publicId || item.url;
                const isItemBusy = mediaBusyKey === item.publicId;
                return (
                  <div key={key} className="ls-upload-thumb">
                    <img
                      src={item.url}
                      alt={item.alt || `Saved room photograph ${idx + 1}`}
                      className="ls-upload-thumb__img"
                    />
                    <div className="ls-upload-thumb__bar">
                      {item.publicId && onReplaceExistingMedia && (
                        <button
                          type="button"
                          className="ls-upload-thumb__btn"
                          title="Replace image"
                          aria-label={`Replace image ${idx + 1}`}
                          disabled={busy || isItemBusy}
                          onClick={() => triggerReplaceExisting(item.publicId)}
                        >
                          <FiRefreshCw size={12} aria-hidden="true" />
                        </button>
                      )}
                      {item.publicId && onRemoveExistingMedia && (
                        <button
                          type="button"
                          className="ls-upload-thumb__btn ls-upload-thumb__btn--danger"
                          title="Remove image"
                          aria-label={`Remove image ${idx + 1}`}
                          disabled={busy || isItemBusy}
                          onClick={() => handleRemoveExisting(item.publicId)}
                        >
                          <FiTrash2 size={12} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {hasPending && (
            <div className="ls-upload-grid">
              {previews.map((item, idx) => (
                <div key={`${item.file.name}-${item.file.size}-${idx}`} className="ls-upload-thumb ls-upload-thumb--pending">
                  <img
                    src={item.url}
                    alt={`Selected upload preview ${idx + 1}`}
                    className="ls-upload-thumb__img"
                  />
                  <span className="ls-upload-thumb__badge">New</span>
                  <div className="ls-upload-thumb__bar">
                    <button
                      type="button"
                      className="ls-upload-thumb__btn ls-upload-thumb__btn--danger"
                      title="Remove from upload queue"
                      aria-label={`Remove queued image ${idx + 1}`}
                      disabled={busy}
                      onClick={() => {
                        const next = fileList.filter((_, fileIdx) => fileIdx !== idx);
                        onChangeFiles(next);
                      }}
                    >
                      <FiX size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!hasExistingMulti && !hasPending && (
            <div className="ls-upload-empty">
              <FiImage size={20} aria-hidden="true" />
              <span>{emptyLabel}</span>
            </div>
          )}

          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-2">
            <button
              type="button"
              className="ls-btn ls-btn--outline ls-btn--sm"
              disabled={busy}
              onClick={() => mainInputRef.current?.click()}
            >
              <FiUpload size={13} aria-hidden="true" />
              <span>{hasExistingMulti || hasPending ? 'Add more images' : 'Upload images'}</span>
            </button>
            <small className="portal-muted">
              JPG, PNG, WebP, AVIF or GIF · max {maxSizeMb} MB each
            </small>
          </div>
        </div>
      )}

      {validationError && (
        <p className="demo-register__error mt-1 mb-0" role="alert">
          {validationError}
        </p>
      )}
    </div>
  );
};

export default ImageUploadField;
