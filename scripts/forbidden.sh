#!/usr/bin/env bash
# Forbidden list: things that must never reach this public repo, checked over the whole history.
# Patterns are generic on purpose: the list itself must not contain the internal values it guards against.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
patterns=(
  'prj_[A-Za-z0-9]{20,}'                 # Vercel project ids
  'team_[A-Za-z0-9]{20,}'                # Vercel team ids
  '[a-z]{20}\.supabase\.co'              # Supabase project hosts
  'service_role'                         # Supabase service role
  'sbp_[A-Za-z0-9]{20,}'                 # Supabase access tokens
  'CG-[A-Za-z0-9]{20,}'                  # CoinGecko keys
  'x-cg-(demo|pro)-api-key[^"]*"\s*:\s*"[A-Za-z0-9-]{12,}'  # a key written next to its header name
  'chartrunner-v2'                       # internal app repository
  'apps/web/'                            # internal app paths
  'chartrunner-private-ops'              # internal worker repository
  'cr-box'                               # internal host
  'BEGIN [A-Z ]*PRIVATE KEY'             # private keys
)
fail=0
revs=$(git rev-list --all)
for p in "${patterns[@]}"; do
  # shellcheck disable=SC2086
  if hits=$(git grep -nIE -e "$p" $revs -- . ':!scripts/forbidden.sh' 2>/dev/null); then
    echo "forbidden pattern found: $p"
    echo "$hits" | head -5
    fail=1
  fi
done
[ "$fail" -eq 0 ] && echo "forbidden list: clean over $(echo "$revs" | wc -l) commits"
exit "$fail"
