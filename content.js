(() => {
  if (window.__uvscInitialized) {
    if (typeof window.__uvscRefresh === "function") {
      window.__uvscRefresh();
    }
    return;
  }
  window.__uvscInitialized = true;

  const SPEED_STORAGE_KEY = "uvsc:lastSpeed";
const DEFAULT_SPEED = 1.0;
const MIN_SPEED = 0.1;
const MAX_SPEED = 16.0;
const SPEED_DECIMALS = 2;
const INDICATOR_HIDE_DELAY = 1200;
const OVERLAY_ID = "uvsc-overlay";
const OVERLAY_SLIDER_ID = "uvsc-slider";
const OVERLAY_INPUT_ID = "uvsc-input";
const OVERLAY_CLOSE_ID = "uvsc-close";

let currentSpeed = DEFAULT_SPEED;
let videos = new Set();
const videosWithListeners = new WeakSet();
const listenerRegistry = new WeakMap();
let indicatorElement = null;
let indicatorTimeoutId = null;
let isApplyingInternalChange = false;
let overlayElement = null;

function clampSpeed(value) {
  if (!Number.isFinite(value)) {
    return DEFAULT_SPEED;
  }
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, value));
}

function formatSpeed(value) {
  return value.toFixed(SPEED_DECIMALS).replace(/\.00$/, "");
}

function ensureStylesInjected() {
  if (document.getElementById("uvsc-style")) {
    return;
  }
  const style = document.createElement("style");
  style.id = "uvsc-style";
  style.textContent = `
    #uvsc-indicator {
      position: fixed;
      top: 12px;
      left: 12px;
      z-index: 2147483647;
      background: rgba(0, 0, 0, 0.7);
      color: #fff;
      font: 600 14px/1.2 "Segoe UI", sans-serif;
      padding: 6px 10px;
      border-radius: 999px;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease;
      backdrop-filter: blur(4px);
    }
    #uvsc-indicator.visible {
      opacity: 1;
    }
    #${OVERLAY_ID} {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 2147483647;
      width: 220px;
      padding: 16px;
      border-radius: 12px;
      background: rgba(18, 18, 18, 0.92);
      color: #fafafa;
      font-family: "Segoe UI", sans-serif;
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.4);
      display: flex;
      flex-direction: column;
      gap: 12px;
      backdrop-filter: blur(12px);
    }
    #${OVERLAY_ID} label {
      font-size: 13px;
      font-weight: 600;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    #${OVERLAY_INPUT_ID} {
      width: 66px;
      border: none;
      border-radius: 8px;
      padding: 6px 8px;
      font-size: 14px;
      text-align: center;
      background: rgba(255, 255, 255, 0.1);
      color: inherit;
    }
    #${OVERLAY_INPUT_ID}:focus {
      outline: 2px solid rgba(255, 255, 255, 0.35);
    }
    #${OVERLAY_SLIDER_ID} {
      width: 100%;
    }
    #${OVERLAY_CLOSE_ID} {
      align-self: flex-end;
      background: transparent;
      border: none;
      color: inherit;
      cursor: pointer;
      font-size: 12px;
      opacity: 0.8;
    }
    #${OVERLAY_CLOSE_ID}:hover {
      opacity: 1;
    }
    #${OVERLAY_ID} button.preset {
      border: none;
      border-radius: 999px;
      padding: 6px 10px;
      background: rgba(255, 255, 255, 0.12);
      color: inherit;
      cursor: pointer;
      font-size: 13px;
      transition: background 0.2s ease;
    }
    #${OVERLAY_ID} button.preset:hover {
      background: rgba(255, 255, 255, 0.22);
    }
    #${OVERLAY_ID} button.preset.active {
      background: rgba(255, 255, 255, 0.35);
      color: #121212;
      font-weight: 600;
    }
  `;
  document.documentElement.appendChild(style);
}

function ensureIndicator() {
  if (indicatorElement) {
    return indicatorElement;
  }
  ensureStylesInjected();
  indicatorElement = document.createElement("div");
  indicatorElement.id = "uvsc-indicator";
  indicatorElement.textContent = `${formatSpeed(currentSpeed)}x`;
  const parent = document.body || document.documentElement;
  parent.appendChild(indicatorElement);
  return indicatorElement;
}

function showIndicator() {
  const el = ensureIndicator();
  el.textContent = `${formatSpeed(currentSpeed)}x`;
  el.classList.remove("visible");
  // Force reflow so consecutive rapid updates re-trigger the transition.
  void el.offsetWidth;
  el.classList.add("visible");
  if (indicatorTimeoutId) {
    clearTimeout(indicatorTimeoutId);
  }
  indicatorTimeoutId = setTimeout(() => {
    el.classList.remove("visible");
  }, INDICATOR_HIDE_DELAY);
}

function createOverlay() {
  ensureStylesInjected();
  if (overlayElement) {
    return overlayElement;
  }
  overlayElement = document.createElement("section");
  overlayElement.id = OVERLAY_ID;
  overlayElement.innerHTML = `
    <button id="${OVERLAY_CLOSE_ID}" aria-label="Close speed controller">✕</button>
    <label for="${OVERLAY_SLIDER_ID}">
      Speed
      <input id="${OVERLAY_INPUT_ID}" type="number" step="0.1" min="${MIN_SPEED}" max="${MAX_SPEED}" />
    </label>
    <input id="${OVERLAY_SLIDER_ID}" type="range" min="${MIN_SPEED}" max="${MAX_SPEED}" step="0.05" />
    <div class="presets"></div>
  `;

  const presets = [0.25, 0.5, 1, 1.25, 1.5, 2, 3, 4];
  const presetsContainer = overlayElement.querySelector(".presets");
  presets.forEach((value) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "preset";
    button.dataset.speed = String(value);
    button.textContent = `${formatSpeed(value)}x`;
    button.addEventListener("click", () => setSpeed(value));
    presetsContainer.appendChild(button);
  });

  overlayElement.querySelector(`#${OVERLAY_CLOSE_ID}`).addEventListener("click", () => {
    overlayElement.remove();
    overlayElement = null;
  });

  const input = overlayElement.querySelector(`#${OVERLAY_INPUT_ID}`);
  const slider = overlayElement.querySelector(`#${OVERLAY_SLIDER_ID}`);

  input.addEventListener("change", () => {
    const value = clampSpeed(Number(input.value));
    setSpeed(value);
    syncOverlay(true);
  });

  slider.addEventListener("input", () => {
    const value = clampSpeed(Number(slider.value));
    setSpeed(value);
    syncOverlay(true);
  });

  document.documentElement.appendChild(overlayElement);
  syncOverlay(true);
  return overlayElement;
}

function syncOverlay(skipSetSpeed = false) {
  if (!overlayElement) {
    return;
  }
  const input = overlayElement.querySelector(`#${OVERLAY_INPUT_ID}`);
  const slider = overlayElement.querySelector(`#${OVERLAY_SLIDER_ID}`);
  if (input) {
    input.value = formatSpeed(currentSpeed);
  }
  if (slider) {
    slider.value = String(currentSpeed);
  }
  const presetButtons = overlayElement.querySelectorAll("button.preset");
  presetButtons.forEach((button) => {
    const speed = Number(button.dataset.speed);
    if (Math.abs(speed - currentSpeed) < 0.01) {
      button.classList.add("active");
    } else {
      button.classList.remove("active");
    }
  });
  if (!skipSetSpeed) {
    setSpeed(currentSpeed, { silent: true });
  }
}

function applySpeedToVideo(video) {
  if (!video || typeof video.playbackRate !== "number") {
    return;
  }
  if (!videos.has(video)) {
    videos.add(video);
  }
  if (!videosWithListeners.has(video)) {
    videosWithListeners.add(video);
    const handlers = {
      ratechange: onExternalRateChange,
      loadedmetadata: handleVideoLifecycleEvent,
      play: handleVideoLifecycleEvent,
      emptied: handleVideoEmptied,
    };
    listenerRegistry.set(video, handlers);
    video.addEventListener("ratechange", handlers.ratechange, { passive: true });
    video.addEventListener("loadedmetadata", handlers.loadedmetadata, { passive: true });
    video.addEventListener("play", handlers.play, { passive: true });
    video.addEventListener("emptied", handlers.emptied, { passive: true });
  }
  if (Math.abs(video.playbackRate - currentSpeed) > 0.001) {
    isApplyingInternalChange = true;
    try {
      video.playbackRate = currentSpeed;
    } catch (_) {
      // Some sites may block direct assignment; ignore.
    } finally {
      queueMicrotask(() => {
        isApplyingInternalChange = false;
      });
    }
  }
}

function applySpeedToAllVideos() {
  videos.forEach((video) => applySpeedToVideo(video));
}

function handleVideoLifecycleEvent(event) {
  const video = event.target;
  requestAnimationFrame(() => {
    applySpeedToVideo(video);
  });
}

function handleGlobalPlay(event) {
  const target = event.target;
  if (target instanceof HTMLVideoElement) {
    applySpeedToVideo(target);
  }
}

function handleGlobalLoadedMetadata(event) {
  const target = event.target;
  if (target instanceof HTMLVideoElement) {
    applySpeedToVideo(target);
  }
}

function handleVideoEmptied(event) {
  const video = event.target;
  queueMicrotask(() => {
    if (video.isConnected) {
      applySpeedToVideo(video);
    } else {
      cleanupVideo(video);
    }
  });
}

function refreshVideos() {
  const allVideos = document.querySelectorAll("video");
  allVideos.forEach((video) => applySpeedToVideo(video));
  videos.forEach((tracked) => {
    if (!tracked.isConnected) {
      cleanupVideo(tracked);
    }
  });
  return {
    total: allVideos.length,
    playing: Array.from(allVideos).filter((video) => {
      try {
        return !video.paused && !video.ended && video.readyState > 0;
      } catch (error) {
        return false;
      }
    }).length,
  };
}

function findAndAttachVideos(root = document) {
  const found = root.querySelectorAll("video");
  found.forEach((video) => applySpeedToVideo(video));
}

function cleanupVideo(video) {
  if (!video) {
    return;
  }
  videos.delete(video);
  videosWithListeners.delete(video);
  const handlers = listenerRegistry.get(video);
  if (handlers) {
    video.removeEventListener("ratechange", handlers.ratechange);
    video.removeEventListener("loadedmetadata", handlers.loadedmetadata);
    video.removeEventListener("play", handlers.play);
    video.removeEventListener("emptied", handlers.emptied);
    listenerRegistry.delete(video);
  }
}

function onExternalRateChange(event) {
  if (isApplyingInternalChange) {
    return;
  }
  const video = event.target;
  const newSpeed = clampSpeed(video.playbackRate);
  if (Math.abs(newSpeed - currentSpeed) > 0.001) {
    currentSpeed = newSpeed;
    persistCurrentSpeed();
    syncOverlay(true);
    showIndicator();
  }
}

function persistCurrentSpeed() {}

function setSpeed(value, options = {}) {
  const clamped = clampSpeed(value);
  currentSpeed = clamped;
  applySpeedToAllVideos();
  persistCurrentSpeed();
  syncOverlay(true);
  if (!options.silent) {
    showIndicator();
  }
  return currentSpeed;
}

function bumpSpeed(delta) {
  return setSpeed(currentSpeed + delta);
}

function handleMessage(message, sender, sendResponse) {
  if (!message || typeof message !== "object") {
    return;
  }
  switch (message.type) {
    case "setSpeed": {
      const updated = setSpeed(message.value);
      const counts = refreshVideos();
      sendResponse?.({
        speed: updated,
        videoCount: counts.total,
        playingCount: counts.playing,
        overlayVisible: Boolean(overlayElement),
      });
      break;
    }
    case "bumpSpeed": {
      const updated = bumpSpeed(message.delta || 0);
      const counts = refreshVideos();
      sendResponse?.({
        speed: updated,
        videoCount: counts.total,
        playingCount: counts.playing,
        overlayVisible: Boolean(overlayElement),
      });
      break;
    }
    case "getState": {
      const counts = refreshVideos();
      sendResponse?.({
        speed: currentSpeed,
        videoCount: counts.total,
        playingCount: counts.playing,
        overlayVisible: Boolean(overlayElement),
      });
      break;
    }
    case "toggleOverlay": {
      if (overlayElement) {
        overlayElement.remove();
        overlayElement = null;
      } else {
        createOverlay();
      }
      const counts = refreshVideos();
      sendResponse?.({
        speed: currentSpeed,
        overlayVisible: Boolean(overlayElement),
        videoCount: counts.total,
        playingCount: counts.playing,
      });
      break;
    }
    default:
      break;
  }
}

function initMutationObserver() {
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach((node) => {
        if (node instanceof HTMLVideoElement) {
          applySpeedToVideo(node);
        } else if (node instanceof HTMLElement) {
          findAndAttachVideos(node);
        }
      });
      mutation.removedNodes.forEach((node) => {
        if (node instanceof HTMLVideoElement) {
          cleanupVideo(node);
        } else if (node instanceof HTMLElement) {
          node.querySelectorAll("video").forEach((video) => cleanupVideo(video));
        }
      });
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}

function restoreSpeedFromStorage() {
  chrome.storage.sync.get(SPEED_STORAGE_KEY, (items) => {
    const stored = items[SPEED_STORAGE_KEY];
    if (stored !== undefined) {
      setSpeed(clampSpeed(Number(stored)), { silent: true });
    } else {
      setSpeed(DEFAULT_SPEED, { silent: true });
    }
  });
}

function handleKeydown(event) {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }
  if (event.target && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA" || event.target.isContentEditable)) {
    return;
  }
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  switch (key) {
    case "w":
      event.preventDefault();
      bumpSpeed(0.25);
      break;
    case "q":
      event.preventDefault();
      bumpSpeed(-0.25);
      break;
    case "r":
      event.preventDefault();
      setSpeed(DEFAULT_SPEED);
      break;
    case "]":
      event.preventDefault();
      bumpSpeed(0.25);
      break;
    case "[":
      event.preventDefault();
      bumpSpeed(-0.25);
      break;
    case "=":
    case "+":
      event.preventDefault();
      bumpSpeed(0.25);
      break;
    case "-":
      event.preventDefault();
      bumpSpeed(-0.25);
      break;
    case "0":
      if (event.shiftKey) {
        event.preventDefault();
        setSpeed(DEFAULT_SPEED);
      }
      break;
    case "v":
      if (event.shiftKey) {
        event.preventDefault();
        if (overlayElement) {
          overlayElement.remove();
          overlayElement = null;
        } else {
          createOverlay();
        }
      }
      break;
    default:
      break;
  }
}

function init() {
  ensureStylesInjected();
  restoreSpeedFromStorage();
  findAndAttachVideos();
  initMutationObserver();
  document.addEventListener("keydown", handleKeydown, { passive: false });
  document.addEventListener("play", handleGlobalPlay, true);
  document.addEventListener("loadedmetadata", handleGlobalLoadedMetadata, true);
  chrome.runtime.onMessage.addListener(handleMessage);
}

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", init, { once: true });
} else {
  init();
}

window.__uvscRefresh = () => {
  try {
    refreshVideos();
  } catch (error) {
    // Ignore refresh errors during reinjection.
  }
};

})();
