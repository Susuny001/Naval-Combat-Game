import {SIZE,PALETTE,clamp} from "./rules.js";
import {corner} from "./nav.js";
import {BattleCamera,Camera,MAP_MARGIN} from "./helm.js";
import {SeaFx} from "./effects.js";
import {SeaScene} from "./sea3d.js";

const TAU=Math.PI*2, margin=MAP_MARGIN;
const circle=(ctx,x,y,r)=>{ctx.beginPath();ctx.arc(x,y,Math.max(.001,r),0,TAU);};
const line=(ctx,...args)=>{
  ctx.beginPath();ctx.moveTo(args[0],args[1]);for(let i=2;i<args.length;i+=2)ctx.lineTo(args[i],args[i+1]);ctx.stroke();
};
const rng=(seed)=>()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
const names={base:"总基地",camp:"营地",beacon:"潮灯"};

export class Atlas {
  constructor(canvas,{editor=false}={}){
    this.canvas=canvas;this.editor=editor;this.ctx=canvas.getContext("2d",{alpha:!editor});
    this.scene=editor?null:new SeaScene(document.getElementById("sea3d"));this.rasterOn=false;
    this.back=document.createElement("canvas");this.light=document.createElement("canvas");this.fx=new SeaFx();this.texture=new Map();
    this.preference=matchMedia("(prefers-reduced-motion: reduce)");
    this.lowDevice=(navigator.deviceMemory??8)<=4||(navigator.hardwareConcurrency??8)<=4;
    this.spare=false;this.slow=0;this.lite=false;this.carry=0;
    this.pointer=null;this.drag=null;this.route=null;this.plan=null;this.elapse=0;this.camera=editor?new Camera:new BattleCamera;
  }
  reset(){
    this.fx.reset();this.texture.clear();this.drag=null;this.route=null;this.plan=null;this.camera.reset();this.lite=false;this.slow=0;
  }
  get detail(){return this.editor||this.preference.matches||this.spare?0:this.lowDevice||this.lite?1:2;}
  point(u){return this.fx.units.get(u.id)??u;}
  signal(kind,x,y){this.fx.signal(kind,x,y,this.elapse);}
  world(cx,cy,bounded=true){
    const rect=this.canvas.getBoundingClientRect();
    const w=Math.max(1,rect.width),h=Math.max(1,rect.height);
    this.camera.viewport?.(w,h);
    return this.camera.world((cx-rect.left)/w,(cy-rect.top)/h,bounded);
  }
  screen(p,height=0){
    const t=this.camera.transform(this.camera.width,this.camera.height),x=p.rawX??p.x,y=p.rawY??p.y;
    return {x:t.a*x+t.c*y+t.x,y:t.b*x+t.d*y+t.y-t.up*height};
  }
  resize(width,height,detail){
    const ratio=Math.min(detail===2?1.85:1.35,devicePixelRatio||1,1660/width,1320/height);
    const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
    const raster=!this.scene?.ok;
    if(this.canvas.width===w&&this.canvas.height===h&&raster===this.rasterOn)return;
    this.canvas.width=w;this.canvas.height=h;this.rasterOn=raster;
    if(!raster)return;
    this.back.width=this.back.height=this.editor?w:1120;
    this.light.width=w;this.light.height=h;
    this.water();
    const g=this.light.getContext("2d"),base=g.createLinearGradient(w*.2,0,w*.85,h);
    base.addColorStop(0,"#071b2b");base.addColorStop(.45,"#1b4b60");base.addColorStop(1,"#092139");
    g.fillStyle=base;g.fillRect(0,0,w,h);
    const sun=g.createRadialGradient(w*.50,h*.34,3,w*.46,h*.44,Math.max(w,h)*.67);
    sun.addColorStop(0,"#8cd1c64b");sun.addColorStop(.33,"#4a9b9a30");sun.addColorStop(.74,"#132b460c");sun.addColorStop(1,"#020c20a5");
    g.fillStyle=sun;g.fillRect(0,0,w,h);
    const random=rng(5932);
    for(let i=0;i<9000;i++){
      g.fillStyle=i%5?"#04233340":"#c0e6cb35";
      g.fillRect(random()*w,random()*h,.4+random()*1.20,.45+random()*.45);
    }
  }
  setup(c){
    const scale=this.back.width/(SIZE+2*margin);
    c.setTransform(scale,0,0,scale,margin*scale,margin*scale);return scale;
  }
  water(){
    const c=this.back.getContext("2d");this.setup(c);
    const g=c.createLinearGradient(0,0,SIZE,SIZE);g.addColorStop(0,"#153c4e");g.addColorStop(.57,"#1b4960");g.addColorStop(1,"#0e2c41");
    if(this.editor){c.fillStyle="#122d41";c.fillRect(-1,-1,SIZE+2,SIZE+2);c.fillStyle=g;c.fillRect(0,0,SIZE,SIZE);}
    const light=c.createRadialGradient(7,4,1,6,5,10);
    light.addColorStop(0,this.editor?"#4c929178":"#63a6a434");light.addColorStop(1,"#122c3d00");c.fillStyle=light;c.fillRect(0,0,SIZE,SIZE);
    const random=rng(5932);
    c.lineWidth=.019;
    for(let i=0;i<31;i++){
      c.strokeStyle=i%3===0?"#a4d8c628":"#80bdb219";
      const x=i*.69-6,y=i*.45-1.6;
      c.save();c.beginPath();c.rect(0,0,SIZE,SIZE);c.clip();c.beginPath();c.moveTo(-.04,y);
      c.bezierCurveTo(x+.1,y-1.3,x+1.8,y+.34,x+4,y-.2);
      c.bezierCurveTo(x+6.6,y-.9,x+8.3,y-2.6,SIZE+.1,y-3);c.stroke();c.restore();
    }
    for(let i=0;i<2000;i++){
      const x=random()*SIZE,y=random()*SIZE;
      c.fillStyle=i%4===0?"#e1fcdd31":"#061c284e";
      c.fillRect(x,y,.012+random()*.015,.012);
    }
    for(let i=0;i<=SIZE;i++){
      c.strokeStyle=i===0||i===SIZE?(this.editor?"#89b0a97a":"#9ad4c144"):(this.editor?"#99c4be25":"#b5dfd517");
      c.lineWidth=i===0||i===SIZE?.025:.012;
      line(c,i,0,i,SIZE);line(c,0,i,SIZE,i);
    }
    if(!this.editor)return;
    c.font=".145px ui-monospace,monospace";c.textAlign="center";c.textBaseline="middle";c.fillStyle="#a1bdb5";
    for(let i=0;i<SIZE;i++){c.fillText(String.fromCharCode(65+i),i+.5,-.15);c.fillText(String(i+1),-.15,i+.5);}
    c.save();
    c.translate(11.78,1.36);c.strokeStyle="#e0e5c255";c.fillStyle="#e0e5c277";c.lineWidth=.021;
    circle(c,0,0,.37);c.stroke();
    c.beginPath();c.moveTo(0,-.36);c.lineTo(.077,-.055);c.lineTo(.34,0);c.lineTo(.082,.069);c.lineTo(0,.37);c.lineTo(-.08,.073);c.lineTo(-.35,0);c.lineTo(-.08,-.084);c.closePath();c.fill();
    c.fillStyle="#d0dac4";c.font=".16px ui-monospace,monospace";c.fillText("N",0,-.56);c.restore();
  }
  draw(frame,selected=new Set(),focus=0,dt=0){
    if(!frame||!this.canvas.isConnected)return;
    this.carry+=dt;
    if(dt>0&&this.carry<1/62)return;
    const elapsed=Math.min(.08,this.carry);this.carry=0;
    if(dt>0&&!this.lite){this.slow=clamp(this.slow+(dt>.036?1:dt<.025?-.46:0),0,38);if(this.slow>=34)this.lite=true;}
    const rect=this.canvas.getBoundingClientRect(),width=rect.width,height=rect.height;
    if(!width||!height)return;
    const detail=this.detail;this.resize(width,height,detail);const c=this.ctx;
    const n=this.canvas.width,m=this.canvas.height,bn=this.back.width/(SIZE+2*margin),gl=this.scene?.ok;
    this.elapse+=elapsed;
    if(!this.editor)this.fx.snapshot(frame,this.elapse);
    // Update visible poses once; the GPU models and input/highlights share them.
    for(const u of frame.units??[])this.fx.unit(u,selected.has(u.id),this.elapse,elapsed,detail);
    this.fx.prune(this.elapse);
    let s;
    if(this.editor){
      c.setTransform(1,0,0,1,0,0);c.drawImage(this.back,0,0);
      s=n/(SIZE+2*margin);c.setTransform(s,0,0,s,margin*s,margin*s);
    }else{
      this.camera.viewport(width,height);
      const p=this.camera.transform(width,height),rx=n/width,ry=m/height;
      const t={a:p.a*rx,b:p.b*ry,c:p.c*rx,d:p.d*ry,x:p.x*rx,y:p.y*ry,s:p.s*rx};
      c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,n,m);
      if(gl)this.scene.draw(frame,this.camera,this.fx.units,this.elapse,width,height,detail);
      else{
        c.drawImage(this.light,0,0);
        c.setTransform(t.a/bn,t.b/bn,t.c/bn,t.d/bn,t.x-(t.a+t.c)*margin,t.y-(t.b+t.d)*margin);
        c.drawImage(this.back,0,0);
      }
      c.setTransform(t.a,t.b,t.c,t.d,t.x,t.y);
      s=t.s;
      if(!gl)this.fx.water(c,this.elapse,detail);
    }
    for(const p of frame.sites){
      if(gl)this.markSite(p,focus===p.id);
      else this.drawSite(p,focus===p.id);
      if(this.editor){
        c.font=".225px system-ui,sans-serif";c.textAlign="center";c.textBaseline="middle";c.fillStyle="#e5e9cb";
        c.fillText(names[p.kind],p.x,p.y+(p.y>11?-.59:.67));
      }
    }
    for(const j of frame.projectiles??[]){
      const t=clamp((frame.time-j.start)/(j.end-j.start),0,1),x=j.x+(j.tx-j.x)*t,y=j.y+(j.ty-j.y)*t;
      const dx=j.tx-j.x,dy=j.ty-j.y,h=Math.atan2(dy,dx);
      if(detail){
        c.strokeStyle=PALETTE[j.team]+"63";c.lineWidth=.14;
        line(c,j.x+(x-j.x)*.68,j.y+(y-j.y)*.68,x,y);
      }
      c.strokeStyle="#b4faf2";c.lineWidth=.037;
      line(c,j.x+(x-j.x)*.75,j.y+(y-j.y)*.75,x,y);
      c.fillStyle="#f8ffdc";c.beginPath();c.ellipse(x,y,.14,.061,h,0,TAU);c.fill();
    }
    for(const u of frame.units??[]){
      const q=this.fx.units.get(u.id);
      if(gl)this.markVessel(u,q,selected.has(u.id),s,width,detail);
      else this.drawUnit(u,q,selected.has(u.id),s,width,detail);
    }
    if(!this.editor)this.fx.draw(c,this.elapse,detail);
    if(this.plan)this.drawPlan(this.plan);
    if(this.route){
      const {x,y,until}=this.route,t=clamp((until-this.elapse)*2,0,1);
      if(t>0){
        c.strokeStyle="#a8ffe2";c.globalAlpha=t;c.lineWidth=.03;circle(c,x,y,.11+(1-t)*.34);c.stroke();c.globalAlpha=1;
      }else this.route=null;
    }
    if(this.pointer&&this.editor){
      const x=Math.floor(this.pointer.x),y=Math.floor(this.pointer.y);
      c.strokeStyle="#92f8cc";c.lineWidth=.032;c.strokeRect(x+.03,y+.03,.94,.94);
    }
    if(this.drag){
      c.fillStyle="#76ecc831";c.strokeStyle="#a8ffe2";c.lineWidth=.025;c.beginPath();
      this.drag.forEach((p,i)=>{if(i)c.lineTo(p.x,p.y);else c.moveTo(p.x,p.y);});c.closePath();c.fill();c.stroke();
    }
  }
  markSite(p,focus){
    const c=this.ctx,r=p.radius,color=PALETTE[p.owner]??PALETTE[0];
    c.save();c.translate(p.x,p.y);
    if(p.block){c.strokeStyle=color+"69";c.lineWidth=.017;c.setLineDash([.075,.065]);circle(c,0,0,p.block);c.stroke();c.setLineDash([]);}
    if(focus){
      c.strokeStyle="#fee7ac";c.lineWidth=.027;circle(c,0,0,r+.10);c.stroke();
    }
    for(let team=1;team<=2;team++){
      const progress=p.progress?.[team]??0;if(!progress||!p.duration)continue;
      c.strokeStyle=PALETTE[team];c.lineWidth=.060;c.lineCap="round";
      c.beginPath();c.arc(0,0,r+.16+(team-1)*.10,-Math.PI/2,-Math.PI/2+TAU*clamp(progress/p.duration,0,1));c.stroke();
    }
    if(p.choice){
      const y=-r-.19;poly(c,[[0,y-.08],[.078,y],[0,y+.08],[-.078,y]]);c.fillStyle="#f6e6ad";c.fill();
    }
    if(p.kind!=="base"&&p.owner&&p.maxHp&&p.hp<p.maxHp){
      c.fillStyle="#071e29";c.fillRect(-r*.70,r+.15,r*1.40,.060);c.fillStyle=color;
      c.fillRect(-r*.70,r+.15,r*1.40*clamp(p.hp/p.maxHp,0,1),.049);
    }
    c.restore();
  }
  markVessel(u,q,selected,s,css,detail){
    if(!q)return;
    const col=PALETTE[u.team],c=this.ctx,b=Math.max(.144,5.7/(s/(this.canvas.width/css)));
    c.save();c.translate(q.x,q.y);
    if(selected){
      const p=detail?Math.max(0,1-(this.elapse-q.pickAt)/.30):0,bound=b*(2.30+p*.65);
      c.strokeStyle=col+"6e";c.lineWidth=.021;circle(c,0,0,bound);c.stroke();
      c.strokeStyle="#d7ffeb";c.lineWidth=.038;c.lineCap="round";
      for(let i=0;i<4;i++){const a=TAU*i/4+.24;c.beginPath();c.arc(0,0,bound,a,a+.38);c.stroke();}
    }
    if(selected||u.hp<u.maxHp){
      const f=clamp(u.hp/u.maxHp,0,1),ghost=clamp(q.hpGhost/u.maxHp,0,1);
      const view=this.camera.yaw,dx=Math.cos(view),dz=-Math.sin(view),below=.26;
      c.translate(Math.sin(view)*below,Math.cos(view)*below);c.rotate(Math.atan2(dz,dx));
      c.fillStyle="#061b27";c.fillRect(-b*1.02,b*.7,b*2.04,.054);
      if(detail&&ghost>f){c.fillStyle="#ffc18f";c.fillRect(-b*1.02,b*.7,b*2.04*ghost,.044);}
      c.fillStyle=f<.31?"#fcc18e":col;c.fillRect(-b*1.02,b*.7,b*2.04*f,.042);
    }
    c.restore();
  }
  drawPlan(plan){
    const c=this.ctx,accent=plan.kind==="attack"?"#ffbda3":plan.kind==="capture"?"#ffe5a6":"#a1fff0";
    c.save();c.lineWidth=.034/Math.sqrt(this.camera.zoom);c.strokeStyle=accent;
    if(plan.from){
      const {x,y}=plan.from;
      c.setLineDash([.16,.075]);if(this.detail)c.lineDashOffset=-this.elapse*.48;c.globalAlpha=.81;
      line(c,x,y,plan.x,plan.y);
      c.setLineDash([]);c.globalAlpha=1;
      const dx=plan.x-x,dy=plan.y-y,d=Math.max(.001,Math.hypot(dx,dy));
      if(d>.45){
        const a=Math.atan2(dy,dx);c.save();c.translate(x+dx*.67,y+dy*.67);c.rotate(a);
        line(c,-.11,-.089,0,0,-.11,.089);c.restore();
      }
    }
    const r=Math.max(.21,plan.r||0)+.16;
    c.strokeStyle=accent;c.globalAlpha=.96;circle(c,plan.x,plan.y,r);c.stroke();
    c.globalAlpha=.34;circle(c,plan.x,plan.y,r+.13);c.stroke();
    c.globalAlpha=1;
    for(let k=0;k<4;k++){const a=k*TAU/4;line(c,plan.x+Math.cos(a)*(r-.075),plan.y+Math.sin(a)*(r-.075),
      plan.x+Math.cos(a)*(r+.12),plan.y+Math.sin(a)*(r+.12));}
    c.restore();
  }
  drawSite(p,focus){
    const c=this.ctx,r=p.radius, color=PALETTE[p.owner]??PALETTE[0];
    c.save();
    if(p.kind==="base"){
      const q=corner(p),dx=q.x===0?1:-1,dy=q.y===0?1:-1;
      const shape=(l)=>{
        c.beginPath();c.moveTo(q.x,q.y);c.lineTo(q.x+dx*l,q.y);c.lineTo(q.x,q.y+dy*l);c.closePath();
      };
      shape(p.leg+.12);c.fillStyle="#073042";c.fill();c.strokeStyle="#79d6ce52";c.lineWidth=.085;c.stroke();
      shape(p.leg+.03);c.fillStyle="#1e4e50";c.fill();
      shape(p.leg);c.fillStyle=p.owner===1?"#365f5e":"#765452";c.fill();c.strokeStyle=color;c.lineWidth=.036;c.stroke();
      c.save();c.clip();
      for(let j=.19;j<p.leg;j+=.15){
        c.strokeStyle=color+"38";c.lineWidth=.019;line(c,q.x+dx*j,q.y,q.x,q.y+dy*j);
      }
      c.restore();
      c.translate(p.x,p.y);c.fillStyle=color+"28";
      circle(c,0,0,.54);c.fill();
      if(!this.editor)this.structure(.70,color,true);
      else{
        c.fillStyle=color;c.strokeStyle="#e2f0d4";c.lineWidth=.018;
        poly(c,[[0,-.16],[.14,0],[0,.16],[-.14,0]]);c.fill();c.stroke();
      }
      c.restore();return;
    }
    if(p.block){
      circle(c,p.x,p.y,p.block);c.fillStyle=color+"10";c.fill();c.strokeStyle=color+"68";c.lineWidth=.018;c.setLineDash([.075,.075]);c.stroke();c.setLineDash([]);
    }
    const shells=p.kind==="beacon"?3:2;
    for(let j=shells;j>=1;j--){
      circle(c,p.x,p.y,r+j*.075);c.fillStyle=j===1?"#38948749":"#6aa7a810";c.fill();c.lineWidth=.017;
      c.strokeStyle=j===1?"#83c9b77a":"#88d5c331";c.stroke();
    }
    if(!this.editor){
      const reef=(size,ox=0,oy=0)=>{
        c.beginPath();
        for(let i=0;i<32;i++){
          const a=TAU*i/32,k=.98+.06*Math.cos(a*3+p.id)+.055*Math.sin(a*5-p.id*.7);
          const x=p.x+ox+Math.cos(a)*size*k,y=p.y+oy+Math.sin(a)*size*k;
          if(i)c.lineTo(x,y);else c.moveTo(x,y);
        }
        c.closePath();
      };
      reef(r*1.015,.066,.084);c.fillStyle="#143c46b8";c.fill();
      reef(r);c.fillStyle="#b2a574";c.fill();c.lineWidth=.028;c.strokeStyle="#d3cf9f";c.stroke();
      reef(r*.86);c.fillStyle=p.owner===1?"#466c56":p.owner===2?"#7d614c":"#637354";c.fill();
      reef(r*.68,-.027,-.035);c.fillStyle=p.owner===1?"#609667":p.owner===2?"#ad8057":"#87956b";c.fill();
      this.coast(p,r*.79);
      if(focus){reef(r*1.14);c.strokeStyle="#f8edb7";c.lineWidth=.040;c.stroke();}
    }else{
      circle(c,p.x,p.y,r);
      const shade=c.createLinearGradient(p.x-r,p.y-r,p.x+r,p.y+r);
      shade.addColorStop(0,p.owner===1?"#8dd9bd":p.owner===2?"#dd987e":"#c7ba94");
      shade.addColorStop(1,p.owner===1?"#487b69":p.owner===2?"#86594d":"#667a68");
      c.fillStyle=shade;c.fill();c.strokeStyle=focus?"#f8edb7":color;c.lineWidth=focus?.052:.021;c.stroke();
      this.coast(p,r);
    }
    c.translate(p.x,p.y);
    if(p.kind==="beacon"){
      if(this.detail){
        const turn=this.elapse*(p.owner?.71:.29)+p.id*1.4;
        c.save();c.rotate(turn);
        const cast=c.createLinearGradient(0,0,1.25,0);
        cast.addColorStop(0,p.owner?color+"72":"#ffeab34b");cast.addColorStop(1,"#ffeab300");
        c.fillStyle=cast;poly(c,[[0,-.034],[1.28,-.22],[1.28,.22],[0,.034]]);c.fill();c.restore();
      }
      if(!this.editor){this.lighthouse(p.owner?color:"#ffe3a2");}
      else {
      c.fillStyle="#1b3440";c.strokeStyle="#f3e0b1";c.lineWidth=.023;
      poly(c,[[-.16,.21],[-.112,-.15],[.115,-.15],[.16,.21]]);c.fill();c.stroke();
      c.fillStyle="#4e726d";poly(c,[[.026,-.16],[.115,-.15],[.16,.21],[.042,.143]]);c.fill();
      c.fillStyle=p.owner?color:"#f9dea1";c.fillRect(-.13,-.20,.26,.10);
      c.fillStyle="#fff4c1";c.fillRect(-.025,-.197,.062,.08);
      c.strokeStyle=color;c.lineWidth=.02;line(c,0,-.28,0,-.37);line(c,-.15,-.255,-.215,-.305);line(c,.15,-.255,.215,-.305);
      }
    }else if(!this.editor){
      this.structure(.40,p.owner?color:"#d6dbb2",p.role==="guard");
    }else{
      c.fillStyle="#284e49";circle(c,0,0,.235);c.fill();c.strokeStyle="#e9e6c5";c.lineWidth=.022;circle(c,0,0,.205);c.stroke();
      c.strokeStyle="#edf1d2";
      if(p.role==="guard"&&p.owner){
        poly(c,[[0,-.13],[.11,-.08],[.085,.055],[0,.13],[-.085,.055],[-.11,-.08]]);c.stroke();
      }else if(p.role==="assault"&&p.owner){
        line(c,0,-.132,0,.132);line(c,-.127,0,.127,0);circle(c,0,0,.088);c.stroke();
      }else{
        line(c,-.045,.1,-.045,-.115,.094,-.072,-.045,-.035);
      }
    }
    for(let team=1;team<=2;team++){
      const current=p.progress?.[team]??0;
      if(current>0&&p.duration){
        c.strokeStyle=PALETTE[team];c.lineWidth=.065;c.lineCap="round";
        c.beginPath();c.arc(0,0,r+.095+(team-1)*.095,-Math.PI/2,-Math.PI/2+TAU*clamp(current/p.duration,0,1));c.stroke();
      }
    }
    if(p.choice){
      const y=-r-.17;poly(c,[[0,y-.075],[.078,y],[0,y+.075],[-.078,y]]);c.fillStyle="#f1dfae";c.fill();
    }
    if(p.owner&&p.hp<p.maxHp&&p.maxHp){
      c.fillStyle="#0e2532";c.fillRect(-r*.7,r+.10,r*1.4,.047);c.fillStyle=color;c.fillRect(-r*.7,r+.10,r*1.4*clamp(p.hp/p.maxHp,0,1),.047);
    }
    c.restore();
  }
  lighthouse(color){
    const c=this.ctx;
    c.fillStyle="#143341ab";c.beginPath();c.ellipse(.14,.19,.30,.17,.48,0,TAU);c.fill();
    circle(c,0,0,.245);c.fillStyle="#28464b";c.fill();c.strokeStyle="#bbd6b2";c.lineWidth=.026;c.stroke();
    c.fillStyle="#a2a88a";
    poly(c,[[-.16,.13],[.16,.14],[-.08,-.42],[-.30,-.42]]);c.fill();
    c.fillStyle="#5b7e79";
    poly(c,[[.16,.14],[.2,-.08],[-.08,-.54],[-.083,-.42]]);c.fill();
    c.fillStyle="#edf0b9";
    poly(c,[[-.19,-.002],[.104,.017],[.07,-.077],[-.226,-.11]]);c.fill();
    poly(c,[[-.247,-.24],[.004,-.23],[-.032,-.31],[-.27,-.32]]);c.fill();
    circle(c,-.186,-.444,.143);c.fillStyle="#213d4b";c.fill();c.strokeStyle=color;c.stroke();
    circle(c,-.204,-.466,.093);c.fillStyle=color;c.fill();
    c.fillStyle="#f4facc";circle(c,-.222,-.485,.044);c.fill();
  }
  structure(r,color,tower=false){
    // Lit roof, oblique sides and cast shadow. Buildings are decorative and never block beyond the rules.
    const c=this.ctx,top=tower?-.24:-.155,side=r*.62;
    const plate=(x,y,w,h)=>poly(c,[[x-w,y-h*.81],[x+w*.82,y-h],[x+w,y+h*.80],[x-w*.82,y+h]]);
    c.fillStyle="#112d3589";plate(.10,.17,r*1.08,r*.81);c.fill();
    c.fillStyle="#718e79";plate(0,.07,r,r*.82);c.fill();c.strokeStyle="#c5d3aaba";c.lineWidth=.024;c.stroke();
    c.fillStyle="#142c3b";
    poly(c,[[-side,top-side],[side,top-side],[side,.19],[-side,.17]]);c.fill();
    c.fillStyle="#36525b";
    poly(c,[[side,top-side],[side,top+side],[side+.105,.23],[side+.105,-.05]]);c.fill();
    c.fillStyle="#5e7777";
    poly(c,[[-side,top+side],[side,top+side],[side+.105,.23],[-side+.105,.25]]);c.fill();
    c.fillStyle="#263d45";plate(0,top,side,side*.84);c.fill();c.strokeStyle=color;c.lineWidth=.029;c.stroke();
    c.fillStyle=color;plate(-.014,top-.012,side*.36,side*.28);c.globalAlpha=.86;c.fill();c.globalAlpha=1;
    if(tower){c.strokeStyle=color;c.lineWidth=.022;line(c,-.032,top-.069,-.14,top-.26);circle(c,-.14,top-.26,.037);c.fill();}
  }
  coast(p,r){
    const c=this.ctx;let stamp=this.texture.get(p.id);
    if(!stamp){
      stamp=document.createElement("canvas");stamp.width=stamp.height=128;
      const g=stamp.getContext("2d"),random=rng(41437+p.id*323);
      g.translate(64,64);g.beginPath();g.arc(0,0,62,0,TAU);g.clip();
      for(let i=0;i<125;i++){
        const a=random()*TAU,l=Math.sqrt(random())*62,wide=1.5+random()*5.4;
        g.fillStyle=i%3?"#153b3b55":"#ffecc07c";
        g.fillRect(Math.cos(a)*l,Math.sin(a)*l,wide,1.1+random()*1.8);
      }
      // Asymmetric breakwater contours; true interactive borders remain the original circles.
      g.strokeStyle="#173f4582";g.lineWidth=2.2;
      for(let i=0;i<3;i++){
        g.beginPath();g.ellipse(-5,-4,47+i*4,31+i*6,.54,-.15,Math.PI*1.44);g.stroke();
      }
      g.strokeStyle="#fff2be82";g.lineWidth=1.1;
      g.beginPath();g.ellipse(-3,-5,52,42,.46,3.14,5.18);g.stroke();
      this.texture.set(p.id,stamp);
    }
    c.drawImage(stamp,p.x-r,p.y-r,r*2,r*2);
  }
  drawUnit(u,q,selected,s,css,detail){
    const c=this.ctx,col=PALETTE[u.team],density=this.canvas.width/css;
    const b=Math.max(.15,5.3/(s/density));
    this.fx.wake(c,q,u,b,this.elapse,detail);
    c.save();c.translate(q.x,q.y);
    const hit=Math.max(0,1-(this.elapse-q.hurtAt)/.29);
    if(selected){
      const pop=detail?Math.max(0,1-(this.elapse-q.pickAt)/.28):0,r=b*(2.45+pop*.62);
      circle(c,0,0,r);c.fillStyle=col+"33";c.fill();c.strokeStyle=col+"88";c.lineWidth=.019;c.stroke();
      c.strokeStyle="#d9ffe7";c.lineWidth=.040;c.lineCap="round";
      for(let i=0;i<4;i++){const a=TAU*i/4+.25;c.beginPath();c.arc(0,0,r,a,a+.48);c.stroke();}
    }
    c.rotate(q.a);
    c.fillStyle="#c3f2e437";
    poly(c,[[0,-b*.73],[-b*2.6,-b*.96],[-b*2.05,0],[-b*2.6,b*.96],[0,b*.73]]);c.fill();
    const body=u.kind==="fast"?[[b*1.94,0],[-b,.89*b],[-b*.64,0],[-b,-.89*b]]:
      u.kind==="cannon"?[[1.52*b,0],[.67*b,.95*b],[-.97*b,.87*b],[-1.18*b,.43*b],[-1.18*b,-.43*b],[-.97*b,-.87*b],[.67*b,-.95*b]]:
      [[b*1.63,0],[.27*b,.76*b],[-b,.67*b],[-1.12*b,0],[-b,-.67*b],[.27*b,-.76*b]];
    c.translate(-.038,.041);poly(c,body);c.fillStyle="#061520c9";c.fill();c.translate(.038,-.041);
    poly(c,body);c.fillStyle=hit>.34?"#ffd7a7":col;c.fill();
    c.strokeStyle="#061e29";c.lineWidth=.022;c.stroke();
    c.save();poly(c,body);c.clip();c.fillStyle="#193f4d4f";c.fillRect(-b*2,0,b*4,b*1.2);c.restore();
    c.fillStyle="#1c3f4b";
    poly(c,[[-.69*b,-.36*b],[.35*b,-.33*b],[.64*b,0],[.35*b,.33*b],[-.69*b,.36*b]]);c.fill();
    c.fillStyle="#d3f4df";c.fillRect(.29*b,-.21*b,.18*b,.34*b);
    if(u.kind==="cannon"){
      c.strokeStyle="#f3f3cf";c.lineWidth=.021;
      line(c,-b*.12,-b*.52,b*.75,-b*.52);line(c,-b*.12,b*.52,b*.75,b*.52);
    }
    c.rotate(-q.a);
    if(u.hp<u.maxHp||selected){
      const f=clamp(u.hp/u.maxHp,0,1),ghost=clamp(q.hpGhost/u.maxHp,0,1);
      c.fillStyle="#091828";c.fillRect(-b*1.28,b*1.58,b*2.56,.057);
      if(detail&&ghost>f){c.fillStyle="#ffb384";c.fillRect(-b*1.28,b*1.58,b*2.56*ghost,.043);}
      c.fillStyle=f<.3?"#ffc3a5":col;c.fillRect(-b*1.28,b*1.58,b*2.56*f,.043);
    }
    c.restore();
  }
}

function poly(c,points){c.beginPath();c.moveTo(...points[0]);for(const q of points.slice(1))c.lineTo(...q);c.closePath();}
