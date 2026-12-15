/* Visual state only: it never alters snapshots, commands or collision geometry. */
import {SIZE,PALETTE,clamp} from "./rules.js";
const TAU=2*Math.PI;
const sine=(v)=>Math.sin(v);
function ring(c,x,y,r){c.beginPath();c.arc(x,y,Math.max(.001,r),0,TAU);}
function stroke(c,x,y,xx,yy){c.beginPath();c.moveTo(x,y);c.lineTo(xx,yy);c.stroke();}
const markColor={order:"#abffe4",aim:"#f4deab",cancel:"#b6cbd3",reply:"#abffe4",reject:"#ffad9b"};
const lifetime={spawn:.65,beam:.31,splash:1.08,capture:1.65,role:.85,lost:1.06,neutral:1.04,base:1.55,aim:.35,order:.58,reply:.89,reject:.68,cancel:.4};
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export class SeaFx{
  constructor(){this.units=new Map();this.seen=new Map();this.last=null;this.bases=new Map();}
  reset(){this.units.clear();this.seen.clear();this.last=null;this.bases.clear();}
  signal(kind,x,y,at){this.seen.set(Symbol(),{e:{kind,x,y,id:1},at});}
  snapshot(frame,now){
    if(this.last===frame)return;
    if(this.last&&frame.tick<this.last.tick)this.reset();
    this.last=frame;
    for(const [id,p] of this.seen)if(now-p.at>2.2)this.seen.delete(id);
    for(const e of frame.events??[]){
      if(lifetime[e.kind]&&!this.seen.has(e.id)&&(frame.tick-e.t)<12)
        this.seen.set(e.id,{e,at:now-Math.min((frame.tick-e.t)*.05,.13)});
    }
    for(const b of frame.sites)if(b.kind==="base"){
      const hp=this.bases.get(b.id);
      if(hp>0&&b.hp<=0)this.seen.set(Symbol(),{e:{...b,kind:"base",team:b.team},at:now});
      this.bases.set(b.id,b.hp);
    }
    while(this.seen.size>110)this.seen.delete(this.seen.keys().next().value);
  }
  unit(u,selected,now,dt,detail){
    let q=this.units.get(u.id);
    if(!q){
      q={x:u.x,y:u.y,a:u.heading,hp:u.hp,trail:[],travel:0,hurtAt:-10,pickAt:-10,selected:false,hpGhost:u.hp,time:now};
      this.units.set(u.id,q);
    }
    if(q.hp>u.hp){q.hurtAt=now;q.hpGhost=Math.max(q.hpGhost,q.hp);}
    q.hp=u.hp;
    if(selected&&!q.selected)q.pickAt=now;
    q.selected=selected;q.time=now;
    const dx=u.x-q.x,dy=u.y-q.y,dist=Math.hypot(dx,dy);
    if(detail===0||dist>2.4){
      q.x=u.x;q.y=u.y;q.a=u.heading;q.trail.length=0;
    }else{
      const a=1-Math.exp(-19*dt),b=1-Math.exp(-18*dt);
      q.x+=dx*a;q.y+=dy*a;q.a+=angleDelta(q.a,u.heading)*b;
      q.travel+=(dist-q.travel)*Math.min(1,dt*10);
      const p=q.trail[0];
      if(q.travel>.019&&(!p||(now-p.t>.055&&Math.hypot(q.x-p.x,q.y-p.y)>.055))){
        q.trail.unshift({x:q.x,y:q.y,a:q.a,t:now});
        q.trail.length=Math.min(q.trail.length,detail===2?12:6);
      }
      while(q.trail.length&&now-q.trail.at(-1).t>.9)q.trail.pop();
    }
    q.hpGhost+=Math.min(0,u.hp-q.hpGhost)*Math.min(1,dt*4.2);
    return q;
  }
  prune(now){
    for(const [id,q] of this.units)if(now-q.time>.24)this.units.delete(id);
  }
  water(c,at,detail){
    if(!detail)return;
    c.save();
    const swell=.5+.5*sine(at*.24);
    const g=c.createRadialGradient(7+swell*2,3.4+swell*.9,0,8,5,9);
    g.addColorStop(0,"#c4f5cc19");g.addColorStop(.48,"#76e1d113");g.addColorStop(1,"#283c6900");
    c.fillStyle=g;c.fillRect(-14,-14,SIZE+28,SIZE+28);
    // Two staggered bands; fine crests move below the chart marks.
    const num=detail===2?92:38;
    c.lineCap="round";
    for(let i=0;i<num;i++){
      const x=(i*1.291+at*(.19+(i%3)*.092))%28-7.18;
      const y=(i*1.913+at*.083)%28-7.39;
      const phase=sine(at*.77+i*2.17),l=.13+.62*(.5+.5*sine(i*4.8+at*.54));
      c.globalAlpha=.16+.38*phase*phase;c.lineWidth=i%5===0?.019:.012;
      c.strokeStyle=i%5===0?"#d1fde477":"#8ddcda65";
      c.beginPath();c.moveTo(x-l,y+.045);c.quadraticCurveTo(x,y-.09,x+l,y-.015);c.stroke();
    }
    c.restore();
  }
  wake(c,q,u,b,at,detail){
    if(!detail)return;
    const trail=q.trail;
    if(trail.length<2)return;
    c.save();c.lineCap="round";c.strokeStyle="#d0fbef";c.lineWidth=.019;
    for(let k=0;k<trail.length-1;k++){
      const p=trail[k],t=trail[k+1],age=clamp((at-t.t)/.9,0,1);
      const width=b*(.33+age*1.22),side=t.a+Math.PI/2,other=p.a+Math.PI/2;
      c.globalAlpha=(1-age)*(.34-k*.012);
      for(const sign of [-1,1])stroke(c,p.x+Math.cos(other)*width*sign,p.y+Math.sin(other)*width*sign,
        t.x+Math.cos(side)*width*sign,t.y+Math.sin(side)*width*sign);
      if(detail===2&&k%2===1){
        c.globalAlpha=(1-age)*.16;c.fillStyle=PALETTE[u.team];
        ring(c,t.x,t.y,.026+age*.018);c.fill();
      }
    }
    c.restore();
  }
  draw(c,now,detail){
    for(const {e,at} of this.seen.values()){
      const t=Math.max(0,(now-at)/lifetime[e.kind]);
      if(t>1)continue;
      const ease=1-(1-t)**3,fade=(1-t)**1.35;
      const col=markColor[e.kind]??PALETTE[e.team]??"#d6e8cc";
      const x=e.x,y=e.y;
      c.save();c.lineWidth=.035;c.strokeStyle=col;c.fillStyle=col;c.globalAlpha=fade;
      if(e.kind==="beam"){
        if(detail){
          const dx=e.tx-x,dy=e.ty-y;
          c.globalAlpha=fade*.36;c.lineWidth=e.heavy?.15:.092;stroke(c,x,y,e.tx,e.ty);
          c.globalAlpha=fade;c.lineWidth=e.heavy?.041:.028;c.strokeStyle="#fff1c9";
          stroke(c,x+dx*t*.38,y+dy*t*.38,e.tx,e.ty);
          c.fillStyle=col;c.globalAlpha=fade*.87;ring(c,x,y,.05+ease*.043);c.fill();
        }
        c.fillStyle="#fff2cd";c.globalAlpha=fade;ring(c,e.tx,e.ty,.048+ease*.065);c.fill();
        if(detail===2)this.spray(c,e.tx,e.ty,e.id,t,.38,6,col);
      }else{
        const scale=e.kind==="splash"?Math.max(.26,e.blast||.66):e.kind==="capture"?1.2:e.kind==="base"?1.9:e.kind==="lost"?.58:.51;
        const r=.055+scale*ease;
        c.globalAlpha=fade*(e.kind==="aim"?.57:.98);
        c.lineWidth=clamp(.062*(1-t),.019,.066);
        ring(c,x,y,r);c.stroke();
        if(detail){
          c.globalAlpha=fade*.19;c.lineWidth=.073;
          ring(c,x,y,r*.79);c.stroke();c.globalAlpha=fade*.64;c.lineWidth=.018;
          if(e.kind==="splash"||e.kind==="capture"||e.kind==="base"||e.kind==="reply"){
            ring(c,x,y,r*1.18);c.stroke();
            c.globalAlpha=fade*.105;ring(c,x,y,r*.90);c.fill();
          }
          if(detail===2&&!markColor[e.kind])this.spray(c,x,y,e.id,t,scale,e.kind==="base"?19:e.kind==="capture"?16:9,col);
          if(e.kind==="reply"||e.kind==="capture"||e.kind==="role"){
            c.globalAlpha=fade;c.strokeStyle="#eaffe1";c.lineWidth=.031;
            for(let k=0;k<4;k++){
              const a=k*TAU/4+Math.PI/4,dx=Math.cos(a),dy=Math.sin(a);
              stroke(c,x+dx*r,y+dy*r,x+dx*(r+.13*fade),y+dy*(r+.13*fade));
            }
          }
        }
      }
      c.restore();
    }
  }
  spray(c,x,y,id,t,r,count,col){
    c.globalAlpha=(1-t)*.74;c.fillStyle="#e8fbea";c.strokeStyle=col;c.lineWidth=.021*(1-t)+.006;
    for(let k=0;k<count;k++){
      const a=(k*TAU/count)+id*.61,spread=(.16+.84*((k*7+3)%count)/count)*(1-(1-t)**2)*r;
      const dx=Math.cos(a),dy=Math.sin(a);
      if(k%3===0){ring(c,x+dx*spread,y+dy*spread,.026+.029*(1-t));c.fill();}
      else stroke(c,x+dx*spread,y+dy*spread,x+dx*(spread+.105*(1-t)),y+dy*(spread+.105*(1-t)));
    }
  }
}

