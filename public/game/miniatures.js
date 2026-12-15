/* Original fictional miniatures. These meshes are presentation only. */
const TAU=2*Math.PI;
const normals=(ax,ay,az,bx,by,bz)=>{const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx,m=Math.hypot(x,y,z)||1;return [x/m,y/m,z/m];};
const paint=new Map();
export function rgb(hex){
  if(Array.isArray(hex))return hex;
  let a=paint.get(hex);
  if(!a){const c=parseInt(hex.replace("#",""),16);a=[(c>>16)/255,((c>>8)&255)/255,(c&255)/255];paint.set(hex,a);}
  return a;
}
export const teamPaint=(team)=>team===1?"#47cfb4":team===2?"#f17668":"#d6caa4";
const tone=(p,n)=>rgb(p).map(x=>Math.max(0,Math.min(1,x*n)));
const clay=(t)=>t===1?"#296759":t===2?"#7d484e":"#53636b";

export class Geometry{
  constructor(count=5000){this.data=new Float32Array(count*11);this.n=0;}
  wipe(){this.n=0;}
  expand(extra){
    if(this.n+extra<=this.data.length)return;
    const next=new Float32Array(Math.max(this.n+extra,this.data.length*2));next.set(this.data);this.data=next;
  }
  append(a){this.expand(a.length);this.data.set(a,this.n);this.n+=a.length;}
  array(){return this.data.subarray(0,this.n);}
  tri(a,b,c,color,shine=.12,alpha=1,light=0,up=false){
    const [nx,ny,nz]=normals(b[0]-a[0],b[1]-a[1],b[2]-a[2],c[0]-a[0],c[1]-a[1],c[2]-a[2]);
    const flip=up&&ny<0?-1:1,[r,g,v]=rgb(color);
    this.expand(33);let i=this.n;const d=this.data;
    for(const point of [a,b,c]){
      d[i++]=point[0];d[i++]=point[1];d[i++]=point[2];
      d[i++]=nx*flip;d[i++]=ny*flip;d[i++]=nz*flip;
      d[i++]=r;d[i++]=g;d[i++]=v;d[i++]=alpha;d[i++]=shine+light*2;
    }
    this.n=i;
  }
  quad(a,b,c,d,color,shine=.12,alpha=1,light=0,up=false){
    this.tri(a,b,c,color,shine,alpha,light,up);this.tri(a,c,d,color,shine,alpha,light,up);
  }
  disk(points,color,shine=.12,alpha=1,light=0,center=null){
    const n=points.length;
    const c=center??points.reduce((total,p)=>[total[0]+p[0]/n,total[1]+p[1]/n,total[2]+p[2]/n],[0,0,0]);
    for(let i=0;i<n;i++)this.tri(c,points[(i+1)%n],points[i],color,shine,alpha,light,true);
  }
  wall(base,top,color,shine=.12,alpha=1,light=0){
    for(let i=0;i<base.length;i++){
      const j=(i+1)%base.length;
      this.quad(base[i],top[i],top[j],base[j],typeof color==="function"?color(i):color,shine,alpha,light);
    }
  }
}

const ring=(cx,cz,y,r,n=14,offset=0,curve=null)=>{
  return Array.from({length:n},(_,i)=>{
    const a=i*TAU/n+offset,k=r*(curve?.(a)??1);
    return [cx+Math.cos(a)*k,y,cz+Math.sin(a)*k];
  });
};
const reshape=(poly,x,y,z,r=1,a=0,dx=1,dz=1)=>{
  const c=Math.cos(a),s=Math.sin(a);
  return poly.map(([u,v])=>[x+r*(u*dx*c-v*dz*s),y,z+r*(u*dx*s+v*dz*c)]);
};
const cut=[[-1,-.70],[-.69,-1],[.68,-1],[1,-.69],[1,.70],[.68,1],[-.69,1],[-1,.68]];
const hulls={
  regular:[[-1.12,-.54],[-.80,-.83],[.45,-.78],[1.12,-.49],[1.65,0],[1.12,.49],[.45,.78],[-.80,.83],[-1.12,.54]],
  fast:[[-1.24,-.50],[-.78,-.81],[.35,-.59],[1.84,0],[.35,.59],[-.78,.81],[-1.24,.50]],
  cannon:[[-1.19,-.66],[-.83,-1.00],[.60,-.96],[1.15,-.68],[1.51,0],[1.15,.68],[.60,.96],[-.83,1.00],[-1.19,.66]],
};
const box=(m,x,z,floor,h,w,d,top,side,a=0,bevel=.10,shine=.18)=>{
  const a0=reshape(cut,x,floor,z,1,a,w,d),a1=reshape(cut,x,floor+h*(1-bevel),z,1,a,w,d);
  const a2=reshape(cut,x,floor+h,z,1-bevel,a,w,d);
  m.wall(a0,a1,side,shine);m.wall(a1,a2,tone(top,.91),shine);m.disk(a2,top,shine);
};
const cylinder=(m,x,z,y,h,bottom,top,n,coat,lid,shine=.13,light=0)=>{
  const a=ring(x,z,y,bottom,n,.14),b=ring(x,z,y+h,top,n,.14);
  m.wall(a,b,coat,shine,1,light);m.disk(b,lid,shine,1,light);
};
const rng=(state)=>()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
const deckTiles=(m,x,z,y,r,owner,a)=>{
  const pattern=[[-.75,-.60],[-.72,.58],[.63,-.56],[.73,.53]];
  for(let i=0;i<pattern.length;i++){
    const p=reshape([pattern[i]],x,y,z,r,a)[0];
    box(m,p[0],p[2],y,.026,r*.114,r*.12,i>1?teamPaint(owner):"#9ea99a","#23434a",a,.10,.19);
  }
};
function verge(m,A,B,col,alpha=.25){
  for(let i=0;i<A.length;i++){
    const j=(i+1)%A.length;m.quad(A[j],A[i],B[i],B[j],col,.03,alpha,.15,true);
  }
}
function shadow(water,x,z,rx,rz,opacity){
  const soft=(y,r)=>ring(x+rx*.17,z+rz*.17,y,r,13,.09).map(([u,h,v])=>[x+(u-x)*rx,h,z+(v-z)*rz]);
  const outer=soft(.0007,1.25),near=soft(.001,1.01),core=soft(.0012,.79);
  verge(water,outer,near,"#061c2d",opacity*.28);
  verge(water,near,core,"#071b2a",opacity*.61);
  water.disk(core,"#041727",.02,opacity);
}
function sprig(m,x,z,y,h,seed){
  const n=5+(seed%2),points=ring(x,z,y,.018,n,seed*.71),base=ring(x,z,y+h*.58,h*.36,n,seed*.71);
  m.wall(points,base,n=>n%2?"#4a7559":"#326249",.06);
  m.disk(base,"#91ad69",.09,1,0,[x+h*.11,y+h,z+h*.14]);
}
function cliff(m,p,water){
  const {x,z,r,id}=p,k=(a)=>.96+.104*Math.sin(a*3+id*.97)+.055*Math.cos(a*5-id*.63);
  const shape=(y,s)=>ring(x,z,y,r*s,16,id*.11,k);
  shadow(water,x+r*.08,z+r*.20,r*1.15,r*1.11,.37);
  const skirt=shape(-.006,1.20),edge=shape(-.003,1.06),sub=shape(-.0001,.94);
  verge(water,skirt,edge,"#3a9d99",.21);verge(water,edge,sub,"#56c2b7",.40);
  const outerTide=shape(.0014,1.14),innerTide=shape(.0017,1.082);
  for(let i=0;i<outerTide.length;i++){
    const j=(i+1)%outerTide.length;
    if((i*3+id)%7<4)water.quad(outerTide[i],outerTide[j],innerTide[j],innerTide[i],"#c4eede",.17,.23+(i%3)*.05,.16,true);
  }
  const bottom=shape(.003,1.02),rock=shape(.064,.97),shelf=shape(.115,.90),grass=shape(.145,.74);
  m.wall(bottom,rock,i=>i%4?"#284450":"#415a5a",.08);
  m.wall(rock,shelf,i=>i%3?"#97896a":"#b0a277",.12);
  m.wall(shelf,grass,i=>i%3?"#bfb086":"#dbc397",.09);
  m.disk(grass,p.owner===1?"#639975":p.owner===2?"#a6855e":"#7d9668",.065,1,0,[x,.151,z]);
  const random=rng(id*757+12);
  for(let j=0;j<11;j++){
    const a=random()*TAU,l=r*(.57+random()*.14),dx=x+Math.cos(a)*l,dz=z+Math.sin(a)*l;
    if((j+id)%3===0)
      box(m,dx,dz,.130,.030+random()*.051,.036+random()*.024,.042,"#c3b694","#68725a",a*.55,.23,.08);
    else sprig(m,dx,dz,.141,.055+random()*.050,id+j*13);
  }
}
function beacons(m,p){
  const {x,z,r,owner,id}=p,team=teamPaint(owner),angle=(id*.31)%1.3;
  box(m,x,z,.147,.044,r*.52,r*.48,"#a0b7aa","#536f6d",angle,.10,.22);
  for(const [mx,,mz] of reshape([[-.56,.21],[-.49,.33],[.48,-.29]],x,0,z,r,angle))
    box(m,mx,mz,.139,.047,r*.093,r*.108,"#c3b88c","#6e7d6f",angle,.11,.18);
  for(let i=0;i<4;i++){
    const y=angle+i*TAU/4,ix=x+Math.cos(y)*r*.43,iz=z+Math.sin(y)*r*.43;
    cylinder(m,ix,iz,.183,.023,.018,.014,6,"#2f625e",team,.23);
  }
  cylinder(m,x,z,.19,.057,r*.30,r*.27,10,"#364b4a","#cbc2a1",.21);
  cylinder(m,x,z,.246,.090,r*.23,r*.20,10,"#c8c0a1","#d8d6ab",.14);
  cylinder(m,x,z,.335,.042,r*.208,r*.19,10,owner?team:"#587d76","#e5debb",.26);
  cylinder(m,x,z,.377,.072,r*.192,r*.161,10,"#c8c0a1","#dfd9b5",.14);
  cylinder(m,x,z,.449,.035,r*.23,r*.224,10,"#294354","#6b8d86",.31);
  cylinder(m,x,z,.484,.055,r*.163,r*.15,10,owner?team:"#ffdc90","#fff2b6",.30,.45);
  cylinder(m,x,z,.536,.050,r*.205,.02,10,"#3b5964","#fff3c2",.34);
  for(let i=0;i<3;i++){
    const a=angle+i*TAU/3;
    const x1=x+Math.cos(a)*r*.17,z1=z+Math.sin(a)*r*.17;
    cylinder(m,x1,z1,.478,.068,.007,.007,4,"#233a45","#67817f",.13);
  }
}
function camp(m,p){
  const {x,z,r,owner,id,role}=p,a=Math.atan2(SIZE_X-z,SIZE_X-x)+id*.18,coat=teamPaint(owner);
  box(m,x,z,.145,.060,r*.58,r*.47,"#9aa58f","#3f5b5b",a,.09,.19);
  const platform=(l,d)=>reshape([[l,d]],x,.205,z,r,a)[0];
  const [x1,y1,z1]=platform(-.05,.02);
  box(m,x1,z1,y1,.021,r*.50,r*.40,clay(owner),"#2b454d",a,.12,.14);
  // Exportable model details are visible at a close camera, not only in a thumbnail.
  for(const k of [-1,1]){
    const [ax,,az]=platform(.37,k*.21);
    box(m,ax,az,.204,.020,r*.104,r*.12,"#e0cf9e","#747e71",a,.15,.18);
  }
  const [hx,,hz]=platform(-.20,-.04);
  box(m,hx,hz,.223,.100,r*.275,r*.26,owner?coat:"#5b7f82","#365560",a,.17,.28);
  box(m,hx,hz,.316,.038,r*.20,r*.18,"#294858","#536e71",a,.18,.28);
  const [bridge,,bz]=platform(-.17,.18);
  box(m,bridge,bz,.263,.033,r*.174,r*.062,"#73a9a8","#224657",a,.14,.34);
  const [lx,,lz]=platform(.01,-.14);
  box(m,lx,lz,.318,.039,r*.035,r*.038,"#d4e4b8","#37566b",a,.19,.33);
  const [dc,,zc]=platform(.20,.05);
  cylinder(m,dc,zc,.226,.051,r*.134,r*.11,8,"#4c6670","#d4dbc0",.32);
  if(role==="guard"){
    for(const k of [-1,1]){
      const [q,,b]=platform(-.02,k*.37);
      box(m,q,b,.205,.10,r*.41,r*.053,coat,"#46616b",a,.11,.24);
    }
  }else{
    const [fx,,fz]=platform(.25,-.27);
    cylinder(m,fx,fz,.21,.167,.009,.006,5,"#93a9a1","#e3ede1",.36);
    m.tri([fx,.376,fz],[fx+.088,.351,fz+.038],[fx,.323,fz],coat,.08);
  }
  deckTiles(m,x,z,.205,r*.76,owner,a);
}
const SIZE_X=6.5;
function harbor(m,p,water){
  const {x,z,owner}=p, leg=p.leg,xo=x<6.5?0:13,zo=z<6.5?0:13,dx=xo? -1:1,dz=zo?-1:1;
  const tri=(y,s)=>[[xo,y,zo],[xo+dx*s,y,zo],[xo,y,zo+dz*s]];
  function rim(y,size){const v=tri(y,size);return dx===dz?v:[v[0],v[2],v[1]];}
  shadow(water,x+(dx<0?-.18:.16),z+(dz<0?-.18:.16),leg*.54,leg*.55,.42);
  verge(water,rim(-.002,leg+.30),rim(-.001,leg+.02),"#59b9ac",.35);
  m.wall(rim(.012,leg+.06),rim(.121,leg+.054),"#304d56",.16);
  m.wall(rim(.121,leg+.054),rim(.164,leg),"#6e8b88",.20);
  m.disk(rim(.164,leg),clay(owner),.23);
  const a=dx===dz?(xo?-.75:2.386):(xo?2.386:-.75);
  const coat=teamPaint(owner),size=Math.max(.38,p.leg*.33);
  box(m,x,z,.158,.077,size*.94,size*.67,"#879f97","#385260",a,.14,.20);
  box(m,x,z,.231,.143,size*.60,size*.44,clay(owner),"#243c4d",a,.15,.27);
  box(m,x,z,.358,.056,size*.45,size*.36,coat,"#536f73",a,.11,.34);
  box(m,x,z,.416,.024,size*.28,size*.23,"#1a3f4f",coat,a,.12,.31);
  const stripes=reshape([[.18,.30],[-.18,.30],[.18,-.30],[-.18,-.30]],x,0,z,size,a);
  for(let i=0;i<stripes.length;i++){
    const [sx,,sz]=stripes[i];
    box(m,sx,sz,.370,.015,size*.104,size*.046,"#e5d7ad",coat,a,.18,.35);
  }
  const pads=reshape([[-.61,-.48],[.59,.44],[.70,-.44]],x,.239,z,size,a);
  for(let i=0;i<pads.length;i++){
    const [u,,v]=pads[i];
    cylinder(m,u,v,.221,.058,size*.11,size*.085,7,"#334c59",coat,.33);
  }
  const masts=reshape([[-.24,-.26],[.14,.15]],x,0,z,size,a);
  for(const [u,,v] of masts){
    cylinder(m,u,v,.433,.156,.013,.009,5,"#c2d4c3","#b7f0cd",.32,.10);
    cylinder(m,u,v,.577,.030,.025,.018,6,coat,"#e5ffd0",.24,.60);
  }
}
export function scenery(frame){
  const solid=new Geometry(),wet=new Geometry();
  for(const q of frame.sites){
    const p={...q,z:q.y,r:q.radius};
    if(p.kind==="base")harbor(solid,p,wet);
    else {
      cliff(solid,p,wet);
      if(p.kind==="beacon")beacons(solid,p);
      else camp(solid,p);
    }
  }
  return {solid:solid.array(),wet:wet.array()};
}

export function vessel(m,wet,u,q,r,beat,detail){
  const team=teamPaint(u.team),x=q.x,z=q.y,a=q.a;
  const model=hulls[u.kind]??hulls.regular,len=r*(u.kind==="fast"?1.20:u.kind==="cannon"?1.12:1.02);
  const yaw=Math.cos(a),sin=Math.sin(a);
  const sink=detail?Math.sin(beat*2.03+u.id*.8)*.010:0,y=.021+sink,h=.078+r*.17;
  const hit=Math.max(0,1-(beat-q.hurtAt)/.25);
  const sculpt=u.kind==="fast"?.75:u.kind==="cannon"?1.09:.94;
  const waterline=reshape(model,x,y,z,len,a,.88,.78*sculpt);
  const rim=reshape(model,x,y+h*.28,z,len,a,.96,.88*sculpt);
  const shoulder=reshape(model,x,y+h*.72,z,len,a,1,sculpt);
  const trim=reshape(model,x,y+h,z,len*.96,a,1,sculpt);
  shadow(wet,x,z,len*(1.30+.18*Math.abs(yaw)),len*(1.30+.18*Math.abs(sin)),.34);
  m.wall(waterline,rim,"#172d46",.26);
  m.wall(rim,shoulder,i=>i%3?tone(team,.66):tone(team,.84),.29);
  m.wall(shoulder,trim,hit>.42?"#ffcd9e":team,.36);
  m.disk(trim,hit>.53?"#edd3a0":"#496574",.32);
  const A=(dx,dz)=>[x+len*(dx*yaw-dz*sin),z+len*(dx*sin+dz*yaw)];
  const piece=(dx,dz,y0,high,w,d,top,side)=>{
    const [px,pz]=A(dx,dz);box(m,px,pz,y0,high,len*w,len*d,top,side,a,.14,.29);
  };
  piece(.53,0,y+h,.017,.40,.29,u.kind==="fast"?"#e4ecc6":"#91b6b9","#254956");
  if(u.kind==="fast"){
    piece(-.12,0,y+h,.054,.49,.21,"#163e58","#124255");
    piece(-.73,-.51,y+h*.84,.039,.45,.15,team,"#355e69");
    piece(-.73,.51,y+h*.84,.039,.45,.15,team,"#355e69");
    for(const side of [-1,1]){
      const [vx,vz]=A(-1.08,side*.50);
      cylinder(m,vx,vz,y+h*.87,.024,.024,.021,5,"#284f65","#a1eee0",.31,.39);
    }
  }else if(u.kind==="cannon"){
    piece(-.50,0,y+h,.048,.41,.42,"#1f4960","#1d4056");
    for(const k of [-1,1]){
      piece(.17,k*.56,y+h,.061,.48,.19,"#698d98","#244b63");
      const [px,pz]=A(.31,k*.56);
      cylinder(m,px,pz,y+h+.048,.027,.046,.044,8,"#25485f","#81bacc",.36);
      cylinder(m,px,pz,y+h+.073,.023,.037,.029,8,team,"#a8dff5",.39,.26);
    }
    piece(-.56,0,y+h+.046,.032,.22,.24,team,"#2c5569");
  }else{
    piece(-.30,0,y+h,.062,.46,.42,"#d1d7bb","#325761");
    piece(.03,0,y+h+.050,.019,.16,.37,"#47758c","#244b67");
    piece(-.63,0,y+h+.057,.027,.112,.21,team,"#1d414b");
    const [mastX,mastZ]=A(-.33,.04);
    cylinder(m,mastX,mastZ,y+h+.059,.067,.010,.008,5,"#748f8f","#cdede0",.22);
    cylinder(m,mastX,mastZ,y+h+.117,.011,.019,.014,5,team,"#eefaaf",.31,.44);
  }
  const [fx,fz]=A(1.11,0);cylinder(m,fx,fz,y+h,.021,.018,.012,5,team,"#fff7c6",.28,.57);
  if(detail){
    const trail=q.trail;
    for(let i=0;i<trail.length-1;i++){
      const t=trail[i],v=trail[i+1],fade=Math.max(0,1-(beat-v.t)/.84);
      for(const k of [-1,1]){
        const width=len*(.30+(1-fade)*1.45)*k;
        const tx=t.x-Math.sin(t.a)*width,tz=t.y+Math.cos(t.a)*width;
        const vx=v.x-Math.sin(v.a)*width,vz=v.y+Math.cos(v.a)*width;
        wet.quad([tx,.005,tz],[vx,.005,vz],[vx+.033,.005,vz+.025],[tx+.025,.005,tz+.019],
          "#b5f5ec",.06,fade*.61,.19,true);
      }
    }
  }
}
export function lanternRays(wet,frame,at,detail){
  if(!detail)return;
  for(const p of frame.sites){
    if(p.kind!=="beacon")continue;
    const a=p.id*2.19+at*(p.owner?.60:.28),d=1.17,w=.21,l=p.owner?teamPaint(p.owner):"#ffeab2",x=p.x,z=p.y;
    const dx=Math.cos(a),dz=Math.sin(a),far=[x+d*dx,.254,z+d*dz];
    wet.tri([x,.507,z],[far[0]-dz*w,.259,far[2]+dx*w],[far[0]+dz*w,.182,far[2]-dx*w],l,.09,.14,.47,true);
  }
}

