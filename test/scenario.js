import assert from "node:assert/strict";
import {createService} from "../server/index.js";
import {STANDARD_MAP} from "../public/game/rules.js";

export async function fullScenario(overrides={}){
  const a=await createService({production:false,origin:"",databaseUrl:"",sqlitePath:":memory:",invite:"club-night-2026",...overrides});
  const {port}=await a.listen(),base="http://127.0.0.1:"+port;
  function player(){
    let session="";
    return { async request(path,{body,extra={},expect=200}={}){
      const headers={...extra};
      if(session)headers.Cookie=session;
      let req={headers};
      if(body!==undefined)req={method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(body)};
      const res=await fetch(base+"/api"+path,req);
      const cookie=res.headers.get("set-cookie");
      if(cookie)session=cookie.split(";")[0];
      const payload=await res.json();
      assert.equal(res.status,expect,path+" "+JSON.stringify(payload).slice(0,200));
      return payload;
    },stream(path,signal){return fetch(base+"/api"+path,{headers:{Cookie:session},signal});}};
  }
  const [owner,friend,outsider,guest]=Array.from({length:4},()=>player());
  const creds=(handle,nickname,code="club-night-2026")=>({handle,nickname,code,password:"local-test-password"});
  let record;
  try{
    const health=await guest.request("/health");assert.ok(health.ok);
    await guest.request("/rooms",{expect:401});
    await guest.request("/auth/register",{body:creds("captain","潮汐", "wrong code"),expect:403});
    await guest.request("/auth/register",{body:creds("captain","潮汐"),expect:403,extra:{Origin:"https://unrelated.test"}});
    const me=await owner.request("/auth/register",{body:creds("captain","潮汐"),expect:201});
    assert.equal(me.user.id,1);
    const friendProfile=await friend.request("/auth/register",{body:creds("friend","岸灯"),expect:201});
    assert.equal(friendProfile.user.id,2);
    await outsider.request("/auth/register",{body:creds("outsider","海风"),expect:201});
    await guest.request("/auth/login",{body:{handle:"captain",password:"not-the-password"},expect:401});
    await owner.request("/profile",{body:{nickname:"青潮的领航"}});
    const published=(await owner.request("/maps",{body:{map:{...STANDARD_MAP,title:"港湾地图"}},expect:201})).map;
    assert.equal((await friend.request("/maps")).maps[0].id,published.id);
    assert.equal((await friend.request("/maps/"+published.id)).map.title,"港湾地图");
    const room=(await owner.request("/rooms",{body:{title:"潮灯回合",map:published.id,password:"private"},expect:201})).room;
    assert.equal(room.locked,true);assert.ok(!JSON.stringify(room).includes("private"));
    assert.equal((await friend.request("/rooms")).rooms[0].id,room.id);
    const prefix="/rooms/"+room.id;
    await friend.request(prefix+"/join",{body:{password:"bad"},expect:403});
    await friend.request(prefix+"/join",{body:{password:"private"}});
    await outsider.request(prefix+"/state",{expect:403});
    await outsider.request(prefix+"/command",{body:{id:"inv-probe-1",command:{type:"buy",kind:"fast"}},expect:403});
    await friend.request(prefix+"/start",{body:{},expect:409});
    const ac=new AbortController(),stream=await friend.stream(prefix+"/stream",ac.signal);
    assert.equal(stream.status,200);assert.match(stream.headers.get("content-type"),/^text\/event-stream/);
    const reader=stream.body.getReader();
    try{
      let first="";
      while(!first.includes("event: state")){
        const pkt=await reader.read();assert.equal(pkt.done,false);
        first+=Buffer.from(pkt.value).toString();
      }
      const launch=await owner.request(prefix+"/start",{body:{}});
      assert.equal(launch.game.title,"港湾地图");assert.equal(launch.team,1);
      let saw=false;
      for(let i=0;i<5&&!saw;i++){
        const n=await reader.read();saw=/"status":"active"/.test(Buffer.from(n.value).toString());
      }
      assert.equal(saw,true);
      const buy={id:"command-buy-21",command:{type:"buy",kind:"fast"}};
      const unit=await owner.request(prefix+"/command",{body:buy});assert.ok(unit.ok);
      assert.deepEqual(await owner.request(prefix+"/command",{body:buy}),unit);
      await new Promise(r=>setTimeout(r,230));
      const observer=await friend.request(prefix+"/state");
      assert.equal(observer.game.money[1],45000);
      assert.equal(observer.game.units.length,1);
      assert.equal(observer.game.units[0].team,1);
      const rejected=await friend.request(prefix+"/command",{body:{id:"command-denied-1",command:{type:"move",ids:[unit.id],x:6,y:6}}});
      assert.equal(rejected.ok,false);
    }finally{await reader.cancel();ac.abort();}
    const control=await friend.request("/rooms/current");assert.equal(control.room.id,room.id);
    const resumed=await friend.request(prefix+"/state");assert.ok(resumed.game.tick>0);
    const id=resumed.game.units[0].id;
    await owner.request(prefix+"/command",{body:{id:"command-move-01",command:{type:"move",ids:[id],x:9,y:9}}});
    await friend.request(prefix+"/leave",{body:{}});
    let idReplay=null;
    for(let i=0;i<10&&!idReplay;i++){
      await new Promise(r=>setTimeout(r,100));
      const round=await owner.request(prefix+"/state");assert.equal(round.game.winner,1);
      idReplay=round.room.replayId;
    }
    assert.ok(idReplay);
    const list=(await owner.request("/replays")).replays;assert.equal(list[0].id,idReplay);
    record=(await friend.request("/replays/"+idReplay)).replay;
    assert.equal(record.winner,1);
    assert.equal(record.commands.filter(([,t,c])=>t===1&&c.type==="buy").length,1);
    await outsider.request("/replays/"+idReplay,{expect:404});
    await owner.request("/auth/logout",{body:{}});
    await owner.request("/replays",{expect:401});
  }finally{await a.close();}
  return record;
}
