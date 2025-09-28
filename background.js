const SPEED_STEP = 0.25;
const injectedTabs = new Map();

function sendMessageToActiveTab(message) {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const [activeTab] = tabs;
    if (!activeTab || !activeTab.id) {
      return;
    }
    chrome.tabs.sendMessage(activeTab.id, message, () => {
      if (chrome.runtime.lastError) {
        // Content script might not be injected yet; ignore.
      }
    });
  });
}

function isInjectable(tab) {
  if (!tab || !tab.id || tab.discarded) {
    return false;
  }
  return isInjectableUrl(tab.url);
}

function isInjectableUrl(url = "") {
  if (typeof url !== "string") {
    return false;
  }
  return url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file://");
}

function injectIntoTab(tabId) {
  if (typeof tabId !== "number") {
    return;
  }
  injectedTabs.set(tabId, Date.now());
  chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ["content.js"],
  }, () => {
    if (chrome.runtime.lastError) {
      // Ignore injection errors (e.g., restricted pages)
    }
  });
}

function injectContentScript(tabIds) {
  if (!Array.isArray(tabIds)) {
    return;
  }
  tabIds
    .filter((tabId) => typeof tabId === "number")
    .forEach((tabId) => {
      injectIntoTab(tabId);
    });
}

function reinjectAllTabs() {
  chrome.tabs.query({}, (tabs) => {
    const injectableTabIds = tabs.filter(isInjectable).map((tab) => tab.id);
    injectContentScript(injectableTabIds);
  });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "applySpeedToAll") {
    sendMessageToActiveTab({ type: "setSpeed", value: request.value });
    sendResponse({ ok: true });
  }
  return false;
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "increase-speed") {
    sendMessageToActiveTab({ type: "bumpSpeed", delta: SPEED_STEP });
  } else if (command === "decrease-speed") {
    sendMessageToActiveTab({ type: "bumpSpeed", delta: -SPEED_STEP });
  } else if (command === "reset-speed") {
    sendMessageToActiveTab({ type: "setSpeed", value: 1.0 });
  }
});

chrome.runtime.onStartup.addListener(reinjectAllTabs);
chrome.runtime.onInstalled.addListener(() => {
  reinjectAllTabs();
});

function handleNavigation(details) {
  if (details.frameId !== 0) {
    return;
  }
  if (!isInjectableUrl(details.url)) {
    return;
  }
  injectIntoTab(details.tabId);
}

chrome.webNavigation.onCommitted.addListener(handleNavigation);
chrome.webNavigation.onHistoryStateUpdated.addListener(handleNavigation);

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete") {
    return;
  }
  if (!isInjectable(tab)) {
    return;
  }
  const lastInjected = injectedTabs.get(tabId) || 0;
  if (Date.now() - lastInjected < 1000) {
    return;
  }
  injectIntoTab(tabId);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  injectedTabs.delete(tabId);
});
