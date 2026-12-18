import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/usr/local/lib/node_modules/playwright");
const browser = await chromium.launch({ headless: true, executablePath: "/ms-playwright/chromium-1259/chrome-linux64/chrome" });
const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await c.newPage();
await page.goto("http://127.0.0.1:4173/", { waitUntil: "load", timeout: 20000 });
await page.waitForTimeout(1500);
const tabUntil = async (sel) => { for (let i = 0; i < 40; i++) { await page.keyboard.press("Tab"); if (await page.evaluate(s => !!document.activeElement?.matches?.(s), sel)) return true; } return false; };
const reached = await tabUntil(".orb-ui__root");
const out = await page.evaluate(() => {
  const a = document.activeElement;
  const cs = getComputedStyle(a);
  const s = a.querySelector(".orb-ui__surface") || a.firstElementChild;
  const r = a.getBoundingClientRect();
  return {
    tag: a.tagName, cls: a.className, role: a.getAttribute("role"), label: a.getAttribute("aria-label"),
    outline: cs.outline, offset: cs.outlineOffset, boxShadow: cs.boxShadow,
    surface: s ? { shadow: getComputedStyle(s).boxShadow, filter: getComputedStyle(s).filter } : null,
    rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    axRole: a.getAttribute("role"), name: a.getAttribute("aria-label"),
  };
});
console.log("ORB-FOCUS", JSON.stringify({ reached, out }, null, 1));
await browser.close();
