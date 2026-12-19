"use strict";

(function () {
  const { DEFAULT_SETTINGS, getApi } = WeLibShared;
  const api = getApi();

  const versionEl = document.getElementById("version");
  const toggleEl = document.getElementById("enabled-toggle");
  const hidePopupsEl = document.getElementById("hide-popups-toggle");
  const showToastsEl = document.getElementById("show-toasts-toggle");
  const showFabEl = document.getElementById("show-fab-toggle");
  const statusLabelEl = document.getElementById("status-label");
  const statusPillEl = document.getElementById("status-pill");
  const statusPillTextEl = document.getElementById("status-pill-text");
  const countEl = document.getElementById("history-count");
  const clearBtn = document.getElementById("clear-history");
  const optionsBtn = document.getElementById("open-options");
  const statusMsgEl = document.getElementById("status-msg");
  const cleanupBannerEl = document.getElementById("cleanup-banner");
  const cleanupBannerTextEl = document.getElementById("cleanup-banner-text");
  const cleanupKeepBtn = document.getElementById("cleanup-keep");
  const cleanupClearBtn = document.getElementById("cleanup-clear");

  function setStatus(text) {
    statusMsgEl.textContent = text;
    if (text) {
      setTimeout(() => {
        if (statusMsgEl.textContent === text) statusMsgEl.textContent = "";
      }, 2000);
    }
  }

  function renderEnabled(isEnabled) {
    toggleEl.checked = isEnabled;
    statusLabelEl.textContent = isEnabled ? "Enabled" : "Paused";
    if (statusPillEl) statusPillEl.classList.toggle("paused", !isEnabled);
    if (statusPillTextEl) statusPillTextEl.textContent = isEnabled ? "Active" : "Paused";
  }

  function renderState(state) {
    renderEnabled(state.enabled !== false);
    hidePopupsEl.checked = state.hidePopups !== false;
    showToastsEl.checked = state.showToasts !== false;
    showFabEl.checked = state.showFloatingButton !== false;
    const files = Array.isArray(state.downloadedFiles) ? state.downloadedFiles : [];
    countEl.textContent = String(files.length);
    const pending = Boolean(state.historyCleanupPromptPending);
    if (cleanupBannerEl) {
      cleanupBannerEl.hidden = !pending;
      if (pending && cleanupBannerTextEl) {
        cleanupBannerTextEl.textContent = `Download records reached ${files.length.toLocaleString()}. Keep them or clear cached records?`;
      }
    }
  }

  function loadState() {
    const maybePromise = api.storage.local.get(DEFAULT_SETTINGS, (res) => renderState(res || DEFAULT_SETTINGS));
    if (maybePromise && typeof maybePromise.then === "function") {
      maybePromise.then((res) => renderState(res || DEFAULT_SETTINGS)).catch(() => {});
    }
  }

  if (api && api.runtime && typeof api.runtime.getManifest === "function") {
    const manifest = api.runtime.getManifest();
    versionEl.textContent = manifest.version_name || manifest.version || "";
  }

  toggleEl.addEventListener("change", () => {
    const enabled = toggleEl.checked;
    renderEnabled(enabled);
    api.storage.local.set({ enabled }, () => setStatus(enabled ? "Enabled" : "Paused"));
  });

  hidePopupsEl.addEventListener("change", () => {
    const hidePopups = hidePopupsEl.checked;
    api.storage.local.set({ hidePopups }, () => setStatus(hidePopups ? "Popups hidden" : "Popups shown"));
  });

  showToastsEl.addEventListener("change", () => {
    const showToasts = showToastsEl.checked;
    api.storage.local.set({ showToasts }, () => setStatus(showToasts ? "Toasts on" : "Toasts off"));
  });

  showFabEl.addEventListener("change", () => {
    const showFloatingButton = showFabEl.checked;
    api.storage.local.set({ showFloatingButton }, () => setStatus(showFloatingButton ? "Button on" : "Button off"));
  });

  clearBtn.addEventListener("click", () => {
    if (!window.confirm("Clear all recorded download history?")) return;
    api.storage.local.set(
      { downloadedFiles: [], historyCleanupPromptPending: false, historyCleanupAckAt: 0 },
      () => {
        countEl.textContent = "0";
        if (cleanupBannerEl) cleanupBannerEl.hidden = true;
        setStatus("History cleared");
      }
    );
  });

  if (cleanupKeepBtn) {
    cleanupKeepBtn.addEventListener("click", () => {
      const currentCount = Number(countEl.textContent) || 0;
      api.storage.local.set(
        { historyCleanupPromptPending: false, historyCleanupAckAt: currentCount },
        () => {
          if (cleanupBannerEl) cleanupBannerEl.hidden = true;
          setStatus("Records kept");
        }
      );
    });
  }

  if (cleanupClearBtn) {
    cleanupClearBtn.addEventListener("click", () => {
      api.storage.local.set(
        { downloadedFiles: [], historyCleanupPromptPending: false, historyCleanupAckAt: 0 },
        () => {
          countEl.textContent = "0";
          if (cleanupBannerEl) cleanupBannerEl.hidden = true;
          setStatus("Cache cleared");
        }
      );
    });
  }

  optionsBtn.addEventListener("click", () => {
    if (api.runtime && typeof api.runtime.openOptionsPage === "function") {
      api.runtime.openOptionsPage();
    } else {
      window.open("options.html", "_blank");
    }
  });

  if (api && api.storage && api.storage.onChanged) {
    api.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      if (
        changes.enabled ||
        changes.hidePopups ||
        changes.showToasts ||
        changes.showFloatingButton ||
        changes.downloadedFiles ||
        changes.historyCleanupPromptPending
      ) {
        loadState();
      }
    });
  }

  loadState();
})();
