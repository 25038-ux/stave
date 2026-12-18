import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('/usr/local/lib/node_modules/playwright');
const ORIGIN='http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
const ctx=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
const page=await ctx.newPage();
await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.protocol==='data:'||u.protocol==='blob:'||u.origin===ORIGIN) return r.continue();
  return r.abort();
});
await page.goto(ORIGIN+'/',{waitUntil:'load',timeout:15000});
await page.waitForTimeout(600);
const out=await page.evaluate(()=>{
  const parse=c=>{const m=c.match(/rgba?\(([^)]+)\)/);if(!m)return null;const p=m[1].split(',').map(Number);return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};};
  const lin=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};
  const L=c=>0.2126*lin(c.r)+0.7152*lin(c.g)+0.0722*lin(c.b);
  const blend=(fg,bg)=>({r:fg.r*fg.a+bg.r*(1-fg.a),g:fg.g*fg.a+bg.g*(1-fg.a),b:fg.b*fg.a+bg.b*(1-fg.a),a:1});
  const bgOf=el=>{
    let cur=el,stack=[];
    while(cur&&cur!==document.documentElement.parentNode){
      const s=getComputedStyle(cur);
      const c=parse(s.backgroundColor);
      if(c&&c.a>0)stack.push(c);
      cur=cur.parentElement;
    }
    let base={r:0,g:0,b:0,a:1};
    for(let i=stack.length-1;i>=0;i--)base=blend(stack[i],base);
    return base;
  };
  const ratio=(a,b)=>{const la=L(a),lb=L(b);const hi=Math.max(la,lb),lo=Math.min(la,lb);return (hi+0.05)/(lo+0.05)};
  const probe=sel=>{const el=document.querySelector(sel);if(!el)return null;const s=getComputedStyle(el);const fg=parse(s.color);const bg=bgOf(el);const eff=fg.a<1?blend(fg,bg):fg;return {sel,text:(el.textContent||'').trim().slice(0,40),color:s.color,fontSize:s.fontSize,fontWeight:s.fontWeight,bg:`rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,ratio:+ratio(eff,bg).toFixed(2),visible:el.getBoundingClientRect().width>0};};
  return ['#state-line','.wordmark','#orb-stage','#orb-stage button','#tools-toggle'].map(probe).filter(Boolean);
});
console.log(JSON.stringify(out,null,1));
await browser.close();
