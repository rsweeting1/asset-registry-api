'use strict';

const Airtable = require('airtable');

// ── Client setup ────────────────────────────────────────────────────────────

const base = new Airtable({ apiKey: process.env.AIRTABLE_API_KEY })
  .base(process.env.AIRTABLE_BASE_ID);

const TABLE = process.env.AIRTABLE_TABLE_NAME || 'Assets';

// ── Field name constants ─────────────────────────────────────────────────────
// Keep in sync with the Airtable base definition.

const F = {
  ASSET_ID:           'Asset ID',
  ASSET_NAME:         'Asset Name',
  ASSET_TYPE:         'Asset Type',
  STYLE_TAGS:         'Style Tags',
  USE_CASE:           'Primary Use Case',
  GEN_TOOL:           'Generation Tool Used',
  VERIFIED:           'Verified Creator',
  CREATOR_ID:         'Creator ID',
  PRICE:              'License Price USD',
  FILE_FORMAT:        'File Format',
  RESOLUTION:         'Resolution or Spec',
  PREVIEW_URL:        'Preview URL',
  DELIVERY_FILE:      'Delivery File',
  ATTESTATION_DATE:   'Attestation Date',
  LICENSE_COUNT:      'License Count',
  STATUS:             'Status',
  CONTENT_CREDS:      'Content Credentials JSON',
};

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Safely escape a string value for use inside an Airtable formula.
 * Doubles any single quotes to prevent formula injection.
 */
function esc(val) {
  return String(val).replace(/'/g, "''");
}

/**
 * Build an Airtable filterByFormula string from optional query params.
 * Always restricts to Status = Active.
 */
function buildFilterFormula({ type, style, use_case, max_price, verified_only }) {
  const conditions = [`{${F.STATUS}} = 'Active'`];

  if (type) {
    conditions.push(`{${F.ASSET_TYPE}} = '${esc(type)}'`);
  }
  if (style) {
    // ARRAYJOIN flattens the multi-select so FIND can scan it
    conditions.push(`FIND('${esc(style)}', ARRAYJOIN({${F.STYLE_TAGS}}, ',')) > 0`);
  }
  if (use_case) {
    conditions.push(`FIND('${esc(use_case)}', ARRAYJOIN({${F.USE_CASE}}, ',')) > 0`);
  }
  if (max_price !== undefined && !isNaN(Number(max_price))) {
    conditions.push(`{${F.PRICE}} <= ${Number(max_price)}`);
  }
  if (verified_only === 'true' || verified_only === true) {
    conditions.push(`{${F.VERIFIED}} = TRUE()`);
  }

  return conditions.length === 1
    ? conditions[0]
    : `AND(${conditions.join(', ')})`;
}

/**
 * Map a raw Airtable record to the public response shape for /assets.
 */
function toPublicAsset(record) {
  const f = record.fields;
  return {
    asset_id:             f[F.ASSET_ID],
    airtable_record_id:   record.id,   // needed for increments; not exposed in docs
    asset_name:           f[F.ASSET_NAME] || null,
    asset_type:           f[F.ASSET_TYPE] || null,
    style_tags:           f[F.STYLE_TAGS] || [],
    primary_use_case:     f[F.USE_CASE] || [],
    license_price_usd:    f[F.PRICE] || 0,
    file_format:          f[F.FILE_FORMAT] || null,
    resolution_or_spec:   f[F.RESOLUTION] || null,
    preview_url:          f[F.PREVIEW_URL] || null,
    verified_creator:     f[F.VERIFIED] === true,
    attestation_date:     f[F.ATTESTATION_DATE] || null,
    license_count:        f[F.LICENSE_COUNT] || 0,
    content_credentials:  safeParseJson(f[F.CONTENT_CREDS]),
  };
}

/**
 * Map a raw Airtable record to the full detail shape for /asset/:id.
 * Includes generation tool and creator ID, excludes internal record id.
 */
function toDetailAsset(record) {
  const pub = toPublicAsset(record);
  const f = record.fields;
  return {
    ...pub,
    generation_tool: f[F.GEN_TOOL] || null,
    creator_id:      f[F.CREATOR_ID] || null,
    // Delivery file is an Airtable attachment array; expose first URL if present
    delivery_file_url: extractAttachmentUrl(f[F.DELIVERY_FILE]),
  };
}

function safeParseJson(str) {
  if (!str) return null;
  try { return JSON.parse(str); } catch { return null; }
}

function extractAttachmentUrl(attachments) {
  if (!Array.isArray(attachments) || attachments.length === 0) return null;
  return attachments[0].url || null;
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * List assets with optional filters.
 * @param {object} filters  – { type, style, use_case, max_price, verified_only }
 * @returns {Promise<Array>}
 */
async function listAssets(filters = {}) {
  const formula = buildFilterFormula(filters);
  const records = await base(TABLE)
    .select({
      filterByFormula: formula,
      sort: [{ field: F.ASSET_ID, direction: 'asc' }],
    })
    .all();

  return records.map(toPublicAsset);
}

/**
 * Get a single asset by its Airtable autonumber Asset ID.
 * Returns null if not found.
 * @param {string|number} assetId
 * @returns {Promise<object|null>}
 */
async function getAssetById(assetId) {
  const records = await base(TABLE)
    .select({
      filterByFormula: `{${F.ASSET_ID}} = ${Number(assetId)}`,
      maxRecords: 1,
    })
    .all();

  if (records.length === 0) return null;
  return toDetailAsset(records[0]);
}

/**
 * Get price and record ID for a given asset.
 * Lightweight lookup used by the payment intent endpoint.
 * @param {string|number} assetId
 * @returns {Promise<{ price: number, recordId: string, name: string }|null>}
 */
async function getAssetPrice(assetId) {
  const records = await base(TABLE)
    .select({
      filterByFormula: `AND({${F.ASSET_ID}} = ${Number(assetId)}, {${F.STATUS}} = 'Active')`,
      fields: [F.ASSET_ID, F.ASSET_NAME, F.PRICE],
      maxRecords: 1,
    })
    .all();

  if (records.length === 0) return null;
  return {
    price:    records[0].fields[F.PRICE] || 0,
    recordId: records[0].id,
    name:     records[0].fields[F.ASSET_NAME] || '',
  };
}

/**
 * Increment the License Count for a record and return the delivery URL.
 * @param {string} recordId   – Airtable record ID (rec...)
 * @returns {Promise<{ deliveryUrl: string, licenseCount: number }>}
 */
async function incrementLicenseCount(recordId) {
  // Fetch current count and delivery file
  const record = await base(TABLE).find(recordId);
  const current = record.fields[F.LICENSE_COUNT] || 0;
  const deliveryUrl = extractAttachmentUrl(record.fields[F.DELIVERY_FILE])
    || record.fields[F.PREVIEW_URL]   // MVP fallback: use preview URL
    || null;

  const updated = await base(TABLE).update(recordId, {
    [F.LICENSE_COUNT]: current + 1,
  });

  return {
    deliveryUrl,
    licenseCount: updated.fields[F.LICENSE_COUNT],
  };
}

module.exports = {
  listAssets,
  getAssetById,
  getAssetPrice,
  incrementLicenseCount,
  TABLE,
  F,
};
