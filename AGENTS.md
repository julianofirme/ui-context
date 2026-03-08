# AGENTS.md — UI Context Chrome Extension

## Project overview

UI Context is a Chrome Manifest V3 extension written in TypeScript. It lets users hold `Alt`,
hover over any DOM element, click to open a context menu, and copy structured context (HTML,
computed CSS, a generated AI prompt) to the clipboard.

**Zero runtime npm dependencies.** Use only native Chrome APIs and browser globals. Do not add
runtime dependencies — no html2canvas, no React, no utility libraries.

---

## Build & type-check commands

```bash
# Development build with watch (loads from dist/ in chrome://extensions)
npm run dev

# Production build
npm run build

# Type-check only (no emit) — run this after every change to verify correctness
npx tsc --noEmit
```

There is no test runner configured. When adding tests, use `vitest` (consistent with Vite).
A single test file can be run with:

```bash
npx vitest run src/utils/my-util.test.ts
```

There is no ESLint or Prettier configured. Enforce style manually per the conventions below.

---

## Architecture

Three scripts are compiled independently by Vite (`vite-plugin-web-extension`):

| File | World | Chrome API access |
|---|---|---|
| `src/background/service-worker.ts` | Service Worker | Full `chrome.*` |
| `src/content/bridge.ts` | ISOLATED (content script) | Full `chrome.*` |
| `src/content/grab.ts` | MAIN (content script) | `chrome.runtime.sendMessage` only — **no** `chrome.storage`, **no** `chrome.tabs` |

### Message flow

```
grab.ts  ──chrome.runtime.sendMessage──►  service-worker.ts
grab.ts  ──window.postMessage──►  bridge.ts  ──chrome.storage / sendMessage──►  service-worker.ts
service-worker.ts  ──chrome.tabs.sendMessage──►  bridge.ts  ──window.postMessage──►  grab.ts
```

- Background→content messages use `chrome.tabs.sendMessage` → `bridge.ts` → `window.postMessage`.
- MAIN world→background messages use `chrome.runtime.sendMessage` directly from `grab.ts`.
- State queries use `window.postMessage` with a 500 ms timeout fallback (see `STATE_QUERY_TIMEOUT_MS`).

### Message type naming

| Channel | Convention | Example |
|---|---|---|
| `chrome.runtime` / `chrome.tabs` messages | `UI_CONTEXT_*` (SCREAMING_SNAKE) | `UI_CONTEXT_TOGGLE` |
| `window.postMessage` | `__UI_CONTEXT_*__` (double underscores) | `__UI_CONTEXT_TOGGLE__` |

---

## DOM isolation rules

Every element injected into the page by this extension **must**:

1. Have the attribute `data-ui-context=""` set on the host element.
2. Use a Shadow DOM (`attachShadow({ mode: "open" })`) for any visible widget (menu, panel,
   prompt box). Styles live inside the shadow root as a `<style>` tag.
3. Never use global CSS classes or IDs that could collide with page styles.

`is-valid-element.ts` filters out extension-owned nodes via `data-ui-context` to prevent the
extension from targeting its own UI. Always set this attribute on injected elements.

---

## TypeScript conventions

- **`strict: true`** is enabled. Never use `any` — use `unknown` and narrow with type guards.
- **Explicit return types** on every named `const` arrow function.
- Use **`interface`** for object shapes; avoid `type` aliases for plain objects.
- Use **`const` arrow functions** throughout — no `function` declarations.
- Import paths use **`.js` extensions** (ESM bundler resolution):
  ```ts
  import { STORAGE_KEY_ENABLED } from "../constants.js";
  ```
- Keep files single-responsibility. Utilities go in `src/utils/`, shared constants in
  `src/constants.ts`.
- Target is **ES2020** — `async/await`, `Promise`, optional chaining, nullish coalescing are
  all available.

---

## Naming conventions

| Thing | Convention | Example |
|---|---|---|
| Files | kebab-case | `get-element-at-position.ts` |
| Variables / functions | camelCase | `hoveredElement`, `destroyMenu` |
| Constants (module-level) | UPPER_SNAKE_CASE | `HIGHLIGHT_Z_INDEX` |
| Interfaces | PascalCase | `GrabState`, `MenuItem` |
| CSS class names (Shadow DOM) | `grab-*` prefix, kebab-case | `grab-menu-item` |
| Chrome message types | `UI_CONTEXT_*` | `UI_CONTEXT_SCREENSHOT` |
| `window.postMessage` types | `__UI_CONTEXT_*__` | `__UI_CONTEXT_TOGGLE__` |
| `data-*` attributes | `data-ui-context` or `data-ui-context-*` | `data-ui-context-ignore` |

---

## CSS / style conventions

Inline styles on dynamically created elements use **array + `.join(";")`**:

```ts
element.style.cssText = [
  "position: fixed",
  "pointer-events: none",
  `z-index: ${HIGHLIGHT_Z_INDEX}`,
].join(";");
```

Shadow DOM stylesheets are **template literal strings** stored in `UPPER_SNAKE_CASE` constants
directly above the function that uses them (e.g. `MENU_STYLES`, `PANEL_STYLES`).

SVG icons are inline SVG strings stored as `ICON_*` constants. Always set `viewBox`, `fill="none"`,
`stroke="currentColor"`, `stroke-linecap="round"`, `stroke-linejoin="round"`.

---

## Error handling

- Use `try/catch` only where Chrome API calls are expected to throw (e.g. messaging to a tab
  that may not have the content script loaded yet).
- Silent `catch {}` blocks are acceptable for known, non-actionable failures:
  ```ts
  try {
    await chrome.tabs.sendMessage(tab.id, msg);
  } catch {
    // Tab may not have content script loaded yet
  }
  ```
- Always check `chrome.runtime.lastError` inside `sendMessage` callbacks:
  ```ts
  chrome.runtime.sendMessage(payload, (response) => {
    if (chrome.runtime.lastError) { resolve(null); return; }
    resolve(response?.dataUrl ?? null);
  });
  ```
- Do **not** surface errors to the user via `alert` or `console.error` in production paths.
  Flash the overlay red (`flashOverlay(false)`) to signal clipboard/capture failures.

---

## Prompt generation (`buildPrompt`)

The generated prompt is structured Markdown with these sections (in order):

1. `## Task` — the user's free-text request
2. `## Context` — page URL and element descriptor
3. `## Screenshot` — markdown image (only if a `dataUrl` was captured)
4. `## Element HTML` — `outerHTML` in a fenced code block
5. `## Computed styles (non-browser-default)` — diff against iframe defaults
6. `## Instructions` — agent instructions (see `grab.ts`)

The `## Instructions` section must always remind the agent that the HTML is a **static snapshot**
of a single DOM node, not the full page source, and that it should analyze surrounding context
(parent elements, sibling components, design system patterns) before making changes.

---

## Chrome permissions

Current permissions in `manifest.json`: `storage`.
`activeTab` and `tabs` are needed for `captureVisibleTab` (screenshot feature) — add them when
implementing that feature. Never add permissions that are not actively used.

---

## What NOT to do

- Do not add runtime npm dependencies.
- Do not use `document.querySelector` to find extension UI — track references in module-level
  `let` variables (`overlayElement`, `menuElement`, etc.).
- Do not use `innerHTML` on user-supplied content — use `textContent` or `createTextNode`.
- Do not call `console.log` / `console.error` in committed code.
- Do not use `function` declarations — use `const` arrow functions.
- Do not skip `npx tsc --noEmit` before committing.
