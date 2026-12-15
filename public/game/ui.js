export const $=(s,root=document)=>root.querySelector(s);
export const $$=(s,root=document)=>[...root.querySelectorAll(s)];
export const mount=(node,...children)=>{node.replaceChildren(...children.flat());return node;};
export const text=(node,s)=>{s=String(s);if(node.textContent!==s)node.textContent=s;return node;};
export function el(tag,cls="",children=[]){
  const e=document.createElement(tag);if(cls)e.className=cls;e.append(...[].concat(children));return e;
}
export function icon(id){
  const ns="http://www.w3.org/2000/svg";
  const s=document.createElementNS(ns,"svg"),u=document.createElementNS(ns,"use");
  s.setAttribute("aria-hidden","true");u.setAttribute("href","/assets/icons.svg#"+id);s.append(u);return s;
}
export function button(title,click,cls="secondary",i=null){
  const b=el("button",cls,i?[icon(i),title]:[title]);b.type="button";b.addEventListener("click",click);return b;
}
export const load=(k,fallback)=>{
  try{return JSON.parse(localStorage.getItem("tideline:"+k))??fallback;}catch{return fallback;}
};
export const store=(k,v)=>{
  try{localStorage.setItem("tideline:"+k,JSON.stringify(v));return true;}catch{return false;}
};
const digits=new Intl.NumberFormat("zh-CN",{maximumFractionDigits:0});
export const amount=x=>digits.format(x);
export function time(x){
  let s=Math.max(0,Math.floor(x||0));return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
}
export const date=x=>new Date(Number(x)).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
export async function api(path,data,signal){
  const deadline=AbortSignal.timeout(6500);
  const options={cache:"no-store",signal:signal?AbortSignal.any([deadline,signal]):deadline};
  if(data!==undefined){Object.assign(options,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});}
  let r;
  try{r=await fetch("/api"+path,options);}catch(e){
    if(signal?.aborted)throw e;
    throw new Error(e.name==="TimeoutError"?"服务器响应超时，请重试。":"未连接到服务器；单机仍可离线游玩。");
  }
  let result;
  try{result=await r.json();}catch{throw new Error("服务器未返回游戏接口。");}
  if(!r.ok){const e=new Error(result.error??"操作没有完成。");e.status=r.status;throw e;}
  return result;
}
export function field(label,key,{type="text",placeholder="",value="",max=80,required=true,autocomplete=""}={}){
  const i=el("input");Object.assign(i,{name:key,type,maxLength:max,placeholder,value,required});
  if(autocomplete)i.autocomplete=autocomplete;
  return [el("label","",[label,i]),i];
}
export function option(value,label){const a=el("option","",[label]);a.value=value;return a;}
export const muted=s=>el("p","hint",[s]);
export function asideError(parent,action){
  return async e=>{
    const b=e?.currentTarget;
    if(b)b.disabled=true;
    try{await action();}catch(err){text(parent,err.message);}
    finally{if(b)b.disabled=false;}
  };
}

let ctx=null, enabled=load("sound",false), last=0;
export const soundState=()=>enabled;
export function setSound(v){enabled=v;store("sound",v);if(v)tune("select");}
export function tune(kind){
  if(!enabled||!window.AudioContext)return;
  try{
    ctx??=new AudioContext;
    if(ctx.state==="suspended")ctx.resume().catch(()=>{});
    const t=ctx.currentTime;
    if(t-last<.11)return;
    last=t;
    const notes={select:[406],buy:[288,432,576],capture:[262,392,523],splash:[112,70],end:[294,370,494,588]};
    const line=notes[kind]||notes.select;
    line.forEach((f,i)=>{
      const oscillator=ctx.createOscillator(),vol=ctx.createGain(),at=t+i*.053;
      oscillator.type=kind==="splash"?"triangle":"sine";oscillator.frequency.setValueAtTime(f,at);
      oscillator.frequency.exponentialRampToValueAtTime(f*.76,at+.14);
      vol.gain.setValueAtTime(.001,at);vol.gain.exponentialRampToValueAtTime(kind==="select"?.042:.077,at+.013);vol.gain.exponentialRampToValueAtTime(.001,at+.17);
      oscillator.connect(vol).connect(ctx.destination);oscillator.start(at);oscillator.stop(at+.18);
    });
  }catch{}
}

export class LiveRoom {
  constructor(id,receive,status,expired){
    this.id=id;this.receive=receive;this.status=status;this.expired=expired;this.newest=-1;this.lastPush=0;
    this.closed=false;this.working=false;this.signal=new AbortController();
    this.es=new EventSource("/api/rooms/"+id+"/stream");
    this.es.addEventListener("state",e=>{
      if(this.closed)return;
      this.lastPush=performance.now();this.status("实时连接");
      try{this.use(JSON.parse(e.data));}catch{}
    });
    this.es.onerror=()=>{if(!this.closed)this.status("信号重连中");};
    this.timer=setInterval(()=>this.poll(false),220);
  }
  use(value){
    const rev=value.room?.revision||0;
    if(this.closed||rev<this.newest)return;
    this.newest=rev;this.receive(value);
  }
  async poll(force){
    if(this.closed||this.working||(!force&&this.lastPush&&performance.now()-this.lastPush<1350))return;
    this.working=true;
    try{
      const v=await api("/rooms/"+this.id+"/state",undefined,this.signal.signal);
      this.status(this.lastPush&&performance.now()-this.lastPush<1350?"实时连接":"实时同步 · 备用");
      this.use(v);
    }catch(e){
      if(this.closed)return;
      if([401,403,404].includes(e.status)){this.close();this.expired(e.message);}
      else this.status("连接中断，正在重连");
    }finally{this.working=false;}
  }
  async send(cmd){
    const id=crypto.randomUUID?.()??String(Date.now())+"-"+Math.random().toString(36).slice(2);
    const request={id,command:cmd},origin="/rooms/"+this.id+"/command";
    try{return await api(origin,request,this.signal.signal);}
    catch(e){if(!e.status&&!this.closed)return await api(origin,request,this.signal.signal);throw e;}
  }
  close(){this.closed=true;clearInterval(this.timer);this.es.close();this.signal.abort();}
}
