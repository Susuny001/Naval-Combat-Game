const seaV=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
uniform vec4 ux,uy,uz;
uniform float clock;
out vec2 sea;
void main(){
  sea=pos.xz;
  float crest=.018*sin(pos.x*1.16+pos.z*.93+clock*.77)+.013*sin(pos.z*1.94-pos.x*.68-clock*.83);
  vec4 p=vec4(pos.x,pos.y+crest,pos.z,1.);
  gl_Position=vec4(dot(ux,p),dot(uy,p),dot(uz,p),1.);
}`;
const seaF=`#version 300 es
precision highp float;
in vec2 sea;
out vec4 outColor;
uniform float clock;
uniform vec3 eye,sun;
uniform float flair;
void main(){
  vec2 p=sea;
  float crest=sin(p.x*2.5+p.y*2.65+clock*1.22);
  float dr=cos(p.x*.96-p.y*2.16-clock*1.02);
  float sine=sin(p.x*1.12+p.y*.83+clock*.84);
  vec3 normal=normalize(vec3(crest*.13+dr*.074,1.,sine*.14-dr*.139));
  float beam=max(0.,dot(normal,normalize(sun+eye)));
  float shine=pow(beam,20.)*.14+pow(beam,68.)*.19;
  float deep=smoothstep(0.,22.,length((p-vec2(5.,7.))*vec2(.9,.78)));
  vec3 seaColor=mix(vec3(.050,.241,.308),vec3(.026,.100,.178),deep);
  float glow=.5+.5*sin(p.x*.39-p.y*.51+sine*.22-clock*.21);
  float ribbons=smoothstep(.74,.99,sine*.66+crest*.64+dr*.20);
  float scatter=smoothstep(.88,1.,cos(p.x*5.34+p.y*2.3+clock*.52)*cos(p.y*4.36-p.x*2.13-clock*.51));
  seaColor+=vec3(.044,.140,.146)*glow*(1.-deep*.70);
  float ripple=sin(p.x*9.43+p.y*6.86+sin(p.y*1.57+clock*.20)*.85+clock*1.26);
  float foam=smoothstep(.84,.99,ripple)*smoothstep(.02,.57,crest+dr*.49);
  seaColor+=vec3(.23,.57,.50)*(ribbons*.018+scatter*.035+foam*.055)+vec3(.24,.43,.39)*shine*(.59+glow*.51)*flair;
  float outline=min(min(p.x,13.-p.x),min(p.y,13.-p.y));
  float feather=max(.014, fwidth(outline));
  float lines=1.-smoothstep(feather*.08,feather*1.5,abs(outline));
  if(outline>-.04)seaColor+=vec3(.027,.063,.064)*lines;
  float veins=(1.-smoothstep(.007,.025,min(abs(fract(p.x+.5)-.5),abs(fract(p.y+.5)-.5))))*.014;
  if(outline>0.)seaColor+=vec3(.50,.73,.64)*veins;
  float haze=smoothstep(13.,51.,length(p-vec2(6.5)));
  outColor=vec4(mix(seaColor,vec3(.018,.066,.125),haze*.76),1.);
}`;
const meshV=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 shade;
layout(location=3) in float material;
uniform vec4 ux,uy,uz;
out vec3 vNormal,vWorld;
out vec4 vShade;
out float vMaterial;
void main(){
  vec4 p=vec4(pos,1.);
  gl_Position=vec4(dot(ux,p),dot(uy,p),dot(uz,p),1.);
  vNormal=normal;vShade=shade;vMaterial=material;vWorld=pos;
}`;
const meshF=`#version 300 es
precision highp float;
in vec3 vNormal,vWorld;
in vec4 vShade;
in float vMaterial;
out vec4 pixel;
uniform vec3 sun,eye;
void main(){
  vec3 n=normalize(vNormal);
  float emission=max(0.,vMaterial-.52);
  float silver=min(.51,vMaterial);
  float d=max(0.,dot(n,sun));
  float refl=pow(max(0.,dot(n,normalize(eye+sun))),14.+silver*27.);
  float fres=pow(1.-max(0.,dot(n,eye)),2.8);
  vec3 fill=vec3(.075,.125,.148)*(1.-d)*.19;
  vec3 base=vShade.rgb*(.55+.51*d)+fill;
  float seaBounce=max(0.,-n.y)*.12;
  base+=vec3(.046,.214,.184)*seaBounce;
  vec3 lit=base+vec3(1.,.89,.66)*silver*refl*.46+vec3(.24,.43,.45)*fres*.072;
  lit=mix(lit,vShade.rgb*1.18,clamp(emission*1.05,0.,.85));
  pixel=vec4(lit,vShade.a);
}`;

import {Geometry,scenery,vessel,lanternRays} from "./miniatures.js";
function bindProgram(gl,v,f,uniforms){
  const shader=(type,source)=>{
    const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s)||"GLSL");
    return s;
  };
  const p=gl.createProgram(),x=shader(gl.VERTEX_SHADER,v),y=shader(gl.FRAGMENT_SHADER,f);
  gl.attachShader(p,x);gl.attachShader(p,y);gl.linkProgram(p);
  gl.deleteShader(x);gl.deleteShader(y);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p)||"link");
  return {program:p,u:Object.fromEntries(uniforms.map(n=>[n,gl.getUniformLocation(p,n)]))};
}
const sun=[-.409,.831,-.377];
function projection(cam,w,h){
  const t=cam.transform(w,h),s=Math.sin(t.yaw),c=Math.cos(t.yaw),a=Math.sin(t.pitch),b=Math.cos(t.pitch);
  const depth=[s*b,a,c*b],origin=depth[0]*cam.x+depth[2]*cam.y;
  return {
    ux:[t.a*2/w,0,t.c*2/w,t.x*2/w-1],
    uy:[-t.b*2/h,t.up*2/h,-t.d*2/h,1-t.y*2/h],
    uz:[-depth[0]/130,-depth[1]/130,-depth[2]/130,origin/130],eye:depth,s:t.s
  };
}
function oceanVertices(){
  const count=55, low=-42,length=97,v=new Float32Array(count*count*18);let i=0;
  const point=(x,z)=>{v[i++]=low+x*length/count;v[i++]=-.043;v[i++]=low+z*length/count;};
  for(let z=0;z<count;z++)for(let x=0;x<count;x++){
    point(x,z);point(x+1,z);point(x,z+1);point(x+1,z);point(x+1,z+1);point(x,z+1);
  }
  return v;
}
export class SeaScene{
  constructor(canvas){
    this.canvas=canvas;this.ok=false;this.landKey="";this.land=null;
    this.dynamic=new Geometry(5000);this.foam=new Geometry(3000);this.rays=new Geometry(300);
    if(!canvas)return;
    canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();this.ok=false;canvas.hidden=true;canvas.dataset.renderer="2d-fallback";});
    canvas.addEventListener("webglcontextrestored",()=>this.setup());
    this.setup();
  }
  setup(){
    try{
      const gl=this.canvas.getContext("webgl2",{alpha:false,antialias:true,powerPreference:"low-power"});
      if(!gl){this.canvas.dataset.renderer="2d-fallback";return;}
      this.gl=gl;
      const common=["ux","uy","uz","sun","eye"];
      this.sea=bindProgram(gl,seaV,seaF,[...common,"clock","flair"]);
      this.mesh=bindProgram(gl,meshV,meshF,common);
      this.staticBuffer=gl.createBuffer();this.wetBuffer=gl.createBuffer();this.moveBuffer=gl.createBuffer();this.foamBuffer=gl.createBuffer();this.rayBuffer=gl.createBuffer();
      this.seaBuffer=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,this.seaBuffer);
      const vertices=oceanVertices();gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);this.seaCount=vertices.length/3;
      gl.clearColor(.02,.08,.14,1);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      this.ok=true;this.landKey="";this.canvas.hidden=false;this.canvas.dataset.renderer="webgl2";
    }catch{
      this.ok=false;this.canvas.hidden=true;this.canvas.dataset.renderer="2d-fallback";
    }
  }
  start(prog,p){
    const gl=this.gl,{u,program}=prog;gl.useProgram(program);
    for(const k of ["ux","uy","uz"])gl.uniform4fv(u[k],p[k]);
    gl.uniform3fv(u.eye,p.eye);gl.uniform3fv(u.sun,sun);
  }
  model(buffer,data=null){
    const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    if(data)gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
    for(let i=0;i<4;i++)gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,44,0);
    gl.vertexAttribPointer(1,3,gl.FLOAT,false,44,12);
    gl.vertexAttribPointer(2,4,gl.FLOAT,false,44,24);
    gl.vertexAttribPointer(3,1,gl.FLOAT,false,44,40);
  }
  draw(frame,cam,poses,time,w,h,detail){
    if(!this.ok||!w||!h)return;
    const gl=this.gl,canvas=this.canvas,p=projection(cam,w,h);
    const budget=detail===2?1.42:1.18,r=Math.min(budget,devicePixelRatio||1,1600/w,1150/h);
    const nw=Math.max(1,Math.round(w*r)),nh=Math.max(1,Math.round(h*r));
    if(canvas.width!==nw||canvas.height!==nh){canvas.width=nw;canvas.height=nh;}
    const key=frame.sites.map(s=>[s.id,s.kind,s.x,s.y,s.radius,s.owner,s.role,s.leg].join(":")).join("|");
    if(this.landKey!==key){
      this.landKey=key;this.land=scenery(frame);
      for(const [buffer,data] of [[this.staticBuffer,this.land.solid],[this.wetBuffer,this.land.wet]]){
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      }
    }
    this.dynamic.wipe();this.foam.wipe();this.rays.wipe();
    const radius=Math.max(.128,5.7/p.s);
    for(const u of frame.units??[]){
      const q=poses.get(u.id);if(q)vessel(this.dynamic,this.foam,u,q,radius,time,detail);
    }
    if(detail)lanternRays(this.rays,frame,time,detail);
    // All geometry, including the sea mesh, shares the same orthographic depth buffer.
    gl.viewport(0,0,nw,nh);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);gl.depthMask(true);
    this.start(this.sea,p);gl.uniform1f(this.sea.u.clock,detail?time:0);
    gl.uniform1f(this.sea.u.flair,detail===2?1:detail===1?.80:.46);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.seaBuffer);gl.enableVertexAttribArray(0);
    for(let i=1;i<4;i++)gl.disableVertexAttribArray(i);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0);gl.drawArrays(gl.TRIANGLES,0,this.seaCount);
    this.start(this.mesh,p);gl.enable(gl.BLEND);gl.depthMask(false);
    this.model(this.wetBuffer);gl.drawArrays(gl.TRIANGLES,0,this.land.wet.length/11);
    if(this.foam.n){this.model(this.foamBuffer,this.foam.array());gl.drawArrays(gl.TRIANGLES,0,this.foam.n/11);}
    gl.disable(gl.BLEND);gl.depthMask(true);
    this.model(this.staticBuffer);gl.drawArrays(gl.TRIANGLES,0,this.land.solid.length/11);
    if(this.dynamic.n){this.model(this.moveBuffer,this.dynamic.array());gl.drawArrays(gl.TRIANGLES,0,this.dynamic.n/11);}
    if(this.rays.n){
      gl.enable(gl.BLEND);gl.depthMask(false);
      this.model(this.rayBuffer,this.rays.array());gl.drawArrays(gl.TRIANGLES,0,this.rays.n/11);
      gl.depthMask(true);gl.disable(gl.BLEND);
    }
  }
}

export function previewScene(plate,cam){
  if(!plate)return null;
  const view=new SeaScene(plate);
  const sites=[
    {id:22,kind:"base",team:1,owner:1,x:.62,y:.62,leg:1.94,radius:1.22},
    {id:3,kind:"beacon",team:0,owner:0,x:5.18,y:4.38,radius:.81},
    {id:5,kind:"camp",team:0,owner:1,x:6.06,y:6.79,radius:.74},
    {id:8,kind:"beacon",team:0,owner:2,x:8.47,y:6.19,radius:.81},
    {id:9,kind:"camp",team:0,owner:0,x:9.31,y:9.12,radius:.78},
  ];
  const fleet=[
    {id:11,kind:"regular",team:1,x:6.96,y:4.72,heading:1.42},
    {id:15,kind:"cannon",team:1,x:7.53,y:4.79,heading:1.42},
    {id:18,kind:"fast",team:1,x:7.17,y:5.18,heading:1.42},
    {id:21,kind:"fast",team:2,x:10.18,y:6.79,heading:-2.91},
    {id:22,kind:"regular",team:2,x:10.60,y:7.12,heading:-2.91}
  ],poses=new Map();
  let prior=0;
  return (at,detail)=>{
    if(!view.ok||at-prior<(detail?1/30:.22))return;
    prior=at;
    const w=plate.clientWidth,h=plate.clientHeight;
    if(!detail)at=0;
    cam.viewport(w,h);cam.zoom=w<h?2.07:2.13;cam.x=w<h?6.93:5.96;cam.y=w<h?6.91:8.15;
    cam.yaw=.72+Math.sin(at*.17)*.12;cam.pitch=.51;
    for(const u of fleet){
      const q={x:u.x+Math.sin(at*.26+u.id)*.13,y:u.y+Math.cos(at*.25+u.id)*.11,a:u.heading+Math.sin(at*.62)*.08,hurtAt:-99,trail:[]};
      poses.set(u.id,q);
    }
    view.draw({sites,units:fleet},cam,poses,at,w,h,detail);
  };
}

