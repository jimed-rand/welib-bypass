"use strict";

(function () {
  const {
    DEFAULT_EXTENSIONS,
    DEFAULT_HOSTS,
    DEFAULT_SETTINGS,
    HISTORY_CLEANUP_THRESHOLD,
    normalizeExtensionList,
    normalizeHostList,
    sanitizeSubfolder,
    getApi
  } = WeLibShared;

  const api = getApi();

  const versionEl = document.getElementById("version");
  const enabledEl = document.getElementById("enabled-toggle");
  const hidePopupsEl = document.getElementById("hide-popups-toggle");
  const showToastsEl = document.getElementById("show-toasts-toggle");
  const showFabEl = document.getElementById("show-fab-toggle");
  const extGridEl = document.getElementById("ext-grid");
  const extAllBtn = document.getElementById("ext-all");
  const extNoneBtn = document.getElementById("ext-none");
  const builtinHostsEl = document.getElementById("builtin-hosts");
  const customHostsEl = document.getElementById("custom-hosts");
  const subfolderEl = document.getElementById("subfolder");
  const saveAsEl = document.getElementById("save-as-toggle");
  const saveBtn = document.getElementById("save-settings");
  const saveStatusEl = document.getElementById("save-status");
  const historyCountEl = document.getElementById("history-count");
  const historyThresholdEl = document.getElementById("history-threshold");
  const historyFilterEl = document.getElementById("history-filter");
  const historyListEl = document.getElementById("history-list");
  const cleanupBannerEl = document.getElementById("cleanup-banner");
  const cleanupBannerTextEl = document.getElementById("cleanup-banner-text");
  const cleanupKeepBtn = document.getElementById("cleanup-keep");
  const cleanupClearBtn = document.getElementById("cleanup-clear");
  const exportBtn = document.getElementById("export-history");
  const importBtn = document.getElementById("import-history");
  const importFileEl = document.getElementById("import-file");
  const clearBtn = document.getElementById("clear-history");

  let currentHistory = [];
  let cleanupPending = false;
  let cleanupAckAt = 0;

  if (historyThresholdEl) {
    historyThresholdEl.textContent = HISTORY_CLEANUP_THRESHOLD.toLocaleString();
  }

  if (api && api.runtime && typeof api.runtime.getManifest === "function") {
    const manifest = api.runtime.getManifest();
    versionEl.textContent = manifest.version_name || manifest.version || "";
  }

  for (const host of DEFAULT_HOSTS) {
    const pill = document.createElement("span");
    pill.className = "pill";
    pill.textContent = host;
    builtinHostsEl.appendChild(pill);
  }

  function renderExtGrid(selected) {
    extGridEl.innerHTML = "";
    const selectedSet = new Set(normalizeExtensionList(selected));
    for (const ext of DEFAULT_EXTENSIONS) {
      const label = document.createElement("label");
      label.className = "ext-item";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = ext;
      cb.checked = selectedSet.has(ext);
      const span = document.createElement("span");
      span.textContent = ext;
      label.appendChild(cb);
      label.appendChild(span);
      extGridEl.appendChild(label);
    }
  }

  function getSelectedExtensions() {
    const checked = [];
    extGridEl.querySelectorAll("input[type='checkbox']:checked").forEach((cb) => {
      checked.push(cb.value);
    });
    return checked;
  }

  function renderHistory() {
    const filter = historyFilterEl.value.trim().toLowerCase();
    const filtered = filter
      ? currentHistory.filter((f) => f.toLowerCase().includes(filter))
      : currentHistory;

    historyCountEl.textContent = String(currentHistory.length);
    historyListEl.innerHTML = "";

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "history-empty";
      empty.textContent = currentHistory.length === 0 ? "No downloads recorded yet." : "No matching entries.";
      historyListEl.appendChild(empty);
      return;
    }

    for (let i = filtered.length - 1; i >= 0; i--) {
      const li = document.createElement("li");
      li.textContent = filtered[i];
      historyListEl.appendChild(li);
    }
  }

  function setStatus(text, isError) {
    saveStatusEl.textContent = text;
    saveStatusEl.style.color = isError ? "var(--danger)" : "var(--success)";
    if (text) {
      setTimeout(() => {
        if (saveStatusEl.textContent === text) saveStatusEl.textContent = "";
      }, 2500);
    }
  }

  function renderCleanupBanner() {
    if (!cleanupBannerEl) return;
    cleanupBannerEl.hidden = !cleanupPending;
    if (cleanupPending && cleanupBannerTextEl) {
      cleanupBannerTextEl.textContent = `Download records reached ${currentHistory.length.toLocaleString()}. Keep them or clear cached records?`;
    }
  }

  function applyLoaded(state) {
    enabledEl.checked = state.enabled !== false;
    hidePopupsEl.checked = state.hidePopups !== false;
    showToastsEl.checked = state.showToasts !== false;
    showFabEl.checked = state.showFloatingButton !== false;
    renderExtGrid(state.enabledExtensions);
    customHostsEl.value = normalizeHostList(state.customHosts).join("\n");
    subfolderEl.value = sanitizeSubfolder(state.downloadSubfolder || "");
    saveAsEl.checked = Boolean(state.saveAs);
    currentHistory = Array.isArray(state.downloadedFiles) ? state.downloadedFiles : [];
    cleanupPending = Boolean(state.historyCleanupPromptPending);
    cleanupAckAt = typeof state.historyCleanupAckAt === "number" ? state.historyCleanupAckAt : 0;
    renderCleanupBanner();
    renderHistory();
  }

  function loadAll() {
    const maybePromise = api.storage.local.get(DEFAULT_SETTINGS, (res) => applyLoaded(res || DEFAULT_SETTINGS));
    if (maybePromise && typeof maybePromise.then === "function") {
      maybePromise.then((res) => applyLoaded(res || DEFAULT_SETTINGS)).catch(() => {});
    }
  }

  extAllBtn.addEventListener("click", () => {
    extGridEl.querySelectorAll("input[type='checkbox']").forEach((cb) => {
      cb.checked = true;
    });
  });

  extNoneBtn.addEventListener("click", () => {
    extGridEl.querySelectorAll("input[type='checkbox']").forEach((cb) => {
      cb.checked = false;
    });
  });

  saveBtn.addEventListener("click", () => {
    const customHosts = normalizeHostList(customHostsEl.value.split(/\r?\n/));
    const downloadSubfolder = sanitizeSubfolder(subfolderEl.value);
    const payload = {
      enabled: enabledEl.checked,
      hidePopups: hidePopupsEl.checked,
      showToasts: showToastsEl.checked,
      showFloatingButton: showFabEl.checked,
      enabledExtensions: getSelectedExtensions(),
      customHosts,
      downloadSubfolder,
      saveAs: saveAsEl.checked
    };
    api.storage.local.set(payload, () => {
      customHostsEl.value = customHosts.join("\n");
      subfolderEl.value = downloadSubfolder;
      setStatus("Saved", false);
    });
  });

  historyFilterEl.addEventListener("input", renderHistory);

  clearBtn.addEventListener("click", () => {
    if (!window.confirm("Clear all recorded download history?")) return;
    api.storage.local.set(
      { downloadedFiles: [], historyCleanupPromptPending: false, historyCleanupAckAt: 0 },
      () => {
        currentHistory = [];
        cleanupPending = false;
        cleanupAckAt = 0;
        renderCleanupBanner();
        renderHistory();
        setStatus("History cleared", false);
      }
    );
  });

  if (cleanupKeepBtn) {
    cleanupKeepBtn.addEventListener("click", () => {
      cleanupAckAt = currentHistory.length;
      cleanupPending = false;
      api.storage.local.set(
        { historyCleanupPromptPending: false, historyCleanupAckAt: cleanupAckAt },
        () => {
          renderCleanupBanner();
          setStatus("Records kept", false);
        }
      );
    });
  }

  if (cleanupClearBtn) {
    cleanupClearBtn.addEventListener("click", () => {
      api.storage.local.set(
        { downloadedFiles: [], historyCleanupPromptPending: false, historyCleanupAckAt: 0 },
        () => {
          currentHistory = [];
          cleanupPending = false;
          cleanupAckAt = 0;
          renderCleanupBanner();
          renderHistory();
          setStatus("Cache cleared", false);
        }
      );
    });
  }

  exportBtn.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ downloadedFiles: currentHistory }, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "welib-bypass-history.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  importBtn.addEventListener("click", () => importFileEl.click());

  importFileEl.addEventListener("change", async () => {
    const file = importFileEl.files && importFileEl.files[0];
    importFileEl.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const incoming = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.downloadedFiles) ? parsed.downloadedFiles : null;
      if (!incoming) {
        setStatus("Invalid JSON format", true);
        return;
      }
      const merged = Array.from(new Set(currentHistory.concat(incoming.filter((x) => typeof x === "string" && x.trim()))));
      const shouldPrompt = merged.length >= HISTORY_CLEANUP_THRESHOLD && merged.length >= cleanupAckAt + HISTORY_CLEANUP_THRESHOLD;
      const patch = { downloadedFiles: merged };
      if (shouldPrompt) patch.historyCleanupPromptPending = true;
      api.storage.local.set(patch, () => {
        currentHistory = merged;
        if (shouldPrompt) cleanupPending = true;
        renderCleanupBanner();
        renderHistory();
        setStatus(`Imported (${merged.length.toLocaleString()} total)`, false);
      });
    } catch {
      setStatus("Failed to read JSON", true);
    }
  });

  if (api && api.storage && api.storage.onChanged) {
    api.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      if (changes.downloadedFiles) {
        currentHistory = Array.isArray(changes.downloadedFiles.newValue) ? changes.downloadedFiles.newValue : [];
        renderHistory();
      }
      if (changes.historyCleanupPromptPending) {
        cleanupPending = Boolean(changes.historyCleanupPromptPending.newValue);
        renderCleanupBanner();
      }
      if (changes.historyCleanupAckAt) {
        cleanupAckAt = typeof changes.historyCleanupAckAt.newValue === "number" ? changes.historyCleanupAckAt.newValue : 0;
      }
    });
  }

  loadAll();
})();
