// PASS 98 (marker perf-2): measured resilience probe for the built app.
// Cold load, orb activation latency, blocked storage, denied microphone and
// offline voice fallback. Run against `python3 -m http.server -d dist`.
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const ORIGIN = process.env.ORIGIN ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch({headless: true});
const out = {};

async function probe(name, setup, after) {
  const c = await browser.newContext({viewport: {width: 1280, height: 800}});
  if (setup) await setup(c);
  const errors = [];
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  const t0 = Date.now();
  let loadMs = null;
  try {
    await p.goto(ORIGIN + '/', {waitUntil: 'load', timeout: 15000});
    loadMs = Date.now() - t0;
  } catch (e) {
    loadMs = -1;
    errors.push('goto:' + e.message.slice(0, 120));
  }
  await p.waitForTimeout(600);
  const paint = await p.evaluate(() => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    const nav = performance.getEntriesByType('navigation')[0];
    return {fcp: fcp ? Math.round(fcp.startTime) : null, load: nav ? Math.round(nav.loadEventEnd) : null};
  }).catch(() => ({fcp: null, load: null}));
  // Activation: click the orb control wrapper button and time the visible state change.
  const before = await p.evaluate(() => document.body.innerText.slice(0, 400));
  const orb = p.locator('#orb-stage button, #orb-stage [role=button]').first();
  const t1 = Date.now();
  let activated = false;
  let ms = null;
  try {
    await orb.click({timeout: 2500});
    await p.waitForFunction((b) => document.body.innerText.slice(0, 400) !== b, before, {timeout: 2500});
    activated = true;
    ms = Date.now() - t1;
  } catch {
    ms = Date.now() - t1;
  }
  const afterText = await p.evaluate(() => document.body.innerText.slice(0, 400)).catch(() => '');
  const row = {loadMs, fcp: paint.fcp, navLoad: paint.load, orbActivated: activated, interactionMs: ms, errors};
  if (after) await after(p, row, c);
  out[name] = row;
  await c.close();
}

await probe('cold');
await probe('storage-blocked', async (c) => {
  await c.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('blocked', 'SecurityError'); }});
  });
});
await probe('mic-denied', async (c) => {
  await c.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {getUserMedia: () => Promise.reject(new DOMException('denied', 'NotAllowedError'))}, configurable: true,
    });
    window.SpeechSynthesisUtterance = undefined;
    Object.defineProperty(window, 'speechSynthesis', {value: {speak(u){ window.__spoke = (window.__spoke||0)+1; setTimeout(()=>u.onerror&&u.onerror(new Error('no voices')), 10); }, cancel(){}, getVoices(){ return []; }, addEventListener(){}, }, configurable: true});
  });
}, async (p, row) => {
  row.stateLine = await p.evaluate(() => document.querySelector('#state-line')?.textContent ?? null).catch(() => null);
});
await probe('no-network', async (c) => {
  await c.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== ORIGIN || u.pathname.startsWith('/api/')) return route.abort();
    return route.continue();
  });
});

console.log(JSON.stringify(out, null, 1));
await browser.close();
