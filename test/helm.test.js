import assert from "node:assert/strict";
import test from "node:test";
import {BattleCamera,Camera,OrderDraft,MAP_MARGIN} from "../public/game/helm.js";
import {SIZE} from "../public/game/rules.js";

test("tactical camera preserves pinch anchor, pans within map and fits entire chart",()=>{
  const c=new Camera, a=c.world(.65,.62);
  c.at(2,.65,.62,a);
  assert.ok(Math.abs(c.world(.65,.62).x-a.x)<1e-7);
  assert.ok(Math.abs(c.world(.65,.62).y-a.y)<1e-7);
  c.pan(99,-99);
  assert.ok(c.world(0,0,false).x>=-MAP_MARGIN-1e-7);
  assert.ok(c.world(1,1,false).y<=SIZE+MAP_MARGIN+1e-7);
  c.reset();assert.equal(c.zoom,1);
  assert.ok(Math.abs(c.world(0,0,false).x+MAP_MARGIN)<1e-7);
});
test("draft, cancel, and confirm preserve the server command and filter missing fleet IDs",()=>{
  const d=new OrderDraft;const point={x:7,y:10,site:5,kind:"capture",title:"Camp"};
  d.aim(point,[6,7,7,8]);
  d.cancel();assert.equal(d.command(new Set([7])),null);
  d.aim(point,[6,7,7,8]);
  assert.deepEqual(d.command(new Set([7,8])),{type:"move",ids:[7,8],x:7,y:10,site:5});
  assert.equal(d.command(new Set()),null);
});

test("the full-screen diagonal chart projects to game coordinates in both orientations",()=>{
  const cam=new BattleCamera();
  for(const [w,h] of [[1440,900],[393,852],[844,390]]){
    cam.reset();cam.viewport(w,h);cam.focus(1);
    const t=cam.transform(w,h), close=(a,b)=>assert.ok(Math.abs(a-b)<.00001);
    for(const [x,y] of [[.5,.5],[3.25,11.9],[12.5,12.5]]){
      const q=cam.world((t.a*x+t.c*y+t.x)/w,(t.b*x+t.d*y+t.y)/h,false);
      close(q.x,x);close(q.y,y);
    }
    const old=cam.world(.53,.46,false);cam.at(cam.zoom*1.1,.53,.46);
    const ext=cam.world(.53,.46,false);close(ext.x,old.x);close(ext.y,old.y);
  }
});

test("full orbit and elevation preserve the same cell and clamp pitch",()=>{
  const cam=new BattleCamera();cam.viewport(1278,792);
  cam.focus(1);
  for(let i=0;i<16;i++){
    cam.orbit(.43,i%2?-.18:.26);
    assert.ok(cam.elevation>=.38&&cam.elevation<=1.16);
    const t=cam.transform(1278,792),[x,y]=[10.15,2.337];
    const q=cam.world((t.a*x+t.c*y+t.x)/1278,(t.b*x+t.d*y+t.y)/792,false);
    assert.ok(Math.hypot(q.x-x,q.y-y)<1e-8);
  }
});