'use strict';

const isCloudinaryImageUrl = (value) =>
  typeof value === 'string' &&
  /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\//i.test(value.trim()) &&
  !/\/(?:demo-pk|demo-seed)(?:\/|$)/i.test(value.trim());

const normalizeCloudinaryImageUrl = (value) => {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  return isCloudinaryImageUrl(url) ? url : '';
};

module.exports = {
  isCloudinaryImageUrl,
  normalizeCloudinaryImageUrl,
};
