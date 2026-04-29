'use strict';

const Stripe = require('stripe');

let _stripe;

function getStripe() {
  if (!_stripe) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY is not set');
    }
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2024-06-20',
    });
  }
  return _stripe;
}

/**
 * Create a Stripe PaymentIntent for a given asset.
 *
 * @param {object} params
 * @param {number} params.amountUsd  – price in USD (will be converted to cents)
 * @param {string} params.assetId    – for metadata
 * @param {string} params.licenseeId – for metadata
 * @param {string} params.assetName  – for Stripe dashboard display
 * @returns {Promise<{ client_secret: string, payment_intent_id: string }>}
 */
async function createPaymentIntent({ amountUsd, assetId, licenseeId, assetName }) {
  const stripe = getStripe();

  const paymentIntent = await stripe.paymentIntents.create({
    amount:   Math.round(amountUsd * 100),   // Stripe uses cents
    currency: 'usd',
    metadata: {
      asset_id:    String(assetId),
      licensee_id: String(licenseeId),
      asset_name:  String(assetName),
    },
    description: `License: ${assetName} (ID ${assetId}) — licensee ${licenseeId}`,
  });

  return {
    client_secret:      paymentIntent.client_secret,
    payment_intent_id:  paymentIntent.id,
  };
}

/**
 * Retrieve a PaymentIntent and confirm it was successfully paid.
 *
 * @param {string} paymentIntentId
 * @returns {Promise<{ confirmed: boolean, metadata: object }>}
 */
async function verifyPaymentIntent(paymentIntentId) {
  const stripe = getStripe();

  const pi = await stripe.paymentIntents.retrieve(paymentIntentId);

  return {
    confirmed: pi.status === 'succeeded',
    metadata:  pi.metadata || {},
    status:    pi.status,
  };
}

module.exports = { createPaymentIntent, verifyPaymentIntent };
