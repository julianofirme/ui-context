import { HIGHLIGHT_Z_INDEX } from "../constants.js";
import { copyToClipboard } from "./clipboard.js";
import { buildPrompt } from "./context-builders.js";
import { flashOverlay, hideOverlay, showOverlay } from "./overlay.js";

const PROMPT_BOX_Z = HIGHLIGHT_Z_INDEX + 20;

const PROMPT_BOX_STYLES = `
  *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
  :host{all:initial}
  .grab-prompt{
    position:fixed;
    background:#18181b;
    border:1px solid rgba(255,255,255,0.12);
    border-radius:10px;
    padding:10px 10px 10px 12px;
    width:300px;
    max-width:calc(100vw - 24px);
    box-shadow:0 8px 28px rgba(0,0,0,0.5),0 2px 6px rgba(0,0,0,0.3);
    display:flex;align-items:flex-end;gap:6px;
    z-index:${PROMPT_BOX_Z};
    animation:grab-prompt-in 140ms cubic-bezier(0.22,1,0.36,1);
  }
  @keyframes grab-prompt-in{from{opacity:0;transform:scale(0.93) translateY(4px)}to{opacity:1;transform:scale(1) translateY(0)}}
  .grab-prompt-input{
    flex:1;
    background:transparent;
    border:none;outline:none;
    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
    font-size:13px;
    line-height:1.5;
    color:#f4f4f5;
    caret-color:#d239c0;
    resize:none;
    overflow:hidden;
    min-height:20px;
    max-height:120px;
  }
  .grab-prompt-input::placeholder{color:#52525b}
  .grab-prompt-send{
    flex-shrink:0;
    width:28px;height:28px;
    border:none;border-radius:7px;
    background:rgb(210,57,192);
    color:#fff;
    cursor:pointer;
    display:flex;align-items:center;justify-content:center;
    transition:background 100ms, opacity 100ms, transform 80ms;
    padding:0;
  }
  .grab-prompt-send:hover{background:rgb(190,40,172)}
  .grab-prompt-send:active{transform:scale(0.92)}
  .grab-prompt-send:disabled{opacity:0.3;cursor:default;transform:none}
  .grab-prompt-send svg{width:14px;height:14px;flex-shrink:0}
`;

const ICON_SEND = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 8H3M9 4l4 4-4 4"/></svg>`;

export let promptBoxElement: HTMLDivElement | null = null;

export const destroyPromptBox = (): void => {
  if (promptBoxElement) {
    promptBoxElement.remove();
    promptBoxElement = null;
  }
};

const anchorPosition = (rect: DOMRect, boxW = 300, boxH = 54): { x: number; y: number } => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const GAP = 8;

  let x = rect.left;
  let y = rect.bottom + GAP;

  if (y + boxH > vh - GAP) y = rect.top - boxH - GAP;

  x = Math.max(GAP, Math.min(x, vw - boxW - GAP));
  y = Math.max(GAP, y);

  return { x, y };
};

export const showPromptBox = (element: Element): void => {
  destroyPromptBox();

  const host = document.createElement("div");
  host.setAttribute("data-ui-context", "");
  const shadow = host.attachShadow({ mode: "open" });

  const styleEl = document.createElement("style");
  styleEl.textContent = PROMPT_BOX_STYLES;

  const box = document.createElement("div");
  box.className = "grab-prompt";

  const rect = element.getBoundingClientRect();
  const { x, y } = anchorPosition(rect);
  box.style.left = `${x}px`;
  box.style.top = `${y}px`;

  const input = document.createElement("textarea");
  input.className = "grab-prompt-input";
  input.placeholder = "What do you want to change?";
  input.rows = 1;

  const autoGrow = (): void => {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  };
  input.addEventListener("input", autoGrow);

  const sendBtn = document.createElement("button");
  sendBtn.className = "grab-prompt-send";
  sendBtn.innerHTML = ICON_SEND;
  sendBtn.disabled = true;
  sendBtn.title = "Generate prompt (Enter)";

  const doConfirm = (): void => {
    const userRequest = input.value.trim();
    if (!userRequest) return;
    const text = buildPrompt(element, userRequest);
    const ok = copyToClipboard(text);
    destroyPromptBox();
    showOverlay(element);
    flashOverlay(ok);
  };

  input.addEventListener("input", () => {
    sendBtn.disabled = input.value.trim().length === 0;
  });

  input.addEventListener("keydown", (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      doConfirm();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      destroyPromptBox();
      hideOverlay();
    }
  });

  sendBtn.addEventListener("mousedown", (e) => e.preventDefault());
  sendBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    doConfirm();
  });

  box.appendChild(input);
  box.appendChild(sendBtn);
  shadow.appendChild(styleEl);
  shadow.appendChild(box);

  promptBoxElement = host as HTMLDivElement;
  document.body.appendChild(promptBoxElement);

  requestAnimationFrame(() => input.focus());
};
