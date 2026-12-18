import { chromium } from '/usr/local/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch();
const p = await b.newPage({viewport:{width:1280,height:800}});
await p.addInitScript(()=>{ window.__lines=[]; });
await p.goto('http://127.0.0.1:4173/',{waitUntil:'load'});
await p.waitForTimeout(400);
await p.evaluate(()=>{ const s=document.getElementById('state-line'); window.__lines.push(['init', s&&s.textContent]); new MutationObserver(()=>window.__lines.push(['mut', s&&s.textContent])).observe(s,{childList:true,characterData:true,subtree:true}); });
await p.click('#orb-stage');
for (const t of [50,150,300,600,1000]) { await p.waitForTimeout(t); console.log(t, JSON.stringify(await p.evaluate(()=>{const s=document.getElementById('state-line');return {l:s&&s.textContent, ds:document.getElementById('orb-stage').getAttribute('data-state'), log:window.__lines};}))); }
await b.close();
