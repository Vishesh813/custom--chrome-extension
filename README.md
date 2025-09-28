# Universal Video Speed Controller

Control any HTML5 video from a Chrome extension popup, on-page overlay, or keyboard shortcuts.

## Features

- Adjust playback speed between `0.1x` and `16x` with fine control.
- Preset speed buttons and quick `±0.25x` adjustments.
- On-page overlay (`Shift+V`) for direct control without opening the popup.
- Keyboard shortcuts: `Ctrl+Shift+.` (faster), `Ctrl+Shift+,` (slower), `Ctrl+Shift+0` (reset).
- Inline indicator shows the current playback speed briefly whenever it changes.
- Remembers the last used speed across pages using Chrome sync storage.

## Project Structure

- `manifest.json` – Extension entry point and permissions (Manifest v3).
- `background.js` – Handles keyboard commands and relays popup actions.
- `content.js` – Injected into every page to manage videos, overlay, and messaging.
- `popup.html`, `popup.css`, `popup.js` – Popup UI shown from the extension toolbar.

## Getting Started

1. Open Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Choose **Load unpacked** and select the `VideoSpeedController` directory located at `D:\Workspace\VideoSpeedController`.
4. Pin the extension (optional) for quick access.

## Usage

- Click the extension icon to open the popup. Use the slider, number box, quick buttons, or presets to adjust speed.
- Use the overlay by pressing `Shift+V` on a page with video; close it via the ✕ button or `Shift+V` again.
- Keyboard shortcuts (`Ctrl+Shift+.` / `Ctrl+Shift+,` / `Ctrl+Shift+0`) work globally once the page has been visited.
- The popup display updates with the number of controlled videos and current speed.

## Testing Tips

- Visit sites such as YouTube, Vimeo, or HTML5 video demos.
- Ensure the overlay slider updates as you change speed via popup or hotkeys.
- Confirm that closing and reopening a tab retains the last chosen speed.
- Inspect the Chrome DevTools console for any runtime errors if behavior seems off.

## Packaging

When ready to publish:

1. Go to the project directory.
2. Zip the contents (e.g., `VideoSpeedController.zip`) without the parent folder.
3. Submit the zip to the Chrome Web Store Developer Dashboard.

## Notes

- Some DRM-protected players may reject speed changes; the extension handles failures gracefully.
- You can adjust presets or limits by editing `content.js` and `popup.js` constants.
