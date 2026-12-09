#!/usr/bin/env bash
# Forbidden list: things that must never reach this public repo, checked over the whole history: file contents
# (text and binary, case-insensitive) and commit messages and authors.
# Patterns are generic on purpose: the list itself must not contain the internal values it guards against.
# Exit 0 = clean, 1 = a pattern was found, 2 = the scan itself failed (never read as clean).
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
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
  'ssjjul3/'                             # legacy repositories
  'cr-box'                               # internal host
  '-git-[a-z0-9-]+\.vercel\.app'         # preview deployments
  'BEGIN [A-Z ]*PRIVATE KEY'             # private keys
  '\[ *([0-9]{1,3} *, *){63}[0-9]{1,3} *\]'  # Solana keypair as a JSON array of 64 bytes
)
self=(':!scripts/forbidden.sh' ':!scripts/forbidden-selftest.sh')
fail=0
mapfile -t revs < <(git rev-list --all) || exit 2
if [ "${#revs[@]}" -eq 0 ]; then echo "no commits"; exit 0; fi
for p in "${patterns[@]}"; do
  # Commits in chunks, so a long history never hits the argument limit. git grep: 0 = found, 1 = none, else error.
  for ((i = 0; i < ${#revs[@]}; i += 200)); do
    out=$(git grep -n -i -a -E -e "$p" "${revs[@]:i:200}" -- . "${self[@]}" 2>&1); rc=$?
    if [ "$rc" -eq 0 ]; then echo "forbidden pattern in files: $p"; echo "$out" | head -5; fail=1; break
    elif [ "$rc" -ne 1 ]; then echo "scan failed (git grep $rc): $out" | head -3; exit 2; fi
  done
  if git log --all --format='%H %an <%ae> %cn <%ce>%n%B' | grep -i -E -q -e "$p"; then
    echo "forbidden pattern in commit messages or authors: $p"; fail=1
  fi
done
[ "$fail" -eq 0 ] && echo "forbidden list: clean over ${#revs[@]} commits"
exit "$fail"
