#!/usr/bin/env bash
# Proves the forbidden list fails on known bad content (mixed case, binary file, commit message, keypair array)
# and passes on a clean repository. Runs in a throw-away repository; never touches this one.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
case_run() { # name, setup function; expects exit 1
  local d; d=$(mktemp -d); trap 'rm -rf "$d"' RETURN
  git -C "$d" init -q -b main; git -C "$d" config user.email t@t; git -C "$d" config user.name t
  mkdir -p "$d/scripts"; cp "$here/forbidden.sh" "$d/scripts/"
  echo ok > "$d/readme.txt"; git -C "$d" add -A; git -C "$d" commit -q -m clean
  "$2" "$d"
  local rc=0; (cd "$d" && bash scripts/forbidden.sh >/dev/null 2>&1) || rc=$?
  if [ "$rc" -ne "$3" ]; then echo "selftest $1: expected exit $3, got $rc"; exit 1; fi
  echo "selftest $1: ok (exit $rc)"
}
none() { :; }
mixed() { echo "see ChartRunner-V2 and Apps/Web/x" > "$1/a.txt"; git -C "$1" add -A; git -C "$1" commit -q -m a; }
binary() { printf 'PNG\0\0chartrunner-v2\0' > "$1/b.png"; git -C "$1" add -A; git -C "$1" commit -q -m b; }
message() { echo x > "$1/c.txt"; git -C "$1" add -A; git -C "$1" commit -q -m "copied from chartrunner-v2"; }
keypair() { python3 -c "print(list(range(64)))" > "$1/k.json"; git -C "$1" add -A; git -C "$1" commit -q -m k; }
case_run clean none 0
case_run mixed-case mixed 1
case_run binary binary 1
case_run commit-message message 1
case_run keypair keypair 1
