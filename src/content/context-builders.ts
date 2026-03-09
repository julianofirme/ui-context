import { extractElementCss } from "../utils/extract-element-css.js";

export const getElementDescription = (element: Element): string => {
  const tag = element.tagName.toLowerCase();
  const id = element.id ? `#${element.id}` : "";
  const classes =
    element
      .getAttribute("class")
      ?.trim()
      .split(/\s+/)
      .map((c) => `.${c}`)
      .join("") ?? "";
  const role = element.getAttribute("role");
  const ariaLabel = element.getAttribute("aria-label");

  let descriptor = `${tag}${id}${classes}`;
  if (role) descriptor += ` [role="${role}"]`;
  if (ariaLabel) descriptor += ` [aria-label="${ariaLabel}"]`;
  return descriptor;
};

export const buildPrompt = (element: Element, userRequest: string): string => {
  const pageUrl = window.location.href;
  const html = element.outerHTML;
  const css = extractElementCss(element);

  const lines: string[] = [];

  lines.push(`## Task`);
  lines.push(userRequest);
  lines.push(``);

  lines.push(`## Context`);
  lines.push(`- **Page:** ${pageUrl}`);
  lines.push(`- **Element:** \`${getElementDescription(element)}\``);
  lines.push(``);

  lines.push(`## Element HTML`);
  lines.push("```html");
  lines.push(html);
  lines.push("```");

  if (css) {
    const classLine = css.split("\n").find((l) => l.startsWith("className:"));
    const cssBody = css
      .split("\n")
      .filter((l) => !l.startsWith("className:"))
      .join("\n")
      .trim();

    lines.push(``);
    lines.push(`## Computed styles (non-browser-default)`);
    if (classLine) lines.push(`> ${classLine}`);
    if (cssBody) {
      lines.push("```css");
      lines.push(cssBody);
      lines.push("```");
    }
  }

  lines.push(``);
  lines.push(`## Instructions`);
  lines.push(`- The HTML above is a **static snapshot** of a single DOM node — it is not the full page source. Analyze the surrounding context (parent elements, sibling components, design system patterns visible on the page) to infer conventions before making changes.`);
  lines.push(`- Apply changes **only** to the element identified above.`);
  lines.push(`- Preserve all existing functional behavior.`);
  lines.push(`- Do not modify any other elements on the page.`);
  lines.push(`- If the project uses utility classes (Tailwind, etc.), prefer them over inline styles.`);
  lines.push(`- Reply with the changed code only, no explanations.`);

  return lines.join("\n");
};

export const buildHtml = (element: Element): string => element.outerHTML;

export const buildCss = (element: Element): string => extractElementCss(element);
