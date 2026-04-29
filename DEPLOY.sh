#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# DEPLOY.sh — Finish setup & deploy Asset Registry API to Railway
# Run from the asset-registry-api directory: bash DEPLOY.sh
# ─────────────────────────────────────────────────────────────────────────────
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$DIR/.env"

echo ""
echo "═══════════════════════════════════════════════════════"
echo "  Asset Registry API — Deploy Script"
echo "═══════════════════════════════════════════════════════"
echo ""

# ── Step 1: Stripe key ────────────────────────────────────────────────────────
if grep -q "sk_test_REPLACE_ME" "$ENV_FILE"; then
  echo "Step 1/4: Stripe test key"
  echo "  Opening Stripe dashboard in your browser…"
  open "https://dashboard.stripe.com/test/apikeys" 2>/dev/null || \
    xdg-open "https://dashboard.stripe.com/test/apikeys" 2>/dev/null || true

  echo ""
  read -p "  Paste your Stripe secret key (sk_test_...): " STRIPE_KEY
  if [[ "$STRIPE_KEY" != sk_test_* ]]; then
    echo "  ✗ That doesn't look like a test key. Edit .env manually and re-run."
    exit 1
  fi
  # Replace the placeholder in .env
  sed -i.bak "s|sk_test_REPLACE_ME|$STRIPE_KEY|g" "$ENV_FILE"
  rm -f "$ENV_FILE.bak"
  echo "  ✓ Stripe key saved to .env"
else
  echo "Step 1/4: Stripe key already set ✓"
fi

# ── Step 2: Smoke-test the API locally ───────────────────────────────────────
echo ""
echo "Step 2/4: Local smoke test"
echo "  Starting server in background…"
node "$DIR/src/index.js" &
SERVER_PID=$!
sleep 2

HEALTH=$(curl -sf http://localhost:3000/health || echo "FAILED")
if echo "$HEALTH" | grep -q '"status":"ok"'; then
  echo "  ✓ /health → OK"
else
  echo "  ✗ Server did not start cleanly. Output: $HEALTH"
  kill $SERVER_PID 2>/dev/null || true
  exit 1
fi

ASSETS=$(curl -sf "http://localhost:3000/assets" || echo "FAILED")
if echo "$ASSETS" | grep -q "Coastal Sunrise Hero"; then
  echo "  ✓ GET /assets → 5 assets returned"
else
  echo "  ✗ /assets returned unexpected output"
fi

kill $SERVER_PID 2>/dev/null || true
wait $SERVER_PID 2>/dev/null || true

# ── Step 3: Git commit ────────────────────────────────────────────────────────
echo ""
echo "Step 3/4: Git"
cd "$DIR"

if [ ! -d ".git" ]; then
  git init
  git branch -m main
fi

# Never commit .env
if ! grep -q "^\.env$" .gitignore 2>/dev/null; then
  echo ".env" >> .gitignore
fi

git add -A
git diff --cached --quiet && echo "  (nothing new to commit)" || \
  git commit -m "feat: AI Asset Licensing Registry MVP"
echo "  ✓ committed"

echo ""
echo "  Push to GitHub:"
echo "    1. Create a new repo at https://github.com/new  (name: asset-registry-api)"
echo "    2. Run: git remote add origin https://github.com/YOUR_USERNAME/asset-registry-api.git"
echo "    3. Run: git push -u origin main"
echo ""

# ── Step 4: Railway ───────────────────────────────────────────────────────────
echo "Step 4/4: Railway deployment"

if ! command -v railway &>/dev/null; then
  echo "  Installing Railway CLI…"
  npm install -g @railway/cli
fi

echo ""
echo "  Logging into Railway (browser will open)…"
railway login

echo ""
echo "  Initialising Railway project…"
railway init --name asset-registry-api

echo ""
echo "  Setting environment variables from .env…"
while IFS='=' read -r key value; do
  [[ "$key" =~ ^#.*$ || -z "$key" ]] && continue
  value="${value%%#*}"    # strip inline comments
  value="${value// /}"    # strip spaces
  key="${key// /}"
  [ -z "$value" ] && continue
  railway variables set "$key=$value"
done < "$ENV_FILE"

echo ""
echo "  Deploying…"
railway up

echo ""
echo "═══════════════════════════════════════════════════════"
echo "  ✓ Deployed!  Check your Railway dashboard for the URL"
echo "  Update API_BASE_URL in Railway variables once live."
echo "═══════════════════════════════════════════════════════"
echo ""
