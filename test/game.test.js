import test from "node:test";
import assert from "node:assert/strict";
import {Game,createPlayback} from "../public/game/engine.js";
import {SIZE,DT,STANDARD_MAP,STANDARD,TYPES,GROUPS,cleanMap,rules} from "../public/game/rules.js";
import {distance,lineClear,pathfind} from "../public/game/nav.js";
const step=(g,n)=>{for(let i=0;i<n;i++)g.step();};
const u=(team,x,y,id=55,kind="regular")=>({team,x,y,id,kind,hp:1000,maxHp:1000,readyAt:0,heading:0,allow:0,exiting:new Set,queue:[],stuck:0});
test("13×13 default: 2 triangular bases, 5 camps, 4 beacons; 70+ tuneable values",()=>{
  assert.equal(STANDARD_MAP.size,13);assert.deepEqual(STANDARD_MAP.sites.slice(0,2).map(p=>[p.x,p.y]),[[12.5,12.5],[.5,.5]]);
  assert.equal(STANDARD_MAP.sites.filter(p=>p.kind==="camp").length,5);
  assert.equal(STANDARD_MAP.sites.filter(p=>p.kind==="beacon").length,4);
  assert.ok(GROUPS.reduce((n,g)=>n+g.fields.length,0)>70);
  assert.equal(STANDARD.regular.speed,.25);assert.equal(STANDARD.fast.speed,1);
  assert.equal(STANDARD.cannon.blast,.75);assert.equal(STANDARD.economy.supply,12000);
  const custom=structuredClone(STANDARD_MAP);custom.sites.push({kind:"camp",x:2.5,y:2.5});
  assert.throws(()=>cleanMap(custom),/太近/);
  assert.throws(()=>cleanMap({...custom,title:"\u0000"}));
  assert.equal(rules({cannon:{blast:Infinity},fast:{hp:-100,maxHp:100}}).fast.hp,50);
});

test("purchases charge, spawn without stacking, and supply is on the 30 second tick",()=>{
  const g=new Game;
  const e=g.command(1,{type:"buy",kind:"prototype"});
  assert.equal(e.ok,false);
  for(let i=0;i<10;i++)assert.equal(g.command(1,{type:"buy",kind:i%2?"fast":"regular"}).ok,true);
  assert.equal(g.money[1],0);
  assert.equal(g.command(1,{type:"buy",kind:"regular"}).ok,false);
  for(const a of g.units)for(const b of g.units)if(a!==b)assert.ok(Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y))>=.099999);
  step(g,599);assert.equal(g.money[1],0);
  g.step();assert.equal(g.money[1],12000);assert.equal(g.money[2],62000);
});

test("in a contest both timers run, absence resets only that side, reward and role apply exactly once",()=>{
  const g=new Game({settings:{camp:{capture:1},regular:{damage:0}}});
  const p=g.sites[2],a=u(1,p.x-.15,p.y),b=u(2,p.x+.17,p.y,56);
  g.units.push(a,b);
  step(g,14);assert.ok(p.progress[1]>.6&&p.progress[2]>.6);
  b.y+=1;g.step();assert.equal(p.progress[2],0);
  step(g,5);assert.equal(p.owner,1);assert.equal(g.money[1],60000);
  assert.equal(p.choice,true);
  assert.equal(g.command(2,{type:"role",role:"guard",site:p.id}).ok,false);
  assert.equal(g.command(1,{type:"role",role:"guard",site:p.id}).ok,true);
  assert.equal(g.command(1,{type:"role",role:"assault",site:p.id}).ok,false);
  assert.equal(g.water(p.x+1.9,p.y,b,0,new Set()),false);
  assert.equal(g.water(p.x+2.25,p.y,b,0,new Set()),true);
});

test("basic navigation detours across a blocker, limits slope and emits physical collision",()=>{
  const v=(x,y)=>x>0&&y>0&&x<SIZE&&y<SIZE&&Math.hypot(x-6.5,y-6.5)>.68;
  const first={x:4.5,y:4.5},last={x:8.5,y:8.5};
  assert.equal(lineClear(first,last,v),false);
  const result=pathfind(first,last,v);
  assert.ok(result.length>=2);
  assert.ok(result.every((p,i)=>lineClear(result[i-1]??first,p,v)));
  assert.ok(distance(result.at(-1),last)<1e-5);
  const game=new Game({settings:{regular:{speed:1}}});
  game.units.push(u(1,4,6.5),u(1,4,6.64,56));
  const q=game.command(1,{type:"move",ids:[55,56],x:9,y:6.5});
  assert.equal(q.ok,true);
  for(let i=0;i<165;i++){
    game.step();
    assert.ok(Math.max(Math.abs(game.units[0].x-game.units[1].x),Math.abs(game.units[0].y-game.units[1].y))>=.099999);
  }
  assert.ok(game.units[0].x>7&&game.units[1].x>7);
  assert.equal(game.command(2,{type:"move",ids:[55],x:9,y:9}).ok,false);
});

test("water cannon flight creates an area impulse that hits both teams",()=>{
  const g=new Game({settings:{regular:{damage:0},cannon:{interval:5}}});
  const shooter=u(1,7,6,55,"cannon"),a=u(1,8.36,6,57),b=u(2,8.25,6,56);
  g.units.push(shooter,a,b);
  step(g,10);assert.ok(a.hp<1000&&b.hp<1000);
  assert.ok(g.events.some(e=>e.kind==="splash"));
});

test("beacon attacks multiple opponents, a destroyed base ends the match, recaptureable camp becomes neutral",()=>{
  const g=new Game({settings:{base:{hp:100,damage:0},beacon:{damage:30}}});
  const p=g.sites[7];p.owner=1;p.hp=p.maxHp=30000;
  g.units.push(u(2,p.x+.03,p.y+.8,55),u(2,p.x-.14,p.y+.8,56),u(1,1.6,.55,67));
  g.step();assert.equal(g.units[0].hp,970);assert.equal(g.units[1].hp,970);
  step(g,21);assert.equal(g.winner,1);assert.equal(g.reason,"base");
  assert.equal(g.command(1,{type:"buy",kind:"regular"}).ok,false);
  const z=new Game({settings:{regular:{damage:600}}}),c=z.sites[2];
  c.owner=2;c.hp=100;c.maxHp=10000;z.units.push(u(1,c.x+1.2,c.y,50));
  z.step();assert.equal(c.owner,0);
});

test("same command log replays the exact finished simulation",()=>{
  const g=new Game();
  for(const kind of Object.keys(TYPES))g.command(1,{type:"buy",kind});
  const p=g.sites[6];
  g.command(1,{type:"move",ids:g.units.map(x=>x.id),x:p.x,y:p.y,site:p.id});
  step(g,600);
  g.forfeit(2);
  const saved=g.replay(),pb=createPlayback(saved);
  while(pb.game.tick<saved.finished)pb.step();
  pb.step();
  assert.deepEqual(pb.game.snapshot(),g.snapshot());
});

test("AI actually launches and routes units, signals a capture in a quick clocked soak",()=>{
  const a=new Game({ai:true,settings:{camp:{capture:8},beacon:{capture:8},ai:{buyEvery:2}}});
  step(a,20/DT);
  assert.ok(a.units.filter(x=>x.team===2).length>=5);
  assert.ok(a.stats[2].caps>0);
});
