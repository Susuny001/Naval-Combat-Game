import assert from "node:assert/strict";
import test from "node:test";
import {fullScenario} from "./scenario.js";
import {openStorage} from "../server/storage.js";
const uri=process.env.TEST_DATABASE_URL;
test("fresh local PostgreSQL: complete online flow; restart retains accounts/maps/replays", {skip:!uri},async()=>{
  const u=new URL(uri);
  assert.ok(["localhost","127.0.0.1","[::1]"].includes(u.hostname) && /^\/tideline_test_[a-z0-9_]+$/.test(u.pathname),
    "Only an explicitly named fresh local tideline_test_ database can be used.");
  const record=await fullScenario({databaseUrl:uri});
  const restart=await openStorage({databaseUrl:uri});
  try{
    const user=await restart.find("captain");assert.equal(user.id,1);assert.equal(user.nickname,"青潮的领航");
    assert.equal((await restart.maps())[0].title,"港湾地图");
    const saved=(await restart.replays(1))[0];assert.deepEqual(await restart.replay(1,saved.id),record);
  }finally{await restart.close();}
});
