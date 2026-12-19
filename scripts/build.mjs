import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { getVersionInfo } from "./version.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const DIST = path.join(ROOT, "dist");

const HOST_PATTERNS = [
  "*://*.welib-premium.org/*",
  "*://*.welib-public.org/*",
  "*://welib-premium.org/*",
  "*://welib-public.org/*",
  "*://welib.org/*",
  "*://*.welib.org/*",
  "*://welib.gl/*",
  "*://*.welib.gl/*",
  "*://x-cdn-x.com/*",
  "*://*.x-cdn-x.com/*",
  "*://y-cdn-y.com/*",
  "*://*.y-cdn-y.com/*"
];

const ICONS = {
  "16": "icons/icon16.png",
  "48": "icons/icon48.png",
  "128": "icons/icon128.png"
};

function createManifest(target, versionInfo) {
  const base = {
    name: "WeLib Bypass",
    version: versionInfo.numericVersion,
    description: "Auto-download books from WeLib mirrors and bypass download limits.",
    icons: ICONS,
    content_scripts: [
      {
        matches: HOST_PATTERNS,
        js: ["shared.js", "content.js"],
        run_at: "document_start",
        all_frames: false
      }
    ]
  };

  if (target === "chromium-mv3") {
    const manifest = {
      manifest_version: 3,
      ...base,
      version_name: versionInfo.rollingTag,
      permissions: ["webRequest", "downloads", "storage"],
      host_permissions: HOST_PATTERNS,
      background: {
        service_worker: "background.js"
      },
      action: {
        default_title: "WeLib Bypass",
        default_popup: "popup.html",
        default_icon: ICONS
      },
      options_ui: {
        page: "options.html",
        open_in_tab: true
      }
    };
    if (process.env.CRX_PUBLIC_KEY) {
      manifest.key = process.env.CRX_PUBLIC_KEY.trim();
    }
    return manifest;
  }

  if (target === "firefox-mv3") {
    return {
      manifest_version: 3,
      ...base,
      permissions: ["webRequest", "downloads", "storage"],
      host_permissions: HOST_PATTERNS,
      background: {
        scripts: ["shared.js", "background.js"]
      },
      action: {
        default_title: "WeLib Bypass",
        default_popup: "popup.html",
        default_icon: ICONS
      },
      options_ui: {
        page: "options.html",
        open_in_tab: true
      },
      browser_specific_settings: {
        gecko: {
          id: "welib-bypass@jimed-rand.github.io",
          strict_min_version: "109.0"
        }
      }
    };
  }

  if (target === "firefox-mv2") {
    return {
      manifest_version: 2,
      ...base,
      permissions: ["webRequest", "downloads", "storage", ...HOST_PATTERNS],
      background: {
        scripts: ["shared.js", "background.js"],
        persistent: true
      },
      browser_action: {
        default_title: "WeLib Bypass",
        default_popup: "popup.html",
        default_icon: ICONS
      },
      options_ui: {
        page: "options.html",
        open_in_tab: true
      },
      browser_specific_settings: {
        gecko: {
          id: "welib-bypass-mv2@jimed-rand.github.io",
          strict_min_version: "91.0"
        }
      }
    };
  }

  throw new Error(`Unknown target: ${target}`);
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function createZip(sourceDir, outFile) {
  if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
  execFileSync("zip", ["-r", "-q", "-X", outFile, "."], { cwd: sourceDir });
}

export function buildAll({ createArchives = true } = {}) {
  const versionInfo = getVersionInfo();
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  const targets = ["chromium-mv3", "firefox-mv3", "firefox-mv2"];
  for (const target of targets) {
    const outDir = path.join(DIST, target);
    copyDir(SRC, outDir);
    const manifest = createManifest(target, versionInfo);
    fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  }

  const artifacts = {};
  if (createArchives) {
    const tag = versionInfo.rollingTag;
    artifacts.chromiumZip = path.join(DIST, `welib-bypass-chromium-${tag}.zip`);
    artifacts.firefoxMv3Xpi = path.join(DIST, `welib-bypass-firefox-mv3-${tag}.xpi`);
    artifacts.firefoxMv2Xpi = path.join(DIST, `welib-bypass-firefox-mv2-${tag}.xpi`);

    createZip(path.join(DIST, "chromium-mv3"), artifacts.chromiumZip);
    createZip(path.join(DIST, "firefox-mv3"), artifacts.firefoxMv3Xpi);
    createZip(path.join(DIST, "firefox-mv2"), artifacts.firefoxMv2Xpi);
  }

  fs.writeFileSync(
    path.join(DIST, "build-meta.json"),
    JSON.stringify({ ...versionInfo, targets }, null, 2) + "\n"
  );

  return { versionInfo, targets, artifacts };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = buildAll({ createArchives: true });
  console.log(`Built WeLib Bypass ${result.versionInfo.rollingTag} (manifest ${result.versionInfo.numericVersion})`);
  for (const [key, file] of Object.entries(result.artifacts)) {
    console.log(`  - ${key}: ${path.relative(ROOT, file)}`);
  }
}
