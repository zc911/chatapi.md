#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HISTORY_FILE="$SCRIPT_DIR/../../data/seed-history.json"
KV_ID="$(grep '^id' "$SCRIPT_DIR/../wrangler.toml" | head -1 | sed 's/.*"\(.*\)".*/\1/')"

echo "Seeding prices:history to KV namespace $KV_ID ..."
npx wrangler kv:key put --namespace-id="$KV_ID" "prices:history" "$(cat "$HISTORY_FILE")"
echo "Done."
