# WARP.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

## Project Overview

ElemClip is a Chrome Manifest V3 extension that allows users to select page elements and extract their content in multiple formats (text, HTML, or Markdown). It features a side panel UI for managing extraction history and viewing extracted content.

## Development Commands

### Testing the Extension
```powershell
# Load unpacked extension in Chrome
# 1. Navigate to chrome://extensions/
# 2. Enable "Developer mode" (top right)
# 3. Click "Load unpacked"
# 4. Select the ElemClip directory
```

### Debugging
- **Background Service Worker**: chrome://extensions/ → "Inspect views: service worker"
- **Content Script**: Open DevTools on any webpage where extension is active
- **Popup/Side Panel**: Right-click side panel → "Inspect"

### Quick Reload
After making changes, go to chrome://extensions/ and click the refresh icon for ElemClip

## Architecture

### Extension Communication Flow

```
User Action → background.js (Service Worker) → content.js (Injected Script) → DOM Interaction
                    ↓                                      ↓
            chrome.storage.sync                    Overlays & Modals
                    ↓                                      ↓
              popup.js (Side Panel) ←────────── chrome.runtime.sendMessage
```

### Core Components

1. **background.js** - Service worker that:
   - Handles extension lifecycle events
   - Manages text extraction history (in-memory, max 50 items)
   - Coordinates message passing between popup and content scripts
   - Opens side panel on extension icon click
   - Listens for keyboard command triggers

2. **content.js** - Content script injected into web pages:
   - Implements element selection with visual highlighting overlay
   - Builds CSS selector paths using `nth-of-type` for precise targeting
   - Extracts content in three formats: text, HTML, Markdown
   - Creates modal for large preview (in-page)
   - Handles keyboard shortcuts (Esc to cancel, Shift to select parent element)
   - Uses `window.elemclipLoaded` flag to prevent duplicate injection

3. **popup.js** - Side panel interface:
   - Displays extraction history with timestamps
   - Manages current text display with edit/preview capabilities
   - Provides format selection (text/HTML/Markdown) stored in `chrome.storage.sync`
   - Implements in-popup modal for expanded text view
   - Syncs state with content script modals

### Key Technical Details

**Element Selection Algorithm** (content.js):
- Traverses DOM from target element up to `<body>`
- Constructs CSS selector path with `nth-of-type()` for disambiguation
- Uses `position: fixed` overlays that track element position during scroll/resize
- Parent element selection via Shift key modifies `selectedElement` reference

**Content Extraction Formats**:
- **Text**: Uses `element.innerText` (preserves formatting)
- **HTML**: Uses `element.outerHTML` (can be formatted with beautify-html.js)
- **Markdown**: Converts HTML using Turndown library (libs/turndown.js)

**Message Protocol**:
- `ENABLE_SELECTION` / `DISABLE_SELECTION` - Control selection mode
- `TEXT_EXTRACTED` - Sent from content → background with extracted text
- `TEXT_HISTORY_UPDATED` - Broadcast from background → popup
- `OPEN_MODAL` - Open large preview modal in content script
- `MODAL_TEXT_CHANGED` / `MODAL_CLOSED` - Sync modal state

**Storage**:
- `chrome.storage.sync` stores only the `copyFormat` preference (text/html/markdown)
- History is stored in-memory in background.js (lost on extension reload)

### External Dependencies

- **libs/turndown.js** - HTML to Markdown converter (accessed via `window.TurndownService`)
- **libs/beautify-html.js** - HTML formatter (accessed via `window.html_beautify` or `html_beautify`)

Both libraries are injected into pages via manifest's `content_scripts` section.

## Important Implementation Notes

### Content Script Injection
The extension uses both static injection (via manifest) and dynamic injection (via `chrome.scripting.executeScript`). When activating selection mode:
1. First attempts to send message to existing content script
2. If it fails (content script not loaded), dynamically injects content.js
3. Waits 200ms before sending activation message after injection

### Overlay Positioning
Overlays use `position: fixed` with viewport coordinates from `getBoundingClientRect()`. Scroll and resize handlers update overlay position in real-time to track the selected element.

### Dual Modal System
The extension has TWO modal implementations:
1. **Content Script Modal**: Full-screen overlay in the actual webpage (content.js lines 363-682)
2. **Popup Modal**: Right-panel view within the side panel (popup.js lines 454-631)

Both sync their text content via message passing.

## Configuration Points

- **History limit**: `background.js` line 91 - Currently 50 items
- **Highlight color**: `content.js` line 225 - Currently `rgba(33, 150, 243, 0.3)`
- **Notification duration**: `content.js` line 209 - Currently 3 seconds
- **Keyboard shortcuts**: Defined in `manifest.json` commands section (currently no default binding)

## Manifest V3 Specifics

- Uses `service_worker` instead of background page
- Requires `activeTab`, `clipboardWrite`, `scripting`, `storage`, `sidePanel` permissions
- Side panel is the primary UI (not traditional popup)
- Content scripts can be injected statically or dynamically
