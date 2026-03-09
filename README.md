# UI Context

A Chrome extension that lets you inspect any DOM element and instantly copy structured context for your AI coding agent.

Hold `Alt` (or `Option` in Mac), hover over any element, click — and get a fully-formed prompt, raw HTML, or computed styles on your clipboard.

---

## What it does

1. **Hold `Alt` (or `Option` in Mac)** on any webpage — the cursor switches to a crosshair and element hover mode activates.
2. **Hover** over any element — a highlight overlay appears with a tooltip showing the element's tag and classes.
3. **Click** to open a context menu with four actions:

| Action | Result |
|---|---|
| **Generate prompt** | Type a request and copy a complete AI prompt to the clipboard |
| **Copy HTML** | Copy the element's `outerHTML` |
| **Copy styles** | Copy all non-default computed CSS properties |
| **View styles** | Open a slide-in panel showing all non-default styles |

4. **Press `Escape`** at any time to dismiss menus, panels, or the prompt box.
5. **Click the toolbar icon** to toggle the extension on or off globally.

---

## Generated prompt

When you use **Generate prompt**, the clipboard receives a structured Markdown document:

```markdown
## Task
Make this button pill-shaped

## Context
- **Page:** https://example.com/dashboard
- **Element:** `button#submit.btn.btn-primary [type="submit"]`

## Element HTML
```html
<button id="submit" class="btn btn-primary" type="submit">Save changes</button>
```

## Computed styles (non-browser-default)
> className: btn btn-primary
```css
display: inline-flex;
padding: 8px 16px;
background-color: rgb(59, 130, 246);
border-radius: 6px;
font-weight: 600;
```

## Instructions
- The HTML above is a static snapshot of a single DOM node, not the full page source.
- Analyze surrounding context (parent elements, sibling components, design system patterns) before making changes.
- Apply changes only to the element identified above.
- ...
```

---

## Architecture

Three scripts compiled independently by Vite:

| Script | World | Role |
|---|---|---|
| `src/background/service-worker.ts` | Service Worker | Toolbar toggle, badge state, storage |
| `src/content/bridge.ts` | ISOLATED | Relays `chrome.storage` / `chrome.runtime` ↔ `window.postMessage` |
| `src/content/grab.ts` | MAIN | State, event handlers, activate/deactivate, startup |

The MAIN/ISOLATED split is required under Chrome MV3 — `chrome.storage` is inaccessible from MAIN world content scripts. `bridge.ts` acts as a thin relay between the two worlds.

```
grab.ts  ──chrome.runtime.sendMessage──►  service-worker.ts
grab.ts  ──window.postMessage──►  bridge.ts  ──chrome.storage / sendMessage──►  service-worker.ts
service-worker.ts  ──chrome.tabs.sendMessage──►  bridge.ts  ──window.postMessage──►  grab.ts
```

All extension-injected UI uses **Shadow DOM** for complete style isolation, and every injected element carries `data-ui-context=""` so the extension never targets its own nodes.

---

## Development

```bash
# Install dev dependencies
npm install

# Development build with watch
npm run dev

# Production build
npm run build

# Type-check only
npx tsc --noEmit
```

Load the extension in Chrome:
1. Go to `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select the `dist/` folder

---

## Tech

- **Chrome Manifest V3** — service worker, ISOLATED + MAIN content scripts
- **TypeScript** (`strict: true`) — compiled via Vite + `vite-plugin-web-extension`
- **Zero runtime dependencies** — no React, no utility libraries, native Chrome APIs only
- **Shadow DOM** — all UI widgets are fully isolated from page styles
- **CSS diffing** — a hidden `<iframe>` sandbox is used to compute per-tag browser defaults; only non-default properties are surfaced

---

## Project structure

```
src/
├── manifest.json                   # Extension manifest (source of truth)
├── constants.ts                    # Shared constants, z-indices, CSS property set
├── background/
│   └── service-worker.ts           # Toolbar toggle, storage, badge
├── content/
│   ├── bridge.ts                   # ISOLATED world — chrome API relay
│   ├── grab.ts                     # MAIN world — state, event handlers, startup
│   ├── overlay.ts                  # Highlight overlay, tooltip, flash feedback
│   ├── clipboard.ts                # copyToClipboard
│   ├── context-builders.ts         # buildPrompt, buildHtml, buildCss, getElementDescription
│   ├── prompt-box.ts               # Prompt input widget (Shadow DOM)
│   ├── menu.ts                     # Context menu widget (Shadow DOM)
│   └── style-panel.ts              # Style panel widget (Shadow DOM)
└── utils/
    ├── extract-element-css.ts      # CSS extraction with iframe baseline diffing
    ├── get-element-at-position.ts  # Mouse → element, with caching and throttle
    └── is-valid-element.ts         # Element filtering and visibility checks
```
