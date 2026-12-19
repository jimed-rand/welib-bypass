#!/usr/bin/env bash
set -euo pipefail

EXT_ID="acdoapgnadkdcmeeicfpmlmcgabmlpmn"
UPDATE_URL="https://github.com/jimed-rand/welib-bypass/releases/download/latest/updates.xml"
POLICY_NAME="welib-bypass.json"

UNINSTALL=0
SELECTED_BROWSER="all"
MODE=""

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Configures Chromium-based browser managed policy to install WeLib Bypass (.crx)
from GitHub Releases without Chrome Web Store errors.

Options:
  --mode <mode>      auto-update: auto-install & update via updates.xml
                     manual: allow clicking/installing .crx manually from Releases
                     (prompts interactively with 1/2 choice if omitted)
  --browser <name>   all (default), auto, chrome, chromium, brave, edge, vivaldi
  --uninstall        Remove the WeLib Bypass managed policy file(s)
  -h, --help         Show this help message
EOF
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

declare -A POLICY_DIRS=(
  [chrome]="/etc/opt/chrome/policies/managed"
  [chromium]="/etc/chromium/policies/managed"
  [brave]="/etc/brave/policies/managed"
  [edge]="/etc/opt/edge/policies/managed"
  [vivaldi]="/etc/opt/vivaldi/policies/managed"
)

declare -A BROWSER_BINS=(
  [chrome]="google-chrome"
  [chromium]="chromium"
  [brave]="brave-browser"
  [edge]="microsoft-edge"
  [vivaldi]="vivaldi"
)

targets=()
if [[ "$SELECTED_BROWSER" == "all" ]]; then
  targets=(chrome chromium brave edge vivaldi)
elif [[ "$SELECTED_BROWSER" == "auto" ]]; then
  for b in chrome chromium brave edge vivaldi; do
    if command -v "${BROWSER_BINS[$b]}" >/dev/null 2>&1 || [[ -d "${POLICY_DIRS[$b]}" ]]; then
      targets+=("$b")
    fi
  done
  if [[ ${#targets[@]} -eq 0 ]]; then
    echo "No specific Chromium binary found; applying policy to all supported browsers."
    targets=(chrome chromium brave edge vivaldi)
  fi
elif [[ -n "${POLICY_DIRS[$SELECTED_BROWSER]+x}" ]]; then
  targets=("$SELECTED_BROWSER")
else
  echo "Unsupported browser: $SELECTED_BROWSER" >&2
  usage >&2
  exit 1
fi

if [[ $EUID -ne 0 ]]; then
  SUDO="sudo"
else
  SUDO=""
fi

for b in "${targets[@]}"; do
  dir="${POLICY_DIRS[$b]}"
  file="${dir}/${POLICY_NAME}"
  if [[ $UNINSTALL -eq 1 ]]; then
    if [[ -f "$file" ]]; then
      $SUDO rm -f "$file"
      echo "Removed policy for ${b}: ${file}"
    else
      echo "No policy found for ${b}: ${file}"
    fi
  else
    $SUDO mkdir -p "$dir"
    if [[ "$MODE" == "manual" ]]; then
      $SUDO tee "$file" >/dev/null <<EOF
{
  "ExtensionInstallAllowlist": [
    "${EXT_ID}"
  ],
  "ExtensionInstallSources": [
    "https://github.com/jimed-rand/welib-bypass/*",
    "https://objects.githubusercontent.com/*",
    "https://release-assets.githubusercontent.com/*"
  ]
}
EOF
    else
      $SUDO tee "$file" >/dev/null <<EOF
{
  "ExtensionInstallForcelist": [
    "${EXT_ID};${UPDATE_URL}"
  ]
}
EOF
    fi
    $SUDO chmod 644 "$file"
    echo "Installed policy (${MODE}) for ${b}: ${file}"
  fi
done

echo ""
if [[ $UNINSTALL -eq 1 ]]; then
  echo "Done. Restart your browser to apply the removal."
else
  echo "Done. Restart your browser (or visit chrome://policy and click 'Reload policies')."
  echo "Extension ID: ${EXT_ID}"
fi
