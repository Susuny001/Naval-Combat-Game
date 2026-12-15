import {SIZE,PALETTE,clamp} from "./rules.js";
import {corner} from "./nav.js";

const TAU=Math.PI*2, margin=.31;
const circle=(ctx,x,y,r)=>{ctx.beginPath();ctx.arc(x,y,Math.max(.001,r),0,TAU);};
const line=(ctx,...args)=>{
  ctx.beginPath();ctx.moveTo(args[0],args[1]);for(let i=2;i<args.length;i+=2)ctx.lineTo(args[i],args[i+1]);ctx.stroke();
};
const rng=(seed)=>()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
const names={base:"总基地",camp:"营地",beacon:"潮灯"};

export class Atlas {
  constructor(canvas,{editor=false}={}){
    this.canvas=canvas;this.ctx=canvas.getContext("2d",{alpha:false});this.editor=editor;
    this.back=document.createElement("canvas");this.seen=new Map();this.pos=new Map();
    this.reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.pointer=null;this.drag=null;this.route=null;this.elapse=0;
  }
  reset(){
    this.seen.clear();this.pos.clear();this.drag=null;this.route=null;
  }
  world(cx,cy){
    const rect=this.canvas.getBoundingClientRect();
    const u=(SIZE+margin*2)/rect.width;
    return {x:clamp((cx-rect.left)*u-margin,0,SIZE-.000001),y:clamp((cy-rect.top)*u-margin,0,SIZE-.000001)};
  }
  resize(){
    const rect=this.canvas.getBoundingClientRect();
    const size=Math.max(1,Math.round(rect.width*Math.min(2.2,devicePixelRatio||1)));
    if(this.canvas.width===size&&this.canvas.height===size&&this.back.width===size)return;
    this.back.width=this.canvas.width=size;this.back.height=this.canvas.height=size;
    this.water();
  }
  setup(c){
    const scale=this.canvas.width/(SIZE+2*margin);
    c.setTransform(scale,0,0,scale,margin*scale,margin*scale);return scale;
  }
  water(){
    const c=this.back.getContext("2d");this.setup(c);
    const g=c.createLinearGradient(0,0,SIZE,SIZE);g.addColorStop(0,"#173c49");g.addColorStop(.53,"#1a4a55");g.addColorStop(1,"#0b2636");
    c.fillStyle="#122e3d";c.fillRect(-1,-1,SIZE+2,SIZE+2);
    c.fillStyle=g;c.fillRect(0,0,SIZE,SIZE);
    const light=c.createRadialGradient(7,4,1,6,5,10);
    light.addColorStop(0,"#4a8c87a2");light.addColorStop(1,"#122c3d00");c.fillStyle=light;c.fillRect(0,0,SIZE,SIZE);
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
      c.strokeStyle=i===0||i===SIZE?"#89b0a97a":"#99c4be25";
      c.lineWidth=i===0||i===SIZE?.025:.012;
      line(c,i,0,i,SIZE);line(c,0,i,SIZE,i);
    }
    c.font=".145px ui-monospace,monospace";c.textAlign="center";c.textBaseline="middle";c.fillStyle="#a1bdb5";
    for(let i=0;i<SIZE;i++){c.fillText(String.fromCharCode(65+i),i+.5,-.15);c.fillText(String(i+1),-.15,i+.5);}
    c.save();
    c.translate(11.78,1.36);c.strokeStyle="#e0e5c255";c.fillStyle="#e0e5c277";c.lineWidth=.021;
    circle(c,0,0,.37);c.stroke();
    c.beginPath();c.moveTo(0,-.36);c.lineTo(.077,-.055);c.lineTo(.34,0);c.lineTo(.082,.069);c.lineTo(0,.37);c.lineTo(-.08,.073);c.lineTo(-.35,0);c.lineTo(-.08,-.084);c.closePath();c.fill();
    c.fillStyle="#d0dac4";c.font=".16px ui-monospace,monospace";c.fillText("N",0,-.56);c.restore();
  }
  draw(frame,selected=new Set(),focus=0,dt=0){
    if(!frame||!this.canvas.isConnected||!this.canvas.getBoundingClientRect().width)return;
    this.resize();const c=this.ctx;
    c.setTransform(1,0,0,1,0,0);c.drawImage(this.back,0,0);
    const s=this.setup(c);this.elapse+=Math.min(.05,dt);
    if(!this.reduced&&!this.editor){
      c.strokeStyle="#bcfbe224";c.lineWidth=.014;
      for(let i=1;i<17;i++){
        const x=.5+(i*2.37)%12,y=.4+(i*1.9)%12,phase=Math.sin(this.elapse*1.4+i);
        c.beginPath();c.ellipse(x+phase*.14,y,.20+Math.abs(phase)*.12,.038,.12,0,Math.PI);c.stroke();
      }
    }
    for(const p of frame.sites){
      this.drawSite(p,focus===p.id);
      if(this.editor){
        c.font=".225px system-ui,sans-serif";c.textAlign="center";c.textBaseline="middle";c.fillStyle="#e5e9cb";
        c.fillText(names[p.kind],p.x,p.y+(p.y>11?-.59:.67));
      }
    }
    for(const j of frame.projectiles??[]){
      const t=clamp((frame.time-j.start)/(j.end-j.start),0,1),x=j.x+(j.tx-j.x)*t,y=j.y+(j.ty-j.y)*t;
      c.strokeStyle=PALETTE[j.team]+"9c";c.lineWidth=.045;
      line(c,j.x+(x-j.x)*.7,j.y+(y-j.y)*.7,x,y);
      circle(c,x,y,.075);c.fillStyle="#ebfff0";c.fill();
    }
    const alive=new Set();
    for(const u of frame.units??[]){
      alive.add(u.id);
      const pos=this.pos.get(u.id)??{x:u.x,y:u.y};
      const f=this.reduced||distanceish(pos,u)>.9?1:1-Math.pow(.002,dt||.028);
      pos.x+=(u.x-pos.x)*f;pos.y+=(u.y-pos.y)*f;
      this.pos.set(u.id,pos);
      this.drawUnit({...u,...pos},selected.has(u.id),s);
    }
    for(const id of this.pos.keys())if(!alive.has(id))this.pos.delete(id);
    if(!this.editor)this.effects(frame);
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
      const a=this.drag.a,b=this.drag.b;
      c.fillStyle="#76ecc831";c.strokeStyle="#a8ffe2";c.lineWidth=.025;c.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);c.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);
    }
  }
  drawSite(p,focus){
    const c=this.ctx,r=p.radius, color=PALETTE[p.owner]??PALETTE[0];
    c.save();
    if(p.kind==="base"){
      const q=corner(p),dx=q.x===0?1:-1,dy=q.y===0?1:-1;
      const shape=(l)=>{
        c.beginPath();c.moveTo(q.x,q.y);c.lineTo(q.x+dx*l,q.y);c.lineTo(q.x,q.y+dy*l);c.closePath();
      };
      shape(p.leg+.07);c.fillStyle="#13212c";c.fill();
      shape(p.leg);c.fillStyle=p.owner===1?"#285e62":"#684f52";c.fill();c.strokeStyle=color;c.lineWidth=.026;c.stroke();
      c.save();c.clip();
      for(let j=.25;j<p.leg;j+=.18){
        c.strokeStyle=color+"46";c.lineWidth=.019;line(c,q.x+dx*j,q.y,q.x,q.y+dy*j);
      }
      c.restore();
      c.translate(p.x,p.y);c.fillStyle=color;c.strokeStyle="#e2f0d4";c.lineWidth=.018;
      poly(c,[[0,-.16],[.14,0],[0,.16],[-.14,0]]);c.fill();c.stroke();
      poly(c,[[0,-.07],[.055,0],[0,.07],[-.055,0]]);c.fillStyle="#203e49";c.fill();c.restore();return;
    }
    if(p.block){
      circle(c,p.x,p.y,p.block);c.fillStyle=color+"10";c.fill();c.strokeStyle=color+"68";c.lineWidth=.018;c.setLineDash([.075,.075]);c.stroke();c.setLineDash([]);
    }
    const shells=p.kind==="beacon"?4:3;
    for(let j=shells;j>=1;j--){
      circle(c,p.x,p.y,r+j*.07);c.fillStyle=j===1?"#5a928aa9":"#6aa7a813";c.fill();c.lineWidth=.013;c.strokeStyle="#99d5c53d";c.stroke();
    }
    circle(c,p.x,p.y,r);
    const shade=c.createLinearGradient(p.x-r,p.y-r,p.x+r,p.y+r);shade.addColorStop(0,p.owner===1?"#8dd9bd":p.owner===2?"#dd987e":"#c7ba94");shade.addColorStop(1,p.owner===1?"#487b69":p.owner===2?"#86594d":"#667a68");
    c.fillStyle=shade;c.fill();c.strokeStyle=focus?"#f8edb7":color;c.lineWidth=focus?.052:.021;c.stroke();
    c.save();c.clip();
    const random=rng(41437+p.id*323);
    for(let i=0;i<50;i++){
      const a=random()*TAU,l=Math.sqrt(random())*r;
      c.fillStyle=i%3?"#1f473c58":"#f3e7c69c";c.fillRect(p.x+Math.cos(a)*l,p.y+Math.sin(a)*l,.013+random()*.024,.016);
    }
    c.restore();
    c.translate(p.x,p.y);
    if(p.kind==="beacon"){
      c.fillStyle="#203e43";c.strokeStyle="#f3e0b1";c.lineWidth=.023;
      poly(c,[[-.16,.21],[-.112,-.15],[.115,-.15],[.16,.21]]);c.fill();c.stroke();
      c.fillStyle=p.owner?color:"#f9dea1";c.fillRect(-.13,-.20,.26,.10);
      c.strokeStyle=color;c.lineWidth=.02;line(c,0,-.28,0,-.37);line(c,-.15,-.255,-.215,-.305);line(c,.15,-.255,.215,-.305);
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
  drawUnit(u,selected,s){
    const c=this.ctx,col=PALETTE[u.team];
    const b=Math.max(.112,3/(s/(devicePixelRatio||1)));
    c.save();c.translate(u.x,u.y);
    if(selected){
      circle(c,0,0,b*2.55);c.fillStyle=col+"30";c.fill();c.strokeStyle="#e1ffe4";c.lineWidth=.027;c.stroke();
    }
    c.rotate(u.heading);
    c.fillStyle="#b8f0d235";poly(c,[[0,-.08],[-b*2.2,-.14],[-b*1.7,0],[-b*2.2,.14],[0,.08]]);c.fill();
    c.shadowColor="#081d29";c.shadowBlur=3;c.shadowOffsetY=1;
    const body=u.kind==="fast"?[[b*1.85,0],[-b,.83*b],[-b*.73,0],[-b,-.83*b]]:
      u.kind==="cannon"?[[1.38*b,0],[.7*b,.91*b],[-.9*b,.91*b],[-1.15*b,.46*b],[-1.15*b,-.46*b],[-.9*b,-.91*b],[.7*b,-.91*b]]:
      [[b*1.5,0],[.3*b,.72*b],[-b,.61*b],[-b,-.61*b],[.3*b,-.72*b]];
    poly(c,body);c.fillStyle=col;c.fill();c.shadowBlur=0;c.shadowOffsetY=0;
    c.strokeStyle="#0b2834";c.lineWidth=.020;c.stroke();
    c.fillStyle="#214452";c.fillRect(-b*.62,-b*.25,b*.74,b*.50);
    if(u.kind==="cannon"){c.strokeStyle="#f8f5d7";c.lineWidth=.021;line(c,-b*.2,-b*.31,b*.57,-b*.31);line(c,-b*.2,b*.31,b*.57,b*.31);}
    c.rotate(-u.heading);
    if(u.hp<u.maxHp||selected){
      c.fillStyle="#0b1927";c.fillRect(-b*1.25,b*1.48,b*2.5,.041);c.fillStyle=col;c.fillRect(-b*1.25,b*1.48,b*2.5*Math.max(0,u.hp/u.maxHp),.038);
    }
    c.restore();
  }
  effects(frame){
    const c=this.ctx;
    for(const e of frame.events??[])if(["beam","splash","capture","lost"].includes(e.kind)&&!this.seen.has(e.id)){
      const age=(frame.tick-e.t)*.05;
      this.seen.set(e.id,{e,start:this.elapse-Math.min(age,.12)});
    }
    for(const [id,item] of this.seen){
      const {e,start}=item,length=e.kind==="capture"?.9:e.kind==="splash"?.56:e.kind==="lost"?.42:.26;
      const t=(this.elapse-start)/length;
      if(t>1.0){
        if(frame.tick-e.t>21)this.seen.delete(id);
        continue;
      }
      c.save();c.globalAlpha=(1-t)*.9;c.strokeStyle=PALETTE[e.team]??PALETTE[0];c.fillStyle="#e4fae2";
      c.lineWidth=.04;
      if(e.kind==="beam"){
        if(!this.reduced){c.lineWidth=e.heavy?.064:.023;line(c,e.x,e.y,e.tx,e.ty);}
        circle(c,e.tx,e.ty,.045+t*.06);c.fill();
      }else{
        const r=e.kind==="splash"?e.blast:e.kind==="capture"?.95:.48;
        circle(c,e.x,e.y,.05+r*t);c.stroke();
        if(!this.reduced){
          for(let k=0;k<8;k++){const a=k*TAU/8+id*.5;circle(c,e.x+Math.cos(a)*r*t*.9,e.y+Math.sin(a)*r*t*.9,.04*(1-t));c.fill();}
        }
      }
      c.restore();
    }
  }
}
function distanceish(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
function poly(c,points){c.beginPath();c.moveTo(...points[0]);for(const q of points.slice(1))c.lineTo(...q);c.closePath();}
