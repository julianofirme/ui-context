chrome.storage.onChanged.addListener((changes) => {
  if (changes.grab_enabled) {
    const newEnabled = changes.grab_enabled.newValue ?? true;
    window.postMessage(
      { type: "__GRAB_EXTENSION_TOGGLE__", enabled: newEnabled },
      "*",
    );
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "GRAB_TOGGLE") {
    window.postMessage(
      { type: "__GRAB_EXTENSION_TOGGLE__", enabled: message.enabled },
      "*",
    );
    sendResponse({ success: true });
  }
  return true;
});

window.addEventListener("message", (event) => {
  if (event.data?.type === "__GRAB_QUERY_STATE__") {
    chrome.storage.local.get(["grab_enabled"], (result) => {
      window.postMessage(
        {
          type: "__GRAB_STATE_RESPONSE__",
          enabled: result.grab_enabled ?? true,
        },
        "*",
      );
    });
  }
});
