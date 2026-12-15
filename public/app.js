import {STANDARD_MAP,PRESETS,STANDARD,GROUPS,TYPES,STYLES,TEAM,SIZE,DT,cleanMap,rules,clamp} from "./game/rules.js";
import {Game,createPlayback} from "./game/engine.js";
import {Atlas} from "./game/atlas.js";
import {BattleCamera,bindHelm,OrderDraft} from "./game/helm.js";
import {$,$$,el,text,mount,icon,button,api,field,option,muted,load,store,amount,time,date,LiveRoom} from "./game/ui.js";
import {previewScene} from "./game/sea3d.js";
import {soundState,setSound,tune,unlock,ocean,soundLevels,volume} from "./game/sound.js";

const dialog=$("#dialog"),modalBody=$("#dialog-body");
const board=new Atlas($("#battle")),chart=new Atlas($("#chart"),{editor:true}),intent=new OrderDraft;
const hero=previewScene($("#title-sea"),new BattleCamera());
board.spare=load("spare-fx",false)===true;
let screen="home",user=null,invite=false,service=false,live=null,room=null,lastRoom=null,sharedMaps=[];
let orbitTween=null,session=null,config=rules(load("rules",STANDARD));
let draft=load("draft",null);
try{draft=cleanMap(draft);}catch{draft=structuredClone(STANDARD_MAP);}
let paint="camp",selectMore=false,selected=new Set(),inspected=0,roleOpen=false;
let installEvent=null,lobbyTicket=0,toastTimer=0,modalFlow=0,roleKey="",eventKey="",roomKey="",listKey="";
const guideText=[
  "购兵后会自动选中。点一下海图先看航点，再点「下达」或点同一处确认；撤销不会发出指令。",
  "桌面可以左键拖框、右键下达，滚轮缩放，中键拖动转动海域。手机可用双指旋转、俯仰或缩放，点罗盘也能转视角。",
  "单位进入中立营地或潮灯即可开始占领。双方可以同时累积；某一方离开或全部阵亡，该方进度归零。",
  "营地拿下后可选择攻击型、中间型或防守型。防守型会挡住对方，潮灯则会作用于范围内所有敌方单位。",
  "补给每 30 秒到账，水炮兵的范围水纹会波及己方。击破对方总基地获胜。同一局到时仍未分胜负则记为平局。",
  "键盘：1 / 2 / 3 购买，A 全选，Enter 下达，Esc 撤销待发航点，空格暂停，Q / E 转视角；Shift 可加选。",
];
function notice(s,bad=false){
  const toast=$("#toast");text(toast,s);toast.className=bad?"on bad":"on";
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.className="",3000);
}
function modal(title,tag="潮汐战线",kind=""){
  dialog.dataset.kind=kind;
  const id=++modalFlow;
  text($("#dialog-title"),title);text($("#dialog-tag"),tag);
  mount(modalBody);if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  return id;
}
function dismiss(){modalFlow++;if(dialog.open)dialog.close();}
$("#close-dialog").onclick=dismiss;
dialog.addEventListener("cancel",e=>{e.preventDefault();dismiss();});
function show(name){
  if(screen!==name){
    if(screen==="game"&&name!=="game"&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    $("#"+screen).hidden=true;screen=name;$("#"+screen).hidden=false;document.body.dataset.view=screen;
    ocean(name==="game");window.scrollTo(0,0);
  }
}
function updateAccount(){
  const p=$("#profile");text($("span",p),user?user.nickname+" #"+user.id:"登录");p.title=user?user.handle:"登录或注册";
  const light=$("#online-light");light.classList.toggle("ok",!!service);
  text($("#online-label"),service?"联机服务在线":"单机可用");
}
async function checkServer(){
  try{const me=await api("/me");user=me.user;invite=me.invite;service=true;}
  catch{service=false;}finally{updateAccount();}
}
function formFeedback(f,fn){
  const err=el("p","feedback");err.setAttribute("role","alert");f.append(err);
  f.onsubmit=async e=>{
    e.preventDefault();const version=modalFlow;const buttons=$$("button",f);
    for(const b of buttons)b.disabled=true;
    text(err,"");
    try{await fn(Object.fromEntries(new FormData(f)),version);}
    catch(e){if(modalFlow===version)text(err,e.message);}
    finally{for(const b of buttons)b.disabled=false;}
  };
  return f;
}
function authDialog(done=null,startMode="login"){
  let registration=startMode==="register";
  function draw(){
    modal(registration?"创建账号":"登录港口","舰队账号");
    const tabs=el("div","form-tab",[
      button("登录",()=>{registration=false;draw();},registration?"secondary":"primary"),
      button("注册",()=>{registration=true;draw();},registration?"primary":"secondary")
    ]);
    const f=el("form","stack");
    const [account]=field("账号","handle",{max:24,autocomplete:"username"});
    const [pw,input]=field("密码","password",{type:"password",max:100,autocomplete:registration?"new-password":"current-password"});
    input.minLength=8;f.append(account);
    if(registration){
      const [nick]=field("昵称（可选）","nickname",{max:24,required:false,autocomplete:"nickname"});f.append(nick);
    }
    f.append(pw);
    if(registration&&invite){const [code]=field("邀请码","code",{type:"password",autocomplete:"off"});f.append(code);}
    const submit=el("button","primary",[registration?"注册并登录":"登录"]);
    f.append(submit);
    formFeedback(f,async (data,v)=>{
      const result=await api(registration?"/auth/register":"/auth/login",data);
      user=result.user;service=true;updateAccount();
      if(modalFlow!==v)return;
      dismiss();notice("欢迎，"+user.nickname);
      if(done)await done();
    });
    modalBody.append(tabs,f);
    if(registration)modalBody.append(muted("只有登录后才能加入联机房间或发布海图。"));
  }
  draw();
}
function profile(){
  if(!user){void checkServer().then(()=>{if(user)profile();else authDialog();});return;}
  modal("个人资料","ID "+user.id);
  const [name]=field("显示昵称","nickname",{value:user.nickname,max:24});
  const submit=el("button","primary",["保存昵称"]);
  const logout=button("退出登录",async ()=>{
    try{await api("/auth/logout",{});user=null;live?.close();live=null;room=null;lastRoom=null;updateAccount();dismiss();show("home");notice("已退出登录。");}
    catch(e){notice(e.message,true);}
  },"secondary");
  if(session?.mode==="online"&&session.frame.winner===null)logout.disabled=true;
  const f=el("form","stack",[name,el("div","actions",[submit,logout])]);
  formFeedback(f,async(data,v)=>{user=(await api("/profile",data)).user;updateAccount();if(v===modalFlow)dismiss();notice("昵称已保存。");});
  modalBody.append(muted("账号："+user.handle),f);
}
function guide(){
  modal("第一次出航","操作与规则");
  const list=el("ol","rule-list",guideText.map(x=>el("li","",[x])));
  const levels=soundLevels(),mix=el("div","mix-settings");
  for(const [key,caption] of [["master","总音量"],["effects","操作与战斗"],["ocean","海面环境"]]){
    const range=el("input"),read=el("output","",[Math.round(levels[key]*100)+"%"]);
    Object.assign(range,{type:"range",min:"0",max:"100",value:String(Math.round(levels[key]*100))});
    range.setAttribute("aria-label",caption);
    range.oninput=()=>{volume(key,Number(range.value)/100);text(read,range.value+"%");};
    mix.append(el("label","mix-row",[el("span","",[caption]),range,read]));
  }
  const option=el("input");Object.assign(option,{type:"checkbox",checked:board.spare});
  option.onchange=()=>{board.spare=option.checked;store("spare-fx",option.checked);};
  mix.append(el("label","motion-row",[option,"简洁画面（减少水面、航迹和粒子效果）"]));
  modalBody.append(el("h3","mix-title",["声音与画面"]),mix,list);
}
function tuning(){
  modal("单机调参","规则试验");
  const count=GROUPS.reduce((n,g)=>n+g.fields.length,0);
  const form=el("form","stack"), preset=el("select");
  preset.setAttribute("aria-label","规则预设");preset.append(option("current","当前规则"),option("standard","标准"),option("quick","快节奏"),option("training","练习"));
  const values=new Map();
  form.append(muted(count+" 项参数。保存后用于下一局单机；联机使用服务器统一规则。"),preset);
  for(const g of GROUPS){
    const group=el("details","tuning-group",[el("summary","",[g.label])]);
    const children=el("div","tuning-fields");
    for(const q of g.fields){
      const i=el("input");Object.assign(i,{type:"number",min:q.min,max:q.max,step:q.step,value:config[g.id][q.key],required:true});
      values.set(g.id+"."+q.key,i);children.append(el("label","",[q.label,i]));
    }
    group.append(children);form.append(group);
  }
  preset.onchange=()=>{const r=PRESETS[preset.value]||config;for(const [k,input] of values){const [g,f]=k.split(".");input.value=r[g][f];}};
  const save=el("button","primary",["保存规则"]);form.append(save);
  formFeedback(form,()=>{
    const candidate={};
    for(const [k,input] of values){const [g,f]=k.split(".");(candidate[g]??={})[f]=input.valueAsNumber;}
    config=rules(candidate);
    const persisted=store("rules",config);dismiss();notice(persisted?"已保存，下一局单机生效。":"规则已生效，但此浏览器无法跨刷新保存。");
  });
  modalBody.append(form);
}

function secureAction(fn){if(user){void fn();return;}authDialog(fn);}
async function goLobby(){
  show("lobby");
  if(!user)await checkServer();
  if(!user){authDialog(goLobby);return;}
  await refreshLobby();
}
async function refreshLobby(){
  if(!user)return;
  const run=++lobbyTicket;
  if(!$("#room-list").childElementCount)$("#room-list").append(el("p","empty",["正在读取房间…"]));
  try{
    const [a,b,c]=await Promise.all([api("/rooms"),api("/maps"),api("/rooms/current")]);
    if(run!==lobbyTicket)return;
    sharedMaps=b.maps;lastRoom=c.room;
    if(!live)room=c.room;
    drawLobby(a.rooms,b.maps);drawRoom();
  }catch(e){
    if(run!==lobbyTicket)return;
    if(e.status===401){user=null;updateAccount();authDialog(goLobby);}
    listKey="";mount($("#room-list"),el("p","empty",[e.message]));mount($("#map-list"),el("p","empty",["没有取得公开海图。"]));
  }
}
function drawLobby(rooms,maps){
  const key=JSON.stringify([rooms.map(r=>[r.id,r.title,r.map,r.status,r.locked,r.seats,r.preset]),maps,lastRoom?.id]);
  if(listKey===key)return;listKey=key;
  text($("#room-count"),rooms.length);
  mount($("#room-list"),rooms.length?rooms.map(r=>{
    const current=lastRoom?.id===r.id;
    const join=button(current?"返回":r.status==="active"?"对局中":r.seats>=2?"已满":"加入",()=>joinRoom(r),current?"primary":"secondary small");
    join.disabled=!current&&(r.status==="active"||r.seats>=2);
    return el("div","row",[el("div","row-name",[el("strong","",[r.title]),el("small","",[r.map+" · "+(r.preset==="quick"?"快节奏 · ":"")+r.seats+"/2"+(r.locked?" · 有密码":"")])]),join]);
  }):el("p","empty",["还没有公开房间。开一间，邀请另一位玩家加入。"]));
  mount($("#map-list"),maps.length?maps.map(m=>el("div","row",[
    el("div","row-name",[el("strong","",[m.title]),el("small","",["#"+m.id+" · "+m.author])]),
    button("用此图开房",()=>roomDialog(m.id),"secondary small"),
  ])):el("p","empty",["还没有公开海图。你可以发布第一张。"]));
}
function drawRoom(){
  const card=$("#room-card");
  if(!room){roomKey="";card.hidden=true;mount(card);return;}
  const key=JSON.stringify([room.id,room.title,room.status,room.host,room.players,room.locked,user?.id]);
  if(key===roomKey&&!card.hidden)return;roomKey=key;
  card.hidden=false;
  const seat=t=>{
    const p=room.players.find(x=>x.team===t);
    return el("div","slot",[el("i","team-dot team-"+(t===1?"one":"two")),el("b","",[p?.nickname??"等待加入"]),
      el("small","muted",[p?("ID "+p.id+(p.online?" · 已就位":" · 重连中")):TEAM[t]])]);
  };
  const start=button("开始对局",async ()=>{
    try{const v=await api("/rooms/"+room.id+"/start",{});openRoom(v);}
    catch(e){notice(e.message,true);}
  },"primary","play");
  const host=room.host===user?.id;start.disabled=room.seats!==2||!host;
  const actions=room.status==="waiting"?[start,button("退出房间",()=>leaveRoom(),"secondary")]:
    [button(room.status==="active"?"返回对局":"回看战况",()=>resumeRoom(room.id),"primary"),button("退出房间",()=>confirmLeave(true),"secondary")];
  const line=el("div","room-header",[
    el("div","",[el("h3","",[room.title]),muted(room.map+" · "+(room.preset==="quick"?"快节奏":"标准")+" · "+room.id+(room.locked?" · 密码房":""))]),
    el("div","actions",actions),
  ]);
  mount(card,line,el("div","room-members",[seat(1),seat(2)]),
    room.status==="waiting"?muted(room.seats===2?(host?"两人已就位，可以开局。":"等待房主开局。"):"等待朋友在大厅找到这个房间。"):[]);
}
function roomDialog(initial=0){
  if(!user){authDialog(()=>goLobby());return;}
  if(room){resumeRoom(room.id);return;}
  modal("开房间","在线港口");
  const [t]=field("房间名","title",{max:32,placeholder:"折光海峡小队"});
  const [p]=field("房间密码（可选）","password",{type:"password",required:false,max:48,autocomplete:"new-password"});
  const choice=el("select");choice.name="map";
  choice.append(option(0,"官方 · 折光海峡"),...sharedMaps.map(m=>option(m.id,m.title+" · "+m.author)));choice.value=String(initial);
  if(!choice.value)choice.value="0";
  const pace=el("select","",[option("standard","标准 · 原始数值"),option("quick","快节奏 · 更短的占领和局时")]);pace.name="preset";
  const f=el("form","stack",[t,el("label","",["海图",choice]),el("label","",["对局节奏",pace]),p,el("button","primary",["创建房间"])]);
  formFeedback(f,async(data,v)=>{data.map=Number(data.map);const r=await api("/rooms",data);if(v===modalFlow)dismiss();openRoom(r);});
  modalBody.append(f);
}
function joinRoom(row){
  if(lastRoom?.id===row.id){void resumeRoom(row.id);return;}
  if(!row.locked){void api("/rooms/"+row.id+"/join",{}).then(openRoom).catch(e=>notice(e.message,true));return;}
  modal("加入密码房","在线港口");const [p]=field("房间密码","password",{type:"password",autocomplete:"off",max:48});
  const f=el("form","stack",[muted(row.title),p,el("button","primary",["加入"])]);
  formFeedback(f,async(data,v)=>{const r=await api("/rooms/"+row.id+"/join",data);if(v===modalFlow)dismiss();openRoom(r);});
  modalBody.append(f);
}
function openRoom(v){
  const id=v.room.id;ingestRoom(v);
  if(!live||live.id!==id){
    live?.close();
    live=new LiveRoom(id,ingestRoom,connection,msg=>{
      live=null;room=null;lastRoom=null;session=null;show("lobby");drawRoom();notice(msg,true);void refreshLobby();
    });
  }
}
function connection(s){text($("#connection"),s);$("#connection").classList.toggle("warn",!s.startsWith("实时"));}
function ingestRoom(v){
  room=lastRoom=v.room;
  if(v.game){
    if(session?.roomId!==room.id||session.mode!=="online"){
      begin({mode:"online",roomId:room.id,team:v.team,frame:v.game,settings:v.rules});
    }else session.frame=v.game;
    if(dialog.open&&session.finished&&$("#replay-after")){
      const b=$("#replay-after");b.disabled=!room.replayId;
      text(b,room.replayId?"查看回放":room.replayState==="failed"?"存档失败":"正在保存回放");
      $("#retry-save").hidden=room.replayState!=="failed";
    }
  }else if(screen==="lobby")drawRoom();
}
async function resumeRoom(id){
  try{const v=await api("/rooms/"+id+"/state");openRoom(v);}
  catch(e){notice(e.message,true);void refreshLobby();}
}
async function leaveRoom(){
  if(!room)return;
  try{
    await api("/rooms/"+room.id+"/leave",{});
    live?.close();live=null;room=null;lastRoom=null;session=null;dismiss();show("lobby");drawRoom();await refreshLobby();
  }catch(e){notice(e.message,true);}
}
function confirmLeave(online=false){
  if(!online&&!session){show("home");return;}
  if(online&&!room){session=null;show("lobby");return;}
  if(session?.mode==="replay"){session=null;show("home");return;}
  const active=online?room.status==="active":session?.frame.winner===null;
  if(!active){if(online){void leaveRoom();}else {session=null;show("home");}return;}
  modal(online?"认负离开？":"离开单机对局？","对局进行中");
  modalBody.append(muted(online?"离开会判对方获胜。本菜单以外的临时断线可回到原房间。":"这一局的进度不会保留。"),
    el("div","actions",[button("继续对局",dismiss,"secondary"),button(online?"认负离开":"结束对局",()=>{
      if(online)void leaveRoom();else{session=null;dismiss();show("home");}
    },"primary")]));
}

function begin(args){
  session={...args,paused:false,speed:1,acc:0,lastEvent:0,log:[],shown:false,lastPanelAt:0,born:new Map(),selectionRev:0,allUntil:0,ackId:0,receipt:null,announcementUntil:0};
  board.reset();orbitTween=null;resetInput();intent.cancel();selected=new Set();selectMore=false;inspected=0;roleOpen=false;roleKey=eventKey="";
  $("#game").dataset.mode=args.mode;syncCamera();
  clearTimeout(toastTimer);$("#toast").className="";
  const replay=args.mode==="replay",online=args.mode==="online";
  $("#replay-tools").hidden=!replay;$("#shipyard").hidden=replay;$("#board-veil").hidden=true;
  $("#pause").hidden=online;$("#speed").hidden=online;
  $("#pause").textContent="暂停";$("#speed").textContent="1×";
  $("#select-all").hidden=$("#add-select").hidden=$("#clear-select").hidden=replay;
  $("#add-select").setAttribute("aria-pressed","false");
  text($("#game-mode"),online?"实时对战":replay?"战况回放":"单人出航");
  text($("#game-title"),args.frame.title);
  text($("#my-team"),replay?"回放":TEAM[args.team]);
  connection(online?"连接中":replay?"本地回看":"本地对局");
  $("#connection").classList.remove("warn");gameUnits();
  if(replay){const s=$("#seek");s.max=args.record.finished;s.value=0;s.disabled=false;}
  show("game");ocean(true);
  const r=battle.getBoundingClientRect();board.camera.viewport(r.width,r.height);if(!replay)board.camera.focus(args.team);syncCamera();
  if(!replay&&args.frame.time<3){tune("launch");announcement("出航",args.frame.title,1.5,"launch");}
  else $("#battle-announcement").hidden=true;
  panel(true);board.draw(session.frame,selected,inspected,0);
}
function newSolo(map=STANDARD_MAP, testRules=config){
  const actual=rules(testRules),g=new Game({map,settings:actual,ai:true});
  dismiss();begin({mode:"solo",game:g,team:1,frame:g.snapshot(),settings:actual,map});
}
const buyButton={};
function gameUnits(){
  mount($("#buy-units"),Object.entries(TYPES).map(([kind,t],i)=>{
    const p=el("span","",[el("strong","",[t.name]),el("small","",[t.description])]);
    const hint=el("span","",[el("b","",[amount(session.settings[kind].price)]),el("kbd","",[String(i+1)])]);
    const b=el("button","unit-buy",[el("i","tile-icon",[icon(t.icon)]),p,hint]);
    b.type="button";b.dataset.buy=kind;b.title=t.description;b.onclick=()=>buy(kind);buyButton[kind]=b;return b;
  }));
}
let commandInFlight=0;
async function order(raw){
  const current=session;
  if(!current||current.mode==="replay"||current.frame.winner!==null)return false;
  const selectionRev=current.selectionRev;
  try{
    if(current.mode==="online"&&(!live||commandInFlight>=8))throw new Error("等待上一条指令的回执。");
    const r=current.mode==="solo"?current.game.command(current.team,raw):await (async()=>{
      commandInFlight++;try{return await live.send(raw);}finally{commandInFlight--;}
    })();
    if(session!==current)return false;
    if(!r.ok){notice(r.error,true);return false;}
    if(raw.type==="buy"&&r.id){
      // The online snapshot carrying the spawn can arrive after this ack.
      const now=performance.now();
      session.born.set(r.id,now+1600);
      if(session.allUntil>=now)selected.add(r.id);
      else if(session.selectionRev===selectionRev){intent.cancel();selected=new Set([r.id]);}
      tune("buy");
    }
    if(current.mode==="solo")current.frame=current.game.snapshot();
    panel(true);return true;
  }catch(e){notice(e.message,true);return false;}
}
function buy(kind){if(buyButton[kind]?.disabled)return;void order({type:"buy",kind});}
const units=()=>session?.frame.units.filter(u=>u.team===session.team)??[];
function manualSelection(){intent.cancel();if(session){session.selectionRev++;session.allUntil=0;}}
function all(){
  if(!session||session.mode==="replay")return;
  manualSelection();session.allUntil=performance.now()+1500;
  selected=new Set([...units().map(u=>u.id),...session.born.keys()]);
  panel(true);tune("select");
}
function clear(){manualSelection();selected.clear();panel(true);}
function setAdd(){selectMore=!selectMore;$("#add-select").setAttribute("aria-pressed",String(selectMore));}
const battle=$("#battle");
function screenGap(pointer,ground,roof){
  const h=clamp(pointer.y,Math.min(ground.y,roof.y),Math.max(ground.y,roof.y));
  return Math.hypot(pointer.x-ground.x,pointer.y-h);
}
function targetAt(p){
  const at=board.screen(p),scene=board.scene?.ok,scale=board.camera.transform(board.camera.width,board.camera.height).s;
  return session.frame.sites.map(s=>{
    const h=scene?(s.kind==="beacon"?.57:s.kind==="base"?.53:.35):0;
    const d=screenGap(at,board.screen(s),board.screen(s,h));
    return [s,d,Math.max(s.radius*.75*scale,15)];
  }).filter(([,d,r])=>d<r).sort((a,b)=>a[1]/a[2]-b[1]/b[2])[0]?.[0]??null;
}
function playable(){return session&&session.mode!=="replay"&&session.frame.winner===null;}
function aimFor(p,site){
  const kind=site?(site.owner&&site.owner!==session.team?"attack":site.owner===0?"capture":"move"):"move";
  return {x:site?.x??p.x,y:site?.y??p.y,site:site?.id??0,kind,title:site?siteName(site):cellName(p)};
}
function cellName({x,y}){return String.fromCharCode(65+clamp(Math.floor(x),0,12))+(clamp(Math.floor(y),0,12)+1)+" 航区";}
function stageOrder(p,site,instant=false){
  const prev=intent.value,next=aimFor(p,site);
  const same=prev&&(prev.site&&prev.site===next.site||!prev.site&&!next.site&&Math.hypot(prev.x-next.x,prev.y-next.y)<.2);
  if(same){void confirmOrder();return;}
  intent.aim(next,[...selected]);panel(true);
  if(instant)void confirmOrder();
  else {board.signal("aim",next.x,next.y);tune("aim");}
}
async function confirmOrder(){
  if(!playable())return;
  const current=session,old=intent.value,rev=current.selectionRev;
  const ids=new Set([...units().map(u=>u.id),...current.born.keys()]);
  const cmd=intent.command(ids);
  intent.cancel();
  if(!cmd){panel(true);return;}
  const id=++current.ackId,pan=clamp((cmd.x-6.5)/11,-.65,.65);
  current.receipt={pending:true,until:performance.now()+6000};
  board.signal("order",cmd.x,cmd.y);tune("order",pan);panel(true);
  const ok=await order(cmd);
  if(session!==current)return;
  if(current.ackId===id)current.receipt=ok?{pending:false,until:performance.now()+1050}:null;
  board.signal(ok?"reply":"reject",cmd.x,cmd.y);tune(ok?"reply":"deny",pan);panel(true);
  if(!ok&&session===current&&playable()&&!intent.value&&current.selectionRev===rev){
    intent.aim(old,cmd.ids);panel(true);
  }
}
function cancelOrder(){
  const p=intent.value;
  if(p){board.signal("cancel",p.x,p.y);tune("cancel");}
  intent.cancel();panel(true);
}
function hit(p,opt={}){
  if(!session)return;
  const sc=board.camera.transform(board.camera.width,board.camera.height).s;
  const sr=1/Math.max(1,sc);
  const radius=opt.keys?.31:Math.max(.135,(opt.pointerType==="touch"?16:11)*sr);
  const plan=intent.value;
  const site=targetAt(p);
  // Once a destination is staged, a second tap at its marker confirms it.
  if(playable()&&plan&&((site&&plan.site===site.id)||(!plan.site&&Math.hypot(p.x-plan.x,p.y-plan.y)<radius))){
    void confirmOrder();return;
  }
  const cursor=board.screen(p);
  const target=opt.quick?null:units().map(u=>{
    const q=board.point(u),height=board.scene?.ok ? .20 : 0;
    return [u,Math.min(screenGap(cursor,board.screen(q),board.screen(q,height)),
      screenGap(cursor,board.screen(u),board.screen(u,height))+radius*sc*.20)];
  }).filter(t=>t[1]<radius*sc).sort((a,b)=>a[1]-b[1])[0]?.[0];
  if(p.outside&&!target&&!site)return;
  if(target&&playable()){
    manualSelection();
    if(selectMore||opt.add){if(selected.has(target.id))selected.delete(target.id);else selected.add(target.id);}
    else selected=new Set([target.id]);
    tune("select");panel(true);return;
  }
  if(site)inspected=site.id;
  if(playable()&&selected.size)stageOrder(p,site,opt.quick);
  else panel(true);
}
function pickBox(corners,add){
  if(!playable())return;
  const contained=units().filter(u=>{
    const p=board.point(u),cross=corners.map((a,i)=>{
      const b=corners[(i+1)%corners.length];
      return (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
    });
    return cross.every(x=>x>=0)||cross.every(x=>x<=0);
  });
  manualSelection();if(!selectMore&&!add)selected.clear();
  for(const u of contained)selected.add(u.id);
  panel(true);if(contained.length)tune("select");
}
function syncCamera(){
  const z=board.camera.zoom;
  const d=battle.dataset;d.cameraX=board.camera.x;d.cameraY=board.camera.y;d.cameraZoom=z;
  d.cameraYaw=board.camera.yaw;d.cameraPitch=board.camera.pitch??"";
  const bearing=$("#helm-bearing");bearing.style.setProperty("--yaw",(-board.camera.yaw)+"rad");
  text($("#zoom-reset"),z===1?"全图":(Math.round(z*10)/10)+"×");
  $("#zoom-out").disabled=z===1;
  $("#zoom-in").disabled=z>=3.1;
}
const resetInput=bindHelm({canvas:battle,atlas:board,active:()=>screen==="game"&&!!session&&!dialog.open,
  boxAllowed:(touch,add)=>playable()&&(!touch||selectMore||add),pick:hit,box:pickBox,changed:()=>{orbitTween=null;syncCamera();}});
let focusedCell={x:6.5,y:6.5};
battle.addEventListener("keydown",e=>{
  const m={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(m){
    e.preventDefault();focusedCell={x:clamp(focusedCell.x+m[0],.5,12.5),y:clamp(focusedCell.y+m[1],.5,12.5)};
    board.route={...focusedCell,until:board.elapse+.8};
  }
  if(e.key==="Enter"){e.preventDefault();if(intent.value)void confirmOrder();else hit(focusedCell,{keys:true});}
});
function togglePause(){
  if(!session||session.mode==="online"||session.frame.winner!==null&&!session.playback)return;
  session.paused=!session.paused;text($("#pause"),session.paused?"继续":"暂停");
  $("#board-veil").hidden=!session.paused||session.mode==="replay";
  panel(true);
}
function cycleSpeed(){
  if(!session||session.mode==="online")return;
  session.speed=session.speed===1?2:session.speed===2?4:1;text($("#speed"),session.speed+"×");
}
function focusedSite(){
  const f=session.frame;
  return f.sites.find(s=>s.id===inspected)??f.sites.find(s=>s.choice&&s.owner===session.team)??null;
}
function siteName(p){return p.kind==="base"?TEAM[p.team]+"总基地":p.kind==="beacon"?"潮灯 "+p.id:"营地 "+p.id;}
function eventLine(e,frame){
  const p=frame.sites.find(p=>p.id===e.site);
  switch(e.kind){
    case "capture":return TEAM[e.team]+"占领"+siteName(p)+" · +"+amount(e.bonus);
    case "neutral":return siteName(p)+"已失守，恢复中立";
    case "supply":return "补给抵达 · +"+amount(e.bonus);
    case "role":return siteName(p)+"调整为"+STYLES[e.role].name;
    case "end":return e.team?TEAM[e.team]+"获胜":"对局平局";
    default:return null;
  }
}
function placeOrder(active){
  const elem=$("#order-focus"),{x,y}=board.screen(active),w=board.camera.width,h=board.camera.height;
  const wide=w>680,p=wide?111:102;
  const left=Math.round(clamp(x,p,w-p)),top=Math.round(clamp(y+(y<145?48:-60),97,h-(wide?144:218)));
  if(elem.dataset.left!==String(left)){elem.style.left=left+"px";elem.dataset.left=left;}
  if(elem.dataset.top!==String(top)){elem.style.top=top+"px";elem.dataset.top=top;}
}
const mini=$("#mini-map"),miniContext=mini.getContext("2d");
function paintMini(f){
  const c=miniContext,w=mini.width,h=mini.height;
  c.clearRect(0,0,w,h);c.fillStyle="#081d2aea";c.fillRect(0,0,w,h);
  const S=Math.min(w,h-10)/SIZE*.88,gx=(w-S*SIZE)/2,gy=(h-S*SIZE)/2;
  c.strokeStyle="#90d0c044";c.lineWidth=1.5;c.strokeRect(gx,gy,S*SIZE,S*SIZE);
  for(const p of f.sites){
    c.fillStyle=p.owner===1?"#71e1cc":p.owner===2?"#fd9e82":"#bfbe97";c.beginPath();
    if(p.kind==="base")c.rect(gx+p.x*S-4,gy+p.y*S-4,8,8);
    else c.arc(gx+p.x*S,gy+p.y*S,p.kind==="beacon"?3:2.6,0,Math.PI*2);
    c.fill();
  }
  for(const u of f.units){c.fillStyle=u.team===1?"#7ce5d2":"#fd9b88";c.fillRect(gx+u.x*S-1,gy+u.y*S-1,2.9,2.9);}
  c.save();c.beginPath();c.rect(gx,gy,S*SIZE,S*SIZE);c.clip();c.beginPath();
  [[0,0],[1,0],[1,1],[0,1]].forEach(([x,y],i)=>{
    const p=board.camera.world(x,y,false),nx=gx+p.x*S,ny=gy+p.y*S;
    if(i)c.lineTo(nx,ny);else c.moveTo(nx,ny);
  });
  c.closePath();c.strokeStyle="#f0f3d1b6";c.lineWidth=1.8;c.stroke();c.restore();
}
mini.addEventListener("pointerup",e=>{
  const r=mini.getBoundingClientRect(),s=Math.min(mini.width,mini.height-10)/SIZE*.88;
  const x=(e.clientX-r.left)*mini.width/r.width,y=(e.clientY-r.top)*mini.height/r.height;
  orbitTween=null;board.camera.zoom=Math.max(1.55,board.camera.zoom);
  board.camera.x=(x-(mini.width-s*SIZE)/2)/s;board.camera.y=(y-(mini.height-s*SIZE)/2)/s;
  board.camera.constrain();syncCamera();tune("select");
});
function announcement(title,caption,seconds,kind){
  const banner=$("#battle-announcement");
  text($("b",banner),title);text($("small",banner),caption);banner.dataset.tone=kind;
  banner.hidden=false;session.announcementUntil=performance.now()+seconds*1000;
}
function panel(force=false){
  if(!session||screen!=="game")return;
  const now=performance.now();if(!force&&now-session.lastPanelAt<115)return;session.lastPanelAt=now;
  const f=session.frame, replay=session.mode==="replay", team=session.team;
  if(session.announcementUntil&&now>session.announcementUntil){$("#battle-announcement").hidden=true;session.announcementUntil=0;}
  if(session.receipt&&now>session.receipt.until)session.receipt=null;
  text($("#money"),replay?"—":amount(f.money[team]));text($("#match-clock"),time(f.time));text($("#supply-clock"),time(Math.ceil(f.next)));
  text($("#unit-count"),units().length+" / "+session.settings.match.maxUnits);
  const alive=new Set(units().map(u=>u.id));
  for(const [id,until] of session.born){
    if(alive.has(id)||until<=now)session.born.delete(id);
    else alive.add(id);
  }
  selected=new Set([...selected].filter(id=>alive.has(id)));
  const online=session.mode==="online";
  for(const t of [1,2]){
    const p=f.sites.find(x=>x.kind==="base"&&x.team===t);
    const prog=$("#hp"+t);prog.max=p.maxHp||1;prog.value=p.hp;text($(t===1?"#hp-one":"#hp-two"),amount(p.hp));
    const name=online&&room?.players.find(x=>x.team===t)?.nickname;
    text($(t===1?"#team-one-name":"#team-two-name"),name?TEAM[t]+" · "+name:TEAM[t]);
  }
  for(const [kind,b] of Object.entries(buyButton)){
    b.disabled=replay||f.winner!==null||f.money[team]<session.settings[kind].price||units().length>=session.settings.match.maxUnits;
  }
  text($("#selected-label"),replay?"观战":selected.size?"已选 "+selected.size+" 个单位":"未选单位");
  const site=focusedSite();
  const info=site?(siteName(site)+" · "+(site.owner?TEAM[site.owner]:"中立")+
    (site.kind==="camp"&&site.owner?" · "+STYLES[site.role].name:"")+
    (site.maxHp?" · "+amount(site.hp)+" 耐久":"")+
    (site.progress.some(Boolean)?" · 占领 "+site.progress.slice(1).map(x=>Math.min(100,Math.round(100*x/(site.duration||1)))+"%").join(" / "):"")):
    "点选己方船只，再点目的地。潮灯占领后补给更多金币。";
  text($("#site-info"),site?info:"");
  const a=playable()?intent.value:null;
  if(a&&!a.ids.some(id=>alive.has(id)))intent.cancel();
  const active=playable()?intent.value:null;
  const forming=active?units().filter(u=>active.ids.includes(u.id)):[];
  board.plan=active?{...active,from:forming.length?{
    x:forming.reduce((n,u)=>n+u.x,0)/forming.length,y:forming.reduce((n,u)=>n+u.y,0)/forming.length}:null,
    r:f.sites.find(p=>p.id===active.site)?.radius??0}:null;
  const action=active?.kind==="capture"?"前往占领":active?.kind==="attack"?"进攻目标":"下达航令";
  const focus=$("#order-focus");focus.hidden=$("#order-controls").hidden=!active;
  if(active){text($("#commit-order span"),action);focus.dataset.intent=active.kind;placeOrder(active);}
  const receipt=active?null:session.receipt;
  $("#command-panel").dataset.receipt=receipt?(receipt.pending?"pending":"ok"):"";
  text($("#command-state"),active?active.ids.length+" 艘舰 · 航令预览":"");
  text($("#command-target"),active?.title??"");
  text($("#fleet-receipt"),receipt?(receipt.pending?"发送航令…":"✓ 航令已达"):"");
  paintMini(f);
  const ready=playable()?(site?.choice&&site.owner===team?site:f.sites.find(p=>p.choice&&p.owner===team)):null;
  const rk=ready?String(ready.id):"";
  if(rk!==roleKey){
    roleKey=rk;
    roleOpen=!!rk;
    mount($("#role-buttons"),rk?Object.entries(STYLES).map(([k,q])=>{
      const b=el("button","secondary",[icon(q.icon),el("span","",[q.name,el("small","",[q.label])])]);
      b.type="button";b.onclick=()=>void order({type:"role",site:ready.id,role:k});return b;
    }):[]);
  }
  $("#role-panel").hidden=!roleOpen||!rk;
  $("#open-role").hidden=!rk;
  for(const e of f.events)if(e.id>session.lastEvent){
    session.lastEvent=Math.max(session.lastEvent,e.id);
    const msg=eventLine(e,f);
    if(msg)session.log.unshift({id:e.id,at:e.t*DT,msg});
    if(!session.seeking&&f.tick-e.t<12){
      const pan=Number.isFinite(e.x)?clamp((e.x-6.5)/11,-.63,.63):0;
      if(e.kind==="capture"){
        if(!replay){
          const site=f.sites.find(x=>x.id===e.site);
          if(site)announcement(e.team===team?"已占领":"敌方占领",siteName(site),1.8,e.team===team?"claim":"rival");
        }
        if(e.team===team||replay)tune("capture",pan);
      }else if(["splash","lost","role","supply"].includes(e.kind))tune(e.kind,pan);
      else if(e.kind==="beam")tune("hit",pan);
    }
  }
  session.log.splice(30);
  const ek=session.log.map(x=>x.id).join();
  if(ek!==eventKey||force){
    eventKey=ek;mount($("#events"),session.log.length?session.log.map(l=>el("li","",[el("time","",[time(l.at)]),l.msg])):el("li","",["尚无新事件"]));
  }
  if(replay&&!session.seeking){
    $("#seek").value=f.tick;text($("#replay-time"),time(f.time)+" / "+time(session.record.finished*DT));
  }
  if(!replay&&f.winner!==null&&!session.finished){
    session.finished=true;session.outcomeAt=now+(board.detail&&f.reason==="base"?850:220);
    announcement(f.winner===0?"战况落定":TEAM[f.winner]+"取得胜势","战斗结束",1.15,"end");
  }
}
function endDialog(){
  if(!session||session.shown)return;
  session.shown=true;
  const s=session,f=s.frame,won=f.winner===s.team,draw=f.winner===0;
  modal(draw?"平局":won?"胜利":"失利","本局结算","outcome");
  dialog.dataset.outcome=draw?"draw":won?"win":"loss";
  tune(draw?"draw":won?"end":"loss");
  const reason={time:"双方基地都未被击破，时间耗尽。",forfeit:"一方离开或长时间未重连。",disconnect:"双方都长时间未重连。",base:"总基地被击破。",capture:"总基地被夺取。"};
  const actions=el("div","actions");
  if(s.mode==="solo"){
    actions.append(button("再次出航",()=>newSolo(s.map,s.settings),"primary"),button("返回首页",()=>{dismiss();session=null;show("home");},"secondary"));
  }else{
    const watch=button(room.replayId?"查看回放":room.replayState==="failed"?"存档失败":"正在保存回放",()=>{
      const id=room?.replayId;if(id)void openReplay(id);
    },"primary","replay");
    watch.disabled=!room.replayId;watch.id="replay-after";
    const save=button("重试保存",async ()=>{
      try{ingestRoom(await api("/rooms/"+room.id+"/save",{}));}
      catch(e){notice(e.message,true);}
    },"secondary");save.id="retry-save";save.hidden=room.replayState!=="failed";
    actions.append(watch,save,button("返回大厅",()=>void leaveRoom(),"secondary"));
  }
  const tile=(label,val)=>el("div","score-tile",[el("span","",[label]),el("strong","",[String(val)])]);
  const award=el("div","outcome-emblem",[icon(draw?"layers":won?"spark":"shield")]);
  const summary=el("div","outcome-detail",[el("strong","",[f.title]),muted(reason[f.reason]??"对局已结束。")]);
  modalBody.append(el("div","outcome-crest",[award,summary]),
    el("div","result-line",[tile("对局历时",time(f.time)),tile("夺取据点",f.stats[s.team].caps),tile("出航舰只",f.stats[s.team].buys)]),actions);
}
async function replayDialog(){
  modal("对局回放","海况档案");
  const list=el("div","list",[muted("正在读取…")]);modalBody.append(list);
  const current=modalFlow;
  try{
    const r=await api("/replays");
    if(current!==modalFlow)return;
    mount(list,r.replays.length?r.replays.map(x=>el("div","row",[
      el("div","row-name",[el("strong","",[x.title]),el("small","",[x.p1+" / "+x.p2+" · "+time(x.ticks*DT)+" · "+date(x.created)])]),
      button("观看",()=>void openReplay(x.id),"secondary small","play"),
    ])):muted("还没有回放。联机对局结束后会自动保存。"));
  }catch(e){if(current===modalFlow)mount(list,muted(e.message));}
}
async function openReplay(id){
  try{
    const r=await api("/replays/"+id);
    if(room?.status==="ended"){
      await api("/rooms/"+room.id+"/leave",{}).catch(()=>{});
      live?.close();live=null;room=null;lastRoom=null;
    }
    const play=createPlayback(r.replay);dismiss();
    begin({mode:"replay",playback:play,record:r.replay,team:1,frame:play.game.snapshot(),settings:play.game.rules});
  }catch(e){notice(e.message,true);}
}
async function seekReplay(tick){
  const s=session;
  if(s?.mode!=="replay")return;
  const token=Symbol();s.seeking=token;
  const playback=createPlayback(s.record);tick=Math.min(tick,s.record.finished);
  while(playback.game.tick<tick&&session===s&&s.seeking===token){
    for(let i=0;i<110&&playback.game.tick<tick;i++){
      const prior=playback.game.tick;playback.step();if(playback.game.tick===prior)break;
    }
    if(playback.game.winner!==null)break;
    await new Promise(requestAnimationFrame);
  }
  if(session!==s||s.seeking!==token)return;
  s.playback=playback;s.frame=playback.game.snapshot();s.seeking=null;s.lastEvent=0;s.log=[];s.acc=0;
  board.reset();syncCamera();panel(true);
}
function editor(){
  dismiss();$("#map-title").value=draft.title;show("editor");editorTools();drawChart();
}
function editorTools(){
  mount($("#map-tools"),[
    ["camp","营地","flag"],["beacon","潮灯","spark"],["base1","青潮基地","shield"],["base2","赤汐基地","shield"],["erase","擦除","close"],
  ].map(([k,n,i])=>{
    const b=button(n,()=>{paint=k;editorTools();},"secondary",i);b.setAttribute("aria-pressed",String(paint===k));return b;
  }));
}
function drawChart(){
  const f={sites:draft.sites.map((p,i)=>({...p,id:i+1,owner:p.team||0,radius:p.kind==="beacon"?.55:.5,leg:1.41})),units:[],projectiles:[]};
  chart.draw(f);text($("#point-count"),draft.sites.length+" / 20");
}
function paintCell(p){
  const x=Math.floor(p.x)+.5,y=Math.floor(p.y)+.5,at=draft.sites.findIndex(p=>p.x===x&&p.y===y);
  const error=$("#map-feedback");text(error,"");
  if(paint==="erase"){
    if(at>=0)draft.sites.splice(at,1);
  }else if(paint.startsWith("base")){
    if(![.5,12.5].includes(x)||![.5,12.5].includes(y)){text(error,"基地只能落在地图的角上。");return;}
    const team=+paint.slice(-1);
    draft.sites=draft.sites.filter(p=>!(p.x===x&&p.y===y)&&!(p.kind==="base"&&p.team===team));
    draft.sites.push({kind:"base",team,x,y});
  }else{
    if(x<=.5||x>=12.5||y<=.5||y>=12.5){text(error,"营地和潮灯必须放在内圈。");return;}
    if(draft.sites.length>=20&&at<0){text(error,"海图最多可有 20 个地点。");return;}
    const others=draft.sites.filter((_,i)=>i!==at);
    if(others.some(p=>Math.hypot(p.x-x,p.y-y)<(p.kind==="base"?2.05:1.56))){text(error,"这个位置离其他据点太近。");return;}
    draft.sites=others;draft.sites.push({kind:paint,x,y});
  }
  store("draft",draft);drawChart();tune("select");
}
$("#chart").addEventListener("pointermove",e=>{chart.pointer=chart.world(e.clientX,e.clientY);drawChart();});
$("#chart").addEventListener("pointerleave",()=>{chart.pointer=null;drawChart();});
$("#chart").addEventListener("click",e=>paintCell(chart.world(e.clientX,e.clientY)));
$("#chart").addEventListener("keydown",e=>{
  const diff={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key],p=chart.pointer??{x:6.5,y:6.5};
  if(diff){e.preventDefault();chart.pointer={x:clamp(p.x+diff[0],.5,12.5),y:clamp(p.y+diff[1],.5,12.5)};drawChart();}
  else if(e.key==="Enter"){e.preventDefault();paintCell(p);}
});
function readDraft(){
  draft.title=$("#map-title").value;return cleanMap(draft);
}
function shareDraft(){
  modal("导入 / 导出海图","海图工坊");
  const ta=el("textarea");ta.rows=7;ta.value=JSON.stringify(draft,null,2);ta.setAttribute("aria-label","海图 JSON");
  const status=el("p","feedback");
  const copy=button("复制",async()=>{
    try{await navigator.clipboard.writeText(ta.value);notice("已复制海图 JSON。");}catch{ta.select();text(status,"请手动复制已选中的文本。");}
  },"secondary");
  const restore=button("导入画布",()=>{
    try{
      if(ta.value.length>24000)throw new Error("海图文件过大。");
      draft=cleanMap(JSON.parse(ta.value));store("draft",draft);editor();notice("已导入草稿。");
    }catch(e){text(status,e.message);}
  },"primary");
  modalBody.append(muted("复制即可备份。也可粘贴另一张海图的 JSON 后导入。"),ta,el("div","actions",[copy,restore]),status);
}
async function publish(){
  let m;
  try{m=readDraft();}catch(e){text($("#map-feedback"),e.message);return;}
  if(!user){authDialog(publish);return;}
  modal("发布这张海图？","海图工坊");const status=el("p","feedback");
  const b=button("发布："+m.title,async()=>{
    b.disabled=true;
    try{
      const x=await api("/maps",{map:m}),id=x.map.id;
      const u=new URL("/",location.origin);u.searchParams.set("map",id);
      modal("海图已发布","海图 #"+id);
      const url=el("input");url.readOnly=true;url.value=u.href;url.setAttribute("aria-label","海图分享链接");
      modalBody.append(muted("已出现在联机大厅，登录玩家可用它开房。"),url,el("div","actions",[
        button("复制链接",async()=>{try{await navigator.clipboard.writeText(url.value);notice("海图链接已复制。");}catch{url.select();}},"secondary"),
        button("用这张图开房",async()=>{dismiss();await goLobby();roomDialog(id);},"primary"),
      ]));
    }catch(e){text(status,e.message);b.disabled=false;}
  },"primary");
  modalBody.append(muted("这张地图将对已登录玩家可见。继续编辑草稿不会改掉已发布版本。"),b,status);
}
function showShared(id){
  secureAction(async()=>{
    try{
      const m=await api("/maps/"+id);modal(m.title,"海图 #"+id);
      modalBody.append(muted("由 "+m.author+" 发布"),el("div","actions",[
        button("单机试玩",()=>newSolo(m.map),"secondary"),
        button("用此图开房",async()=>{dismiss();await goLobby();roomDialog(id);},"primary"),
      ]));
    }catch(e){notice(e.message,true);}
  });
}

$("#brand").onclick=()=>{if(screen==="game")confirmLeave(session?.mode==="online");else{dismiss();show("home");}};
$("#profile").onclick=profile;$("#guide").onclick=guide;$("#game-help").onclick=guide;
$("#tuning-btn").onclick=tuning;$("#editor-btn").onclick=$("#lobby-editor").onclick=editor;
$("#solo").onclick=()=>newSolo();$("#multi").onclick=()=>void goLobby();$("#replays-btn").onclick=()=>secureAction(replayDialog);
$("#refresh-lobby").onclick=()=>void refreshLobby();$("#create-room").onclick=()=>roomDialog();
$("#exit-game").onclick=()=>confirmLeave(session?.mode==="online");
$("#pause").onclick=togglePause;$("#speed").onclick=cycleSpeed;$("#select-all").onclick=all;$("#add-select").onclick=setAdd;$("#clear-select").onclick=clear;
$("#seek").oninput=e=>void seekReplay(Number(e.target.value));
$("#restore-map").onclick=()=>{
  modal("恢复默认海图？","海图工坊");
  modalBody.append(muted("这会替换当前草稿，不影响已经发布的海图。"),el("div","actions",[
    button("取消",dismiss,"secondary"),button("恢复",()=>{draft=structuredClone(STANDARD_MAP);store("draft",draft);editor();},"primary"),
  ]));
};
$("#map-title").oninput=e=>{draft.title=e.target.value;store("draft",draft);};
$("#test-map").onclick=()=>{try{newSolo(readDraft());}catch(e){text($("#map-feedback"),e.message);}};
$("#share-map").onclick=shareDraft;$("#publish-map").onclick=()=>void publish();
function soundButtons(active){for(const id of ["#audio","#game-audio"])$(id).setAttribute("aria-pressed",String(active));}
soundButtons(soundState());
$("#audio").onclick=$("#game-audio").onclick=()=>{
  setSound(!soundState());soundButtons(soundState());notice(soundState()?"音效已打开":"音效已关闭");
  if(soundState())setTimeout(()=>tune("reply"),80);
};
document.addEventListener("pointerup",unlock,{capture:true,passive:true});
document.addEventListener("keydown",unlock,{capture:true,passive:true});
$("#zoom-in").onclick=()=>{board.camera.at(board.camera.zoom*1.32);syncCamera();};
$("#zoom-out").onclick=()=>{board.camera.at(board.camera.zoom/1.32);syncCamera();};
$("#zoom-reset").onclick=()=>{orbitTween=null;board.camera.reset();syncCamera();};
function orbitView(step){
  if(!board.detail){board.camera.orbit(step);syncCamera();}
  else orbitTween={at:performance.now(),from:board.camera.yaw,to:(orbitTween?.to??board.camera.yaw)+step};
  tune("select");
}
$("#orbit-left").onclick=()=>orbitView(-Math.PI/8);
$("#orbit-right").onclick=()=>orbitView(Math.PI/8);
$("#helm-bearing").onclick=()=>{orbitTween=null;board.camera.yaw=.72;board.camera.pitch=null;syncCamera();tune("select");};
$("#commit-order").onclick=()=>void confirmOrder();
$("#undo-order").onclick=cancelOrder;
$("#hide-role").onclick=()=>{roleOpen=false;panel(true);};
$("#open-role").onclick=()=>{roleOpen=!roleOpen;panel(true);};
$("#resume-board").onclick=togglePause;
$("#battle-log").onclick=()=>{
  if(!session)return;
  modal("战况记录","航行日志");
  const list=el("ol","battle-log-list",session.log.length?session.log.map(l=>el("li","",[el("time","",[time(l.at)]),l.msg])):[el("li","",["尚无新事件"])]);
  modalBody.append(list);
};
$("#fullscreen").hidden=!document.fullscreenEnabled;
$("#fullscreen").onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
  catch{notice("此设备不支持浏览器全屏。",true);}
};
document.addEventListener("fullscreenchange",()=>$("#fullscreen").setAttribute("aria-pressed",String(!!document.fullscreenElement)));
window.addEventListener("keydown",e=>{
  if(screen!=="game"||dialog.open||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)||e.repeat)return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="z"&&intent.value){e.preventDefault();cancelOrder();return;}
  if(e.metaKey||e.ctrlKey)return;
  if(e.key===" "&&e.target.tagName!=="BUTTON"){e.preventDefault();togglePause();}
  if(e.key==="Escape"){if(intent.value)cancelOrder();else clear();}
  if(e.key==="Enter"&&intent.value&&!/^(BUTTON|CANVAS)$/.test(e.target.tagName)){e.preventDefault();void confirmOrder();}
  if(e.key.toLowerCase()==="a")all();
  if(e.key.toLowerCase()==="q")orbitView(-Math.PI/8);
  if(e.key.toLowerCase()==="e")orbitView(Math.PI/8);
  const types=Object.keys(TYPES);if(["1","2","3"].includes(e.key))buy(types[+e.key-1]);
});
window.addEventListener("resize",()=>{if(screen==="editor")drawChart();});
window.addEventListener("online",()=>{void checkServer();if(live)void live.poll(true);});
window.addEventListener("offline",()=>{service=false;updateAccount();});
setInterval(()=>{
  if(screen==="lobby"&&user&&!dialog.open&&document.visibilityState!=="hidden")void refreshLobby();
},5000);
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installEvent=e;$("#install").hidden=false;});
$("#install").onclick=async()=>{if(installEvent){await installEvent.prompt();await installEvent.userChoice;installEvent=null;$("#install").hidden=true;}};
if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{});
let last=performance.now();
function animation(now){
  const elapsed=Math.min(.12,(now-last)/1000);last=now;
  if(screen==="game"&&session){
    const s=session,engine=s.game||s.playback?.game;
    if(orbitTween){
      const t=clamp((now-orbitTween.at)/220,0,1),k=t*t*(3-2*t);
      board.camera.yaw=orbitTween.from+(orbitTween.to-orbitTween.from)*k;syncCamera();
      if(t>=1)orbitTween=null;
    }
    if(engine&&!s.paused&&!s.seeking&&(engine.winner===null||s.frame.tick<s.record?.finished)){
      s.acc+=elapsed*s.speed;
      if(s.acc>=DT){
        for(let n=0;s.acc>=DT&&n<12;n++){
          if(s.playback)s.playback.step();else engine.step();
          s.acc-=DT;
        }
        s.frame=engine.snapshot();
      }
    }
    panel();
    board.draw(s.frame,selected,inspected,elapsed);
    if(board.plan)placeOrder(board.plan);
    if(s.finished&&!s.shown&&!dialog.open&&now>=s.outcomeAt)endDialog();
  }
  else if(screen==="home"&&document.visibilityState!=="hidden")hero?.(now/1000,board.detail);
  requestAnimationFrame(animation);
}
requestAnimationFrame(animation);
checkServer().then(()=>{
  const match=new URL(location.href).searchParams.get("map");
  if(match&&/^[1-9]\d{0,8}$/.test(match))showShared(Number(match));
});
