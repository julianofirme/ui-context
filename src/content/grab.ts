import {
  getElementAtPosition,
  clearPositionCache,
} from "../utils/get-element-at-position.js";
import {
  clearVisibilityCache,
} from "../utils/is-valid-element.js";
import {
  ACTIVATION_KEY,
  STATE_QUERY_TIMEOUT_MS,
} from "../constants.js";
import {
  showOverlay,
  hideOverlay,
  showTooltip,
  destroyTooltip,
} from "./overlay.js";
import { destroyPromptBox, promptBoxElement } from "./prompt-box.js";
import { destroyMenu, menuElement, showMenu } from "./menu.js";
import { destroyPanel, panelElement } from "./style-panel.js";

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Activate / deactivate grab mode
// ---------------------------------------------------------------------------

let cursorStyleElement: HTMLStyleElement | null = null;

const activate = (): void => {
  if (grabState.isActive) return;
  grabState.isActive = true;
  cursorStyleElement = document.createElement("style");
  cursorStyleElement.setAttribute("data-ui-context", "");
  cursorStyleElement.textContent = "*,*::before,*::after{cursor:crosshair!important}";
  document.head.appendChild(cursorStyleElement);
};

const deactivate = (): void => {
  if (!grabState.isActive) return;
  grabState.isActive = false;
  grabState.hoveredElement = null;
  hideOverlay();
  destroyTooltip();
  clearPositionCache();
  if (cursorStyleElement) {
    cursorStyleElement.remove();
    cursorStyleElement = null;
  }
};

// ---------------------------------------------------------------------------
// Event handlers
// ---------------------------------------------------------------------------

const handleMouseMove = (event: MouseEvent): void => {
  if (!grabState.isActive) return;
  if (menuElement) return;

  const element = getElementAtPosition(event.clientX, event.clientY);
  grabState.hoveredElement = element;

  if (element) {
    showOverlay(element);
    showTooltip(element, event.clientX, event.clientY);
  } else {
    hideOverlay();
  }
};

const handleClick = (event: MouseEvent): void => {
  if (menuElement) {
    if (event.composedPath().includes(menuElement)) return;
    destroyMenu();
    hideOverlay();
    return;
  }

  if (!grabState.isActive) return;
  if (!grabState.hoveredElement) return;

  event.preventDefault();
  event.stopPropagation();

  const target = grabState.hoveredElement;
  deactivate();
  showMenu(target, event.clientX, event.clientY);
};

const handleKeyDown = (event: KeyboardEvent): void => {
  if (event.key === "Escape") {
    if (promptBoxElement) { destroyPromptBox(); hideOverlay(); return; }
    if (menuElement) { destroyMenu(); hideOverlay(); return; }
    if (panelElement) { destroyPanel(); hideOverlay(); return; }
  }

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
  if (grabState.hoveredElement && !menuElement) {
    showOverlay(grabState.hoveredElement);
  }
};

// ---------------------------------------------------------------------------
// Toggle from extension icon
// ---------------------------------------------------------------------------

window.addEventListener("message", (event: MessageEvent) => {
  if (event.data?.type === "__UI_CONTEXT_TOGGLE__") {
    grabState.isEnabled = Boolean(event.data.enabled);
    if (!grabState.isEnabled) {
      deactivate();
      destroyPromptBox();
      destroyMenu();
      destroyPanel();
    }
  }
});

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

const queryInitialState = (): Promise<boolean> =>
  new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(true), STATE_QUERY_TIMEOUT_MS);

    const handler = (event: MessageEvent) => {
      if (event.data?.type === "__UI_CONTEXT_STATE_RESPONSE__") {
        clearTimeout(timeout);
        window.removeEventListener("message", handler);
        resolve(Boolean(event.data.enabled ?? true));
      }
    };

    window.addEventListener("message", handler);
    window.postMessage({ type: "__UI_CONTEXT_QUERY_STATE__" }, "*");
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
