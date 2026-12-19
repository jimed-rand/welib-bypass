<p align="center">
  <img src="logo.png" width="128" alt="WeLib Bypass Logo">
</p>

# WeLib Bypass

A browser extension for Chromium and Firefox that grabs book files from WeLib read mode and gets around the 5 books per hour limit.

## Supported formats & hosts

**Formats** (you can toggle each one in Options):
PDF, EPUB, MOBI, DJVU, AZW3, FB2, MP3, TXT, CBR, CBZ, ZIP, RTF, DOC, M4A, OGG

**Built-in hosts:**
- `welib.gl` (primary; `webRequest` only watches `/audiobooks/*`)
- `welib.org` (`webRequest` only watches `/audiobooks/*`)
- `welib-premium.org`
- `welib-public.org`
- `x-cdn-x.com`
- `y-cdn-y.com`

You can also add custom mirrors in the Options page.

## What's included

- **Popup:** Pause/resume toggle, download count, clear history, and a button to open Options.
- **Options page:** Per-format toggles, custom host list, optional download subfolder (e.g. `WeLib/`), `saveAs` toggle, popup/toast/floating-button toggles, and searchable unlimited history (with a keep/clear prompt at 10,000 records) plus JSON export/import.
- **Better deduplication:** Tracks sanitized filenames (with a URL-path hash fallback so generic links don't collide) and rolls back if a download fails.
- **Multi-browser builds:** One `src/` codebase compiled to Chromium MV3, Firefox MV3, and Firefox MV2.

## Install

Grab the latest build from [GitHub Releases](https://github.com/jimed-rand/welib-bypass/releases/latest).

### Chromium (Chrome, Edge, Brave, Opera, Vivaldi)

Chrome blocks drag-and-drop `.crx` files that aren't from the Chrome Web Store (`CRX_REQUIRED_PROOF_MISSING`). The installer scripts below set browser policy instead.

Each script asks you to pick **1** or **2**:
1. **Auto-update (recommended):** Sets `ExtensionInstallForcelist` pointing to `updates.xml`. The browser installs and updates the extension on its own.
2. **Manual CRX:** Sets `ExtensionInstallAllowlist` + `ExtensionInstallSources`, so you can click the `.crx` on GitHub Releases and manage/remove it yourself.

**Linux** (Chrome, Chromium, Brave, Edge, Vivaldi):
```bash
curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-linux.sh | bash
# Uninstall:
curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-linux.sh | bash -s -- --uninstall
```

**Windows** (run PowerShell as Administrator; Chrome, Edge, Brave):
```powershell
irm https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-windows.ps1 | iex
# Uninstall:
& ([scriptblock]::Create((irm https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-windows.ps1))) -Uninstall
```

**macOS** (Chrome, Brave, Edge):
```bash
curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-macos.sh | bash
# Uninstall:
curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-macos.sh | bash -s -- --uninstall
```

**BSD** (FreeBSD, OpenBSD, NetBSD, DragonFly BSD; Chromium, Ungoogled Chromium, Iridium):
```sh
curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-bsd.sh | sh
# Uninstall:
curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-bsd.sh | sh -s -- --uninstall
```

Restart your browser afterward, or open `chrome://policy` and click **Reload policies**.

If you don't want to pipe scripts into a shell, download them from the [latest release](https://github.com/jimed-rand/welib-bypass/releases/latest) along with `SHA256SUMS.txt`, read through them, and run them locally. You can also pass `--mode auto-update` / `--mode manual` (or `-Mode` on Windows) to skip the prompt.

**No-policy option (`.zip`):**
1. Download and unzip `welib-bypass-chromium-<tag>.zip`.
2. Open `chrome://extensions/` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the extracted folder.

### Firefox (and forks)

**Manual `.xpi` install:**
1. Download `welib-bypass-firefox-mv3-<tag>.xpi` (Firefox 109+) or `welib-bypass-firefox-mv2-<tag>.xpi` (Firefox 91+) from [Releases](https://github.com/jimed-rand/welib-bypass/releases/latest).
2. Open the `.xpi` in Firefox (or drag it onto `about:addons`) and click **Add**.

CI signs both `.xpi` files as unlisted add-ons through Mozilla AMO, so they install permanently on regular Firefox as well as ESR, Developer Edition, Nightly, LibreWolf, Waterfox, Floorp, and Zen.

**Auto-install script (`policies.json`):**
Asks you to pick **1** (MV3) or **2** (MV2) and merges into any existing `policies.json`.

Linux / macOS / BSD:
```sh
curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-firefox.sh | sh
# Uninstall:
curl -fsSL https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-firefox.sh | sh -s -- --uninstall
```

Windows (Administrator PowerShell):
```powershell
irm https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-firefox.ps1 | iex
# Uninstall:
& ([scriptblock]::Create((irm https://github.com/jimed-rand/welib-bypass/releases/download/latest/install-firefox.ps1))) -Uninstall
```

Restart Firefox after running it. You can verify in `about:policies`.

## Releases & versioning

Every push to `main` cuts a rolling release (plus updates `latest`):
- Release tag and Chromium `version_name`: `yymmdd-<6hex>` (e.g. `261219-b7e52a`)
- Manifest `version`: `YYYY.MM.DD.<daily_rev>` (numeric format required by Chrome and Firefox)

Assets attached to each release:
- `welib-bypass-chromium-<tag>.crx` (CRX3)
- `welib-bypass-chromium-<tag>.zip` (unpacked Chromium build)
- `welib-bypass-firefox-mv3-<tag>.xpi` & `welib-bypass-firefox-mv3-latest.xpi`
- `welib-bypass-firefox-mv2-<tag>.xpi` & `welib-bypass-firefox-mv2-latest.xpi`
- `updates.xml`
- `install-linux.sh`, `install-windows.ps1`, `install-macos.sh`, `install-bsd.sh`
- `install-firefox.sh`, `install-firefox.ps1`
- `SHA256SUMS.txt`

## Building locally

You only need **Node.js** and `zip` (no `npm install`, no external dependencies).

```bash
# Run tests, syntax checks, manifest validation, build, and CRX3 check
node tests/validate.mjs

# Build all targets into dist/
node scripts/build.mjs

# Generate a signing key once (do not commit *.pem)
openssl genrsa -out key.pem 2048

# Pack a signed CRX3 locally
node scripts/pack-crx.mjs --key key.pem --updates-xml dist/updates.xml
```

### CI signing secrets

Add these under **Settings → Secrets and variables → Actions**:
- `CRX_PRIVATE_KEY`: full contents of `key.pem` (keeps your Chromium Extension ID stable). Back up `key.pem` offline and never commit it.
- `AMO_JWT_ISSUER` & `AMO_JWT_SECRET`: from the [Mozilla Add-ons Developer Hub](https://addons.mozilla.org/developers/addon/api/key/) for unlisted `.xpi` signing. If missing, releases fall back to unsigned `.xpi` files.

## Layout

```text
welib-bypass/
├── src/
│   ├── shared.js           # Constants, URL/filename helpers, API shim
│   ├── background.js       # Downloads & webRequest listener
│   ├── content.js          # Page/DOM link detector
│   ├── popup.html / .js    # Toolbar popup
│   ├── options.html / .js  # Settings & history page
│   ├── styles.css          # Shared styles
│   └── icons/              # Extension icons
├── scripts/
│   ├── version.mjs         # Version string generator
│   ├── build.mjs           # Builds Chromium MV3, Firefox MV3 & MV2
│   ├── pack-crx.mjs        # Pure Node.js CRX3 signer & updates.xml generator
│   └── install/            # Policy installer scripts (Linux, Windows, macOS, BSD, Firefox)
├── tests/
│   └── validate.mjs        # Unit tests, syntax checks, build & CRX3 check
└── .github/workflows/
    └── release.yml         # Rolling release workflow
```

## License

[GNU GPL v2.0 or later](LICENSE) (`GPL-2.0-or-later`).
