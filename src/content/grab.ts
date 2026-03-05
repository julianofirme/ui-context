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
