import { chromium } from '/usr/local/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch();
const p = await b.newPage({viewport:{width:1280,height:800}});
await p.addInitScript(()=>{
  window.__lines=[]; window.__state=[];
  const el=document.createElement('div');
  new MutationObserver(()=>{const s=document.getElementById('state-line'); if(s&&s.textContent!==window.__last){window.__last=s.textContent;window.__lines.push([Date.now()%100000,s.textContent]);}}).observe(document.documentElement,{subtree:true,childList:true,characterData:true});
});
await p.goto('http://127.0.0.1:4173/',{waitUntil:'load'});
await p.waitForTimeout(500);
await p.click('#orb-stage');
await p.waitForTimeout(1200);
await p.click('#orb-stage');
await p.waitForTimeout(400);
console.log(JSON.stringify(await p.evaluate(()=>({lines:window.__lines, dataState:document.getElementById('orb-stage').getAttribute('data-state'), aria:document.getElementById('orb-stage').getAttribute('aria-label')})),null,1));
await b.close();
