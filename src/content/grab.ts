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

// ---------------------------------------------------------------------------
// Overlay
// ---------------------------------------------------------------------------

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
    "transition: top 60ms ease, left 60ms ease, width 60ms ease, height 60ms ease",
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
  if (overlayElement) overlayElement.style.display = "none";
};

// ---------------------------------------------------------------------------
// Clipboard
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Context builders
// ---------------------------------------------------------------------------

const buildPrompt = (element: Element): string => {
  const pageUrl = window.location.href;
  const html = element.outerHTML;
  const css = extractElementCss(element);
  const cssSection = css ? `\n\n${css}` : "";
  return `Page: ${pageUrl}\n\n---\n\n${html}${cssSection}`;
};

const buildHtml = (element: Element): string => element.outerHTML;

const buildCss = (element: Element): string => extractElementCss(element);

// ---------------------------------------------------------------------------
// Flash feedback on overlay
// ---------------------------------------------------------------------------

const flashOverlay = (success: boolean): void => {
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

// ---------------------------------------------------------------------------
// Context menu
// ---------------------------------------------------------------------------

const MENU_Z = HIGHLIGHT_Z_INDEX + 10;
const PANEL_Z = HIGHLIGHT_Z_INDEX + 5;

let menuElement: HTMLDivElement | null = null;
let menuTargetElement: Element | null = null;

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
  host.setAttribute("data-grab", "");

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

const destroyMenu = (): void => {
  if (menuElement) {
    menuElement.remove();
    menuElement = null;
  }
  menuTargetElement = null;
};

const showMenu = (element: Element, clickX: number, clickY: number): void => {
  destroyMenu();
  hideOverlay();

  menuTargetElement = element;

  const { x, y } = clampMenuPosition(clickX + 8, clickY + 8);

  const items: MenuItem[] = [
    {
      icon: ICON_PROMPT,
      label: "Gerar prompt",
      action: () => {
        const text = buildPrompt(element);
        const ok = copyToClipboard(text);
        flashOverlay(ok);
        destroyMenu();
      },
    },
    {
      icon: ICON_HTML,
      label: "Copiar HTML",
      action: () => {
        const ok = copyToClipboard(buildHtml(element));
        flashOverlay(ok);
        if (ok) showOverlay(element);
        destroyMenu();
      },
    },
    {
      icon: ICON_STYLE,
      label: "Copiar estilos",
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
      label: "Visualizar estilos",
      action: () => {
        destroyMenu();
        showStylePanel(element);
      },
    },
  ];

  menuElement = createMenuEl(x, y, items);
  document.body.appendChild(menuElement);
};

// ---------------------------------------------------------------------------
// Style panel (slides in from right)
// ---------------------------------------------------------------------------

const PANEL_STYLES = `
  *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
  :host{all:initial}
  .grab-panel{
    position:fixed;
    top:0;right:0;bottom:0;
    width:320px;
    background:#18181b;
    border-left:1px solid rgba(255,255,255,0.1);
    display:flex;flex-direction:column;
    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
    font-size:13px;
    color:#f4f4f5;
    z-index:${PANEL_Z};
    box-shadow:-8px 0 32px rgba(0,0,0,0.45);
    animation:grab-slide-in 200ms cubic-bezier(0.22,1,0.36,1);
  }
  @keyframes grab-slide-in{from{transform:translateX(100%)}to{transform:translateX(0)}}
  .grab-panel-header{
    display:flex;align-items:center;justify-content:space-between;
    padding:14px 16px 12px;
    border-bottom:1px solid rgba(255,255,255,0.07);
    gap:8px;
    flex-shrink:0;
  }
  .grab-panel-title{
    font-size:13px;font-weight:600;letter-spacing:0.01em;
    color:#a1a1aa;text-transform:uppercase;
  }
  .grab-panel-tag{
    font-size:12px;font-weight:500;
    background:rgba(210,57,192,0.15);
    border:1px solid rgba(210,57,192,0.3);
    color:rgb(210,57,192);
    border-radius:5px;padding:1px 7px;
    font-family:ui-monospace,monospace;
    max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  }
  .grab-panel-actions{display:flex;gap:4px;flex-shrink:0}
  .grab-panel-btn{
    display:flex;align-items:center;justify-content:center;
    width:28px;height:28px;
    border:none;background:transparent;cursor:pointer;
    border-radius:6px;color:#a1a1aa;
    transition:background 100ms,color 100ms;
  }
  .grab-panel-btn:hover{background:rgba(255,255,255,0.09);color:#f4f4f5}
  .grab-panel-btn svg{width:15px;height:15px}
  .grab-panel-body{
    flex:1;overflow-y:auto;padding:12px 16px;
  }
  .grab-panel-body::-webkit-scrollbar{width:4px}
  .grab-panel-body::-webkit-scrollbar-track{background:transparent}
  .grab-panel-body::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.15);border-radius:2px}
  .grab-section-title{
    font-size:10px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;
    color:#52525b;margin-bottom:8px;margin-top:16px;
  }
  .grab-section-title:first-child{margin-top:0}
  .grab-class-badge{
    display:inline-block;
    background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);
    border-radius:4px;padding:2px 6px;margin:2px 3px 2px 0;
    font-family:ui-monospace,monospace;font-size:11px;color:#d4d4d8;
  }
  .grab-prop-row{
    display:flex;align-items:baseline;gap:8px;
    padding:3px 0;
    border-bottom:1px solid rgba(255,255,255,0.04);
  }
  .grab-prop-row:last-child{border-bottom:none}
  .grab-prop-name{
    font-family:ui-monospace,monospace;font-size:11.5px;
    color:#71717a;flex-shrink:0;min-width:140px;
  }
  .grab-prop-value{
    font-family:ui-monospace,monospace;font-size:11.5px;
    color:#e4e4e7;word-break:break-all;
  }
  .grab-color-swatch{
    display:inline-block;
    width:10px;height:10px;border-radius:2px;
    border:1px solid rgba(255,255,255,0.2);
    vertical-align:middle;margin-right:4px;flex-shrink:0;
  }
  .grab-empty{color:#52525b;font-size:12px;padding:8px 0;font-style:italic}
`;

let panelElement: HTMLDivElement | null = null;

const destroyPanel = (): void => {
  if (panelElement) {
    panelElement.remove();
    panelElement = null;
  }
};

const parseColor = (val: string): string | null => {
  const m = val.match(/rgba?\([^)]+\)/);
  return m ? m[0] : null;
};

const isColorProperty = (name: string): boolean =>
  name.includes("color") || name === "background-color" || name === "border-top-color"
  || name === "border-right-color" || name === "border-bottom-color" || name === "border-left-color";

const showStylePanel = (element: Element): void => {
  destroyPanel();

  const host = document.createElement("div");
  host.setAttribute("data-grab", "");
  const shadow = host.attachShadow({ mode: "open" });

  const styleEl = document.createElement("style");
  styleEl.textContent = PANEL_STYLES;

  const panel = document.createElement("div");
  panel.className = "grab-panel";

  // --- Header ---
  const header = document.createElement("div");
  header.className = "grab-panel-header";

  const titleEl = document.createElement("span");
  titleEl.className = "grab-panel-title";
  titleEl.textContent = "Estilos";

  const tagEl = document.createElement("span");
  tagEl.className = "grab-panel-tag";
  const classes = element.getAttribute("class")?.trim();
  const tagName = element.tagName.toLowerCase();
  tagEl.textContent = classes ? `<${tagName}.${classes.split(/\s+/).join(".")}` : `<${tagName}>`;
  tagEl.title = tagEl.textContent;

  const actions = document.createElement("div");
  actions.className = "grab-panel-actions";

  const ICON_COPY_BTN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="8" height="8" rx="1.5"/><path d="M3 11V3h8"/></svg>`;
  const ICON_CLOSE_BTN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;

  const copyBtn = document.createElement("button");
  copyBtn.className = "grab-panel-btn";
  copyBtn.innerHTML = ICON_COPY_BTN;
  copyBtn.title = "Copiar estilos";
  copyBtn.addEventListener("click", () => {
    const css = buildCss(element);
    copyToClipboard(css || "/* no custom styles */");
    copyBtn.style.color = "rgb(34,197,94)";
    setTimeout(() => { copyBtn.style.color = ""; }, 800);
  });

  const closeBtn = document.createElement("button");
  closeBtn.className = "grab-panel-btn";
  closeBtn.innerHTML = ICON_CLOSE_BTN;
  closeBtn.title = "Fechar";
  closeBtn.addEventListener("click", () => {
    destroyPanel();
    hideOverlay();
  });

  actions.appendChild(copyBtn);
  actions.appendChild(closeBtn);

  header.appendChild(titleEl);
  header.appendChild(tagEl);
  header.appendChild(actions);

  // --- Body ---
  const body = document.createElement("div");
  body.className = "grab-panel-body";

  // Classes section
  if (classes) {
    const classTitle = document.createElement("div");
    classTitle.className = "grab-section-title";
    classTitle.textContent = "Classes";
    body.appendChild(classTitle);

    const classBadges = document.createElement("div");
    classes.split(/\s+/).forEach((cls) => {
      const badge = document.createElement("span");
      badge.className = "grab-class-badge";
      badge.textContent = `.${cls}`;
      classBadges.appendChild(badge);
    });
    body.appendChild(classBadges);
  }

  // CSS properties
  const cssText = buildCss(element);
  const lines = cssText
    .split("\n")
    .filter((l) => l.includes(":") && !l.startsWith("className"));

  const cssTitle = document.createElement("div");
  cssTitle.className = "grab-section-title";
  cssTitle.textContent = "Computed (non-default)";
  body.appendChild(cssTitle);

  if (lines.length === 0) {
    const empty = document.createElement("div");
    empty.className = "grab-empty";
    empty.textContent = "Nenhum estilo customizado encontrado";
    body.appendChild(empty);
  } else {
    lines.forEach((line) => {
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) return;
      const propName = line.slice(0, colonIdx).trim();
      const propValue = line.slice(colonIdx + 1).replace(/;$/, "").trim();

      const row = document.createElement("div");
      row.className = "grab-prop-row";

      const nameEl = document.createElement("span");
      nameEl.className = "grab-prop-name";
      nameEl.textContent = propName;

      const valueEl = document.createElement("span");
      valueEl.className = "grab-prop-value";

      if (isColorProperty(propName)) {
        const color = parseColor(propValue);
        if (color) {
          const swatch = document.createElement("span");
          swatch.className = "grab-color-swatch";
          swatch.style.background = color;
          valueEl.appendChild(swatch);
        }
      }

      valueEl.appendChild(document.createTextNode(propValue));
      row.appendChild(nameEl);
      row.appendChild(valueEl);
      body.appendChild(row);
    });
  }

  panel.appendChild(header);
  panel.appendChild(body);
  shadow.appendChild(styleEl);
  shadow.appendChild(panel);

  panelElement = host as HTMLDivElement;
  document.body.appendChild(panelElement);

  showOverlay(element);
};

// ---------------------------------------------------------------------------
// Activate / deactivate grab mode
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Event handlers
// ---------------------------------------------------------------------------

const handleMouseMove = (event: MouseEvent): void => {
  if (!grabState.isActive) return;
  if (menuElement) return; // freeze highlight while menu is open

  const element = getElementAtPosition(event.clientX, event.clientY);
  grabState.hoveredElement = element;

  if (element) showOverlay(element);
  else hideOverlay();
};

const handleClick = (event: MouseEvent): void => {
  // If a menu is open, clicking outside it should close it
  if (menuElement) {
    // Check if the click landed inside the menu host element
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
  if (event.data?.type === "__GRAB_EXTENSION_TOGGLE__") {
    grabState.isEnabled = Boolean(event.data.enabled);
    if (!grabState.isEnabled) {
      deactivate();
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
