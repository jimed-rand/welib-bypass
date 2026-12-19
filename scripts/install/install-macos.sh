#!/usr/bin/env bash
set -euo pipefail

EXT_ID="acdoapgnadkdcmeeicfpmlmcgabmlpmn"
UPDATE_URL="https://github.com/jimed-rand/welib-bypass/releases/download/latest/updates.xml"
ENTRY="${EXT_ID};${UPDATE_URL}"

UNINSTALL=0
SELECTED_BROWSER="all"

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Configures macOS managed preferences (ExtensionInstallForcelist) for
WeLib Bypass (.crx) from GitHub Releases.

Options:
  --browser <name>   all (default), chrome, brave, edge
  --uninstall        Remove the WeLib Bypass managed preference
  -h, --help         Show this help message
EOF
}

browser_domain() {
  case "$1" in
    chrome) echo "com.google.Chrome" ;;
    brave)  echo "com.brave.Browser" ;;
    edge)   echo "com.microsoft.Edge" ;;
    *)      return 1 ;;
  esac
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --browser)
      SELECTED_BROWSER="${2:-}"
      shift 2
      ;;
    --uninstall)
      UNINSTALL=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

targets=()
if [[ "$SELECTED_BROWSER" == "all" ]]; then
  targets=(chrome brave edge)
elif browser_domain "$SELECTED_BROWSER" >/dev/null 2>&1; then
  targets=("$SELECTED_BROWSER")
else
  echo "Unsupported browser: $SELECTED_BROWSER" >&2
  usage >&2
  exit 1
fi

for b in "${targets[@]}"; do
  domain="$(browser_domain "$b")"
  if [[ $UNINSTALL -eq 1 ]]; then
    defaults delete "$domain" ExtensionInstallForcelist 2>/dev/null || true
    defaults delete "$domain" ExtensionInstallAllowlist 2>/dev/null || true
    defaults delete "$domain" ExtensionInstallSources 2>/dev/null || true
    echo "Removed WeLib Bypass policies for ${b} (${domain})."
  else
    defaults write "$domain" ExtensionInstallForcelist -array-add "$ENTRY"
    defaults write "$domain" ExtensionInstallAllowlist -array-add "$EXT_ID"
    defaults write "$domain" ExtensionInstallSources -array-add "https://github.com/jimed-rand/welib-bypass/*"
    defaults write "$domain" ExtensionInstallSources -array-add "https://objects.githubusercontent.com/*"
    defaults write "$domain" ExtensionInstallSources -array-add "https://release-assets.githubusercontent.com/*"
    echo "Added WeLib Bypass policies for ${b} (${domain})."
  fi
done

echo ""
if [[ $UNINSTALL -eq 1 ]]; then
  echo "Done. Restart your browser to apply the removal."
else
  echo "Done. Restart your browser (or visit chrome://policy and click 'Reload policies')."
  echo "Extension ID: ${EXT_ID}"
fi
