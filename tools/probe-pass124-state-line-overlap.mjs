// PASS 124 repro probe: measures whether #state-line ("Your turn.") overlaps
// the interactive orb control at mobile-390x844 and 320x700.
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const ORIGIN='http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
const rows=[];
for(const [w,h] of [[390,844],[320,700],[1280,800]]){
  const p=await ctx.newPage();
  await p.setViewportSize({width:w,height:h});
  await p.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.protocol==='data:'||u.protocol==='blob:'||u.origin===ORIGIN)return r.continue();
    return r.abort();
  });
  await p.goto(ORIGIN+'/',{waitUntil:'load',timeout:15000});
  await p.waitForTimeout(600);
  const row=await p.evaluate(()=>{
    const sl=document.getElementById('state-line');
    const stage=document.getElementById('orb-stage');
    const ctrl=stage&&(stage.querySelector('[role="button"]')||stage);
    const r=sl?sl.getBoundingClientRect():null;
    const c=ctrl?ctrl.getBoundingClientRect():null;
    const ring=ctrl?getComputedStyle(ctrl).outlineOffset:null;
    const orbBox=document.querySelector('#orb-stage canvas')||document.getElementById('orb');
    const o=orbBox?orbBox.getBoundingClientRect():null;
    const gapVsText=r&&c?(r.top-c.bottom):null;
    const gapVsOrb=r&&o?(r.top-o.bottom):null;
    return {stateText:(sl&&sl.textContent||'').trim(),stateRect:r&&{top:r.top,bottom:r.bottom,left:r.left,right:r.right},
      ctrlRect:c&&{top:c.top,bottom:c.bottom,left:c.left,right:c.right},
      orbRect:o&&{top:o.top,bottom:o.bottom,left:o.left,right:o.right},
      gapVsControlBottom:gapVsText,gapVsOrbCanvasBottom:gapVsOrb,outlineOffset:ring};
  });
  rows.push({viewport:w+'x'+h,...row});
  await p.close();
}
console.log(JSON.stringify(rows,null,1));
await browser.close();
