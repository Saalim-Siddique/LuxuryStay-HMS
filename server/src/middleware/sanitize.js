'use strict';

/**
 * Removes MongoDB operator keys ($gt, $where, …) and dotted keys from request
 * bodies so client payloads can never be interpreted as query operators.
 * Values (which may legitimately contain dots, e.g. an email address) are kept.
 */
const SENSITIVE_KEY_PATTERN = /^(password|passwordhash|currentpassword|newpassword|confirmpassword|refreshtoken|accesstoken|token|tokenversion|authorization|cookie|secret|cookiesecret|salt|apikey|privatekey|secretkey)$/i;

const isUnsafeKey = (key) => key.startsWith('$') || key.includes('.');

const scrubValue = (value) => {
  if (Array.isArray(value)) return value.map(scrubValue);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value;

  const cleaned = {};
  for (const [key, entry] of Object.entries(value)) {
    if (isUnsafeKey(key)) continue;
    cleaned[key] = scrubValue(entry);
  }
  return cleaned;
};

/**
 * sanitizeBody – Express middleware. Mutates req.body into a cleaned copy.
 */
const sanitizeBody = (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = scrubValue(req.body);
  }
  return next();
};

/**
 * redactSensitive – deep copy of a value with sensitive fields replaced.
 * Used before writing request context into audit logs.
 */
const redactSensitive = (value, depth = 0) => {
  if (depth > 8) return '[truncated]';
  if (Array.isArray(value)) return value.map((entry) => redactSensitive(entry, depth + 1));
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value;

  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key) || isUnsafeKey(key)) {
      output[key] = '[redacted]';
    } else {
      output[key] = redactSensitive(entry, depth + 1);
    }
  }
  return output;
};

module.exports = { sanitizeBody, redactSensitive };
