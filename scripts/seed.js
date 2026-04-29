#!/usr/bin/env node
/**
 * seed.js — Populate Airtable with 5 placeholder assets.
 *
 * Prerequisites:
 *   1. Create an Airtable base called "Asset Registry" with a table called "Assets"
 *      matching the field spec in README.md (Section: Airtable Base Setup).
 *   2. Copy .env.template to .env and fill in AIRTABLE_API_KEY + AIRTABLE_BASE_ID.
 *   3. Run: node scripts/seed.js
 *
 * This script is idempotent — if a record with the same Asset Name already exists
 * it will be skipped (Airtable does not enforce uniqueness natively, so we check
 * manually to avoid duplicates on re-runs).
 */

'use strict';

require('dotenv').config();
const Airtable = require('airtable');

const REQUIRED = ['AIRTABLE_API_KEY', 'AIRTABLE_BASE_ID'];
const missingEnv = REQUIRED.filter(k => !process.env[k]);
if (missingEnv.length) {
  console.error(`Missing env vars: ${missingEnv.join(', ')}`);
  process.exit(1);
}

const base  = new Airtable({ apiKey: process.env.AIRTABLE_API_KEY }).base(process.env.AIRTABLE_BASE_ID);
const TABLE = process.env.AIRTABLE_TABLE_NAME || 'Assets';

// ── Content Credentials templates ────────────────────────────────────────────

function makeCredentials({
  assetId, creatorId, genTool, genToolPlan, attestationDate, humanContribution,
}) {
  return JSON.stringify({
    platform:                    'AssetRegistry',
    schema_version:              '1.0',
    asset_id:                    assetId,
    creator_id:                  creatorId,
    verified_creator:            true,
    generation_tool:             genTool,
    generation_tool_plan:        genToolPlan,
    attestation_date:            attestationDate,
    human_creative_contribution: humanContribution,
    permitted_tool_confirmed:    true,
    license_history: {
      total_licenses_issued: 0,
      last_licensed:         null,
    },
    dispute_history: {
      takedown_count:  0,
      active_dispute:  false,
    },
  }, null, 2);
}

// ── Placeholder assets ────────────────────────────────────────────────────────

const ASSETS = [
  {
    'Asset Name':               'Coastal Sunrise Hero',
    'Asset Type':               'Image',
    'Style Tags':               ['Lifestyle', 'Warm'],
    'Primary Use Case':         ['Website Hero'],
    'Generation Tool Used':     'DALL-E 3',
    'Verified Creator':         true,
    'Creator ID':               'creator_001',
    'License Price USD':        49,
    'File Format':              'PNG',
    'Resolution or Spec':       '3840x2160 @ 300 DPI',
    'Preview URL':              'https://placehold.co/1200x675/FFD580/333333?text=Coastal+Sunrise+Hero',
    'Attestation Date':         '2025-11-15',
    'License Count':            12,
    'Status':                   'Active',
    'Content Credentials JSON': makeCredentials({
      assetId:           'pending_airtable_autonumber',
      creatorId:         'creator_001',
      genTool:           'DALL-E 3',
      genToolPlan:       'OpenAI API — commercial use license',
      attestationDate:   '2025-11-15',
      humanContribution: 'Original prompt engineering, color grading direction, and crop selection by human creative director.',
    }),
  },
  {
    'Asset Name':               'Urban Tech Reel',
    'Asset Type':               'Video',
    'Style Tags':               ['Tech', 'Corporate'],
    'Primary Use Case':         ['Social Media', 'Ad Creative'],
    'Generation Tool Used':     'Adobe Firefly',
    'Verified Creator':         true,
    'Creator ID':               'creator_002',
    'License Price USD':        149,
    'File Format':              'MP4',
    'Resolution or Spec':       '1920x1080, H.264, 30fps, 15s',
    'Preview URL':              'https://placehold.co/1200x675/1A1A2E/00D4FF?text=Urban+Tech+Reel',
    'Attestation Date':         '2025-12-01',
    'License Count':            5,
    'Status':                   'Active',
    'Content Credentials JSON': makeCredentials({
      assetId:           'pending_airtable_autonumber',
      creatorId:         'creator_002',
      genTool:           'Adobe Firefly',
      genToolPlan:       'Adobe Firefly — Enterprise Commercial License',
      attestationDate:   '2025-12-01',
      humanContribution: 'Scene concept, motion timing direction, and final edit review by human video producer.',
    }),
  },
  {
    'Asset Name':               'Clean Minimal Pitch Deck',
    'Asset Type':               'Design Template',
    'Style Tags':               ['Minimal', 'Corporate'],
    'Primary Use Case':         ['Presentation'],
    'Generation Tool Used':     'Other',
    'Verified Creator':         true,
    'Creator ID':               'creator_003',
    'License Price USD':        79,
    'File Format':              'Figma',
    'Resolution or Spec':       '1920x1080, 20 slides, editable components',
    'Preview URL':              'https://placehold.co/1200x675/F5F5F5/333333?text=Clean+Minimal+Pitch+Deck',
    'Attestation Date':         '2025-10-20',
    'License Count':            34,
    'Status':                   'Active',
    'Content Credentials JSON': makeCredentials({
      assetId:           'pending_airtable_autonumber',
      creatorId:         'creator_003',
      genTool:           'Other',
      genToolPlan:       'Custom generative layout tool — internal commercial use only',
      attestationDate:   '2025-10-20',
      humanContribution: 'Full layout design, typography selection, and component architecture by human UX designer.',
    }),
  },
  {
    'Asset Name':               'SaaS Marketing Email Bundle',
    'Asset Type':               'Copy Block',
    'Style Tags':               ['Editorial', 'Corporate'],
    'Primary Use Case':         ['Marketing Email'],
    'Generation Tool Used':     'Other',
    'Verified Creator':         true,
    'Creator ID':               'creator_004',
    'License Price USD':        29,
    'File Format':              'DOCX',
    'Resolution or Spec':       '6 email templates, ~300 words each',
    'Preview URL':              'https://placehold.co/1200x675/E8F4FD/1A73E8?text=SaaS+Email+Bundle',
    'Attestation Date':         '2026-01-10',
    'License Count':            88,
    'Status':                   'Active',
    'Content Credentials JSON': makeCredentials({
      assetId:           'pending_airtable_autonumber',
      creatorId:         'creator_004',
      genTool:           'Other',
      genToolPlan:       'GPT-4o — OpenAI API commercial license',
      attestationDate:   '2026-01-10',
      humanContribution: 'Brief writing, brand voice guidelines, and final copy review by human copywriter.',
    }),
  },
  {
    'Asset Name':               'Bold Product Launch Banner',
    'Asset Type':               'Image',
    'Style Tags':               ['Bold', 'Abstract'],
    'Primary Use Case':         ['Ad Creative', 'Product Page'],
    'Generation Tool Used':     'Stable Diffusion Commercial',
    'Verified Creator':         false,
    'Creator ID':               'creator_005',
    'License Price USD':        39,
    'File Format':              'PNG',
    'Resolution or Spec':       '2560x1440 @ 72 DPI',
    'Preview URL':              'https://placehold.co/1200x675/FF3366/FFFFFF?text=Bold+Product+Launch+Banner',
    'Attestation Date':         '2026-02-14',
    'License Count':            3,
    'Status':                   'Active',
    'Content Credentials JSON': makeCredentials({
      assetId:           'pending_airtable_autonumber',
      creatorId:         'creator_005',
      genTool:           'Stable Diffusion Commercial',
      genToolPlan:       'Stability AI Membership — commercial use permitted',
      attestationDate:   '2026-02-14',
      humanContribution: 'Composition direction and post-processing color treatment by human designer.',
    }),
  },
];

// ── Seed runner ───────────────────────────────────────────────────────────────

async function getExistingNames() {
  const records = await base(TABLE).select({ fields: ['Asset Name'] }).all();
  return new Set(records.map(r => r.fields['Asset Name']));
}

async function seed() {
  console.log(`Connecting to Airtable base: ${process.env.AIRTABLE_BASE_ID}`);
  console.log(`Table: ${TABLE}\n`);

  let existing;
  try {
    existing = await getExistingNames();
  } catch (err) {
    console.error('Failed to connect to Airtable. Check your API key and base ID.');
    console.error(err.message);
    process.exit(1);
  }

  let created = 0;
  let skipped = 0;

  for (const asset of ASSETS) {
    const name = asset['Asset Name'];
    if (existing.has(name)) {
      console.log(`  SKIP  "${name}" — already exists`);
      skipped++;
      continue;
    }

    try {
      const record = await base(TABLE).create(asset);
      console.log(`  CREATE "${name}" → record ID: ${record.id}`);
      created++;
    } catch (err) {
      console.error(`  ERROR  "${name}": ${err.message}`);
    }
  }

  console.log(`\nDone. Created: ${created}, Skipped: ${skipped}`);
  console.log('\nNote: Update the "asset_id" field in each Content Credentials JSON');
  console.log('record to match the auto-assigned Asset ID once records are created.');
}

seed().catch(err => {
  console.error(err);
  process.exit(1);
});
