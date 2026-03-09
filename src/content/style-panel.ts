import { HIGHLIGHT_Z_INDEX } from "../constants.js";
import { copyToClipboard } from "./clipboard.js";
import { buildCss } from "./context-builders.js";
import { hideOverlay, showOverlay } from "./overlay.js";

const PANEL_Z = HIGHLIGHT_Z_INDEX + 5;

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

const ICON_COPY_BTN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="8" height="8" rx="1.5"/><path d="M3 11V3h8"/></svg>`;
const ICON_CLOSE_BTN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;

export let panelElement: HTMLDivElement | null = null;

export const destroyPanel = (): void => {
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
  name.includes("color") ||
  name === "background-color" ||
  name === "border-top-color" ||
  name === "border-right-color" ||
  name === "border-bottom-color" ||
  name === "border-left-color";

export const showStylePanel = (element: Element): void => {
  destroyPanel();

  const host = document.createElement("div");
  host.setAttribute("data-ui-context", "");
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
  titleEl.textContent = "Styles";

  const tagEl = document.createElement("span");
  tagEl.className = "grab-panel-tag";
  const classes = element.getAttribute("class")?.trim();
  const tagName = element.tagName.toLowerCase();
  tagEl.textContent = classes
    ? `<${tagName}.${classes.split(/\s+/).join(".")}`
    : `<${tagName}>`;
  tagEl.title = tagEl.textContent;

  const actions = document.createElement("div");
  actions.className = "grab-panel-actions";

  const copyBtn = document.createElement("button");
  copyBtn.className = "grab-panel-btn";
  copyBtn.innerHTML = ICON_COPY_BTN;
  copyBtn.title = "Copy styles";
  copyBtn.addEventListener("click", () => {
    const css = buildCss(element);
    copyToClipboard(css || "/* no custom styles */");
    copyBtn.style.color = "rgb(34,197,94)";
    setTimeout(() => {
      copyBtn.style.color = "";
    }, 800);
  });

  const closeBtn = document.createElement("button");
  closeBtn.className = "grab-panel-btn";
  closeBtn.innerHTML = ICON_CLOSE_BTN;
  closeBtn.title = "Close";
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

  const cssText = buildCss(element);
  const lines = cssText
    .split("\n")
    .filter((l) => l.includes(":") && !l.startsWith("className"));

  const cssTitle = document.createElement("div");
  cssTitle.className = "grab-section-title";
  cssTitle.textContent = "Computed styles (non-default)";
  body.appendChild(cssTitle);

  if (lines.length === 0) {
    const empty = document.createElement("div");
    empty.className = "grab-empty";
    empty.textContent = "No custom styles found";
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
