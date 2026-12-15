import {SIZE,DT,VERSION,TYPES,STYLES,STANDARD_MAP,cleanMap,rules,clamp} from "./rules.js";
import {corner,containsBase,distance,pathfind,lineClear} from "./nav.js";

const EPS=1e-7;
const other=t=>3-t;
const round=(n,p=1000)=>Math.round(n*p)/p;
const success=()=>({ok:true});
const fail=error=>({ok:false,error});
const teamList=[1,2];

export class Game {
  constructor({map=STANDARD_MAP,settings,ai=false}={}) {
    this.map=cleanMap(map);
    this.rules=rules(settings);
    this.ai=ai;
    this.money=[0,this.rules.economy.initial,this.rules.economy.initial];
    this.sites=this.map.sites.map((p,i)=>({
      ...p,id:i+1,owner:p.team||0,role:"balanced",hp:p.team?this.rules.base.hp:0,
      maxHp:p.team?this.rules.base.hp:0,progress:[0,0,0],rewarded:[0,0,0],choice:false,readyAt:0,
    }));
    this.units=[];
    this.projectiles=[];
    this.events=[];
    this.tick=0;
    this.winner=null;
    this.reason="";
    this.counter=1;
    this.eventId=1;
    this.nextSupply=this.rules.economy.cadence;
    this.nextBuy=0;
    this.nextThink=0;
    this.stats=[null,{buys:0,caps:0,lost:0},{buys:0,caps:0,lost:0}];
    this.commands=[];
  }
  get time(){return this.tick*DT;}
  get base1(){return this.sites.find(p=>p.kind==="base"&&p.team===1);}
  get base2(){return this.sites.find(p=>p.kind==="base"&&p.team===2);}
  emit(kind,data={}){
    this.events.push({id:this.eventId++,kind,t:this.tick,...data});
    if(this.events.length>300)this.events.splice(0,this.events.length-300);
  }
  end(winner,reason){
    if(this.winner===null){
      this.winner=winner;this.reason=reason;this.emit("end",{team:winner,reason});
    }
  }
  forfeit(team){
    if(this.winner===null&&teamList.includes(team)){
      this.commands.push([this.tick,team,{type:"end",winner:other(team),reason:"forfeit"}]);
      this.end(other(team),"forfeit");
    }
  }
  siteStats(p){
    return p.kind==="base"?this.rules.base:p.kind==="beacon"?this.rules.beacon:this.rules[p.role];
  }
  radius(p){
    return p.kind==="base"?this.rules.base.size*.47:p.kind==="beacon"?this.rules.beacon.radius:this.rules.camp.radius;
  }
  inSite(p,x,y,margin=0) {
    return p.kind==="base"?containsBase(p,x,y,this.rules.base.size,margin):Math.hypot(x-p.x,y-p.y)<=this.radius(p)+margin;
  }
  blocks(p,u,x,y,allow,exiting) {
    if(exiting?.has(p.id))return false;
    const ur=this.rules[u.kind].size/2;
    if(p.owner&&p.owner!==u.team&&p.kind==="camp"&&this.rules[p.role].block>0&&
       Math.hypot(x-p.x,y-p.y)<this.rules[p.role].block+ur-EPS)return true;
    return p.id!==allow&&this.inSite(p,x,y,ur-EPS);
  }
  water(x,y,u,allow=u.allow,exiting=u.exiting){
    const r=this.rules[u.kind].size/2;
    return x>=r&&x<=SIZE-r&&y>=r&&y<=SIZE-r&&!this.sites.some(p=>this.blocks(p,u,x,y,allow,exiting));
  }
  clearUnits(x,y,u,from=null) {
    const w=this.rules[u.kind].size, ax=from?.x??x,ay=from?.y??y;
    return !this.units.some(v=>{
      if(v===u||v.hp<=0)return false;
      const gap=(w+this.rules[v.kind].size)/2-EPS;
      if(Math.abs(v.x-x)>gap+Math.abs(x-ax)||Math.abs(v.y-y)>gap+Math.abs(y-ay))return false;
      let enters=0,exits=1;
      for(const [start,end,near] of [[ax,x,v.x],[ay,y,v.y]]){
        const delta=end-start;
        if(Math.abs(delta)<EPS){
          if(Math.abs(near-start)>=gap)return false;
        }else{
          const a=(near-gap-start)/delta,b=(near+gap-start)/delta;
          enters=Math.max(enters,Math.min(a,b));exits=Math.min(exits,Math.max(a,b));
          if(enters>=exits)return false;
        }
      }
      return true;
    });
  }

  command(team,raw,record=true) {
    if(!teamList.includes(team)||this.winner!==null)return fail("对局已结束。");
    if(!raw||typeof raw!=="object")return fail("指令无效。");
    let cmd,result;
    switch(raw.type){
      case "buy":
        if(!Object.hasOwn(TYPES,raw.kind))return fail("单位种类无效。");
        cmd={type:"buy",kind:raw.kind};result=this.buy(team,cmd.kind);break;
      case "move": {
        if(!Array.isArray(raw.ids)||!raw.ids.length||raw.ids.length>64||
           typeof raw.x!=="number"||typeof raw.y!=="number"||!Number.isFinite(raw.x+raw.y)||
           raw.x<0||raw.x>SIZE||raw.y<0||raw.y>SIZE)return fail("选中己方单位，再指定有效海域。");
        const ids=[...new Set(raw.ids.filter(Number.isSafeInteger))];
        cmd={type:"move",ids,x:round(raw.x),y:round(raw.y),site:Number.isSafeInteger(raw.site)?raw.site:0};
        result=this.move(team,cmd);break;
      }
      case "role":
        if(!Object.hasOwn(STYLES,raw.role)||!Number.isSafeInteger(raw.site))return fail("无效营地类型。");
        cmd={type:"role",role:raw.role,site:raw.site};result=this.choose(team,cmd.site,cmd.role);break;
      default:return fail("未知指令。");
    }
    if(record&&result.ok)this.commands.push([this.tick,team,cmd]);
    return result;
  }

  buy(team,kind){
    const r=this.rules[kind];
    if(this.money[team]<r.price)return fail("金币不足，等待下一次补给。");
    if(this.units.filter(u=>u.team===team).length>=this.rules.match.maxUnits)return fail("已达到本方单位上限。");
    const base=team===1?this.base1:this.base2,c=corner(base),signX=c.x===0?1:-1,signY=c.y===0?1:-1;
    const u={id:this.counter,kind,team,hp:r.hp,maxHp:r.maxHp,x:0,y:0,heading:Math.atan2(signY,signX),
      readyAt:this.time,queue:[],allow:0,exiting:new Set(),intent:0,order:null,stuck:0};
    for(let ring=0;ring<7;ring++){
      for(let arm=0;arm<15;arm++){
        const angle=(11+arm*68/14)*Math.PI/180;
        const origin=this.rules.base.size/(Math.cos(angle)+Math.sin(angle));
        const rad=origin+this.rules.match.spawnSpread+ring*.18;
        u.x=c.x+signX*rad*Math.cos(angle);u.y=c.y+signY*rad*Math.sin(angle);
        if(!this.water(u.x,u.y,u,0)||!this.clearUnits(u.x,u.y,u))continue;
        this.units.push(u);this.counter++;this.money[team]-=r.price;this.stats[team].buys++;
        this.emit("spawn",{team,unit:u.id,type:kind,x:u.x,y:u.y});
        return {ok:true,id:u.id};
      }
    }
    return fail("基地外缘拥挤，先调开单位。");
  }

  choose(team,id,role) {
    const p=this.sites.find(s=>s.id===id);
    if(!p||p.kind!=="camp"||p.owner!==team||!p.choice)return fail("该营地现在不能改建。");
    const ratio=p.maxHp?p.hp/p.maxHp:1;
    p.role=role;p.maxHp=this.rules[role].hp;p.hp=Math.max(1,ratio*p.maxHp);p.choice=false;
    this.emit("role",{team,site:id,role,x:p.x,y:p.y});
    return success();
  }

  move(team,cmd){
    const ids=new Set(cmd.ids), units=this.units.filter(u=>u.team===team&&ids.has(u.id));
    if(!units.length)return fail("所选单位已不在场上。");
    const p=this.sites.find(s=>s.id===cmd.site);
    let planned=0;
    for(let i=0;i<units.length;i++) if(this.setCourse(units[i],cmd,p,i,units.length))planned++;
    return planned?{ok:true,n:planned}:fail("这里无法通行，试试邻近的水域。");
  }

  setCourse(u,cmd,p,i,n){
    const r=this.rules[u.kind], radius=r.size/2, isTarget=!!(p&&(!p.owner||(p.kind==="base"&&p.owner!==u.team&&this.rules.base.capture)));
    let x=cmd.x,y=cmd.y;
    let allow=0;
    if(p){
      const spread=radius*2+.035;
      const radial=Math.sqrt(i)*spread, phi=i*2.39996;
      if(isTarget){
        x=p.x+radial*Math.cos(phi);y=p.y+radial*Math.sin(phi);
        if(radial<=this.radius(p)-.02 || p.kind==="base")allow=p.id;
        else {
          const ring=this.radius(p)+radius+.09+(Math.floor(i/20)%4)*.16;
          x=p.x+Math.cos(phi)*ring;y=p.y+Math.sin(phi)*ring;
        }
      }else{
        const def=p.kind==="camp"&&p.owner!==u.team?this.rules[p.role].block:0;
        const reach=Math.max(this.radius(p)+radius+.13,def+radius+.08);
        const ring=Math.max(reach,Math.min(reach+.4,r.range*.62));
        const approach=Math.atan2(u.y-p.y,u.x-p.x)+(i-(n-1)/2)*Math.min(.23,2.9/n);
        x=p.x+ring*Math.cos(approach);y=p.y+ring*Math.sin(approach);
        if(p.kind==="base"&&!this.water(clamp(x,radius,SIZE-radius),clamp(y,radius,SIZE-radius),u,0,new Set())){
          const c=corner(p),a=Math.PI/4+((i%13)-6)*.08,rr=this.rules.base.size/(Math.cos(a)+Math.sin(a))+.23+Math.floor(i/13)*.2;
          x=c.x+(c.x===0?1:-1)*Math.cos(a)*rr;y=c.y+(c.y===0?1:-1)*Math.sin(a)*rr;
        }
      }
    }else if(n>1){
      const ring=Math.sqrt(i)*(radius*2+.11), a=i*2.39996;
      x+=Math.cos(a)*ring;y+=Math.sin(a)*ring;
    }
    const target={x:clamp(x,radius,SIZE-radius),y:clamp(y,radius,SIZE-radius)};
    const exiting=new Set(this.sites.filter(s=>s.id!==allow&&this.blocks(s,u,u.x,u.y,0,null)).map(s=>s.id));
    const isWater=(a,b)=>this.water(a,b,u,allow,exiting);
    const queue=pathfind(u,target,isWater);
    if(!queue.length)return false;
    u.allow=allow;u.exiting=exiting;u.intent=p?.id??0;u.queue=queue;u.stuck=0;
    u.order={x:cmd.x,y:cmd.y,site:p?.id??0,i,n};return true;
  }

  navigate(){
    // Alternate priority; a unit may slide around another but never overlap it.
    const units=this.tick%2?[...this.units].reverse():this.units;
    for(const u of units){
      if(!u.queue.length)continue;
      const goal=u.queue[0], to=distance(u,goal);
      const limit=this.rules[u.kind].speed*DT;
      if(to<.007){u.queue.shift();continue;}
      const d=Math.min(limit,to), a=Math.atan2(goal.y-u.y,goal.x-u.x);
      let moved=false;
      for(const da of [0,.45,-.45,.83,-.83,1.2,-1.2]){
        const x=u.x+Math.cos(a+da)*d,y=u.y+Math.sin(a+da)*d;
        if(!this.clearUnits(x,y,u,u)||!lineClear(u,{x,y},(i,j)=>this.water(i,j,u)))continue;
        u.x=x;u.y=y;u.heading=a+da;moved=true;
        if(distance(u,goal)<.009)u.queue.shift();
        u.stuck=0;
        for(const id of u.exiting){
          const p=this.sites.find(s=>s.id===id);
          if(!p||!this.blocks(p,u,x,y,u.allow,null))u.exiting.delete(id);
        }
        break;
      }
      if(!moved&&++u.stuck===40&&u.order){
        const {i,n,...cmd}=u.order;
        this.setCourse(u,cmd,this.sites.find(s=>s.id===cmd.site),i,n);
      }
    }
  }

  pulse(){
    for(const u of this.units){
      if(u.hp<=0||u.readyAt>this.time+EPS)continue;
      const r=this.rules[u.kind];
      if(!r.damage)continue;
      let best=null,d=r.range+EPS;
      for(const v of this.units)if(v.team!==u.team&&v.hp>0){
        const l=distance(u,v);
        if(l<d){d=l;best=v;}
      }
      if(!best){
        for(const p of this.sites)if(p.owner&&p.owner!==u.team&&p.hp>0){
          const l=Math.max(0,distance(u,p)-this.radius(p)*.55);
          if(l<d){d=l;best=p;}
        }
      }
      if(!best)continue;
      u.readyAt=this.time+r.interval;
      const h=Math.atan2(best.y-u.y,best.x-u.x);
      u.heading=h;
      if(u.kind==="cannon"){
        const travel=Math.min(r.range,distance(u,best)),flight=travel/this.rules.match.projectileSpeed;
        const tx=u.x+Math.cos(h)*travel,ty=u.y+Math.sin(h)*travel;
        this.projectiles.push({id:this.counter++,x:u.x,y:u.y,tx,ty,start:this.time,
          end:this.time+Math.max(DT,flight),team:u.team,damage:r.damage,blast:r.blast});
      }else{
        best.hp-=r.damage;
        this.emit("beam",{team:u.team,x:u.x,y:u.y,tx:best.x,ty:best.y,heavy:false});
      }
    }
    for(const p of this.sites){
      if(!p.owner||p.hp<=0||p.readyAt>this.time+EPS)continue;
      const r=this.siteStats(p);
      if(!r.damage||!r.range)continue;
      const hits=this.units.filter(u=>u.hp>0&&u.team!==p.owner&&distance(p,u)<=r.range+EPS);
      if(!hits.length)continue;
      if(p.kind!=="beacon")hits.sort((a,b)=>distance(p,a)-distance(p,b)).splice(1);
      p.readyAt=this.time+r.interval;
      for(const u of hits){
        u.hp-=r.damage;
        this.emit("beam",{team:p.owner,x:p.x,y:p.y,tx:u.x,ty:u.y,heavy:true});
      }
    }
    this.projectiles=this.projectiles.filter(j=>{
      if(j.end>this.time+EPS)return true;
      const hit={x:j.tx,y:j.ty};
      for(const u of this.units)if(u.hp>0&&distance(u,hit)<j.blast+EPS)u.hp-=j.damage;
      for(const p of this.sites)if(p.owner&&p.hp>0&&distance(p,hit)<j.blast+this.radius(p)*.4)p.hp-=j.damage;
      this.emit("splash",{x:j.tx,y:j.ty,blast:j.blast,team:j.team});
      return false;
    });
    this.units=this.units.filter(u=>{
      if(u.hp>0)return true;
      this.stats[u.team].lost++;this.emit("lost",{team:u.team,x:u.x,y:u.y});return false;
    });
    if(this.base1.hp<=0||this.base2.hp<=0){
      this.end(this.base1.hp<=0?(this.base2.hp<=0?0:2):1,"base");return;
    }
    for(const p of this.sites)if(p.kind!=="base"&&p.owner&&p.hp<=0){
      this.emit("neutral",{site:p.id,team:p.owner,x:p.x,y:p.y});
      p.owner=0;p.hp=p.maxHp=0;p.progress=[0,0,0];p.choice=false;p.role="balanced";
    }
  }

  capture(){
    for(const p of this.sites){
      if(p.kind==="base"&&!this.rules.base.capture)continue;
      if(p.kind!=="base"&&p.owner)continue;
      const cap=(p.kind==="base"?this.rules.base.capture:p.kind==="camp"?this.rules.camp.capture:this.rules.beacon.capture)*this.rules.match.neutralScale;
      for(const team of teamList){
        const occupied=team!==p.owner&&this.units.some(u=>u.team===team&&this.inSite(p,u.x,u.y,.026));
        p.progress[team]=occupied?p.progress[team]+DT:0;
      }
      const a=p.progress[1],b=p.progress[2];
      const team=a>=cap-EPS&&a>b+EPS?1:b>=cap-EPS&&b>a+EPS?2:0;
      if(!team)continue;
      if(p.kind==="base"){this.end(team,"capture");return;}
      p.owner=team;p.progress=[0,0,0];p.choice=p.kind==="camp";p.role="balanced";
      p.hp=p.maxHp=this.siteStats(p).hp;p.readyAt=this.time+.3;
      const e=this.rules.economy;
      const bonus=Math.round((p.kind==="beacon"?e.beaconReward:e.campReward)*(p.rewarded[team]++?e.repeat:1));
      this.money[team]+=bonus;this.stats[team].caps++;
      this.emit("capture",{team,site:p.id,x:p.x,y:p.y,bonus});
    }
  }

  runAI(){
    const r=this.rules.ai, time=this.time, team=2;
    if(time+EPS>=this.nextBuy){
      const count=this.units.filter(u=>u.team===team).length;
      this.nextBuy=time+r.buyEvery;
      const slots=time===DT?3:1;
      for(let i=0;i<slots;i++){
        const j=this.stats[team].buys;
        const kind=count>4&&Math.floor((j+1)*r.cannonRatio)>Math.floor(j*r.cannonRatio)?
          "cannon":j%3===0?"fast":"regular";
        this.command(team,{type:"buy",kind},false);
      }
    }
    if(time+EPS<this.nextThink)return;
    this.nextThink=time+r.thinkEvery;
    for(const p of this.sites)if(p.owner===2&&p.choice)this.choose(2,p.id,p.x+p.y<10?"balanced":"assault");
    const area=this.sites.filter(p=>p.kind!=="base"&&!p.owner);
    const cohort=this.units.filter(u=>u.team===team);
    const busy=u=>u.intent&&this.sites.some(p=>p.id===u.intent&&p.owner!==team);
    const discover=cohort.filter(u=>!busy(u));
    if(discover.length>=r.captureCrew||(discover.length&&cohort.length<r.captureCrew)){
      const assigned=new Set(cohort.filter(busy).map(u=>u.intent));
      const free=area.filter(p=>!assigned.has(p.id));
      if(free.length){
        const sorted=free.sort((a,b)=>distance(discover[0],a)-distance(discover[0],b));
        let selected=discover;
        for(const p of sorted.slice(0,2)){
          if(!selected.length)break;
          selected.sort((a,b)=>distance(p,a)-distance(p,b));
          this.move(team,{ids:selected.slice(0,r.captureCrew).map(u=>u.id),x:p.x,y:p.y,site:p.id});
          selected=selected.slice(r.captureCrew);
        }
      }
    }
    const push=cohort.filter(u=>!busy(u));
    if(push.length>=r.pushCrew||(!area.length&&push.length>=Math.max(2,r.captureCrew))){
      const enemies=this.sites.filter(p=>p.owner===1).sort((a,b)=>distance(a,push[0])-distance(b,push[0]));
      const goal=enemies[0]||this.base1;
      const ids=push.sort((a,b)=>distance(b,this.base2)-distance(a,this.base2)).slice(0,Math.max(1,Math.floor(push.length*(1-r.guardRatio)))).map(u=>u.id);
      this.move(team,{ids,x:goal.x,y:goal.y,site:goal.id});
    }
  }

  step() {
    if(this.winner!==null)return;
    this.tick++;
    if(this.ai)this.runAI();
    if(this.time+EPS>=this.nextSupply){
      this.money[1]+=this.rules.economy.supply;this.money[2]+=this.rules.economy.supply;
      this.emit("supply",{bonus:this.rules.economy.supply});
      this.nextSupply+=this.rules.economy.cadence;
    }
    this.navigate();this.pulse();
    if(this.winner===null)this.capture();
    if(this.winner===null&&this.time+EPS>=this.rules.match.maxTime){
      // Preserve the base-only win condition: time out without a winner.
      this.end(0,"time");
    }
  }

  snapshot() {
    return {
      tick:this.tick,time:round(this.time),next:round(Math.max(0,this.nextSupply-this.time)),title:this.map.title,
      winner:this.winner,reason:this.reason,money:[...this.money],stats:this.stats.map(x=>x?{...x}:x),
      units:this.units.map(u=>({id:u.id,kind:u.kind,team:u.team,hp:round(u.hp,10),maxHp:u.maxHp,x:round(u.x),y:round(u.y),heading:round(u.heading)})),
      sites:this.sites.map(p=>({id:p.id,kind:p.kind,role:p.role,team:p.team||0,owner:p.owner,x:p.x,y:p.y,hp:round(Math.max(0,p.hp),10),
        maxHp:p.maxHp,choice:p.choice,progress:p.progress.map(n=>round(n,100)),radius:this.radius(p),
        leg:p.kind==="base"?this.rules.base.size:0,block:p.kind==="camp"&&p.owner?this.rules[p.role].block:0,
        duration:(p.kind==="base"?this.rules.base.capture:p.kind==="camp"?this.rules.camp.capture:this.rules.beacon.capture)*this.rules.match.neutralScale})),
      projectiles:this.projectiles.map(j=>({id:j.id,team:j.team,x:round(j.x),y:round(j.y),tx:round(j.tx),ty:round(j.ty),start:round(j.start),end:round(j.end)})),
      events:this.events.filter(e=>e.t>=this.tick-20).slice(-84),
    };
  }

  replay(){
    return {version:VERSION,map:this.map,rules:this.rules,commands:this.commands,finished:this.tick,winner:this.winner,reason:this.reason};
  }
}

// Replays only consume validated data from the server's own games.
export function createPlayback(record){
  if(record?.version!==VERSION||!Array.isArray(record.commands)||!Number.isSafeInteger(record.finished)||record.finished<0||record.finished>40000){
    throw new Error("这份回放版本不兼容。");
  }
  const game=new Game({map:record.map,settings:record.rules});
  let cursor=0;
  function apply(){
    while(cursor<record.commands.length&&record.commands[cursor][0]===game.tick){
      const [,team,cmd]=record.commands[cursor++];
      if(cmd.type==="end")game.end(cmd.winner,cmd.reason);else game.command(team,cmd,false);
    }
  }
  return {game,step(){
    apply();
    if(game.tick<record.finished&&game.winner===null)game.step();
    if(game.tick===record.finished){
      apply();
      if(game.winner===null)game.end(record.winner??0,record.reason);
    }
  }};
}
