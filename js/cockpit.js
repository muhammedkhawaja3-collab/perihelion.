// The cabin, seen from the pilot's eye. Metres, eye at the origin, +Z forward, +Y up.
// Looking forward, the viewer's RIGHT is -X. Every surface frame below uses local x = viewer's right,
// local y = up, local z = out of the surface, so labels and screens are never mirrored.
//
// How it stays cheap: everything static is merged per material, and everything that moves (levers, needles,
// crew) is bound rigidly to a bone and merged into one skinned mesh per material. Bones live in cabin space
// (not world space), so there is no jitter when the ship is a long way from the scene origin.
// Cabin lamps and the star are added inside the material shader, so they never spill on to the outside
// world, and starlight only lands where a straight line really passes through a window.
import * as THREE from 'three';
import {tex} from './assets.js';
import {SLOTS,CREW} from './catalog.js';
import {clamp,lerp,damp,RNG} from './util.js';

const V=(x,y,z)=>new THREE.Vector3(x,y,z),C=c=>new THREE.Color(c),D=Math.PI/180;
const M4=()=>new THREE.Matrix4(),T=(x,y,z)=>M4().makeTranslation(x,y,z);
const RX=a=>M4().makeRotationX(a),RY=a=>M4().makeRotationY(a),RZ=a=>M4().makeRotationZ(a);
const mul=(...m)=>m.reduce((a,b)=>a.multiply(b),M4());
const mix=(a,b,k)=>C(a).lerp(C(b),k);
const font=(w,px)=>`${w} ${px}px "Saira Condensed","Arial Narrow",sans-serif`;
const FLOOR=-1.15;

// ---------------------------------------------------------------- geometry
function grid(nu,nv,fn){ // fn(u,v) -> Vector3; u runs to the viewer's right, v up
  const p=[],uv=[],ix=[];
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const q=fn(i/nu,j/nv,i,j);p.push(q.x,q.y,q.z);uv.push(i/nu,j/nv)}
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*(nu+1)+i,b=a+1,d=a+nu+1,c=d+1;ix.push(a,b,c,a,c,d)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return g}
// box with rounded edges
function rbox(w,h,d,r=.005,s=1){
  r=Math.min(r,w/2.01,h/2.01,d/2.01);const n=2*s+1,p=[],nn=[],ix=[],half=[w/2-r,h/2-r,d/2-r],ax=[[0,1,2,1],[1,0,2,-1],[1,2,0,1],[2,1,0,-1],[2,0,1,1],[0,2,1,-1]];
  const off=i=>i<=s?[-1,s?-(1-i/s):0]:[1,(i-s-1)/s];
  for(const [a,b,c,sg] of ax){const base=p.length/3;
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){const [sa,qa]=off(i),[sb,qb]=off(j),v=[0,0,0],q=[0,0,0];q[a]=qa;q[b]=qb;q[c]=sg;const l=Math.hypot(...q);v[a]=sa*half[a]+r*q[a]/l;v[b]=sb*half[b]+r*q[b]/l;v[c]=sg*half[c]+r*q[c]/l;p.push(...v);nn.push(q[0]/l,q[1]/l,q[2]/l)}
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=base+j*(n+1)+i;ix.push(k,k+1,k+n+2,k,k+n+2,k+n+1)}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nn,3));g.setIndex(ix);
  // the axis table mixes handedness, so orient each triangle by its own normal
  const P=(i,o)=>o.set(p[i*3],p[i*3+1],p[i*3+2]),a=V(),b=V(),c=V(),N=V();
  for(let i=0;i<ix.length;i+=3){P(ix[i],a);P(ix[i+1],b);P(ix[i+2],c);b.sub(a);c.sub(a);b.cross(c);const k=ix[i],k2=ix[i+2];N.set(nn[k*3]+nn[k2*3],nn[k*3+1]+nn[k2*3+1],nn[k*3+2]+nn[k2*3+2]);if(b.dot(N)<0){const t=ix[i+1];ix[i+1]=ix[i+2];ix[i+2]=t}}
  g.setIndex(ix);return g}
// stuffed cushion: a superellipsoid, k sets how square it is
function pillow(w,h,d,k=5,n=7){
  const g=new THREE.BoxGeometry(2,2,2,n,n,Math.max(3,n>>1)),p=g.attributes.position,N=g.attributes.normal,h2=[w/2,h/2,d/2];
  for(let i=0;i<p.count;i++){const q=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.sin(x*Math.PI/2)*.35+x*.65),l=Math.pow(q.reduce((a,x)=>a+Math.pow(Math.abs(x),k),0),1/k),r=q.map(x=>x/l);
    p.setXYZ(i,r[0]*h2[0],r[1]*h2[1],r[2]*h2[2]);const m=r.map((x,j)=>Math.sign(x)*Math.pow(Math.abs(x),k-1)/h2[j]),z=Math.hypot(...m);N.setXYZ(i,m[0]/z,m[1]/z,m[2]/z)}
  return g}
// turned part about Y with a small bevel at each end
function turn(r1,r2,h,seg=20,b=.002){b=Math.min(b,h/3,r1/3,r2/3);
  return new THREE.LatheGeometry([[0,-h/2],[r1-2*b,-h/2],[r1-b,-h/2],[r1,-h/2+b],[r1,-h/2+2*b],[r2,h/2-2*b],[r2,h/2-b],[r2-b,h/2],[r2-2*b,h/2],[0,h/2]].map(a=>new THREE.Vector2(Math.max(0,a[0]),a[1])),seg)}
const lathe=(pts,seg=24)=>new THREE.LatheGeometry(pts.map(a=>new THREE.Vector2(...a)),seg);
// swept elliptical limb or cable. rad: number | [rx,ry] per point. wr(t,a) scales the radius for folds.
function loft(pts,rad,{seg=12,rings=16,cap=1,wr=null,up=V(0,0,1)}={}){
  const cv=new THREE.CatmullRomCurve3(pts.map(p=>p.isVector3?p:V(...p)),false,'centripetal'),n=pts.length-1,R=t=>{const k=clamp(t*n,0,n),i=Math.min(n-1,Math.floor(k)),f=(k-i)*(k-i)*(3-2*(k-i)),a=Array.isArray(rad)?rad[i]:rad,b=Array.isArray(rad)?rad[i+1]:rad,A=Array.isArray(a)?a:[a,a],B=Array.isArray(b)?b:[b,b];return[lerp(A[0],B[0],f),lerp(A[1],B[1],f)]};
  const rows=[],ring=(t,off,k)=>rows.push([t,off,k]);
  if(cap){ring(0,-1,.02);ring(0,-.85,.53);ring(0,-.45,.89)}for(let j=0;j<=rings;j++)ring(j/rings,0,1);if(cap){ring(1,.45,.89);ring(1,.85,.53);ring(1,1,.02)}
  let len=cv.getLength();const g=grid(seg,rows.length-1,(u,v,i,j)=>{const [t,off,k]=rows[j],P=cv.getPoint(t),tg=cv.getTangent(t),X=up.clone().cross(tg);if(X.lengthSq()<1e-4)X.set(1,0,0).cross(tg);X.normalize();const Y=tg.clone().cross(X),[rx,ry]=R(t),a=-u*Math.PI*2,w=wr&&k===1?wr(t,a):1;
    return P.addScaledVector(X,Math.cos(a)*rx*k*w).addScaledVector(Y,Math.sin(a)*ry*k*w).addScaledVector(tg,off*Math.min(rx,ry)*(cap===2?.25:.8))});
  const N=g.attributes.normal,U=g.attributes.uv;for(let j=0;j<rows.length;j++){const a=j*(seg+1),b=a+seg,x=N.getX(a)+N.getX(b),y=N.getY(a)+N.getY(b),z=N.getZ(a)+N.getZ(b),l=Math.hypot(x,y,z)||1;N.setXYZ(a,x/l,y/l,z/l);N.setXYZ(b,x/l,y/l,z/l)}
  const r0=R(.5),per=Math.PI*(r0[0]+r0[1]);for(let i=0;i<U.count;i++)U.setXY(i,U.getX(i)*per,rows[Math.floor(i/(seg+1))][0]*len);g.userData.uv=1;
  return g}
const cable=(pts,r,o={})=>loft(pts,r,{seg:7,rings:Math.max(8,pts.length*5),cap:0,...o});
// four corner sheet with bevelled rim. a,b,c,d: bottom left, bottom right, top right, top left
function sheet(a,b,c,d,{th=.014,bev=.01,gap=.006,puff=0,n=0}={}){
  const w=(a.distanceTo(b)+c.distanceTo(d))/2,h=(a.distanceTo(d)+b.distanceTo(c))/2,nr=b.clone().sub(a).cross(d.clone().sub(a)).normalize();
  const st=(L)=>{const g=gap/L,e=bev/L,s=[[g,0],[g+e*.35,.7],[g+e,1],[g+e*1.5,1]];const m=[];for(let i=1;i<n;i++)m.push([lerp(g+e*1.5,1-g-e*1.5,i/n),1]);return[...s,...m,...s.slice().reverse().map(x=>[1-x[0],x[1]])]};
  const U=st(w),W=st(h),g=grid(U.length-1,W.length-1,(u,v,i,j)=>{const[x,hx]=U[i],[y,hy]=W[j],p=a.clone().lerp(b,x).lerp(d.clone().lerp(c,x),y),q=puff*(1-Math.pow(Math.abs(2*x-1),3))*(1-Math.pow(Math.abs(2*y-1),3));return p.addScaledVector(nr,th*Math.min(hx,hy)+q)});
  const t=g.attributes.uv;for(let j=0,k=0;j<W.length;j++)for(let i=0;i<U.length;i++,k++)t.setXY(k,U[i][0]*w,W[j][0]*h);g.userData.uv=1;return g}
function quadFrame(a,b,c,d){const o=a.clone().add(b).add(c).add(d).multiplyScalar(.25),x=b.clone().add(c).sub(a).sub(d).normalize(),y=c.clone().add(d).sub(a).sub(b),z=x.clone().cross(y).normalize();y.copy(z).cross(x);return M4().makeBasis(x,y,z).setPosition(o)}
function boxUV(g){const p=g.attributes.position,n=g.attributes.normal,u=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i++){const x=Math.abs(n.getX(i)),y=Math.abs(n.getY(i)),z=Math.abs(n.getZ(i));let a,b;if(z>=x&&z>=y){a=p.getX(i);b=p.getY(i)}else if(y>=x){a=p.getX(i);b=p.getZ(i)}else{a=p.getZ(i);b=p.getY(i)}u[i*2]=a;u[i*2+1]=b}
  g.setAttribute('uv',new THREE.BufferAttribute(u,2))}

// ---------------------------------------------------------------- small tiling textures, cached for the session
const TX={};
const hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)};
const pn=(u,v,fu,fv,s=0)=>{const x=u*fu,y=v*fv,i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j,f=a*a*(3-2*a),g=b*b*(3-2*b),h=(p,q)=>hash(((p%fu)+fu)%fu+s,((q%fv)+fv)%fv+s*3);return lerp(lerp(h(i,j),h(i+1,j),f),lerp(h(i,j+1),h(i+1,j+1),f),g)};
const tau=Math.PI*2,wv=x=>.5+.5*Math.sin(x*tau);
const weave=(u,v,n)=>{const x=u*n,y=v*n,o=(Math.floor(x)+Math.floor(y))%2,a=Math.sin((x%1)*Math.PI),b=Math.sin((y%1)*Math.PI);return o?a*(.55+.45*b):b*(.55+.45*a)};
// name: [size, bump strength, (u,v)=>[height, shade or [r,g,b], alpha]]
const RECIPE={
  nomex:[256,2.2,(u,v)=>{const h=weave(u,v,16);return[h,.72+.28*h-.12*pn(u,v,64,64)]}],
  pbi:[256,2.4,(u,v)=>{const t=weave(u,v,32),r=Math.max(Math.pow(wv(u*4),14),Math.pow(wv(v*4),14));return[t*.4+r*.8,.7+.16*t+.2*r]}],
  beta:[256,1.5,(u,v)=>{const x=(u*16+Math.floor(v*32)/2*.5)%1,h=Math.sin(x*Math.PI)*.8+.2*Math.sin(v*32*Math.PI)**2;return[h,.86+.14*h]}],
  suede:[256,1.1,(u,v)=>{const a=pn(u,v,90,90),b=pn(u,v,7,9,3),c=pn(u,v,24,20,5);return[a*.6+c*.4,.62+.3*b+.18*a]}],
  leather:[256,2.6,(u,v)=>{let m=9,m2=9;const n=22,x=u*n,y=v*n;for(let i=-1;i<2;i++)for(let j=-1;j<2;j++){const a=Math.floor(x)+i,b=Math.floor(y)+j,wa=((a%n)+n)%n,wb=((b%n)+n)%n,d=Math.hypot(a+hash(wa,wb)-x,b+hash(wb+9,wa)-y);if(d<m){m2=m;m=d}else if(d<m2)m2=d}const e=clamp((m2-m)*3.2,0,1);return[e,.8+.2*e]}],
  brushed:[256,.45,(u,v)=>{const a=pn(u,v,4,256),b=pn(u,v,9,128,4);return[a,.8+.13*a+.07*b]}],
  felt:[256,1.7,(u,v)=>{const a=pn(u,v,70,28),b=pn(u,v,26,80,7),c=pn(u,v,128,128,2);return[(a+b)*.5,.62+.2*a+.2*b*c+.1*c]}],
  poly:[256,.7,(u,v)=>{const a=pn(u,v,60,60),b=pn(u,v,6,6,2);return[a,.9+.06*b+.04*a]}],
  wood:[512,.9,(u,v)=>{const w=pn(u,v,3,4)*.55+pn(u,v,6,9,5)*.2,r=wv(v*5+w*1.7),p=pn(u,v,22,256),q=pn(u,v,5,110,8),k=clamp(.18+.55*r+.3*q-.34*(p>.78?1:0),0,1);return[p*.5+q*.2,[lerp(.17,.56,k),lerp(.078,.3,k),lerp(.036,.155,k)]]}],
  perf:[256,3,(u,v)=>{const x=((u*4)%1)-.5,y=((v*4)%1)-.5,d=Math.hypot(x,y),b=pn(u,v,5,200);return[d<.3?0:d<.36?(d-.3)/.06:1,d<.3?.03:.72+.22*b]}],
  soft:[256,.9,(u,v)=>{const a=pn(u,v,110,110);return[a,.92+.08*a]}],
  rubber:[256,4,(u,v)=>{const x=(u*8)%1,r=clamp(Math.min(x,1-x)*9-1.2,0,1),n=pn(u,v,60,60);return[r,.45+.5*r+.08*n]}],
  cork:[256,1.6,(u,v)=>{const a=pn(u,v,34,34),b=pn(u,v,15,17,4),c=pn(u,v,58,61,9),dk=c>.8?.45:1,k=(.55+.3*a+.25*b)*dk;return[dk*.6+a*.4,[.66*k,.45*k,.27*k]]}],
  grate:[128,4,(u,v)=>{const x=Math.abs(((u*4)%1)-.5)*2,y=Math.abs(((v*4)%1)-.5)*2,m=Math.max(x,y),s=m>.68?1:0;return[clamp((m-.66)*7,0,1),.85,s]}],
  mag:[256,2.4,(u,v)=>{const x=((u*2)%1)-.5,y=((v*2)%1)-.5,d=Math.hypot(x,y),b=pn(u,v,200,5),k=d<.24?0:d<.27?.5:1;return[d<.24?.75:d<.28?0:1,d<.24?.3+.06*b:d<.28?.12:.62+.24*b,1]}],
  suitw:[128,1.6,(u,v)=>{const h=weave(u,v,16);return[h,.84+.16*h]}]
};
function gen(name){
  if(TX[name])return TX[name];const[N,k,fn]=RECIPE[name],H=new Float32Array(N*N),a=new Uint8Array(N*N*4),b=new Uint8Array(N*N*4);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,r=fn((x+.5)/N,(y+.5)/N),c=Array.isArray(r[1])?r[1]:[r[1],r[1],r[1]];H[i]=r[0];for(let j=0;j<3;j++)a[i*4+j]=clamp(c[j],0,1)*255;a[i*4+3]=(r[2]??1)*255}
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,dx=(H[y*N+(x+1)%N]-H[y*N+(x+N-1)%N])*k,dy=(H[((y+1)%N)*N+x]-H[((y+N-1)%N)*N+x])*k,l=1/Math.hypot(dx,dy,1);b[i*4]=(-dx*l*.5+.5)*255;b[i*4+1]=(-dy*l*.5+.5)*255;b[i*4+2]=(l*.5+.5)*255;b[i*4+3]=255}
  const mk=(d,s)=>{const t=new THREE.DataTexture(d,N,N);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;if(s)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t};
  return TX[name]={map:mk(a,true),normalMap:mk(b,false)}}

// ---------------------------------------------------------------- instrument drawing
const num=(n,d=0)=>Number.isFinite(+n)?(+n).toFixed(d):'--';
const dist=(v,u)=>typeof v==='string'?v:!Number.isFinite(v)?'--':(Math.abs(v)>=1e6?num(v/1e6,2)+'M':Math.abs(v)>=1e4?num(v/1e3,1)+'k':num(v))+' '+u;
const clock=t=>typeof t==='string'?t:Number.isFinite(t)?`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}.${Math.floor(t*10%10)}`:'--';
const THEME=glow=>({
  oled:{bg:'#000',fg:'#f3f1ea',dim:'#8b8d90',line:'#2c2f33',a:glow,ok:'#8fd6a4',warn:'#ffb02e',bad:'#ff4b33',on:'#111',hz:1},
  hud:{bg:'#020a05',fg:'#9dffbe',dim:'#4fa66e',line:'#15482a',a:'#9dffbe',ok:'#9dffbe',warn:'#e8ff8a',bad:'#ffe08a',on:'#021008',hz:1},
  glass:{bg:null,fg:'#a8ffc6',dim:'#5fc483',line:'#2f7a4c',a:'#a8ffc6',ok:'#a8ffc6',warn:'#ffe27a',bad:'#ff9a6a',on:'#021008',hz:1},
  eink:{bg:'#d9d7cd',fg:'#15161a',dim:'#55575a',line:'#a9a79e',a:'#15161a',ok:'#15161a',warn:'#15161a',bad:'#15161a',on:'#e4e2d8',hz:.12},
  gauges:{bg:'#0b0d0c',fg:'#efe9d6',dim:'#a09a88',line:'#2d302c',a:'#efe9d6',ok:'#efe9d6',warn:'#ffb02e',bad:'#ff4b33',on:'#111',hz:1},
  crt:{bg:'#041008',fg:'#8dffa0',dim:'#3f9a56',line:'#134a24',a:'#8dffa0',ok:'#8dffa0',warn:'#d8ff7a',bad:'#fff29a',on:'#021008',hz:1},
  visor:{bg:null,fg:'#e8f6ff',dim:'#9cc4d8',line:'#4a7d95',a:glow,ok:'#e8f6ff',warn:'#ffc04a',bad:'#ff6a4a',on:'#0a1418',hz:1}});
function tx(g,s,x,y,w,px,c,al='left'){g.font=font(w,px);g.fillStyle=c;g.textAlign=al;g.fillText(s,x,y)}
function fit(g,s,x,y,w,px,c,max,al='left'){g.font=font(w,px);const m=g.measureText(s).width;tx(g,s,x,y,w,m>max?Math.max(14,px*max/m):px,c,al)}
function bar(g,x,y,w,h,v,c,q,segs=0){g.fillStyle=q.line;g.fillRect(x,y,w,h);g.fillStyle=c;v=clamp(v||0,0,1);if(!segs)g.fillRect(x,y,w*v,h);else for(let i=0;i<segs;i++)if(i<Math.round(v*segs))g.fillRect(x+i*w/segs,y,w/segs-3,h)}
const base=(g,W,H,q)=>{g.clearRect(0,0,W,H);if(q.bg){g.fillStyle=q.bg;g.fillRect(0,0,W,H)}g.textBaseline='alphabetic'};
function warnBar(g,x,y,w,h,s,q){const k=s.warn;if(!k)return false;const c=k.level>=3?q.bad:k.level>=2?q.warn:q.fg;g.fillStyle=c;g.fillRect(x,y,w,h);
  g.fillStyle=q.on;g.beginPath();g.moveTo(x+h*.55,y+h*.18);g.lineTo(x+h*.9,y+h*.82);g.lineTo(x+h*.2,y+h*.82);g.fill();tx(g,'!',x+h*.55,y+h*.76,800,h*.5,c,'center');
  fit(g,k.title||'',x+h*1.1,y+h*(k.text?.48:.68),800,h*(k.text?.46:.6),q.on,w-h*1.3);if(k.text)fit(g,k.text,x+h*1.1,y+h*.86,600,h*.34,q.on,w-h*1.3);return true}
const DRAW={
  pri(g,W,H,s,q,un){base(g,W,H,q);const p=26;
    if(!warnBar(g,12,12,W-24,66,s,q)){fit(g,s.region||'',p,56,600,34,q.dim,W*.6);tx(g,clock(s.clock),W-p,56,600,34,q.fg,'right')}
    g.fillStyle=q.line;g.fillRect(12,84,W-24,2);
    tx(g,num(s.speed),p-4,222,700,158,q.fg);g.font=font(700,158);const sw=g.measureText(num(s.speed)).width;tx(g,un.speed,p+sw+8,222,500,38,q.dim);
    tx(g,(s.rank??'-')+'',W-p-58,206,700,120,q.a,'right');tx(g,'/'+(s.racers??'-'),W-p,206,600,48,q.dim,'right');
    const v=clamp((s.speed||0)/(s.vmax||1),0,1.2)/1.2;bar(g,p,242,W-2*p,20,v,s.boost?q.warn:q.a,q);g.fillStyle=q.fg;g.fillRect(p+(W-2*p)/1.2,236,3,32);
    const y=304;tx(g,'Gate',p,y,500,24,q.dim);fit(g,s.gate?.name||'None',p,y+38,700,38,q.fg,W*.42);tx(g,dist(s.gate?.dist,un.dist),W*.52,y+38,600,38,q.fg);tx(g,Number.isFinite(s.gate?.eta)?num(s.gate.eta,1)+' s':'',W-p,y+38,600,38,q.a,'right');tx(g,`Stage ${s.stage??'-'} of ${s.stages??'-'}`,W-p,y,500,24,q.dim,'right');
    tx(g,'Throttle',p,H-20,500,24,q.dim);bar(g,p+84,H-37,W-2*p-190,16,s.thr,q.fg,q,24);tx(g,s.boost?'Boost':num(s.thr*100)+'%',W-p,H-19,700,28,s.boost?q.warn:q.fg,'right')},
  nav(g,W,H,s,q,un){base(g,W,H,q);const R=H*.455,cx=R+16,cy=H/2;g.lineWidth=2;g.strokeStyle=q.line;for(const k of [.25,.5,1]){g.beginPath();g.arc(cx,cy,R*k,0,tau);g.stroke()}g.beginPath();g.moveTo(cx-R,cy);g.lineTo(cx+R,cy);g.moveTo(cx,cy-R);g.lineTo(cx,cy+R);g.stroke();
    // centre is dead ahead, middle ring is 90 degrees off the nose, rim is straight behind
    for(const o of s.radar||[]){const a=Math.acos(clamp(o.z,-1,1))/Math.PI,l=Math.hypot(o.x,o.y)||1,x=cx-o.x/l*a*R,y=cy-o.y/l*a*R,z=lerp(13,6,clamp(o.d??.5,0,1));g.lineWidth=3;
      if(o.k==='gate'){g.strokeStyle=q.a;g.beginPath();g.arc(x,y,z+2,0,tau);g.stroke()}else if(o.k==='racer'){g.fillStyle=q.fg;g.beginPath();g.moveTo(x,y-z);g.lineTo(x+z*.75,y+z*.7);g.lineTo(x-z*.75,y+z*.7);g.fill()}
      else if(o.k==='body'){g.fillStyle=q.dim;g.beginPath();g.arc(x,y,z+3,0,tau);g.fill()}else{g.strokeStyle=q.bad;g.beginPath();g.moveTo(x-z*.7,y-z*.7);g.lineTo(x+z*.7,y+z*.7);g.moveTo(x+z*.7,y-z*.7);g.lineTo(x-z*.7,y+z*.7);g.stroke()}}
    g.fillStyle=q.fg;g.fillRect(cx-1,cy-9,3,18);g.fillRect(cx-9,cy-1,18,3);
    const x=cx+R+18,w=W-x-14;if(w>60){let y=46;for(const[a,b]of[['Nearest body',s.body?.name||'None'],['Range',dist(s.body?.dist,un.dist)],['Pull',num(s.body?.g,2)+' g'],['Clock rate',num(s.dil??1,3)]]){tx(g,a,x,y,500,22,q.dim);fit(g,b,x,y+36,700,36,q.fg,w);y+=H*.235}}},
  sys(g,W,H,s,q){base(g,W,H,q);const p=22,rows=[['Heat',s.heat,s.heat>.85?q.bad:s.heat>.65?q.warn:q.fg],['Shield',s.shield,q.a],['Hull',s.hull,s.hull<.3?q.bad:s.hull<.6?q.warn:q.fg]];let y=42;
    for(const[n,v,c]of rows){tx(g,n,p,y,600,30,q.dim);tx(g,num((v||0)*100),W-p,y,700,34,c,'right');bar(g,p,y+10,W-2*p,18,v,c,q);y+=74}
    g.fillStyle=q.line;g.fillRect(p,y-24,W-2*p,2);['Engine','Shield','Cooling'].forEach((n,i)=>{const yy=y+12+i*36;tx(g,n,p,yy,500,25,q.dim);for(let k=0;k<4;k++){g.fillStyle=k<(s.power?.[i]??0)?q.fg:q.line;g.fillRect(p+92+k*34,yy-18,28,18)}});
    tx(g,num(s.g,1),W-p-24,y+58,700,76,s.g>7?q.bad:q.fg,'right');tx(g,'g',W-p,y+58,500,34,q.dim,'right');tx(g,'Load',W-p,y+88,500,22,q.dim,'right')},
  hud(g,W,H,s,q,un){base(g,W,H,q);tx(g,num(s.speed),14,H-22,700,92,q.fg);tx(g,un.speed,16,H-104,500,26,q.dim);
    tx(g,`${s.rank??'-'}/${s.racers??'-'}`,W-14,H-22,700,78,q.fg,'right');tx(g,num(s.g,1)+' g',W-14,H-100,600,30,q.dim,'right');
    if(!warnBar(g,W*.27,H-70,W*.46,54,s,q)){fit(g,s.gate?.name||'',W/2,H-58,700,34,q.fg,W*.4,'center');tx(g,`${dist(s.gate?.dist,un.dist)}   ${Number.isFinite(s.gate?.eta)?num(s.gate.eta,1)+' s':''}`,W/2,H-22,600,30,q.dim,'center')}
    bar(g,W*.27,H-10,W*.46,6,s.thr,q.fg,q)},
  tape(g,W,H,s,q,un){base(g,W,H,q);if(warnBar(g,6,6,W-12,H-12,s,q))return;const c=[['Gate',s.gate?.name||'None'],['Range',dist(s.gate?.dist,un.dist)],['Place',`${s.rank??'-'} of ${s.racers??'-'}`],['Clock',clock(s.clock)]],w=W/4;c.forEach(([a,b],i)=>{g.fillStyle='#17191a';g.fillRect(i*w+5,6,w-10,H-12);tx(g,a,i*w+14,30,500,22,q.dim);fit(g,b,i*w+14,H-22,700,40,q.fg,w-28)})},
  vis(g,W,H,s,q,un){base(g,W,H,q);g.globalAlpha=.95;const B=H-20;tx(g,num(s.speed),20,B-26,700,100,q.fg);tx(g,un.speed,22,B-112,500,26,q.dim);bar(g,20,B-10,230,8,(s.speed||0)/(s.vmax||1),q.a,q);
    tx(g,`${s.rank??'-'}/${s.racers??'-'}`,W-20,B-26,700,86,q.fg,'right');['heat','shield','hull'].forEach((k,i)=>{bar(g,W-250,B-10-i*0+(i-1)*0-(2-i)*0,0,0,0,q.fg,q);const x=W-250+i*80;bar(g,x,B-10,70,8,s[k],k==='heat'&&s.heat>.8?q.bad:q.fg,q);tx(g,k[0].toUpperCase()+k.slice(1),x,B+14,500,20,q.dim)});
    if(!warnBar(g,W*.31,H-84,W*.38,60,s,q)){fit(g,s.gate?.name||'',W/2,H-58,700,36,q.fg,W*.36,'center');tx(g,`${dist(s.gate?.dist,un.dist)}   ${Number.isFinite(s.gate?.eta)?num(s.gate.eta,1)+' s':''}`,W/2,H-22,600,30,q.dim,'center')}
    g.lineWidth=3;g.strokeStyle=q.line;g.beginPath();g.moveTo(8,40);g.lineTo(8,H-8);g.lineTo(W*.29,H-8);g.moveTo(W-8,40);g.lineTo(W-8,H-8);g.lineTo(W*.71,H-8);g.stroke();g.globalAlpha=1}
};
const DIALS=[['Speed','% of top',12,1.2,s=>(s.speed||0)/(s.vmax||1)/1.2],['Load','g',10,10,s=>(s.g||0)/10],['Throttle','%',10,100,s=>s.thr],['Heat','%',10,100,s=>s.heat],['Shield','%',10,100,s=>s.shield],['Hull','%',10,100,s=>s.hull],['Clock rate','x',10,1,s=>s.dil??1]];
function drawDials(g){g.fillStyle='#0c0d0d';g.fillRect(0,0,1024,512);DIALS.forEach(([n,u,div,max],i)=>{const cx=(i%4)*256+128,cy=(i>>2)*256+128,R=122;g.save();g.translate(cx,cy);const gr=g.createRadialGradient(0,-20,10,0,0,R);gr.addColorStop(0,'#1a1c1c');gr.addColorStop(1,'#0c0d0d');g.fillStyle=gr;g.beginPath();g.arc(0,0,R,0,tau);g.fill();
  const A=v=>(-225+270*v)*D;g.lineWidth=9;if(n==='Heat'||n==='Load'||n==='Speed'){g.strokeStyle='#d8432a';g.beginPath();g.arc(0,0,108,A(.84),A(1));g.stroke();g.strokeStyle='#e0a030';g.beginPath();g.arc(0,0,108,A(.66),A(.84));g.stroke()}else{g.strokeStyle='#d8432a';g.beginPath();g.arc(0,0,108,A(0),A(n==='Throttle'?0:.25));g.stroke()}
  g.strokeStyle='#efe9d6';for(let k=0;k<=div*5;k++){const a=A(k/div/5),b=k%5===0;g.lineWidth=b?5:2;g.beginPath();g.moveTo(Math.cos(a)*113,Math.sin(a)*113);g.lineTo(Math.cos(a)*(b?92:102),Math.sin(a)*(b?92:102));g.stroke()}
  g.textBaseline='middle';for(let k=0;k<=div;k+=2){const a=A(k/div);tx(g,n==='Speed'?k*10+'':max===1?num(k/div,1):k/div*max+'',Math.cos(a)*73,Math.sin(a)*73+2,600,29,'#efe9d6','center')}
  g.textBaseline='alphabetic';tx(g,n,0,64,600,27,'#efe9d6','center');tx(g,u,0,90,500,21,'#a09a88','center');g.restore()})}

// ---------------------------------------------------------------- shader: cabin strips, starlight through the windows, cheap occlusion
const GLSL=`
varying vec3 vCab;uniform mat4 modelViewMatrix;uniform vec3 uA[4],uB[4],uLC[4],uSunD,uSunC;uniform float uAmb;
float inR(float x,float a,float b,float s){return smoothstep(a-s,a+s,x)*(1.-smoothstep(b-s,b+s,x));}
float sunMask(vec3 p,vec3 l){float m=0.;
  if(l.z>.02){float t=max((.98-p.z)/l.z,0.);vec3 q=p+l*t;float s=.006+t*.006;m=inR(q.x,-1.12+.1*q.y,1.12-.1*q.y,s)*inR(q.y,-.41,.66,s);
    float t2=(.86-p.z)/l.z;if(t2>0.){vec3 k=p+l*t2;m*=mix(1.,smoothstep(-.30,-.28,k.y),1.-smoothstep(.86,.9,abs(k.x)));}
    float t3=(.64-p.z)/l.z;if(t3>0.){vec3 k=p+l*t3;m*=1.-inR(k.x,-.35,.35,.01)*smoothstep(.58,.6,k.y);}}
  if(abs(l.x)>.02){float t=max((sign(l.x)*1.27-p.x)/l.x,0.);vec3 q=p+l*t;float s=.006+t*.006;m=max(m,inR(q.z,-.63,.68,s)*inR(q.y,-.23,.5,s));}
  return m;}
float cabAO(vec3 p){float a=mix(.42,1.,smoothstep(-1.2,-.45,p.y));a*=mix(1.,.4,smoothstep(.42,.75,p.z)*(1.-smoothstep(-.72,-.4,p.y)));
  if(p.y<-1.06){vec2 c=vec2(abs(p.x)-.88,p.z+1.12);a*=mix(.3,1.,smoothstep(.12,.5,length(c*vec2(1.,.7))));a*=mix(.3,1.,smoothstep(.12,.5,length((p.xz-vec2(0.,-2.05))*vec2(1.,.7))));a*=mix(.3,1.,smoothstep(.1,.5,length((p.xz-vec2(0.,-.05))*vec2(1.,.6))));a*=mix(.35,1.,smoothstep(0.,.14,abs(abs(p.x)-.55)-.18+step(.55,p.z)+step(p.z,-.42)));}
  return a*mix(.55,1.,smoothstep(0.,.3,1.36-abs(p.x)));}
`,LIT=`
#if defined( RE_Direct )
{float ao=cabAO(vCab);mat3 l2v=mat3(modelViewMatrix);IncidentLight L;L.visible=true;
 for(int i=0;i<4;i++){vec3 ab=uB[i]-uA[i];float h=clamp(dot(vCab-uA[i],ab)/max(dot(ab,ab),1e-5),0.,1.);vec3 d=uA[i]+ab*h-vCab;float r2=dot(d,d);L.direction=normalize(l2v*d);L.color=uLC[i]*ao/(r2+.06);RE_Direct(L,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);}
 float sm=sunMask(vCab,uSunD);if(sm>.001){L.direction=normalize(l2v*uSunD);L.color=uSunC*sm;RE_Direct(L,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);}
 }
#endif
`,POST=`{float ao=cabAO(vCab);reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=ao;reflectedLight.indirectDiffuse+=uAmb*ao*diffuseColor.rgb*(uLC[0]+uLC[1]);}`;
function patch(m,U){
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,U);
    s.vertexShader='varying vec3 vCab;\n'+s.vertexShader.replace('#include <project_vertex>','vCab=transformed;\n#include <project_vertex>');
    s.fragmentShader=GLSL+s.fragmentShader.replace('#include <lights_fragment_begin>','#include <lights_fragment_begin>\n'+LIT).replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+POST)};
  m.customProgramCacheKey=()=>'cabin1';return m}

// ---------------------------------------------------------------- merging kit
class Kit{
  constructor(){this.lists={};this.rig=new THREE.Object3D();this.bones=[]}
  bone(m,parent=this.rig){const b=new THREE.Bone();m.decompose(b.position,b.quaternion,b.scale);parent.add(b);b.userData.i=this.bones.push(b)-1;return b}
  // o: {c colour, b bone, keep: reuse geometry}
  add(mat,geo,m,{c='#ffffff',b=null,keep=false}={}){
    let g=keep?geo.clone():geo;if(!g.userData.uv)boxUV(g);if(m)g.applyMatrix4(m);
    const key=mat+(b?'|s':'');const L=this.lists[key]??={mat,skin:!!b,parts:[],nv:0,ni:0},e={g,c:C(c),b,at:L.nv,n:g.attributes.position.count};L.parts.push(e);L.nv+=e.n;L.ni+=g.index?g.index.count:e.n;return e}
  build(group,mats){const sk=new THREE.Skeleton(this.bones,this.bones.map(()=>M4()));this.skel=sk;this.meshes={};this.rig.updateMatrixWorld(true);
    for(const k in this.lists){const L=this.lists[k],P=new Float32Array(L.nv*3),N=new Float32Array(L.nv*3),U=new Float32Array(L.nv*2),K=new Float32Array(L.nv*3),I=new Uint32Array(L.ni);let vi=0,ii=0;const si=L.skin&&new Uint16Array(L.nv*4),sw=L.skin&&new Float32Array(L.nv*4);
      for(const p of L.parts){const a=p.g.attributes;P.set(a.position.array,vi*3);N.set(a.normal.array,vi*3);U.set(a.uv.array,vi*2);for(let i=0;i<p.n;i++){p.c.toArray(K,(vi+i)*3);if(si){si[(vi+i)*4]=p.b.userData.i;sw[(vi+i)*4]=1}}
        if(p.g.index)for(const x of p.g.index.array)I[ii++]=x+vi;else for(let i=0;i<p.n;i++)I[ii++]=vi+i;vi+=p.n;p.g.dispose();p.g=null}
      const g=new THREE.BufferGeometry(),at=(n,a,s)=>g.setAttribute(n,new THREE.BufferAttribute(a,s));at('position',P,3);at('normal',N,3);at('uv',U,2);at('color',K,3);g.setIndex(new THREE.BufferAttribute(I,1));
      let m;if(L.skin){at('skinIndex',si,4);at('skinWeight',sw,4);m=new THREE.SkinnedMesh(g,mats[L.mat]);m.bindMode='detached';m.bind(sk,M4());m.frustumCulled=false;m.raycast=()=>{}}else m=new THREE.Mesh(g,mats[L.mat]);
      m.name='cabin:'+k;group.add(m);this.meshes[k]=m;if(L.mat==='glass')m.renderOrder=6}
  }}

// ================================================================ the cabin
export function buildCockpit(spec={}){
  const group=new THREE.Group();group.name='cockpit';const part=spec.parts||{},pt={hull:'#d9dcdf',accent:'#c8452a',trim:'#23262a',glow:'#7fc4ff',cabin:'#5b6167',thread:'#d8d2c0',...(spec.paint||{})};
  const opt=id=>{const s=SLOTS.find(x=>x.id===id);return s.options.find(o=>o.id===part[id])||s.options[0]};
  const seat=opt('seat').id,fab=opt('fabric'),pan=opt('panels'),flo=opt('floor'),lit=opt('lighting').id,dis=opt('displays').id,tri=opt('trim'),suit=opt('suit').id;
  const kit=new Kit(),owned=[],U={uA:{value:[V(.44,.86,-.1),V(-.44,.86,-.1),V(0,-.28,.74),V(0,.7,-2.55)]},uB:{value:[V(.44,.86,-1.9),V(-.44,.86,-1.9),V(0,-.5,.7),V(0,.2,-2.6)]},uLC:{value:[0,1,2,3].map(()=>V(0,0,0))},uSunD:{value:V(0,1,0)},uSunC:{value:V(0,0,0)},uAmb:{value:.03}};
  const mats={},env=.42;
  const std=(n,p,phys)=>{const{map,normalMap,per=1,ns=1,...r}=p,m=new THREE[phys?'MeshPhysicalMaterial':'MeshStandardMaterial']({vertexColors:true,envMapIntensity:env,...r});for(const[k,t]of[['map',map],['normalMap',normalMap]])if(t){const c=t.clone();c.wrapS=c.wrapT=THREE.RepeatWrapping;c.repeat.set(1/per,1/per);c.needsUpdate=true;owned.push(c);m[k]=c}
    if(normalMap)m.normalScale.set(ns,ns);return mats[n]=patch(m,U)};
  // ---- materials
  std('paint',{roughness:.62,metalness:0,...gen('soft'),map:null,per:.05,ns:.5});
  std('metal',{roughness:.36,metalness:1,...gen('brushed'),per:.12,ns:.35});
  std('label',{roughness:.55,metalness:0,transparent:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  const cab=C(pt.cabin),FC={nomex:mix('#7c8468',cab,.3),pbi:mix('#b98f45',cab,.12),beta:mix('#e9e8e1',cab,.06),suede:mix('#25262b',cab,.22),leather:mix('#6b4630',cab,.6)}[fab.id];
  std('fabric',{roughness:fab.look.rough,...gen(fab.id),per:{nomex:.055,pbi:.09,beta:.045,suede:.22,leather:.16}[fab.id],ns:{suede:.6,leather:.8}[fab.id]??1,...(fab.id==='leather'?{clearcoat:.25,clearcoatRoughness:.42}:fab.id==='suede'?{sheen:1,sheenRoughness:.5,sheenColor:FC.clone().lerp(C('#fff'),.35)}:fab.id==='beta'?{sheen:.4,sheenRoughness:.3,sheenColor:C('#fff')}:{})},1);
  const PC={al_panel:C('#c6cacd'),cf_panel:C('#ffffff'),felt:mix('#6d6f72',cab,.75),poly_panel:mix('#dcdad0',cab,.22)}[pan.id];
  if(pan.id==='al_panel')std('panel',{roughness:.4,metalness:1,...gen('brushed'),per:.3,ns:.5,envMapIntensity:.55});
  else if(pan.id==='cf_panel')std('panel',{roughness:.42,metalness:0,map:tex('carbon_a'),normalMap:tex('carbon_n'),per:.16,ns:.4,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:.7},1);
  else if(pan.id==='felt')std('panel',{roughness:1,...gen('felt'),per:.13,ns:1.1,sheen:.6,sheenRoughness:.8,sheenColor:PC.clone().lerp(C('#fff'),.4)},1);
  else std('panel',{roughness:.6,...gen('poly'),per:.3,ns:.7});
  const TC={alu:C('#cfd2d4'),wood:C('#ffffff'),bare_trim:C('#9fa19f'),soft:mix('#1c1e21',pt.trim,.35)}[tri.id];
  if(tri.id==='alu')std('trim',{roughness:.27,metalness:1,...gen('brushed'),per:.2,ns:.4,envMapIntensity:.65});
  else if(tri.id==='wood')std('trim',{roughness:.5,...gen('wood'),per:.42,ns:.5,clearcoat:.8,clearcoatRoughness:.14,envMapIntensity:.6},1);
  else if(tri.id==='bare_trim')std('trim',{roughness:.5,metalness:1,...gen('perf'),per:.11,ns:1});
  else std('trim',{roughness:.8,...gen('soft'),per:.06,ns:1.1});
  if(flo.id==='grid')std('floor',{roughness:.45,metalness:1,...gen('grate'),per:.14,alphaTest:.5});
  else if(flo.id==='rubber')std('floor',{roughness:.85,...gen('rubber'),per:.16});
  else if(flo.id==='cork')std('floor',{roughness:.92,...gen('cork'),per:.24});
  else std('floor',{roughness:.45,metalness:1,...gen('mag'),per:.25});
  const FLC={grid:C('#a9adb0'),rubber:C('#55585c'),cork:C('#ffffff'),magplate:C('#b4b8bc')}[flo.id];
  if(seat==='shell')std('carbon',{roughness:.4,map:tex('carbon_a'),normalMap:tex('carbon_n'),per:.13,ns:.4,clearcoat:1,clearcoatRoughness:.1,envMapIntensity:.7},1);
  std('suit',{roughness:{light_suit:.72,gsuit:.85,cooled:.7,rad_vest:.8}[suit],...gen('suitw'),per:.045,ns:.9});
  std('visor',{roughness:.07,metalness:1,envMapIntensity:1.5,vertexColors:true});
  mats.lamp=new THREE.MeshBasicMaterial({vertexColors:true});
  mats.glass=patch(new THREE.MeshPhysicalMaterial({color:'#0a0f12',transparent:true,opacity:.05,roughness:.03,metalness:0,envMapIntensity:.5,depthWrite:false,side:THREE.DoubleSide}),U);

  // ---- shorthand
  const DK='#15171a',GR='#3a3e43',LT='#c9ccce',BK='#0b0c0d',ST='#b9bdc0',CB='#'+mix('#2c3034',cab,.3).getHexString();
  const P=(g,m,c=DK,b)=>kit.add('paint',g,m,{c,b}),Q=(g,m,c=ST,b)=>kit.add('metal',g,m,{c,b}),TR=(g,m,b)=>kit.add('trim',g,m,{c:TC,b}),FB=(g,m,c=FC)=>kit.add('fabric',g,m,{c});
  const lamps=[];const LAMP=(g,m)=>{const e=kit.add('lamp',g,m,{c:'#000'});lamps.push(e);return e};let lampDirty=false;
  const setLamp=(e,c,k)=>{if(e.k===k&&e.col===c)return;e.k=k;e.col=c;const a=kit.meshes.lamp.geometry.attributes.color,q=C(c).multiplyScalar(k);for(let i=0;i<e.n;i++)a.setXYZ(e.at+i,q.r,q.g,q.b);lampDirty=true};
  const scr=lathe([[0,.0022],[.0032,.0022],[.0046,.0014],[.005,0]],9),hex=new THREE.CircleGeometry(.0021,6);
  const screw=(m,c=ST)=>{kit.add('metal',scr,mul(m,RX(Math.PI/2)),{c,keep:true});kit.add('paint',hex,mul(m,T(0,0,.0024)),{c:'#050505',keep:true})};
  const screws4=(F,w,h,z=0,c)=>{for(const x of[-1,1])for(const y of[-1,1])screw(mul(F,T(x*w/2,y*h/2,z)),c)};
  // stitched seam: little raised dashes along a path. n is the outward direction
  const stitch=(pts,n,F,sp=.011)=>{const cv=new THREE.CatmullRomCurve3(pts.map(p=>V(...p))),L=cv.getLength(),k=Math.floor(L/sp),p=[],w=.0013,l=sp*.31,N=V(...n);for(let i=0;i<k;i++){const t=(i+.5)/k,c=cv.getPointAt(t),d=cv.getTangentAt(t),s=d.clone().cross(N).normalize(),a=c.clone().addScaledVector(d,-l),b=c.clone().addScaledVector(d,l),A=a.clone().addScaledVector(N,.0014),B=b.clone().addScaledVector(N,.0014),q=[a.clone().addScaledVector(s,w),b.clone().addScaledVector(s,w),a.clone().addScaledVector(s,-w),b.clone().addScaledVector(s,-w)];for(const v of[q[0],B,q[1],q[0],A,B,q[2],q[3],B,q[2],B,A])p.push(v.x,v.y,v.z)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.computeVertexNormals();P(g,F,pt.thread)};
  // label atlas. Everything is redrawn once the web font has arrived.
  const atlas=document.createElement('canvas');atlas.width=atlas.height=1024;const ag=atlas.getContext('2d'),at=new THREE.CanvasTexture(atlas);at.colorSpace=THREE.SRGBColorSpace;at.anisotropy=8;owned.push(at);mats.label.map=at;mats.label.emissiveMap=at;mats.label.emissive=C('#ffffff');mats.label.emissiveIntensity=.1;
  const cells=[];let ax=2,ay=2,ah=0;
  const label=(txt,F,h,{fg='#e9e6dc',bg=null,px=34,w=0,edge=null,b=null}={})=>{const key=[txt,fg,bg,px,w].join('|');let c=cells.find(x=>x.key===key);if(!c){ag.font=font(600,px);const W=Math.ceil(w||ag.measureText(txt).width*1.04+(bg?px*.7:6)),H=Math.ceil(px*1.3);if(ax+W>1022){ax=2;ay+=ah+3;ah=0}if(ay+H>1022)return;c={key,txt,fg,bg,px,edge,x:ax,y:ay,W,H};ax+=W+3;ah=Math.max(ah,H);cells.push(c)}
    const g=new THREE.PlaneGeometry(h*c.W/c.H,h),u=g.attributes.uv;for(let i=0;i<4;i++)u.setXY(i,(c.x+u.getX(i)*c.W)/1024,1-(c.y+(1-u.getY(i))*c.H)/1024);g.userData.uv=1;kit.add('label',g,mul(F,T(0,0,.0009)),{b});return h*c.W/c.H};
  const drawAtlas=()=>{ag.clearRect(0,0,1024,1024);ag.textBaseline='middle';for(const c of cells){if(c.bg==='hazard'){ag.save();ag.beginPath();ag.rect(c.x,c.y,c.W,c.H);ag.clip();ag.fillStyle='#d9a21b';ag.fillRect(c.x,c.y,c.W,c.H);ag.fillStyle='#141414';for(let i=-2;i<c.W/c.H*1.2+2;i++){ag.beginPath();const x=c.x+i*c.H*.9;ag.moveTo(x,c.y+c.H);ag.lineTo(x+c.H*.45,c.y+c.H);ag.lineTo(x+c.H*1.45,c.y);ag.lineTo(x+c.H,c.y);ag.fill()}ag.restore();continue}
      if(c.bg){ag.fillStyle=c.bg;ag.beginPath();ag.roundRect(c.x,c.y,c.W,c.H,5);ag.fill();ag.strokeStyle=c.edge||'rgba(255,255,255,.28)';ag.lineWidth=2;ag.beginPath();ag.roundRect(c.x+3,c.y+3,c.W-6,c.H-6,4);ag.stroke()}ag.font=font(600,c.px);ag.fillStyle=c.fg;ag.textAlign='center';ag.fillText(c.txt,c.x+c.W/2,c.y+c.H*.54,c.W-4)}at.needsUpdate=true};

  // ---------------------------------------------------------------- shell: walls, ribs, windows
  const PF=[[.95,FLOOR],[1.27,-.82],[1.3,-.28],[1.2,.52],[.95,.76],[.42,.92]],pf=(k,s,z)=>V(PF[k][0]*s,PF[k][1],z);
  const sill=a=>V(1.25*Math.sin(a),-.30-.12*Math.cos(a),.78+.52*Math.cos(a)),head=a=>V(1.08*Math.sin(a),.62+.12*Math.cos(a),.55+.45*Math.cos(a));
  const orient=q=>{const n=q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0])),c=q[0].clone().add(q[2]).multiplyScalar(.5);return n.dot(V(0,-.1,clamp(c.z,-2.4,.2)).sub(c))<0?[q[1],q[0],q[3],q[2]]:q};
  const soft=pan.id==='felt'||pan.id==='poly_panel';
  const wall=(q,o={})=>{q=orient(q);P(sheet(...q,{th:0,gap:0,bev:.001}),mul(T(0,0,0)),'#08090a');
    const F=quadFrame(...q),w=q[0].distanceTo(q[1]),h=q[0].distanceTo(q[3]);
    if(o.plain){P(sheet(...q,{gap:.004}),null,o.plain);return F}
    if(pan.id==='poly_panel'){ // thick moulded blocks, split in two
      const m=q[0].clone().lerp(q[1],.5),n=q[3].clone().lerp(q[2],.5);for(const k of[[q[0],m,n,q[3]],[m,q[1],q[2],n]])kit.add('panel',sheet(...k,{th:.03,bev:.022,gap:.007,puff:.004,n:3}),null,{c:PC})}
    else kit.add('panel',sheet(...q,soft?{th:.02,bev:.024,gap:.006,puff:.016,n:6}:{th:.012,bev:.007,gap:.007}),null,{c:PC});
    if(pan.id==='felt'){const up=h>.3?[.3,.7]:[.5];for(const u of w>.6?[.2,.5,.8]:[.3,.7])for(const v of up){const p=q[0].clone().lerp(q[1],u).lerp(q[3].clone().lerp(q[2],u),v),n=V().setFromMatrixColumn(F,2),x=1-Math.pow(Math.abs(2*u-1),3),y=1-Math.pow(Math.abs(2*v-1),3);P(turn(.009,.007,.006,12),mul(M4().extractRotation(F).setPosition(p.addScaledVector(n,.02+.016*x*y)),RX(Math.PI/2)),PC.clone().multiplyScalar(.45))}
      stitch([[-w*.44,-h*.42,.024],[0,-h*.42,.031],[w*.44,-h*.42,.024]],[0,0,1],F,.014)}
    else{const z=pan.id==='poly_panel'?.03:.012,nx=w>.55?3:2;for(let i=0;i<nx;i++)for(const v of[-1,1]){const u=lerp(.045,.955,i/(nx-1)),p=q[0].clone().lerp(q[1],u).lerp(q[3].clone().lerp(q[2],u),v<0?.09:.91);p.addScaledVector(V().setFromMatrixColumn(F,2),z);screw(M4().extractRotation(F).setPosition(p),pan.id==='cf_panel'?'#777a7d':ST)}
      if(pan.id==='al_panel'&&h>.3&&!o.flat)for(let i=-1;i<=1;i++)kit.add('panel',loft([[-w*.33,i*h*.2,.012],[w*.33,i*h*.2,.012]],[[.006,.013],[.006,.013]],{seg:8,rings:1}),F,{c:PC})}
    return F};
  const ZB=[-2.72,-1.72,-.72];
  for(const s of[1,-1]){
    for(let b=0;b<2;b++)for(let k=0;k<5;k++)wall([pf(k,s,ZB[b]),pf(k,s,ZB[b+1]),pf(k+1,s,ZB[b+1]),pf(k+1,s,ZB[b])],{flat:k===0||k>2});
    for(let k=0;k<2;k++)for(const[a,b]of[[-.72,.03],[.03,.78]])wall([pf(k,s,a),pf(k,s,b),pf(k+1,s,b),pf(k+1,s,a)],{flat:k===0});
    const h90=head(s*90*D),h55=head(s*55*D),h25=head(s*25*D);
    wall([pf(3,s,-.72),h90,h55,pf(4,s,-.72)],{flat:1});wall([pf(4,s,-.72),h55,h25,pf(5,s,-.72)],{flat:1});
    // ribs
    for(const z of[-2.70,-1.72,-.72])for(let k=0;k<5;k++){const a=pf(k,s,z),b=pf(k+1,s,z),d=b.clone().sub(a),L=d.length(),y=d.normalize(),zz=V(0,0,1),x=y.clone().cross(zz),m=M4().makeBasis(x,y,zz).setPosition(a.clone().add(b).multiplyScalar(.5).addScaledVector(x,-s*.0));P(rbox(.075,L+.03,.062,.008),m,CB);if(z>-2.5&&L>.35)for(const v of[-.3,0,.3])screw(mul(m,T(-s*.0375,v*L,0),RY(-s*90*D)))}
    // side window: gasket, frame, post
    const w0=pf(2,s,-.68),w1=sill(s*90*D),w2=h90,w3=pf(3,s,-.68),inn=V(-s*.02,0,0);
    for(const[a,b,r]of[[w0,w1,.036],[w3,w2,.034]]){const p=[a,a.clone().lerp(b,.5),b];P(loft(p,[[r,r*.8],[r,r*.8],[r,r*.8]],{seg:12,rings:4}),null,CB);P(cable(p.map(q=>q.clone().add(inn).add(V(0,a===w0?.024:-.024,0))),.011),null,BK)}
    P(loft([w1,w1.clone().lerp(w2,.5).add(V(s*.02,0,.03)),w2],[[.03,.05],[.026,.045],[.03,.05]],{seg:14,rings:8,up:V(-s,0,1.6)}),null,CB);
    kit.add('glass',grid(1,1,(u,v)=>(s>0?w0.clone().lerp(w1,u).lerp(w3.clone().lerp(w2,u),v):w1.clone().lerp(w0,u).lerp(w2.clone().lerp(w3,u),v))));
    // grab rail over the window, cable run and conduit clips along the lower wall
    const rl=[-.55,-.2,.2];TR(loft([[s*1.12,.5,-.58],[s*1.075,.47,-.55],[s*1.06,.47,-.2],[s*1.02,.48,.2],[s*1.04,.53,.24]],.0125,{seg:12,rings:24}));for(const z of[-.58,.24])Q(turn(.022,.022,.012,16),mul(T(s*(z<0?1.13:1.055),z<0?.505:.545,z),RZ(s*50*D)));
    for(let i=0;i<4;i++)P(cable([[s*(1.2-.0*i),-.79+i*.021,.74],[s*(1.235),-.765+i*.021+.005*i,.1],[s*1.225,-.775+i*.021,-.6],[s*1.235,-.765+i*.021,-1.4],[s*1.225,-.77+i*.021,-2.6]],.0085),null,['#1c1e20','#8a8d8f','#b06a1f','#1c1e20'][i]);
    for(const z of[.45,.05,-.35,-.95,-1.45,-1.95,-2.4])Q(rbox(.012,.1,.022,.003),mul(T(s*1.222,-.738,z),RZ(-s*3*D)))
  }
  for(let b=0;b<2;b++)wall([pf(5,1,ZB[b]),pf(5,1,ZB[b+1]),pf(5,-1,ZB[b+1]),pf(5,-1,ZB[b])],{flat:1});
  wall([pf(5,1,-.72),head(25*D),head(-25*D),pf(5,-1,-.72)],{flat:1});
  for(const z of[-2.7,-1.72,-.72])P(rbox(.9,.075,.062,.008),T(0,.92,z),CB);
  // windscreen frame and glass: one clear pane, no centre post
  const arc=(f,n,o=V())=>Array.from({length:n+1},(_,i)=>f((i/n*2-1)*90*D).add(o));
  P(loft(arc(sill,12),Array(13).fill([.034,.03]),{seg:10,rings:40}),null,CB);P(loft(arc(head,12),Array(13).fill([.034,.036]),{seg:12,rings:40}),null,CB);
  P(cable(arc(sill,12,V(0,.03,-.012)),.011,{rings:40}),null,BK);P(cable(arc(head,12,V(0,-.033,.0)),.011,{rings:40}),null,BK);
  const pane=(k=1)=>(u,v)=>{const a=(1-2*u)*90*D;return sill(a).lerp(head(a),v).multiplyScalar(k)};
  kit.add('glass',grid(24,4,pane()));
  for(const a of[-72,-48,-24,0,24,48,72]){const p=head(a*D);screw(mul(T(p.x*.965,p.y-.012,p.z-.036),RY(Math.PI)))}
  // solar shade: drawn from the header down
  const SHR=30,shadeG=grid(24,SHR,(u,v)=>pane(.985)(u,1-v*.62));{const ix=shadeG.index.array;for(let i=0;i<ix.length;i+=3){const t=ix[i];ix[i]=ix[i+1];ix[i+1]=t}}
  const shade=new THREE.Mesh(shadeG,new THREE.MeshBasicMaterial({color:'#050403',transparent:true,opacity:.8,depthWrite:false}));shade.renderOrder=7;shade.visible=false;shade.raycast=()=>{};group.add(shade);
  // front bulkhead under the sill, and the footwell with pedals
  P(grid(18,1,(u,v)=>{const a=(1-2*u)*90*D;return V(.97*Math.sin(a),FLOOR,.72+.4*Math.cos(a)).lerp(sill(a),v)}),null,'#17191c');
  for(const s of[1,-1]){Q(rbox(.1,.15,.012,.004),mul(T(s*.13,-1.0,.72),RX(28*D)),'#8f9396');for(let i=-2;i<=2;i++)P(rbox(.09,.008,.008,.002),mul(T(s*.13,-1.0,.72),RX(28*D),T(0,i*.026,-.009)),BK);Q(loft([[s*.13,-1.0,.73],[s*.13,-.9,.85]],.011,{seg:8,rings:2}),null,'#5b5f63')}
  // ---- floor
  P(grid(1,1,(u,v)=>V(1-2*u,FLOOR-.07,-2.75+v*3.9)),null,'#0a0b0c');
  if(flo.id==='grid'){for(const x of[-.7,-.45,-.1,.3,.62])P(cable([[x,FLOOR-.045,-2.7],[x+.05,FLOOR-.045,-1.2],[x-.04,FLOOR-.045,.1],[x,FLOOR-.045,1]],.014),null,x===.3?'#a3562a':x===-.45?'#2e5f86':'#6c6f72');for(let z=-2.6;z<1;z+=.5)Q(rbox(1.96,.05,.03,.004),T(0,FLOOR-.032,z),'#6f7376')}
  for(let i=0;i<4;i++)for(let j=0;j<8;j++){const x=-.7225+i*.4817,z=-2.48+j*.485,F=mul(T(x,FLOOR,z),RX(-Math.PI/2));
    if(flo.id==='grid'){kit.add('floor',new THREE.PlaneGeometry(.47,.475),F,{c:FLC});for(const s of[1,-1]){Q(rbox(.012,.475,.024,.003),mul(F,T(s*.232,0,-.008)),'#8d9194');Q(rbox(.47,.012,.024,.003),mul(F,T(0,s*.232,-.008)),'#8d9194')}}
    else{kit.add('floor',rbox(.476,.479,.02,flo.id==='cork'?.004:.006),mul(F,T(0,0,-.008)),{c:FLC});if(flo.id!=='cork')screws4(F,.44,.445,.001,flo.id==='rubber'?'#8a8d90':ST)}
    if(flo.id==='magplate'&&(i===1||i===2)&&j%2)label('Magnets on',mul(F,T(0,-.19,.003)),.03,{bg:'#d9a21b',fg:'#141414',px:30})}
  // ---- ceiling light strips in diffuser channels, fed by the lighting option
  const strips=[];for(const s of[1,-1]){for(const z of[-.42,-1.22,-2.2]){const F=mul(T(s*.44,.895,z),RZ(s*14*D),RX(Math.PI/2));P(rbox(.075,.62,.03,.008),F,BK);strips.push(LAMP(rbox(.036,.56,.012,.005),mul(F,T(0,0,.014))));for(const y of[-.295,.295])screw(mul(F,T(0,y,.015)))}
    strips.push(LAMP(rbox(.008,.008,1.35,.003),T(s*1.262,-.325,.02)));strips.push(LAMP(rbox(.007,.007,.8,.003),T(s*.735,-.93,.0)))}
  // ---- rear bulkhead: hatch, lockers, bottles
  {const z=-2.7;P(grid(1,1,(u,v)=>V(1.3-2.6*(1-u),FLOOR+v*2.1,z-.02)),null,'#0c0d0e');
    const B=(x,y,w,h,o)=>wall([V(x-w/2,y-h/2,z),V(x+w/2,y-h/2,z),V(x+w/2,y+h/2,z),V(x-w/2,y+h/2,z)],o);
    for(const s of[1,-1]){B(s*.82,-.72,.56,.8,{});B(s*.86,.03,.66,.62);B(s*.7,.56,.5,.36,{flat:1})}
    const H=T(0,-.12,z+.02);Q(new THREE.TorusGeometry(.5,.035,12,48),H,'#8b9094');P(turn(.49,.49,.05,48,.012),mul(H,RX(Math.PI/2)),CB);Q(lathe([[.3,0],[.31,.02],[.34,.026],[.44,.026],[.455,.014],[.46,0]],48),mul(H,T(0,0,.024),RX(Math.PI/2)),'#7d8286');P(turn(.17,.155,.03,32,.008),mul(H,T(0,0,.035),RX(Math.PI/2)),DK);
    Q(new THREE.TorusGeometry(.115,.011,10,32),mul(H,T(0,0,.1)),pt.accent);for(let i=0;i<3;i++)Q(rbox(.016,.23,.012,.004),mul(H,T(0,0,.1),RZ(i*60*D)),'#8b9094');Q(turn(.022,.02,.07,16),mul(H,T(0,0,.075),RX(Math.PI/2)));
    for(let i=0;i<16;i++)screw(mul(H,RZ((i+.5)*22.5*D),T(.415,0,.051),M4().makeScale(2,2,2)));label('Hatch closed',mul(H,T(0,-.215,.052)),.034,{bg:'#1a1c1e'});label('',mul(H,T(0,.24,.052)),.03,{bg:'hazard',w:320});
    // oxygen bottles and extinguisher
    for(const[x,c,t]of[[.98,'#c23a26','Fire'],[-.98,'#dfe2e3','Oxygen']]){P(lathe([[0,-.19],[.04,-.185],[.058,-.16],[.06,-.13],[.06,.1],[.052,.135],[.03,.155],[.018,.16],[.018,.175],[0,.175]],24),T(x,-.72,z+.1),c);Q(turn(.016,.016,.05,12),T(x,-.53,z+.1));P(rbox(.075,.012,.02,.004),T(x+.02,-.505,z+.1),BK);for(const y of[-.82,-.64])Q(lathe([[.0605,-.011],[.0635,-.011],[.0635,.011],[.0605,.011]],24),T(x,y,z+.1),'#7b8084');label(t,T(x,-.73,z+.1612),.03,{px:34,bg:c==='#c23a26'?'#f0eee6':'#2a4f7c',fg:c==='#c23a26'?'#9b2314':'#ffffff'})}
    for(const s of[1,-1]){TR(loft([[s*.62,.16,z+.02],[s*.62,.14,z+.06],[s*.62,-.1,z+.06],[s*.62,-.12,z+.02]],.011,{seg:10,rings:16}));label(s>0?'Medical':'Tools',T(s*.9,.27,z+.035),.036,{bg:'#e6e3d8',fg:'#17191b'})}
    label((spec.name||'Perihelion')+(spec.num!=null?'  '+spec.num:''),T(0,.62,z+.05),.05,{bg:'#121416',px:44});}

  // ---------------------------------------------------------------- controls
  const controls=[],state={},ctl={};const hidden=new THREE.MeshBasicMaterial();
  const LBL={lights:'Lights',displays:'Displays',shutter:'Sun shade',radio:'Radio',cabinfan:'Cabin fan',assist:'Flight assist',approach:'Approach mode',vent:'Vent heat',pwr_eng:'Engine power',pwr_shd:'Shield power',pwr_cool:'Cooling power',repair:'Repair',crew1:'Crew 1 skill',crew2:'Crew 2 skill',crew3:'Crew 3 skill',camera:'Camera',map:'Map',horn:'Horn'};
  // invisible hit volume; three's raycaster still tests it, and it costs no draw call
  const hit=(id,F,w,h,d,lbl)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),hidden);m.visible=false;m.matrixAutoUpdate=false;m.matrix.copy(mul(F,T(0,0,d/2)));m.matrix.decompose(m.position,m.quaternion,m.scale);m.userData={control:id,w,h};m.name='control:'+id;group.add(m);controls.push({id,label:lbl||LBL[id],mesh:m});ctl[id]={v:0,to:0,press:0,F,w,h}};
  function toggle(id,F,txt){ // bat switch between guard posts, with a state lamp
    P(rbox(.05,.066,.006,.003),mul(F,T(0,0,.002)),'#1d2023');screw(mul(F,T(-.019,.027,.005)));screw(mul(F,T(.019,-.027,.005)));Q(turn(.0105,.0095,.008,6,.001),mul(F,T(0,-.003,.008),RX(Math.PI/2)));for(const s of[1,-1])Q(loft([[s*.018,-.02,.004],[s*.018,-.018,.022],[s*.018,.012,.022],[s*.018,.014,.004]],.0023,{seg:6,rings:10}),F,'#9a9ea1');
    const b=kit.bone(mul(F,T(0,-.003,.01)));Q(loft([[0,0,0],[0,0,.012],[0,0,.03]],[.0032,.0036,.0056],{seg:12,rings:6}),null,'#e2e4e5',b);
    label(txt,mul(F,T(0,-.046,.001)),.0165);hit(id,F,.056,.075,.045);ctl[id].lamp=LAMP(rbox(.012,.006,.004,.0015),mul(F,T(0,.024,.0065)));ctl[id].anim=v=>{b.rotation.set(0,0,0);b.quaternion.setFromRotationMatrix(M4().extractRotation(mul(F,RX((.5-v)*46*D))))}}
  function key(id,F,txt,{w=.058,h=.042,c='#24272b',fg='#efece2',red=false}={}){ // lit push button in a bezel
    P(rbox(w+.014,h+.014,.012,.004),mul(F,T(0,0,.004)),BK);Q(rbox(w+.006,h+.006,.012,.003),mul(F,T(0,0,.0055)),'#7d8184');
    const b=kit.bone(mul(F,T(0,0,.012))),p0=b.position.clone(),n=V().setFromMatrixColumn(F,2);P(rbox(w,h,.014,.0045,2),null,red?'#a92b1a':c,b);label(txt,T(0,-.004,.0073),Math.min(.0185,h*.44),{fg,b});
    hit(id,F,w+.012,h+.012,.03);ctl[id].lamp=LAMP(rbox(w*.62,.0032,.002,.0008),mul(F,T(0,h*.33,.0196)));ctl[id].anim=(v,pr)=>b.position.copy(p0).addScaledVector(n,-.005*pr)}
  function dial4(id,F,txt){ // four step power selector with an arc of lamps
    P(turn(.036,.036,.006,32),mul(F,T(0,0,.002),RX(Math.PI/2)),'#1d2023');const b=kit.bone(mul(F,T(0,0,.005)));TR(lathe([[0,.024],[.012,.024],[.0135,.0225],[.0145,.019],[.0148,.006],[.019,.003],[.0195,0]],28),RX(Math.PI/2),b);P(rbox(.0035,.017,.003,.001),T(0,.0065,.0245),'#f1eee4',b);
    const L=[];for(let i=0;i<4;i++){const a=(135-i*90/1)*D*.75+22*D;L.push(LAMP(rbox(.0085,.0085,.003,.002),mul(F,T(Math.cos(a+(.0))*.028,Math.sin(a)*.028,.006))))}
    label(txt,mul(F,T(0,-.045,.001)),.0165);hit(id,F,.074,.08,.034);ctl[id].leds=L;const q=M4().extractRotation(F);ctl[id].anim=v=>b.quaternion.setFromRotationMatrix(mul(q,RZ((60-v*40)*D)));ctl[id].max=4}
  function guard(id,F,txt){ // red covered button
    P(rbox(.078,.078,.008,.003),mul(F,T(0,0,.003)),'#1d2023');label('',mul(F,T(0,.0325,.007)),.009,{bg:'hazard',w:300});const b=kit.bone(mul(F,T(0,-.004,.012))),p0=b.position.clone(),n=V().setFromMatrixColumn(F,2);P(turn(.019,.018,.018,28,.003),RX(Math.PI/2),'#b8301c',b);
    const h=kit.bone(mul(F,T(0,.024,.012))),q=M4().extractRotation(F);for(const s of[1,-1])P(rbox(.004,.05,.024,.0015),T(s*.026,-.026,.012),'#8f2415',h);P(rbox(.056,.05,.004,.0015),T(0,-.026,.026),'#8f2415',h);
    label(txt,mul(F,T(0,-.052,.001)),.0165);hit(id,F,.085,.085,.05);ctl[id].lamp=LAMP(rbox(.03,.004,.003,.001),mul(F,T(0,-.0345,.007)));ctl[id].anim=(v,pr)=>{b.position.copy(p0).addScaledVector(n,-.006*pr);h.quaternion.setFromRotationMatrix(mul(q,RX(-100*D*Math.max(pr,v))))}}
  const knob=(F,r=.011,a=0)=>{P(turn(r*1.5,r*1.5,.003,24,.001),mul(F,T(0,0,.0015),RX(Math.PI/2)),'#1d2023');TR(turn(r,r*.88,.016,20,.002),mul(F,T(0,0,.01),RX(Math.PI/2)));P(rbox(.002,r*.8,.002,.0006),mul(F,RZ(a),T(0,r*.42,.0183)),'#f1eee4')};
  const breaker=F=>{Q(turn(.0056,.0056,.004,10,.001),mul(F,T(0,0,.002),RX(Math.PI/2)),'#85898c');P(turn(.0038,.0038,.012,10,.001),mul(F,T(0,0,.007),RX(Math.PI/2)),BK)};

  // ---- dash: three trim faced facets on a cone around the pilot, padded glareshield on top
  const RT=.9,RB=.67,YT=-.305,YB=-.665,cone=(az,v,k=1)=>{const R=lerp(RB,RT,v)*k;return V(-R*Math.sin(az),lerp(YB,YT,v)*k,R*Math.cos(az))};
  const AZ=[[-49,-19],[-19,19],[19,49]],face=AZ.map(([a,b])=>[cone(a*D,0),cone(b*D,0),cone(b*D,1),cone(a*D,1)]),FF=face.map(q=>quadFrame(...q));
  for(const q of face)TR(sheet(...q,{th:.016,bev:.006,gap:.002}));
  FF.forEach((F,i)=>{const w=i===1?.41:.29;for(const s of[1,-1]){screw(mul(F,T(s*(w/2+.075*(i===1?1:.72)),.17,.016)));screw(mul(F,T(s*w*.5,-.185,.016)))}});
  { // glareshield pad, its rolled lip and stitching
    const A=58*D,lip=(a,o=0)=>V(-(RT-.012)*Math.sin(a),YT+.012+o,(RT-.012)*Math.cos(a)),sl=a=>{const t=a*90/58,p=sill(-t);p.y+=.008;return p};
    P(grid(28,6,(u,v)=>{const a=lerp(-A,A,u),p=lip(a,.012).lerp(sl(a),v);p.y+=.018*Math.sin(v*Math.PI);return p}),null,'#121315');
    const pts=[];for(let i=0;i<=16;i++)pts.push(lip(lerp(-A,A,i/16)));P(loft(pts,Array(17).fill([.021,.021]),{seg:12,rings:40}),null,'#17181b');
    for(const e of[.028,.04])stitch(pts.map((p,i)=>{const a=lerp(-A,A,i/16),q=lip(a,.012).lerp(sl(a),e/.42);q.y+=.018*Math.sin(e/.42*Math.PI)+.006;return q.toArray()}),[0,1,-.2],null,.013);
    // side cheeks close the gap between the pad and the side windows
    for(const s of[1,-1]){const a=lip(s*A),b=V(-s*.56,-.66,.34);wall([V(-s*1.24,-.31,.76),a,b,V(-s*1.27,-.8,.5)],{flat:1})}
  }
  // defroster slots at the base of the windscreen
  for(let i=-5;i<=5;i++){const a=i*9*D,p=sill(a);P(rbox(.075,.004,.012,.001),mul(T(p.x*.93,p.y+.028,p.z-.055),RY(a)),'#020202')}

  // ---- displays
  const theme=THEME(pt.glow),un={speed:'km/s',dist:'km'},screens=[];
  const mkScreen=(draw,W,H,th,geo,m,kind)=>{const cv=document.createElement('canvas');cv.width=W;cv.height=H;const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;owned.push(t);
    const mat=kind==='add'?new THREE.MeshBasicMaterial({map:t,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}):kind==='paper'?patch(new THREE.MeshStandardMaterial({map:t,roughness:.75,envMapIntensity:env}),U):patch(new THREE.MeshStandardMaterial({color:'#030304',roughness:.16,emissiveMap:t,emissive:'#ffffff',emissiveIntensity:1.15,envMapIntensity:.35}),U);
    const me=new THREE.Mesh(geo,mat);if(m){me.applyMatrix4(m)}me.name='screen:'+draw;if(kind==='add')me.renderOrder=8;group.add(me);const e={draw,g:cv.getContext('2d'),W,H,q:theme[th],t,mat,me,kind};screens.push(e);return e};
  const bezel=(F,w,h,o={})=>{const{r=.012,d=.02,c=DK,rim=.016}=o;P(rbox(w+rim*2,h+rim*2,d,r,2),mul(F,T(0,0,.016+d/2-.004)),c);P(rbox(w+.006,h+.006,.002,.0008),mul(F,T(0,0,.016+d-.0038)),BK);return mul(F,T(0,0,.016+d-.0022))};
  const flat=(w,h)=>{const g=new THREE.PlaneGeometry(w,h);return g},UPY=.045;// screens sit in the upper part of each facet
  const face3=(F,x,y)=>mul(F,T(x,y,0));
  const needles=[];
  if(dis==='oled'){ // one continuous curved glass wall
    const k=.905,cur=(a,b,v0,v1,kk)=>grid(14,3,(u,v)=>cone(lerp(a,b,u)*D,lerp(v0,v1,v),kk));
    const back=grid(40,8,(u,v)=>{const e=Math.min(1,Math.min(u,1-u)*26)*Math.min(1,Math.min(v,1-v)*9);return cone(lerp(-49,49,u)*D,lerp(.19,.985,v),lerp(1,k+.004,Math.sqrt(e)))});P(back,null,'#070809');
    mkScreen('nav',480,340,'oled',cur(-46,-16.5,.27,.93,k));mkScreen('pri',720,400,'oled',cur(-16.5,16.5,.27,.93,k));mkScreen('sys',480,340,'oled',cur(16.5,46,.27,.93,k));
  }else if(dis==='eink'){
    [['nav',480,360,.29,.2175],['pri',640,400,.39,.244],['sys',480,360,.29,.2175]].forEach(([d,W,H,w,h],i)=>{const F=bezel(face3(FF[i],0,UPY),w,h,{r:.006,d:.014,c:'#e2dfd4',rim:.02});mkScreen(d,W,H,'eink',flat(w,h),F,'paper');for(const s of[1,-1])screw(mul(F,T(s*(w/2+.011),-h/2-.01,.001)))});
  }else if(dis==='gauges'){
    const dc=document.createElement('canvas');dc.width=1024;dc.height=512;const dt=new THREE.CanvasTexture(dc);dt.colorSpace=THREE.SRGBColorSpace;dt.anisotropy=8;owned.push(dt);std('dials',{roughness:.5,vertexColors:true});mats.dials.map=dt;mats.dials.emissiveMap=dt;mats.dials.emissive=C('#ffd9a0');mats.dials.emissiveIntensity=.22;group.userData.dials=()=>{drawDials(dc.getContext('2d'));dt.needsUpdate=true};
    const gauge=(i,F,r)=>{const G=mul(F,T(0,0,.016)),g=new THREE.CircleGeometry(r,40),u=g.attributes.uv,cx=(i%4)*256+128,cy=(i>>2)*256+128;for(let k=0;k<u.count;k++)u.setXY(k,(cx+(u.getX(k)-.5)*246)/1024,1-(cy-(u.getY(k)-.5)*246)/512);g.userData.uv=1;kit.add('dials',g,mul(G,T(0,0,.003)));
      Q(lathe([[r*.985,.003],[r*1.0,.017],[r*1.05,.02],[r*1.13,.017],[r*1.17,.008],[r*1.18,0]],40),mul(G,RX(Math.PI/2)),'#8d9194');for(let k=0;k<4;k++)screw(mul(G,RZ((45+k*90)*D),T(r*1.27,0,.0)));
      const b=kit.bone(mul(G,T(0,0,.009)));const s=new THREE.Shape([[-.022,-.24],[.022,-.24],[.03,0],[.008,.86],[-.008,.86],[-.03,0]].map(p=>new THREE.Vector2(p[0]*r,p[1]*r)));P(new THREE.ExtrudeGeometry(s,{depth:.0012,bevelEnabled:false}),null,'#f2662a',b);P(turn(r*.1,r*.085,.006,16),mul(T(0,0,.002),RX(Math.PI/2)),BK,b);needles.push({b,q:M4().extractRotation(G),v:0,f:DIALS[i][4]})};
    const c=FF[1];gauge(0,face3(c,0,.082),.076);gauge(1,face3(c,.165,.09),.056);gauge(2,face3(c,-.165,.09),.056);
    const F=bezel(face3(c,0,-.047),.4,.058,{r:.005,d:.012,rim:.01});mkScreen('tape',800,116,'gauges',flat(.4,.058),F);
    const l=FF[2];gauge(3,face3(l,-.078,.107),.05);gauge(4,face3(l,.078,.107),.05);gauge(5,face3(l,-.078,-.025),.05);gauge(6,face3(l,.078,-.025),.05);
    const R=mul(FF[0],T(0,.045,.016));Q(lathe([[.112,.004],[.114,.02],[.122,.024],[.134,.018],[.138,0]],48),mul(R,RX(Math.PI/2)),'#8d9194');for(let k=0;k<4;k++)screw(mul(R,RZ((45+k*90)*D),T(.145,0,.0)));mkScreen('nav',384,384,'crt',new THREE.CircleGeometry(.113,40),mul(R,T(0,0,.006)));screens.at(-1).round=1;
  }else{
    const vis=dis==='visor';
    if(!vis){[['nav',480,360,.236,.177],['sys',480,360,.236,.177]].forEach(([d,W,H,w,h],i)=>{const F=bezel(face3(FF[i*2],0,UPY+.005),w,h,{r:.008,d:.026,c:'#26292c',rim:.026});mkScreen(d,W,H,'hud',flat(w,h),F);for(let k=0;k<5;k++)for(const s of[1,-1])P(rbox(.012,.016,.006,.002),mul(F,T(s*(w/2+.014),(k-2)*.034,.002)),'#4b4f53')});
      const F=mul(FF[1],T(0,.055,.016));P(rbox(.4,.2,.014,.008,2),mul(F,T(0,0,.004)),'#1b1e21');screws4(F,.375,.175,.011);// up front keypad
      '1234567890'.split('').concat(['Clr','Ent']).forEach((t,i)=>{const G=mul(F,T(-.075+(i%4)*.05,.05-(i/4|0)*.05,.012));P(rbox(.04,.038,.01,.004),G,'#34383c');label(t,mul(G,T(0,0,.005)),.022)});for(const s of[1,-1])for(const y of[.045,-.045])knob(mul(F,T(s*.155,y,.011)),.016,s*y*12);
      // combiner glass standing on the glareshield, low enough to keep the horizon clear
      const G=mul(T(0,-.176,.985),RX(12*D),RY(Math.PI)),w=.42,h=.158;kit.add('glass',rbox(w,h,.005,.002),G);for(const s of[1,-1]){Q(loft([[s*(w/2+.004),-h/2-.045,.02],[s*(w/2+.004),-h*.2,.004],[s*(w/2+.004),h*.2,.002]],[[.006,.012],[.005,.009],[.003,.005]],{seg:8,rings:8}),G,'#5c6064')}P(rbox(w*.86,.032,.075,.008,2),mul(G,T(0,-h/2-.04,.035)),DK);
      mkScreen('hud',800,300,'glass',flat(w*.97,h*.95),mul(G,T(0,0,.004)),'add')}
    else{ // helmet does the work: only a small standby screen on the dash
      const F=bezel(face3(FF[1],0,UPY+.01),.17,.106,{r:.01,d:.018,rim:.014});mkScreen('pri',640,400,'oled',flat(.17,.106),F);
      for(const s of[1,-1]){const G=mul(FF[1],T(s*.165,UPY+.01,.016));P(rbox(.09,.15,.008,.004),G,'#1d2023');for(let k=0;k<6;k++)P(rbox(.07,.006,.004,.0015),mul(G,T(0,-.055+k*.022,.004)),BK);}
      [0,2].forEach((i,k)=>{const G=mul(FF[i],T(0,UPY,.016));FB(pillow(.27,.2,.03,7,8),mul(G,T(0,0,.004)));stitch([[-.115,.08,.0185],[0,.082,.0195],[.115,.08,.0185]],[0,0,1],G);stitch([[-.115,-.08,.0185],[0,-.082,.0195],[.115,-.08,.0185]],[0,0,1],G);label(k?'Data on visor':'Visor link',mul(G,T(0,0,.0205)),.026,{bg:'#121416'})});
      const e=mkScreen('vis',1024,420,'visor',grid(16,1,(u,v)=>{const a=(u-.5)*76*D;return V(Math.sin(a)*.5,-.262+v*.24,-Math.cos(a)*.5)}),null,'add');e.mat.depthTest=false;e.me.frustumCulled=false;e.me.raycast=()=>{};
      // glued to whichever camera sits at the pilot's eye; elsewhere it hangs in front of the seat
      const w=V(),o=V();e.me.onBeforeRender=(r,sc,cam)=>{w.setFromMatrixPosition(cam.matrixWorld);o.setFromMatrixPosition(group.matrixWorld);e.me.matrixWorld.copy(w.distanceTo(o)<.4?cam.matrixWorld:mul(group.matrixWorld,RY(Math.PI)))}}
  }
  // ---- dash controls
  {const y=-.128;dial4('pwr_eng',mul(FF[1],T(-.12,y,.016)),'Engine');dial4('pwr_shd',mul(FF[1],T(0,y,.016)),'Shield');dial4('pwr_cool',mul(FF[1],T(.12,y,.016)),'Cooling');
    key('assist',mul(FF[0],T(-.066,y,.016)),'Assist',{w:.062});key('approach',mul(FF[0],T(.034,y,.016)),'Approach',{w:.074});key('map',mul(FF[2],T(-.048,y,.016)),'Map');key('camera',mul(FF[2],T(.044,y,.016)),'Camera',{w:.064})}
  // caution lamps under the lip
  const ann=[['Heat','heat'],['Shield','shield'],['Hull','hull'],['Hazard','threat']].map(([t,k],i)=>{const a=(-9+i*6)*D,F=mul(T(-.868*Math.sin(a),-.287,.868*Math.cos(a)),RY(Math.PI-a),RX(-14*D));P(rbox(.076,.024,.02,.004),F,BK);const e=LAMP(rbox(.068,.0165,.003,.001),mul(F,T(0,0,.0095)));label(t,mul(F,T(0,0,.0112)),.0165,{fg:'#0b0b0b'});return{e,k}});

  // ---- overhead panel
  {const q=[V(.34,.6,.64),V(-.34,.6,.64),V(-.34,.8,.36),V(.34,.8,.36)],F=quadFrame(...q);P(rbox(.72,.38,.09,.014,2),mul(F,T(0,0,-.05)),CB);TR(sheet(...q,{th:.008,bev:.006,gap:0}));P(rbox(.6,.27,.006,.003),mul(F,T(0,0,.008)),'#24272a');screws4(F,.65,.31,.009);screws4(F,.57,.24,.0115);
    ['lights','displays','shutter','radio','cabinfan'].forEach((id,i)=>toggle(id,mul(F,T(-.232+i*.082,-.055,.011)),['Lights','Displays','Shade','Radio','Fan'][i]));guard('vent',mul(F,T(.225,-.055,.011)),'Vent heat');
    for(let i=0;i<12;i++)for(let j=0;j<2;j++)breaker(mul(F,T(-.262+i*.032,.055+j*.034,.011)));label('Circuit breakers',mul(F,T(-.09,.111,.011)),.015);label('Cabin systems',mul(F,T(-.07,.022,.011)),.015);knob(mul(F,T(.18,.07,.011)),.015,.6);knob(mul(F,T(.24,.07,.011)),.015,-.9);label('Air',mul(F,T(.18,.106,.011)),.015);label('Dim',mul(F,T(.24,.106,.011)),.015);
    for(const s of[1,-1])TR(loft([[s*.39,.72,.26],[s*.39,.665,.28],[s*.39,.6,.44],[s*.39,.545,.52],[s*.39,.6,.555]],.0115,{seg:10,rings:20}))}
  // cabin fan on the left post
  const fanF=mul(T(1.0,.3,.55),RY(-118*D),RX(-14*D)),fan=kit.bone(fanF),fanQ=M4().extractRotation(fanF);
  {for(let i=0;i<5;i++)P(grid(3,4,(u,v)=>V((u-.5)*.034*(.6+.7*v),.012+v*.05,(u-.5)*.022)),RZ(i*72*D),'#5e6367',fan);for(let i=0;i<5;i++)P(grid(3,4,(u,v)=>V((.5-u)*.034*(.6+.7*v),.012+v*.05,(.5-u)*.022)),RZ(i*72*D),'#5e6367',fan);Q(turn(.013,.01,.02,16),RX(Math.PI/2),ST,fan);Q(new THREE.TorusGeometry(.072,.0035,8,32),mul(fanF,T(0,0,.018)));Q(new THREE.TorusGeometry(.072,.0035,8,32),mul(fanF,T(0,0,-.018)));Q(new THREE.TorusGeometry(.036,.0018,6,24),mul(fanF,T(0,0,.023)));for(let i=0;i<8;i++)Q(loft([[0,.008,.026],[0,.05,.024],[0,.072,.017],[0,.072,-.018]],.0017,{seg:5,rings:7,cap:0}),mul(fanF,RZ(i*45*D)));P(turn(.02,.024,.04,16),mul(fanF,T(0,0,-.035),RX(Math.PI/2)),DK);P(loft([[1.02,.29,.575],[1.08,.27,.63],[1.13,.24,.7]],.01,{seg:8,rings:6}),null,DK)}

  // ---- side consoles. Left (+X): throttle and crew calls. Right (-X): stick, repair, horn
  const CY=-.475,topF=s=>mul(T(s*.55,CY,.04),RZ(s*6*D),M4().makeBasis(V(-1,0,0),V(0,0,1),V(0,1,0)));
  let throttle,stick,thQ,stQ;const thF=mul(topF(1),T(-.02,.24,.012)),stF=mul(topF(-1),T(0,.25,.012));
  for(const s of[1,-1]){const F=topF(s);P(rbox(.32,.9,.44,.02,2),mul(F,T(0,0,-.232)),CB);TR(rbox(.34,.92,.026,.01,2),mul(F,T(0,0,-.006)));P(rbox(.285,.52,.006,.003),mul(F,T(0,.18,.009)),'#212427');screws4(F,.265,.49,0);for(const y of[-.055,.42])for(const x of[-.127,.127])screw(mul(F,T(x,y,.012)));
    // service panel on the console flank, kick strip, padded armrest
    kit.add('panel',rbox(.012,.3,.74,.005),mul(T(s*.383,-.73,.04)),{c:PC});for(const z of[-.28,.04,.36])for(const y of[-.84,-.62])screw(mul(T(s*.376,y,z),RY(-s*90*D)));P(rbox(.012,.06,.86,.004),T(s*.388,-.955,.04),BK);
    FB(pillow(.17,.34,.055,6,8),mul(F,T(-s*.0,-.27,.028)));stitch([[-.05,-.41,.0545],[-.05,-.27,.0562],[-.05,-.13,.0545]],[0,0,1],F);stitch([[.05,-.41,.0545],[.05,-.27,.0562],[.05,-.13,.0545]],[0,0,1],F)}
  {const F=topF(1);// throttle quadrant with slot, detents and boost gate
    P(rbox(.095,.27,.012,.004),mul(thF,T(0,0,.002)),'#131517');P(rbox(.014,.235,.004,.001),mul(thF,T(0,0,.0078)),'#000000');for(let i=0;i<=5;i++){P(rbox(.012,.0025,.002,.0005),mul(thF,T(.024,-.105+i*.042,.0085)),'#e9e6dc');if(i%5===0||i===3)label(['Idle','','','60','','Max'][i],mul(thF,T(.037,-.105+i*.042,.0085)),.0125,{px:26})}
    label('Throttle',mul(F,T(-.02,.09,.012)),.0165);const b=throttle=kit.bone(mul(thF,T(0,0,-.13)));thQ=M4().extractRotation(thF);Q(loft([[0,0,.11],[0,0,.2]],[[.012,.004],[.012,.004]],{seg:8,rings:2}),null,'#aeb2b5',b);TR(rbox(.074,.034,.044,.014,3),T(0,0,.222),b);P(rbox(.05,.004,.03,.002),T(0,.0165,.222),BK,b);P(turn(.007,.0065,.006,14),mul(T(.02,0,.246),RX(Math.PI/2)),pt.accent,b);
    const cr=(spec.crew||[]).map(id=>CREW.find(c=>c.id===id));['crew1','crew2','crew3'].forEach((id,i)=>{const c=cr[i];key(id,mul(F,T(-.09+i*.09,.0,.012)),c?c.name.replace('Dr. ','').split(' ')[0]:'Crew '+(i+1),{w:.066,h:.05});controls.at(-1).label=c?`${c.active.name} (${c.name})`:LBL[id];const L=[];for(let k=0;k<8;k++)L.push(LAMP(rbox(.0065,.004,.002,.0006),mul(F,T(-.09+i*.09-.0284+k*.0081,-.037,.013))));ctl[id].bar=L});
    for(let i=0;i<3;i++)knob(mul(F,T(.1,.16+i*.07,.012)),.011,i-.8);label('Trim',mul(F,T(.1,.335,.012)),.0145)}
  {const F=topF(-1);P(turn(.056,.05,.012,32,.003),mul(stF,T(0,0,.004),RX(Math.PI/2)),'#131517');P(lathe([[.044,.006],[.045,.014],[.036,.018],[.038,.026],[.029,.031],[.031,.039],[.022,.045],[.023,.054],[.012,.06]],28),mul(stF,RX(Math.PI/2)),'#0e0f10');
    const b=stick=kit.bone(stF);stQ=M4().extractRotation(stF);Q(loft([[0,0,.04],[0,0,.085]],.009,{seg:10,rings:2}),null,ST,b);TR(loft([[0,0,.075],[0,-.004,.1],[0,.001,.14],[0,.008,.175],[0,.013,.196]],[[.019,.024],[.017,.02],[.0185,.022],[.018,.021],[.021,.026]],{seg:16,rings:18,cap:2,wr:(t,a)=>1+.035*Math.max(0,Math.sin(a+Math.PI/2))*Math.sin(t*26)}),null,b);P(rbox(.05,.05,.02,.009,2),mul(T(0,.012,.203),RX(-16*D)),DK,b);P(turn(.0085,.007,.009,16),mul(T(-.011,.018,.216),RX(Math.PI/2)),pt.accent,b);P(turn(.0065,.008,.01,12),mul(T(.012,.006,.217),RX(Math.PI/2)),'#5a5e62',b);P(rbox(.011,.012,.03,.004),T(0,.033,.165),'#2a2d30',b);
    label('Attitude',mul(F,T(0,.175,.012)),.0165);key('repair',mul(F,T(-.062,.075,.012)),'Repair',{w:.074,h:.05});key('horn',mul(F,T(.055,.075,.012)),'Horn',{w:.074,h:.05,c:'#7a5b12'});
    for(let i=0;i<4;i++)for(let j=0;j<2;j++)breaker(mul(F,T(-.1+i*.026,.0+j*.026,.012)));knob(mul(F,T(.05,.012,.012)),.014,.5);knob(mul(F,T(.1,.012,.012)),.014,-.4);label('Cabin air',mul(F,T(.075,-.018,.012)),.0145)}

  // ---------------------------------------------------------------- seats and people. Local origin is the hip point.
  const LEAN={shell:14,recline:34,foam_seat:12,gimbal:20}[seat]*D,HIP=.41;
  function buildSeat(S,pilot){const base=mul(S,T(0,-HIP,0)),bk=mul(S,T(0,-.02,-.05),RX(-LEAN)),pn2=mul(S,RX(-7*D)),dark=FC.clone().multiplyScalar(.6),cc=mix(FC,cab,fab.id==='leather'?.0:.25);
    // rails and pedestal
    for(const s of[1,-1]){Q(rbox(.035,.03,.62,.005),mul(base,T(s*.17,.018,.06)),'#7c8184');if(seat!=='gimbal')Q(loft([[s*.17,.03,.22],[s*.15,.27,.1]],[[.014,.02],[.014,.02]],{seg:8,rings:2}),base,'#8f9396');if(seat!=='gimbal')Q(loft([[s*.17,.03,-.18],[s*.15,.27,-.04]],[[.014,.02],[.014,.02]],{seg:8,rings:2}),base,'#8f9396')}
    const top=pilot?.36:.62;
    if(seat==='shell'){ // one thin carbon bucket with tall bolsters
      const sh=(o,fl)=>{const g=grid(16,22,(u,v)=>{if(fl)u=1-u;const x=(u-.5)*2,t=v*(pilot?.74:1);let y,z,w,b;const pr=[[-.075,.40],[-.105,.2],[-.11,.02],[-.02,-.10],[.2,-.17],[.45,-.235],[.66,-.29],[.86,-.33]],k=t*(pr.length-1),i=Math.min(pr.length-2,Math.floor(k)),f=k-i;y=lerp(pr[i][0],pr[i+1][0],f);z=lerp(pr[i][1],pr[i+1][1],f);w=t<.75?lerp(.225,.27,Math.sin(t*4)):lerp(.25,.13,(t-.75)*4);b=lerp(.11,.17,Math.sin(t*3.1));const e=Math.pow(Math.abs(x),4)*b,back=clamp((t-.25)*4,0,1);return V(-x*w,y+e*(1-back)-o*(1-back),z+e*back-o*back)});return g};
      kit.add('carbon',sh(0,false),S);kit.add('carbon',sh(.014,true),S);
      for(const[y,h]of pilot?[[.14,.2],[.33,.13]]:[[.14,.2],[.37,.2]])FB(pillow(.29,h,.035,6,8),mul(S,T(0,y,-.145-y*.235),RX(-LEAN)));if(!pilot)FB(pillow(.2,.13,.05,5,8),mul(S,T(0,.71,-.27),RX(-LEAN)));FB(pillow(.3,.035,.36,6,8),mul(pn2,T(0,-.085,.17)));stitch([[-.11,.05,.0],[-.11,.14,.0],[-.11,.23,.0]].map(p=>[p[0],p[1],-.125-p[1]*.235]),[0,.2,1],S);stitch([[.11,.05,.0],[.11,.14,.0],[.11,.23,.0]].map(p=>[p[0],p[1],-.125-p[1]*.235]),[0,.2,1],S)
    }else{const th=seat==='foam_seat'?.13:seat==='recline'?.07:.085,n=seat==='recline'?(pilot?4:7):seat==='foam_seat'?(pilot?2:3):(pilot?3:5),W=seat==='foam_seat'?.36:.32,H=top+.02;
      // back: rolled cushions over a frame, side bolsters, headrest
      P(rbox(W+.12,H+(pilot?.02:.1),.03,.014,2),mul(bk,T(0,H/2,-.135-th*.2)),DK);
      for(let i=0;i<n;i++){const h=H/n;FB(pillow(W,h*1.03,th,seat==='foam_seat'?3.6:4.5,8),mul(bk,T(0,(i+.5)*h,-.08-th*.35)));if(i)stitch([[-W*.44,i*h,-.06-th*.35+th*.36],[0,i*h,-.06-th*.35+th*.4],[W*.44,i*h,-.06-th*.35+th*.36]].map(p=>[p[0],p[1]+.006,p[2]-.012]),[0,0,1],bk)}
      for(const s of[1,-1]){const bw=seat==='foam_seat'?.11:.075;FB(pillow(bw,H*.94,th+.075,4,8),mul(bk,T(s*(W/2+bw*.36),H*.48,-.06-th*.2),RY(-s*16*D)),cc);stitch([[s*(W/2+.006),H*.1,.012],[s*(W/2+.004),H*.5,.016],[s*(W/2+.006),H*.88,.012]].map(p=>[p[0]+s*bw*.2,p[1],p[2]-(seat==='foam_seat'?.0:.012)]),[0,0,1],bk)}
      if(!pilot){FB(pillow(seat==='foam_seat'?.32:.25,seat==='foam_seat'?.2:.15,.1,4,8),mul(bk,T(0,.75,-.10)),cc);for(const s of[1,-1]){Q(loft([[s*.06,.6,-.13],[s*.06,.72,-.13]],.007,{seg:8,rings:2}),bk);if(seat!=='foam_seat')FB(pillow(.045,.13,.13,4,6),mul(bk,T(s*.15,.75,-.07),RY(-s*20*D)))}}
      // pan
      const m=seat==='recline'?4:2;P(rbox(W+.12,.03,.46,.012,2),mul(pn2,T(0,-.125-th*.5,.16)),DK);for(let i=0;i<m;i++){const d=.44/m;FB(pillow(W+.02,th,d*1.04,4.2,8),mul(pn2,T(0,-.075-th*.25,-.05+(i+.5)*d)));if(i)stitch([[-W*.44,-.075+th*.2,-.05+i*d],[0,-.073+th*.21,-.05+i*d],[W*.44,-.075+th*.2,-.05+i*d]],[0,1,0],pn2)}
      for(const s of[1,-1])FB(pillow(.08,th+.05,.44,4,8),mul(pn2,T(s*(W/2+.035),-.065-th*.15,.165)),cc);
      if(seat==='recline'){for(let i=0;i<3;i++)FB(pillow(.34,.05,.115,4.2,8),mul(S,T(0,-.115-i*.092,.435+i*.055),RX(60*D)));P(rbox(.36,.02,.34,.008,2),mul(S,T(0,-.225,.47),RX(60*D)),DK);Q(loft([[0,-.24,.45],[0,-.36,.25]],.018,{seg:10,rings:2}),S,'#8f9396');for(const s of[1,-1])FB(pillow(.07,.035,.3,5,6),mul(S,T(s*.29,.12,.1)),dark)}
      if(seat==='gimbal'){ // twin hoops carry the seat on trunnions
        const o=mul(S,T(0,pilot?-.02:.14,-.02));for(const s of[1,-1]){const r=pilot?.36:.46;Q(new THREE.TorusGeometry(r,.017,10,44,pilot?Math.PI:Math.PI*2),mul(o,T(s*.31,pilot?-.0:0,0),RY(90*D),pilot?RZ(Math.PI):M4()),'#a3a8ab');Q(turn(.05,.045,.05,24,.006),mul(o,T(s*.3,-.02,0),RZ(90*D)),pt.accent);Q(turn(.024,.02,.075,16),mul(o,T(s*.3,-.02,0),RZ(90*D)));Q(loft([[s*.31,-HIP+(pilot?.02:-.14),.16],[s*.31,pilot?-.35:-.42,.0],[s*.31,-HIP+(pilot?.02:-.14),-.2]],[[.018,.018],[.024,.024],[.018,.018]],{seg:10,rings:10}),o,'#8f9396');if(!pilot)for(let k=0;k<10;k++)screw(mul(o,T(s*.293,0,0),RY(-s*90*D),RZ(k*36*D),T(.46,0,.002)))}for(const a of pilot?[200]:[40,140,200,340])Q(loft([[-.31,Math.sin(a*D)*(pilot?.36:.46),Math.cos(a*D)*(pilot?.36:.46)],[.31,Math.sin(a*D)*(pilot?.36:.46),Math.cos(a*D)*(pilot?.36:.46)]],.011,{seg:8,rings:2}),o,'#a3a8ab')}
    }}
  const SC={light_suit:{c:mix('#4d5f73',pt.accent,.08),h:'#e6e7e5',v:'#39424c',k:.9},gsuit:{c:mix('#c4571f',pt.accent,.25),h:'#dfe1df',v:'#8a8f96',k:1.12},cooled:{c:C('#dfe0db'),h:'#f0f0ec',v:'#e0a03c',k:1.02},rad_vest:{c:C('#5a5f57'),h:'#c9ccc4',v:'#6f8fae',k:1}}[suit];
  const fold=(n,a)=>(t,q)=>1+a*Math.sin(t*n+Math.sin(q*2)*1.3)*(.6+.4*Math.sin(q*3+t*5));
  const SU=(g,m,b,c=SC.c)=>kit.add('suit',g,m,{c,b});
  function hand(m,b,curl=1){P(pillow(.082,.034,.092,4,6),m,'#2b2e31',b);for(let i=0;i<4;i++){const x=-.03+i*.02;P(loft([[x,.002,.036],[x,.004-.004*curl,.068],[x,-.022*curl,.088],[x,-.042*curl,.078]],[.0115,.011,.0105,.0095],{seg:7,rings:6}),m,'#2b2e31',b)}P(loft([[.034,-.002,-.012],[.056,-.006,.02],[.05,-.016,.05]],[.013,.012,.0105],{seg:7,rings:5}),m,'#2b2e31',b);Q(lathe([[.038,-.008],[.043,-.006],[.043,.006],[.038,.008]],18),mul(m,T(0,0,-.05),RX(Math.PI/2)),'#a9adb0',b)}
  const crews=[];
  function leg(S,s,b,recl){const k=SC.k,kn=recl?.17:.1;SU(loft([[s*.085,.0,.02],[s*.11,.045,.22],[s*.13,kn,.45],[s*.13,kn-.12,.51],[s*.13,-.3,.55]],[[.085*k,.08*k],[.08*k,.075*k],[.064*k,.064*k],[.06*k,.06*k],[.05*k,.05*k]],{seg:14,rings:26,wr:fold(34,.035)}),S,b);
    if(suit==='gsuit'){for(const z of[.14,.24,.34])SU(pillow(.135,.06,.09,3.2,6),mul(S,T(s*.115,.075+(z-.14)*.3*(kn/.1)*.7,z),RX(-12*D)),b,SC.c.clone().multiplyScalar(.78));for(const y of[-.08,-.17])SU(pillow(.1,.075,.07,3.2,6),mul(S,T(s*.13,y,.565)),b,SC.c.clone().multiplyScalar(.78))}
    P(pillow(.1,.1,.035,4,6),mul(S,T(s*.13,kn-.02,.505),RX(-40*D)),'#34383b',b);// knee pad
    SU(loft([[s*.13,-.23,.545],[s*.13,-.33,.55]],[.062,.058],{seg:12,rings:3}),S,b,C('#26292c'));P(pillow(.1,.095,.26,3.4,8),mul(S,T(s*.13,-.345,.6)),'#1d1f22',b);P(rbox(.104,.022,.27,.009,2),mul(S,T(s*.13,-.394,.6)),'#0b0c0d',b);Q(rbox(.112,.012,.02,.003),mul(S,T(s*.13,-.31,.59)),'#8f9396',b)}
  const sph=(az,el,r)=>V(Math.sin(az)*Math.cos(el)*r[0],Math.sin(el)*r[1],Math.cos(az)*Math.cos(el)*r[2]);
  function person(S,i){const info=CREW.find(c=>c.id===(spec.crew||[])[i]),k=SC.k,recl=seat==='recline',body=kit.bone(S),bodyQ=M4().extractRotation(S);const To=RX(-LEAN);
    for(const s of[1,-1])leg(M4(),s,body,recl);
    const f2=fold(24,.022);SU(loft([[0,-.05,.02],[0,.06,.01],[0,.2,.005],[0,.36,0],[0,.46,-.01],[0,.53,-.015]],[[.165*k,.125*k],[.155*k,.118*k],[.148*k,.112*k],[.175*k,.122*k],[.165*k,.105*k],[.085,.085]],{seg:22,rings:26,wr:f2,up:V(0,0,1)}),To,body);
    const arm=(s,el,ha,b,m)=>{SU(loft([[s*.155,.46,-.01],[s*.2,.4,.0],[s*.235,.28,.03],el,ha],[[.075*k,.075*k],[.07*k,.072*k],[.058*k,.058*k],[.052*k,.052*k],[.042*k,.042*k]],{seg:13,rings:24,wr:fold(38,.04)}),m,b)};
    // hands rest on the thighs; the right one works a tablet
    const lift=recl?.09:0,inv=RX(LEAN),w2=(x,y,z)=>V(x,y,z).applyMatrix4(inv).toArray(),armB=kit.bone(mul(To,T(-.155,.46,-.01)),body),back=T(.155,-.46,.01);
    arm(1,w2(.27,.19,.06),w2(.17,.17+lift,.29),body,To);hand(mul(T(.155,.17+lift,.345),RX(12*D),RZ(6*D)),body,.8);arm(-1,w2(-.27,.21,.07),w2(-.13,.22+lift,.27),armB,back);const hm=mul(back,inv);hand(mul(hm,T(-.09,.225+lift,.315),RY(38*D),RZ(-14*D)),armB,.5);
    P(rbox(.2,.012,.14,.005,2),mul(T(0,.2+lift,.35),RX(28*D)),'#17191b',body);Q(rbox(.17,.002,.115,.001),mul(T(0,.207+lift,.352),RX(28*D)),'#2d4653',body);
    // harness and buckle
    const chest=.128*k;for(const s of[1,-1]){P(loft([[s*.1,.53,-.07],[s*.1,.52,.045],[s*.09,.44,chest-.002],[s*.07,.3,chest+.01],[s*.03,.13,chest+.012]],Array(5).fill([.021,.0032]),{seg:8,rings:20,up:V(0,0,1)}),To,'#4a4438',body);P(loft([[s*.19,-.02,-.02],[s*.14,.03,.1],[s*.03,.1,chest+.012]],Array(3).fill([.02,.0032]),{seg:8,rings:12,up:V(0,1,0)}),To,'#4a4438',body);Q(rbox(.05,.028,.008,.003),mul(To,T(s*.077,.34,chest+.009)),'#a9adb0',body)}
    Q(turn(.036,.032,.018,24,.004),mul(To,T(0,.115,chest+.018),RX(Math.PI/2)),'#b7bbbe',body);P(turn(.018,.017,.006,16),mul(To,T(0,.115,chest+.029),RX(Math.PI/2)),'#b8301c',body);
    // option kit
    if(suit==='cooled'){for(let r=0;r<2;r++)for(const s of[1,-1])P(loft([[s*(.035+r*.03),.19,chest+.006],[s*(.04+r*.036),.27,chest+.006],[s*(.05+r*.04),.35,chest+.002],[s*(.09+r*.03),.42,chest-.018-r*.02]],.0062,{seg:7,rings:12}),To,r?'#c5402c':'#2f7fc4',body);for(const s of[1,-1])for(let n=0;n<4;n++)P(new THREE.TorusGeometry(.0665-.002*n,.0055,7,22),mul(To,T(s*(.205+n*.009),.375-n*.032,.004+n*.007),RZ(s*14*D),RX(80*D)),'#2f7fc4',s>0?body:body);P(rbox(.1,.07,.035,.01,2),mul(To,T(0,.2,chest+.012)),'#d2d4d2',body)}
    if(suit==='gsuit'){for(let n=0;n<3;n++)SU(pillow(.27,.075,.06,3,8),mul(To,T(0,.06+n*.062,chest-.034)),body,SC.c.clone().multiplyScalar(.78));P(loft([[.12,.05,chest],[.2,.02,.16],[.26,-.1,.12],[.25,-.25,-.02]],.014,{seg:10,rings:18,wr:t=>1+.09*Math.sin(t*150)}),To,'#202225',body);P(rbox(.09,.07,.04,.01,2),mul(To,T(.0,.3,chest+.018)),'#2b2e30',body)}
    if(suit==='rad_vest'){for(const s of[1,-1])for(let n=0;n<4;n++)P(rbox(.128,.087,.034,.011,2),mul(To,T(s*.068,.13+n*.091,chest+.004-(n===3?.02:0)),RY(s*17*D),RX(n===3?-14*D:0)),n%2?'#a68b22':'#b89a28',body);for(const s of[1,-1])P(pillow(.13,.06,.17,3.4,7),mul(To,T(s*.13,.5,-.005),RZ(-s*24*D)),'#a68b22',body);P(lathe([[.105,-.03],[.12,-.03],[.128,.03],[.122,.036],[.112,.03]],28),mul(To,T(0,.535,-.005)),'#8b7520',body)}
    if(suit==='light_suit'){Q(loft([[0,.17,chest+.002],[0,.33,chest+.004],[0,.46,chest-.02]],.003,{seg:6,rings:8}),To,ST,body);SU(pillow(.085,.07,.018,4,6),mul(To,T(-.1,.24,chest-.012),RY(-22*D)),body,SC.c.clone().multiplyScalar(.75))}
    const nm=info?info.name.replace('Dr. ','').split(' ').pop():'Crew '+(i+1);label(nm,mul(To,T(.0,.405,chest+(suit==='rad_vest'?.012:.006)),RX(-12*D)),.026,{bg:'#16181a',b:body});
    // neck ring and helmet
    Q(lathe([[.082,-.02],[.104,-.018],[.108,-.006],[.104,.004],[.108,.012],[.1,.022],[.084,.022]],32),mul(To,T(0,.545,-.012)),'#b3b7ba',body);
    const hd=kit.bone(mul(To,T(0,.55,-.012),RX(LEAN*.85)),body),big=suit==='light_suit'?.92:suit==='gsuit'?1:1.05,R=[.142*big,.163*big,.158*big],HM=T(0,.135*big,.012);
    P(new THREE.SphereGeometry(1,30,22).scale(...R),HM,SC.h,hd);P(lathe([[.086,-.0],[.108,.0],[.118*big,.03],[.12*big,.06]],30),T(0,-.004,.004),SC.h,hd);
    const sq=(u,v)=>{const x=2*u-1,y=2*v-1,m=Math.max(Math.abs(x),Math.abs(y)),l=Math.pow(Math.pow(Math.abs(x),3.4)+Math.pow(Math.abs(y),3.4),1/3.4)||1;return[x*m/l*66*D,(y*m/l*(suit==='light_suit'?29:35)-(-1))*D]},r=(q,d)=>q.map(x=>x+d);
    kit.add('visor',grid(16,12,(u,v)=>sph(...sq(u,v),r(R,.0055))),HM,{c:SC.v,b:hd});
    const rim=[];for(let q=0;q<=40;q++){const a=q/40*4,e=Math.floor(a)%4,f=a%1,[u,v]=[[f,0],[1,f],[1-f,1],[0,1-f]][e];rim.push(sph(...sq(u,v),r(R,.003)))}P(cable(rim,.0068,{rings:80,seg:7}),HM,'#1b1d1f',hd);
    P(grid(2,16,(u,v)=>sph((u-.5)*.2*Math.cos(0),lerp(44,150,v)*D,r(R,.0022))),HM,pt.accent,hd);
    for(const s of[1,-1]){P(turn(.042,.036,.022,24,.005),mul(HM,T(s*R[0]*.985,-.022,-.018),RZ(90*D)),'#33373a',hd);Q(turn(.016,.014,.026,14),mul(HM,T(s*R[0]*.99,-.022,-.018),RZ(90*D)),pt.accent,hd);if(suit!=='light_suit'){P(rbox(.026,.03,.06,.008,2),mul(HM,T(s*R[0]*.88,.09*big,.045)),'#33373a',hd)}}
    label(String(i+1),mul(HM,T(0,R[1]*.745,R[2]*.705),RX(-47*D)),.036,{px:48,b:hd,fg:'#ffffff'});
    P(loft([[.085,.5,.03],[.15,.42,.17],[.24,.3,.1],[.27,.16,-.12]],.0105,{seg:9,rings:22,wr:t=>1+.08*Math.sin(t*190)}),To,'#3a3e42',body);
    crews.push({body,bodyP:body.position.clone(),bodyQ,hd,hq:RX(-LEAN+LEAN*.85),armB,ph:i*2.1,look:0,nod:0,tl:0,tn:0,next:1+i})}
  const seatAt=[mul(T(.88,FLOOR+HIP,-1.2),RY(-7*D)),mul(T(-.88,FLOOR+HIP,-1.2),RY(7*D)),T(0,FLOOR+HIP+.16,-2.08)];
  P(rbox(.72,.16,1.02,.012,2),T(0,FLOOR+.082,-2.0),CB);label('',T(0,FLOOR+.12,-1.4885),.03,{bg:'hazard',w:420});// step under the rear seat
  seatAt.forEach((S,i)=>{buildSeat(S,false);person(S,i)});
  // the pilot: seat, legs, and gloved forearms that follow the controls
  {const S=T(0,-.74,-.1);buildSeat(S,true);const lb=kit.bone(S);for(const s of[1,-1])leg(T(0,0,.02),s,lb,false);SU(loft([[0,-.05,-.02],[0,.02,.03]],[[.15,.12],[.13,.1]],{seg:16,rings:4}),M4(),lb);
    const tb=throttle,sb=stick;hand(mul(T(0,-.03,.252),RX(-78*D+90*D),M4().makeBasis(V(-1,0,0),V(0,0,1),V(0,1,0))),tb,1);SU(loft([[.0,-.075,.245],[.01,-.2,.222],[.03,-.36,.205]],[.04,.05,.058],{seg:12,rings:14,wr:fold(26,.04)}),null,tb);
    hand(mul(T(.022,-.012,.15),RZ(-20*D),RY(80*D),RX(8*D)),sb,1.1);SU(loft([[.02,-.068,.135],[.02,-.2,.13],[.01,-.36,.14]],[.04,.05,.058],{seg:12,rings:14,wr:fold(26,.04)}),null,sb)}

  // ---------------------------------------------------------------- finish
  drawAtlas();kit.build(group,mats);group.userData.dials?.();delete group.userData.dials;
  let gone=false;Promise.all([600,700,800,500].map(w=>document.fonts?.load(`${w} 40px "Saira Condensed"`))).then(()=>{if(gone)return;drawAtlas();if(dis==='gauges'){drawDials(mats.dials.map.image.getContext('2d'));mats.dials.map.needsUpdate=true}first=true}).catch(()=>{});
  // hover frame, one small mesh moved to the control in question
  const hv=new THREE.Mesh((()=>{const k=new Kit(),g=[[0,.5,1,.05],[0,-.5,1,.05],[.5,0,.05,1],[-.5,0,.05,1]].map(([x,y,w,h])=>new THREE.PlaneGeometry(w,h).translate(x,y,0));const P=[],I=[];g.forEach((q,i)=>{P.push(...q.attributes.position.array);I.push(...[...q.index.array].map(x=>x+i*4));q.dispose()});const r=new THREE.BufferGeometry();r.setAttribute('position',new THREE.Float32BufferAttribute(P,3));r.setIndex(I);return r})(),new THREE.MeshBasicMaterial({color:C(pt.glow).multiplyScalar(2.2),transparent:true,opacity:.9,depthTest:false}));hv.visible=false;hv.matrixAutoUpdate=false;hv.renderOrder=9;hv.raycast=()=>{};group.add(hv);

  const LC={red:['#ff2a14',.42,3.2],amber:['#ff9a3c',.62,3.4],white_l:['#fff6ea',1.5,6],adaptive:['#cfe6ff',.95,4]}[lit],lcol=C(LC[0]),col=C(),gc=C(pt.glow),scol=C(),sdir=V(),rn=RNG(9);
  const DEF={speed:0,vmax:1,thr:0,boost:0,heat:.2,shield:1,hull:1,g:0,rank:'-',racers:'-',gate:null,stage:'-',stages:'-',power:[2,2,2],assist:1,approach:0,warn:null,crewCd:[0,0,0],steer:[0,0,0],region:'',clock:0,dil:1,threat:0,body:null,radar:[],light:'#fff3e0',lightDir:[.5,.6,.6],t:0};
  let first=true,acc=0,turnI=0,lightK=1,dispK=1,thr=0,steer=[0,0,0],spin=0,sh=0,tt=0;
  const set=(id,v)=>{const c=ctl[id];if(!c)return;state[id]=v;if(c.max)c.to=clamp(+v||0,0,4);else{c.to=v===true||+v>0?1:0;c.press=1}};
  for(const id of['lights','displays','radio'])state[id]=ctl[id].v=ctl[id].to=1;for(const id of['pwr_eng','pwr_shd','pwr_cool'])ctl[id].v=ctl[id].to=2;
  const AM='#ffb347',GN='#8ee6a0',RD='#ff3a20',WH='#fff1da';
  function update(dt=0,src){const s={...DEF,...(src||{})};dt=Math.min(dt,.1);tt+=dt;const k=(a,b,r)=>first?b:damp(a,b,r,dt);
    // follow the live values when the race supplies them
    if(src?.power)['pwr_eng','pwr_shd','pwr_cool'].forEach((id,i)=>ctl[id].to=clamp(src.power[i],0,4));if(src&&'assist'in src)ctl.assist.to=src.assist?1:0;if(src&&'approach'in src)ctl.approach.to=src.approach?1:0;
    for(const id in ctl){const c=ctl[id];c.v=k(c.v,c.to,16);c.press=Math.max(0,c.press-dt*4);c.anim(c.v,Math.sin(Math.min(1,c.press)*Math.PI/2))}
    // cabin light: the adaptive option dims itself when the star is in the windows
    sdir.fromArray(s.lightDir).normalize();scol.set(s.light);const glare=clamp(sdir.z*1.2+.2,0,1);lightK=k(lightK,(ctl.lights.to?1:.06)*(lit==='adaptive'?1-.65*glare:1),6);dispK=k(dispK,ctl.displays.to,9);
    const blink=.5+.5*Math.sin(tt*tau*1.6),al=s.warn?.level>=3?1:0;col.copy(lcol).multiplyScalar(LC[1]*lightK);if(lit==='adaptive')col.lerp(C('#ffd9a8').multiplyScalar(LC[1]*lightK),.35);
    U.uLC.value[0].set(col.r,col.g,col.b).multiplyScalar(1.9);U.uLC.value[1].copy(U.uLC.value[0]);const dg=dis==='eink'?.0:dis==='gauges'?.05:.12;U.uLC.value[2].set(gc.r*dg*dispK+al*blink*.35,gc.g*dg*dispK+al*blink*.03,gc.b*dg*dispK+al*blink*.02);U.uLC.value[3].set(col.r,col.g,col.b).multiplyScalar(.75);U.uAmb.value=.05;
    U.uSunD.value.copy(sdir);const si=11*(1-.6*sh);U.uSunC.value.set(scol.r*si,scol.g*si,scol.b*si);mats.label.emissiveIntensity=.03+.12*lightK;
    for(const e of strips)setLamp(e,LC[0],+(LC[2]*lightK*.55).toFixed(2));
    // shade, fan, levers
    sh=k(sh,ctl.shutter.to,3);shade.visible=sh>.01;shadeG.setDrawRange(0,Math.round(sh*SHR)*24*6);spin+=dt*ctl.cabinfan.v*22;fan.quaternion.setFromRotationMatrix(mul(fanQ,RZ(spin)));
    thr=k(thr,clamp(s.thr+(s.boost?.12:0),0,1.12),9);throttle.quaternion.setFromRotationMatrix(mul(thQ,RX((20-thr*40)*D)));steer=steer.map((v,i)=>k(v,clamp(s.steer[i]||0,-1,1),12));stick.quaternion.setFromRotationMatrix(mul(stQ,RX(steer[0]*13*D),RY(steer[2]*13*D),RZ(-steer[1]*12*D)));
    for(const n of needles){n.v=k(n.v,clamp(n.f(s)||0,0,1)*dispK,7);n.b.quaternion.setFromRotationMatrix(mul(n.q,RZ((135-270*n.v+(s.boost?Math.sin(tt*40)*.6:0))*D)))}
    // crew: breathing, glances, braced against acceleration
    const gl=clamp(((s.g||1)-1)/8,0,1);for(const c of crews){c.next-=dt;if(c.next<0){c.next=1.5+rn()*4;c.tl=(rn()-.5)*1.1;c.tn=(rn()-.4)*.3}c.look=damp(c.look,c.tl,3,dt);c.nod=damp(c.nod,c.tn,3,dt);const br=Math.sin(tt*1.5+c.ph);c.body.position.copy(c.bodyP);c.body.position.y+=.0022*br-.012*gl;c.body.position.x+=(steer[2]*.012+steer[1]*.008);c.body.quaternion.setFromRotationMatrix(mul(c.bodyQ,RZ(-steer[2]*.03),RX(.006*br-.03*gl)));c.hd.quaternion.setFromRotationMatrix(mul(c.hq,RY(c.look),RX(c.nod-.12*gl)));c.armB.quaternion.setFromRotationMatrix(mul(RX(-LEAN),RX(.02*Math.sin(tt*2.3+c.ph)),RZ(.012*Math.sin(tt*3.1+c.ph))))}
    kit.rig.updateMatrixWorld(true);
    // lamps
    for(const id of['lights','displays','shutter','radio','cabinfan'])setLamp(ctl[id].lamp,GN,ctl[id].to?2:.06);for(const id of['assist','approach','map','camera'])setLamp(ctl[id].lamp,ctl[id].to?GN:WH,ctl[id].to?2.4:.35);
    setLamp(ctl.vent.lamp,AM,s.heat>.7?(blink>.5?3:.8):.2);setLamp(ctl.repair.lamp,AM,s.hull<.6?(blink>.5?3:.6):.3);setLamp(ctl.horn.lamp,WH,ctl.horn.press>.1?3:.35);
    ['pwr_eng','pwr_shd','pwr_cool'].forEach(id=>ctl[id].leds.forEach((e,i)=>setLamp(e,WH,i<Math.round(ctl[id].to)?2:.05)));
    ['crew1','crew2','crew3'].forEach((id,i)=>{const cd=clamp(s.crewCd?.[i]||0,0,1);setLamp(ctl[id].lamp,cd>0?AM:GN,cd>0?.4:2.2);ctl[id].bar.forEach((e,j)=>setLamp(e,cd>0?AM:GN,j<Math.round((1-cd)*8)?1.8:.05))});
    for(const{e,k:q}of ann){const v=q==='heat'?s.heat>.8:q==='shield'?s.shield<.25:q==='hull'?s.hull<.4:s.threat>.5||s.warn?.level>=2;setLamp(e,q==='threat'||q==='heat'?AM:RD,v?(blink>.35?2.6:1.2):.16)}
    if(lampDirty){kit.meshes.lamp.geometry.attributes.color.needsUpdate=true;lampDirty=false}
    for(const e of screens){if(e.kind==='add')e.mat.color.setScalar(dispK*1.25);else if(e.kind!=='paper')e.mat.emissiveIntensity=dispK*1.15}
    // one canvas per tick, 12 ticks a second at most; paper screens refresh far less often
    acc+=dt;if(first){screens.forEach(e=>paint(e,s));first=false;acc=0}else if(acc>(dis==='eink'?.4:1/12)){acc=0;paint(screens[dis==='eink'?turnI%screens.length:(turnI%2?1+(turnI>>1)%Math.max(1,screens.length-1):0)%screens.length],s);turnI++}}
  function paint(e,s){const g=e.g;if(e.round){g.save();DRAW.nav(g,e.W,e.H,s,e.q,un);g.restore()}else DRAW[e.draw](g,e.W,e.H,s,e.q,un);e.t.needsUpdate=true}
  group.userData={controls,units:un,set,update,
    hover(id){const c=ctl[id];hv.visible=!!c;if(c)hv.matrix.copy(mul(c.F,T(0,0,.03),M4().makeScale(c.w*1.12,c.h*1.12,1)))},
    dispose(){gone=true;group.traverse(o=>{if(o.isMesh){o.geometry.dispose();(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose())}});kit.skel.dispose();owned.forEach(t=>t.dispose())}};
  update(0);first=true;return group}
