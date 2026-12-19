"use strict";

if (typeof WeLibShared === "undefined" && typeof importScripts === "function") {
  importScripts("shared.js");
}

const {
  DEFAULT_EXTENSIONS,
  DEFAULT_SETTINGS,
  MAX_HISTORY,
  isAllowedHost,
  hasBookExtension,
  extractFilename,
  buildDownloadPath,
  normalizeExtensionList,
  normalizeHostList,
  sanitizeSubfolder,
  getApi
} = WeLibShared;

const api = getApi();

const WEBREQUEST_URLS = [
  "*://*.welib-premium.org/*",
  "*://*.welib-public.org/*",
  "*://welib-premium.org/*",
  "*://welib-public.org/*",
  "*://welib.gl/audiobooks/*",
  "*://*.welib.gl/audiobooks/*",
  "*://welib.org/audiobooks/*",
  "*://*.welib.org/audiobooks/*",
  "*://x-cdn-x.com/*",
  "*://*.x-cdn-x.com/*",
  "*://y-cdn-y.com/*",
  "*://*.y-cdn-y.com/*"
];

// Serial queue to prevent race conditions on storage updates
let storageQueue = Promise.resolve();
function withStorage(fn) {
  storageQueue = storageQueue.then(fn, fn);
  return storageQueue;
}

// In-flight deduplication by sanitized filename
const pending = new Set();

function storageGet(defaults) {
  return new Promise((resolve) => {
    try {
      const maybePromise = api.storage.local.get(defaults, (res) => resolve(res || defaults));
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then((res) => resolve(res || defaults)).catch(() => resolve(defaults));
      }
    } catch {
      resolve(defaults);
    }
  });
}

function storageSet(items) {
  return new Promise((resolve) => {
    try {
      const maybePromise = api.storage.local.set(items, () => resolve());
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(() => resolve()).catch(() => resolve());
      }
    } catch {
      resolve();
    }
  });
}

function triggerDownload(options) {
  return new Promise((resolve) => {
    try {
      let settled = false;
      const done = (ok, err) => {
        if (settled) return;
        settled = true;
        resolve({ ok, err });
      };
      const maybePromise = api.downloads.download(options, (downloadId) => {
        const lastErr = api.runtime && api.runtime.lastError;
        if (lastErr) return done(false, lastErr.message || String(lastErr));
        done(typeof downloadId === "number" || downloadId !== undefined, null);
      });
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise
          .then((downloadId) => done(downloadId !== undefined, null))
          .catch((err) => done(false, err ? String(err) : "Download failed"));
      }
    } catch (err) {
      resolve({ ok: false, err: err ? String(err) : "Download failed" });
    }
  });
}

function updateBadge(enabled) {
  const actionApi = api.action || api.browserAction;
  if (!actionApi || typeof actionApi.setBadgeText !== "function") return;
  try {
    actionApi.setBadgeText({ text: enabled ? "" : "OFF" });
    if (typeof actionApi.setBadgeBackgroundColor === "function") {
      actionApi.setBadgeBackgroundColor({ color: "#b91c1c" });
    }
  } catch {
    // Ignore badge errors on unsupported contexts
  }
}

async function getSettings() {
  const raw = await storageGet(DEFAULT_SETTINGS);
  return {
    enabled: raw.enabled !== false,
    enabledExtensions: normalizeExtensionList(raw.enabledExtensions),
    customHosts: normalizeHostList(raw.customHosts),
    downloadSubfolder: sanitizeSubfolder(raw.downloadSubfolder || ""),
    saveAs: Boolean(raw.saveAs),
    downloadedFiles: Array.isArray(raw.downloadedFiles) ? raw.downloadedFiles : []
  };
}

function doDownload(url, options) {
  const source = (options && options.source) || "webRequest";
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return;

  withStorage(async () => {
    const settings = await getSettings();
    if (!settings.enabled) return;

    if (source === "content" && !isAllowedHost(url, settings.customHosts)) return;
    if (!hasBookExtension(url, settings.enabledExtensions)) return;

    const filename = extractFilename(url, settings.enabledExtensions);
    if (pending.has(filename)) return;
    if (settings.downloadedFiles.includes(filename)) return;

    pending.add(filename);
    const updated = settings.downloadedFiles.concat(filename);
    const trimmed = updated.length > MAX_HISTORY ? updated.slice(updated.length - MAX_HISTORY) : updated;

    await storageSet({ downloadedFiles: trimmed });

    const targetPath = buildDownloadPath(filename, settings.downloadSubfolder);
    const result = await triggerDownload({
      url,
      filename: targetPath,
      saveAs: settings.saveAs
    });

    pending.delete(filename);

    if (!result.ok) {
      await storageSet({
        downloadedFiles: settings.downloadedFiles.filter((f) => f !== filename)
      });
    }
  });
}

if (api && api.runtime && api.runtime.onInstalled) {
  api.runtime.onInstalled.addListener(async () => {
    const existing = await storageGet({});
    const patch = {};
    for (const [key, val] of Object.entries(DEFAULT_SETTINGS)) {
      if (!(key in existing)) patch[key] = val;
    }
    if (Object.keys(patch).length > 0) {
      await storageSet(patch);
    }
    const settings = await getSettings();
    updateBadge(settings.enabled);
  });
}

if (api && api.storage && api.storage.onChanged) {
  api.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.enabled) {
      updateBadge(changes.enabled.newValue !== false);
    }
  });
}

if (api && api.runtime && api.runtime.onMessage) {
  api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg !== "object") return false;
    if (msg.type === "WELIB_DOWNLOAD" && msg.url) {
      doDownload(msg.url, { source: "content" });
      return false;
    }
    if (msg.type === "WELIB_CLEAR_HISTORY") {
      withStorage(async () => {
        await storageSet({ downloadedFiles: [] });
        sendResponse({ ok: true });
      });
      return true;
    }
    if (msg.type === "WELIB_GET_CONFIG") {
      getSettings().then((settings) => sendResponse(settings));
      return true;
    }
    return false;
  });
}

if (api && api.webRequest && api.webRequest.onBeforeRequest) {
  api.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (details && details.url) {
        doDownload(details.url, { source: "webRequest" });
      }
    },
    { urls: WEBREQUEST_URLS }
  );
}

// Keep initial badge in sync when the worker wakes up
getSettings().then((settings) => updateBadge(settings.enabled));
