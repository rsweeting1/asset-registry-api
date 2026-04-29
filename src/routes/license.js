'use strict';

const express     = require('express');
const router      = express.Router();
const airtable    = require('../services/airtable');
const stripeService = require('../services/stripe');
const { generateSignedUrl } = require('../utils/signedUrl');

const BYPASS = process.env.PAYMENT_BYPASS === 'true';

// ── POST /license ────────────────────────────────────────────────────────────

/**
 * License an asset after payment is confirmed.
 *
 * Body (JSON):
 *   asset_id              {number|string}  – the numeric Asset ID
 *   licensee_id           {string}         – identifier for the calling agent/developer
 *   use_case_description  {string}         – brief description of intended use
 *   payment_intent_id     {string}         – Stripe PaymentIntent ID (pi_...)
 *
 * Flow:
 *   1. Validate inputs
 *   2. Fetch asset record (need price + record ID)
 *   3. Verify PaymentIntent with Stripe — must be status=succeeded
 *   4. Cross-check that the PaymentIntent was created for this asset
 *   5. Increment license_count in Airtable
 *   6. Return a signed, expiring delivery URL
 */
router.post('/', async (req, res) => {
  try {
    const { asset_id, licensee_id, use_case_description, payment_intent_id } = req.body;

    // ── 1. Validate inputs ───────────────────────────────────────────────────
    const missing = ['asset_id', 'licensee_id', 'use_case_description', 'payment_intent_id']
      .filter(k => req.body[k] === undefined || req.body[k] === null || String(req.body[k]).trim() === '');

    if (missing.length > 0) {
      return res.status(400).json({
        error: {
          code:    'MISSING_PARAMS',
          message: `Missing required fields: ${missing.join(', ')}`,
        },
      });
    }

    if (isNaN(Number(asset_id))) {
      return res.status(400).json({
        error: { code: 'INVALID_PARAM', message: 'asset_id must be a number' },
      });
    }

    if (!String(payment_intent_id).startsWith('pi_')) {
      return res.status(400).json({
        error: { code: 'INVALID_PARAM', message: 'payment_intent_id must start with pi_' },
      });
    }

    // ── 2. Fetch asset ───────────────────────────────────────────────────────
    const assetInfo = await airtable.getAssetPrice(asset_id);

    if (!assetInfo) {
      return res.status(404).json({
        error: { code: 'NOT_FOUND', message: `Asset ${asset_id} not found or not active` },
      });
    }

    // ── 3 & 4. Verify payment ─────────────────────────────────────────────────
    if (BYPASS) {
      // Bypass mode: trust the payment_intent_id from /create-payment-intent
      // No Stripe account required. Log for audit trail.
      console.log(JSON.stringify({
        event: 'license_bypass_payment_accepted',
        asset_id, payment_intent_id,
      }));
    } else {
      // Live mode: verify with Stripe
      let verification;
      try {
        verification = await stripeService.verifyPaymentIntent(payment_intent_id);
      } catch (stripeErr) {
        console.error('[POST /license] Stripe verification failed:', stripeErr.message);
        return res.status(402).json({
          error: {
            code:    'PAYMENT_VERIFICATION_FAILED',
            message: 'Could not verify payment intent with Stripe',
          },
        });
      }

      if (!verification.confirmed) {
        return res.status(402).json({
          error: {
            code:    'PAYMENT_NOT_CONFIRMED',
            message: `Payment intent status is "${verification.status}" — must be "succeeded"`,
          },
        });
      }

      // Cross-check payment intent was for this asset
      const piAssetId = verification.metadata.asset_id;
      if (piAssetId && String(piAssetId) !== String(asset_id)) {
        return res.status(400).json({
          error: {
            code:    'ASSET_MISMATCH',
            message: `Payment intent was created for asset ${piAssetId}, not asset ${asset_id}`,
          },
        });
      }
    }

    // ── 5. Increment license count ───────────────────────────────────────────
    const { deliveryUrl, licenseCount } = await airtable.incrementLicenseCount(assetInfo.recordId);

    // ── 6. Generate signed delivery URL ──────────────────────────────────────
    const baseUrl    = process.env.API_BASE_URL || 'http://localhost:3000';
    const signedUrl  = generateSignedUrl({
      assetId:  asset_id,
      recordId: assetInfo.recordId,
      baseUrl,
    });

    // Log the transaction (in production you'd persist this to a ledger table)
    console.log(JSON.stringify({
      event:                'license_issued',
      asset_id:             asset_id,
      asset_name:           assetInfo.name,
      licensee_id:          licensee_id,
      use_case_description: use_case_description,
      payment_intent_id:    payment_intent_id,
      license_count:        licenseCount,
      timestamp:            new Date().toISOString(),
    }));

    return res.status(200).json({
      status:              'licensed',
      asset_id:            Number(asset_id),
      asset_name:          assetInfo.name,
      licensee_id:         licensee_id,
      payment_intent_id:   payment_intent_id,
      license_count:       licenseCount,
      delivery_url:        signedUrl,
      delivery_url_expiry: new Date(
        Date.now() + parseInt(process.env.SIGNED_URL_EXPIRY_SECONDS || '86400', 10) * 1000
      ).toISOString(),
      // raw_delivery_url is included so integrators can test before S3 is wired up
      // Remove this field once you have real S3 delivery configured
      raw_delivery_url:    deliveryUrl,
    });
  } catch (err) {
    console.error('[POST /license]', err.message);
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Failed to process license' },
    });
  }
});

module.exports = router;
