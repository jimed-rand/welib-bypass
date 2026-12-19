"use strict";

(function () {
  const { DEFAULT_SETTINGS, getApi } = WeLibShared;
  const api = getApi();

  const versionEl = document.getElementById("version");
  const toggleEl = document.getElementById("enabled-toggle");
  const statusLabelEl = document.getElementById("status-label");
  const countEl = document.getElementById("history-count");
  const clearBtn = document.getElementById("clear-history");
  const optionsBtn = document.getElementById("open-options");
  const statusMsgEl = document.getElementById("status-msg");

  function setStatus(text) {
    statusMsgEl.textContent = text;
    if (text) {
      setTimeout(() => {
        if (statusMsgEl.textContent === text) statusMsgEl.textContent = "";
      }, 2000);
    }
  }

  function renderState(state) {
    const isEnabled = state.enabled !== false;
    toggleEl.checked = isEnabled;
    statusLabelEl.textContent = isEnabled ? "Enabled" : "Paused";
    const files = Array.isArray(state.downloadedFiles) ? state.downloadedFiles : [];
    countEl.textContent = String(files.length);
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
    statusLabelEl.textContent = enabled ? "Enabled" : "Paused";
    api.storage.local.set({ enabled }, () => setStatus(enabled ? "Enabled" : "Paused"));
  });

  clearBtn.addEventListener("click", () => {
    if (!window.confirm("Clear all recorded download history?")) return;
    api.storage.local.set({ downloadedFiles: [] }, () => {
      countEl.textContent = "0";
      setStatus("History cleared");
    });
  });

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
      if (changes.enabled || changes.downloadedFiles) loadState();
    });
  }

  loadState();
})();
