import {
  VIEWPORT_COVERAGE_THRESHOLD,
  VISIBILITY_CACHE_TTL_MS,
  OVERLAY_Z_INDEX_THRESHOLD,
  DEV_TOOLS_OVERLAY_Z_INDEX_THRESHOLD,
} from "../constants.js";

const UI_CONTEXT_ATTRIBUTE = "data-ui-context";
const USER_IGNORE_ATTRIBUTE = "data-ui-context-ignore";

const isUiContextOwnElement = (element: Element): boolean => {
  if (element.hasAttribute(UI_CONTEXT_ATTRIBUTE)) return true;
  const rootNode = element.getRootNode();
  return (
    rootNode instanceof ShadowRoot &&
    rootNode.host.hasAttribute(UI_CONTEXT_ATTRIBUTE)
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
  if (isUiContextOwnElement(element)) return false;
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
