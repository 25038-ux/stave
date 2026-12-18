import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/usr/local/lib/node_modules/playwright");
const browser = await chromium.launch({ headless: true, executablePath: "/ms-playwright/chromium-1259/chrome-linux64/chrome" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
const page = await ctx.newPage();
await page.goto("http://127.0.0.1:4173/", { waitUntil: "load", timeout: 20000 });
await page.waitForTimeout(1500);

let reached = false;
for (let i = 0; i < 40; i++) {
  await page.keyboard.press("Tab");
  reached = await page.evaluate(() => !!document.activeElement?.matches?.(".orb-ui__root"));
  if (reached) break;
}
await page.waitForTimeout(300);

const out = await page.evaluate(() => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(",").map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (a, b) => { const la = L(a), lb = L(b); const hi = Math.max(la, lb), lo = Math.min(la, lb); return +((hi + 0.05) / (lo + 0.05)).toFixed(2); };
  const pageBg = (() => {
    // walk #space-field / body backgrounds
    for (const sel of ["#space-field", "body", "html"]) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const c = parse(getComputedStyle(el).backgroundColor);
      if (c && c.a > 0) return c;
    }
    return { r: 0, g: 0, b: 0, a: 1 };
  })();
  const root = document.querySelector(".orb-ui__root");
  const cs = getComputedStyle(root);
  const ring = parse(cs.outlineColor);
  const stateLine = document.querySelector("#state-line");
  const slc = stateLine ? parse(getComputedStyle(stateLine).color) : null;
  return {
    pageBg,
    ringColor: cs.outlineColor,
    ringWidth: cs.outlineWidth,
    ringOffset: cs.outlineOffset,
    ringVsPage: ring ? ratio(ring, pageBg) : null,
    orbCursor: cs.cursor,
    rootBoxShadow: cs.boxShadow,
    startYourTurn: !!document.body.innerText.match(/start your turn|tap to|tap the orb/i),
    stateLine: stateLine ? stateLine.textContent : null,
    stateLineColor: stateLine ? getComputedStyle(stateLine).color : null,
    stateLineVsPage: slc ? ratio(slc, pageBg) : null,
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
