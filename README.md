<p align="center">
  <img src="logo.png" width="128" alt="WeLib Bypass Logo">
</p>

# WeLib Bypass

Browser extension for Chromium (MV3) and Firefox (MV3 & MV2) with a popup & options UI and automated rolling `.crx` / `.zip` / `.xpi` releases. Maintained by `jimed-rand`.

## What it does

Monitors WeLib pages and intercepts requests from read mode, downloading files automatically and bypassing the 5 books per hour limit.

**Supported formats:** PDF, EPUB, MOBI, DJVU, AZW3, FB2, MP3, TXT, CBR, CBZ, ZIP, RTF, DOC, M4A, OGG (toggleable individually in Options)

**Built-in mirrors & CDNs:**
- `welib.gl` (primary; `webRequest` scoped to `/audiobooks/*`)
- `welib.org` (`webRequest` scoped to `/audiobooks/*`)
- `welib-premium.org`
- `welib-public.org`
- `x-cdn-x.com`
- `y-cdn-y.com`

## Features

- **Popup UI:** Quick enable/disable toggle, recorded download count, clear history, and shortcut to Options.
- **Options page:**
  - Toggle individual file extensions
  - Add custom mirror/CDN hostnames
  - Configure an optional download subfolder (e.g. `WeLib/`) and `saveAs` prompt
  - Searchable download history (up to 500 entries) with clear, export JSON, and import JSON
- **Collision-safe deduplication:** Uses sanitized filenames with deterministic URL-path hashes for fallback names, plus a serialized storage queue with rollback on failure.
- **Multi-browser builds:** Generated from one shared `src/` directory into Chromium MV3, Firefox MV3, and Firefox MV2 packages.

## Installation

Download the latest artifacts from the [GitHub Releases](https://github.com/jimed-rand/welib-bypass/releases/latest) page.

### Chromium (Chrome, Edge, Brave, Opera, Vivaldi)

**Option A — Easy CRX policy script (auto-update via `updates.xml` or manual `.crx` click-to-install)**

Each script supports two mutually exclusive modes so policies never conflict:
- **`auto-update` (default):** Sets `ExtensionInstallForcelist` pointing to `updates.xml`. Chromium installs and updates the extension automatically in the background (no need to click the `.crx`).
- **`manual`:** Sets `ExtensionInstallAllowlist` + `ExtensionInstallSources` only. Lets you click/install the `.crx` directly from GitHub Releases and manage/remove it yourself.

- **Linux** (`chrome`, `chromium`, `brave`, `edge`, `vivaldi`):
  ```bash
  # Auto-install & auto-update via updates.xml (default):
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-linux.sh | bash
  # Or allow manual .crx install from Releases:
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-linux.sh | bash -s -- --mode manual
  # Uninstall:
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-linux.sh | bash -s -- --uninstall
  ```
- **Windows** (run PowerShell as **Administrator** — `chrome`, `edge`, `brave`):
  ```powershell
  # Auto-install & auto-update via updates.xml (default):
  irm https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-windows.ps1 | iex
  # Or allow manual .crx install from Releases:
  & ([scriptblock]::Create((irm https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-windows.ps1))) -Mode manual
  # Uninstall:
  & ([scriptblock]::Create((irm https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-windows.ps1))) -Uninstall
  ```
- **macOS** (`chrome`, `brave`, `edge`):
  ```bash
  # Auto-install & auto-update via updates.xml (default):
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-macos.sh | bash
  # Or allow manual .crx install from Releases:
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-macos.sh | bash -s -- --mode manual
  # Uninstall:
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-macos.sh | bash -s -- --uninstall
  ```
- **BSD** (FreeBSD, OpenBSD, NetBSD, DragonFly BSD — `chromium`, `ungoogled-chromium`, `iridium`; uses `doas` or `sudo`):
  ```sh
  # Auto-install & auto-update via updates.xml (default):
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-bsd.sh | sh
  # Or allow manual .crx install from Releases:
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-bsd.sh | sh -s -- --mode manual
  # Uninstall:
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-bsd.sh | sh -s -- --uninstall
  ```

> **Tip:** Prefer inspecting scripts before running them with `sudo`/`doas`/Administrator? Download the script first from the [latest release](https://github.com/jimed-rand/welib-bypass/releases/latest) (along with `SHA256SUMS.txt`), review it, and run it locally.

After running the script, restart your browser (or open `chrome://policy` and click **Reload policies**).

> **Note:** Drag-and-drop `.crx` installation is blocked by Chrome/Chromium with `CRX_REQUIRED_PROOF_MISSING` unless signed by the Chrome Web Store. The scripts above are the official policy-based path for self-hosted `.crx` packages.

**Option B — `.zip` (Load unpacked, no system policy changes)**
1. Download and extract `welib-bypass-chromium-<version>.zip`
2. Open `chrome://extensions/` and enable **Developer mode**
3. Click **Load unpacked** and select the extracted folder

### Firefox & Firefox-based browsers (`policies.json` auto-install or `.xpi`)

**Option A — Easy Firefox policy script (auto-installs & updates via `policies.json`)**

Prompts with a **1 / 2** choice between **MV3** (Firefox 109+) and **MV2** (Firefox 91+), and safely merges with any existing `policies.json`:

- **Linux / macOS / BSD** (uses `doas` or `sudo`):
  ```sh
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-firefox.sh | sh
  # Uninstall:
  curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-firefox.sh | sh -s -- --uninstall
  ```
- **Windows** (run PowerShell as **Administrator**):
  ```powershell
  irm https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-firefox.ps1 | iex
  # Uninstall:
  & ([scriptblock]::Create((irm https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-firefox.ps1))) -Uninstall
  ```

After running the script, restart Firefox (check `about:policies` to verify).

> **Note:** When `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` are configured, CI signs both `.xpi` packages as **unlisted** via Mozilla AMO, so they install permanently on **standard Release Firefox** as well as ESR, Developer Edition, Nightly, LibreWolf, Waterfox, Floorp, and Zen Browser. (If signing is skipped, unsigned `.xpi` builds fall back to ESR/Dev/Nightly/forks or `about:debugging`.)

**Option B — Manual `.xpi` / temporary load**
1. Download `welib-bypass-firefox-mv3-<version>.xpi` (Firefox 109+) or `welib-bypass-firefox-mv2-<version>.xpi` (Firefox 91+)
2. Install via **Firefox Developer Edition / Nightly / LibreWolf / Waterfox** (with `xpinstall.signatures.required` disabled), or load temporarily via `about:debugging` → **This Firefox** → **Load Temporary Add-on...**

## Versioning (Rolling Releases)

Each push to `main` builds a rolling release:
- **Release tag & `version_name`:** `yymmdd-<6hex>` (e.g., `261219-b7e52a`)
- **Manifest `version`:** `YYYY.MM.DD.<daily_rev>` (numeric format required by Chrome & Firefox)

Release assets include:
- `welib-bypass-chromium-<tag>.crx` (signed CRX3)
- `welib-bypass-chromium-<tag>.zip` (unpacked Chromium build)
- `welib-bypass-firefox-mv3-<tag>.xpi` (unsigned)
- `welib-bypass-firefox-mv2-<tag>.xpi` (unsigned)
- `updates.xml` (self-hosted Chromium update manifest)
- `SHA256SUMS.txt`

## Development & Local Build

Requires **Node.js** and `zip` (no `npm install` needed — zero external dependencies).

```bash
# Run unit tests, syntax checks, manifest validation, build, and CRX3 verification
node tests/validate.mjs

# Build all targets & archives into dist/
node scripts/build.mjs

# Generate a signing key once (NEVER commit *.pem!)
openssl genrsa -out key.pem 2048

# Pack a signed CRX3 locally
node scripts/pack-crx.mjs --key key.pem --updates-xml dist/updates.xml
```

### GitHub Actions Signing Setup

To keep a **stable Chromium extension ID** across releases:
1. Generate an RSA private key locally: `openssl genrsa -out key.pem 2048`
2. Add the entire contents of `key.pem` as a repository secret named `CRX_PRIVATE_KEY`
3. Keep a safe offline backup of `key.pem` (and never commit it to git — `*.pem` is in `.gitignore`)

## Project Structure

```text
welib-bypass/
├── src/
│   ├── shared.js           # Constants, URL/filename helpers, browser API shim
│   ├── background.js       # Download & webRequest manager
│   ├── content.js          # DOM/URL detector & MutationObserver
│   ├── popup.html / .js    # Toolbar popup UI
│   ├── options.html / .js  # Options & history manager UI
│   ├── styles.css          # Shared light/dark styles
│   └── icons/              # Extension icons
├── scripts/
│   ├── version.mjs         # Rolling & numeric version generator
│   ├── build.mjs           # Builds Chromium MV3, Firefox MV3 & MV2
│   └── pack-crx.mjs        # Pure Node.js CRX3 signer & updates.xml generator
├── tests/
│   └── validate.mjs        # Unit tests, syntax checks, build & CRX3 verification
└── .github/workflows/
    └── release.yml         # Automated rolling GitHub Releases workflow
```

## License

Licensed under the [GNU General Public License v2.0 or later](LICENSE) (`GPL-2.0-or-later`).
