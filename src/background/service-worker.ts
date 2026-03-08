import { STORAGE_KEY_ENABLED } from "../constants.js";

const getGlobalEnabled = async (): Promise<boolean> => {
  const result = await chrome.storage.local.get(STORAGE_KEY_ENABLED);
  return result[STORAGE_KEY_ENABLED] ?? true;
};

const setGlobalEnabled = async (enabled: boolean): Promise<void> => {
  await chrome.storage.local.set({ [STORAGE_KEY_ENABLED]: enabled });
};

const updateActionIcon = async (
  tabId: number,
  enabled: boolean,
): Promise<void> => {
  const title = enabled ? "UI Context (Active)" : "UI Context (Inactive)";
  const badgeText = enabled ? "" : "OFF";

  await chrome.action.setTitle({ tabId, title });
  await chrome.action.setBadgeText({ tabId, text: badgeText });
  if (badgeText) {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: "#FF40E0" });
  }
};

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;

  const currentEnabled = await getGlobalEnabled();
  const newEnabled = !currentEnabled;
  await setGlobalEnabled(newEnabled);
  await updateActionIcon(tab.id, newEnabled);

  const allTabs = await chrome.tabs.query({});
  for (const otherTab of allTabs) {
    if (!otherTab.id) continue;
    await updateActionIcon(otherTab.id, newEnabled);
    try {
      await chrome.tabs.sendMessage(otherTab.id, {
        type: "UI_CONTEXT_TOGGLE",
        enabled: newEnabled,
      });
    } catch {
      // HACK: Tab may not have content script loaded yet
    }
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === "loading") {
    const enabled = await getGlobalEnabled();
    await updateActionIcon(tabId, enabled);
  }
});
