'use strict';

const { PAGINATION } = require('../config/constants');

/**
 * paginate – extracts and clamps page/limit from a query object.
 *
 * Usage in a controller:
 *   const { page, limit, skip } = paginate(req.query);
 *   const docs = await Model.find(filter).skip(skip).limit(limit);
 */
const paginate = (query = {}) => {
  const page = Math.max(1, parseInt(query.page, 10) || PAGINATION.DEFAULT_PAGE);
  const limit = Math.min(
    PAGINATION.MAX_LIMIT,
    Math.max(1, parseInt(query.limit, 10) || PAGINATION.DEFAULT_LIMIT)
  );
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

/**
 * buildPaginationMeta – standard `meta` block for paginated responses.
 */
const buildPaginationMeta = (page, limit, totalCount) => {
  const safeLimit = Math.max(1, parseInt(limit, 10) || PAGINATION.DEFAULT_LIMIT);
  const safePage = Math.max(1, parseInt(page, 10) || PAGINATION.DEFAULT_PAGE);
  const total = Math.max(0, parseInt(totalCount, 10) || 0);

  return {
    page: safePage,
    limit: safeLimit,
    totalCount: total,
    totalPages: total === 0 ? 0 : Math.ceil(total / safeLimit),
    hasNextPage: safePage * safeLimit < total,
    hasPreviousPage: safePage > 1,
  };
};

/**
 * buildSort – whitelist-safe sort parser for list endpoints.
 *
 * @param {string} sort   e.g. "-createdAt"
 * @param {string[]} allowedFields
 * @param {string} fallback
 */
const buildSort = (sort, allowedFields = [], fallback = '-createdAt') => {
  if (!sort || typeof sort !== 'string') return fallback;
  const direction = sort.startsWith('-') ? -1 : 1;
  const field = sort.replace(/^-/, '').trim();
  if (!allowedFields.includes(field)) return fallback;
  return { [field]: direction };
};

module.exports = { paginate, buildPaginationMeta, buildSort };
