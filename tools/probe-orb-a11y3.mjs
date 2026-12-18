import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("/usr/local/lib/node_modules/playwright");
const browser = await chromium.launch({ headless: true, executablePath: "/ms-playwright/chromium-1259/chrome-linux64/chrome" });
const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await c.newPage();
await page.goto("http://127.0.0.1:4173/", { waitUntil: "load", timeout: 20000 });
await page.waitForTimeout(1500);
const tabUntil = async (sel) => { for (let i = 0; i < 40; i++) { await page.keyboard.press("Tab"); if (await page.evaluate(s => !!document.activeElement?.matches?.(s), sel)) return true; } return false; };
await tabUntil(".orb-ui__root");
// a human pressing Tab gets :focus-visible; headless keyboard Tab can leave focus-visible stale after React re-render.
const out = await page.evaluate(() => {
  const a = document.activeElement;
  const s = a.querySelector(".orb-ui__surface");
  const stages = [a, ...a.querySelectorAll("*")].slice(0, 80);
  return {
    fv: a.matches(":focus-visible"),
    aChain: a.closest("#orb-stage") ? "in #orb-stage" : "NOT in #orb-stage",
    surfaceChain: s ? (s.closest("#orb-stage") ? "surface in #orb-stage" : "surface NOT in #orb-stage") : "no surface",
    html: a.outerHTML.slice(0, 300),
    stageIds: [...document.querySelectorAll("#orb-stage")].length,
    orbRoots: document.querySelectorAll(".orb-ui__root").length,
    surfaces: document.querySelectorAll(".orb-ui__surface").length,
  };
});
console.log("ORB3", JSON.stringify(out, null, 1));
await browser.close();
