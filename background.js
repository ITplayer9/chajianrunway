function sanitizeFolder(folder) {
  if (!folder || typeof folder !== "string") {
    return "";
  }
  const cleaned = folder
    .replace(/^[\\/]+/, "")
    .replace(/\.\./g, "")
    .replace(/[<>:"|?*]/g, "_")
    .trim();
  return cleaned;
}

function guessExtFromUrl(url) {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\.[a-zA-Z0-9]{2,5}$/);
    if (match) {
      return match[0].toLowerCase();
    }
  } catch (err) {
    // ignore
  }
  return ".bin";
}

function sanitizeBaseName(value) {
  if (!value || typeof value !== "string") {
    return "asset";
  }
  const cleaned = value.replace(/[^\p{L}\p{N}._-]/gu, "_").replace(/_+/g, "_").trim();
  return cleaned || "asset";
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === "RUNWAY_QUEUE_GET_TAB_ID") {
    const tabId = sender && sender.tab && Number.isFinite(sender.tab.id) ? sender.tab.id : null;
    const windowId = sender && sender.tab && Number.isFinite(sender.tab.windowId) ? sender.tab.windowId : null;
    sendResponse({ ok: tabId !== null, tabId, windowId });
    return;
  }

  if (message && message.type === "RUNWAY_QUEUE_ACTIVATE_AND_FOCUS_NODE") {
    const payload = message.payload || {};
    const tabId = Number(payload.tabId);
    const nodeId = typeof payload.nodeId === "string" ? payload.nodeId.trim() : "";
    const name = typeof payload.name === "string" ? payload.name : "";
    if (!Number.isFinite(tabId) || !nodeId) {
      sendResponse({ ok: false, error: "invalid payload" });
      return;
    }
    chrome.tabs.get(tabId, (tab) => {
      const getErr = chrome.runtime && chrome.runtime.lastError;
      if (getErr || !tab) {
        sendResponse({ ok: false, error: getErr && getErr.message ? getErr.message : "tab not found" });
        return;
      }
      const windowId = Number(tab.windowId);
      const activateTab = () => {
        chrome.tabs.update(tabId, { active: true }, () => {
          const updateErr = chrome.runtime && chrome.runtime.lastError;
          if (updateErr) {
            sendResponse({ ok: false, error: updateErr.message || "activate tab failed" });
            return;
          }
          chrome.tabs.sendMessage(
            tabId,
            { type: "RUNWAY_QUEUE_FOCUS_NODE", payload: { nodeId, name } },
            (resp) => {
              const sendErr = chrome.runtime && chrome.runtime.lastError;
              if (sendErr) {
                sendResponse({ ok: false, error: sendErr.message || "send focus message failed" });
                return;
              }
              sendResponse(resp && typeof resp === "object" ? resp : { ok: true });
            }
          );
        });
      };

      if (Number.isFinite(windowId)) {
        chrome.windows.update(windowId, { focused: true }, () => {
          const winErr = chrome.runtime && chrome.runtime.lastError;
          if (winErr) {
            // Fallback: still try activate tab
            activateTab();
            return;
          }
          activateTab();
        });
      } else {
        activateTab();
      }
    });
    return true;
  }

  if (message && message.type === "RUNWAY_QUEUE_OPEN_DOWNLOAD_DIR") {
    if (!chrome.downloads || typeof chrome.downloads.showDefaultFolder !== "function") {
      sendResponse({ ok: false, error: "showDefaultFolder not supported" });
      return;
    }
    try {
      chrome.downloads.showDefaultFolder();
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({ ok: false, error: err && err.message ? err.message : "open folder failed" });
    }
    return;
  }

  if (!message || message.type !== "RUNWAY_QUEUE_DOWNLOAD") {
    return;
  }

  const payload = message.payload || {};
  const url = payload.url;
  if (!url || typeof url !== "string") {
    sendResponse({ ok: false, error: "Invalid download URL" });
    return;
  }

  const folder = sanitizeFolder(payload.subfolder);
  const baseName = sanitizeBaseName(payload.baseName || "asset");
  const ext = guessExtFromUrl(url);
  const filename = folder ? `${folder}/${baseName}${ext}` : `${baseName}${ext}`;

  chrome.downloads.download(
    {
      url,
      filename,
      saveAs: false,
      conflictAction: "uniquify"
    },
    (downloadId) => {
      const err = chrome.runtime.lastError;
      if (err) {
        sendResponse({ ok: false, error: err.message || "download failed" });
        return;
      }
      sendResponse({ ok: true, downloadId, filename });
    }
  );

  return true;
});
