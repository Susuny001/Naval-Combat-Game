import {clamp,SIZE} from "./rules.js";

export const MAP_MARGIN=.31;
const full=SIZE+2*MAP_MARGIN;
export class Camera {
  constructor(){this.reset();}
  reset(){this.zoom=1;this.x=SIZE/2;this.y=SIZE/2;}
  constrain(){
    const half=full/(2*this.zoom),lo=half-MAP_MARGIN,hi=SIZE+MAP_MARGIN-half;
    this.x=clamp(this.x,lo,hi);this.y=clamp(this.y,lo,hi);
  }
  world(fx,fy,bounded=true){
    const s=full/this.zoom;
    const x=this.x+(fx-.5)*s,y=this.y+(fy-.5)*s;
    return bounded?{x:clamp(x,0,SIZE-.000001),y:clamp(y,0,SIZE-.000001)}:{x,y};
  }
  at(next,fx=.5,fy=.5,anchor=this.world(fx,fy,false)){
    this.zoom=clamp(next,1,3.1);
    const s=full/this.zoom;this.x=anchor.x-(fx-.5)*s;this.y=anchor.y-(fy-.5)*s;this.constrain();
  }
  pan(dx,dy){
    this.x-=dx*full/this.zoom;this.y-=dy*full/this.zoom;this.constrain();
  }
  transform(n){
    const s=n*this.zoom/full;
    return {s,x:n/2-this.x*s,y:n/2-this.y*s};
  }
}

// Axonometric rendering is a view only. Every click is inverted to the original flat chart.
export function cameraPitch(w,h){return Math.asin(w<h*.86?.71:h<490?.50:.65);}
export function battleTransform(w,h,cx=SIZE/2,cy=SIZE/2,zoom=1,yaw=.72,pitch=null){
  const mobile=w<h*.86, compact=h<490;
  pitch=pitch??cameraPitch(w,h);
  const tilt=Math.sin(pitch),rise=Math.cos(pitch),cos=Math.cos(yaw),sin=Math.sin(yaw),extent=(Math.abs(sin)+Math.abs(cos))*full;
  const width=w*(mobile?.93:.91),height=h-(compact?101:mobile?191:158);
  const scale=zoom*Math.min(width/extent,Math.max(125,height)/(extent*tilt));
  const a=scale*cos,b=scale*tilt*sin,c=-scale*sin,d=scale*tilt*cos,up=scale*rise;
  return {a,b,c,d,s:scale,up,yaw,pitch,x:w*.5-a*cx-c*cy,y:h*(compact?.518:.482)-b*cx-d*cy};
}
export class BattleCamera extends Camera {
  constructor(){super();this.width=640;this.height=480;this.yaw=.72;this.pitch=null;}
  reset(){super.reset();this.yaw=.72;this.pitch=null;}
  viewport(w,h){this.width=Math.max(1,w);this.height=Math.max(1,h);}
  get elevation(){return this.pitch??cameraPitch(this.width,this.height);}
  orbit(yaw,pitch=0){
    this.yaw=(this.yaw+yaw)%(2*Math.PI);
    if(pitch)this.pitch=clamp(this.elevation+pitch,.38,1.16);
  }
  constrain(){
    if(this.zoom<=1){this.x=SIZE/2;this.y=SIZE/2;}
    else {this.x=clamp(this.x,.75,SIZE-.75);this.y=clamp(this.y,.75,SIZE-.75);}
  }
  world(fx,fy,bounded=true){
    const t=this.transform(this.width,this.height),x=fx*this.width-t.x,y=fy*this.height-t.y;
    const inv=t.a*t.d-t.b*t.c,u=(t.d*x-t.c*y)/inv,v=(-t.b*x+t.a*y)/inv;
    return bounded?{x:clamp(u,0,SIZE-.000001),y:clamp(v,0,SIZE-.000001),rawX:u,rawY:v,outside:u<-.1||v<-.1||u>SIZE+.1||v>SIZE+.1}:{x:u,y:v};
  }
  at(next,fx=.5,fy=.5,anchor=this.world(fx,fy,false)){
    this.zoom=clamp(next,1,3.1);
    const p=this.world(fx,fy,false);
    this.x+=anchor.x-p.x;this.y+=anchor.y-p.y;this.constrain();
  }
  pan(dx,dy){
    const a=this.world(0,0,false),b=this.world(dx,dy,false);
    this.x-=b.x-a.x;this.y-=b.y-a.y;this.constrain();
  }
  focus(team){
    if(this.width<this.height*.75){
      const center=team===2?4.72:8.28;
      this.zoom=1.52;this.x=center;this.y=center;
    }
  }
  transform(w,h){return battleTransform(w,h,this.x,this.y,this.zoom,this.yaw,this.pitch);}
}
export class OrderDraft {
  constructor(){this.value=null;}
  aim({x,y,site=0,kind="move",title=""},ids){
    if(!Number.isFinite(x+y)||!ids.length){this.cancel();return null;}
    this.value={x,y,site,kind,title,ids:[...new Set(ids)]};
    return this.value;
  }
  cancel(){this.value=null;}
  command(alive){
    const a=this.value;if(!a)return null;
    const ids=a.ids.filter(id=>alive.has(id));
    if(!ids.length){this.cancel();return null;}
    return {type:"move",ids,x:a.x,y:a.y,site:a.site};
  }
}

export function bindHelm({canvas,atlas,active,boxAllowed,pick,box,changed}){
  const pointers=new Map();
  let pinch=null,gesture=null,lastTouch=-Infinity;
  const fraction=(x,y)=>{
    const rect=canvas.getBoundingClientRect(),w=Math.max(1,rect.width),h=Math.max(1,rect.height);
    return {x:(x-rect.left)/w,y:(y-rect.top)/h,w,h};
  };
  const midpoint=()=>{
    const [a,b]=[...pointers.values()];
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,angle:Math.atan2(b.y-a.y,b.x-a.x),d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  };
  const reset=()=>{pointers.clear();pinch=null;gesture=null;atlas.drag=null;};
  const dragShape=(g,x,y)=>[[g.x,g.y],[x,g.y],[x,y],[g.x,y]].map(([x,y])=>atlas.world(x,y,false));
  canvas.addEventListener("contextmenu",e=>{
    e.preventDefault();
    if(active()&&e.button===2&&e.pointerType!=="touch"&&performance.now()-lastTouch>720)pick(atlas.world(e.clientX,e.clientY),{quick:true,pointerType:"mouse"});
  });
  canvas.addEventListener("wheel",e=>{
    if(!active()||e.ctrlKey||e.metaKey)return; e.preventDefault();
    const p=fraction(e.clientX,e.clientY);
    atlas.camera.at(atlas.camera.zoom*Math.exp(-Math.sign(e.deltaY)*.21),p.x,p.y);changed();
  },{passive:false});
  canvas.addEventListener("pointerdown",e=>{
    if(!active()||e.button>1)return;
    if(e.pointerType==="touch")lastTouch=performance.now();
    if(e.button===1)e.preventDefault();
    if(e.pointerType==="mouse"&&pointers.size)return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    canvas.setPointerCapture(e.pointerId);
    if(pointers.size===2){
      const m=midpoint(),p=fraction(m.x,m.y);
      pinch={distance:m.d,zoom:atlas.camera.zoom,anchor:atlas.camera.world(p.x,p.y,false),yaw:atlas.camera.yaw,pitch:atlas.camera.elevation,angle:m.angle,y:m.y};
      gesture=null;atlas.drag=null;return;
    }
    if(pointers.size!==1)return;
    const touch=e.pointerType==="touch",rotating=!touch&&(e.button===1||e.altKey)&&!e.shiftKey;
    const pan=e.button===1||e.altKey||(touch&&atlas.camera.zoom>1&&!boxAllowed(touch,!!e.shiftKey));
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,kind:rotating?"orbit":pan?"pan":"box",
      allowBox:boxAllowed(touch,!!e.shiftKey),add:e.shiftKey,moved:false,pointerType:e.pointerType,primary:e.button===0};
  });
  canvas.addEventListener("pointermove",e=>{
    const previous=pointers.get(e.pointerId);if(!previous)return;
    const x=e.clientX,y=e.clientY;
    pointers.set(e.pointerId,{x,y});
    if(pinch&&pointers.size>=2){
      const m=midpoint(),p=fraction(m.x,m.y);
      if(atlas.camera.orbit){
        const angle=Math.atan2(Math.sin(m.angle-pinch.angle),Math.cos(m.angle-pinch.angle));
        atlas.camera.yaw=pinch.yaw+angle;
        const tilt=(m.y-pinch.y)/p.h;
        if(Math.abs(tilt)>.018)atlas.camera.pitch=clamp(pinch.pitch+tilt*1.25,.38,1.16);
      }
      atlas.camera.at(pinch.zoom*m.d/pinch.distance,p.x,p.y,pinch.anchor);changed();return;
    }
    if(gesture?.id!==e.pointerId)return;
    if(Math.hypot(x-gesture.x,y-gesture.y)>(gesture.pointerType==="touch"?12:7))gesture.moved=true;
    if(!gesture.moved)return;
    if(gesture.kind==="orbit"&&atlas.camera.orbit){
      atlas.camera.orbit((x-previous.x)*.009,(y-previous.y)*.007);changed();
    }else if(gesture.kind==="pan"){
      const {w,h}=fraction(x,y);atlas.camera.pan((x-previous.x)/w,(y-previous.y)/h);changed();
    }else if(gesture.allowBox)atlas.drag=dragShape(gesture,x,y);
  });
  function up(e,allow){
    if(!pointers.has(e.pointerId))return;
    if(e.pointerType==="touch")lastTouch=performance.now();
    pointers.delete(e.pointerId);
    if(pinch){if(!pointers.size)reset();return;}
    const g=gesture;
    reset();
    if(!allow||!g||!active())return;
    const p=atlas.world(e.clientX,e.clientY);
    if(g.moved&&g.kind==="box"&&g.allowBox)box(dragShape(g,e.clientX,e.clientY),g.add);
    else if(!g.moved&&g.primary&&g.kind!=="orbit")pick(p,{add:g.add,pointerType:g.pointerType});
  }
  canvas.addEventListener("pointerup",e=>up(e,true));
  canvas.addEventListener("pointercancel",e=>up(e,false));
  canvas.addEventListener("lostpointercapture",e=>up(e,false));
  return reset;
}
