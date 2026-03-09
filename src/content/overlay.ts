import {
  HIGHLIGHT_BORDER_COLOR,
  HIGHLIGHT_FILL_COLOR,
  HIGHLIGHT_Z_INDEX,
} from "../constants.js";

// ---------------------------------------------------------------------------
// Overlay
// ---------------------------------------------------------------------------

export let overlayElement: HTMLDivElement | null = null;

const TOOLTIP_Z = HIGHLIGHT_Z_INDEX + 1;
let tooltipElement: HTMLDivElement | null = null;

const ensureOverlay = (): HTMLDivElement => {
  if (overlayElement) return overlayElement;
  overlayElement = document.createElement("div");
  overlayElement.setAttribute("data-ui-context", "");
  overlayElement.style.cssText = [
    "position: fixed",
    "pointer-events: none",
    `z-index: ${HIGHLIGHT_Z_INDEX}`,
    `border: 2px solid ${HIGHLIGHT_BORDER_COLOR}`,
    `background: ${HIGHLIGHT_FILL_COLOR}`,
    "border-radius: 2px",
    "display: none",
    "box-sizing: border-box",
    "transition: top 60ms ease, left 60ms ease, width 60ms ease, height 60ms ease",
  ].join(";");
  document.body.appendChild(overlayElement);
  return overlayElement;
};

export const showOverlay = (element: Element): void => {
  const overlay = ensureOverlay();
  const rect = element.getBoundingClientRect();
  overlay.style.display = "block";
  overlay.style.top = `${rect.top}px`;
  overlay.style.left = `${rect.left}px`;
  overlay.style.width = `${rect.width}px`;
  overlay.style.height = `${rect.height}px`;
};

export const hideOverlay = (): void => {
  if (overlayElement) overlayElement.style.display = "none";
  if (tooltipElement) tooltipElement.style.display = "none";
};

// ---------------------------------------------------------------------------
// Tooltip
// ---------------------------------------------------------------------------

const ensureTooltip = (): HTMLDivElement => {
  if (tooltipElement) return tooltipElement;
  tooltipElement = document.createElement("div");
  tooltipElement.setAttribute("data-ui-context", "");
  tooltipElement.style.cssText = [
    "position: fixed",
    "pointer-events: none",
    `z-index: ${TOOLTIP_Z}`,
    "display: none",
    "background: #ffffff",
    "color: #111111",
    "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    "font-size: 12px",
    "font-weight: 500",
    "line-height: 1",
    "padding: 5px 8px",
    "border-radius: 6px",
    "box-shadow: 0 2px 8px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.06)",
    "white-space: nowrap",
    "max-width: 280px",
    "overflow: hidden",
    "text-overflow: ellipsis",
  ].join(";");
  document.body.appendChild(tooltipElement);
  return tooltipElement;
};

const getTooltipLabel = (element: Element): string => {
  const tag = element.tagName.toLowerCase();
  const classes =
    element
      .getAttribute("class")
      ?.trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((c) => `.${c}`)
      .join("") ?? "";
  return `${tag}${classes}`;
};

export const showTooltip = (element: Element, mouseX: number, mouseY: number): void => {
  const tooltip = ensureTooltip();
  tooltip.textContent = getTooltipLabel(element);
  tooltip.style.display = "block";

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const tw = tooltip.offsetWidth || 160;
  const th = tooltip.offsetHeight || 24;
  const OFFSET_X = 0;
  const OFFSET_Y = 10;

  const x = Math.min(mouseX + OFFSET_X, vw - tw - 8);
  const y = Math.min(mouseY + OFFSET_Y, vh - th - 8);

  tooltip.style.left = `${Math.max(8, x)}px`;
  tooltip.style.top = `${Math.max(8, y)}px`;
};

export const destroyTooltip = (): void => {
  if (tooltipElement) {
    tooltipElement.remove();
    tooltipElement = null;
  }
};

// ---------------------------------------------------------------------------
// Flash feedback
// ---------------------------------------------------------------------------

export const flashOverlay = (success: boolean): void => {
  if (!overlayElement) return;
  const borderColor = success ? "rgba(34, 197, 94, 0.8)" : "rgba(239, 68, 68, 0.8)";
  const bg = success ? "rgba(34, 197, 94, 0.15)" : "rgba(239, 68, 68, 0.12)";
  overlayElement.style.borderColor = borderColor;
  overlayElement.style.background = bg;
  setTimeout(() => {
    if (overlayElement) {
      overlayElement.style.borderColor = HIGHLIGHT_BORDER_COLOR;
      overlayElement.style.background = HIGHLIGHT_FILL_COLOR;
    }
  }, 600);
};
