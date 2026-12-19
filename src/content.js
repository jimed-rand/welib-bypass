"use strict";

(function () {
  const shared = globalThis.WeLibShared;
  if (!shared) return;

  const {
    DEFAULT_EXTENSIONS,
    cleanUrl,
    hasBookExtension,
    normalizeExtensionList,
    normalizeHostList,
    isAllowedHost,
    getApi
  } = shared;

  const api = getApi();
  if (!api || !api.runtime) return;

  let enabled = true;
  let enabledExtensions = DEFAULT_EXTENSIONS.slice();
  let customHosts = [];

  const sentKeys = new Set();

  function safeDecode(value) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  function toAbsoluteUrl(rawUrl) {
    if (typeof rawUrl !== "string") return "";
    const trimmed = rawUrl.trim();
    if (!trimmed) return "";
    try {
      return new URL(trimmed, window.location.href).href;
    } catch {
      return "";
    }
  }

  function isBook(url) {
    return hasBookExtension(url, enabledExtensions);
  }

  function send(rawUrl) {
    if (!enabled) return;
    const absUrl = toAbsoluteUrl(rawUrl);
    if (!absUrl || !/^https?:\/\//i.test(absUrl)) return;
    if (!isBook(absUrl)) return;

    const dedupKey = cleanUrl(absUrl).toLowerCase();
    if (sentKeys.has(dedupKey)) return;
    sentKeys.add(dedupKey);

    try {
      const maybePromise = api.runtime.sendMessage({ type: "WELIB_DOWNLOAD", url: absUrl });
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {});
      }
    } catch {
      // Extension context may be invalidated after reload
    }
  }

  function checkElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
    const raw = el.getAttribute("href") || el.getAttribute("src") || el.href || el.src || "";
    if (raw) send(raw);
  }

  function scanNodes(nodes) {
    for (const node of nodes) {
      if (!node || node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.matches && node.matches("a[href], iframe[src], embed[src], source[src]")) {
        checkElement(node);
      }
      if (node.querySelectorAll) {
        node.querySelectorAll("a[href], iframe[src], embed[src], source[src]").forEach(checkElement);
      }
    }
  }

  function scanCurrentPage() {
    if (!enabled) return;
    if (!isAllowedHost(window.location.href, customHosts)) return;

    // 1. Current URL and query params (including encoded URLs)
    send(window.location.href);
    const params = new URLSearchParams(window.location.search);
    for (const val of params.values()) {
      if (!val) continue;
      send(val);
      const decoded = safeDecode(val);
      if (decoded !== val) send(decoded);
    }

    // 2. Existing DOM elements (avoids missing links already rendered before observer attaches)
    if (document.documentElement) {
      scanNodes([document.documentElement]);
    }
  }

  function applySettings(raw) {
    enabled = raw.enabled !== false;
    enabledExtensions = normalizeExtensionList(raw.enabledExtensions);
    customHosts = normalizeHostList(raw.customHosts);
  }

  function startObserver() {
    const root = document.documentElement;
    if (!root) return;
    const observer = new MutationObserver((mutations) => {
      if (!enabled) return;
      for (const m of mutations) {
        if (m.type === "childList") {
          scanNodes(m.addedNodes);
        } else if (m.type === "attributes") {
          checkElement(m.target);
        }
      }
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["href", "src"]
    });
  }

  function init() {
    try {
      const maybePromise = api.storage.local.get(
        { enabled: true, enabledExtensions: DEFAULT_EXTENSIONS, customHosts: [] },
        (res) => {
          applySettings(res || {});
          scanCurrentPage();
        }
      );
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise
          .then((res) => {
            applySettings(res || {});
            scanCurrentPage();
          })
          .catch(() => scanCurrentPage());
      }
    } catch {
      scanCurrentPage();
    }

    if (api.storage && api.storage.onChanged) {
      api.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== "local") return;
        if (changes.enabled) enabled = changes.enabled.newValue !== false;
        if (changes.enabledExtensions) {
          enabledExtensions = normalizeExtensionList(changes.enabledExtensions.newValue);
        }
        if (changes.customHosts) {
          customHosts = normalizeHostList(changes.customHosts.newValue);
        }
        if (enabled) scanCurrentPage();
      });
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", scanCurrentPage, { once: true });
    }
    window.addEventListener("load", scanCurrentPage, { once: true });
    startObserver();
  }

  init();
})();
