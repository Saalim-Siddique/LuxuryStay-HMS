import axios from 'axios';

/**
 * Centralized Axios client for LuxuryStay HMS.
 *
 * Security model:
 *  - Access token is stored in module memory ONLY (never localStorage/sessionStorage).
 *  - Refresh token is an httpOnly cookie managed by the Express API under /api/v1/auth.
 *  - Concurrent 401s share one in-flight /auth/refresh call to prevent refresh races.
 */

const BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1').replace(/\/+$/, '');

let _accessToken = null;
let _onUnauthorized = null;
let _refreshPromise = null;

export const setAccessToken = (token) => {
  _accessToken = token || null;
};

export const getAccessToken = () => _accessToken;

export const clearAccessToken = () => {
  _accessToken = null;
};

export const setOnUnauthorized = (handler) => {
  _onUnauthorized = typeof handler === 'function' ? handler : null;
};

/**
 * Extracts a normalized Error instance from an Axios error, preserving
 * HTTP status, backend message, and validation field errors.
 */
export const normalizeApiError = (error) => {
  if (!error) return new Error('An unexpected error occurred.');
  if (error.isNormalizedApiError) return error;

  const status = error.response?.status || 0;
  const payload = error.response?.data;
  const fieldErrorsList = Array.isArray(payload?.errors) ? payload.errors : [];
  const fieldErrors = {};

  fieldErrorsList.forEach((item) => {
    if (item?.field && item?.message && !fieldErrors[item.field]) {
      fieldErrors[item.field] = item.message;
    }
  });

  let message = payload?.message || error.message || 'Request failed.';
  if (status === 422 && fieldErrorsList.length > 0 && payload?.message === 'Validation failed.') {
    message = fieldErrorsList.map((item) => item.message).filter(Boolean).join(' ');
  } else if (!error.response && error.code === 'ECONNABORTED') {
    message = 'Request timed out. Please check your connection and try again.';
  } else if (!error.response) {
    message = 'Unable to reach the LuxuryStay server. Verify the API server is running.';
  }

  const normalized = new Error(message);
  normalized.isNormalizedApiError = true;
  normalized.status = status;
  normalized.fieldErrors = fieldErrors;
  normalized.errors = fieldErrorsList;
  normalized.raw = error;
  return normalized;
};

/**
 * Normalizes a paginated backend envelope:
 *   { success: true, message, data: { [key]: [...] }, meta: { page, limit, totalCount, totalPages, ... } }
 */
export const unwrapPaginated = (responseBody, collectionKey) => {
  const data = responseBody?.data || {};
  const items = Array.isArray(data[collectionKey]) ? data[collectionKey] : [];
  const meta = responseBody?.meta || {
    page: 1,
    limit: items.length || 20,
    totalCount: items.length,
    totalPages: items.length > 0 ? 1 : 0,
    hasNextPage: false,
    hasPreviousPage: false,
  };
  return { items, meta, data };
};

/**
 * Fetches all pages for a paginated public listing endpoint.
 */
export const fetchAllPages = async (fetchPage, params = {}) => {
  const first = await fetchPage({ ...params, page: 1, limit: 100 });
  const totalPages = Number(first?.meta?.totalPages || 1);
  if (totalPages <= 1) return first;

  const restPages = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, idx) =>
      fetchPage({ ...params, page: idx + 2, limit: 100 })
    )
  );
  return {
    ...first,
    items: [
      ...(first.items || []),
      ...restPages.flatMap((res) => res?.items || []),
    ],
  };
};

const api = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
});

const inFlightGetRequests = new Map();
const axiosGet = api.get.bind(api);

api.get = (url, config = {}) => {
  if (config.signal || config.cancelToken || config.responseType || config.adapter) {
    return axiosGet(url, config);
  }

  const requestUrl = api.getUri({ url, params: config.params });
  const authorization =
    config.headers?.Authorization || config.headers?.authorization || getAccessToken() || '';
  const key = `${authorization}:${requestUrl}`;
  const existingRequest = inFlightGetRequests.get(key);
  if (existingRequest) return existingRequest;

  const request = axiosGet(url, config).finally(() => {
    if (inFlightGetRequests.get(key) === request) inFlightGetRequests.delete(key);
  });
  inFlightGetRequests.set(key, request);
  return request;
};

const AUTH_NO_REFRESH_PATHS = [
  '/auth/refresh',
  '/auth/login',
  '/auth/login/guest',
  '/auth/register/guest',
  '/auth/logout',
];

const shouldSkipRefresh = (config) => {
  if (!config || config._retry || config.skipAuthRefresh) return true;
  const url = String(config.url || '');
  return AUTH_NO_REFRESH_PATHS.some((path) => url.includes(path));
};

export const requestSessionRefresh = async () => {
  if (_refreshPromise) return _refreshPromise;

  _refreshPromise = api
    .post('/auth/refresh', undefined, { skipAuthRefresh: true })
    .then(({ data }) => {
      const token = data?.data?.accessToken || null;
      const user = data?.data?.user || null;
      setAccessToken(token);
      return { accessToken: token, user };
    })
    .finally(() => {
      _refreshPromise = null;
    });

  return _refreshPromise;
};

api.interceptors.request.use(
  (config) => {
    // Avoid serializing `null` into JSON "null" under strict backend JSON parsing.
    if (config.data === null) {
      config.data = undefined;
    }
    const token = getAccessToken();
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(normalizeApiError(error))
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && !shouldSkipRefresh(originalRequest)) {
      originalRequest._retry = true;
      const hadSession = Boolean(getAccessToken());

      try {
        const refreshed = await requestSessionRefresh();
        if (!refreshed?.accessToken) {
          throw new Error('Session refresh did not return an access token.');
        }
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${refreshed.accessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        clearAccessToken();
        if (hadSession && _onUnauthorized) {
          _onUnauthorized();
        }
        return Promise.reject(normalizeApiError(refreshError));
      }
    }

    return Promise.reject(normalizeApiError(error));
  }
);

export default api;
