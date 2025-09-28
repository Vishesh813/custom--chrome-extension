const SPEED_STEP = 0.25;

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
