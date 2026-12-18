import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/usr/local/lib/node_modules/playwright");
const browser = await chromium.launch({ headless: true, executablePath: "/ms-playwright/chromium-1259/chrome-linux64/chrome" });
const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await c.newPage();
await page.goto("http://127.0.0.1:4173/", { waitUntil: "load", timeout: 20000 });
await page.waitForTimeout(1800);

const snap = () =>
  page.evaluate(() => {
    const root = document.querySelector("#orb-stage .orb-ui__root") || document.querySelector(".orb-ui__root");
    const surface = root?.querySelector(".orb-ui__surface");
    const content = root?.querySelector(".orb-ui__content");
    const cs = root ? getComputedStyle(root) : null;
    const ss = surface ? getComputedStyle(surface) : null;
    const ks = content ? getComputedStyle(content) : null;
    const r = root?.getBoundingClientRect();
    return {
      tag: root?.tagName,
      role: root?.getAttribute("role") || root?.tagName?.toLowerCase(),
      ariaLabel: root?.getAttribute("aria-label"),
      tabIndex: root?.getAttribute("tabindex"),
      rect: r ? { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) } : null,
      rootOutline: cs ? `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} off:${cs.outlineOffset}` : null,
      rootBoxShadow: cs?.boxShadow,
      rootBorder: cs ? `${cs.borderStyle} ${cs.borderWidth} ${cs.borderColor}` : null,
      rootCursor: cs?.cursor,
      surfaceBoxShadow: ss?.boxShadow,
      surfaceBorder: ss ? `${ss.borderStyle} ${ss.borderWidth}` : null,
      surfaceFilter: ss?.filter,
      contentBoxShadow: ks?.boxShadow,
      contentFilter: ks?.filter,
      activeEl: document.activeElement?.className || document.activeElement?.tagName,
    };
  });

const resting = await snap();
await page.mouse.move(195, 422);
await page.waitForTimeout(200);
const hovered = await snap();

// real Tab reaches the orb control
let reached = false;
for (let i = 0; i < 40; i++) {
  await page.keyboard.press("Tab");
  reached = await page.evaluate(() => !!document.activeElement?.matches?.(".orb-ui__root"));
  if (reached) break;
}
await page.waitForTimeout(400);
const focused = await snap();

const styles = await page.evaluate(() => {
  const out = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (r.selectorText && /orb-ui/.test(r.selectorText) && /focus-visible|hover|:active/.test(r.selectorText)) {
        out.push({ sel: r.selectorText, css: r.style.cssText.slice(0, 240) });
      }
    }
  }
  return out;
});

console.log(JSON.stringify({ resting, hovered, focused, reached, styles }, null, 1));
await page.screenshot({ path: "/tmp/pass122-focused.png" });
await browser.close();
