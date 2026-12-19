"use strict";

(function () {
  const shared = globalThis.WeLibShared;
  if (!shared) return;

  const {
    DEFAULT_EXTENSIONS,
    cleanUrl,
    hasBookExtension,
    extractFilename,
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
  let hidePopups = true;
  let showToasts = true;
  let showFloatingButton = true;

  const sentKeys = new Set();
  // Map of dedupKey -> { url, filename, status }
  const detectedFiles = new Map();

  // Shadow DOM UI refs
  let uiHost = null;
  let shadowRoot = null;
  let toastContainer = null;
  let fabContainer = null;
  let fabButton = null;
  let fabMenu = null;
  let fabMenuOpen = false;
  let cleanupStyleEl = null;

  const CLEANUP_CSS = `
    .donate-banner,
    .donation-banner,
    .donation-modal,
    .donation-popup,
    .membership-banner,
    .membership-modal,
    .membership-popup,
    .upgrade-banner,
    .upgrade-modal,
    .upsell-banner,
    .upsell-modal,
    .promo-banner,
    .promo-modal,
    .js-membership-modal,
    .js-donation-banner,
    .js-announcement-bar,
    [data-banner="donate"],
    [data-banner="membership"],
    [data-modal="donate"],
    [data-modal="membership"],
    [data-modal="upsell"] {
      display: none !important;
    }
  `;

  const NAG_TEXT_RE = /\b(become a member|upgrade to (?:premium|fast|membership)|support us|donate to|fast download(?:s)?\s+(?:require|with)\s+membership|no waitlist|skip the wait|limited time offer)\b/i;
  const PROTECTED_RE = /(captcha|recaptcha|hcaptcha|turnstile|cf-challenge|challenge-platform|cloudflare|verify you are human)/i;

  const UI_CSS = `
    :host {
      all: initial;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
      line-height: 1.4;
      color-scheme: light dark;
    }

    .wb-toasts {
      position: fixed;
      top: 16px;
      right: 16px;
      z-index: 2147483646;
      display: flex;
      flex-direction: column;
      gap: 8px;
      pointer-events: none;
      max-width: 320px;
    }

    .wb-toast {
      pointer-events: auto;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(15, 23, 42, 0.94);
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.25);
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.28);
      backdrop-filter: blur(8px);
      animation: wb-slide-in 0.18s ease-out;
    }

    .wb-toast-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      margin-top: 5px;
      flex-shrink: 0;
      background: #3b82f6;
    }

    .wb-toast[data-kind="started"] .wb-toast-dot { background: #22c55e; }
    .wb-toast[data-kind="duplicate"] .wb-toast-dot { background: #f59e0b; }
    .wb-toast[data-kind="error"] .wb-toast-dot { background: #ef4444; }
    .wb-toast[data-kind="downloading"] .wb-toast-dot { background: #3b82f6; }

    .wb-toast-body {
      min-width: 0;
      flex: 1;
    }

    .wb-toast-title {
      font-weight: 600;
      font-size: 12px;
      color: #ffffff;
    }

    .wb-toast-sub {
      font-size: 11px;
      color: #cbd5e1;
      margin-top: 2px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .wb-fab-wrap {
      position: fixed;
      left: 18px;
      bottom: 18px;
      z-index: 2147483645;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }

    .wb-fab-menu {
      width: 280px;
      max-height: 240px;
      overflow-y: auto;
      background: #ffffff;
      color: #0f172a;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.22);
      padding: 6px;
      display: none;
    }

    .wb-fab-menu.open {
      display: block;
    }

    .wb-menu-header {
      font-size: 11px;
      font-weight: 600;
      color: #64748b;
      padding: 4px 8px 6px;
      border-bottom: 1px solid #e2e8f0;
      margin-bottom: 4px;
    }

    .wb-menu-item {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 8px;
      border: none;
      background: transparent;
      color: inherit;
      border-radius: 8px;
      cursor: pointer;
      text-align: left;
      font: inherit;
      font-size: 12px;
    }

    .wb-menu-item:hover {
      background: #f1f5f9;
    }

    .wb-menu-name {
      min-width: 0;
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .wb-menu-tag {
      font-size: 10px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 999px;
      background: #e2e8f0;
      color: #334155;
      flex-shrink: 0;
    }

    .wb-menu-tag[data-status="started"] { background: #dcfce7; color: #166534; }
    .wb-menu-tag[data-status="downloading"] { background: #dbeafe; color: #1e40af; }
    .wb-menu-tag[data-status="duplicate"] { background: #fef3c7; color: #92400e; }
    .wb-menu-tag[data-status="error"] { background: #fee2e2; color: #991b1b; }

    .wb-fab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 999px;
      padding: 9px 14px;
      background: #2563eb;
      color: #ffffff;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 8px 22px rgba(37, 99, 235, 0.38);
      transition: transform 0.14s ease, background 0.14s ease;
    }

    .wb-fab:hover {
      background: #1d4ed8;
      transform: translateY(-1px);
    }

    .wb-fab:active {
      transform: translateY(0);
    }

    .wb-fab-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #93c5fd;
      flex-shrink: 0;
    }

    .wb-fab[data-status="started"] .wb-fab-dot { background: #86efac; }
    .wb-fab[data-status="duplicate"] .wb-fab-dot { background: #fde68a; }
    .wb-fab[data-status="error"] .wb-fab-dot { background: #fca5a5; }
    .wb-fab[data-status="downloading"] .wb-fab-dot { background: #ffffff; }

    @media (prefers-color-scheme: dark) {
      .wb-fab-menu {
        background: #1e293b;
        color: #f1f5f9;
        border-color: #334155;
      }
      .wb-menu-header {
        color: #94a3b8;
        border-bottom-color: #334155;
      }
      .wb-menu-item:hover {
        background: #334155;
      }
      .wb-menu-tag {
        background: #334155;
        color: #e2e8f0;
      }
    }

    @keyframes wb-slide-in {
      from { opacity: 0; transform: translateY(-6px); }
      to { opacity: 1; transform: translateY(0); }
    }
  `;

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

  function isProtectedElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    const idCls = `${el.id || ""} ${typeof el.className === "string" ? el.className : ""}`;
    if (PROTECTED_RE.test(idCls)) return true;
    if (el.querySelector && el.querySelector('iframe[src*="captcha"], iframe[src*="turnstile"], input[type="password"]')) {
      return true;
    }
    return false;
  }

  function applyCleanupStyle() {
    if (!document.documentElement) return;
    const shouldHide = enabled && hidePopups && isAllowedHost(window.location.href, customHosts);
    if (shouldHide) {
      if (!cleanupStyleEl) {
        cleanupStyleEl = document.createElement("style");
        cleanupStyleEl.id = "welib-bypass-cleanup";
        cleanupStyleEl.setAttribute("data-welib-bypass", "cleanup");
        cleanupStyleEl.textContent = CLEANUP_CSS;
        (document.head || document.documentElement).appendChild(cleanupStyleEl);
      }
    } else {
      if (cleanupStyleEl) {
        cleanupStyleEl.remove();
        cleanupStyleEl = null;
      }
      document.querySelectorAll('[data-welib-hidden="1"]').forEach((el) => {
        el.style.removeProperty("display");
        el.removeAttribute("data-welib-hidden");
      });
    }
  }

  function scanNagOverlays(nodes) {
    if (!enabled || !hidePopups) return;
    if (!isAllowedHost(window.location.href, customHosts)) return;
    if (typeof window.getComputedStyle !== "function") return;

    const candidates = [];
    for (const node of nodes) {
      if (!node || node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.id === "welib-bypass-root") continue;
      candidates.push(node);
      if (node.querySelectorAll) {
        node.querySelectorAll('[role="dialog"], [class*="modal"], [class*="popup"], [class*="banner"], [class*="overlay"]').forEach((el) => {
          candidates.push(el);
        });
      }
    }

    for (const el of candidates) {
      if (el.getAttribute("data-welib-hidden") === "1") continue;
      if (el.id === "welib-bypass-root" || el.closest && el.closest("#welib-bypass-root")) continue;
      if (el === document.body || el === document.documentElement) continue;

      const text = (el.textContent || "").trim();
      if (!text || text.length > 600) continue;
      if (!NAG_TEXT_RE.test(text)) continue;

      // Never hide elements that contain book links, CAPTCHAs, or login forms
      if (isProtectedElement(el)) continue;
      if (el.querySelector && Array.from(el.querySelectorAll("a[href]")).some((a) => isBook(a.href || ""))) {
        continue;
      }

      const style = window.getComputedStyle(el);
      const isFloating = style.position === "fixed" || style.position === "sticky" || el.getAttribute("role") === "dialog";
      if (!isFloating) continue;

      el.setAttribute("data-welib-hidden", "1");
      el.style.setProperty("display", "none", "important");
    }
  }

  function ensureUi() {
    if (uiHost && uiHost.isConnected) return true;
    if (!document.documentElement) return false;

    uiHost = document.createElement("div");
    uiHost.id = "welib-bypass-root";
    shadowRoot = uiHost.attachShadow({ mode: "closed" });

    const style = document.createElement("style");
    style.textContent = UI_CSS;
    shadowRoot.appendChild(style);

    toastContainer = document.createElement("div");
    toastContainer.className = "wb-toasts";
    shadowRoot.appendChild(toastContainer);

    fabContainer = document.createElement("div");
    fabContainer.className = "wb-fab-wrap";

    fabMenu = document.createElement("div");
    fabMenu.className = "wb-fab-menu";

    fabButton = document.createElement("button");
    fabButton.type = "button";
    fabButton.className = "wb-fab";
    fabButton.setAttribute("aria-label", "WeLib Bypass quick download");
    fabButton.addEventListener("click", onFabClick);

    fabContainer.appendChild(fabMenu);
    fabContainer.appendChild(fabButton);
    shadowRoot.appendChild(fabContainer);

    document.documentElement.appendChild(uiHost);
    renderFab();
    return true;
  }

  function showToast(kind, title, subtitle) {
    if (!showToasts) return;
    if (!isAllowedHost(window.location.href, customHosts)) return;
    if (!ensureUi() || !toastContainer) return;

    const toast = document.createElement("div");
    toast.className = "wb-toast";
    toast.setAttribute("data-kind", kind || "info");

    const dot = document.createElement("span");
    dot.className = "wb-toast-dot";

    const body = document.createElement("div");
    body.className = "wb-toast-body";

    const titleEl = document.createElement("div");
    titleEl.className = "wb-toast-title";
    titleEl.textContent = title;
    body.appendChild(titleEl);

    if (subtitle) {
      const subEl = document.createElement("div");
      subEl.className = "wb-toast-sub";
      subEl.textContent = subtitle;
      subEl.title = subtitle;
      body.appendChild(subEl);
    }

    toast.appendChild(dot);
    toast.appendChild(body);
    toastContainer.appendChild(toast);

    while (toastContainer.children.length > 3) {
      toastContainer.firstElementChild.remove();
    }

    setTimeout(() => {
      toast.remove();
    }, kind === "error" ? 4500 : 3000);
  }

  function statusLabel(status) {
    if (status === "downloading") return "Downloading…";
    if (status === "started") return "Started";
    if (status === "duplicate") return "In history";
    if (status === "error") return "Failed";
    return "Ready";
  }

  function sendDownloadMessage(absUrl, force) {
    try {
      const maybePromise = api.runtime.sendMessage({
        type: "WELIB_DOWNLOAD",
        url: absUrl,
        force: Boolean(force)
      });
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {});
      }
    } catch {
      // Extension context may be invalidated after reload
    }
  }

  function isBookDetailPage() {
    try {
      return /^\/md5\/[a-f0-9]+/i.test(window.location.pathname || "");
    } catch {
      return false;
    }
  }

  function findReadModeUrl() {
    if (!document.querySelectorAll) return "";
    const links = document.querySelectorAll("a[href]");
    // Prefer a non-fast (free/slow) Read link if multiple exist
    let fallback = "";
    for (const a of links) {
      const href = a.getAttribute("href") || "";
      const text = (a.textContent || "").trim().toLowerCase();
      if (!href || href.startsWith("#") || href.startsWith("javascript:")) continue;
      if (text === "read" || /\/read(\/|$|\?)/i.test(href)) {
        const abs = toAbsoluteUrl(href);
        if (!abs) continue;
        if (/slow|public|free/i.test(abs)) return abs;
        fallback = abs;
      }
    }
    return fallback;
  }

  function onFabClick() {
    const entries = Array.from(detectedFiles.values());
    if (entries.length === 0) {
      const readUrl = findReadModeUrl();
      if (readUrl) {
        window.location.href = readUrl;
      } else {
        showToast("info", "WeLib Bypass ready", "Click Read to open the file and auto-download.");
      }
      return;
    }

    if (entries.length === 1) {
      const entry = entries[0];
      entry.status = "downloading";
      renderFab();
      sendDownloadMessage(entry.url, true);
      return;
    }

    fabMenuOpen = !fabMenuOpen;
    if (fabMenu) fabMenu.classList.toggle("open", fabMenuOpen);
  }

  function renderFab() {
    if (!fabContainer || !fabButton || !fabMenu) return;

    const entries = Array.from(detectedFiles.values());
    const onDetailPage = isBookDetailPage();
    const shouldShow = showFloatingButton && (entries.length > 0 || onDetailPage) && isAllowedHost(window.location.href, customHosts);
    fabContainer.style.display = shouldShow ? "flex" : "none";
    if (!shouldShow) {
      fabMenuOpen = false;
      fabMenu.classList.remove("open");
      return;
    }

    fabButton.textContent = "";
    const dot = document.createElement("span");
    dot.className = "wb-fab-dot";
    fabButton.appendChild(dot);

    const text = document.createElement("span");

    if (entries.length === 0) {
      const readUrl = findReadModeUrl();
      fabButton.setAttribute("data-status", "ready");
      text.textContent = readUrl ? "Read & auto-download" : "Ready (open Read mode)";
      fabButton.appendChild(text);
      fabMenu.textContent = "";
      fabMenu.classList.remove("open");
      fabMenuOpen = false;
      return;
    }

    const latest = entries[entries.length - 1];
    const dotStatus = entries.some((e) => e.status === "downloading")
      ? "downloading"
      : entries.some((e) => e.status === "error")
        ? "error"
        : latest.status || "ready";

    fabButton.setAttribute("data-status", dotStatus);
    text.textContent = entries.length === 1
      ? `Download (${statusLabel(latest.status)})`
      : `${entries.length} books detected`;
    fabButton.appendChild(text);

    fabMenu.textContent = "";
    const header = document.createElement("div");
    header.className = "wb-menu-header";
    header.textContent = "Detected files on this page";
    fabMenu.appendChild(header);

    for (const entry of entries) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "wb-menu-item";
      btn.title = entry.filename;

      const name = document.createElement("span");
      name.className = "wb-menu-name";
      name.textContent = entry.filename;

      const tag = document.createElement("span");
      tag.className = "wb-menu-tag";
      tag.setAttribute("data-status", entry.status || "ready");
      tag.textContent = statusLabel(entry.status);

      btn.appendChild(name);
      btn.appendChild(tag);
      btn.addEventListener("click", () => {
        entry.status = "downloading";
        renderFab();
        sendDownloadMessage(entry.url, true);
      });
      fabMenu.appendChild(btn);
    }
  }

  function registerDetected(rawUrl, autoTrigger) {
    const absUrl = toAbsoluteUrl(rawUrl);
    if (!absUrl || !/^https?:\/\//i.test(absUrl)) return;
    if (!isBook(absUrl)) return;

    const dedupKey = cleanUrl(absUrl).toLowerCase();
    if (!detectedFiles.has(dedupKey)) {
      detectedFiles.set(dedupKey, {
        url: absUrl,
        filename: extractFilename(absUrl, enabledExtensions),
        status: "ready"
      });
      if (isAllowedHost(window.location.href, customHosts)) {
        ensureUi();
        renderFab();
      }
    }

    if (!autoTrigger || !enabled) return;
    if (sentKeys.has(dedupKey)) return;
    sentKeys.add(dedupKey);
    sendDownloadMessage(absUrl, false);
  }

  function send(rawUrl) {
    registerDetected(rawUrl, true);
  }

  function checkElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
    if (el.id === "welib-bypass-root" || (el.closest && el.closest("#welib-bypass-root"))) return;
    const raw = el.getAttribute("href") || el.getAttribute("src") || el.href || el.src || "";
    if (raw) send(raw);
  }

  function scanNodes(nodes) {
    for (const node of nodes) {
      if (!node || node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.id === "welib-bypass-root") continue;
      if (node.matches && node.matches("a[href], iframe[src], embed[src], source[src]")) {
        checkElement(node);
      }
      if (node.querySelectorAll) {
        node.querySelectorAll("a[href], iframe[src], embed[src], source[src]").forEach(checkElement);
      }
    }
  }

  function scanCurrentPage() {
    if (!isAllowedHost(window.location.href, customHosts)) return;

    applyCleanupStyle();

    if (enabled && hidePopups && document.documentElement) {
      scanNagOverlays([document.documentElement]);
    }

    // Current URL and query params (including encoded URLs)
    send(window.location.href);
    const params = new URLSearchParams(window.location.search);
    for (const val of params.values()) {
      if (!val) continue;
      send(val);
      const decoded = safeDecode(val);
      if (decoded !== val) send(decoded);
    }

    // Existing DOM elements (avoids missing links already rendered before observer attaches)
    if (document.documentElement) {
      scanNodes([document.documentElement]);
    }
    if (isBookDetailPage() && showFloatingButton) {
      ensureUi();
    }
    renderFab();
  }

  function applySettings(raw) {
    enabled = raw.enabled !== false;
    enabledExtensions = normalizeExtensionList(raw.enabledExtensions);
    customHosts = normalizeHostList(raw.customHosts);
    hidePopups = raw.hidePopups !== false;
    showToasts = raw.showToasts !== false;
    showFloatingButton = raw.showFloatingButton !== false;
  }

  function handleStatusMessage(msg) {
    if (!msg || msg.type !== "WELIB_STATUS") return;
    if (msg.status === "cleanup_prompt") {
      const countText = typeof msg.count === "number" ? msg.count.toLocaleString() : "10,000+";
      showToast(
        "duplicate",
        `History reached ${countText} records`,
        "Open the extension popup to keep records or clear cache."
      );
      return;
    }
    const filename = msg.filename || (msg.url ? extractFilename(msg.url, enabledExtensions) : "file");
    const status = msg.status || "info";

    if (msg.url) {
      const dedupKey = cleanUrl(msg.url).toLowerCase();
      const existing = detectedFiles.get(dedupKey);
      if (existing) {
        existing.status = status;
        existing.filename = filename;
      } else {
        detectedFiles.set(dedupKey, { url: msg.url, filename, status });
      }
      ensureUi();
      renderFab();
    }

    if (status === "downloading") {
      showToast("downloading", "Downloading book…", filename);
    } else if (status === "started") {
      showToast("started", "Download started", filename);
    } else if (status === "duplicate") {
      showToast("duplicate", "Already in download history", filename);
    } else if (status === "error") {
      showToast("error", "Download failed", msg.error ? `${filename} — ${msg.error}` : filename);
    }
  }

  function startObserver() {
    const root = document.documentElement;
    if (!root) return;
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "childList") {
          if (enabled || showFloatingButton) scanNodes(m.addedNodes);
          if (enabled && hidePopups) scanNagOverlays(m.addedNodes);
          if (showFloatingButton && isBookDetailPage() && detectedFiles.size === 0) {
            ensureUi();
            renderFab();
          }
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
    const defaults = {
      enabled: true,
      enabledExtensions: DEFAULT_EXTENSIONS,
      customHosts: [],
      hidePopups: true,
      showToasts: true,
      showFloatingButton: true
    };

    try {
      const maybePromise = api.storage.local.get(defaults, (res) => {
        applySettings(res || {});
        scanCurrentPage();
      });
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

    if (api.runtime && api.runtime.onMessage) {
      api.runtime.onMessage.addListener((msg) => {
        handleStatusMessage(msg);
      });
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
        if (changes.hidePopups) hidePopups = changes.hidePopups.newValue !== false;
        if (changes.showToasts) showToasts = changes.showToasts.newValue !== false;
        if (changes.showFloatingButton) showFloatingButton = changes.showFloatingButton.newValue !== false;

        applyCleanupStyle();
        renderFab();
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
