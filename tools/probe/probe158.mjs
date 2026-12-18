import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const base = process.argv[2] || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({headless: true, executablePath: '/ms-playwright/chromium-1259/chrome-linux64/chrome', args: ['--no-sandbox']});
const out = {};
try {
  for (const vp of [{width: 1280, height: 800}, {width: 390, height: 844}]) {
    const key = `${vp.width}x${vp.height}`;
    const ctx = await browser.newContext({viewport: vp, reducedMotion: 'reduce'});
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String((e && e.message) || e).slice(0, 300)));
    await page.goto(base, {waitUntil: 'load'});
    await page.waitForTimeout(400);
    const cold = await page.evaluate(() => {
      const h = document.getElementById('sketch-host');
      if (!h) return {present: false};
      const r = h.getBoundingClientRect();
      const cs = getComputedStyle(h);
      return {present: true, hidden: h.hidden, display: cs.display, w: Math.round(r.width), h: Math.round(r.height)};
    });
    const toggle = page.locator('#tools-toggle');
    if (await toggle.count()) {
      const expanded = await toggle.getAttribute('aria-expanded');
      if (expanded !== 'true') await toggle.click({timeout: 5000}).catch(() => {});
      await page.waitForTimeout(250);
    }
    await page.locator('#open-sketch').click({timeout: 5000});
    await page.waitForSelector('.excalidraw-visual-container', {timeout: 20000});
    await page.waitForTimeout(700);
    const open = await page.evaluate(() => {
      const host = document.getElementById('sketch-host');
      const bar = document.querySelector('.sketch-bar');
      const close = document.getElementById('sketch-close');
      const text = document.getElementById('sketch-text');
      const canvas = document.querySelector('.sketch-canvas');
      const rect = (e) => { if (!e) return null; const r = e.getBoundingClientRect();
        return {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                right: Math.round(r.right), bottom: Math.round(r.bottom)}; };
      const cr = close ? close.getBoundingClientRect() : null;
      return {
        innerWidth, innerHeight,
        hostRect: rect(host), hostMaxHeight: host ? getComputedStyle(host).maxHeight : null,
        hostOverflowY: host ? getComputedStyle(host).overflowY : null,
        barRect: rect(bar), closeRect: rect(close), textRect: rect(text), canvasRect: rect(canvas),
        sketchText: text ? text.textContent : null,
        closeInViewport: !!cr && cr.y >= 0 && cr.bottom <= innerHeight && cr.x >= 0 && cr.right <= innerWidth,
      };
    });
    let closeClick = {ok: false, err: null};
    try { await page.click('#sketch-close', {timeout: 5000}); closeClick.ok = true; }
    catch (e) { closeClick.err = String((e && e.message) || e).slice(0, 240); }
    await page.waitForTimeout(400);
    const afterClose = await page.evaluate(() => {
      const host = document.getElementById('sketch-host');
      return {hidden: host ? host.hidden : null, display: host ? getComputedStyle(host).display : null};
    });
    let reopen = {ok: false};
    try {
      await page.locator('#open-sketch').click({timeout: 5000});
      await page.waitForSelector('.excalidraw-visual-container', {timeout: 20000});
      await page.waitForTimeout(500);
      reopen = await page.evaluate(() => {
        const host = document.getElementById('sketch-host');
        const close = document.getElementById('sketch-close');
        const r = close && close.getBoundingClientRect();
        return {ok: true, hidden: host.hidden,
                closeInViewport: !!r && r.y >= 0 && r.bottom <= innerHeight && r.x >= 0 && r.right <= innerWidth,
                text: (document.getElementById('sketch-text') || {}).textContent || null,
                stages: document.querySelectorAll('.excalidraw-visual-container').length};
      });
    } catch (e) { reopen = {ok: false, err: String((e && e.message) || e).slice(0, 240)}; }
    out[key] = {cold, open, closeClick, afterClose, reopen, errors};
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(JSON.stringify(out, null, 1));
