# Asset Registry API

An API-first digital asset licensing registry. AI agents (and their developers) query a curated database of pre-made, human-verified, AI-generated assets — images, video clips, design templates, and copy blocks — and license them mid-workflow over HTTP.

**Primary audience:** Developer integrating this API as a callable tool inside an agent framework.  
**Not a consumer product.** There is no frontend, no account portal, no human browsing flow.

---

## Table of Contents

1. [Quickstart](#quickstart)
2. [Airtable Base Setup](#airtable-base-setup)
3. [Environment Variables](#environment-variables)
4. [Running Locally](#running-locally)
5. [Deploying to Railway](#deploying-to-railway)
6. [The Licensing Flow](#the-licensing-flow)
7. [Endpoints](#endpoints)
   - [GET /health](#get-health)
   - [GET /assets](#get-assets)
   - [GET /asset/:asset_id](#get-assetasset_id)
   - [POST /create-payment-intent](#post-create-payment-intent)
   - [POST /license](#post-license)
   - [GET /deliver/:token](#get-delivertoken)
8. [Error Reference](#error-reference)
9. [Content Credentials Schema](#content-credentials-schema)
10. [Agent Integration Guide](#agent-integration-guide)

---

## Quickstart

```bash
# 1. Clone the repo
git clone <your-repo-url>
cd asset-registry-api

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.template .env
# Fill in: AIRTABLE_API_KEY, AIRTABLE_BASE_ID, STRIPE_SECRET_KEY, SIGNED_URL_SECRET

# 4. Create your Airtable base (see below), then seed it
node scripts/seed.js

# 5. Run locally
npm run dev

# 6. Verify it works
curl http://localhost:3000/health
```

---

## Airtable Base Setup

The API reads from and writes to Airtable. You must create the base manually — Airtable's API does not support programmatic base creation.

### Steps

1. Go to [airtable.com](https://airtable.com) and create a new **Workspace**.
2. Inside it, create a new **Base** called `Asset Registry`.
3. Rename the default table to `Assets`.
4. Delete any default fields and create the following fields **in this exact order and with these exact names**:

| Field Name | Airtable Field Type | Notes |
|---|---|---|
| Asset ID | Autonumber | Primary identifier; auto-assigned |
| Asset Name | Single line text | |
| Asset Type | Single select | Options: `Image`, `Video`, `Design Template`, `Copy Block` |
| Style Tags | Multiple select | Options: `Corporate`, `Lifestyle`, `Abstract`, `Minimal`, `Bold`, `Warm`, `Cool`, `Tech`, `Editorial` |
| Primary Use Case | Multiple select | Options: `Website Hero`, `Social Media`, `Marketing Email`, `Presentation`, `Product Page`, `Ad Creative` |
| Generation Tool Used | Single select | Options: `Adobe Firefly`, `DALL-E 3`, `Stable Diffusion Commercial`, `Other` |
| Verified Creator | Checkbox | |
| Creator ID | Single line text | |
| License Price USD | Currency | USD, 2 decimal places |
| File Format | Single select | Options: `PNG`, `TIFF`, `MP4`, `AI`, `PSD`, `Figma`, `TXT`, `DOCX` |
| Resolution or Spec | Single line text | |
| Preview URL | URL | Low-res watermarked thumbnail |
| Delivery File | Attachment | The licensed asset file |
| Attestation Date | Date | ISO date; no time |
| License Count | Number | Integer; default 0 |
| Status | Single select | Options: `Active`, `Suspended`, `Under Review` |
| Content Credentials JSON | Long text | JSON blob; see schema below |

5. Get your **Personal Access Token** from [airtable.com/create/tokens](https://airtable.com/create/tokens). Required scopes: `data.records:read`, `data.records:write`.
6. Copy the **Base ID** from your base URL: `https://airtable.com/appXXXXXXXXXXXXXX/...` — it starts with `app`.
7. Add both to your `.env` file.

### Seed the base

```bash
node scripts/seed.js
```

This creates 5 placeholder assets. Re-running is safe — it skips existing records by name.

---

## Environment Variables

Copy `.env.template` to `.env` and fill in:

| Variable | Required | Description |
|---|---|---|
| `AIRTABLE_API_KEY` | ✅ | Personal Access Token from airtable.com/create/tokens |
| `AIRTABLE_BASE_ID` | ✅ | Base ID from your Airtable base URL (starts with `app`) |
| `AIRTABLE_TABLE_NAME` | no | Table name; defaults to `Assets` |
| `STRIPE_SECRET_KEY` | ✅ | Test mode key from Stripe dashboard (starts with `sk_test_`) |
| `STRIPE_WEBHOOK_SECRET` | no | For future webhook validation |
| `SIGNED_URL_SECRET` | ✅ | Random 32-byte hex string; signs delivery URLs |
| `SIGNED_URL_EXPIRY_SECONDS` | no | Delivery link lifetime; default `86400` (24 h) |
| `API_BASE_URL` | no | Public URL of this API; used in signed delivery URLs |
| `PORT` | no | Port to listen on; Railway injects this automatically |
| `AWS_ACCESS_KEY_ID` | no | Placeholder for future S3 delivery |
| `AWS_SECRET_ACCESS_KEY` | no | Placeholder for future S3 delivery |
| `S3_BUCKET_NAME` | no | Placeholder for future S3 delivery |

Generate a `SIGNED_URL_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Running Locally

```bash
npm install
cp .env.template .env    # fill in values
npm run dev              # nodemon auto-restarts on change
# or
npm start                # production mode
```

---

## Deploying to Railway

1. Push this repo to GitHub.
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub repo.
3. Add all environment variables from `.env` in Railway's Variables tab.
4. Railway detects Node.js via Nixpacks and uses `railway.toml` for the start command.
5. After first deploy, copy the generated URL (e.g. `https://asset-registry-api-production.up.railway.app`) and set it as `API_BASE_URL` in Railway's variables. Redeploy.
6. Verify: `curl https://<your-railway-url>/health`

---

## The Licensing Flow

This is the complete sequence an agent or developer follows to license an asset:

```
Agent                          Asset Registry API              Stripe           Airtable
  |                                   |                           |                |
  |── GET /assets?type=Image ────────>|                           |                |
  |<─ [{asset_id:1, price:49, ...}] ──|                           |                |
  |                                   |                           |                |
  |── POST /create-payment-intent ───>|                           |                |
  |   { asset_id:1, licensee_id:"x" } |──createPaymentIntent()──>|                |
  |                                   |<─ { client_secret, pi_id }|                |
  |<─ { client_secret, pi_id } ───────|                           |                |
  |                                   |                           |                |
  | [Confirm payment out-of-band]      |                           |                |
  | stripe.confirmCardPayment(         |                           |                |
  |   client_secret, card_details)     |──── PaymentIntent ───────>|               |
  |                                   |<───── status=succeeded ────|                |
  |                                   |                           |                |
  |── POST /license ─────────────────>|                           |                |
  |   { asset_id:1,                   |──verifyPaymentIntent()──>|                 |
  |     licensee_id:"x",              |<─ { confirmed:true } ─────|                |
  |     payment_intent_id:"pi_..." }  |                           |                |
  |                                   |────── increment count ───────────────────>|
  |                                   |<───── { licenseCount:13 } ────────────────|
  |<─ { delivery_url, expiry } ───────|                           |                |
  |                                   |                           |                |
  |── GET /deliver/:token ───────────>|                           |                |
  |<─ 302 → actual file URL ──────────|                           |                |
```

**In test mode**, payment confirmation is done via the Stripe API directly (no browser checkout UI needed):

```bash
# After /create-payment-intent, confirm with Stripe's test card
curl https://api.stripe.com/v1/payment_intents/pi_xxx/confirm \
  -u sk_test_YOUR_KEY: \
  -d "payment_method=pm_card_visa"
```

---

## Endpoints

All endpoints accept and return `application/json`. All errors return a standard error object (see [Error Reference](#error-reference)).

---

### GET /health

Returns API status. Used by Railway health checks and uptime monitors.

**Request**

```bash
curl https://<API_BASE_URL>/health
```

**Response 200**

```json
{
  "status": "ok",
  "timestamp": "2026-04-28T12:00:00.000Z",
  "version": "1.0.0"
}
```

---

### GET /assets

Query the registry. Returns a filtered list of active assets.

**Query Parameters** (all optional)

| Parameter | Type | Description |
|---|---|---|
| `type` | string | Filter by asset type: `Image`, `Video`, `Design Template`, `Copy Block` |
| `style` | string | Filter by style tag: `Corporate`, `Lifestyle`, `Abstract`, `Minimal`, `Bold`, `Warm`, `Cool`, `Tech`, `Editorial` |
| `use_case` | string | Filter by primary use case: `Website Hero`, `Social Media`, `Marketing Email`, `Presentation`, `Product Page`, `Ad Creative` |
| `max_price` | number | Return only assets with `license_price_usd` ≤ this value |
| `verified_only` | boolean string | If `"true"`, return only assets from verified creators |

**Request**

```bash
# All verified images under $100
curl "https://<API_BASE_URL>/assets?type=Image&verified_only=true&max_price=100"
```

**Response 200**

```json
{
  "count": 2,
  "assets": [
    {
      "asset_id": 1,
      "asset_name": "Coastal Sunrise Hero",
      "asset_type": "Image",
      "style_tags": ["Lifestyle", "Warm"],
      "primary_use_case": ["Website Hero"],
      "license_price_usd": 49,
      "file_format": "PNG",
      "resolution_or_spec": "3840x2160 @ 300 DPI",
      "preview_url": "https://example.com/previews/coastal-sunrise-hero.jpg",
      "verified_creator": true,
      "attestation_date": "2025-11-15",
      "license_count": 12,
      "content_credentials": {
        "platform": "AssetRegistry",
        "schema_version": "1.0",
        "asset_id": 1,
        "creator_id": "creator_001",
        "verified_creator": true,
        "generation_tool": "DALL-E 3",
        "generation_tool_plan": "OpenAI API — commercial use license",
        "attestation_date": "2025-11-15",
        "human_creative_contribution": "Original prompt engineering, color grading direction...",
        "permitted_tool_confirmed": true,
        "license_history": { "total_licenses_issued": 12, "last_licensed": null },
        "dispute_history": { "takedown_count": 0, "active_dispute": false }
      }
    }
  ]
}
```

**Response fields**

| Field | Type | Description |
|---|---|---|
| `count` | integer | Number of results returned |
| `assets` | array | Array of asset objects |
| `asset_id` | integer | Numeric ID (use this in all other calls) |
| `asset_name` | string | Human-readable name |
| `asset_type` | string | Image \| Video \| Design Template \| Copy Block |
| `style_tags` | string[] | Style descriptors |
| `primary_use_case` | string[] | Intended placement/use |
| `license_price_usd` | number | Price in USD |
| `file_format` | string | Delivery format |
| `resolution_or_spec` | string | Dimensions, duration, or other spec |
| `preview_url` | string | Watermarked low-res thumbnail URL |
| `verified_creator` | boolean | Whether the creator is verified |
| `attestation_date` | string | ISO date of original attestation |
| `license_count` | integer | Total times this asset has been licensed |
| `content_credentials` | object | Full Content Credentials record (see schema below) |

---

### GET /asset/:asset_id

Full detail for a single asset, including generation tool and creator metadata.

**Path Parameter**

| Parameter | Type | Description |
|---|---|---|
| `asset_id` | integer | The numeric Asset ID |

**Request**

```bash
curl "https://<API_BASE_URL>/asset/1"
```

**Response 200**

```json
{
  "asset": {
    "asset_id": 1,
    "asset_name": "Coastal Sunrise Hero",
    "asset_type": "Image",
    "style_tags": ["Lifestyle", "Warm"],
    "primary_use_case": ["Website Hero"],
    "license_price_usd": 49,
    "file_format": "PNG",
    "resolution_or_spec": "3840x2160 @ 300 DPI",
    "preview_url": "https://example.com/previews/coastal-sunrise-hero.jpg",
    "verified_creator": true,
    "attestation_date": "2025-11-15",
    "license_count": 12,
    "content_credentials": { "...": "..." },
    "generation_tool": "DALL-E 3",
    "creator_id": "creator_001",
    "delivery_file_url": null
  }
}
```

Additional fields vs. `/assets`:

| Field | Type | Description |
|---|---|---|
| `generation_tool` | string | Tool used to generate the asset |
| `creator_id` | string | Opaque creator identifier |
| `delivery_file_url` | string\|null | Raw attachment URL (null until file is uploaded in Airtable) |

---

### POST /create-payment-intent

Create a Stripe PaymentIntent for a given asset. Returns a `client_secret` the caller uses to confirm payment.

**Request Body** (JSON)

| Field | Type | Required | Description |
|---|---|---|---|
| `asset_id` | integer | ✅ | The Asset ID to license |
| `licensee_id` | string | ✅ | Identifier for the calling agent or developer |

**Request**

```bash
curl -X POST "https://<API_BASE_URL>/create-payment-intent" \
  -H "Content-Type: application/json" \
  -d '{
    "asset_id": 1,
    "licensee_id": "agent_abc123"
  }'
```

**Response 201**

```json
{
  "payment_intent_id": "pi_3PzXXXXXXXXXXXXX",
  "client_secret": "pi_3PzXXXXXXXXXXXXX_secret_XXXXXXXXXX",
  "amount_usd": 49,
  "asset_name": "Coastal Sunrise Hero"
}
```

**Response fields**

| Field | Type | Description |
|---|---|---|
| `payment_intent_id` | string | Stripe PaymentIntent ID (pass to POST /license) |
| `client_secret` | string | Used to confirm payment via Stripe SDK or API |
| `amount_usd` | number | Charge amount in USD |
| `asset_name` | string | Name of the asset being licensed |

**Confirming payment in test mode (API-to-API)**

```bash
# Use Stripe's built-in test payment method
curl https://api.stripe.com/v1/payment_intents/<payment_intent_id>/confirm \
  -u <STRIPE_SECRET_KEY>: \
  -d "payment_method=pm_card_visa"
```

Available test payment methods: `pm_card_visa`, `pm_card_mastercard`. See [Stripe test cards](https://stripe.com/docs/testing).

---

### POST /license

Issue a license for an asset after payment is confirmed. Verifies the PaymentIntent with Stripe, increments the asset's License Count in Airtable, and returns a signed expiring delivery URL.

**Request Body** (JSON)

| Field | Type | Required | Description |
|---|---|---|---|
| `asset_id` | integer | ✅ | The Asset ID to license |
| `licensee_id` | string | ✅ | Identifier for the calling agent or developer |
| `use_case_description` | string | ✅ | Brief description of intended use (logged for compliance) |
| `payment_intent_id` | string | ✅ | Stripe PaymentIntent ID returned by /create-payment-intent |

**Request**

```bash
curl -X POST "https://<API_BASE_URL>/license" \
  -H "Content-Type: application/json" \
  -d '{
    "asset_id": 1,
    "licensee_id": "agent_abc123",
    "use_case_description": "Website hero image for product launch landing page",
    "payment_intent_id": "pi_3PzXXXXXXXXXXXXX"
  }'
```

**Response 200**

```json
{
  "status": "licensed",
  "asset_id": 1,
  "asset_name": "Coastal Sunrise Hero",
  "licensee_id": "agent_abc123",
  "payment_intent_id": "pi_3PzXXXXXXXXXXXXX",
  "license_count": 13,
  "delivery_url": "https://<API_BASE_URL>/deliver/eyJhc3NldF9pZCI6...<token>",
  "delivery_url_expiry": "2026-04-29T12:00:00.000Z",
  "raw_delivery_url": "https://dl.airtable.com/..."
}
```

**Response fields**

| Field | Type | Description |
|---|---|---|
| `status` | string | Always `"licensed"` on success |
| `asset_id` | integer | The licensed asset |
| `asset_name` | string | Human-readable name |
| `licensee_id` | string | The licensee identifier you provided |
| `payment_intent_id` | string | The Stripe PaymentIntent that was verified |
| `license_count` | integer | Updated total license count for this asset |
| `delivery_url` | string | Signed, expiring URL to download the asset (24 h by default) |
| `delivery_url_expiry` | string | ISO 8601 datetime when the delivery URL expires |
| `raw_delivery_url` | string | Direct file URL (present in MVP; remove in production once S3 is wired) |

**Validation logic**

1. All four body fields are required and non-empty.
2. `payment_intent_id` must begin with `pi_`.
3. The PaymentIntent is retrieved from Stripe — status must be `succeeded`.
4. The `asset_id` in the PaymentIntent metadata is cross-checked against the request.
5. License Count is incremented atomically in Airtable.
6. A signed delivery token is generated using HMAC-SHA256.

---

### GET /deliver/:token

Redeem a signed delivery URL returned by `POST /license`. Validates the HMAC signature, checks expiry, and redirects (302) to the actual asset file.

**Path Parameter**

| Parameter | Type | Description |
|---|---|---|
| `token` | string | The signed token portion of the `delivery_url` |

**Request**

```bash
# Use the full delivery_url from POST /license directly — curl follows redirects
curl -L "https://<API_BASE_URL>/deliver/<token>"
```

**Successful response**: HTTP 302 redirect to the delivery file URL.

**Error responses**

| HTTP Status | Code | Cause |
|---|---|---|
| 401 | `INVALID_DELIVERY_TOKEN` | Bad signature, expired link, or malformed token |
| 404 | `NOT_FOUND` | Asset no longer exists in registry |
| 404 | `NO_DELIVERY_FILE` | Asset record has no file attachment yet |

---

## Error Reference

All error responses follow this structure:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable description"
  }
}
```

| Code | HTTP | Meaning |
|---|---|---|
| `MISSING_PARAM` | 400 | A required query parameter is absent |
| `MISSING_PARAMS` | 400 | One or more required body fields are absent |
| `INVALID_PARAM` | 400 | A parameter value is malformed or out of range |
| `NOT_FOUND` | 404 | Asset ID does not exist or is not active |
| `PAYMENT_VERIFICATION_FAILED` | 402 | Could not retrieve PaymentIntent from Stripe |
| `PAYMENT_NOT_CONFIRMED` | 402 | PaymentIntent status is not `succeeded` |
| `ASSET_MISMATCH` | 400 | PaymentIntent was created for a different asset |
| `INVALID_DELIVERY_TOKEN` | 401 | Delivery URL token is invalid or expired |
| `NO_DELIVERY_FILE` | 404 | Asset has no file attachment in Airtable |
| `INVALID_PRICE` | 422 | Asset price is missing or zero |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

---

## Content Credentials Schema

Every asset in the registry carries a Content Credentials JSON record. This documents the provenance, generation tool, and license history for the asset.

```json
{
  "platform": "AssetRegistry",
  "schema_version": "1.0",
  "asset_id": 1,
  "creator_id": "creator_001",
  "verified_creator": true,
  "generation_tool": "DALL-E 3",
  "generation_tool_plan": "OpenAI API — commercial use license",
  "attestation_date": "2025-11-15",
  "human_creative_contribution": "Original prompt engineering, color grading direction, and crop selection by human creative director.",
  "permitted_tool_confirmed": true,
  "license_history": {
    "total_licenses_issued": 12,
    "last_licensed": null
  },
  "dispute_history": {
    "takedown_count": 0,
    "active_dispute": false
  }
}
```

**Fields**

| Field | Type | Description |
|---|---|---|
| `platform` | string | Registry identifier |
| `schema_version` | string | Schema version for forward compatibility |
| `asset_id` | integer | Numeric asset ID |
| `creator_id` | string | Opaque creator identifier |
| `verified_creator` | boolean | Whether this creator is KYC-verified |
| `generation_tool` | string | AI tool used to generate the asset |
| `generation_tool_plan` | string | Specific plan/license under which the tool was used |
| `attestation_date` | string | Date of original attestation (ISO 8601) |
| `human_creative_contribution` | string | Description of human creative input |
| `permitted_tool_confirmed` | boolean | Creator confirmed tool permits commercial licensing |
| `license_history.total_licenses_issued` | integer | Mirrors License Count field |
| `license_history.last_licensed` | string\|null | ISO datetime of last license issuance |
| `dispute_history.takedown_count` | integer | Number of takedown requests received |
| `dispute_history.active_dispute` | boolean | Whether an active dispute is in progress |

---

## Agent Integration Guide

This section is for developers wiring this API as a callable tool inside an agent framework (LangChain, OpenAI Function Calling, Anthropic Tool Use, CrewAI, etc.).

### Tool definitions (OpenAI function calling format)

```json
[
  {
    "name": "search_assets",
    "description": "Search the asset registry for licensed AI-generated assets. Returns available assets matching the query.",
    "parameters": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "enum": ["Image", "Video", "Design Template", "Copy Block"],
          "description": "Asset type to filter by"
        },
        "style": {
          "type": "string",
          "description": "Style tag to filter by (Corporate, Lifestyle, Minimal, Bold, etc.)"
        },
        "use_case": {
          "type": "string",
          "description": "Primary use case (Website Hero, Social Media, Ad Creative, etc.)"
        },
        "max_price": {
          "type": "number",
          "description": "Maximum license price in USD"
        },
        "verified_only": {
          "type": "boolean",
          "description": "If true, only return assets from verified creators"
        }
      }
    }
  },
  {
    "name": "license_asset",
    "description": "License a specific asset. Handles the full payment and licensing flow. Returns a download URL valid for 24 hours.",
    "parameters": {
      "type": "object",
      "properties": {
        "asset_id": { "type": "integer", "description": "The asset ID from search_assets" },
        "licensee_id": { "type": "string", "description": "Your agent or system identifier" },
        "use_case_description": { "type": "string", "description": "What you will use this asset for" }
      },
      "required": ["asset_id", "licensee_id", "use_case_description"]
    }
  }
]
```

### Minimal integration implementation

```javascript
const BASE_URL = 'https://<your-api-url>';
const STRIPE_KEY = 'sk_test_...';

async function searchAssets(params) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${BASE_URL}/assets?${qs}`);
  return res.json();
}

async function licenseAsset({ asset_id, licensee_id, use_case_description }) {
  // Step 1: Create payment intent
  const piRes = await fetch(`${BASE_URL}/create-payment-intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ asset_id, licensee_id }),
  });
  const { payment_intent_id, client_secret } = await piRes.json();

  // Step 2: Confirm payment (in prod, use Stripe.js; in API-to-API test mode, use the Stripe API)
  await fetch(`https://api.stripe.com/v1/payment_intents/${payment_intent_id}/confirm`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${STRIPE_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'payment_method=pm_card_visa',
  });

  // Step 3: Issue the license
  const licRes = await fetch(`${BASE_URL}/license`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ asset_id, licensee_id, use_case_description, payment_intent_id }),
  });
  return licRes.json();
  // Returns: { delivery_url, delivery_url_expiry, ... }
}
```

### Recommended agent prompt context

Include the following context block in your system prompt when giving an agent access to these tools:

```
You have access to a licensed AI asset registry. When a task requires an image, video, 
design template, or copy block:
1. Call search_assets with appropriate type/style/use_case filters.
2. Select the best matching asset based on price, style, and use case.
3. Call license_asset with the chosen asset_id.
4. Use the delivery_url from the response to access the file. The URL is valid for 24 hours.
Only license assets you intend to use — each license is logged and billed.
```

---

## Notes on MVP Limitations

- **Delivery files**: In MVP, if no file is attached in Airtable, the API returns the preview URL as the delivery URL. Upload real files to the `Delivery File` attachment field in Airtable to enable true delivery.
- **S3**: The `AWS_*` env vars are placeholders. A production deployment should upload delivery files to S3 and have `/deliver/:token` generate presigned S3 URLs rather than redirecting to Airtable attachment URLs.
- **Authentication**: No API key auth is implemented at MVP. Add a middleware layer before going to production.
- **Webhooks**: `STRIPE_WEBHOOK_SECRET` is reserved for future Stripe webhook handling (e.g., to handle asynchronous payment methods).
- **Transaction ledger**: License events are currently logged to stdout. A production implementation should write to a dedicated Airtable `Transactions` table or a database.
