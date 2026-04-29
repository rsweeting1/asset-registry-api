'use strict';

const crypto = require('crypto');

const EXPIRY_SECONDS = parseInt(process.env.SIGNED_URL_EXPIRY_SECONDS || '86400', 10);

function getSecret() {
  const secret = process.env.SIGNED_URL_SECRET;
  if (!secret) throw new Error('SIGNED_URL_SECRET is not set');
  return secret;
}

/**
 * Generate a signed, expiring delivery URL for a licensed asset.
 *
 * Format:
 *   {API_BASE_URL}/deliver/{base64url-payload}.{hmac-hex}
 *
 * Payload (JSON, base64url-encoded):
 *   { asset_id, record_id, expiry (unix seconds) }
 *
 * @param {object} params
 * @param {number|string} params.assetId     – numeric Asset ID
 * @param {string}        params.recordId    – Airtable record ID
 * @param {string}        params.baseUrl     – API_BASE_URL
 * @returns {string}  Full signed URL
 */
function generateSignedUrl({ assetId, recordId, baseUrl }) {
  const expiry = Math.floor(Date.now() / 1000) + EXPIRY_SECONDS;
  const payload = Buffer.from(
    JSON.stringify({ asset_id: assetId, record_id: recordId, expiry })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSecret())
    .update(payload)
    .digest('hex');

  return `${baseUrl}/deliver/${payload}.${sig}`;
}

/**
 * Validate a signed delivery token.
 * Throws an Error with a descriptive message if invalid or expired.
 *
 * @param {string} token  – "{payload}.{sig}" portion of the URL
 * @returns {{ asset_id: number, record_id: string, expiry: number }}
 */
function validateSignedToken(token) {
  const dotIndex = token.lastIndexOf('.');
  if (dotIndex === -1) throw new Error('Malformed token');

  const payload = token.slice(0, dotIndex);
  const sig     = token.slice(dotIndex + 1);

  const expected = crypto
    .createHmac('sha256', getSecret())
    .update(payload)
    .digest('hex');

  // Use timingSafeEqual to prevent timing attacks
  const sigBuf      = Buffer.from(sig, 'hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    throw new Error('Invalid token signature');
  }

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    throw new Error('Malformed token payload');
  }

  if (!data.expiry || !data.asset_id || !data.record_id) {
    throw new Error('Incomplete token payload');
  }

  if (Math.floor(Date.now() / 1000) > data.expiry) {
    throw new Error('Delivery link has expired');
  }

  return data;
}

module.exports = { generateSignedUrl, validateSignedToken, EXPIRY_SECONDS };
