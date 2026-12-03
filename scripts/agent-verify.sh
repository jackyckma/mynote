#!/usr/bin/env bash
# L0 typecheck + L1 unit tests. Cloud Agents can run both.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

VERIFY_L0="${VERIFY_L0:-npm run typecheck}"
VERIFY_L1="${VERIFY_L1:-npm test}"

echo "==> agent-verify (project: $ROOT)"
echo "==> L0: $VERIFY_L0"
eval "$VERIFY_L0"
echo "==> L1: $VERIFY_L1"
eval "$VERIFY_L1"
echo "==> agent-verify OK"
