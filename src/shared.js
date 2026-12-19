(function (global) {
  "use strict";

  const DEFAULT_EXTENSIONS = [
    ".pdf", ".epub", ".mobi", ".djvu", ".azw3", ".fb2",
    ".mp3", ".txt", ".cbr", ".cbz", ".zip", ".rtf",
    ".doc", ".m4a", ".ogg"
  ];

  const DEFAULT_HOSTS = [
    "welib.org",
    "welib.gl",
    "welib-premium.org",
    "welib-public.org",
    "x-cdn-x.com",
    "y-cdn-y.com"
  ];

  const HISTORY_CLEANUP_THRESHOLD = 10000;

  const DEFAULT_SETTINGS = {
    enabled: true,
    enabledExtensions: DEFAULT_EXTENSIONS.slice(),
    customHosts: [],
    downloadSubfolder: "",
    saveAs: false,
    hidePopups: true,
    showToasts: true,
    showFloatingButton: true,
    downloadedFiles: [],
    historyCleanupPromptPending: false,
    historyCleanupAckAt: 0
  };

  const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

  function cleanUrl(url) {
    if (typeof url !== "string") return "";
    return url.split("?")[0].split("#")[0];
  }

  function normalizeExtensionList(list) {
    if (!Array.isArray(list)) return DEFAULT_EXTENSIONS.slice();
    const cleaned = [];
    for (const item of list) {
      if (typeof item !== "string") continue;
      let ext = item.trim().toLowerCase();
      if (!ext) continue;
      if (!ext.startsWith(".")) ext = "." + ext;
      if (!cleaned.includes(ext)) cleaned.push(ext);
    }
    return cleaned;
  }

  function normalizeHost(input) {
    if (typeof input !== "string") return "";
    let h = input.trim().toLowerCase();
    if (!h) return "";
    h = h.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
    h = h.split("/")[0].split("?")[0].split("#")[0].split(":")[0];
    h = h.replace(/^\*\./, "").replace(/^\.+|\.+$/g, "");
    return h;
  }

  function normalizeHostList(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const item of list) {
      const h = normalizeHost(item);
      if (h && !seen.has(h)) {
        seen.add(h);
        out.push(h);
      }
    }
    return out;
  }

  function getHost(url) {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return "";
    }
  }

  function isAllowedHost(url, customHosts) {
    const host = getHost(url);
    if (!host) return false;
    const allHosts = DEFAULT_HOSTS.concat(normalizeHostList(customHosts));
    return allHosts.some((allowed) => host === allowed || host.endsWith("." + allowed));
  }

  function hasBookExtension(url, enabledExtensions) {
    if (typeof url !== "string" || !url) return false;
    const exts = Array.isArray(enabledExtensions) ? enabledExtensions : DEFAULT_EXTENSIONS;
    const lower = cleanUrl(url).toLowerCase();
    return exts.some((ext) => lower.endsWith(ext.toLowerCase()));
  }

  function shortHash(str) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  function sanitizeFilename(name) {
    if (typeof name !== "string") return "welib-download.bin";
    let clean = name
      .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+/, "")
      .replace(/[. ]+$/, "");
    if (!clean) return "welib-download.bin";
    if (WINDOWS_RESERVED.test(clean)) clean = "_" + clean;
    if (clean.length > 200) {
      const dot = clean.lastIndexOf(".");
      if (dot > 0 && clean.length - dot <= 12) {
        const ext = clean.slice(dot);
        clean = clean.slice(0, 200 - ext.length) + ext;
      } else {
        clean = clean.slice(0, 200);
      }
    }
    return clean;
  }

  function sanitizeSubfolder(folder) {
    if (typeof folder !== "string") return "";
    const parts = folder
      .replace(/\\/g, "/")
      .split("/")
      .map((p) => p.replace(/[<>:"|?*\x00-\x1f\x7f]/g, "_").trim())
      .filter((p) => p && p !== "." && p !== "..");
    return parts.join("/");
  }

  function safeDecode(str) {
    try {
      return decodeURIComponent(str);
    } catch {
      return str;
    }
  }

  function extractFilename(url, enabledExtensions) {
    const exts = Array.isArray(enabledExtensions) ? enabledExtensions : DEFAULT_EXTENSIONS;
    const base = cleanUrl(url);
    const decoded = safeDecode(base);
    const fullDecodedLower = safeDecode(String(url || "")).toLowerCase();
    const hasExtDirect = (name) => {
      const lower = name.toLowerCase();
      return exts.some((e) => lower.endsWith(e.toLowerCase()));
    };
    try {
      const pathname = new URL(base).pathname;
      const rawName = safeDecode(pathname.split("/").pop() || "");
      if (rawName && hasExtDirect(rawName)) {
        return sanitizeFilename(rawName);
      }
      const lower = decoded.toLowerCase();
      const matchedExt = exts.find((e) => lower.endsWith(e.toLowerCase()))
        || exts.find((e) => lower.includes(e.toLowerCase()))
        || exts.find((e) => fullDecodedLower.includes(e.toLowerCase()))
        || ".bin";
      return `welib-${shortHash(pathname || base)}${matchedExt.toLowerCase()}`;
    } catch {
      const rawName = decoded.split("/").pop() || "";
      if (rawName && hasExtDirect(rawName)) {
        return sanitizeFilename(rawName);
      }
      const lower = decoded.toLowerCase();
      const matchedExt = exts.find((e) => lower.includes(e.toLowerCase()))
        || exts.find((e) => fullDecodedLower.includes(e.toLowerCase()))
        || ".bin";
      return `welib-${shortHash(base || String(url))}${matchedExt.toLowerCase()}`;
    }
  }

  function buildDownloadPath(filename, subfolder) {
    const safeFile = sanitizeFilename(filename);
    const safeFolder = sanitizeSubfolder(subfolder);
    return safeFolder ? `${safeFolder}/${safeFile}` : safeFile;
  }

  function getApi() {
    if (typeof global.browser !== "undefined" && global.browser && global.browser.runtime) {
      return global.browser;
    }
    if (typeof global.chrome !== "undefined" && global.chrome && global.chrome.runtime) {
      return global.chrome;
    }
    return null;
  }

  const WeLibShared = {
    DEFAULT_EXTENSIONS,
    DEFAULT_HOSTS,
    DEFAULT_SETTINGS,
    HISTORY_CLEANUP_THRESHOLD,
    cleanUrl,
    normalizeExtensionList,
    normalizeHost,
    normalizeHostList,
    getHost,
    isAllowedHost,
    hasBookExtension,
    shortHash,
    sanitizeFilename,
    sanitizeSubfolder,
    extractFilename,
    buildDownloadPath,
    getApi
  };

  global.WeLibShared = WeLibShared;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = WeLibShared;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
