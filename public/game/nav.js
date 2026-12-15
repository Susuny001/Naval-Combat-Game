import {SIZE,clamp} from "./rules.js";
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const STEP=.25, N=SIZE/STEP;
const position=i=>({x:(i%N+.5)*STEP,y:(Math.floor(i/N)+.5)*STEP});
const index=(x,y)=>clamp(Math.floor(x/STEP),0,N-1)+clamp(Math.floor(y/STEP),0,N-1)*N;
const edges=[[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
export function corner(p) { return {x:p.x<SIZE/2?0:SIZE,y:p.y<SIZE/2?0:SIZE}; }
export function containsBase(p,x,y,leg,margin=0) {
  const c=corner(p);
  return Math.abs(x-c.x)+Math.abs(y-c.y) <= leg+margin*Math.SQRT2;
}
export function lineClear(a,b,valid) {
  const d=distance(a,b),n=Math.max(1,Math.ceil(d/.105));
  for(let i=1;i<=n;i++) if(!valid(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n)) return false;
  return true;
}
class Heap {
  a=[];
  push(v){
    let i=this.a.push(v)-1;
    while(i>0){const p=(i-1)>>1;if(this.a[p][0]<=v[0])break;this.a[i]=this.a[p];i=p;}
    this.a[i]=v;
  }
  pop(){
    const top=this.a[0],tail=this.a.pop();
    if(this.a.length){let i=0;while(i*2+1<this.a.length){let c=i*2+1;if(c+1<this.a.length&&this.a[c+1][0]<this.a[c][0])c++;if(this.a[c][0]>=tail[0])break;this.a[i]=this.a[c];i=c;}this.a[i]=tail;}
    return top;
  }
}

export function pathfind(from,to,valid) {
  if (lineClear(from,to,valid)) return [to];
  const start=index(from.x,from.y), goal=index(to.x,to.y), heap=new Heap();
  const scores=new Float64Array(N*N); scores.fill(Infinity);
  const parent=new Int32Array(N*N); parent.fill(-1);
  const done=new Uint8Array(N*N), known=new Int8Array(N*N);
  const h=i=>{const p=position(i);return Math.hypot(p.x-to.x,p.y-to.y)/STEP;};
  let closest=start,best=h(start);
  for(let dx=-2;dx<=2;dx++) for(let dy=-2;dy<=2;dy++){
    const x=start%N+dx,y=(start/N|0)+dy,i=y*N+x;
    if(x<0||x>=N||y<0||y>=N)continue;
    const p=position(i);
    if(lineClear(from,p,valid)){scores[i]=distance(from,p)/STEP;heap.push([scores[i]+h(i),i]);}
  }
  while(heap.a.length){
    const [,i]=heap.pop();
    if(done[i])continue;
    done[i]=1;
    const p=position(i),d=h(i);
    if(d<best){best=d;closest=i;}
    if(i===goal||(d<2.2&&lineClear(p,to,valid))) {closest=i;break;}
    const x0=i%N,y0=Math.floor(i/N);
    for(const [dx,dy,cost] of edges){
      const x=x0+dx,y=y0+dy,j=y*N+x;
      if(x<0||x>=N||y<0||y>=N||done[j]||scores[i]+cost>=scores[j])continue;
      const q=position(j);
      if(!known[j]) known[j]=valid(q.x,q.y)?1:-1;
      if(known[j]<0||!valid((p.x+q.x)/2,(p.y+q.y)/2))continue;
      parent[j]=i; scores[j]=scores[i]+cost;heap.push([scores[j]+h(j),j]);
    }
  }
  if(!done[closest])return [];
  const reverse=[];
  for(let i=closest;i!==-1;i=parent[i])reverse.push(position(i));
  reverse.reverse();
  if(lineClear(reverse.at(-1),to,valid))reverse.push(to);
  const smooth=[];
  let p=from,next=0;
  while(next<reverse.length){
    let i=next;
    for(let j=Math.min(reverse.length-1,next+20);j>i;j--) if(lineClear(p,reverse[j],valid)){i=j;break;}
    p=reverse[i];smooth.push(p);next=i+1;
  }
  return smooth;
}
