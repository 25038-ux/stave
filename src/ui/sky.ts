import {earth} from "./earth";
// Orthographic sphere. Project each latitude with a single rotation per frame.
// Glyph textures are baked once, with no fonts or GPU assets to download.
export interface HeroRectLike { top:number; bottom:number; left:number; right:number; width:number; height:number }
/**
 * Pass 328: the open Tools sheet is a fixed, opaque, viewport-anchored
 * panel. When its rectangle overlaps the hero canvas the globe/orb are
 * fully covered, so drawing them is pure waste (measured live: 24 frames
 * in 1.2s behind the sheet at 1280px and 390px). This replaces the old
 * reliance on the CSS park rule alone, whose :focus-within guard kept the
 * sheet rendered (correctly, to never drop focus) but also kept the tick
 * painting unseen frames. Coverage is geometric, not focus-based: a short
 * panel on a tall viewport that does not reach the canvas must not freeze
 * a still-visible globe. Unknown geometry fails covered for an open panel,
 * since the sheet is opaque by construction.
 */
export function toolsOpenCoversHero(open:boolean, panel:HeroRectLike|null|undefined, hero:HeroRectLike|null|undefined):boolean{
  if(!open) return false;
  if(!panel || !hero || !panel.width || !hero.width) return true;
  return panel.bottom>hero.top && panel.top<hero.bottom && panel.right>hero.left && panel.left<hero.right;
}
export function sky(level:()=>number, listening:()=>boolean){
  const world=document.querySelector<HTMLCanvasElement>("#earth")!;
  const orb=document.querySelector<HTMLCanvasElement>("#orb")!;
  const button=document.querySelector<HTMLButtonElement>("#motion-toggle")!;
  const toolsDisclosure=document.querySelector<HTMLDetailsElement>("#tools-disclosure");
  const toolsPanel=document.querySelector<HTMLElement>("#tools-panel");
  // Layout rects are cached: they only change when the sheet opens/closes,
  // focus moves or the viewport changes. The tick still reads `open` live.
  let panelRect:HeroRectLike|null|undefined=null,heroRect:HeroRectLike|null|undefined=null,rectsOpen:boolean|null=null;
  function refreshRects(){
    panelRect=toolsPanel?.getBoundingClientRect();
    heroRect=world.getBoundingClientRect();
    rectsOpen=toolsDisclosure?.open===true;
  }
  function coveredByTools():boolean{
    const open=toolsDisclosure?.open===true;
    if(open!==rectsOpen) refreshRects();
    return toolsOpenCoversHero(open,panelRect,heroRect);
  }
  refreshRects();
  const c=world.getContext("2d"),o=orb.getContext("2d");
  if(!c || !o) return;
  const tau=2*Math.PI;
  const atlas=document.createElement("canvas");atlas.width=240;atlas.height=90;
  const g=atlas.getContext("2d")!;
  g.textAlign="center";g.font="bold 25px Consolas,monospace";
  ["#eeebff","#b399ff","#85ddff"].forEach((color,k)=>{
    g.fillStyle=color;
    for(let i=0;i<10;i++)g.fillText(String(i),12+24*i,24+30*k);
  });
  const points:number[][]=[];
  let seed=731;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  earth.forEach((row,j)=>{
    const phi=((j+.5)/earth.length-.5)*Math.PI, r=Math.cos(phi);
    for(let i=0;i<row.length;i++){
      const a=((i+.5)/row.length-.5)*tau;
      const land=row[i]==="1";
      if(!land && random()<.51)continue;
      points.push([r*Math.sin(a),-Math.sin(phi),r*Math.cos(a),land?1:0,Math.floor(random()*10),random()]);
    }
  });
  const stars=Array.from({length:255},()=>[random()*640,random()*500,random()]);
  // Static art is baked once into offscreen canvases: per-frame radial and
  // linear gradients plus 255 twinkling star rects were most of the hero's
  // paint cost. Only the globe rotation, the twinkle subset and the orb rings
  // animate on the main canvases.
  function bake(w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void):HTMLCanvasElement{
    const cv=document.createElement("canvas");cv.width=w;cv.height=h;
    const ctx=cv.getContext("2d");
    if(ctx) paint(ctx as CanvasRenderingContext2D);
    return cv;
  }
  function bakeGlow(color:string):HTMLCanvasElement{
    return bake(128,128,ctx=>{
      const v=ctx.createRadialGradient(64,64,0,64,64,64);
      v.addColorStop(0,color);v.addColorStop(1,"transparent");
      ctx.fillStyle=v;ctx.fillRect(0,0,128,128);
    });
  }
  const glowViolet=bakeGlow("#5430cc85"),glowBlue=bakeGlow("#2960ae61"),glowDot=bakeGlow("#a584ff"),glowOrb=bakeGlow("#7950ffbf");
  const starSprite=bake(1280,1000,ctx=>{
    ctx.fillStyle="#c8c3ff";
    for(const [x,y,s] of stars){ctx.globalAlpha=s*.49;ctx.fillRect(x*2,y*2,s*3.6,s*3.6)}
    ctx.globalAlpha=1;
  });
  const twinklers=stars.filter((_,i)=>i%9===0);
  const R=188;
  const discSprite=bake(800,800,ctx=>{
    const disc=ctx.createRadialGradient(400-128,400-176,20,400,400,376);
    disc.addColorStop(0,"#171538");disc.addColorStop(.72,"#0b0a20");disc.addColorStop(.93,"#17103d");disc.addColorStop(1,"#553bb0");
    ctx.fillStyle=disc;ctx.beginPath();ctx.arc(400,400,376,0,tau);ctx.fill();
  });
  const coreSprite=bake(192,192,ctx=>{
    const core=ctx.createRadialGradient(78,80,2,96,96,96);
    core.addColorStop(0,"#160d39");core.addColorStop(.65,"#4825a6");core.addColorStop(1,"#9b7eff");
    ctx.fillStyle=core;ctx.beginPath();ctx.arc(96,96,96,0,tau);ctx.fill();
  });
  const edgeGrad=(()=>{const e=c!.createLinearGradient(-160,-130,135,159);e.addColorStop(0,"#abefff");e.addColorStop(.45,"#8a7aff55");e.addColorStop(1,"#b48bff");return e})();
  const rimGrad=(()=>{const r=o!.createLinearGradient(-34,21,32,-20);r.addColorStop(0,"#79eaff");r.addColorStop(.45,"#e8caff");r.addColorStop(1,"#a35cff");return r})();
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  let paused=reduced.matches,visible=true,frame=0,last=0,clock=0,power=0;
  function draw(t:number){
    const w=c!,p=o!;
    w.setTransform(2,0,0,2,0,0);w.clearRect(0,0,640,500);
    w.drawImage(starSprite,0,0,640,500);
    w.fillStyle="#c8c3ff";
    for(const [x,y,s] of twinklers){w.globalAlpha=s*(.49+.27*Math.sin(t*.9+x));w.fillRect(x,y,s*1.8,s*1.8)}
    w.globalAlpha=1;
    w.translate(320,250);
    w.drawImage(glowViolet,47-256,1-256,512,512);
    w.drawImage(glowBlue,-105-174,78-174,348,348);
    const angle=t*.108-.32, ca=Math.cos(angle),sa=Math.sin(angle);
    const axis=-.25;
    function orbit(front:boolean) {
      w.save();w.rotate(-.355);
      for(let i=0;i<2;i++){
        const a=front?0:Math.PI, end=a+Math.PI;
        const rad=266+i*17;
        w.beginPath();w.ellipse(0,0,rad,57+i*11,0,a,end);
        w.strokeStyle=i?"#8974ff43":"#ccb6ff88";w.lineWidth=i?.65:.85;w.stroke();
        const theta=(t*(.39+i*.17)+.91+i*3.8)%tau;
        if((theta<Math.PI)===front){
          const x=Math.cos(theta)*rad,y=Math.sin(theta)*(57+i*11);
          w.drawImage(glowDot,x-15,y-15,30,30);w.fillStyle="#fff";w.beginPath();w.arc(x,y,2.25,0,tau);w.fill()
        }
      }w.restore()
    }
    orbit(false);
    w.drawImage(discSprite,-R,-R,2*R,2*R);
    w.save();w.rotate(axis);
    for(let pi=0;pi<points.length;pi++){
      const pt=points[pi],x=pt[0],y=pt[1],z=pt[2],land=pt[3],digit=pt[4],s=pt[5];
      const depth=z*ca-x*sa;if(depth<.03)continue;
      const xx=(x*ca+z*sa)*R,yy=y*R;
      if(!land){w.globalAlpha=.12+depth*.26;w.fillStyle="#9d8cfd";w.fillRect(xx,yy,1.1,1.1);continue}
      const size=4.5+depth*3.6;
      w.globalAlpha=Math.min(1,(.32+.68*depth)*(.62+s*.62)+.12);
      const shade=xx+.4*yy<-57 ? 2 : (s>.35 && xx<77 ? 0:1);
      w.drawImage(atlas,digit*24,shade*30,24,30,xx-size*.4,yy-size*.5,size*.8,size);
    }
    w.restore();
    w.beginPath();w.arc(0,0,R,0,tau);
    w.strokeStyle=edgeGrad;w.lineWidth=1.1;w.stroke();
    orbit(true);
    p.setTransform(2,0,0,2,120,120);p.clearRect(-60,-60,120,120);
    const force=paused?0:power;
    const radius=32+force*10+Math.sin(t*1.9)*1.3;
    p.drawImage(glowOrb,-59,-59,118,118);
    p.drawImage(coreSprite,-radius,-radius,2*radius,2*radius);
    p.strokeStyle=rimGrad;
    const amp=3+force*6;
    for(let j=0;j<15;j++){
      p.beginPath();
      for(let i=0;i<=48;i++){
        const a=i*tau/48;
        const rr=radius+amp*Math.sin(a*3+t*2+j*.23)+2.7*Math.cos(5*a-t*2+j*.4)+.41*j;
        p.lineTo(rr*Math.cos(a),rr*Math.sin(a));
      }
      p.globalAlpha=.31+.25*Math.sin(j*.45+t);p.lineWidth=.92;p.stroke();
    }
    p.globalAlpha=1;
  }
  function tick(ms:number){
    if(!visible||document.hidden||paused||coveredByTools())return;
    frame=requestAnimationFrame(tick);
    const dt=ms-last;if(dt<1000/(listening()?46:27))return;
    clock+=Math.min(.085,dt/1000);last=ms;
    power+=(level()-power)*.46;draw(clock);
  }
  function sync(){
    cancelAnimationFrame(frame);
    refreshRects();
    button.textContent=paused?"Resume motion":"Pause motion";
    if(visible&&!document.hidden&&!coveredByTools()){draw(clock);if(!paused)frame=requestAnimationFrame(tick)}
  }
  button.onclick=()=>{paused=!paused;sync()};
  reduced.onchange=()=>{paused=reduced.matches;sync()};
  document.addEventListener("visibilitychange",sync);
  // Re-sync when coverage can change: Tools toggled (click, keyboard,
  // voice, or a shortcut/jump-link reveal), focus moved, or the viewport
  // resized. sync() redraws exactly once when uncovered and schedules
  // nothing while covered, so a still-visible globe never freezes and a
  // covered one never paints. tick() also re-checks live coverage, so a
  // frame queued just before the sheet opened draws nothing.
  toolsDisclosure?.addEventListener("toggle",()=>sync());
  document.addEventListener("focusin",sync);
  addEventListener("resize",sync);
  addEventListener("scroll",()=>refreshRects(),{passive:true});
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync()}).observe(world.parentElement!);
  sync();
}
