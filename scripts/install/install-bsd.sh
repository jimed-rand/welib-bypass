#!/bin/sh
set -eu

EXT_ID="acdoapgnadkdcmeeicfpmlmcgabmlpmn"
UPDATE_URL="https://github.com/jimed-rand/welib-bypass/releases/download/latest/updates.xml"
POLICY_NAME="welib-bypass.json"

UNINSTALL=0
SELECTED_BROWSER="all"
MODE=""

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Configures Chromium-based browser managed policy on BSD systems
(FreeBSD, OpenBSD, NetBSD, DragonFly BSD, etc.) to install WeLib Bypass (.crx)
from GitHub Releases.

Options:
  --mode <mode>      auto-update: auto-install & update via updates.xml
                     manual: allow clicking/installing .crx manually from Releases
                     (prompts interactively with 1/2 choice if omitted)
  --browser <name>   all (default), auto, chromium, ungoogled-chromium, iridium
  --uninstall        Remove the WeLib Bypass managed policy file(s)
  -h, --help         Show this help message
EOF
}

while [ $# -gt 0 ]; do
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

if [ "$UNINSTALL" -eq 0 ] && [ -z "$MODE" ]; then
  if [ -r /dev/tty ]; then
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

if [ "$UNINSTALL" -eq 0 ] && [ "$MODE" != "auto-update" ] && [ "$MODE" != "manual" ]; then
  echo "Invalid --mode: $MODE (expected 'auto-update' or 'manual')" >&2
  exit 1
fi

OS_NAME="$(uname -s 2>/dev/null || echo "unknown")"

# FreeBSD/DragonFly typically place package configs under /usr/local/etc;
# OpenBSD/NetBSD and Linux-compat builds use /etc.
policy_dir_for() {
  browser="$1"
  case "$OS_NAME" in
    FreeBSD|DragonFly)
      echo "/usr/local/etc/${browser}/policies/managed"
      ;;
    *)
      echo "/etc/${browser}/policies/managed"
      ;;
  esac
}

browser_bin_for() {
  case "$1" in
    chromium)           echo "chrome" ;;
    ungoogled-chromium) echo "ungoogled-chromium" ;;
    iridium)            echo "iridium" ;;
    *)                  return 1 ;;
  esac
}

has_browser() {
  b="$1"
  dir="$(policy_dir_for "$b")"
  if [ -d "$dir" ]; then
    return 0
  fi
  if [ "$b" = "chromium" ] && command -v chromium >/dev/null 2>&1; then
    return 0
  fi
  bin="$(browser_bin_for "$b")"
  if command -v "$bin" >/dev/null 2>&1; then
    return 0
  fi
  return 1
}

targets=""
case "$SELECTED_BROWSER" in
  all)
    targets="chromium ungoogled-chromium iridium"
    ;;
  auto)
    for b in chromium ungoogled-chromium iridium; do
      if has_browser "$b"; then
        targets="$targets $b"
      fi
    done
    if [ -z "$targets" ]; then
      # Fallback to standard chromium policy directory
      targets="chromium"
    fi
    ;;
  chromium|ungoogled-chromium|iridium)
    targets="$SELECTED_BROWSER"
    ;;
  *)
    echo "Unsupported browser: $SELECTED_BROWSER" >&2
    usage >&2
    exit 1
    ;;
esac

if [ "$(id -u)" -eq 0 ]; then
  PRIV=""
elif command -v doas >/dev/null 2>&1; then
  PRIV="doas"
elif command -v sudo >/dev/null 2>&1; then
  PRIV="sudo"
else
  echo "Please run this script as root (neither doas nor sudo was found)." >&2
  exit 1
fi

for b in $targets; do
  dir="$(policy_dir_for "$b")"
  file="${dir}/${POLICY_NAME}"
  if [ "$UNINSTALL" -eq 1 ]; then
    if [ -f "$file" ]; then
      $PRIV rm -f "$file"
      echo "Removed policy for ${b} (${OS_NAME}): ${file}"
    else
      echo "No policy found for ${b} (${OS_NAME}): ${file}"
    fi
  else
    $PRIV mkdir -p "$dir"
    if [ "$MODE" = "manual" ]; then
      $PRIV sh -c "cat > '${file}'" <<EOF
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
      $PRIV sh -c "cat > '${file}'" <<EOF
{
  "ExtensionInstallForcelist": [
    "${EXT_ID};${UPDATE_URL}"
  ]
}
EOF
    fi
    $PRIV chmod 644 "$file"
    echo "Installed policy (${MODE}) for ${b} (${OS_NAME}): ${file}"
  fi
done

echo ""
if [ "$UNINSTALL" -eq 1 ]; then
  echo "Done. Restart your browser to apply the removal."
else
  echo "Done. Restart your browser (or visit chrome://policy and click 'Reload policies')."
  echo "Extension ID: ${EXT_ID}"
fi
