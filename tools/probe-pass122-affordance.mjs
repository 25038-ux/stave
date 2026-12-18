import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/usr/local/lib/node_modules/playwright");
const browser = await chromium.launch({ headless: true, executablePath: "/ms-playwright/chromium-1259/chrome-linux64/chrome" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
const page = await ctx.newPage();
await page.goto("http://127.0.0.1:4173/", { waitUntil: "load", timeout: 20000 });
await page.waitForTimeout(1800);

const rest = await page.evaluate(() => {
  const root = document.querySelector(".orb-ui__root");
  const surface = root.querySelector(".orb-ui__surface");
  const content = root.querySelector(".orb-ui__content");
  const g = (el) => {
    const s = getComputedStyle(el);
    return { border: `${s.borderStyle} ${s.borderWidth}`, boxShadow: s.boxShadow, background: s.backgroundColor, outline: `${s.outlineStyle} ${s.outlineWidth}`, inset: s.insetBoxShadow };
  };
  // what does a screenshot pixel say on the orb rim vs outside?
  return {
    root: g(root),
    surface: g(surface),
    content: g(content),
    text: document.body.innerText.slice(0, 400),
    hintEls: [...document.querySelectorAll("[class*=hint],[class*=tap],[id*=hint]")].map((e) => ({ cls: e.className, id: e.id, txt: e.textContent.slice(0, 60), display: getComputedStyle(e).display, opacity: getComputedStyle(e).opacity })),
  };
});
console.log(JSON.stringify(rest, null, 1));
await browser.close();
