class PlatformError extends Error {
  constructor(message, statusCode = 502, code = 'UPSTREAM_ERROR') {
    super(message);
    this.name = 'PlatformError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const notFound = (message) => new PlatformError(message, 404, 'NOT_FOUND');
const privateProfile = (message) => new PlatformError(message, 403, 'PRIVATE');
const rateLimited = (message) => new PlatformError(message, 429, 'RATE_LIMITED');
const upstream = (message) => new PlatformError(message, 502, 'UPSTREAM_ERROR');
const invalidInput = (message) => new PlatformError(message, 400, 'INVALID_INPUT');

module.exports = {
  PlatformError,
  notFound,
  privateProfile,
  rateLimited,
  upstream,
  invalidInput,
};