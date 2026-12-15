import {createServer} from "node:http";
import {readFile,stat} from "node:fs/promises";
import {resolve,extname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {randomBytes} from "node:crypto";
import {Game} from "../public/game/engine.js";
import {STANDARD_MAP,PRESETS,cleanMap,DT,VERSION,rules} from "../public/game/rules.js";
import {openStorage} from "./storage.js";
import {equal,hash,verify,bearer,newSession,cookie,handle,name,password,profile} from "./auth.js";

const root=fileURLToPath(new URL("../",import.meta.url));
const httpTypes={
  ".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",
  ".svg":"image/svg+xml",".png":"image/png",".webmanifest":"application/manifest+json; charset=utf-8",".txt":"text/plain; charset=utf-8",
};
const MAX_BODY=26000;
const TTL=30*60*1000;
const ROOM_LIMIT=20;
const error=(status,message)=>Object.assign(new Error(message),{status});
const isNum=s=>/^[1-9]\d{0,8}$/.test(s??"");
const options=(request,res,explicitOrigin)=>{
  const origin=request.headers.origin, host=request.headers.host;
  if(request.headers["sec-fetch-site"]==="cross-site")throw error(403,"只能在游戏自己的页面提交指令。");
  if(origin){
    let u;
    try {u=new URL(origin);}catch{throw error(403,"请求来源不正确。");}
    if(explicitOrigin?u.origin!==explicitOrigin:u.host!==host)throw error(403,"请求来源不正确。");
  }
  if(!String(request.headers["content-type"]).toLowerCase().startsWith("application/json"))throw error(415,"需要 JSON 格式。");
  res.setHeader("Cache-Control","no-store");
};
async function body(req) {
  if(Number(req.headers["content-length"])>MAX_BODY)throw error(413,"请求太大。");
  const all=[];let bytes=0;
  for await(const data of req){
    if((bytes+=data.length)>MAX_BODY)throw error(413,"请求太大。");
    all.push(data);
  }
  try {
    const out=JSON.parse(Buffer.concat(all).toString());
    if(!out||Array.isArray(out)||typeof out!=="object")throw new Error();
    return out;
  }catch{throw error(400,"JSON 内容无效。");}
}
function json(res,value,status=200){
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
  res.end(JSON.stringify(value));
}
function headers(res){
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Permissions-Policy","camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
}
const rival=t=>3-t;
const label=p=>p?{id:p.user.id,nickname:p.user.nickname,team:p.team,online:Date.now()-p.seen<7500}:null;

export async function createService({
  databaseUrl=process.env.DATABASE_URL||"",sqlitePath=resolve(process.env.DATA_DIR||join(root,"naval-data"),"local.sqlite"),
  production=process.env.NODE_ENV==="production",origin=process.env.PUBLIC_ORIGIN||"",
  invite=process.env.REGISTRATION_CODE||"",webRoot="",onlineRules={},clock=()=>Date.now(),
}={}){
  if(production&&!databaseUrl)throw new Error("生产环境需要设置 DATABASE_URL；不会创建临时账户库。");
  if(production&&(typeof invite!=="string"||invite.length<12))throw new Error("生产环境需要至少 12 个字符的 REGISTRATION_CODE。");
  if(origin){
    const site=new URL(origin);
    if(site.origin!==origin||(production&&site.protocol!=="https:"))throw new Error("PUBLIC_ORIGIN 须为站点外部地址，不带路径或结尾斜杠。");
  }
  if(!webRoot){
    try{await stat(join(root,"dist","index.html"));webRoot=join(root,"dist");}catch{webRoot=join(root,"public");}
  }
  const db=await openStorage({databaseUrl,sqlitePath});
  const setting=rules(onlineRules);
  const rooms=new Map(), limits=new Map(), seats=new Map(), authStamps=new Map();
  let closing=false, interval, lastTick=performance.now(), debt=0, seq=0,lastPrune=clock();
  function rate(bucket,key,max,ms){
    const id=bucket+":"+key, now=clock();
    let limit=limits.get(id);
    if(!limit||limit.until<=now){
      if(limits.size>=5000&&!limit)throw error(429,"请求过多，请稍候再试。");
      limit={n:0,until:now+ms};limits.set(id,limit);
    }
    if(++limit.n>max)throw error(429,"操作太频繁，请稍候再试。");
  }
  function findRoom(user){
    const id=seats.get(user.id);
    return rooms.get(id)??null;
  }
  function member(room,user){
    const p=room.members.find(m=>m.user.id===user.id);
    if(!p)throw error(403,"你不在这个房间。");
    p.seen=clock();p.user=user;room.last=clock();return p;
  }
  function brief(room){
    return {
      id:room.id,title:room.title,map:room.map.title,mapId:room.mapId,preset:room.preset,
      locked:!!room.secret,host:room.host,status:room.game?(room.game.winner===null?"active":"ended"):"waiting",
      seats:room.members.length,players:room.members.map(label),replayId:room.replayId??null,
      replayState:room.saveState??"",revision:room.revision??0,capacity:2,
    };
  }
  function view(room,user){
    const own=room.members.find(m=>m.user.id===user.id);
    return {room:brief(room),team:own?.team??null,
      game:room.frame||null,rules:room.game?room.settings:null};
  }
  function notify(room){
    room.frame=room.game?.snapshot()??null;
    room.revision=(room.revision??0)+1;
    for(const s of [...room.streams]){
      if(s.expires<=clock()||s.res.destroyed||s.res.writableEnded||s.res.writableLength>350000){
        s.res.end();room.streams.delete(s);continue;
      }
      const p=room.members.find(m=>m.user.id===s.user.id);
      if(!p){s.res.end();room.streams.delete(s);continue;}
      p.seen=clock();
      const payload=view(room,s.user);
      s.res.write("event: state\ndata: "+JSON.stringify(payload)+"\n\n");
    }
  }
  function closeStreams(room,userId=null){
    for(const s of [...room.streams])if(userId===null||s.user.id===userId){s.res.end();room.streams.delete(s);}
  }
  function closeStamp(stamp){
    for(const room of rooms.values())for(const s of [...room.streams])if(s.stamp===stamp){s.res.end();room.streams.delete(s);}
  }
  function remove(room){
    for(const p of room.members)if(seats.get(p.user.id)===room.id)seats.delete(p.user.id);
    closeStreams(room);rooms.delete(room.id);
  }
  function queueSave(room){
    if(!room.game||room.game.winner===null||room.replayId||room.saving||room.tryAfter>clock())return;
    room.finishedAt??=clock();
    if(room.retries>=5){room.saveState="failed";return;}
    room.retryRecord??=room.game.replay();
    room.saveState="pending";
    room.saving=db.saveReplay(room.roundKey,room.players,room.retryRecord,clock()).then(row=>{
      room.replayId=row.id;room.saveState="saved";
    }).catch(()=>{
      room.retries=(room.retries??0)+1;
      room.tryAfter=clock()+2000*room.retries;
      room.saveState=room.retries>=5?"failed":"pending";
    }).finally(()=>{
      room.saving=null;
      if(!closing&&rooms.has(room.id)){
        if(room.replayId&&!room.members.length)remove(room);
        else notify(room);
      }
    });
  }
  function tick(){
    const current=performance.now(), at=clock();
    debt+=Math.min(.35,(current-lastTick)/1000);lastTick=current;
    let steps=0;
    while(debt+1e-6>=DT&&steps<7){debt-=DT;steps++;}
    const broadcast=++seq%3===0;
    for(const room of rooms.values()){
      if(room.game?.winner===null){
        const missing=room.members.filter(p=>at-p.seen>90000);
        if(missing.length===2){
          room.game.commands.push([room.game.tick,1,{type:"end",winner:0,reason:"disconnect"}]);
          room.game.end(0,"disconnect");
        }else if(missing.length===1)room.game.forfeit(missing[0].team);
        for(let i=0;i<steps;i++)room.game.step();
      }
      if(room.game&&room.game.winner!==null)queueSave(room);
      if(broadcast&&(room.game?.winner===null||seq%30===0))notify(room);
      if((!room.game&&at-room.last>TTL)||(room.finishedAt&&at-room.finishedAt>300000))remove(room);
    }
    if(at-lastPrune>60000){
      lastPrune=at;
      for(const [k,v] of limits)if(v.until<=at)limits.delete(k);
      for(const [k,v] of authStamps)if(v.expires<=at||v.until<=at)authStamps.delete(k);
      db.prune(at).catch(()=>{});
    }
  }
  async function auth(req) {
    const stamp=bearer(req.headers);
    if(!stamp)return null;
    const now=clock(),cached=authStamps.get(stamp);
    if(cached&&cached.expires>now&&cached.until>now)return {user:cached.user,stamp,expires:cached.expires};
    const u=await db.userFor(stamp,now);
    if(!u)return null;
    const found={user:profile(u),stamp,expires:Number(u.expires),until:now+20000};
    if(authStamps.size<5000)authStamps.set(stamp,found);
    return found;
  }
  async function serve(req,res) {
    headers(res);
    const method=req.method;
    let url;
    try{url=new URL(req.url,"http://in-process");}catch{throw error(400,"路径无效。");}
    const path=url.pathname;
    if(path==="/api/health"&&method==="GET"){
      const ready=await db.health();
      return json(res,{ok:ready,store:db.mode,version:VERSION,transport:"sse+snapshot"},ready?200:503);
    }
    if(!path.startsWith("/api/")){
      if(method!=="GET"&&method!=="HEAD")throw error(405,"不支持这个方法。");
      const file=path==="/"||path==="/index.html"?"index.html":path.slice(1);
      if(!/^(?:index\.html|app\.js|styles\.css|sw\.js|manifest\.webmanifest|assets\/[a-zA-Z0-9_-]+\.(?:svg|png)|game\/[a-zA-Z0-9_-]+\.js)$/.test(file)){
        throw error(404,"页面不存在。");
      }
      let data;
      try{data=await readFile(join(webRoot,file));}catch{throw error(404,"文件不存在。");}
      res.writeHead(200,{"Content-Type":httpTypes[extname(file)],"Content-Length":data.length,
        "Cache-Control":file==="index.html"||file==="sw.js"?"no-cache":"public, max-age=300, must-revalidate"});
      return res.end(method==="HEAD"?undefined:data);
    }
    if(method==="POST")options(req,res,origin);
    else if(method!=="GET")throw error(405,"不支持这个方法。");

    if(method==="POST"&&(path==="/api/auth/register"||path==="/api/auth/login")){
      rate("authentication",req.socket.remoteAddress||"local",40,60000);
      const data=await body(req), id=handle(data.handle), pass=password(data.password);
      if(!id||!pass)throw error(400,"账号须为 3–24 位字母、数字、下划线或短横线；密码至少 8 位。");
      if(path.endsWith("register")){
        if(invite&&!equal(data.code,invite))throw error(403,"邀请码不匹配。");
        const nick=name(data.nickname)||id;
        if(await db.find(id))throw error(409,"这个账号已被注册。");
        const u=await db.createUser(id,nick,await hash(pass),clock());
        if(!u)throw error(409,"这个账号已被注册。");
        await newSession(db,u,res,production);
        return json(res,{user:profile(u)},201);
      }
      const u=await db.find(id);
      if(!await verify(pass,u?.secret))throw error(401,"账号或密码不正确。");
      await newSession(db,u,res,production);
      return json(res,{user:profile(u)});
    }
    const session=await auth(req);
    if(method==="GET"&&path==="/api/me")return json(res,{user:session?.user??null,invite:!!invite});
    if(!session)throw error(401,"请先登录。");
    const {user,stamp,expires}=session;
    if(method==="POST"&&path==="/api/auth/logout"){
      authStamps.delete(stamp);await db.revoke(stamp);closeStamp(stamp);
      res.setHeader("Set-Cookie",cookie("",production));return json(res,{ok:true});
    }
    if(method==="POST"&&path==="/api/profile"){
      const data=await body(req), nick=name(data.nickname);
      if(!nick)throw error(400,"昵称须为 1–24 个可见字符。");
      const updated=profile(await db.nickname(user.id,nick));
      for(const [k,v] of authStamps)if(v.user.id===user.id)authStamps.delete(k);
      const room=findRoom(user);
      if(room){member(room,updated);notify(room);}
      return json(res,{user:updated});
    }
    if(method==="GET"&&path==="/api/maps")return json(res,{maps:await db.maps()});
    if(method==="POST"&&path==="/api/maps"){
      rate("map",user.id,6,60000);
      if(await db.mapCount(user.id)>=40)throw error(409,"这个账号已达到 40 张发布地图的上限。");
      let map;
      try{map=cleanMap((await body(req)).map);}catch(e){if(e.status)throw e;throw error(400,e.message);}
      return json(res,{map:await db.publish(user.id,map,clock())},201);
    }
    const mapId=path.match(/^\/api\/maps\/([1-9]\d{0,8})$/)?.[1];
    if(method==="GET"&&mapId){
      const map=await db.map(+mapId);
      if(!map)throw error(404,"这张海图不存在。");
      return json(res,map);
    }
    if(method==="GET"&&path==="/api/replays")return json(res,{replays:await db.replays(user.id)});
    const repId=path.match(/^\/api\/replays\/([1-9]\d{0,8})$/)?.[1];
    if(method==="GET"&&repId){
      const record=await db.replay(user.id,+repId);
      if(!record)throw error(404,"没有这份可用回放。");
      return json(res,{replay:record});
    }
    if(method==="GET"&&path==="/api/rooms")return json(res,{rooms:[...rooms.values()].filter(x=>!x.game||x.game.winner===null).map(brief)});
    if(method==="GET"&&path==="/api/rooms/current"){
      const room=findRoom(user);
      return json(res,{room:room?brief(room):null});
    }
    if(method==="POST"&&path==="/api/rooms"){
      rate("create",user.id,5,60000);
      const data=await body(req), title=name(data.title,1,32);
      if(!title)throw error(400,"房间名须为 1–32 个可见字符。");
      const code=password(data.password??"",0,72);
      if(code===null)throw error(400,"房间密码过长。");
      const useMap=data.map==null||data.map===0?null:isNum(String(data.map))?await db.map(+data.map):null;
      if(!useMap&&data.map!=null&&data.map!==0)throw error(404,"这张海图未发布或不存在。");
      const secret=code?await hash(code):null;
      if(findRoom(user))throw error(409,"你已在房间里，请先返回或退出。");
      if(rooms.size>=ROOM_LIMIT)throw error(503,"所有房间都在使用，请稍候。");
      const id=randomBytes(5).toString("hex").toUpperCase();
      const preset=data.preset==="quick"?"quick":"standard";
      const room={id,title,secret,host:user.id,map:useMap?.map??STANDARD_MAP,mapId:useMap?.id??0,preset,
        settings:preset==="quick"?rules(PRESETS.quick):setting,
        members:[{user,team:1,seen:clock(),acks:new Map()}],streams:new Set(),last:clock()};
      rooms.set(id,room);seats.set(user.id,id);
      return json(res,view(room,user),201);
    }
    const match=path.match(/^\/api\/rooms\/([A-F0-9]{10})\/(join|leave|start|command|state|stream|save)$/);
    if(!match)throw error(404,"接口不存在。");
    const [,id,action]=match,room=rooms.get(id);
    if(!room)throw error(404,"房间已关闭或服务器刚重启。");
    if(method==="POST"&&action==="join"){
      if(findRoom(user)===room){member(room,user);return json(res,view(room,user));}
      if(room.game||room.members.length>=2)throw error(409,"房间已满或对局已开始。");
      rate("join",user.id,12,60000);
      const data=await body(req), pass=password(data.password??"",0,72);
      if(pass===null||(room.secret&&!await verify(pass,room.secret)))throw error(403,"房间密码不匹配。");
      if(!rooms.has(room.id)||room.game||room.members.length>=2||findRoom(user))throw error(409,"房间状态已变化，请刷新大厅。");
      room.members.push({user,team:rival(room.members[0].team),seen:clock(),acks:new Map()});
      seats.set(user.id,id);room.last=clock();notify(room);
      return json(res,view(room,user));
    }
    const p=member(room,user);
    if(method==="GET"&&action==="state"){
      rate("state",user.id,700,60000);return json(res,view(room,user));
    }
    if(method==="GET"&&action==="stream"){
      const owned=[...room.streams].filter(s=>s.user.id===user.id);
      if(owned.length>=2){owned[0].res.end();room.streams.delete(owned[0]);}
      res.writeHead(200,{"Content-Type":"text/event-stream; charset=utf-8","Cache-Control":"no-cache, no-transform","X-Accel-Buffering":"no"});
      res.flushHeaders();res.write("retry: 900\n\n");
      const client={user,stamp,expires,res};room.streams.add(client);
      res.on("close",()=>room.streams.delete(client));
      res.write("event: state\ndata: "+JSON.stringify(view(room,user))+"\n\n");
      return;
    }
    if(method!=="POST")throw error(405,"不支持这个方法。");
    if(action==="leave"){
      if(room.game?.winner===null){room.game.forfeit(p.team);queueSave(room);}
      room.members=room.members.filter(m=>m!==p);seats.delete(user.id);closeStreams(room,user.id);
      if(!room.members.length){
        if(!room.game||room.replayId)remove(room);
        else queueSave(room);
      }
      else{if(room.host===user.id)room.host=room.members[0].user.id;notify(room);}
      return json(res,{ok:true});
    }
    if(action==="start"){
      if(room.host!==user.id||room.members.length!==2||room.game)throw error(409,"只有房主能在两人就位时开局。");
      room.game=new Game({map:room.map,settings:room.settings});
      room.players=room.members.slice().sort((a,b)=>a.team-b.team).map(m=>m.user.id);
      room.roundKey=randomBytes(16).toString("hex");room.retries=0;
      notify(room);return json(res,view(room,user));
    }
    if(action==="save"){
      if(!room.game||room.game.winner===null)throw error(409,"对局结束后才能存回放。");
      rate("save",user.id,4,60000);
      room.retries=0;room.tryAfter=0;queueSave(room);return json(res,view(room,user));
    }
    if(action==="command"){
      if(!room.game)throw error(409,"比赛还没开始。");
      rate("move",user.id,500,60000);
      const data=await body(req);
      if(!room.members.includes(p)||room.game.winner!==null)throw error(409,"对局已结束或你已离开。");
      if(typeof data.id!=="string"||!/^[a-zA-Z0-9-]{8,64}$/.test(data.id))throw error(400,"缺少指令回执号。");
      if(p.acks.has(data.id))return json(res,p.acks.get(data.id));
      // A queue of multiple very large orders would stall the authoritative tick.
      if(data.command?.type==="move")rate("waypoints",user.id,22,4000);
      const result=room.game.command(p.team,data.command);
      p.acks.set(data.id,result);
      if(p.acks.size>144)p.acks.delete(p.acks.keys().next().value);
      return json(res,result);
    }
    throw error(404,"接口不存在。");
  }

  const server=createServer({requestTimeout:15000,headersTimeout:12000},(req,res)=>{
    serve(req,res).catch(err=>{
      if(res.headersSent){res.end();return;}
      if(!err.status)console.error("Request failed:",err.code||"internal");
      json(res,{error:err.status?err.message:"服务器暂时不可用，请稍后再试。"},err.status||503);
    });
  });
  interval=setInterval(tick,50);interval.unref();
  return {
    server,store:db.mode,
    async listen(port=0,host="127.0.0.1"){
      return await new Promise((ok,no)=>{
        server.once("error",no);
        server.listen(port,host,()=>{server.off("error",no);ok(server.address());});
      });
    },
    async close(){
      closing=true;clearInterval(interval);
      for(const r of rooms.values())closeStreams(r);
      await Promise.allSettled([...rooms.values()].map(r=>r.saving).filter(Boolean));
      await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
      await db.close();
    },
  };
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try {
    const app=await createService();
    const port=Number(process.env.PORT||3000);
    if(!Number.isInteger(port)||port<1||port>65535)throw Object.assign(new Error(),{code:"BAD_PORT"});
    const addr=await app.listen(port,process.env.HOST||"0.0.0.0");
    console.log("Tideline ready on "+addr.port+" ["+app.store+"]");
    for(const sig of ["SIGINT","SIGTERM"])process.once(sig,()=>app.close().then(()=>process.exit(0)));
  }catch(e){
    console.error("Tideline cannot start:",e.code||(/^(生产环境|PUBLIC_ORIGIN|DATABASE_URL|非本机|本地 SQLite)/.test(e.message)?e.message:"check database and deployment settings"));
    process.exitCode=1;
  }
}
