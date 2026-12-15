import test from "node:test";
import assert from "node:assert/strict";
import {isBuiltin} from "node:module";
import {createService} from "../server/index.js";
import {postgresConfig} from "../server/storage.js";
import {fullScenario} from "./scenario.js";
test("production refuses to create a temporary database or operate without a club code",async()=>{
  await assert.rejects(createService({production:true,databaseUrl:""}),/DATABASE_URL/);
  await assert.rejects(createService({production:true,databaseUrl:"postgres:\/\/example@neon.example\/test",invite:""}),/REGISTRATION_CODE/);
});
test("Neon configuration validates server TLS and strips URI overrides; only loopback may opt out",()=>{
  const args=postgresConfig("postgresql://demo:local%21@example.invalid/test?sslmode=require&channel_binding=require&host=malicious.invalid");
  assert.equal(args.host,"example.invalid");assert.equal(args.password,"local!");
  assert.deepEqual(args.ssl,{rejectUnauthorized:true,minVersion:"TLSv1.2"});
  assert.equal(args.enableChannelBinding,true);
  assert.throws(()=>postgresConfig("postgresql://demo@host.test/test?sslmode=disable"),/证书/);
  assert.equal(postgresConfig("postgresql://demo@127.0.0.1/test?sslmode=disable").ssl,false);
});
const sqliteAvailable=isBuiltin("node:sqlite");
test("runtime without SQLite gives a clear local setup error", {skip:sqliteAvailable},async()=>{
  await assert.rejects(createService({production:false,databaseUrl:"",sqlitePath:":memory:"}),/SQLite.*22\.15/);
});
test("SQLite: auth, rooms, SSE, reconnect, replay access and published maps", {skip:!sqliteAvailable},async()=>{
  await fullScenario();
});
