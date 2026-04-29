'use strict';

const express  = require('express');
const router   = express.Router();
const crypto   = require('crypto');
const airtable = require('../services/airtable');
const stripe   = require('../services/stripe');

// ── Bypass mode ──────────────────────────────────────────────────────────────
// Set PAYMENT_BYPASS=true in .env to skip Stripe entirely.
// A deterministic fake PaymentIntent ID is returned so POST /license works
// without any payment processor account.
const BYPASS = process.env.PAYMENT_BYPASS === 'true';

// ── POST /create-payment-intent ───────────────────────────────────────────────

/**
 * Create a PaymentIntent for a given asset.
 *
 * Body (JSON):
 *   asset_id    {number|string}  – the numeric Asset ID to license
 *   licensee_id {string}         – identifier for the calling agent or developer
 *
 * Returns:
 *   client_secret      – pass to Stripe to confirm payment (null in bypass mode)
 *   payment_intent_id  – pass to POST /license after payment succeeds
 *   amount_usd         – the charge amount
 *   asset_name         – for display / logging
 *   bypass_mode        – true when PAYMENT_BYPASS=true (no real charge)
 */
router.post('/', async (req, res) => {
  try {
    const { asset_id, licensee_id } = req.body;

    // ── Validate inputs ──────────────────────────────────────────────────────
    if (asset_id === undefined || asset_id === null) {
      return res.status(400).json({
        error: { code: 'MISSING_PARAM', message: 'asset_id is required' },
      });
    }
    if (!licensee_id || String(licensee_id).trim() === '') {
      return res.status(400).json({
        error: { code: 'MISSING_PARAM', message: 'licensee_id is required' },
      });
    }
    if (isNaN(Number(asset_id))) {
      return res.status(400).json({
        error: { code: 'INVALID_PARAM', message: 'asset_id must be a number' },
      });
    }

    // ── Look up the asset price ──────────────────────────────────────────────
    const assetInfo = await airtable.getAssetPrice(asset_id);

    if (!assetInfo) {
      return res.status(404).json({
        error: { code: 'NOT_FOUND', message: `Asset ${asset_id} not found or not active` },
      });
    }

    if (!assetInfo.price || assetInfo.price <= 0) {
      return res.status(422).json({
        error: { code: 'INVALID_PRICE', message: 'Asset has no valid price set' },
      });
    }

    // ── Bypass mode: return a signed fake PaymentIntent ──────────────────────
    if (BYPASS) {
      const fakeId = `pi_bypass_${crypto
        .createHmac('sha256', process.env.SIGNED_URL_SECRET || 'bypass')
        .update(`${asset_id}:${licensee_id}:${Date.now()}`)
        .digest('hex')
        .slice(0, 24)}`;

      console.log(JSON.stringify({
        event: 'payment_intent_bypass',
        asset_id, licensee_id, amount_usd: assetInfo.price,
        payment_intent_id: fakeId,
      }));

      return res.status(201).json({
        payment_intent_id: fakeId,
        client_secret:     null,
        amount_usd:        assetInfo.price,
        asset_name:        assetInfo.name,
        bypass_mode:       true,
      });
    }

    // ── Live mode: create a real Stripe PaymentIntent ─────────────────────────
    const intent = await stripe.createPaymentIntent({
      amountUsd:  assetInfo.price,
      assetId:    asset_id,
      licenseeId: licensee_id,
      assetName:  assetInfo.name,
    });

    return res.status(201).json({
      payment_intent_id: intent.payment_intent_id,
      client_secret:     intent.client_secret,
      amount_usd:        assetInfo.price,
      asset_name:        assetInfo.name,
      bypass_mode:       false,
    });
  } catch (err) {
    console.error('[POST /create-payment-intent]', err.message);
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Failed to create payment intent' },
    });
  }
});

module.exports = router;
