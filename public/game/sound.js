/* Original procedural soundtrack; no recordings, microphone or network are used. */
import {load,store} from "./ui.js";
const safe=(n,d=0)=>Number.isFinite(n)?Math.max(0,Math.min(1,n)):d;
const saved=load("mix",{})||{};
let levels={master:safe(saved.master,.76),effects:safe(saved.effects,.82),ocean:safe(saved.ocean,.45)};
let enabled=load("sound",true)!==false,sea=false,engine=null,output=null,ambience=null,effects=null,noise=null;
let bed=null, last=new Map();
const limits={select:.075,aim:.073,cancel:.08,order:.10,reply:.16,buy:.16,launch:.28,hit:.14,splash:.23,lost:.25,capture:.34,role:.17,end:.8,loss:.8,draw:.8,deny:.28,supply:.55};

export const soundState=()=>enabled;
export const soundLevels=()=>({...levels});
export function setSound(v){enabled=!!v;store("sound",enabled);fade();if(enabled)unlock();}
export function volume(key,value){
  if(!(key in levels))return;
  levels[key]=safe(value);store("mix",levels);fade();
}
export function ocean(on){sea=!!on;fade();}
export function unlock(){
  if(!enabled)return;
  try {
    if(!engine){
      const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(!AC)return;
      engine=new AC();
      output=engine.createGain();effects=engine.createGain();ambience=engine.createGain();
      const limiter=engine.createDynamicsCompressor();
      limiter.threshold.value=-14;limiter.knee.value=9;limiter.ratio.value=5;
      effects.connect(output);ambience.connect(output);output.connect(limiter).connect(engine.destination);
      output.gain.value=0;effects.gain.value=0;ambience.gain.value=0;
      const size=Math.round(engine.sampleRate*4);
      noise=engine.createBuffer(1,size,engine.sampleRate);
      let seed=0x64bad1,value=0;const s=noise.getChannelData(0);
      for(let i=0;i<s.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;value=(seed/2147483648-1)*.42+value*.58;s[i]=value;}
      bed=engine.createBufferSource();bed.buffer=noise;bed.loop=true;
      const air=filter("lowpass",550,.45),tide=engine.createGain();
      tide.gain.value=.145;bed.connect(air).connect(tide).connect(ambience);
      const slow=engine.createOscillator(),depth=engine.createGain();
      slow.frequency.value=.15;depth.gain.value=51;slow.connect(depth).connect(air.frequency);
      slow.start();bed.start();
    }
    if(engine.state==="suspended")engine.resume().catch(()=>{});
    fade();
  }catch{}
}
function fade(){
  if(!engine)return;
  const t=engine.currentTime,visible=document.visibilityState!=="hidden";
  output.gain.setTargetAtTime(enabled&&visible?levels.master:0,t,.027);
  effects.gain.setTargetAtTime(levels.effects,t,.021);
  ambience.gain.setTargetAtTime(sea?levels.ocean:0,t,.125);
}
document.addEventListener("visibilitychange",fade);
function filter(type,f,q){
  const n=engine.createBiquadFilter();n.type=type;n.frequency.value=f;n.Q.value=q;return n;
}
function voice(pan){
  if(!pan||!engine.createStereoPanner)return effects;
  const n=engine.createStereoPanner();n.pan.value=Math.max(-.7,Math.min(.7,pan));
  n.connect(effects);setTimeout(()=>n.disconnect(),2000);return n;
}
function envelope(n,t,loud,len,attack){
  n.gain.setValueAtTime(.0001,t);
  n.gain.exponentialRampToValueAtTime(loud,t+attack);
  n.gain.exponentialRampToValueAtTime(.0001,t+len);
}
function tone(out,t,f,to,vol,len,type="sine"){
  const n=engine.createOscillator(),g=engine.createGain();
  n.type=type;n.frequency.setValueAtTime(f,t);n.frequency.exponentialRampToValueAtTime(to,t+len);
  envelope(g,t,vol,len,.006);n.connect(g).connect(out);n.start(t);n.stop(t+len+.012);
}
function spray(out,t,vol,len,hz,q=.68){
  const s=engine.createBufferSource(),b=filter("bandpass",hz,q),g=engine.createGain();
  s.buffer=noise;s.connect(b).connect(g).connect(out);
  b.frequency.exponentialRampToValueAtTime(Math.max(65,hz*.40),t+len);
  envelope(g,t,vol,len,.009);s.start(t,.4+(t%1));s.stop(t+len+.017);
}
function melody(out,t,list,spacing,power){
  list.forEach((f,i)=>{
    tone(out,t+i*spacing,f,f*.993,power,.31,"sine");
    tone(out,t+i*spacing,f*2,f*1.96,power*.15,.17,"triangle");
  });
}
export function tune(kind,pan=0){
  if(!enabled||!engine||engine.state==="closed"||document.visibilityState==="hidden")return;
  try {
    const t=engine.currentTime+.009,stamp=last.get(kind)??-99;
    if(t-stamp<(limits[kind]??.13)||engine.state!=="running")return;
    last.set(kind,t);
    const out=voice(pan);
    switch(kind){
      case "select":tone(out,t,473,410,.12,.088);break;
      case "aim":tone(out,t,338,510,.12,.103);tone(out,t+.039,755,650,.05,.10);break;
      case "cancel":tone(out,t,305,174,.10,.14);break;
      case "order":tone(out,t,335,560,.18,.132,"triangle");break;
      case "reply":tone(out,t,520,575,.13,.12);tone(out,t+.041,780,845,.087,.19);break;
      case "deny":tone(out,t,190,139,.16,.24,"triangle");break;
      case "buy":tone(out,t,120,70,.18,.21,"triangle");tone(out,t+.027,483,508,.15,.22);spray(out,t,.25,.30,1100);break;
      case "launch":tone(out,t,79,54,.15,.40);spray(out,t,.30,.54,730);break;
      case "hit":tone(out,t,148,66,.19,.21);spray(out,t,.30,.16,1670,.62);break;
      case "splash":tone(out,t,92,43,.27,.49);spray(out,t,.50,.63,850,.46);spray(out,t+.072,.24,.42,2490);break;
      case "lost":tone(out,t,75,37,.20,.58,"triangle");spray(out,t,.37,.72,620);break;
      case "capture":melody(out,t,[330,440,660,880],.096,.14);spray(out,t,.12,.55,1420);break;
      case "role":melody(out,t,[261,392,523],.064,.12);break;
      case "supply":melody(out,t,[392,523],.085,.088);break;
      case "end":melody(out,t,[262,392,523,659,784],.156,.18);tone(out,t,131,131,.17,1.16);break;
      case "loss":melody(out,t,[349,294,220,165],.175,.13);tone(out,t,82,80,.13,1.0);break;
      case "draw":melody(out,t,[294,440,392],.152,.11);break;
    }
  }catch{}
}

