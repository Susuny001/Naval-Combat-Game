import assert from "node:assert/strict";
import {createService} from "../server/index.js";
const databaseUrl=process.env.TEST_DATABASE_URL??"";
const postgres=!!databaseUrl;
if(postgres){
  const u=new URL(databaseUrl);
  assert.ok(["localhost","127.0.0.1","[::1]"].includes(u.hostname) && /^\/tideline_test_[a-z0-9_]+$/.test(u.pathname),
    "Smoke tests are only allowed against a fresh local tideline_test_ PostgreSQL database.");
}
const server=await createService({sqlitePath:":memory:",production:postgres,origin:"",
  databaseUrl,invite:postgres?"synthetic-local-smoke-only":""});
try{
  const {port}=await server.listen(),base="http://127.0.0.1:"+port;
  const html=await fetch(base+"/");
  assert.equal(html.status,200);assert.match(await html.text(),/<canvas id="battle"/);
  for(const path of ["/styles.css","/app.js","/game/engine.js","/manifest.webmanifest","/sw.js","/assets/icon-512.png"]){
    const r=await fetch(base+path);assert.equal(r.status,200,path);await r.arrayBuffer();
  }
  const health=await fetch(base+"/api/health").then(r=>r.json());assert.equal(health.ok,true);assert.equal(health.store,postgres?"postgres":"sqlite");
  const raw=await fetch(base+"/.env");assert.equal(raw.status,404);
  console.log("HTTP smoke passed ["+process.version+", "+health.store+"]: page, build assets, server health, private files blocked.");
}finally{await server.close();}
