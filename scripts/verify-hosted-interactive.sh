#!/usr/bin/env bash
# Runs from Git Bash or the companion CMD launcher. No credentials are written.
set +x
set -eu

resolve_node() {
  local name candidate base
  for name in node node.exe; do
    candidate=$(type -P "$name" || true)
    if [[ -n $candidate ]] && "$candidate" --version >/dev/null 2>&1; then
      printf '%s\n' "$candidate"
      return
    fi
  done
  for base in "${ProgramW6432:-}" "${ProgramFiles:-}" "${PROGRAMFILES:-}" "${ProgramFiles_x86:-}"; do
    [[ -n $base ]] || continue
    base=${base//\\//}
    if [[ $base =~ ^([a-zA-Z]):(/.*)$ ]]; then
      base="/${BASH_REMATCH[1],,}${BASH_REMATCH[2]}"
    fi
    candidate="$base/nodejs/node.exe"
    if [[ -x $candidate ]] && "$candidate" --version >/dev/null 2>&1; then
      printf '%s\n' "$candidate"
      return
    fi
  done
  for candidate in '/c/Program Files/nodejs/node.exe' '/c/Program Files (x86)/nodejs/node.exe'; do
    if [[ -x $candidate ]] && "$candidate" --version >/dev/null 2>&1; then
      printf '%s\n' "$candidate"
      return
    fi
  done
  return 1
}

if ! node_path=$(resolve_node); then
  printf '%s\n' 'Could not launch Node.js from PATH or the standard Windows Node.js installations.' >&2
  exit 2
fi
if [[ ${1:-} == --check-node ]]; then
  exec "$node_path" --version
fi

if [[ -z ${PASIHAI_TEST_EMAIL:-} || -z ${PASIHAI_TEST_PASSWORD:-} || -z ${PASIHAI_TEST_B_EMAIL:-} || -z ${PASIHAI_TEST_B_PASSWORD:-} ]]; then
  if [[ ! -t 0 ]]; then
    printf '%s\n' 'Test credentials are missing. Interactive input is available when started from a local terminal.' >&2
    exit 2
  fi
  printf '%s\n' 'This reuses existing test posts and writes labeled test comments and messages. It may create a follow.'
  if [[ -z ${PASIHAI_TEST_EMAIL:-} ]]; then IFS= read -r -p 'Confirmed test account A email: ' PASIHAI_TEST_EMAIL; fi
  if [[ -z ${PASIHAI_TEST_PASSWORD:-} ]]; then
    IFS= read -r -s -p 'Account A password: ' PASIHAI_TEST_PASSWORD
    printf '\n'
  fi
  if [[ -z ${PASIHAI_TEST_B_EMAIL:-} ]]; then IFS= read -r -p 'Confirmed test account B email: ' PASIHAI_TEST_B_EMAIL; fi
  if [[ -z ${PASIHAI_TEST_B_PASSWORD:-} ]]; then
    IFS= read -r -s -p 'Account B password: ' PASIHAI_TEST_B_PASSWORD
    printf '\n'
  fi
fi
export PASIHAI_TEST_EMAIL PASIHAI_TEST_PASSWORD PASIHAI_TEST_B_EMAIL PASIHAI_TEST_B_PASSWORD
script_path=${BASH_SOURCE[0]}
script_dir=.
if [[ $script_path == */* ]]; then script_dir=${script_path%/*}; fi
cd -- "$script_dir/.."
exec "$node_path" scripts/test-hosted-post-feed.mjs
