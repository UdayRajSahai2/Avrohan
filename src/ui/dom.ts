// Small DOM helpers shared by the page modules in src/ui/.

/** An element that index.html guarantees. */
export function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

/** Writes text only when it changes, so a frame loop doesn't touch the DOM every frame. */
export function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

export function setStyle(el: HTMLElement, prop: "left" | "width", value: string) {
  if (el.style[prop] !== value) el.style[prop] = value;
}

/** A design token's value from src/styles/tokens.css, such as cssVar("--accent"). */
export function cssVar(name: `--${string}`): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const liveRegion = byId<HTMLParagraphElement>("announce");
/** Says something to screen readers (a polite live region). */
export function announce(text: string) {
  liveRegion.textContent = text;
}

// Breakpoints, the same as the stylesheets' (listed in src/styles/tokens.css).
/** Phones, upright or on their side: shorter readout, so the 3D view keeps some room. */
export const narrow = window.matchMedia("(max-width: 40rem), (max-height: 32rem)");
/** Touch screens: buttons instead of keys. */
export const touchScreen = window.matchMedia("(hover: none) and (pointer: coarse)");
export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/** A link to a source, opened without passing on this page. */
export function sourceLink(s: { url: string; short: string; title: string }): HTMLAnchorElement {
  const a = document.createElement("a");
  a.href = s.url;
  a.rel = "noopener noreferrer";
  a.textContent = s.short;
  a.title = s.title;
  return a;
}

/** A list item per line of text. */
export function listItems(lines: string[]): HTMLLIElement[] {
  return lines.map((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    return li;
  });
}
