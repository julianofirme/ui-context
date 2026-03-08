chrome.storage.onChanged.addListener((changes) => {
  if (changes.ui_context_enabled) {
    const newEnabled = changes.ui_context_enabled.newValue ?? true;
    window.postMessage(
      { type: "__UI_CONTEXT_TOGGLE__", enabled: newEnabled },
      "*",
    );
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "UI_CONTEXT_TOGGLE") {
    window.postMessage(
      { type: "__UI_CONTEXT_TOGGLE__", enabled: message.enabled },
      "*",
    );
    sendResponse({ success: true });
  }
  return true;
});

window.addEventListener("message", (event) => {
  if (event.data?.type === "__UI_CONTEXT_QUERY_STATE__") {
    chrome.storage.local.get(["ui_context_enabled"], (result) => {
      window.postMessage(
        {
          type: "__UI_CONTEXT_STATE_RESPONSE__",
          enabled: result.ui_context_enabled ?? true,
        },
        "*",
      );
    });
  }
});
