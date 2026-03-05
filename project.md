# Build a Framework-Agnostic Browser Extension for Element Context Capture

## What to Build

A Chrome browser extension (Manifest V3) that lets the user hover over any DOM element on any website, press a key combo to activate, select elements, and copies a structured context block to the clipboard. The context block contains:

- The page URL
- The element's full HTML (`outerHTML`)
- The element's computed CSS (only properties that differ from browser defaults)

This works on **any website, any framework** — React, Vue, Angular, Svelte, plain HTML. No framework-specific internals (no React Fiber, no virtual DOM traversal).

---

## Extension Architecture

Three scripts cooperate:

```
background/service-worker.ts   — toggle on/off via toolbar click, persists state in chrome.storage
content/bridge.ts              — ISOLATED world, bridges chrome.storage ↔ window.postMessage
content/grab.ts                — MAIN world, the actual grabbing logic + clipboard
```

The user activates grabbing by pressing and holding a key (default: `Option/Alt`). While active, hovering highlights DOM elements. Clicking or releasing the key copies context to clipboard.

---

## Project Structure

```
my-extension/
  src/
    background/
      service-worker.ts
    content/
      bridge.ts
      grab.ts
    utils/
      extract-element-css.ts
      is-valid-element.ts
      get-element-at-position.ts
    constants.ts
    manifest.json
  public/
    assets/
      icons/
        icon-16.png
        icon-32.png
        icon-48.png
        icon-128.png
  package.json
  tsconfig.json
  vite.config.ts
```

---

## manifest.json

```json
{
  "manifest_version": 3,
  "name": "Grab",
  "version": "0.1.0",
  "description": "Select any element on any website and copy its context for your coding agent",
  "icons": {
    "16": "assets/icons/icon-16.png",
    "32": "assets/icons/icon-32.png",
    "48": "assets/icons/icon-48.png",
    "128": "assets/icons/icon-128.png"
  },
  "action": {
    "default_title": "Grab (Active)",
    "default_icon": {
      "16": "assets/icons/icon-16.png",
      "32": "assets/icons/icon-32.png",
      "48": "assets/icons/icon-48.png",
      "128": "assets/icons/icon-128.png"
    }
  },
  "background": {
    "service_worker": "src/background/service-worker.ts",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["src/content/bridge.ts"],
      "run_at": "document_start"
    },
    {
      "matches": ["<all_urls>"],
      "js": ["src/content/grab.ts"],
      "run_at": "document_start",
      "world": "MAIN"
    }
  ],
  "host_permissions": ["<all_urls>"],
  "permissions": ["storage"]
}
```

---

## package.json

```json
{
  "name": "grab-extension",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  },
  "devDependencies": {
    "@types/chrome": "^0.0.278",
    "typescript": "^5.7.3",
    "vite": "^6.0.2",
    "vite-plugin-web-extension": "^4.1.6"
  }
}
```

---

## vite.config.ts

```ts
import { defineConfig } from "vite";
import webExtension from "vite-plugin-web-extension";

export default defineConfig({
  plugins: [
    webExtension({
      manifest: "./src/manifest.json",
      watchFilePaths: ["src/**/*"],
      browser: "chrome",
    }),
  ],
  publicDir: "public",
});
```

---

## src/constants.ts

```ts
export const STORAGE_KEY_ENABLED = "grab_enabled";

export const ACTIVATION_KEY = "Alt";

export const ELEMENT_DETECTION_THROTTLE_MS = 32;
export const ELEMENT_POSITION_CACHE_DISTANCE_THRESHOLD_PX = 2;
export const POINTER_EVENTS_RESUME_DEBOUNCE_MS = 100;
export const VISIBILITY_CACHE_TTL_MS = 50;
export const VIEWPORT_COVERAGE_THRESHOLD = 0.9;
export const OVERLAY_Z_INDEX_THRESHOLD = 1000;
export const DEV_TOOLS_OVERLAY_Z_INDEX_THRESHOLD = 2147483600;

export const HIGHLIGHT_BORDER_COLOR = "rgba(210, 57, 192, 0.6)";
export const HIGHLIGHT_FILL_COLOR = "rgba(210, 57, 192, 0.08)";
export const HIGHLIGHT_Z_INDEX = 2147483645;

export const STATE_QUERY_TIMEOUT_MS = 500;

export const RELEVANT_CSS_PROPERTIES = new Set([
  "display",
  "position",
  "top",
  "right",
  "bottom",
  "left",
  "z-index",
  "overflow",
  "overflow-x",
  "overflow-y",
  "width",
  "height",
  "min-width",
  "min-height",
  "max-width",
  "max-height",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "flex-direction",
  "flex-wrap",
  "justify-content",
  "align-items",
  "align-self",
  "align-content",
  "flex-grow",
  "flex-shrink",
  "flex-basis",
  "order",
  "gap",
  "row-gap",
  "column-gap",
  "grid-template-columns",
  "grid-template-rows",
  "grid-template-areas",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-decoration-line",
  "text-decoration-style",
  "text-transform",
  "text-overflow",
  "text-shadow",
  "white-space",
  "word-break",
  "overflow-wrap",
  "vertical-align",
  "color",
  "background-color",
  "background-image",
  "background-position",
  "background-size",
  "background-repeat",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-left-radius",
  "border-bottom-right-radius",
  "box-shadow",
  "opacity",
  "transform",
  "filter",
  "backdrop-filter",
  "object-fit",
  "object-position",
]);
```

---

## src/background/service-worker.ts

Handles the toolbar icon click to toggle the extension on/off globally across all tabs.

```ts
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
  const title = enabled ? "Grab (Active)" : "Grab (Inactive)";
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
        type: "GRAB_TOGGLE",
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
```

---

## src/content/bridge.ts

Runs in the ISOLATED world. Bridges `chrome.storage` changes and `chrome.runtime` messages into `window.postMessage` so the MAIN world script can hear them.

```ts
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
```

---

## src/utils/extract-element-css.ts

Extracts computed CSS from a DOM element, filtering out properties that match the browser's default styles for that tag. Uses a hidden `<iframe>` as a sandbox to get pristine defaults without page styles affecting them.

```ts
import { RELEVANT_CSS_PROPERTIES } from "../constants.js";

const BORDER_FILTER_SIDE_MAP = new Map(
  (["top", "right", "bottom", "left"] as const).flatMap((side) => [
    [`border-${side}-style`, side],
    [`border-${side}-color`, side],
  ]),
);

let baselineIframe: HTMLIFrameElement | null = null;
const defaultStylesByTag = new Map<string, Map<string, string>>();

const ensureBaselineIframe = (): HTMLIFrameElement => {
  if (baselineIframe) return baselineIframe;

  baselineIframe = document.createElement("iframe");
  baselineIframe.style.cssText =
    "position:fixed;left:-9999px;width:0;height:0;border:none;visibility:hidden;";
  document.body.appendChild(baselineIframe);
  return baselineIframe;
};

const getDefaultStylesForTag = (tagName: string): Map<string, string> => {
  const cached = defaultStylesByTag.get(tagName);
  if (cached) return cached;

  const iframe = ensureBaselineIframe();
  const iframeDocument = iframe.contentDocument!;
  const baselineElement = iframeDocument.createElement(tagName);
  iframeDocument.body.appendChild(baselineElement);

  const baselineComputed =
    iframe.contentWindow!.getComputedStyle(baselineElement);
  const defaultStyles = new Map<string, string>();

  for (const propertyName of RELEVANT_CSS_PROPERTIES) {
    const propertyValue = baselineComputed.getPropertyValue(propertyName);
    if (propertyValue) {
      defaultStyles.set(propertyName, propertyValue);
    }
  }

  baselineElement.remove();
  defaultStylesByTag.set(tagName, defaultStyles);
  return defaultStyles;
};

const isBorderPropertyWithoutWidth = (
  propertyName: string,
  computedStyle: CSSStyleDeclaration,
): boolean => {
  const side = BORDER_FILTER_SIDE_MAP.get(propertyName);
  if (!side) return false;
  const widthValue = computedStyle.getPropertyValue(`border-${side}-width`);
  return widthValue === "0px" || widthValue === "0";
};

export const extractElementCss = (element: Element): string => {
  const tagName = element.tagName.toLowerCase();
  const defaultStyles = getDefaultStylesForTag(tagName);
  const computedStyle = getComputedStyle(element);
  const declarations: string[] = [];

  for (const propertyName of RELEVANT_CSS_PROPERTIES) {
    const propertyValue = computedStyle.getPropertyValue(propertyName);
    if (!propertyValue) continue;
    if (propertyValue === defaultStyles.get(propertyName)) continue;
    if (isBorderPropertyWithoutWidth(propertyName, computedStyle)) continue;

    declarations.push(`${propertyName}: ${propertyValue};`);
  }

  const classAttribute = element.getAttribute("class")?.trim();
  const cssBlock = declarations.join("\n");
  if (!classAttribute) return cssBlock;
  if (!cssBlock) return `className: ${classAttribute}`;
  return `className: ${classAttribute}\n\n${cssBlock}`;
};
```

---

## src/utils/is-valid-element.ts

Filters out elements that should not be grabbable: invisible ones, root/body, extension's own overlay elements, and full-viewport transparent overlays injected by dev tools.

```ts
import {
  VIEWPORT_COVERAGE_THRESHOLD,
  VISIBILITY_CACHE_TTL_MS,
  OVERLAY_Z_INDEX_THRESHOLD,
  DEV_TOOLS_OVERLAY_Z_INDEX_THRESHOLD,
} from "../constants.js";

const GRAB_ATTRIBUTE = "data-grab";
const USER_IGNORE_ATTRIBUTE = "data-grab-ignore";

const isGrabOwnElement = (element: Element): boolean => {
  if (element.hasAttribute(GRAB_ATTRIBUTE)) return true;
  const rootNode = element.getRootNode();
  return (
    rootNode instanceof ShadowRoot &&
    rootNode.host.hasAttribute(GRAB_ATTRIBUTE)
  );
};

const isUserIgnoredElement = (element: Element): boolean =>
  element.hasAttribute(USER_IGNORE_ATTRIBUTE) ||
  element.closest(`[${USER_IGNORE_ATTRIBUTE}]`) !== null;

const isRootOrBody = (element: Element): boolean =>
  element === document.documentElement || element === document.body;

// HACK: Dev tools like react-scan create full-viewport canvas overlays with
// pointer-events: none that document.elementsFromPoint() still returns.
const isDevToolsOverlay = (computedStyle: CSSStyleDeclaration): boolean => {
  const zIndex = parseInt(computedStyle.zIndex, 10);
  return (
    computedStyle.pointerEvents === "none" &&
    computedStyle.position === "fixed" &&
    !isNaN(zIndex) &&
    zIndex >= DEV_TOOLS_OVERLAY_Z_INDEX_THRESHOLD
  );
};

const isFullViewportOverlay = (
  element: Element,
  computedStyle: CSSStyleDeclaration,
): boolean => {
  const position = computedStyle.position;
  if (position !== "fixed" && position !== "absolute") return false;

  const rect = element.getBoundingClientRect();
  const coversViewport =
    rect.width / window.innerWidth >= VIEWPORT_COVERAGE_THRESHOLD &&
    rect.height / window.innerHeight >= VIEWPORT_COVERAGE_THRESHOLD;

  if (!coversViewport) return false;

  const backgroundColor = computedStyle.backgroundColor;
  const hasInvisibleBackground =
    backgroundColor === "transparent" ||
    backgroundColor === "rgba(0, 0, 0, 0)" ||
    parseFloat(computedStyle.opacity) < 0.1;

  if (hasInvisibleBackground) return true;

  const zIndex = parseInt(computedStyle.zIndex, 10);
  return !isNaN(zIndex) && zIndex > OVERLAY_Z_INDEX_THRESHOLD;
};

const isElementVisible = (
  element: Element,
  computedStyle: CSSStyleDeclaration,
): boolean => {
  if (computedStyle.display === "none") return false;
  if (computedStyle.visibility === "hidden") return false;
  if (parseFloat(computedStyle.opacity) === 0) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};

interface VisibilityCache {
  isVisible: boolean;
  timestamp: number;
}

let visibilityCache = new WeakMap<Element, VisibilityCache>();

export const clearVisibilityCache = (): void => {
  visibilityCache = new WeakMap<Element, VisibilityCache>();
};

export const isValidElement = (element: Element): boolean => {
  if (isRootOrBody(element)) return false;
  if (isGrabOwnElement(element)) return false;
  if (isUserIgnoredElement(element)) return false;

  const now = performance.now();
  const cached = visibilityCache.get(element);

  if (cached && now - cached.timestamp < VISIBILITY_CACHE_TTL_MS) {
    return cached.isVisible;
  }

  const computedStyle = window.getComputedStyle(element);

  if (!isElementVisible(element, computedStyle)) {
    visibilityCache.set(element, { isVisible: false, timestamp: now });
    return false;
  }

  const couldBeOverlay =
    element.clientWidth / window.innerWidth >= VIEWPORT_COVERAGE_THRESHOLD &&
    element.clientHeight / window.innerHeight >= VIEWPORT_COVERAGE_THRESHOLD;

  if (couldBeOverlay) {
    if (isDevToolsOverlay(computedStyle)) return false;
    if (isFullViewportOverlay(element, computedStyle)) return false;
  }

  visibilityCache.set(element, { isVisible: true, timestamp: now });
  return true;
};
```

---

## src/utils/get-element-at-position.ts

Finds the best grabbable element at a given mouse position. Uses a position/time cache to avoid redundant DOM queries on every mousemove.

```ts
import { isValidElement } from "./is-valid-element.js";
import {
  ELEMENT_POSITION_CACHE_DISTANCE_THRESHOLD_PX,
  ELEMENT_DETECTION_THROTTLE_MS,
  POINTER_EVENTS_RESUME_DEBOUNCE_MS,
} from "../constants.js";

interface PositionCache {
  clientX: number;
  clientY: number;
  element: Element | null;
  timestamp: number;
}

let cache: PositionCache | null = null;
let resumeTimerId: ReturnType<typeof setTimeout> | null = null;

const scheduleResume = (): void => {
  if (resumeTimerId !== null) {
    clearTimeout(resumeTimerId);
  }
  resumeTimerId = setTimeout(() => {
    resumeTimerId = null;
  }, POINTER_EVENTS_RESUME_DEBOUNCE_MS);
};

const cancelScheduledResume = (): void => {
  if (resumeTimerId !== null) {
    clearTimeout(resumeTimerId);
    resumeTimerId = null;
  }
};

const isWithinCacheThreshold = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean =>
  Math.abs(x1 - x2) <= ELEMENT_POSITION_CACHE_DISTANCE_THRESHOLD_PX &&
  Math.abs(y1 - y2) <= ELEMENT_POSITION_CACHE_DISTANCE_THRESHOLD_PX;

export const getElementAtPosition = (
  clientX: number,
  clientY: number,
): Element | null => {
  const now = performance.now();

  if (cache) {
    const isPositionClose = isWithinCacheThreshold(
      clientX,
      clientY,
      cache.clientX,
      cache.clientY,
    );
    const isWithinThrottle =
      now - cache.timestamp < ELEMENT_DETECTION_THROTTLE_MS;

    if (isPositionClose || isWithinThrottle) {
      return cache.element;
    }
  }

  cancelScheduledResume();

  let result: Element | null = null;

  const topElement = document.elementFromPoint(clientX, clientY);
  if (topElement && isValidElement(topElement)) {
    result = topElement;
  } else {
    const elementsAtPoint = document.elementsFromPoint(clientX, clientY);
    for (const candidateElement of elementsAtPoint) {
      if (candidateElement !== topElement && isValidElement(candidateElement)) {
        result = candidateElement;
        break;
      }
    }
  }

  scheduleResume();

  cache = { clientX, clientY, element: result, timestamp: now };
  return result;
};

export const clearPositionCache = (): void => {
  cancelScheduledResume();
  cache = null;
};
```

---

## src/content/grab.ts

The main content script, runs in MAIN world. Handles:

- Listening for `Alt` key hold to activate grabbing mode
- Highlighting the hovered element with an overlay div
- On click: extracting context and copying to clipboard
- On key release: deactivating without grabbing
- Toggling on/off from the extension icon via `postMessage`

```ts
import { extractElementCss } from "../utils/extract-element-css.js";
import {
  getElementAtPosition,
  clearPositionCache,
} from "../utils/get-element-at-position.js";
import {
  isValidElement,
  clearVisibilityCache,
} from "../utils/is-valid-element.js";
import {
  ACTIVATION_KEY,
  HIGHLIGHT_BORDER_COLOR,
  HIGHLIGHT_FILL_COLOR,
  HIGHLIGHT_Z_INDEX,
  STATE_QUERY_TIMEOUT_MS,
} from "../constants.js";

interface GrabState {
  isEnabled: boolean;
  isActive: boolean;
  hoveredElement: Element | null;
}

const grabState: GrabState = {
  isEnabled: true,
  isActive: false,
  hoveredElement: null,
};

// --- Overlay ---

let overlayElement: HTMLDivElement | null = null;

const ensureOverlay = (): HTMLDivElement => {
  if (overlayElement) return overlayElement;
  overlayElement = document.createElement("div");
  overlayElement.setAttribute("data-grab", "");
  overlayElement.style.cssText = [
    "position: fixed",
    "pointer-events: none",
    `z-index: ${HIGHLIGHT_Z_INDEX}`,
    `border: 2px solid ${HIGHLIGHT_BORDER_COLOR}`,
    `background: ${HIGHLIGHT_FILL_COLOR}`,
    "border-radius: 2px",
    "display: none",
    "box-sizing: border-box",
  ].join(";");
  document.body.appendChild(overlayElement);
  return overlayElement;
};

const showOverlay = (element: Element): void => {
  const overlay = ensureOverlay();
  const rect = element.getBoundingClientRect();
  overlay.style.display = "block";
  overlay.style.top = `${rect.top}px`;
  overlay.style.left = `${rect.left}px`;
  overlay.style.width = `${rect.width}px`;
  overlay.style.height = `${rect.height}px`;
};

const hideOverlay = (): void => {
  if (overlayElement) {
    overlayElement.style.display = "none";
  }
};

// --- Context building ---

const buildContext = (elements: Element[]): string => {
  const pageUrl = window.location.href;
  const sections = elements.map((element) => {
    const html = element.outerHTML;
    const css = extractElementCss(element);
    return css ? `${html}\n\n${css}` : html;
  });
  return `Page: ${pageUrl}\n\n---\n\n${sections.join("\n\n---\n\n")}`;
};

// --- Clipboard ---

const copyToClipboard = (text: string): boolean => {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.cssText = "position:fixed;left:-9999px;";
  textarea.setAttribute("data-grab", "");
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } finally {
    textarea.remove();
  }
};

// --- Flash feedback ---

const flashSuccessOverlay = (): void => {
  if (!overlayElement) return;
  overlayElement.style.borderColor = "rgba(34, 197, 94, 0.8)";
  overlayElement.style.background = "rgba(34, 197, 94, 0.15)";
  setTimeout(() => {
    if (overlayElement) {
      overlayElement.style.borderColor = HIGHLIGHT_BORDER_COLOR;
      overlayElement.style.background = HIGHLIGHT_FILL_COLOR;
    }
  }, 600);
};

// --- Grab action ---

const grabElement = (element: Element): void => {
  const context = buildContext([element]);
  const didSucceed = copyToClipboard(context);
  if (didSucceed) {
    flashSuccessOverlay();
  }
};

// --- Activate / deactivate ---

const activate = (): void => {
  if (grabState.isActive) return;
  grabState.isActive = true;
  document.body.style.cursor = "crosshair";
};

const deactivate = (): void => {
  if (!grabState.isActive) return;
  grabState.isActive = false;
  grabState.hoveredElement = null;
  hideOverlay();
  clearPositionCache();
  document.body.style.cursor = "";
};

// --- Event handlers ---

const handleMouseMove = (event: MouseEvent): void => {
  if (!grabState.isActive) return;

  const element = getElementAtPosition(event.clientX, event.clientY);
  grabState.hoveredElement = element;

  if (element) {
    showOverlay(element);
  } else {
    hideOverlay();
  }
};

const handleClick = (event: MouseEvent): void => {
  if (!grabState.isActive) return;
  if (!grabState.hoveredElement) return;

  event.preventDefault();
  event.stopPropagation();

  grabElement(grabState.hoveredElement);
  deactivate();
};

const handleKeyDown = (event: KeyboardEvent): void => {
  if (!grabState.isEnabled) return;
  if (event.key !== ACTIVATION_KEY) return;
  if (event.repeat) return;
  if (event.target instanceof HTMLInputElement) return;
  if (event.target instanceof HTMLTextAreaElement) return;

  activate();
};

const handleKeyUp = (event: KeyboardEvent): void => {
  if (event.key !== ACTIVATION_KEY) return;
  if (!grabState.isActive) return;
  deactivate();
};

const handleScroll = (): void => {
  clearPositionCache();
  clearVisibilityCache();
  if (grabState.hoveredElement) {
    showOverlay(grabState.hoveredElement);
  }
};

// --- Toggle from extension icon ---

window.addEventListener("message", (event: MessageEvent) => {
  if (event.data?.type === "__GRAB_EXTENSION_TOGGLE__") {
    grabState.isEnabled = Boolean(event.data.enabled);
    if (!grabState.isEnabled) {
      deactivate();
    }
  }
});

// --- Startup: query initial enabled state from bridge ---

const queryInitialState = (): Promise<boolean> =>
  new Promise((resolve) => {
    const timeout = setTimeout(
      () => resolve(true),
      STATE_QUERY_TIMEOUT_MS,
    );

    const handler = (event: MessageEvent) => {
      if (event.data?.type === "__GRAB_STATE_RESPONSE__") {
        clearTimeout(timeout);
        window.removeEventListener("message", handler);
        resolve(Boolean(event.data.enabled ?? true));
      }
    };

    window.addEventListener("message", handler);
    window.postMessage({ type: "__GRAB_QUERY_STATE__" }, "*");
  });

const startup = async (): Promise<void> => {
  grabState.isEnabled = await queryInitialState();

  document.addEventListener("mousemove", handleMouseMove, { passive: true });
  document.addEventListener("click", handleClick, { capture: true });
  document.addEventListener("keydown", handleKeyDown);
  document.addEventListener("keyup", handleKeyUp);
  document.addEventListener("scroll", handleScroll, { passive: true });
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => void startup());
} else {
  void startup();
}
```

---

## Expected Clipboard Output

When the user grabs an element, the clipboard contains a plain-text string like:

```
Page: https://example.com/dashboard

---

<button class="btn btn-primary" type="submit">
  Save Changes
</button>

className: btn btn-primary

display: inline-flex;
align-items: center;
padding-top: 8px;
padding-right: 16px;
padding-bottom: 8px;
padding-left: 16px;
background-color: rgb(59, 130, 246);
color: rgb(255, 255, 255);
font-size: 14px;
font-weight: 500;
border-top-left-radius: 6px;
border-top-right-radius: 6px;
border-bottom-left-radius: 6px;
border-bottom-right-radius: 6px;
```

---

## Build & Load

```bash
npm install
npm run build
```

Load `dist/` as an unpacked extension in Chrome via `chrome://extensions` → "Load unpacked".

---

## Implementation Notes

- **No framework dependencies.** No React, no Vue, no Angular. Pure DOM + Web APIs + TypeScript.
- **`extractElementCss`** uses a hidden `<iframe>` to get default browser styles in isolation (unaffected by page stylesheets), then diffs against computed styles of the real element. Only the ~50 properties in `RELEVANT_CSS_PROPERTIES` are checked — things like width/height, flex, grid, typography, colors, borders.
- **`isValidElement`** filters out: `<html>`, `<body>`, the extension's own overlay (`data-grab`), invisible elements, and full-viewport transparent overlays injected by dev tools.
- **`getElementAtPosition`** caches results by `(x, y, timestamp)` and falls back from `elementFromPoint` to `elementsFromPoint` when the top element is invalid (e.g. a transparent overlay).
- **`bridge.ts` / `grab.ts` split** (ISOLATED vs MAIN world) is required by Manifest V3 — `chrome.storage` is only accessible from ISOLATED world scripts.
- The activation key (`Alt`) can be changed in `constants.ts`.
- To support click-to-grab without holding a key, change `handleKeyDown`/`handleKeyUp` to a toggle instead.
- `document.execCommand("copy")` is used for clipboard access because `navigator.clipboard.writeText` requires user gesture timing that can be tricky in content scripts. It is deprecated but universally supported in extension contexts.
