#!/bin/sh
set -eu

EXT_ID_MV3="welib-bypass@jimed-rand.github.io"
EXT_ID_MV2="welib-bypass-mv2@jimed-rand.github.io"
EXT_ID="$EXT_ID_MV3"
BASE_URL="https://github.com/jimed-rand/welib-bypass/releases/download/latest"
VARIANT=""
UNINSTALL=0

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Configures managed policies.json for Firefox and Firefox-based browsers
(Linux, macOS, FreeBSD, OpenBSD, NetBSD, DragonFly BSD) to auto-install
and update WeLib Bypass (.xpi) from GitHub Releases.

Options:
  --variant <mv3|mv2>   mv3 (recommended, Firefox 109+) or mv2 (Firefox 91+)
                        (prompts interactively with 1/2 choice if omitted)
  --uninstall           Remove WeLib Bypass from managed policies.json
  -h, --help            Show this help message

Note: Standard release Firefox ignores xpinstall.signatures.required=false
at compile time. For permanent unsigned .xpi installs, use Firefox ESR,
Developer Edition, Nightly, LibreWolf, Waterfox, Floorp, or Zen Browser.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --variant)
      VARIANT="${2:-}"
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

if [ "$UNINSTALL" -eq 0 ] && [ -z "$VARIANT" ]; then
  if [ -r /dev/tty ]; then
    echo "Choose WeLib Bypass build for Firefox:"
    echo "  1) Manifest V3 (recommended) - Firefox 109+ / ESR / Dev / Nightly / forks"
    echo "  2) Manifest V2               - Firefox 91+ / legacy forks"
    printf "Enter 1 or 2 [1]: "
    read -r choice </dev/tty || choice="1"
    case "${choice:-1}" in
      1|mv3|MV3) VARIANT="mv3" ;;
      2|mv2|MV2) VARIANT="mv2" ;;
      *)
        echo "Invalid choice: $choice (expected 1 or 2)" >&2
        exit 1
        ;;
    esac
  else
    VARIANT="mv3"
  fi
fi

if [ "$UNINSTALL" -eq 0 ] && [ "$VARIANT" != "mv3" ] && [ "$VARIANT" != "mv2" ]; then
  echo "Invalid --variant: $VARIANT (expected 'mv3' or 'mv2')" >&2
  exit 1
fi

if [ "$VARIANT" = "mv2" ]; then
  EXT_ID="$EXT_ID_MV2"
fi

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

OS_NAME="$(uname -s 2>/dev/null || echo "unknown")"

# Standard policy directories for Firefox & major Firefox-based browsers
case "$OS_NAME" in
  Darwin)
    POLICY_DIRS="
/Applications/Firefox.app/Contents/Resources/distribution
/Applications/Firefox Developer Edition.app/Contents/Resources/distribution
/Applications/Firefox Nightly.app/Contents/Resources/distribution
/Applications/LibreWolf.app/Contents/Resources/distribution
/Applications/Waterfox.app/Contents/Resources/distribution
/Applications/Floorp.app/Contents/Resources/distribution
/Applications/Zen.app/Contents/Resources/distribution
"
    ;;
  FreeBSD|DragonFly)
    POLICY_DIRS="
/usr/local/lib/firefox/distribution
/usr/local/lib/firefox-esr/distribution
/usr/local/lib/librewolf/distribution
/usr/local/lib/waterfox/distribution
/etc/firefox/policies
"
    ;;
  *)
    POLICY_DIRS="
/etc/firefox/policies
/etc/firefox-esr/policies
/etc/librewolf/policies
/usr/lib/firefox/distribution
/usr/lib64/firefox/distribution
/usr/lib/firefox-esr/distribution
/usr/lib/librewolf/distribution
/usr/lib/waterfox/distribution
/usr/lib/floorp/distribution
/opt/zen-browser-bin/distribution
"
    ;;
esac

INSTALL_URL="${BASE_URL}/welib-bypass-firefox-${VARIANT}-latest.xpi"

found=0
old_ifs="$IFS"
IFS='
'
for dir in $POLICY_DIRS; do
  [ -z "$dir" ] && continue
  parent="$(dirname "$dir")"
  if [ "$UNINSTALL" -eq 0 ]; then
    # Only touch directories where the browser (or /etc/firefox*) exists
    case "$dir" in
      /etc/firefox/policies) ;;
      *) [ -d "$parent" ] || [ -d "$dir" ] || continue ;;
    esac
  else
    [ -f "$dir/policies.json" ] || continue
  fi
  found=1
  file="${dir}/policies.json"

  if [ "$UNINSTALL" -eq 1 ]; then
    if command -v python3 >/dev/null 2>&1; then
      $PRIV python3 -c "
import json, sys
p = sys.argv[1]; ids = sys.argv[2:]
with open(p, 'r', encoding='utf-8') as f: data = json.load(f)
pol = data.get('policies', {})
es = pol.get('ExtensionSettings', {})
for eid in ids:
    es.pop(eid, None)
if not es and 'ExtensionSettings' in pol: del pol['ExtensionSettings']
with open(p, 'w', encoding='utf-8') as f: json.dump(data, f, indent=2)
" "$file" "$EXT_ID_MV3" "$EXT_ID_MV2"
      echo "Removed WeLib Bypass from: ${file}"
    else
      $PRIV rm -f "$file"
      echo "Removed policy file: ${file}"
    fi
  else
    $PRIV mkdir -p "$dir"
    if [ -f "$file" ] && command -v python3 >/dev/null 2>&1; then
      $PRIV python3 -c "
import json, sys
p, ext_id, url = sys.argv[1], sys.argv[2], sys.argv[3]
try:
    with open(p, 'r', encoding='utf-8') as f: data = json.load(f)
except Exception:
    data = {}
pol = data.setdefault('policies', {})
es = pol.setdefault('ExtensionSettings', {})
es[ext_id] = {'installation_mode': 'force_installed', 'install_url': url}
prefs = pol.setdefault('Preferences', {})
prefs['xpinstall.signatures.required'] = {'Value': False, 'Status': 'default'}
with open(p, 'w', encoding='utf-8') as f: json.dump(data, f, indent=2)
" "$file" "$EXT_ID" "$INSTALL_URL"
    else
      $PRIV sh -c "cat > '${file}'" <<EOF
{
  "policies": {
    "ExtensionSettings": {
      "${EXT_ID}": {
        "installation_mode": "force_installed",
        "install_url": "${INSTALL_URL}"
      }
    },
    "Preferences": {
      "xpinstall.signatures.required": {
        "Value": false,
        "Status": "default"
      }
    }
  }
}
EOF
    fi
    $PRIV chmod 644 "$file"
    echo "Installed Firefox policy (${VARIANT}): ${file}"
  fi
done
IFS="$old_ifs"

echo ""
if [ "$UNINSTALL" -eq 1 ]; then
  if [ "$found" -eq 0 ]; then
    echo "No existing WeLib Bypass Firefox policy files found."
  else
    echo "Done. Restart Firefox to apply the removal."
  fi
else
  echo "Done. Restart Firefox (check about:policies to verify)."
  echo "Extension ID: ${EXT_ID}"
  echo "Note: Standard release Firefox blocks unsigned .xpi at compile time."
  echo "      Use Firefox ESR / Developer Edition / Nightly / LibreWolf / Waterfox / Floorp / Zen."
fi
