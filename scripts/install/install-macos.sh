#!/usr/bin/env bash
set -euo pipefail

EXT_ID="acdoapgnadkdcmeeicfpmlmcgabmlpmn"
UPDATE_URL="https://github.com/jimed-rand/welib-bypass/releases/download/latest/updates.xml"
ENTRY="${EXT_ID};${UPDATE_URL}"

UNINSTALL=0
SELECTED_BROWSER="all"
MODE=""

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Configures macOS managed preferences for WeLib Bypass (.crx) from GitHub Releases.

Options:
  --mode <mode>      auto-update: auto-install & update via updates.xml
                     manual: allow clicking/installing .crx manually from Releases
                     (prompts interactively with 1/2 choice if omitted)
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
    --mode)
      MODE="${2:-}"
      shift 2
      ;;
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

if [[ $UNINSTALL -eq 0 && -z "$MODE" ]]; then
  if [[ -r /dev/tty ]]; then
    echo "Choose installation mode for WeLib Bypass:"
    echo "  1) Auto-update (recommended) - installs & updates automatically via updates.xml"
    echo "  2) Manual CRX                - lets you click/install .crx from GitHub Releases"
    printf "Enter 1 or 2 [1]: "
    read -r choice </dev/tty || choice="1"
    case "${choice:-1}" in
      1|auto|auto-update) MODE="auto-update" ;;
      2|manual)           MODE="manual" ;;
      *)
        echo "Invalid choice: $choice (expected 1 or 2)" >&2
        exit 1
        ;;
    esac
  else
    MODE="auto-update"
  fi
fi

if [[ $UNINSTALL -eq 0 && "$MODE" != "auto-update" && "$MODE" != "manual" ]]; then
  echo "Invalid --mode: $MODE (expected 'auto-update' or 'manual')" >&2
  exit 1
fi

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
    defaults delete "$domain" ExtensionInstallForcelist 2>/dev/null || true
    defaults delete "$domain" ExtensionInstallAllowlist 2>/dev/null || true
    defaults delete "$domain" ExtensionInstallSources 2>/dev/null || true
    if [[ "$MODE" == "manual" ]]; then
      defaults write "$domain" ExtensionInstallAllowlist -array-add "$EXT_ID"
      defaults write "$domain" ExtensionInstallSources -array-add "https://github.com/jimed-rand/welib-bypass/*"
      defaults write "$domain" ExtensionInstallSources -array-add "https://objects.githubusercontent.com/*"
      defaults write "$domain" ExtensionInstallSources -array-add "https://release-assets.githubusercontent.com/*"
    else
      defaults write "$domain" ExtensionInstallForcelist -array-add "$ENTRY"
    fi
    echo "Added WeLib Bypass policies (${MODE}) for ${b} (${domain})."
  fi
done

echo ""
if [[ $UNINSTALL -eq 1 ]]; then
  echo "Done. Restart your browser to apply the removal."
else
  echo "Done. Restart your browser (or visit chrome://policy and click 'Reload policies')."
  echo "Extension ID: ${EXT_ID}"
fi
