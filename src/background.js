"use strict";

if (typeof WeLibShared === "undefined" && typeof importScripts === "function") {
  importScripts("shared.js");
}

const {
  DEFAULT_EXTENSIONS,
  DEFAULT_SETTINGS,
  HISTORY_CLEANUP_THRESHOLD,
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

function shouldPromptCleanup(count, ackAt) {
  if (count < HISTORY_CLEANUP_THRESHOLD) return false;
  const acknowledged = typeof ackAt === "number" && ackAt > 0 ? ackAt : 0;
  return count >= acknowledged + HISTORY_CLEANUP_THRESHOLD;
}

function updateBadge(enabled, cleanupPending) {
  const actionApi = api.action || api.browserAction;
  if (!actionApi || typeof actionApi.setBadgeText !== "function") return;
  try {
    if (!enabled) {
      actionApi.setBadgeText({ text: "OFF" });
      if (typeof actionApi.setBadgeBackgroundColor === "function") {
        actionApi.setBadgeBackgroundColor({ color: "#b91c1c" });
      }
    } else if (cleanupPending) {
      actionApi.setBadgeText({ text: "!" });
      if (typeof actionApi.setBadgeBackgroundColor === "function") {
        actionApi.setBadgeBackgroundColor({ color: "#d97706" });
      }
    } else {
      actionApi.setBadgeText({ text: "" });
    }
  } catch {
    // Ignore badge errors on unsupported contexts
  }
}

function notifyTab(tabId, payload) {
  if (typeof tabId !== "number" || !api || !api.tabs || typeof api.tabs.sendMessage !== "function") {
    return;
  }
  try {
    const maybePromise = api.tabs.sendMessage(tabId, { type: "WELIB_STATUS", ...payload });
    if (maybePromise && typeof maybePromise.catch === "function") {
      maybePromise.catch(() => {});
    }
  } catch {
    // Ignore errors when tab has navigated away or closed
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
    hidePopups: raw.hidePopups !== false,
    showToasts: raw.showToasts !== false,
    showFloatingButton: raw.showFloatingButton !== false,
    downloadedFiles: Array.isArray(raw.downloadedFiles) ? raw.downloadedFiles : [],
    historyCleanupPromptPending: Boolean(raw.historyCleanupPromptPending),
    historyCleanupAckAt: typeof raw.historyCleanupAckAt === "number" ? raw.historyCleanupAckAt : 0
  };
}

function doDownload(url, options) {
  const source = (options && options.source) || "webRequest";
  const tabId = options && typeof options.tabId === "number" ? options.tabId : null;
  const force = Boolean(options && options.force);
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return;

  withStorage(async () => {
    const settings = await getSettings();
    if (!force && !settings.enabled) return;

    if (source === "content" && !isAllowedHost(url, settings.customHosts)) return;
    if (!hasBookExtension(url, settings.enabledExtensions)) return;

    const filename = extractFilename(url, settings.enabledExtensions);
    if (pending.has(filename)) {
      notifyTab(tabId, { status: "downloading", filename, url });
      return;
    }
    if (!force && settings.downloadedFiles.includes(filename)) {
      notifyTab(tabId, { status: "duplicate", filename, url });
      return;
    }

    pending.add(filename);
    const updated = settings.downloadedFiles.includes(filename)
      ? settings.downloadedFiles
      : settings.downloadedFiles.concat(filename);

    const storagePatch = { downloadedFiles: updated };
    let triggerCleanupPrompt = false;
    if (!settings.historyCleanupPromptPending && shouldPromptCleanup(updated.length, settings.historyCleanupAckAt)) {
      storagePatch.historyCleanupPromptPending = true;
      triggerCleanupPrompt = true;
    }

    await storageSet(storagePatch);
    if (triggerCleanupPrompt) {
      updateBadge(settings.enabled, true);
      notifyTab(tabId, { status: "cleanup_prompt", count: updated.length });
    }
    notifyTab(tabId, { status: "downloading", filename, url });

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
      notifyTab(tabId, { status: "error", filename, url, error: result.err || "Download failed" });
    } else {
      notifyTab(tabId, { status: "started", filename, url });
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
    updateBadge(settings.enabled, settings.historyCleanupPromptPending);
  });
}

if (api && api.storage && api.storage.onChanged) {
  api.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && (changes.enabled || changes.historyCleanupPromptPending)) {
      getSettings().then((settings) => updateBadge(settings.enabled, settings.historyCleanupPromptPending));
    }
  });
}

if (api && api.runtime && api.runtime.onMessage) {
  api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg !== "object") return false;
    if (msg.type === "WELIB_DOWNLOAD" && msg.url) {
      const tabId = sender && sender.tab && typeof sender.tab.id === "number" ? sender.tab.id : null;
      doDownload(msg.url, { source: "content", tabId, force: Boolean(msg.force) });
      return false;
    }
    if (msg.type === "WELIB_CLEAR_HISTORY" || msg.type === "WELIB_CLEANUP_CLEAR") {
      withStorage(async () => {
        await storageSet({
          downloadedFiles: [],
          historyCleanupPromptPending: false,
          historyCleanupAckAt: 0
        });
        const settings = await getSettings();
        updateBadge(settings.enabled, false);
        sendResponse({ ok: true });
      });
      return true;
    }
    if (msg.type === "WELIB_CLEANUP_KEEP") {
      withStorage(async () => {
        const settings = await getSettings();
        await storageSet({
          historyCleanupPromptPending: false,
          historyCleanupAckAt: settings.downloadedFiles.length
        });
        updateBadge(settings.enabled, false);
        sendResponse({ ok: true, count: settings.downloadedFiles.length });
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
        const tabId = typeof details.tabId === "number" && details.tabId >= 0 ? details.tabId : null;
        doDownload(details.url, { source: "webRequest", tabId });
      }
    },
    { urls: WEBREQUEST_URLS }
  );
}

// Keep initial badge in sync when the worker wakes up
getSettings().then((settings) => updateBadge(settings.enabled, settings.historyCleanupPromptPending));
