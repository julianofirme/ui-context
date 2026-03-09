import { HIGHLIGHT_Z_INDEX } from "../constants.js";
import { copyToClipboard } from "./clipboard.js";
import { buildCss, buildHtml } from "./context-builders.js";
import { flashOverlay, hideOverlay, showOverlay } from "./overlay.js";
import { destroyPromptBox, showPromptBox } from "./prompt-box.js";
import { showStylePanel } from "./style-panel.js";

const MENU_Z = HIGHLIGHT_Z_INDEX + 10;

export let menuElement: HTMLDivElement | null = null;

const MENU_STYLES = `
  *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
  :host{all:initial}
  .grab-menu{
    position:fixed;
    background:#18181b;
    border:1px solid rgba(255,255,255,0.1);
    border-radius:10px;
    padding:4px;
    min-width:190px;
    box-shadow:0 8px 32px rgba(0,0,0,0.55),0 2px 8px rgba(0,0,0,0.35);
    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
    font-size:13px;
    color:#f4f4f5;
    z-index:${MENU_Z};
    animation:grab-fade-in 120ms ease;
    user-select:none;
  }
  @keyframes grab-fade-in{from{opacity:0;transform:scale(0.95) translateY(-4px)}to{opacity:1;transform:scale(1) translateY(0)}}
  .grab-menu-item{
    display:flex;
    align-items:center;
    gap:10px;
    padding:8px 12px;
    border-radius:7px;
    cursor:pointer;
    transition:background 100ms ease;
    white-space:nowrap;
    line-height:1.4;
  }
  .grab-menu-item:hover{background:rgba(255,255,255,0.09)}
  .grab-menu-item:active{background:rgba(255,255,255,0.14)}
  .grab-menu-icon{
    width:16px;height:16px;flex-shrink:0;opacity:0.75;
  }
  .grab-menu-label{font-weight:500;letter-spacing:0.01em}
  .grab-menu-shortcut{margin-left:auto;font-size:11px;opacity:0.4;font-weight:400}
  .grab-menu-sep{height:1px;background:rgba(255,255,255,0.07);margin:3px 4px}
`;

const ICON_PROMPT = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h12M2 8h8M2 12h5"/><path d="M12 9l2 2-2 2" stroke-width="1.4"/></svg>`;
const ICON_HTML   = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4L2 8l3 4M11 4l3 4-3 4M9 3l-2 10"/></svg>`;
const ICON_STYLE  = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.5"/><path d="M8 2v1.5M8 12.5V14M2 8h1.5M12.5 8H14M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M3.5 12.5l1.1-1.1M11.4 4.6l1.1-1.1"/></svg>`;
const ICON_VIEW   = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z"/><circle cx="8" cy="8" r="2"/></svg>`;

interface MenuItem {
  icon: string;
  label: string;
  shortcut?: string;
  action: () => void;
}

const createMenuEl = (x: number, y: number, items: MenuItem[]): HTMLDivElement => {
  const host = document.createElement("div");
  host.setAttribute("data-ui-context", "");

  const shadow = host.attachShadow({ mode: "open" });

  const styleEl = document.createElement("style");
  styleEl.textContent = MENU_STYLES;

  const menu = document.createElement("div");
  menu.className = "grab-menu";
  menu.style.cssText = `left:${x}px;top:${y}px`;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    if (i > 0) {
      const sep = document.createElement("div");
      sep.className = "grab-menu-sep";
      menu.appendChild(sep);
    }

    const row = document.createElement("div");
    row.className = "grab-menu-item";

    const iconEl = document.createElement("span");
    iconEl.className = "grab-menu-icon";
    iconEl.innerHTML = item.icon;

    const labelEl = document.createElement("span");
    labelEl.className = "grab-menu-label";
    labelEl.textContent = item.label;

    row.appendChild(iconEl);
    row.appendChild(labelEl);

    if (item.shortcut) {
      const sc = document.createElement("span");
      sc.className = "grab-menu-shortcut";
      sc.textContent = item.shortcut;
      row.appendChild(sc);
    }

    row.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    row.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      item.action();
    });

    menu.appendChild(row);
  }

  shadow.appendChild(styleEl);
  shadow.appendChild(menu);

  return host as HTMLDivElement;
};

const clampMenuPosition = (x: number, y: number, width = 200, height = 160): { x: number; y: number } => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = x + width > vw ? vw - width - 8 : x;
  const cy = y + height > vh ? y - height : y;
  return { x: Math.max(8, cx), y: Math.max(8, cy) };
};

export const destroyMenu = (): void => {
  if (menuElement) {
    menuElement.remove();
    menuElement = null;
  }
};

export const showMenu = (element: Element, clickX: number, clickY: number): void => {
  destroyMenu();
  hideOverlay();

  const { x, y } = clampMenuPosition(clickX + 8, clickY + 8);

  const items: MenuItem[] = [
    {
      icon: ICON_PROMPT,
      label: "Generate prompt",
      action: () => {
        destroyMenu();
        showOverlay(element);
        showPromptBox(element);
      },
    },
    {
      icon: ICON_HTML,
      label: "Copy HTML",
      action: () => {
        const ok = copyToClipboard(buildHtml(element));
        flashOverlay(ok);
        if (ok) showOverlay(element);
        destroyMenu();
      },
    },
    {
      icon: ICON_STYLE,
      label: "Copy styles",
      action: () => {
        const css = buildCss(element);
        const ok = copyToClipboard(css || "/* no custom styles */");
        flashOverlay(ok);
        if (ok) showOverlay(element);
        destroyMenu();
      },
    },
    {
      icon: ICON_VIEW,
      label: "View styles",
      action: () => {
        destroyMenu();
        showStylePanel(element);
      },
    },
  ];

  menuElement = createMenuEl(x, y, items);
  document.body.appendChild(menuElement);
};

// Re-export destroyPromptBox so grab.ts only needs one import for cleanup
export { destroyPromptBox };
