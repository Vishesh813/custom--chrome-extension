const MIN_SPEED = 0.1;
const MAX_SPEED = 16.0;
const SPEED_STEP_FINE = 0.05;
const SPEED_STEP_COARSE = 0.25;

const elements = {
  slider: document.getElementById("speedSlider"),
  input: document.getElementById("speedInput"),
  decrease: document.getElementById("decrease"),
  increase: document.getElementById("increase"),
  reset: document.getElementById("reset"),
  status: document.getElementById("status"),
  summary: document.getElementById("summary"),
  presets: document.querySelectorAll(".presets button"),
  toggleOverlay: document.getElementById("toggleOverlay"),
};

let lastKnownState = {
  speed: 1,
  videoCount: 0,
  playingCount: 0,
  overlayVisible: false,
};

function clamp(value, min = MIN_SPEED, max = MAX_SPEED) {
  return Math.min(max, Math.max(min, value));
}

function formatSpeed(value) {
  return `${Number(value).toFixed(2).replace(/\.00$/, "")}x`;
}

function queryActiveTab() {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      const tab = tabs[0];
      if (!tab || tab.id === undefined) {
        reject(new Error("No active tab"));
        return;
      }
      resolve(tab);
    });
  });
}

function sendMessage(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      resolve(response);
    });
  });
}

function injectContentScript(tabId) {
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(
      {
        target: { tabId, allFrames: true },
        files: ["content.js"],
      },
      (results) => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
          return;
        }
        resolve(results);
      }
    );
  });
}

async function sendToContent(message) {
  try {
    const tab = await queryActiveTab();
    try {
      const response = await sendMessage(tab.id, message);
      if (!response) {
        throw new Error("No response from content script");
      }
      return response;
    } catch (error) {
      const messageText = error && error.message ? error.message : "";
      if (
        messageText.includes("Receiving end does not exist") ||
        messageText.includes("Could not establish connection")
      ) {
        await injectContentScript(tab.id);
        const retryResponse = await sendMessage(tab.id, message);
        if (!retryResponse) {
          throw new Error("No response from content script after injection");
        }
        return retryResponse;
      }
      throw error;
    }
  } catch (error) {
    handleError(error);
    throw error;
  }
}

function handleError(error) {
  console.debug("UVSC popup error", error);
  elements.status.textContent = "--";
  elements.summary.textContent = "No controllable video detected.";
}

function updateUI(state) {
  lastKnownState = { ...lastKnownState, ...state };
  const { speed, videoCount, playingCount, overlayVisible } = lastKnownState;

  if (typeof speed === "number") {
    const value = clamp(speed);
    elements.slider.value = value;
    elements.input.value = value.toFixed(2);
    elements.status.textContent = formatSpeed(value);
  }

  if (videoCount && videoCount > 0) {
    if (playingCount && playingCount > 0) {
      elements.summary.textContent = `Controlling ${videoCount} videos, ${playingCount} playing.`;
    } else {
      elements.summary.textContent = `Controlling ${videoCount} video${videoCount > 1 ? "s" : ""}. Start playback to adjust speed.`;
    }
  } else {
    elements.summary.textContent = "No controllable video detected.";
  }

  elements.presets.forEach((button) => {
    const targetSpeed = Number(button.dataset.speed);
    if (Math.abs(targetSpeed - lastKnownState.speed) < 0.01) {
      button.classList.add("active");
    } else {
      button.classList.remove("active");
    }
  });

  elements.toggleOverlay.textContent = overlayVisible
    ? "Hide Overlay (Shift+V)"
    : "Show Overlay (Shift+V)";
}

async function refreshState() {
  try {
    const state = await sendToContent({ type: "getState" });
    if (state) {
      updateUI(state);
    }
  } catch (error) {
    handleError(error);
  }
}

async function applySpeed(value) {
  const clamped = clamp(value);
  try {
    const state = await sendToContent({ type: "setSpeed", value: clamped });
    if (state) {
      updateUI(state);
    }
  } catch (error) {
    handleError(error);
  }
}

async function bumpSpeed(delta) {
  try {
    const state = await sendToContent({ type: "bumpSpeed", delta });
    if (state) {
      updateUI(state);
    }
  } catch (error) {
    handleError(error);
  }
}

async function toggleOverlay() {
  try {
    const state = await sendToContent({ type: "toggleOverlay" });
    if (state) {
      updateUI(state);
    }
  } catch (error) {
    handleError(error);
  }
}

function wireEvents() {
  elements.slider.min = MIN_SPEED;
  elements.slider.max = MAX_SPEED;
  elements.slider.step = SPEED_STEP_FINE;
  elements.slider.addEventListener("input", (event) => {
    const value = Number(event.target.value);
    elements.input.value = value.toFixed(2);
  });
  elements.slider.addEventListener("change", (event) => {
    const value = Number(event.target.value);
    applySpeed(value);
  });

  elements.input.min = MIN_SPEED;
  elements.input.max = MAX_SPEED;
  elements.input.step = SPEED_STEP_COARSE;
  elements.input.addEventListener("change", (event) => {
    const value = Number(event.target.value);
    if (!Number.isFinite(value)) {
      event.target.value = lastKnownState.speed.toFixed(2);
      return;
    }
    applySpeed(value);
  });

  elements.decrease.addEventListener("click", () => bumpSpeed(-SPEED_STEP_COARSE));
  elements.increase.addEventListener("click", () => bumpSpeed(SPEED_STEP_COARSE));
  elements.reset.addEventListener("click", () => applySpeed(1));

  elements.presets.forEach((button) => {
    button.addEventListener("click", () => {
      const value = Number(button.dataset.speed);
      applySpeed(value);
    });
  });

  elements.toggleOverlay.addEventListener("click", () => toggleOverlay());
}

wireEvents();
refreshState();
