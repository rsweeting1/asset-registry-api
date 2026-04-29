'use strict';

const express  = require('express');
const router   = express.Router();
const airtable = require('../services/airtable');

// ── GET /assets ──────────────────────────────────────────────────────────────

/**
 * Query the asset registry with optional filters.
 *
 * Query parameters (all optional):
 *   type          – Image | Video | Design Template | Copy Block
 *   style         – any Style Tag value
 *   use_case      – any Primary Use Case value
 *   max_price     – numeric, filters License Price USD <= value
 *   verified_only – "true" to return only Verified Creator assets
 */
router.get('/', async (req, res) => {
  try {
    const { type, style, use_case, max_price, verified_only } = req.query;

    // Basic validation
    const validTypes = ['Image', 'Video', 'Design Template', 'Copy Block'];
    if (type && !validTypes.includes(type)) {
      return res.status(400).json({
        error: {
          code:    'INVALID_PARAM',
          message: `type must be one of: ${validTypes.join(', ')}`,
        },
      });
    }

    if (max_price !== undefined && isNaN(Number(max_price))) {
      return res.status(400).json({
        error: {
          code:    'INVALID_PARAM',
          message: 'max_price must be a number',
        },
      });
    }

    const assets = await airtable.listAssets({ type, style, use_case, max_price, verified_only });

    // Strip internal airtable_record_id from public response
    const publicAssets = assets.map(({ airtable_record_id, ...rest }) => rest);

    return res.json({
      count:  publicAssets.length,
      assets: publicAssets,
    });
  } catch (err) {
    console.error('[GET /assets]', err.message);
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Failed to query asset registry' },
    });
  }
});

// ── GET /asset/:asset_id ─────────────────────────────────────────────────────

/**
 * Fetch full metadata for a single asset by its numeric Asset ID.
 * Includes content_credentials JSON and generation tool details.
 */
router.get('/:asset_id', async (req, res) => {
  try {
    const { asset_id } = req.params;

    if (isNaN(Number(asset_id))) {
      return res.status(400).json({
        error: { code: 'INVALID_PARAM', message: 'asset_id must be a number' },
      });
    }

    const asset = await airtable.getAssetById(asset_id);

    if (!asset) {
      return res.status(404).json({
        error: { code: 'NOT_FOUND', message: `Asset ${asset_id} not found` },
      });
    }

    // Strip internal field from detail response too
    const { airtable_record_id, ...publicAsset } = asset;

    return res.json({ asset: publicAsset });
  } catch (err) {
    console.error('[GET /asset/:id]', err.message);
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch asset' },
    });
  }
});

module.exports = router;
