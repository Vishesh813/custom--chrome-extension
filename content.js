(() => {
  const prevTeardown = window.__uvscTeardown;
  if (typeof prevTeardown === "function") {
    try {
      prevTeardown();
    } catch (_) {
      // ignore teardown errors
    }
  }

  const STEP = 0.25;
  const MIN_SPEED = STEP;
  const MAX_SPEED = 16;
  const DEFAULT_SPEED = 1;

  let currentSpeed = DEFAULT_SPEED;
  const trackedVideos = new Set();
  const listenerRegistry = new WeakMap();
  let observer = null;
  let indicator = null;
  let indicatorTimeout = null;
  let isInternalUpdate = false;

  const snap = (value) => {
    if (!Number.isFinite(value)) {
      return DEFAULT_SPEED;
    }
    return Math.round(value / STEP) * STEP;
  };

  const clamp = (value) => {
    const snapped = snap(value);
    return Math.min(MAX_SPEED, Math.max(MIN_SPEED, snapped));
  };

  function formatSpeed(value) {
    return `${value.toFixed(2).replace(/\.00$/, "")}x`;
  }

  function ensureIndicator() {
    if (indicator) {
      return indicator;
    }
    const styleId = "uvsc-basic-style";
    if (!document.getElementById(styleId)) {
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = `
        #uvsc-basic-indicator {
          position: fixed;
          top: 12px;
          left: 12px;
          z-index: 2147483647;
          background: rgba(0, 0, 0, 0.75);
          color: #fff;
          font: 600 14px/1.2 "Segoe UI", sans-serif;
          padding: 6px 10px;
          border-radius: 999px;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.2s ease;
        }
        #uvsc-basic-indicator.visible {
          opacity: 1;
        }
      `;
      document.head.appendChild(style);
    }
    indicator = document.createElement("div");
    indicator.id = "uvsc-basic-indicator";
    indicator.textContent = formatSpeed(currentSpeed);
    (document.body || document.documentElement).appendChild(indicator);
    return indicator;
  }

  function showIndicator() {
    const el = ensureIndicator();
    el.textContent = formatSpeed(currentSpeed);
    el.classList.remove("visible");
    void el.offsetWidth; // force reflow
    el.classList.add("visible");
    if (indicatorTimeout) {
      clearTimeout(indicatorTimeout);
    }
    indicatorTimeout = setTimeout(() => {
      el.classList.remove("visible");
    }, 1000);
  }

  function applySpeed(video) {
    if (!video || typeof video.playbackRate !== "number") {
      return;
    }
    const desired = currentSpeed;
    if (Math.abs(video.playbackRate - desired) < 0.001) {
      return;
    }
    isInternalUpdate = true;
    try {
      video.playbackRate = desired;
    } catch (_) {
      // ignore assignment failures
    } finally {
      queueMicrotask(() => {
        isInternalUpdate = false;
      });
    }
  }

  function applySpeedToAll() {
    trackedVideos.forEach(applySpeed);
  }

  function handleRateChange(event) {
    if (isInternalUpdate) {
      return;
    }
    const video = event.target;
    const next = clamp(video.playbackRate);
    if (Math.abs(next - currentSpeed) > 0.001) {
      currentSpeed = next;
      applySpeedToAll();
      showIndicator();
    } else if (Math.abs(video.playbackRate - next) > 0.001) {
      applySpeed(video);
    }
  }

  function registerVideo(video) {
    if (!(video instanceof HTMLVideoElement) || trackedVideos.has(video)) {
      return;
    }
    trackedVideos.add(video);
    const handlers = {
      ratechange: handleRateChange,
      loadedmetadata: () => applySpeed(video),
      play: () => applySpeed(video),
      emptied: () => unregisterVideo(video),
    };
    listenerRegistry.set(video, handlers);
    video.addEventListener("ratechange", handlers.ratechange, { passive: true });
    video.addEventListener("loadedmetadata", handlers.loadedmetadata, { passive: true });
    video.addEventListener("play", handlers.play, { passive: true });
    video.addEventListener("emptied", handlers.emptied, { passive: true });
    applySpeed(video);
  }

  function unregisterVideo(video) {
    if (!trackedVideos.has(video)) {
      return;
    }
    trackedVideos.delete(video);
    const handlers = listenerRegistry.get(video);
    if (handlers) {
      video.removeEventListener("ratechange", handlers.ratechange);
      video.removeEventListener("loadedmetadata", handlers.loadedmetadata);
      video.removeEventListener("play", handlers.play);
      video.removeEventListener("emptied", handlers.emptied);
      listenerRegistry.delete(video);
    }
  }

  function refresh(root = document) {
    root.querySelectorAll("video").forEach(registerVideo);
  }

  function setSpeed(value, options = {}) {
    const { silent = false, forceIndicator = false } = options;
    const next = clamp(value);
    const changed = Math.abs(next - currentSpeed) > 0.001;
    currentSpeed = next;
    applySpeedToAll();
    if (!silent && (changed || forceIndicator)) {
      showIndicator();
    }
    return currentSpeed;
  }

  function bump(delta) {
    return setSpeed(currentSpeed + delta);
  }

  function handleKeydown(event) {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const target = event.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
      return;
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    switch (key) {
      case "w":
        event.preventDefault();
        bump(STEP);
        break;
      case "q":
        event.preventDefault();
        bump(-STEP);
        break;
      case "r":
        event.preventDefault();
        setSpeed(DEFAULT_SPEED, { forceIndicator: true });
        break;
      default:
        break;
    }
  }

  function handleMessage(message, sender, sendResponse) {
    if (!message || typeof message !== "object" || typeof sendResponse !== "function") {
      return;
    }
    let response;
    switch (message.type) {
      case "setSpeed":
        response = { speed: setSpeed(message.value) };
        break;
      case "bumpSpeed":
        response = { speed: bump(message.delta || 0) };
        break;
      case "getState":
        response = { speed: currentSpeed };
        break;
      default:
        return;
    }
    response.videoCount = trackedVideos.size;
    sendResponse(response);
  }

  function init() {
    refresh(document);
    if (!observer) {
      observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          mutation.addedNodes.forEach((node) => {
            if (node instanceof HTMLVideoElement) {
              registerVideo(node);
            } else if (node instanceof HTMLElement) {
              refresh(node);
            }
          });
          mutation.removedNodes.forEach((node) => {
            if (node instanceof HTMLVideoElement) {
              unregisterVideo(node);
            } else if (node instanceof HTMLElement) {
              node.querySelectorAll("video").forEach(unregisterVideo);
            }
          });
        });
      });
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
    }
    document.addEventListener("keydown", handleKeydown, { passive: false });
    chrome.runtime.onMessage.addListener(handleMessage);
    setSpeed(DEFAULT_SPEED, { forceIndicator: true });
  }

  function teardown() {
    document.removeEventListener("keydown", handleKeydown, { passive: false });
    chrome.runtime.onMessage.removeListener(handleMessage);
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    trackedVideos.forEach(unregisterVideo);
    trackedVideos.clear();
    if (indicatorTimeout) {
      clearTimeout(indicatorTimeout);
      indicatorTimeout = null;
    }
    if (indicator) {
      indicator.remove();
      indicator = null;
    }
  }

  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.__uvscTeardown = teardown;
})();
