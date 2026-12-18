import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
const { chromium } = createRequire(import.meta.url)("/usr/local/lib/node_modules/playwright");
const ROOT = new URL("../dist", import.meta.url).pathname;
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const p = req.url.split("?")[0];
  let file = join(ROOT, p === "/" ? "index.html" : p);
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
}).listen(4177);
const b = await chromium.launch({ executablePath: "/ms-playwright/chromium-1259/chrome-linux64/chrome", args: ["--no-sandbox"] });
const p = await b.newPage();
await p.goto("http://127.0.0.1:4177/index.html");
await p.waitForTimeout(500);
const snap = () => p.evaluate(() => { const d = document.getElementById("tools-disclosure"); return { open: d.open, hidden: document.getElementById("tools-panel").hidden, aria: d.querySelector("summary").getAttribute("aria-expanded"), vtVisible: !!document.getElementById("voice-text").offsetParent }; });
console.log("rest", await snap());
await p.locator("#tools-toggle").click();
await p.waitForTimeout(400);
console.log("after click", await snap());
await b.close(); server.close();
