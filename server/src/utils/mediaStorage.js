'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { v2: cloudinary } = require('cloudinary');

const AppError = require('./AppError');
const {
  MEDIA_STORAGE_PROVIDER,
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET,
  CLOUDINARY_BASE_FOLDER,
  MAX_UPLOAD_SIZE_MB,
  UPLOAD_LOCAL_DIR,
} = require('../config/env');

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

if (MEDIA_STORAGE_PROVIDER === 'cloudinary') {
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
    secure: true,
  });
}

const hasValidImageSignature = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return true;
  }
  // GIF
  const header6 = buffer.subarray(0, 6).toString('ascii');
  if (header6 === 'GIF87a' || header6 === 'GIF89a') return true;
  // WEBP (RIFF....WEBP)
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  // AVIF (....ftypavif or ....ftypavis)
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') return true;
  }
  return false;
};

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_SIZE_MB * 1024 * 1024,
    files: 10,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new AppError(
          'Unsupported image format. Please upload JPG, PNG, WebP, AVIF, or GIF files.',
          422
        )
      );
    }
    return cb(null, true);
  },
});

const sanitizeFolderSegment = (value = '') =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, '-')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '');

const uploadBufferToCloudinary = (file, folderPath) =>
  new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: folderPath,
        resource_type: 'image',
        use_filename: true,
        unique_filename: true,
      },
      (error, result) => {
        if (error) {
          return reject(
            new AppError(error.message || 'Cloudinary upload failed.', 502)
          );
        }
        return resolve({
          provider: 'cloudinary',
          url: result.secure_url,
          publicId: result.public_id,
          folder: folderPath,
          format: result.format || null,
          width: result.width || null,
          height: result.height || null,
          bytes: result.bytes || file.size,
          originalName: file.originalname,
          mimeType: file.mimetype,
        });
      }
    );

    uploadStream.end(file.buffer);
  });

const extensionForMime = (mimeType = '') => {
  switch (mimeType) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/avif':
      return '.avif';
    case 'image/gif':
      return '.gif';
    default:
      return '.img';
  }
};

const uploadBufferLocally = async (file, folderPath, baseUrl) => {
  const safeSubfolder = sanitizeFolderSegment(folderPath);
  const targetDir = path.join(UPLOAD_LOCAL_DIR, safeSubfolder);
  await fs.promises.mkdir(targetDir, { recursive: true });

  const ext = extensionForMime(file.mimetype);
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.join(targetDir, filename);
  await fs.promises.writeFile(fullPath, file.buffer);

  const relativePath = safeSubfolder ? `${safeSubfolder}/${filename}` : filename;
  const normalizedUrl = `${String(baseUrl || '').replace(/\/+$/, '')}/uploads/${relativePath}`;

  return {
    provider: 'local',
    url: normalizedUrl,
    publicId: relativePath,
    folder: safeSubfolder,
    format: ext.replace('.', ''),
    width: null,
    height: null,
    bytes: file.size,
    originalName: file.originalname,
    mimeType: file.mimetype,
  };
};

const uploadImageFile = async (file, { folder = 'general', baseUrl = '' } = {}) => {
  if (!file || !file.buffer) {
    throw new AppError('No image file provided.', 422);
  }
  if (!hasValidImageSignature(file.buffer)) {
    throw new AppError('The uploaded file is not a valid image.', 422);
  }

  const folderPath = sanitizeFolderSegment(
    MEDIA_STORAGE_PROVIDER === 'cloudinary'
      ? `${CLOUDINARY_BASE_FOLDER}/${folder}`
      : folder
  );

  if (MEDIA_STORAGE_PROVIDER === 'cloudinary') {
    return uploadBufferToCloudinary(file, folderPath);
  }

  return uploadBufferLocally(file, folderPath, baseUrl);
};

const deleteStoredImage = async ({ provider, publicId }) => {
  if (!publicId) return;

  if (provider === 'cloudinary' && MEDIA_STORAGE_PROVIDER === 'cloudinary') {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    } catch {
      // Ignore remote cleanup errors when asset is already removed.
    }
    return;
  }

  if (provider === 'local') {
    const resolved = path.resolve(UPLOAD_LOCAL_DIR, publicId);
    const rootResolved = path.resolve(UPLOAD_LOCAL_DIR);
    if (resolved.startsWith(rootResolved + path.sep)) {
      await fs.promises.unlink(resolved).catch(() => {});
    }
  }
};

module.exports = {
  uploadMiddleware,
  uploadImageFile,
  deleteStoredImage,
  MEDIA_STORAGE_PROVIDER,
};
