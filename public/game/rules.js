// All distances, damage and equipment in this game are fictional.
const field = (key, label, value, min, max, step=1) => ({ key, label, value, min, max, step });
const F = field;
const site = (id,label,hp,damage,range,block) => ({
  id,label, fields:[
    F("hp","耐久",hp,100,200000,100), F("damage","每次伤害",damage,0,3000),
    F("range","作用范围",range,0,5,.05), F("interval","作用间隔 / 秒",1,.15,8,.05),
    F("block","拦截半径",block,0,3,.05),
  ]
});
const crew = (id,label,price,speed,hp,atk,range,interval) => ({
  id,label,fields:[
    F("price","价格",price,0,90000,100), F("speed","航速",speed,.05,3,.05),
    F("hp","初始生命",hp,50,30000,50), F("maxHp","生命上限",hp,50,30000,50),
    F("damage","每次伤害",atk,0,3000), F("range","作用范围",range,.1,5,.05),
    F("interval","作用间隔 / 秒",interval,.15,8,.05), F("size","碰撞宽度",.1,.07,.35,.01),
    ...(id==="cannon"?[F("blast","爆炸半径",.75,.15,2,.05)]:[])
  ]
});
export const GROUPS=Object.freeze([
  { id:"base",label:"总基地",fields:[
    F("hp","耐久",50000,100,250000,100),F("damage","每次伤害",100,0,3000),F("range","作用范围",1.4,0,5,.05),
    F("interval","作用间隔 / 秒",1,.15,8,.05),F("size","三角形直角边",1.414,.5,2.3,.001),
    F("capture","突入夺取 / 秒（0 关闭）",0,0,120),
  ]},
  { id:"beacon",label:"潮灯",fields:[
    F("hp","耐久",30000,100,200000,100),F("damage","每次群体伤害",30,0,3000),F("range","作用范围",2,0,5,.05),
    F("interval","作用间隔 / 秒",1,.15,8,.05),F("radius","外形半径",.55,.25,.75,.01),F("capture","占领时间 / 秒",60,1,180),
  ]},
  site("assault","攻击型营地",10000,100,2,0),site("balanced","中间型营地",30000,50,2,0),site("guard","防守型营地",40000,0,2,2),
  { id:"camp",label:"营地通用",fields:[F("radius","外形半径",.5,.25,.75,.01),F("capture","占领时间 / 秒",60,1,180)] },
  crew("regular","普通兵",5000,.25,1000,50,2,1),crew("fast","快速兵",5000,1,300,20,1,1),
  crew("cannon","水炮兵",10000,.3,2000,100,2,2),
  { id:"economy",label:"金币与补给",fields:[
    F("initial","初始金币",50000,0,300000,1000),F("supply","每次补给",12000,0,60000,1000),
    F("cadence","补给间隔 / 秒",30,3,180),F("campReward","营地占领奖励",10000,0,60000,1000),
    F("beaconReward","潮灯占领奖励",30000,0,90000,1000),F("repeat","同一营地再占倍率",1,0,2,.1),
  ]},
  { id:"match",label:"对局",fields:[
    F("maxUnits","每方单位上限",48,4,64),F("projectileSpeed","水纹飞行速度",3.5,.4,12,.1),
    F("maxTime","单局时限 / 秒",1200,45,1800,5),F("neutralScale","全局占领时长倍率",1,.15,3,.05),
    F("spawnSpread","出生扩散半径",.22,.12,.6,.01),
  ]},
  { id:"ai",label:"单机对手",fields:[
    F("buyEvery","购兵间隔 / 秒",4,1,25,.5),F("captureCrew","分队占领规模",2,1,8),
    F("pushCrew","推进集结规模",8,2,28),F("guardRatio","留守比例",.2,0,.7,.05),
    F("thinkEvery","决策间隔 / 秒",2,.4,10,.1),F("cannonRatio","水炮兵比例",.16,0,.65,.02),
  ]},
]);

export const TYPES=Object.freeze({
  regular:{name:"普通兵",label:"护航",icon:"unit-regular",description:"耐久扎实，适合占领和推进"},
  fast:{name:"快速兵",label:"侦航",icon:"unit-fast",description:"速度最快，适合抢占潮灯"},
  cannon:{name:"水炮兵",label:"范围",icon:"unit-cannon",description:"范围水纹会波及己方"},
});
export const STYLES=Object.freeze({
  assault:{name:"攻击型",label:"高伤害、低耐久",icon:"spark"},
  balanced:{name:"中间型",label:"中等伤害、较高耐久",icon:"flag"},
  guard:{name:"防守型",label:"不主动攻击，拦截对方通行",icon:"shield"},
});
export const SIZE=13;
export const TEAM=Object.freeze({1:"青潮",2:"赤汐"});
export const PALETTE=Object.freeze({0:"#b6bba8",1:"#59e2c3",2:"#ff897b"});
export const DT=.05;
export const VERSION=1;
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

export function rules(input={}) {
  if (!input || typeof input!=="object") input={};
  const out=Object.fromEntries(GROUPS.map(g=>[g.id,Object.fromEntries(g.fields.map(f=>{
    const v=input[g.id]?.[f.key];
    const bounded=typeof v==="number"&&Number.isFinite(v)?clamp(v,f.min,f.max):f.value;
    return [f.key, f.step>=1 ? Math.round(bounded) : +bounded.toFixed(3)];
  }))]));
  for(const k of Object.keys(TYPES)) out[k].hp=Math.min(out[k].hp,out[k].maxHp);
  return out;
}
export const STANDARD=rules();
export const PRESETS={
  standard:STANDARD,
  quick:rules({base:{hp:12000},beacon:{hp:9500,capture:24},
    camp:{capture:24},regular:{speed:.5},cannon:{speed:.55},economy:{cadence:24},match:{maxTime:660}}),
  training:rules({base:{hp:4300,damage:22},camp:{capture:12},beacon:{capture:12},
    regular:{speed:.65},cannon:{speed:.65},economy:{initial:80000},ai:{buyEvery:8,pushCrew:16}}),
};

export const STANDARD_MAP={
  title:"折光海峡", size:SIZE,
  sites:[
    {kind:"base",team:1,x:12.5,y:12.5}, {kind:"base",team:2,x:.5,y:.5},
    ...[2.5,4.5,6.5,8.5,10.5].map(x=>({kind:"camp",x,y:x})),
    ...[[2.5,6.5],[6.5,2.5],[6.5,10.5],[10.5,6.5]].map(([x,y])=>({kind:"beacon",x,y})),
  ],
};
export function cleanMap(input) {
  if(!input||input.size!==SIZE||!Array.isArray(input.sites)||input.sites.length<3||input.sites.length>20) {
    throw new Error("地图需要 2 个基地和 1–18 个中立据点。");
  }
  const title=typeof input.title==="string"?input.title.normalize("NFKC").trim():"";
  if(!title || [...title].length>28 || /[\p{Cc}\p{Cf}]/u.test(title)) throw new Error("地图名须为 1–28 个可显示字符。");
  const sites=[];
  for(const p of input.sites) {
    if(!p||!["base","camp","beacon"].includes(p.kind)||typeof p.x!=="number"||typeof p.y!=="number"||
       !Number.isFinite(p.x+p.y)||p.x<.5||p.x>12.5||p.y<.5||p.y>12.5) throw new Error("有据点位于海域边界外。");
    const x=+p.x.toFixed(2), y=+p.y.toFixed(2);
    if(p.kind==="base"){
      if(![1,2].includes(p.team)||![.5,12.5].includes(x)||![.5,12.5].includes(y)) throw new Error("总基地须落在四个角之一。");
      sites.push({kind:p.kind,team:p.team,x,y});
    }else{
      if(x<.85||x>12.15||y<.85||y>12.15) throw new Error("营地和潮灯不能摆在最外一圈。");
      sites.push({kind:p.kind,x,y});
    }
  }
  if(![1,2].every(t=>sites.filter(p=>p.kind==="base"&&p.team===t).length===1)) throw new Error("青潮和赤汐各需要一个总基地。");
  for(let i=0;i<sites.length;i++) for(let j=0;j<i;j++){
    const a=sites[i],b=sites[j], base=a.kind==="base"?a:b.kind==="base"?b:null;
    const min=base?2.05:1.56;
    if(Math.hypot(a.x-b.x,a.y-b.y)<min) throw new Error("部分地点太近，请至少隔开两格。");
  }
  return { title,size:SIZE,sites };
}
