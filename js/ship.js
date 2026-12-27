// Ships and the engine bench. All geometry is procedural.
// Almost everything mechanical shares one "uber" material: each vertex carries its own colour,
// metalness, roughness and glow source, so a whole ship of pipes, tanks and copper is one draw call.
import * as THREE from 'three';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';
import {SLOTS} from './catalog.js';
import {tex} from './assets.js';

export const PATTERNS=['Plain','Centre band','Twin stripes','Split nose','Hazard ends','Dazzle','Speed fade','Panels','Chevrons','Ring bands'];
export const DECALS=['None','Number','Number and name','Orbit mark','Star field','Kill the drift bar'];

const TAU=Math.PI*2,PI=Math.PI,HP=PI/2,{sin,cos,abs,max,min,hypot,pow,sqrt,ceil,floor}=Math;
const V=(x,y,z)=>new THREE.Vector3(x,y,z),lerp=(a,b,t)=>a+(b-a)*t,clamp=(x,a,b)=>min(b,max(a,x));
const smooth=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
const rng=s=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296};
const optOf=(spec,slot)=>{const s=SLOTS.find(q=>q.id===slot);return s.options.find(o=>o.id===spec.parts?.[slot])||s.options[0]};
let Q=1;                                   // segment multiplier while building (1 full, .4 for lod 1)
const seg=(n,lo=5)=>max(lo,Math.round(n*Q));

// ---------------------------------------------------------------- surface presets: colour, metal, rough
const P=(c,m,r,h=0,s=0)=>({c,m,r,h,s});    // h glow amount, s glow source: 1 radiator heat 2 throttle 3 constant 4 blink 5 shield
const K={steel:P('#b4b7bb',1,.3),dsteel:P('#5b5f65',1,.42),gun:P('#33363b',1,.45),ti:P('#8f8a83',1,.36),cu:P('#c8734a',1,.3),brass:P('#c4a05a',1,.3),
  gold:P('#e0ae4c',1,.24),black:P('#141619',0,.5),rubber:P('#0c0d0f',0,.85),white:P('#d4d5d2',0,.55),grey:P('#7c8085',0,.6),graph:P('#1d1f22',.3,.55),
  orange:P('#b8501a',0,.55),blue:P('#1f4e86',0,.4),red:P('#8e1f18',0,.5),green:P('#2f6a4c',0,.5),yellow:P('#c89a1c',0,.5),nickel:P('#a79f8e',1,.34),
  tung:P('#4a4b50',1,.34),cut:P('#a8321f',0,.45),foam:P('#c08a4a',0,.95),frost:P('#e9f1f6',0,.35)};
const glow=(c,h=4,s=3)=>P(c,0,.4,h,s),tint=(p,o)=>({...p,...o});

// ---------------------------------------------------------------- geometry kit (long axis is Z)
function raw(pos,nor,uv){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g}
// Lathe with automatic hard edges. Profile is [r,z]; walk +z on the outside so normals face out.
function lathe(pr,n=32,a0=0,a1=TAU){n=max(3,Math.round(seg(n)*(a1-a0)/TAU));const p=[],q=[],u=[],m=pr.length,sn=[];
  for(let i=0;i<m-1;i++){const dr=pr[i+1][0]-pr[i][0],dz=pr[i+1][1]-pr[i][1],l=hypot(dr,dz)||1;sn.push([dz/l,-dr/l,l])}
  let acc=0;const nn=(i,j)=>{const a=sn[i],b=sn[j];if(!b||b[2]<1e-6||a[0]*b[0]+a[1]*b[1]<.8)return a;const x=a[0]+b[0],y=a[1]+b[1],l=hypot(x,y);return[x/l,y/l]};
  for(let i=0;i<m-1;i++){const A=pr[i],B=pr[i+1],na=nn(i,i-1),nb=nn(i,i+1),l=sn[i][2];if(l<1e-6)continue;const R=max(A[0],B[0]);
    for(let j=0;j<n;j++){const t=[a0+(a1-a0)*j/n,a0+(a1-a0)*(j+1)/n];
      const put=(e,k)=>{const S=e?B:A,N=e?nb:na,c=cos(t[k]),s=sin(t[k]);p.push(S[0]*c,S[0]*s,S[1]);q.push(N[0]*c,N[0]*s,N[1]);u.push(t[k]*R,acc+e*l)};
      if(A[0]>1e-5){put(0,0);put(0,1);put(1,0)}if(B[0]>1e-5){put(0,1);put(1,1);put(1,0)}}
    acc+=l}
  return raw(p,q,u)}
// Flat section face of a closed profile at angle a. dir -1 looks back along the sweep.
function face(pr,a,dir){const pts=pr.map(p=>new THREE.Vector2(p[0],p[1]));const cl=pts.length>2&&pts[0].distanceTo(pts[pts.length-1])<1e-5?pts.slice(0,-1):pts;const tr=THREE.ShapeUtils.triangulateShape(cl,[]),p=[],q=[],u=[],c=cos(a),s=sin(a);
  for(const t of tr){const A=cl[t[0]],B=cl[t[1]],C=cl[t[2]],w=(B.x-A.x)*(C.y-A.y)-(B.y-A.y)*(C.x-A.x);// r x z = -theta
    const o=(w>0)===(dir<0)?[A,B,C]:[A,C,B];for(const e of o){p.push(e.x*c,e.x*s,e.y);q.push(-s*dir,c*dir,0);u.push(e.x,e.y)}}
  return raw(p,q,u)}
const tube=(ro,ri,z0,z1,b=.02)=>[[ri,z0],[ro-b,z0],[ro,z0+b],[ro,z1-b],[ro-b,z1],[ri,z1],[ri,z0]];    // closed, chamfered
const disc=(r,z0,z1,b=.02)=>[[0,z0],[r-b,z0],[r,z0+b],[r,z1-b],[r-b,z1],[0,z1]];
const domed=(r,z0,z1,k=.55,n=7)=>{const o=[];for(let i=0;i<=n;i++){const a=i/n*HP;o.push([r*sin(a),z0+r*k*(1-cos(a))])}for(let i=0;i<=n;i++){const a=i/n*HP;o.push([max(0,r*cos(a)),z1-r*k*(1-sin(a))])}return o};
const ball=(r,n=12)=>{const o=[];const k=seg(n,5);for(let i=0;i<=k;i++){const a=i/k*PI;o.push([max(0,r*sin(a)),-r*cos(a)])}return o};
const sph=(r,n=14)=>lathe(ball(r,n*.7),n);
const cyl=(r,l,n=12,b=0)=>lathe(b?disc(r,-l/2,l/2,b):[[0,-l/2],[r,-l/2],[r,l/2],[0,l/2]],n);
const cone=(r0,r1,l,n=12)=>lathe([[0,-l/2],[r0,-l/2],[r1,l/2],[0,l/2]],n);
const torus=(R,r,n=36,k=8,a0=0,a1=TAU)=>{const o=[];k=seg(k,4);for(let i=0;i<=k;i++){const a=-HP+i/k*TAU;o.push([R+r*cos(a),r*sin(a)])}return lathe(o,n,a0,a1)};
const at=(g,x=0,y=0,z=0)=>g.translate(x,y,z),rx=(g,a)=>g.rotateX(a),ry=(g,a)=>g.rotateY(a),rz=(g,a)=>g.rotateZ(a);
// Chamfered block. At low detail it is a plain box.
function block(x,y,z,b=.03){if(Q<1||b<=0)return new THREE.BoxGeometry(x,y,z);b=min(b,x*.3,y*.3,z*.3);
  const p=[],q=[],u=[],h=[x/2,y/2,z/2],poly=(vs)=>{const A=V(...vs[0]),N=V(...vs[1]).sub(A).cross(V(...vs[2]).sub(A)).normalize();const c=vs.reduce((s,v)=>s.add(V(...v)),V(0,0,0));if(N.dot(c)<0){vs=vs.slice().reverse();N.negate()}
    const ax=abs(N.x)>.6?[2,1]:abs(N.y)>.6?[0,2]:[0,1];for(let i=1;i<vs.length-1;i++)for(const v of [vs[0],vs[i],vs[i+1]]){p.push(...v);q.push(N.x,N.y,N.z);u.push(v[ax[0]],v[ax[1]])}};
  for(let a=0;a<3;a++){const i=(a+1)%3,j=(a+2)%3;for(const s of [-1,1]){const f=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([m,n])=>{const v=[0,0,0];v[a]=s*h[a];v[i]=m*(h[i]-b);v[j]=n*(h[j]-b);return v});poly(f);
    for(const t of [-1,1]){const mk=(e,k)=>{const v=[0,0,0];v[a]=e?s*h[a]:s*(h[a]-b);v[i]=e?t*(h[i]-b):t*h[i];v[j]=k*(h[j]-b);return v};poly([mk(1,-1),mk(1,1),mk(0,1),mk(0,-1)])}}}
  for(const a of [-1,1])for(const c of [-1,1])for(const d of [-1,1])poly([[a*h[0],c*(h[1]-b),d*(h[2]-b)],[a*(h[0]-b),c*h[1],d*(h[2]-b)],[a*(h[0]-b),c*(h[1]-b),d*h[2]]]);
  return raw(p,q,u)}
// Swept pipe through points with rounded corners.
function pipe(pts,r,n=8,bend=.18,closed=false){pts=pts.map(p=>p.isVector3?p:V(...p));let path=[];const k=Q<1?1:4;
  if(bend>0&&pts.length>2&&!closed){path.push(pts[0]);for(let i=1;i<pts.length-1;i++){const a=pts[i-1],b=pts[i],c=pts[i+1],d1=a.clone().sub(b),d2=c.clone().sub(b),l=min(bend,d1.length()*.48,d2.length()*.48);const s=b.clone().addScaledVector(d1.normalize(),l),e=b.clone().addScaledVector(d2.normalize(),l);
      for(let j=0;j<=k;j++){const t=j/k;path.push(s.clone().multiplyScalar((1-t)*(1-t)).addScaledVector(b,2*t*(1-t)).addScaledVector(e,t*t))}}path.push(pts[pts.length-1])}else path=pts;
  n=seg(n,4);const p=[],q=[],u=[],rings=[];let N=null,L=0;
  for(let i=0;i<path.length;i++){const T=path[min(i+1,path.length-1)].clone().sub(path[max(i-1,0)]).normalize();if(!N){N=abs(T.y)<.9?V(0,1,0):V(1,0,0)}N=N.clone().addScaledVector(T,-N.dot(T)).normalize();const B=T.clone().cross(N),R=typeof r==='function'?r(i/(path.length-1)):r;if(i)L+=path[i].distanceTo(path[i-1]);
    const ring=[];for(let j=0;j<=n;j++){const a=j/n*TAU,d=N.clone().multiplyScalar(cos(a)).addScaledVector(B,sin(a));ring.push([path[i].clone().addScaledVector(d,R),d,a*R,L])}rings.push(ring)}
  const put=e=>{p.push(e[0].x,e[0].y,e[0].z);q.push(e[1].x,e[1].y,e[1].z);u.push(e[2],e[3])};
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<n;j++){const a=rings[i][j],b=rings[i][j+1],c=rings[i+1][j],d=rings[i+1][j+1];put(a);put(b);put(c);put(b);put(d);put(c)}
  return raw(p,q,u)}
const strut=(a,b,r,n=6)=>pipe([a,b],r,n,0);
const helix=(R,r,z0,z1,turns,n=6,per=18)=>{const o=[],m=ceil(turns*seg(per,8));for(let i=0;i<=m;i++){const a=i/m*turns*TAU;o.push(V(cos(a)*R,sin(a)*R,lerp(z0,z1,i/m)))}return pipe(o,r,n,0)};
// Parametric patch. f(s,t) -> Vector3. Normal is ds x dt times flip.
function patch(f,ss,ts,{flip=1,uv=null,uv1=null,keep=null}={}){const p=[],q=[],u=[],w=[],e=1e-3,G=ss.map(s=>ts.map(t=>{const N=f(s+e,t).sub(f(s-e,t)).cross(f(s,t+e).sub(f(s,t-e))).normalize().multiplyScalar(flip);const X=f(s,t);return[X,N,uv?uv(s,t,X):[s,t],uv1?uv1(s,t,X):[0,0]]}));
  const put=a=>{p.push(a[0].x,a[0].y,a[0].z);q.push(a[1].x,a[1].y,a[1].z);u.push(...a[2]);w.push(...a[3])};
  for(let i=0;i<ss.length-1;i++)for(let j=0;j<ts.length-1;j++){if(keep&&!keep((ss[i]+ss[i+1])/2,(ts[j]+ts[j+1])/2))continue;const a=G[i][j],b=G[i+1][j],c=G[i][j+1],d=G[i+1][j+1];
    for(const x of flip>0?[a,b,c,b,d,c]:[a,c,b,b,c,d])put(x)}
  const g=raw(p,q,u);g.setAttribute('uv1',new THREE.Float32BufferAttribute(w,2));return g}
const span=(a,b,n)=>Array.from({length:n+1},(_,i)=>a+(b-a)*i/n);
const cuts=(a,b,n,marks)=>[...new Set([...span(a,b,n).filter(x=>!marks.some(m=>abs(m-x)<(b-a)/n*.45)),...marks])].sort((x,y)=>x-y);
// Plate cut from an outline in (x,z), thickness along y.
function plate(pts,th,holes=[]){const s=new THREE.Shape(pts.map(p=>new THREE.Vector2(p[0],p[1])));for(const h of holes){const o=new THREE.Path();o.absarc(h[0],h[1],h[2],0,TAU);s.holes.push(o)}
  const b=Q<1?0:min(.02,th*.3);return new THREE.ExtrudeGeometry(s,{depth:th-2*b,bevelEnabled:b>0,bevelSize:b,bevelThickness:b,bevelSegments:1,curveSegments:seg(14)}).translate(0,0,-th/2+b).rotateX(HP)}

// ---------------------------------------------------------------- geometry collector
class Bag{
  constructor(){this.b=new Map();this.ao=null}
  add(mat,g,p){if(g.index)g=g.toNonIndexed();const keep=mat==='paint'?['position','normal','uv','uv1']:['position','normal','uv'];for(const k of Object.keys(g.attributes))if(!keep.includes(k))g.deleteAttribute(k);
    if(mat!=='paint'&&mat!=='glass'){const n=g.attributes.position.count,c=new Float32Array(n*3),m=new Float32Array(n*4),C=new THREE.Color(),ps=g.attributes.position;p=p||K.steel;const f=typeof p==='function';if(!f)C.set(p.c);
      for(let i=0;i<n;i++){let e=p;if(f){e=p(ps.getX(i),ps.getY(i),ps.getZ(i));C.set(e.c)}const a=this.ao&&!e.h?this.ao(ps.getX(i),ps.getY(i),ps.getZ(i)):1;c[i*3]=C.r*a;c[i*3+1]=C.g*a;c[i*3+2]=C.b*a;m[i*4]=e.m;m[i*4+1]=e.r;m[i*4+2]=e.h;m[i*4+3]=e.s}
      g.setAttribute('color',new THREE.BufferAttribute(c,3));g.setAttribute('mr',new THREE.BufferAttribute(m,4))}
    if(!this.b.has(mat))this.b.set(mat,[]);this.b.get(mat).push(g);return this}
  u(p,...gs){for(const g of gs)this.add('uber',g,p);return this}
  // solid of revolution, optionally cut open with painted section faces as on a museum engine
  solid(mat,p,pr,n,cut,cutP=K.cut){if(!cut)return this.add(mat,lathe(pr,n),p);this.add(mat,lathe(pr,n,cut[0],cut[1]),p);this.add('uber',face(pr,cut[0],-1),cutP);this.add('uber',face(pr,cut[1],1),cutP);return this}
  bolts(p,R,n,z,s=.03,h=.03,a0=0){if(Q<1)return this;for(let i=0;i<n;i++){const a=a0+i/n*TAU;this.u(p,at(lathe([[s,-h/2],[s,h/2],[0,h/2]],6),cos(a)*R,sin(a)*R,z))}return this}
  flange(p,r,z,w=.06,n=16){this.u(p,at(lathe(tube(r,r*.6,-w/2,w/2,.012),36),0,0,z));this.bolts(K.dsteel,r*.92,n,z+w/2+.008,.022,.022);this.bolts(K.dsteel,r*.92,n,z-w/2-.004,.022,.022);return this}
  // run fn into this bag with every new piece transformed by a matrix
  put(M,fn){const o=new Bag();o.ao=this.ao?(x,y,z)=>{const v=V(x,y,z).applyMatrix4(M);return this.ao(v.x,v.y,v.z)}:null;fn(o);for(const [k,l] of o.b){if(!this.b.has(k))this.b.set(k,[]);for(const g of l){g.applyMatrix4(M);this.b.get(k).push(g)}}return this}
  build(G,mats,own,tag){for(const [k,l] of this.b){const g=mergeGeometries(l),m=new THREE.Mesh(g,mats(k));m.castShadow=k!=='glass';m.receiveShadow=k!=='glass';if(k==='glass')m.renderOrder=2;if(tag)m.userData.slot=tag;own.push(g);G.add(m)}}
}
const M4=(x=0,y=0,z=0,a=0,b=0,c=0,s=1)=>new THREE.Matrix4().compose(V(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(a,b,c)),V(s,s,s));

// ---------------------------------------------------------------- materials
const GL_FN=`uniform vec4 uE;uniform float uShd,uScorch,uDim;uniform vec3 uHi;varying vec3 vP;
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 bb(float h){h=clamp(h,0.,1.5);return vec3(1.,.05+.33*h,.008+.07*h*h)*pow(h,2.4)*2.6;}
float scorch(vec3 p){float n=n3(p*1.1)*.6+n3(p*3.7)*.28+n3(p*11.)*.12;return uScorch<=0.?0.:smoothstep(.74-.34*uScorch,.80-.26*uScorch,n);}
`;
function patchMat(m,U,uber){m.onBeforeCompile=s=>{Object.assign(s.uniforms,U);
  s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>\nvarying vec3 vP;${uber?'attribute vec4 mr;varying vec4 vMR;':''}`).replace('#include <begin_vertex>',`#include <begin_vertex>\nvP=position;${uber?'vMR=mr;':''}`);
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\n${GL_FN}${uber?'varying vec4 vMR;':''}`)
   .replace('#include <color_fragment>',`#include <color_fragment>\nfloat sc=scorch(vP);diffuseColor.rgb*=mix(1.,.05,sc)*uDim;`)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>\n${uber?'roughnessFactor=clamp(vMR.y*(.72+.56*roughnessFactor),.05,1.);':''}roughnessFactor=mix(roughnessFactor,.95,sc);`)
   .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>\n${uber?'metalnessFactor=vMR.x;':''}metalnessFactor*=1.-sc*.8;`)
   .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\n${uber?`if(vMR.z>0.){float k=vMR.w;
      if(k<1.5)totalEmissiveRadiance+=bb(uE.x*vMR.z);else if(k<2.5)totalEmissiveRadiance+=bb(uE.y*vMR.z);else totalEmissiveRadiance+=vColor*vMR.z*(k<3.5?1.:k<4.5?uE.w:uShd);}`:''}
     totalEmissiveRadiance+=vec3(1.4,.3,.05)*smoothstep(.0,.5,sc)*smoothstep(1.,.5,sc)*max(0.,uScorch-.45);
     totalEmissiveRadiance+=uHi*(.12+.88*pow(1.-abs(normalize(vNormal).z),2.));`)};
  m.customProgramCacheKey=()=>'ship'+(uber?'U':'P');return m}
const detail=(own,n,s,ch=0)=>{const t=tex(n);if(!t)return null;const c=t.clone();c.repeat.set(s,s);c.channel=ch;own.push(c);return c};
const uniforms=()=>({uE:{value:new THREE.Vector4(0,0,1,0)},uShd:{value:1},uScorch:{value:0},uDim:{value:1},uHi:{value:new THREE.Color(0,0,0)}});
// Skin choice as an uber preset, a colour, and texture behaviour.
const SKIN={al_skin:{c:'#c3c7cb',n:'hull_n',k:.4,s:.4},ti_skin:{c:'#8b8792',n:'hull_n',k:.4,s:.4,ti:1},inconel:{c:'#8a7d6c',n:'deck_n',k:.6,s:.45},cc_skin:{c:'#26272a',n:'tps_n',k:.9,s:.8},sio2:{c:'#d9d8d2',n:'tps_n',k:.9,s:.8}};
function tiColour(x,y,z){const t=.5+.5*sin(z*2.3+sin(x*1.7+y*2.1)*.9),A=[[.55,.54,.56],[.72,.58,.34],[.46,.34,.55],[.24,.38,.66],[.5,.55,.6]],k=t*3.99,i=floor(k),f=k-i,a=A[i],b=A[min(4,i+1)];return'#'+new THREE.Color().setRGB(lerp(a[0],b[0],f),lerp(a[1],b[1],f),lerp(a[2],b[2],f),THREE.SRGBColorSpace).getHexString()}
function materials(spec,U,own,lod,canvas){const made={},skin=optOf(spec,'skin'),sk=SKIN[skin.id]||SKIN.al_skin,pt=optOf(spec,'paint'),L=pt.look;
  return k=>{if(made[k])return made[k];let m;
    if(k==='uber'){m=new THREE.MeshStandardMaterial({vertexColors:true,metalness:1,roughness:1});if(!lod)m.roughnessMap=detail(own,'hull_d',.9);patchMat(m,U,true)}
    else if(k==='foil'){m=new THREE.MeshStandardMaterial({vertexColors:true,metalness:1,roughness:1,normalMap:detail(own,'foil_n',.75),normalScale:new THREE.Vector2(.42,.42)});patchMat(m,U,true)}
    else if(k==='carbon'){m=new THREE.MeshPhysicalMaterial({vertexColors:true,map:detail(own,'carbon_a',1.6),normalMap:detail(own,'carbon_n',1.6),normalScale:new THREE.Vector2(.3,.3),roughness:1,clearcoat:.7,clearcoatRoughness:.18});m.color.setScalar(3.2);patchMat(m,U,true)}
    else if(k==='skin'){m=new THREE.MeshStandardMaterial({vertexColors:true,metalness:1,roughness:1,normalMap:detail(own,sk.n,sk.s),normalScale:new THREE.Vector2(sk.k,sk.k),roughnessMap:detail(own,sk.n==='tps_n'?'tps_a':'hull_d',sk.s)});patchMat(m,U,true)}
    else if(k==='glass')m=new THREE.MeshPhysicalMaterial({color:'#070c10',metalness:0,roughness:.04,transparent:true,opacity:.42,envMapIntensity:2.2,specularIntensity:1,ior:1.9,depthWrite:false});
    else if(k==='paint'){const bare=pt.id==='bare',l=bare?skin.look:L;m=new THREE.MeshPhysicalMaterial({metalness:l.metal,roughness:l.rough,map:canvas,clearcoat:l.coat,clearcoatRoughness:.05});
      if(!lod){const n=pt.id==='gold'?'foil_n':bare?sk.n:'hull_n';m.normalMap=detail(own,n,pt.id==='gold'?.5:bare?sk.s:.4,1);const q=pt.id==='gold'?.22:pt.id==='ceramic'?.75:pt.id==='gloss'?.28:.45;m.normalScale.set(q,q);m.roughnessMap=detail(own,'hull_d',.5,1);m.roughness=min(1,l.rough*1.7)}patchMat(m,U,false)}
    own.push(m);return made[k]=m}}

// ---------------------------------------------------------------- livery
const lum=h=>{const n=parseInt(h.slice(1),16);return((n>>16&255)*.3+(n>>8&255)*.59+(n&255)*.11)};
const mix=(a,b,t)=>'#'+new THREE.Color(a).lerp(new THREE.Color(b),t).getHexString();
const FAMILY={white:'#dfe1e0',black:'#1b1d21',warm:'#b5371f',cool:'#21507c',custom:'#8d9298'};
function paintOf(spec){const f=FAMILY[spec.parts?.colour]||FAMILY.white;return{hull:f,accent:'#c8452a',trim:'#1b1e22',glow:'#7fd0ff',cabin:'#3a3d42',thread:'#c8452a',...(spec.paint||{})}}
// Atlas: left half is the cabin unrolled (nose at the top), right half holds the two side fairings.
function livery(spec,W){const c=document.createElement('canvas');c.width=W;c.height=W/2;const g=c.getContext('2d'),S=W/2048;g.scale(S,S);
  const pc=paintOf(spec),pt=optOf(spec,'paint').id,sk=SKIN[optOf(spec,'skin').id];let base=pc.hull,acc=pc.accent,trim=pc.trim;
  if(pt==='bare')base=sk.c;if(pt==='gold')base=mix('#e2ac45',pc.hull,.12);if(pt==='ceramic')base=mix(base,'#ffffff',.25);if(pt==='matte'){base=mix(base,'#000000',.45);acc=mix(acc,'#000000',.3)}
  g.fillStyle=base;g.fillRect(0,0,2048,1024);
  const pat=spec.pattern|0,R=rng(77);
  // Patterns are drawn in ship terms: x from tail (0) to nose (L), y across the surface (0..H). t0,t1: place on the whole ship.
  const draw=(L,H,t0,t1,cabin)=>{const mid=H/2,T=t=>(t-t0)/(t1-t0)*L;g.fillStyle=acc;
    if(pat===1){const w=cabin?.085:.2;g.fillRect(0,mid-H*w,L,H*w*2);g.fillStyle=trim;for(const s of [-1,1])g.fillRect(0,mid+s*H*w*1.12-(s<0?H*.022:0),L,H*.022)}
    if(pat===2){const w=cabin?.032:.085,o=cabin?.03:.08;for(const s of [-1,1])g.fillRect(0,mid+(s<0?-H*(o+w):H*o),L,H*w)}
    if(pat===3){const x=cabin?L*.5:L*.72,k=cabin?.0:.28;g.beginPath();if(cabin){g.moveTo(L,0);g.lineTo(x,0);g.lineTo(x*.72,mid*.5);g.lineTo(x*1.1,mid);g.lineTo(x*.72,mid*1.5);g.lineTo(x,H);g.lineTo(L,H)}else{g.moveTo(L*.5,0);g.lineTo(L,0);g.lineTo(L,H);g.lineTo(L*.78,H)}g.fill();g.fillStyle=trim;if(!cabin){g.beginPath();g.moveTo(L*.44,0);g.lineTo(L*.48,0);g.lineTo(L*.76,H);g.lineTo(L*.72,H);g.fill()}}
    if(pat===4)for(const [a,b] of cabin?[[0,L*.13]]:[[0,L*.13],[L*.87,L]]){g.save();g.beginPath();g.rect(a,0,b-a,H);g.clip();g.fillStyle=trim;g.fillRect(a,0,b-a,H);g.fillStyle=acc;for(let y=-H;y<H*2;y+=64){g.beginPath();g.moveTo(a,y);g.lineTo(a,y+32);g.lineTo(b,y+32+(b-a));g.lineTo(b,y+(b-a));g.fill()}g.restore()}
    if(pat===5)for(let i=0;i<(cabin?26:15);i++){g.fillStyle=[acc,trim,mix(base,trim,.45)][i%3];const x=R()*L,y=R()*H,a=R()*PI,w=30+R()*90,l=120+R()*260;g.save();g.translate(x,y);g.rotate(a);g.beginPath();g.moveTo(-l,-w*.2);g.lineTo(l,-w);g.lineTo(l*.8,w*.3);g.lineTo(-l,w*.4);g.fill();g.restore()}
    if(pat===6)for(let y=0;y<H;y+=9){const x=T(.62)*(.35+R()*.75)+(cabin?L*.25:0);g.globalAlpha=.94;g.fillRect(0,y,max(0,x),7.5);if(R()>.55)g.fillRect(x+12,y,18+R()*60,7.5);g.globalAlpha=1}
    if(pat===7){const nx=cabin?6:8,ny=cabin?12:4;for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){const r=R();if(r<.42)continue;g.fillStyle=r>.8?acc:r>.62?trim:mix(base,acc,.25);const w=L/nx,h=H/ny;g.fillRect(i*w+3,j*h+3,w-6,h-6)}}
    if(pat===8)for(let k=0;k<(cabin?3:5);k++){const x=L*(.1+k*(cabin?.2:.19)),w=L*.07,d=cabin?L*.15:H*.36,N=cabin?4:1,h=H/N;for(let i=0;i<N;i++){g.beginPath();g.moveTo(x,i*h);g.lineTo(x+w,i*h);g.lineTo(x+w+d,(i+.5)*h);g.lineTo(x+w,(i+1)*h);g.lineTo(x,(i+1)*h);g.lineTo(x+d,(i+.5)*h);g.fill()}}
    if(pat===9)for(const [a,b,q] of cabin?[[.03,.13,0],[.15,.17,1],[.86,.97,0]]:[[.04,.12,0],[.14,.16,1],[.8,.92,0],[.76,.78,1]]){g.fillStyle=q?trim:acc;g.fillRect(a*L,0,(b-a)*L,H)}};
  const region=(x,y,w,h,fn)=>{g.save();g.beginPath();g.rect(x,y,w,h);g.clip();fn();g.restore()};
  region(0,0,1024,1024,()=>{g.translate(0,1024);g.rotate(-HP);draw(1024,1024,.62,1,true)});
  region(1024,0,1024,512,()=>{g.translate(1024,0);draw(1024,512,0,.62,false)});
  region(1024,512,1024,512,()=>{g.translate(2048,512);g.scale(-1,1);draw(1024,512,0,.62,false)});
  // panel joints, fasteners and small service stencils
  const ink=lum(base)>115?'#101214':'#eceae4',soft=lum(base)>70?'rgba(12,13,15,.55)':'rgba(255,255,255,.14)';g.strokeStyle=soft;g.lineWidth=1.6;
  const dots=(x0,y0,x1,y1)=>{const l=hypot(x1-x0,y1-y0),n=floor(l/15);g.fillStyle=soft;for(let i=1;i<n;i++)g.fillRect(x0+(x1-x0)*i/n-.9,y0+(y1-y0)*i/n-.9,1.8,1.8)};
  for(const y0 of [0,512]){for(const x of [1024+150,1024+410,1024+660,1024+880]){g.beginPath();g.moveTo(x,y0);g.lineTo(x,y0+512);g.stroke();dots(x+7,y0,x+7,y0+512);dots(x-7,y0,x-7,y0+512)}for(const y of [120,392]){g.beginPath();g.moveTo(1024,y0+y);g.lineTo(2048,y0+y);g.stroke();dots(1024,y0+y+7,2048,y0+y+7)}
    for(const [x,y] of [[1024+200,430],[1024+700,40]]){g.strokeRect(x,y0+y,96,48);for(const a of [6,90])for(const b of [6,42])g.fillRect(x+a-1.5,y0+y+b-1.5,3,3)}}
  g.textBaseline='middle';g.fillStyle=ink;g.globalAlpha=.8;const F=(w,s)=>`${w} ${s}px "Saira Condensed","Arial Narrow",sans-serif`;g.font=F(600,15);g.textAlign='left';
  for(const y0 of [0,512]){g.fillText('LOX VENT  KEEP CLEAR',1024+202,y0+494);g.fillText('HOIST POINT 4 kN',1024+702,y0+103);g.fillText('TANK ACCESS 2B',1024+430,y0+20)}g.globalAlpha=1;
  // main markings on both fairings, reading the right way round on each side
  const dc=spec.decal|0,name=String(spec.name||'').toUpperCase().slice(0,18),num=String(spec.num??'').slice(0,3);
  for(const y0 of [0,512]){const cx=1024+512,cy=y0+256;g.save();g.translate(cx,cy);g.textAlign='center';const plain=()=>{if([1,2,5,7,8].includes(pat)){g.fillStyle=base;g.beginPath();const w=dc===2?300:dc===5?330:170;g.moveTo(-w,-118);g.lineTo(w-34,-118);g.lineTo(w,-84);g.lineTo(w,118);g.lineTo(-w+34,118);g.lineTo(-w,84);g.fill()}g.fillStyle=ink};
    if(dc===1){plain();g.font=F(800,250);g.fillText(num,0,14)}
    if(dc===2){plain();g.font=F(800,200);g.textAlign='right';g.fillText(num,-62,12);g.fillStyle=acc;g.fillRect(-46,-76,7,152);g.fillStyle=ink;g.textAlign='left';g.font=F(700,64);const w=name.split(' ');if(w.length>1){g.fillText(w[0],-22,-32,300);g.fillText(w.slice(1).join(' '),-22,36,300)}else g.fillText(name,-22,4,300)}
    if(dc===3){g.strokeStyle=ink;g.lineWidth=9;for(const [a,b,r] of [[190,62,-.35],[190,62,.35]]){g.beginPath();g.ellipse(0,0,a,b,r,0,TAU);g.stroke()}g.fillStyle=base;g.beginPath();g.arc(0,0,64,0,TAU);g.fill();g.fillStyle=acc;g.beginPath();g.arc(0,0,52,0,TAU);g.fill();g.fillStyle=ink;g.beginPath();g.arc(166,-82,17,0,TAU);g.fill()}
    if(dc===4){const q=rng(5);g.fillStyle=ink;for(let i=0;i<120;i++){const x=(q()-.5)*980,y=(q()-.5)*440,s=1.5+pow(q(),5)*15;g.beginPath();for(let k=0;k<8;k++){const a=k*PI/4,r=k%2?s*.28:s;g.lineTo(x+cos(a)*r,y+sin(a)*r)}g.fill()}}
    if(dc===5){plain();g.fillStyle=trim;g.fillRect(-310,-56,620,112);g.fillStyle=acc;g.fillRect(-310,62,620,10);g.fillStyle=lum(trim)>115?'#101214':'#eceae4';g.font=F(800,84);g.fillText('KILL THE DRIFT',0,6,580)}
    g.restore()}
  if(dc===1||dc===2){g.fillStyle=ink;g.font=F(800,82);g.textAlign='center';for(const [x,r] of [[770,-HP],[254,HP]]){g.save();g.translate(x,600);g.rotate(r);g.scale(1,1);g.restore()}}
  // wear: soot from aft, streaks along the hull, chips down to metal
  const w=clamp(spec.wear??0,0,1),q=rng(41);if(w>0){
    const soot=(x0,y0,x1,y1)=>{const G=g.createLinearGradient(x0,y0,x1,y1);G.addColorStop(0,`rgba(18,15,13,${.7*w})`);G.addColorStop(1,'rgba(18,15,13,0)');g.fillStyle=G};
    soot(0,1024,0,700);g.fillRect(0,700,1024,324);soot(1024,0,1500,0);g.fillRect(1024,0,476,512);soot(2048,0,1572,0);g.fillRect(1572,512,476,512);
    for(let i=0;i<420*w;i++){const l=40+q()*200,k=(.05+.2*q())*w;g.fillStyle=`rgba(26,20,16,${k})`;if(i%2)g.fillRect(q()*1024,q()*1024,1.5+q()*5,l);else g.fillRect(1024+q()*1024,q()*1024,l,1.5+q()*4)}
    g.fillStyle=pt==='bare'?'#55585c':sk.c;for(let i=0;i<900*w;i++){const s=.8+pow(q(),4)*8,x=q()*2048,y=q()*1024;g.globalAlpha=.85;g.beginPath();for(let k=0;k<5;k++)g.lineTo(x+(q()-.5)*s*2,y+(q()-.5)*s*2);g.fill()}g.globalAlpha=1}
  const T=new THREE.CanvasTexture(c);T.colorSpace=THREE.SRGBColorSpace;T.anisotropy=8;return T}

// ---------------------------------------------------------------- plumes
const PLUME_VS=`varying vec3 vN,vV;varying float vz;uniform float len,thr,time,flare;
void main(){vz=position.z;vec3 p=position;p.xy*=(1.+.04*sin(time*47.+vz*9.)*thr)*(1.+flare*vz);p.z*=-len;vec4 mv=modelViewMatrix*vec4(p,1.);vN=normalize(normalMatrix*vec3(normal.xy+vec2(1e-4),normal.z*.1));vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`;
const PLUME_FS=`varying vec3 vN,vV;varying float vz;uniform float thr,time,boost,diamonds,gain;uniform vec3 c1,c2;
void main(){float f=abs(dot(normalize(vN),vV)),core=pow(max(f,1e-4),2.2),fade=(exp(-vz*3.6)*1.25)*clamp(1.-vz,0.,1.)*smoothstep(0.,.03,vz+.012);
 float d=pow(clamp(.5+.5*cos(vz*(46.-8.*boost)),.001,1.),3.)*exp(-vz*7.)*diamonds*.45,fl=.88+.12*sin(time*71.+vz*40.)*sin(time*43.);
 vec3 c=mix(c2,c1,clamp(core*(1.05-vz*1.6)+d*.9,0.,1.));gl_FragColor=vec4(c*(core*fade*fl+d*core*1.4)*(1.1+2.4*thr+2.6*boost)*thr*gain,1.);}`;
const EXHAUST={h2:['#e8ecff','#5a5cff'],ch4:['#dff0ff','#2f7dff'],nh3:['#ffe9f2','#d0509a'],water:['#eafcff','#38b8d8'],slush:['#eee6ff','#8a4cf0']};
function plume(noz,spec,own){const E=EXHAUST[optOf(spec,'propellant').id],G=paintOf(spec).glow,id=optOf(spec,'nozzle').id,gs=[];Q=1;
  for(const n of noz){const o=[],mag=id==='magnetic';for(let i=0;i<=14;i++){const t=i/14;o.push([max(.002,n.r*(mag?.35+.8*t:.84+.16*sin(min(1,t*5)*HP)-.98*pow(t,.85))),t])}gs.push(at(lathe(o,20),n.p[0],n.p[1],0))}
  const big=max(...noz.map(n=>n.r)),U={len:{value:4},thr:{value:0},time:{value:0},boost:{value:0},gain:{value:noz.length>3?.5:1},flare:{value:id==='magnetic'?.6:0},diamonds:{value:id==='magnetic'?0:id==='aerospike'?.3:.9},c1:{value:new THREE.Color(E[0])},c2:{value:new THREE.Color(E[1]).lerp(new THREE.Color(G),.3)}};
  const m=new THREE.ShaderMaterial({vertexShader:PLUME_VS,fragmentShader:PLUME_FS,uniforms:U,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}),g=mergeGeometries(gs),q=new THREE.Mesh(g,m);q.frustumCulled=false;q.renderOrder=5;own.push(g,m);
  q.userData.set=(thr,boost,t)=>{q.visible=thr>.005;U.thr.value=thr;U.boost.value=boost;U.time.value=t;U.len.value=(2.6+big*7.)*(.35+.75*thr+1.2*boost)};return q}

// ---------------------------------------------------------------- nozzles, shared by ship and bench. Throat plane z=0, exhaust to -z.
function nozzle(B,id,cut,rich){const bell=(r0,r1,L,th,wall,inner,pw=.6)=>{const n=max(6,seg(14)),o=[],f=t=>r0+(r1-r0)*pow(t,pw);
    const conv=[[r0*1.75,.42],[r0*1.7,.3],[r0*1.25,.12]];const outer=[],inn=[];for(let i=n;i>=0;i--){const t=i/n;outer.push([f(t)+th,-L*t])}for(const c of conv.slice().reverse())outer.push([c[0]+th,c[1]]);
    for(const c of conv)inn.push([c[0],c[1]]);for(let i=0;i<=n;i++){const t=i/n;inn.push([f(t),-L*t])}
    const A=cut||[0,TAU];B.add(wall[0],lathe(outer,48,...A),wall[1]);B.u((x,y,z)=>({...inner,h:clamp(1.15+z/L,.22,1.1),s:2}),lathe(inn,40,...A));
    const cl=[...outer,...inn,outer[0]];if(cut){B.u(K.cut,face(cl,cut[0],-1),face(cl,cut[1],1))}
    B.u(K.dsteel,lathe([[r1,-L],[r1+th*2,-L],[r1+th*2.4,-L+.04],[r1+th,-L+.09]],48,...A));return{f,L,th,A}};
  const inA=(a,A)=>!cut||((a-A[0]+TAU*2)%TAU)<=(A[1]-A[0]);
  const ribs=(b,n,p,w=.022,h=.018)=>{if(Q<1)return;const k=9;for(let i=0;i<n;i++){const a=i/n*TAU;if(!inA(a,b.A))continue;const pts=[];for(let j=0;j<=k;j++){const t=j/k;pts.push(V(cos(a)*(b.f(t)+b.th+h*.4),sin(a)*(b.f(t)+b.th+h*.4),-b.L*t))}B.u(p,pipe(pts,w*.6,4,0))}};
  const band=(b,t,p,r=.03)=>{B.u(p,at(torus(b.f(t)+b.th+r*.6,r,44,8,...b.A),0,0,-b.L*t))};
  const collar=(r,A)=>{B.solid('uber',K.steel,[[r,.36],[r+.2,.36],[r+.2,.46],[r,.46],[r,.36]],36,cut);if(!Q||Q<1)return;for(let i=0;i<18;i++){const a=i/18*TAU+.1;if(inA(a,A||[0,TAU]))B.u(K.dsteel,at(lathe([[.026,0],[.026,.04],[0,.04]],6),cos(a)*(r+.13),sin(a)*(r+.13),.46))}};
  if(id==='bell'){const b=bell(.26,.95,2.05,.045,['uber',K.ti],{c:'#5a5048',m:1,r:.5});ribs(b,rich?72:54,tint(K.ti,{c:'#77716a',r:.45}));for(const t of [.28,.5,.74])band(b,t,K.steel,.026);collar(.46,b.A);band(b,.94,tint(K.nickel,{r:.3}),.062);
    if(!cut||rich)for(const a of [2.2,3.7,5.2]){const c=cos(a),s=sin(a);B.u(K.steel,pipe([[c*1.05,s*1.05,-1.92],[c*1.12,s*1.12,-1.4],[c*.72,s*.72,-.1],[c*.58,s*.58,.38]],.042,8,.2))}return{r:.95,z:-2.05,n:[[0,0,.95]]}}
  if(id==='long_bell'){const b=bell(.26,1.16,2.95,.035,['carbon',P('#ffffff',.1,.5)],{c:'#1d1c1d',m:.3,r:.6},.56);collar(.46,b.A);for(const t of [.22,.36])band(b,t,K.ti,.045);for(const t of [.62,.82])band(b,t,tint(K.graph,{r:.35}),.02);
    B.solid('uber',K.ti,[[b.f(.16)+.035,-.6],[b.f(.16)+.11,-.56],[b.f(.12)+.11,-.42],[b.f(.12)+.035,-.4],[b.f(.16)+.035,-.6]],44,cut);return{r:1.16,z:-2.95,n:[[0,0,1.16]]}}
  if(id==='stub'){const b=bell(.3,.78,.86,.06,['uber',tint(K.ti,{c:'#7a6f66'})],{c:'#5a5048',m:1,r:.5},.7);collar(.5,b.A);ribs(b,28,K.dsteel,.04,.03);band(b,.55,K.cu,.045);band(b,.9,K.steel,.05);return{r:.78,z:-.86,n:[[0,0,.78]]}}
  if(id==='aerospike'){const A=cut||[0,TAU],o=[],n=14;for(let i=n;i>=0;i--){const t=i/n;o.push([.09+.6*pow(1-t,1.7),-1.55*t])}o.unshift([0,-1.55]);const cl=[...o,[.69,.3],[0,.3]];B.u((x,y,z)=>({c:'#6e5a4e',m:1,r:.4,h:clamp(.95+z*.35,.25,.9),s:2}),lathe(o,40,...A));B.solid('uber',K.gun,[[0,0],[.69,0],[.69,.3],[0,.3]],40,cut);
    if(cut)B.u(K.cut,face(cl,cut[0],-1),face(cl,cut[1],1));B.solid('uber',K.ti,[[.86,-.12],[1.0,-.12],[1.03,.02],[1.03,.3],[.9,.42],[.6,.46],[.6,.38],[.84,.28],[.86,-.12]],48,cut);
    const k=16;for(let i=0;i<k;i++){const a=(i+.5)/k*TAU;if(!inA(a,A))continue;const c=cos(a),s=sin(a);B.put(M4(c*.97,s*.97,.1,0,0,a),q=>{q.u(K.dsteel,block(.2,.2,.36,.03));q.u(K.cu,at(cyl(.05,.22,8),.12,0,.05));if(Q===1)q.u(K.steel,pipe([[.12,0,.16],[.12,0,.36],[-.2,0,.44]],.022,6,.08))});
      B.u(P('#5a5048',1,.5,1,2),at(cyl(.06,.04,8),c*.775,s*.775,.0))}
    return{r:1.0,z:-1.55,plz:-.2,n:Array.from({length:8},(_,i)=>[cos(i/8*TAU)*.76,sin(i/8*TAU)*.76,.2])}}
  // magnetic nozzle: open cage of growing superconducting rings
  const R=[[.42,-.15,.1],[.62,-.62,.105],[.88,-1.18,.115],[1.2,-1.82,.125]];collar(.42);const A=cut||[0,TAU];
  B.solid('uber',tint(K.tung,{h:.9,s:2}),[[.2,0],[.44,0],[.44,.38],[.3,.42],[.2,.42],[.2,0]],32,cut);
  R.forEach(([r,z,w],i)=>{B.solid('uber',K.steel,tube(r+w,r,z-w,z+w,.03),48,cut);B.u(tint(K.cu,{r:.35}),...[-.5,0,.5].map(k=>at(torus(r+w+.004,w*.16,48,5,...A),0,0,z+k*w)));B.u(glow('#6fb8ff',2.2,2),at(torus(r-.012,.014,40,5,...A),0,0,z))});
  for(let i=0;i<6;i++){const a=i/6*TAU+.26;if(!inA(a,A))continue;const c=cos(a),s=sin(a);B.u(K.ti,strut([c*.5,s*.5,.3],[c*.6,s*.6,-.15],.03),...R.slice(1).map((q,j)=>strut([c*(R[j][0]+.09),s*(R[j][0]+.09),R[j][1]],[c*(q[0]+.09),s*(q[0]+.09),q[1]],.03)));B.u(K.orange,...(Q<1?[]:[pipe([[c*.6-s*.08,s*.6+c*.08,-.1],[c*1-s*.08,s*1+c*.08,-1.1],[c*1.3-s*.08,s*1.3+c*.08,-1.75]],.014,5,.2)]))}
  return{r:1.2,z:-1.95,plz:-.3,n:[[0,0,.62]]}}

// ---------------------------------------------------------------- the ship
// Fore to aft: cabin, collar with field shield and debris bumper, tank bay with painted side fairings,
// radiator bay with power unit, shadow shield, reactor, engine.
const KEYS=[[4.35,.92,.9,0,2],[4.72,1.3,1.18,0,2.4],[5.45,1.5,1.34,0,2.8],[6.25,1.47,1.28,-.02,2.8],[6.98,1.3,.98,-.15,2.7],[7.5,1.02,.66,-.3,2.5],[7.72,.76,.47,-.36,2.3],[7.78,.52,.33,-.36,2.2]];
const KN=KEYS.length-1;
function cabinAt(th,k,off=0){k=clamp(k,-.02,KN+.02);const i=clamp(floor(k),0,KN-1),t=k-i,g=j=>KEYS[clamp(j,0,KN)],a=g(i-1),b=g(i),c=g(i+1),d=g(i+2),q=[];for(let n=0;n<5;n++)q.push(.5*(2*b[n]+(c[n]-a[n])*t+(2*a[n]-5*b[n]+4*c[n]-d[n])*t*t+(3*b[n]-a[n]-3*c[n]+d[n])*t*t*t));
  const s=sin(th),e=cos(th),r=pow(pow(abs(s)/(q[1]+off),q[4])+pow(abs(e)/(q[2]+off),q[4]),-1/q[4]);return V(r*s,r*e+q[3],q[0]+off*max(0,k-4)*.25)}

export function buildShip(spec,{lod=0}={}){
  Q=lod?.4:1;const hi=!lod,own=[],G=new THREE.Group(),B=new Bag(),N=new Bag(),U=uniforms(),pc=paintOf(spec),id=s=>optOf(spec,s).id;
  const skinO=optOf(spec,'skin'),SK=SKIN[skinO.id],skP=skinO.id==='ti_skin'?(x,y,z)=>({c:tiColour(x,y,z),m:1,r:.36}):P(SK.c,skinO.look.metal,skinO.look.rough);
  const matS=hi?'skin':'uber',matF=hi?'foil':'uber',matC=hi?'carbon':'uber',carP=hi?P('#ffffff',.1,.45):P('#1a1b1d',.2,.4);
  const trimP=P(pc.trim,.1,.45),accP=P(pc.accent,.05,.45),D=PI/180;
  // cheap baked occlusion: parts buried between the tanks receive less light
  B.ao=(x,y,z)=>z>4.3||z<-5.6?1:lerp(.3,1,smooth(.35,z>0?1.75:1.15,hypot(x,y)));
  // ---- cabin shell with real window openings
  const win=[];for(const [a,b] of [[-54,-20],[-17,17],[20,54]])win.push([a*D,b*D,3.22,4.72],[a*D,b*D,1.95,3.02]);for(const s of [-1,1])win.push(s>0?[63*D,86*D,2.45,3.5]:[-86*D,-63*D,2.45,3.5]);
  const inWin=(th,k)=>win.some(w=>th>w[0]&&th<w[1]&&k>w[2]&&k<w[3]),chin=(th)=>abs(th)>118*D;
  const mk=(i,j)=>[...new Set(win.flatMap(w=>[w[i],w[j]]))],ths=cuts(-PI,PI,hi?56:26,[...mk(0,1),-118*D,118*D]),ks=cuts(0,KN,hi?30:12,mk(2,3));
  const f0=(s,t)=>cabinAt(s,t);const cuv={flip:-1,uv:(s,t)=>[(s/TAU+.5)*.5,t/KN],uv1:(s,t,X)=>[s*1.35,X.z]};
  B.add('paint',patch(f0,ths,ks,{...cuv,keep:(s,t)=>!inWin(s,t)&&!chin(s)}));B.add(matS,patch(f0,ths,ks,{...cuv,uv:cuv.uv1,keep:s=>chin(s)}),skP);
  B.u(P('#24272b',0,.8),patch((s,t)=>cabinAt(s,t,-.07),cuts(-PI,PI,24,mk(0,1)),cuts(.2,KN-.4,12,mk(2,3)),{keep:(s,t)=>!inWin(s,t)}));
  for(const w of win){const [a,b,c,d]=w,ga=span(a,b,hi?6:2),gk=span(c,d,hi?6:2);B.add('glass',patch((s,t)=>cabinAt(s,t,-.035),ga,gk,{flip:-1}));
    const e=(s,t,o=.012)=>cabinAt(s,t,o),run=hi?6:2,L=[span(a,b,run).map(s=>e(s,c)),span(c,d,run).map(t=>e(b,t)),span(b,a,run).map(s=>e(s,d)),span(d,c,run).map(t=>e(a,t))];for(const q of L)B.u(K.gun,pipe(q,.036,6,0));
    if(hi){for(const q of L)for(let i=0;i<3;i++){const A=q[1+i*2]||q[q.length-1],C=q[2+i*2]||A;B.u(K.steel,at(sph(.016,6),(A.x+C.x)/2*1.012,(A.y+C.y)/2*1.012+.004,(A.z+C.z)/2+.004))}}}
  // brow light bar, chin runner, hatch, handrails, nose instrument face
  B.u(glow(pc.glow,3),pipe(span(-50*D,50*D,hi?14:5).map(s=>cabinAt(s,4.86,.012)),.014,5,0));
  B.u(K.gun,at(lathe([[0,-.05],[.0,-.05],[.5,-.05],[.5,.02],[.44,.05],[.3,.05],[.3,-.01],[0,-.01]].slice(1),32).scale(1,.64,1),0,-.36,7.8));
  B.u(tint(K.gold,{r:.18}),at(sph(.2,18).scale(1,1,.6),0,-.36,7.8));for(const s of [-1,1]){B.u(K.black,at(cyl(.075,.12,14,.02),s*.36,-.36,7.86));B.u(P('#0b1830',.6,.08),at(sph(.055,10).scale(1,1,.4),s*.36,-.36,7.92));B.u(glow('#fff3dd',5),at(cyl(.045,.03,10),s*.8,-.42,7.66))}
  if(hi){for(const s of [-1,1]){const a=s*101*D,rr=(k,o)=>cabinAt(a,k,o);B.u(K.gun,pipe([[a-.2*s,1.5],[a+.2*s,1.5],[a+.2*s,2.3],[a-.2*s,2.3],[a-.2*s,1.5]].map(([t,k])=>cabinAt(t,k,.01)),.022,6,.12));B.u(K.yellow,pipe([rr(1.35,0),rr(1.35,.1),rr(.75,.1),rr(.75,0)],.018,6,.05),pipe([cabinAt(s*58*D,1.2,0),cabinAt(s*58*D,1.2,.1),cabinAt(s*58*D,1.8,.1),cabinAt(s*58*D,1.8,0)],.016,6,.05))}
    for(const s of [-1,1]){const c=cabinAt(s*150*D,2.2,.05);B.u(K.dsteel,at(block(.3,.12,1.1,.04),c.x,c.y,c.z));for(let i=0;i<4;i++)B.u(K.black,at(block(.2,.05,.12,.015),c.x,c.y-.06,c.z-.4+i*.26))}
    // top antenna farm
    B.u(K.white,at(rx(lathe([[.02,-.02],[.2,.03],[.3,.1],[.29,.11],[.19,.05],[0,.0]],22),-.9),.0,1.62,4.75));B.u(K.steel,strut([0,1.2,4.7],[0,1.6,4.75],.025),strut([0,1.62,4.75],[0,1.78,4.95],.01));for(const s of [-1,1])B.u(K.gun,strut([s*.55,1.2,5.0],[s*.6,1.95,4.7],.009,5))}
  // seats and crew hinted through the glass
  B.u(P('#2a2d31',0,.7),at(block(2.1,.08,2.3,.02),0,-.72,6.0),at(rx(block(1.5,.5,.24,.06),-.5),0,-.32,7.0));B.u(glow(pc.glow,1.1),at(rx(block(1.2,.2,.02,0),-.5),0,-.08,6.93));B.u(glow('#ffcf9a',1.6),at(block(.9,.02,.05,0),0,.98,5.4));
  for(const [x,y,z] of [[0,-.1,6.15],[-.68,-.02,5.4],[.68,-.02,5.4]]){B.u(P(pc.cabin,0,.7),at(rx(block(.46,.78,.14,.05),-.2),x,y+.02,z-.2),at(block(.46,.14,.5,.04),x,y-.4,z+.08));B.u(P('#b9bab6',0,.6),at(sph(.17,14),x,y+.5,z-.04),at(block(.42,.42,.26,.08),x,y+.1,z));B.u(P('#c98a35',1,.12),at(sph(.145,12).scale(1,.75,1),x,y+.51,z+.045));B.u(accP,at(block(.1,.44,.28,.02),x,y+.1,z+.005))}
  // ---- collar and docking ring
  B.u(K.dsteel,lathe([[.6,3.72],[.98,3.72],[1.0,3.76],[1.0,3.9],[.8,3.98],[.8,4.16],[.95,4.24],[.95,4.36],[.7,4.4]],44));B.add(matS,lathe([[.95,4.24],[1.02,4.26],[1.02,4.34],[.95,4.38]],44),skP);
  if(hi){B.bolts(K.steel,.93,28,3.735,.02,.03);for(let i=0;i<12;i++){const a=i/12*TAU;B.u(i%3?K.ti:K.cu,at(block(.09,.13,.2,.02).rotateZ(a),cos(a)*.86,sin(a)*.86,4.07))}B.u(K.orange,at(torus(.83,.02,40,6),0,0,4.0));B.u(K.black,at(torus(.83,.026,40,6),0,0,4.14))}
  // ---- tanks
  const prop=id('propellant');let RT=2;const cap=(r,l,k=.6)=>domed(r,-l/2,l/2,k),strap=(x,y,r,z,p=K.dsteel)=>B.u(p,at(lathe([[r,-.035],[r+.02,-.035],[r+.02,.035],[r,.035]],28),x,y,z));
  if(prop==='h2'){for(let i=0;i<4;i++){const a=(i+.5)*HP,x=cos(a)*1.2,y=sin(a)*1.2;B.add(matF,at(lathe(cap(.78,3.55),36),x,y,1.93),P('#e4c481',1,.3));for(const z of [.75,1.93,3.1])strap(x,y,.785,z);if(hi){B.u(K.steel,at(cyl(.13,.16,12,.02),x,y,3.72),at(cyl(.12,.2,12,.02),x,y,.12));B.u(K.white,pipe([[x*1.42,y*1.42,.8],[x*1.44,y*1.44,1.2],[x*1.44,y*1.44,3.0],[x*1.2,y*1.2,3.55]],.04,8,.2))}}}
  if(prop==='ch4'){RT=1.72;for(let i=0;i<6;i++){const a=(i+.5)/6*TAU,x=cos(a)*1.17,y=sin(a)*1.17;B.u(i%2?P('#c9ccce',1,.24):P('#dcdcd8',0,.4),at(lathe(cap(.52,3.4,.75),30),x,y,1.9));for(const z of [.7,1.55,2.4,3.15])strap(x,y,.522,z,K.gun);if(hi){B.u(K.red,at(torus(.525,.018,28,5),x,y,2.75));B.u(K.steel,at(cyl(.09,.2,10,.02),x,y,.16))}}}
  if(prop==='nh3'){RT=1.86;for(let k=0;k<3;k++)for(let i=0;i<4;i++){const a=(i+.5)*HP,x=cos(a)*1.2,y=sin(a)*1.2,z=.8+k*1.17;B.u(P('#a9b3b0',1,.2),at(sph(.57,24),x,y,z));B.u(K.gun,at(torus(.575,.028,28,6),x,y,z));if(hi){B.u(K.gun,at(rx(torus(.575,.02,28,5),HP),x,y,z));if(k<2)B.u(K.steel,at(cyl(.08,.3,10),x,y,z+.585));B.u(K.yellow,at(cyl(.05,.08,8,.01),x*1.33,y*1.33,z))}}}
  if(prop==='water'){RT=1.7;for(let k=0;k<4;k++){const z=.62+k*.86;B.u(k%2?P('#c4cdd2',.0,.35):P('#2f5f86',.1,.32),at(torus(1.12,.41,48,16),0,0,z));if(hi){for(let i=0;i<8;i++){const a=(i+.5)/8*TAU;B.u(K.dsteel,at(rx(torus(.415,.016,20,5),HP).rotateZ(a),cos(a)*1.12,sin(a)*1.12,z))}for(const a of [HP,-HP])if(k<3)B.u(K.steel,at(cyl(.07,.5,8),0,sin(a)*1.52,z+.43))}}}
  if(prop==='slush'){RT=2;for(const s of [-1,1]){B.u(K.foam,at(lathe(cap(.84,3.6,.5),36),s*1.12,0,1.95));for(const z of [.75,1.95,3.15])strap(s*1.12,0,.845,z,K.white);const y=s*1.06;B.u(K.frost,at(lathe(cap(.5,2.5,.8),26),0,y,2.0));strap(0,y,.505,1.3,K.gun);strap(0,y,.505,2.7,K.gun);if(hi){B.u(K.steel,pipe([[0,y,3.2],[0,y,3.5],[s*1.12,0,3.6],[s*1.12,0,3.45]],.06,8,.2),pipe([[0,y,.8],[0,y,.45],[0,y*.4,.2]],.06,8,.2));for(let i=0;i<5;i++)B.u(K.dsteel,at(rx(cyl(.09,.12,10,.02),HP),s*1.12,s*.86,1+i*.45))}}}
  // ---- painted side fairings over the tank bay
  const RS=RT+.13,z0=.28,z1=3.62,half=41*D;const hs=z=>half*(1-.42*pow(abs((z-1.95)/1.67),3.2)),rs=z=>RS-.16*pow(abs((z-1.95)/1.67),4);
  for(const sd of [-1,1]){const F=o=>(s,t)=>{const z=lerp(z0,z1,t),a=(s-.5)*2*hs(z),r=rs(z)+o;return V(sd*cos(a)*r,sin(a)*r,z)},ss=span(0,1,hi?20:7),ts=span(0,1,hi?14:5);
    B.add('paint',patch(F(0),ss,ts,{flip:sd,uv:(s,t)=>sd<0?[.5+.5*t,.5+.5*s]:[1-.5*t,.5*s],uv1:(s,t)=>[t*3.4,s*2.6]}));B.u(P('#3a3d40',.6,.6),patch(F(-.05),ss,ts,{flip:-sd}));
    const rim=[...ss.map(s=>[s,0]),...ts.slice(1).map(t=>[1,t]),...ss.slice(0,-1).reverse().map(s=>[s,1]),...ts.slice(0,-1).reverse().map(t=>[0,t])].map(([s,t])=>F(-.022)(s,t));B.u(trimP,pipe(rim,.034,5,0));
    B.u(glow(pc.glow,2.6),pipe(span(.16,.84,hi?10:3).map(t=>F(.012)(.035,t)),.011,4,0));
    if(hi){for(const t of [.12,.5,.88])for(const s of [.12,.88]){const p=F(-.05)(s,t);B.u(K.ti,strut([p.x,p.y,p.z],[p.x*.55,p.y*.55,p.z],.026))}
      for(const t of [.18,.82])for(const s of [.2,.8]){const p=F(.0)(s,t);B.u(K.gun,at(ry(cyl(.045,.02,10,.005),HP),p.x+sd*.003,p.y,p.z))}}}
  // ---- main frame through tank and radiator bays
  const fr=id('frame'),zA=-2.72,zB=3.75,zm=.12;
  const truss=(a,b,wa,wb,n,p,r)=>{const c=(k,i)=>{const w=lerp(wa,wb,k);return V([1,-1,-1,1][i%4]*w,[1,1,-1,-1][i%4]*w,lerp(a,b,k))};for(let i=0;i<4;i++){B.u(p,strut(c(0,i),c(1,i),r*1.35));for(let j=0;j<=n;j++){B.u(p,strut(c(j/n,i),c(j/n,i+1),r));if(hi)B.u(K.gun,at(sph(r*2,7),...c(j/n,i).toArray()));if(j<n)B.u(p,strut(c(j/n,i+(j%2)),c((j+1)/n,i+1-(j%2)),r*.8))}}};
  const bulk=(z,r,p=K.dsteel)=>{B.u(p,at(lathe(tube(r,.3,-.05,.05,.02),36),0,0,z));B.bolts(K.steel,r*.9,20,z-.06,.022,.03)};
  if(fr==='ti_truss'){truss(zA,zm,.5,.78,hi?5:3,K.ti,.036);truss(zm,zB,.3,.3,hi?6:3,K.ti,.028);bulk(zm,1.15,K.ti)}
  if(fr==='al_li'){B.add(hi?'skin':'uber',lathe([[.62,zA],[.74,zA+.06],[1.0,zm-.05],[1.0,zm+.02],[.4,zm+.06]],48),P('#ccd0d2',1,.3));B.u(P('#aeb2b5',1,.3),at(cyl(.38,3.6,20),0,0,1.95));if(hi)for(let i=0;i<30;i++){const a=i/30*TAU;B.u(P('#b9bdc0',1,.32),strut([cos(a)*.745,sin(a)*.745,zA+.08],[cos(a)*1.0,sin(a)*1.0,zm-.06],.014,4))}for(const t of [.2,.4,.6,.8])B.u(K.steel,at(torus(lerp(.74,1,t)+.01,.02,44,5),0,0,lerp(zA+.06,zm-.05,t)))}
  if(fr==='c_comp'){for(let i=0;i<3;i++){const a=HP+i/3*TAU;B.add(matC,at(pipe([[cos(a)*.62,sin(a)*.62,zA],[cos(a)*.86,sin(a)*.86,zm],[cos(a)*.36,sin(a)*.36,zm+.9],[cos(a)*.36,sin(a)*.36,zB]],.15,10,.4),0,0,0),carP)}B.add(matC,lathe([[.2,zA],[.34,zA+.05],[.34,zB],[.2,zB]],20),carP);for(const z of [-2.2,-1.4,-.6]){const r=lerp(.62,.86,(z-zA)/(zm-zA))+.1;B.u(K.ti,at(lathe(tube(r+.08,r-.32,-.05,.05,.015),40),0,0,z));B.bolts(K.steel,r,12,z-.055)}bulk(zm,1.12,K.gun)}
  if(fr==='steel_mono'){B.u(P('#c3c5c6',1,.17),lathe([[.6,zA],[.88,zA+.05],[1.0,-1.9],[1.28,-.3],[1.32,zm],[.4,zm+.05]],56));for(const z of [-2.3,-1.6,-.9,-.2])B.u(P('#8d9092',1,.28),at(torus(z<-1.9?lerp(.88,1,(z-zA)/.8):lerp(1,1.29,(z+1.9)/1.7),.024,52,6),0,0,z));B.u(K.steel,at(cyl(.4,3.6,20),0,0,1.95));for(const z of [zm+.05,3.66])B.u(P('#aeb0b2',1,.24),at(lathe(tube(RT+.04,.4,-.035,.035,.012),56),0,0,z))}
  if(fr==='w_keel'){truss(zA,zm,.42,.55,hi?4:2,K.dsteel,.034);B.u(K.tung,at(cyl(.3,3.7,14),0,0,1.95));const h=[];for(let i=0;i<9;i++)h.push([-2.2+i*.74,-1.28+(i>2?-.42:0)*1,.13]);
    const kl=[[-2.8,-.6],[-2.8,-1.1],[-2.3,-1.5],[-.5,-1.55],[0,-RT-.14],[3.6,-RT-.14],[4.15,-1.2],[4.15,-.75],[3.75,-.75],[3.75,-RT+.02],[.1,-RT+.02],[-.4,-.6]];const g=plate(kl,.26,Q<1?[]:[-2.2,-1.6,-1.0].map(z=>[z,-1.08,.17])).applyMatrix4(new THREE.Matrix4().makeBasis(V(0,0,1),V(1,0,0),V(0,1,0)));B.u(K.tung,g);B.u(K.gun,at(block(.5,.09,3.7,.03),0,-RT-.16,1.8));if(hi)for(let i=0;i<14;i++)for(const s of [-1,1])B.u(K.steel,at(rx(cyl(.028,.03,6),HP),s*.19,-RT-.21,.1+i*.26));B.ao&&bulk(zm,1.1,K.tung)}
  if(hi){// feed lines, harness and valves running down the spine
    for(const [a,r,p] of [[.0,.06,K.white],[.25,.035,K.cu],[PI,.06,K.steel],[PI+.25,.022,K.orange],[HP+.2,.022,K.orange],[-HP+.2,.045,K.steel]]){const c=cos(a),s=sin(a),R0=fr==='steel_mono'?1.36:1.06,R1=fr==='steel_mono'?1.0:.78;B.u(p,pipe([[c*.55,s*.55,.32],[c*R0,s*R0,.16],[c*R0,s*R0,-.2],[c*R1,s*R1,-2.3],[c*.62,s*.62,-2.9]],r,8,.2));if(r>.04)for(const z of [-.55,-1.6]){const q=lerp(R0,R1,(-.2-z)/2.1);B.u(K.dsteel,at(cyl(r*1.8,.09,10,.01),c*q,s*q,z));if(p===K.white)B.u(K.brass,at(block(.12,.12,.12,.02),c*(q+.08),s*(q+.08),z+.2))}}}
  // ---- debris bumper ahead of the tanks
  const db=id('debris'),bump=(o,th,mat,p)=>B.add(mat,lathe([[RT+.1+o*.02,3.55+o],[RT+.14+o*.02,3.57+o],[RT+.02,3.86+o],[1.12,4.17+o],[1.08,4.14+o-th],[RT-.02,3.8+o-th*.6],[RT+.1+o*.02,3.55+o]],56),p),stand=(o)=>{for(let i=0;i<(hi?16:6);i++){const a=(i+.5)/16*(hi?1:16/6)*TAU;B.u(K.ti,strut([cos(a)*1.55,sin(a)*1.55,3.72],[cos(a)*1.62,sin(a)*1.62,3.98+o],.022,5))}};
  if(db==='whipple'){bump(.06,.02,matS,skP);stand(0)}
  if(db==='stuffed'){bump(.16,.025,matS,skP);bump(.05,.09,'uber',P('#b9a26c',0,.95));bump(-.07,.02,'uber',K.ti);stand(.05);if(hi)for(let i=0;i<20;i++){const a=i/20*TAU;B.u(P('#8b7747',0,.95),at(block(.05,.07,.18,.01).rotateZ(a+HP),cos(a)*(RT+.12),sin(a)*(RT+.12),3.62))}}
  if(db==='foam'){const n=12;for(let i=0;i<n;i++){const a0=i/n*TAU+.03,a1=(i+1)/n*TAU-.03,pr=[[1.14,3.78],[RT-.02,3.62],[RT+.16,3.66],[RT+.1,3.94],[1.3,4.24],[1.14,4.2],[1.14,3.78]];B.solid('uber',P('#74777a',.8,.78),pr,60,[a0,a1],P('#4c4f52',.6,.95))}stand(-.1)}
  if(db==='bare_hull'){B.u(K.ti,at(torus(RT-.05,.03,48,6),0,0,3.68));for(let i=0;i<(hi?8:4);i++){const a=(i+.5)/(hi?8:4)*TAU;B.u(K.ti,strut([cos(a)*.95,sin(a)*.95,3.85],[cos(a)*(RT-.05),sin(a)*(RT-.05),3.68],.03))}}
  // ---- field shield emitters around the collar
  const fs=id('field'),sg=(c,h=2.4)=>glow(c,h,5),RF=RT+.36;
  if(fs==='plasma_bub'){for(let i=0;i<10;i++){const a=(i+.5)/10*TAU,c=cos(a),s=sin(a);B.u(K.gun,strut([c*1,s*1,4.1],[c*1.5,s*1.5,4.42],.03));B.put(M4(c*1.58,s*1.58,4.48,0,0,a),q=>{q.u(K.cu,ry(lathe([[.03,-.1],[.12,-.06],[.12,.02],[.05,.05]],14),HP-.6));q.u(sg(pc.glow,3),at(sph(.06,10),.05,0,.04))})}B.u(K.ti,at(torus(1.5,.03,44,6),0,0,4.4))}
  if(fs==='dipole'){B.u(K.steel,at(torus(RF+.25,.085,72,10),0,0,3.35));B.u(sg(pc.glow,1.8),at(torus(RF+.17,.018,64,5),0,0,3.35));for(let i=0;i<8;i++){const a=(i+.5)/8*TAU,c=cos(a),s=sin(a);B.u(K.cu,at(lathe(tube(.125,.05,-.1,.1,.02),16).rotateX(HP).rotateZ(a),c*(RF+.25),s*(RF+.25),3.35));B.u(K.ti,strut([c*(RF+.2),s*(RF+.2),3.35],[c*1.0,s*1.0,3.85],.026),strut([c*(RF+.2),s*(RF+.2),3.35],[c*(RT-.4),s*(RT-.4),3.45],.02))}}
  if(fs==='burst'){for(let i=0;i<6;i++){const a=(i+.5)/6*TAU;B.put(M4(0,0,0,0,0,a),q=>{q.u(K.gun,strut([.95,0,4.15],[1.62,0,4.3],.05));q.put(M4(1.92,0,4.36,0,-.45,0),w=>{w.u(K.tung,plate([[-.34,-.16],[.3,-.3],[.42,0],[.3,.3],[-.34,.16]],.07));w.u(sg(pc.glow,3.2),...[-.12,0,.12].map(k=>at(block(.4,.014,.03,0),.04,.042,k)));w.u(K.cu,at(cyl(.06,.24,10),-.34,0,0))})})}}
  if(fs==='sensorfirst'){for(let i=0;i<4;i++){B.put(M4(0,0,0,0,0,(i+.5)*HP),q=>q.put(M4(1.42,0,4.26,0,.5,0),w=>{w.u(K.white,block(.07,.74,.5,.02));if(hi)for(let y=0;y<6;y++)for(let z=0;z<4;z++)w.u(P('#1c2430',.4,.3),at(block(.03,.095,.095,.008),.045,(y-2.5)*.115,(z-1.5)*.115));w.u(sg(pc.glow,2),at(block(.02,.7,.012,0),.045,0,.245))}))}
    B.u(K.steel,strut([.2,1.25,5.1],[.2,2.35,5.0],.018));B.u(K.white,at(block(.5,.05,.12,.015),.2,2.35,5),at(block(.32,.05,.1,.015),.2,2.1,5.02));B.u(P('#d5a84a',1,.25),at(sph(.09,12),.2,2.46,5))}
  // ---- steering thrusters: four at the cabin, four on the fairing tails
  const rc=id('rcs'),puffs=[],pod=(x,y,z,a,fwd)=>{B.put(M4(x,y,z,0,0,a),q=>{// local +X is outward
    const dirs=[[0,1,0],[0,-1,0],[.94,0,fwd*.34]];
    if(rc==='cold_gas'){q.u(K.white,at(sph(.15,14),.12,0,-fwd*.16));q.u(K.steel,at(block(.12,.2,.14,.02),.08,0,.05*fwd));for(const d of dirs)q.u(K.steel,strut([.1,0,.05*fwd],[.1+d[0]*.15,d[1]*.17,.05*fwd+d[2]*.15],.026,8))}
    if(rc==='hydrazine'||rc==='methox'){const m=rc==='methox',s=m?1.6:1;q.u(m?K.gun:K.white,at(block(.16*s,.22*s,.26*s,.04),.06,0,0));for(const d of dirs)for(const k of m?[-1,1]:[0]){const t=new THREE.Matrix4().compose(V(.08+d[0]*.12*s,d[1]*.13*s,d[2]*.1+k*.1),new THREE.Quaternion().setFromUnitVectors(V(0,0,1),V(...d)),V(1,1,1));q.put(t,w=>{w.u(m?tint(K.ti,{c:'#7d6c78'}):K.nickel,lathe([[.028*s,0],[.034*s,.05],[.06*s,.12*s],[.052*s,.12*s],[.02*s,.03]],14))})}if(m&&hi)q.u(K.cu,at(torus(.13,.02,16,5),.12,0,0))}
    if(rc==='ion_trim'){q.u(K.ti,at(block(.12,.4,.4,.04),.02,0,0));q.u(K.gun,at(ry(lathe(tube(.17,.12,-.05,.05,.015),24),HP),.11,0,0));q.u(glow('#58b6ff',1.6),at(ry(cyl(.122,.01,18),HP),.13,0,0));if(hi)for(let i=-2;i<=2;i++)q.u(K.graph,at(block(.012,.22,.008,0),.14,0,i*.045),at(block(.012,.008,.22,0),.14,i*.045,0))}});
    for(const d of [[0,1,0],[0,-1,0],[1,0,0]]){const w=V(...d).applyAxisAngle(V(0,0,1),a);puffs.push([V(x,y,z).addScaledVector(V(cos(a),sin(a),0),.1).addScaledVector(w,.2),w])}};
  for(let i=0;i<4;i++){const t=(i+.5)*HP,p=cabinAt(t,.92,.0);pod(p.x,p.y,p.z,HP-t,1)}
  for(const s of [-1,1])for(const e of [-1,1]){const a=(s>0?0:PI)+e*.3,r=rs(.3)-.02;B.u(K.ti,strut([cos(a)*r,sin(a)*r,.1],[cos(a)*.9,sin(a)*.9,.1],.04));pod(cos(a)*r,sin(a)*r,.1,a,-1)}
  // ---- power unit, on top and mirrored below the spine
  const pw=id('power');for(const s of [1,-1]){const y=s*(fr==='steel_mono'?1.5:fr==='w_keel'&&s<0?1.78:1.28);B.u(K.dsteel,at(block(.5,.06,1.7,.02),0,y-s*.24,-1.3));for(const z of [-1.95,-.65])for(const x of [-.2,.2])B.u(K.ti,strut([x,y-s*.24,z],[x*1.4,s*.6,z],.028));B.put(M4(0,y,-1.3,0,0,s<0?PI:0),q=>{
    if(pw==='brayton'){q.u(P('#9a958c',1,.3),lathe([[0,-.82],[.12,-.82],[.17,-.7],[.17,-.45],[.27,-.3],[.27,.05],[.19,.18],[.19,.3],[.24,.34],[.24,.72],[.1,.8],[0,.8]],28));if(hi){for(const z of [-.3,.05,.34,.72])q.u(K.dsteel,at(torus(.262,.018,28,5),0,0,z));q.u(K.steel,pipe([[.2,.05,-.4],[.34,.16,-.4],[.34,.16,.5],[.18,.1,.5]],.045,8,.12));q.bolts(K.steel,.2,10,.35)}}
    if(pw==='stirling')for(const z of [-.55,0,.55])for(const x of [-.16,.16]){q.u(K.dsteel,at(rx(cyl(.12,.5,14,.02),HP),x,.06,z));for(let i=0;i<(hi?6:1);i++)q.u(K.nickel,at(rx(cyl(.165,.02,18),HP),x,.0+i*.05,z));q.u(K.cu,at(rx(cyl(.07,.1,12,.01),HP),x,.34,z))}
    if(pw==='supercap'){for(let i=0;i<6;i++)for(const x of [-.17,.17]){q.u(i%2?K.blue:tint(K.blue,{c:'#26619f'}),at(rx(cyl(.125,.42,16,.02),HP),x,.04,-.68+i*.272));q.u(K.steel,at(rx(cyl(.05,.05,8),HP),x,.27,-.68+i*.272))}q.u(K.cu,...[-.17,.17].map(x=>at(block(.05,.03,1.5,.008),x,.3,0)))}
    if(pw==='solidbat'){for(let i=0;i<4;i++){q.u(i%2?K.graph:P('#3b4146',.5,.5),at(block(.62,.36,.37,.03),0,.02,-.6+i*.4));if(hi){for(let k=0;k<5;k++)q.u(K.gun,at(block(.64,.02,.3,.004),0,-.1+k*.06,-.6+i*.4));q.u(glow('#5fe39a',2),at(block(.05,.012,.02,0),.2,.206,-.6+i*.4));q.u(K.orange,at(block(.1,.06,.06,.01),-.2,.22,-.6+i*.4))}}}})}
  // ---- radiators, four wings on the diagonals, kept inside the reactor shield's shadow
  const rd=id('radiator'),hot=(h,c='#26282b',m=.2,r=.55)=>P(c,m,r,h,1);let sheet=null;const zr=r=>-2.5+(r-1)*.56,zf=r=>-.02+(r-1)*.14;
  for(let i=0;i<4;i++){const a=(i+.5)*HP,W=M4(0,0,0,0,0,a),root=fr==='steel_mono'?1.35:1.08;
    if(rd==='panel')B.put(W,q=>{const n=4,w=.86;for(let k=0;k<n;k++){const r0=root+.12+k*w,r1=r0+w-.07,h=1.05-k*.13;q.u(x=>hot(h-(x-r0)*.12),plate([[r0,zr(r0)],[r1,zr(r1)],[r1,zf(r1)],[r0,zf(r0)]],.045));
        if(hi){for(let j=0;j<7;j++){const t=(j+.5)/7;q.u(hot(h*1.05,'#4a4d50',.8,.4),strut([r0+.03,.026,lerp(zr(r0),zf(r0),t)],[r1-.03,.026,lerp(zr(r1),zf(r1),t)],.016,5),strut([r0+.03,-.026,lerp(zr(r0),zf(r0),t)],[r1-.03,-.026,lerp(zr(r1),zf(r1),t)],.016,5))}for(const e of [.14,.86])q.u(K.steel,at(cyl(.045,.2,8,.01),r1+.035,0,lerp(zr(r1),zf(r1),e)))}
        else q.u(K.dsteel,strut([r0,0,zr(r0)],[r1,0,zr(r1)],.03,4))}
      q.u(hot(.9,'#6b6e72',1,.35),strut([root,0,zr(root)-.02],[root,0,zf(root)+.02],.07,10));const e=root+.12+n*w-.07;q.u(trimP,strut([e+.02,0,zr(e)],[e+.02,0,zf(e)],.035));q.u(K.ti,...[-1.9,-1.1,-.4].map(z=>strut([root,0,z],[.5,0,z],.045)))});
    if(rd==='foil')B.put(W,q=>{const n=hi?11:5,r0=root+.15,r1=5.0,w=(r1-r0)/n;for(let k=0;k<n;k++){const a0=r0+k*w,b0=a0+w,ya=k%2?.13:-.13,h=1-k*.6/n,A=(r)=>-2.35+(r-1)*.42,C=r=>.1+(r-1)*.02;const f=(s,t)=>V(lerp(a0,b0,s),lerp(ya,-ya,s),lerp(A(a0),C(a0),t));q.u(hot(h,k%2?'#c9b07c':'#b8bbbd',1,.24),patch(f,[0,1],[0,1]));q.u(hot(h,'#8f9294',1,.3),patch(f,[0,1],[0,1],{flip:-1}));if(hi)q.u(K.gun,strut([b0,-ya,A(a0)],[b0,-ya,C(a0)],.014,4))}q.u(K.ti,strut([.5,0,-1.1],[r1,0,-1.1],.035),strut([.5,0,-1.7],[r1*.86,0,-1.2],.018),strut([r1,0,-.75],[r1,0,.18],.03))});
    if(rd==='armoured')for(const da of [-.24,.24])B.put(M4(0,0,0,0,0,a+da),q=>{q.u(x=>hot(clamp(1.25-(x-1)*.4,.3,1),'#3a3b3d',.8,.55),plate([[.7,-2.4],[1.75,-2.05],[2.35,-1.5],[2.35,-.35],[2.0,-.05],[.7,-.1]],.16));if(hi){for(let j=0;j<6;j++)q.u(hot(.95,'#55585b',.9,.45),at(block(1.1,.24,.06,.02),1.5,0,-1.9+j*.31));q.u(K.steel,...[-1.4,-.95,-.5].map(z=>at(rx(cyl(.04,.2,6),HP),2.18,0,z)))}q.u(K.gun,pipe([[1.75,0,-2.07],[2.37,0,-1.5],[2.37,0,-.35],[2.0,0,-.04]],.05,6,.05))});
    if(rd==='stowed')B.put(W,q=>{for(let k=0;k<3;k++){const r=root+.16+k*.085;q.u(hot(.95-k*.18),at(block(.035,1.15-k*.12,2.2,.01),r,0,-1.32))}const r=root+.16+3*.085;q.u(P('#5a5d61',.8,.5),at(block(.05,.9,2.25,.02),r,0,-1.32));if(hi){for(const z of [-2.2,-1.3,-.4])q.u(K.yellow,at(block(.04,.98,.05,.01),r+.03,0,z));for(const s of [-1,1])q.u(K.steel,at(cyl(.045,2.3,8),root+.2,s*.6,-1.32))}q.u(K.ti,...[-2,-.6].map(z=>strut([root+.15,0,z],[.5,0,z],.05)))});
    if(rd==='droplet')B.put(W,q=>{const e=4.3;q.u(hot(1,'#55585c',1,.35),strut([root,0,-2.3],[root,0,-.15],.085,10));q.u(K.steel,strut([e,0,-.85],[e,0,.25],.075,10));q.u(hot(.7,'#8b8d90',1,.3),strut([e-.08,0,-.8],[e-.08,0,.2],.03,6));q.u(K.ti,strut([.5,0,-2.3],[e,0,-.85],.034),strut([.5,0,-.15],[e,0,.25],.034));if(hi){for(let j=0;j<16;j++)q.u(K.cu,at(ry(cone(.026,.012,.09,6),HP),root+.11,0,-2.2+j*.135));q.u(K.steel,pipe([[e,0,.25],[e+.14,0,.1],[e+.14,0,-.7],[e,0,-.85]],.03,6,.1));q.u(K.gun,at(cyl(.12,.3,12,.02),e+.02,0,-.3));for(const t of [.33,.66])q.u(K.ti,strut([lerp(root,e,t),0,lerp(-2.3,-.85,t)],[lerp(root,e,t),0,lerp(-.15,.25,t)],.012,4))}});
  }
  if(rd==='droplet'){const gs=[];for(let i=0;i<4;i++){const f=(s,t)=>V(lerp(1.15,4.22,s),0,lerp(lerp(-2.22,-.8,s),lerp(-.2,.2,s),t));gs.push(patch(f,span(0,1,4),[0,1],{uv:(s,t)=>[s,t]}).rotateZ((i+.5)*HP))}
    const g=mergeGeometries(gs),m=new THREE.ShaderMaterial({uniforms:{uE:U.uE,time:{value:0}},transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec2 u;uniform vec4 uE;uniform float time;float h(float n){return fract(sin(n*91.7)*4375.5);}void main(){float row=u.y*64.,i=floor(row),f=abs(fract(row)-.5),x=u.x*26.-time*7.+h(i)*40.,d=fract(x)-.5;float dot_=smoothstep(.46,.1,length(vec2(d*.8,f)));float H=(.25+.75*uE.x)*(1.-.55*u.x);gl_FragColor=vec4(vec3(1.,.08+.4*H,.02+.12*H*H)*(dot_*2.6+.12)*H*H,1.);}`});sheet=new THREE.Mesh(g,m);sheet.renderOrder=3;own.push(g,m)}
  // ---- shadow shield
  const rsd=id('radshield'),sh={shadow:[1.05,.42,K.tung],poly:[.92,.34,P('#d9d6c8',0,.7)],water_wall:[.95,.36,P('#4a7ea6',.1,.3)],bnnt:[.92,.22,P('#e8e6dd',0,.6)],minimal:[.74,.14,K.dsteel]}[rsd];
  B.add('uber',lathe([[0,-2.72-sh[1]],[sh[0]*.93,-2.72-sh[1]],[sh[0]*.97,-2.7-sh[1]],[sh[0],-2.74],[sh[0]*.96,-2.7],[0,-2.7]],48),sh[2]);if(hi){B.bolts(K.steel,sh[0]*.88,24,-2.69,.024,.03);B.u(K.gun,at(torus(sh[0]*.985,.022,48,5),0,0,-2.72-sh[1]*.5))}
  // ---- reactor bay
  const zs=-2.72-sh[1],rk=id('reactor'),zE=-5.35,zc=(zs+zE)/2;B.u(K.ti,...Array.from({length:hi?8:4},(_,i)=>{const a=(i+.5)/(hi?8:4)*TAU;return strut([cos(a)*.7,sin(a)*.7,zs+.04],[cos(a)*.62,sin(a)*.62,zE+.1],.036)}));
  if(rk==='solid_core'){B.add(matS,lathe(tube(.76,.3,zE+.5,zs-.12,.05),48),skP);for(let i=0;i<12;i++){const a=i/12*TAU;B.u(i%2?K.dsteel:K.gun,at(cyl(.115,1.35,12,.03),cos(a)*.86,sin(a)*.86,zc+.15));if(hi)B.u(K.brass,at(cyl(.05,.14,8,.01),cos(a)*.86,sin(a)*.86,zc+.88))}for(const z of [zc-.42,zc+.15,zc+.7])B.u(K.steel,at(torus(.98,.026,52,6),0,0,z))}
  if(rk==='pebble'){B.u(tint(K.nickel,{c:'#8f8577'}),at(lathe(ball(1.08,22),44).scale(1,1,1.02),0,0,zc));for(const z of [-.45,0,.45])B.u(K.gun,at(torus(sqrt(1.17-z*z)+.0,.035,52,6),0,0,zc+z));if(hi)for(let i=0;i<9;i++){const a=i/9*TAU;B.u(K.steel,pipe([[cos(a)*.5,sin(a)*.5,zc+1.1],[cos(a)*1.0,sin(a)*1.0,zc+.8],[cos(a)*1.17,sin(a)*1.17,zc],[cos(a)*.9,sin(a)*.9,zc-.75],[cos(a)*.45,sin(a)*.45,zc-1.15]],.045,7,.35));B.u(P('#2a1a12',1,.4,.55,2),at(sph(.09,8),cos(a+.35)*1.02,sin(a+.35)*1.02,zc+.28))}}
  if(rk==='tokamak'){B.u(P('#a5a8ab',1,.26),at(torus(1.05,.42,60,16),0,0,zc));const n=hi?16:8;for(let i=0;i<n;i++){const a=i/n*TAU;B.put(M4(0,0,zc,0,0,a),q=>q.u(i%2?K.cu:tint(K.cu,{c:'#a8603e'}),at(rx(lathe(tube(.56,.46,-.06,.06,.02),20),HP),1.05,0,0)))}for(const s of [-1,1])B.u(K.gun,at(torus(1.25,.055,56,6),0,0,zc+s*.62));B.u(K.dsteel,at(cyl(.42,1.7,20,.04),0,0,zc));B.u(glow('#c06bff',2.6,2),at(torus(1.05,.43,60,3,0,TAU).scale(1.0,1.0,.05),0,0,zc))}
  if(rk==='mirror'){B.u(K.steel,at(cyl(.38,2.1,28,.05),0,0,zc));for(const [z,r,w] of [[.92,.78,.16],[.5,.55,.08],[.17,.55,.08],[-.17,.55,.08],[-.5,.55,.08],[-.92,.82,.18]]){B.u(K.gun,at(lathe(tube(r,.36,-w,w,.03),40),0,0,zc+z));B.u(K.cu,at(lathe([[r,-w*.6],[r+.03,-w*.6],[r+.03,w*.6],[r,w*.6]],40),0,0,zc+z))}B.u(glow('#ff7ad0',2.4,2),...[.34,0,-.34].map(z=>at(torus(.385,.02,30,5),0,0,zc+z)))}
  if(rk==='pulsed'){B.u(K.dsteel,at(sph(.62,26),0,0,zc));for(let k=0;k<3;k++)for(let i=0;i<8;i++){const a=(i+(k%2)*.5)/8*TAU,t=(k-1)*.62;const d=V(cos(a)*cos(t),sin(a)*cos(t),sin(t));if(!hi&&k!==1)continue;B.put(new THREE.Matrix4().compose(V(d.x*.6,d.y*.6,zc+d.z*.6),new THREE.Quaternion().setFromUnitVectors(V(0,0,1),d),V(1,1,1)),q=>{q.u(K.white,lathe([[0,0],[.1,0],[.1,.34],[.075,.4],[.075,.6],[0,.6]],12));q.u(P(pc.glow,0,.3,2.2,2),at(cyl(.05,.012,10),0,0,.605));if(hi)q.u(K.cu,at(torus(.1,.016,14,5),0,0,.2))})}}
  // ---- engine head: thrust frame, turbopumps, plumbing, gimbal jacks
  B.u(K.dsteel,lathe([[0,zE-.12],[.6,zE-.12],[.72,zE-.02],[.72,zE+.16],[.5,zE+.3],[0,zE+.3]],40));B.bolts(K.steel,.66,20,zE-.13,.026,.04);
  for(const s of [-1,1]){B.put(M4(s*.78,s*.2,zE-.18),q=>{q.u(K.nickel,lathe([[0,-.34],[.1,-.34],[.17,-.26],[.17,-.05],[.11,.0],[.11,.12],[.2,.18],[.2,.34],[.1,.42],[0,.42]],22));if(hi){q.u(K.steel,at(torus(.21,.06,22,8),0,0,.26));q.bolts(K.dsteel,.15,8,-.28)}});if(hi)B.u(K.steel,pipe([[s*.98,s*.2,zE+.08],[s*1.12,s*.1,zE+.3],[s*.9,-s*.1,zE+.8],[s*.6,-s*.1,zE+.95]],.06,8,.2),pipe([[s*.78,s*.2,zE-.5],[s*.74,s*.3,zE-.66],[s*.5,s*.3,zE-.68]],.055,8,.1))}
  if(hi)for(const a of [1.1,2.1,4.2,5.2])B.u(K.steel,strut([cos(a)*.7,sin(a)*.7,zE],[cos(a)*.62,sin(a)*.62,zE-.42],.05,10),strut([cos(a)*.62,sin(a)*.62,zE-.4],[cos(a)*.56,sin(a)*.56,zE-.72],.028,8));
  // ---- nozzle on its gimbal
  const gim=new THREE.Group();gim.position.z=zE-.55;const nz=nozzle(N,id('nozzle'),null,false);N.u(K.gun,lathe([[.3,.4],[.44,.4],[.44,.52],[.2,.56]],28));
  // nav lights, port red and starboard green, plus a white strobe. +X is to the pilot's left.
  for(const [s,c] of [[1,'#ff2a1a'],[-1,'#22ff66']]){const x=s*(RS+.005);B.u(K.gun,at(block(.05,.12,.16,.02),x,-.0,3.42-.1));B.u(glow(c,6,4),at(sph(.032,8),x+s*.03,0,3.32))}B.u(glow('#ffffff',7,4),at(sph(.035,8),0,-1.22,4.95),at(sph(.035,8),0,sh[0]+.02,-2.85));

  const cv=livery(spec,lod?512:3072);own.push(cv);const mats=materials(spec,U,own,lod,cv);B.build(G,mats,own);N.build(gim,mats,own);G.add(gim);if(sheet)G.add(sheet);
  const pl=plume(nz.n.map(n=>({p:n,r:n[2]})),spec,own);pl.position.z=nz.plz??nz.z+.04;gim.add(pl);
  // Steering puffs live in one mesh. Each cone knows the turn it causes, so the shader lights the right ones.
  // Steering signs: pitch + nose up, yaw + nose to the pilot's right (-X), roll + right side down.
  let pf=null;if(hi){const gs=[];for(const [p,d] of puffs){const g=lathe([[.02,0],[.09,.35],[.14,.9]],8);const F=d.clone().negate(),t=p.clone().cross(F),w=V(-t.x,-t.y,t.z);w.x=abs(w.x)<1.2?0:w.x;w.y=abs(w.y)<1.2?0:w.y;w.z=abs(w.z)<.9?0:w.z;const n=g.attributes.position.count,A=new Float32Array(n*3),L=new Float32Array(n);for(let i=0;i<n;i++){A[i*3]=Math.sign(w.x);A[i*3+1]=Math.sign(w.y);A[i*3+2]=Math.sign(w.z);L[i]=g.attributes.position.getZ(i)/.9}g.setAttribute('w',new THREE.BufferAttribute(A,3));g.setAttribute('l',new THREE.BufferAttribute(L,1));g.applyMatrix4(new THREE.Matrix4().compose(p,new THREE.Quaternion().setFromUnitVectors(V(0,0,1),d),V(1,1,1)));gs.push(g)}
    const g=mergeGeometries(gs),c={cold_gas:'#dfeaff',hydrazine:'#ffe6c8',methox:'#9cc4ff',ion_trim:'#4aa8ff'}[rc],m=new THREE.ShaderMaterial({uniforms:{st:{value:V(0,0,0)},c:{value:new THREE.Color(c)}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,vertexShader:'attribute vec3 w;attribute float l;uniform vec3 st;varying float k,v;varying vec3 n,e;void main(){k=clamp(dot(w,st),0.,1.);v=l;vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;e=-p.xyz;gl_Position=k<.03?vec4(2.,2.,2.,1.):projectionMatrix*p;}',
      fragmentShader:'uniform vec3 c;varying float k,v;varying vec3 n,e;void main(){float f=pow(abs(dot(normalize(n),normalize(e))),1.6);gl_FragColor=vec4(c*k*f*pow(1.-v,1.8)*2.2,1.);}'});pf=new THREE.Mesh(g,m);pf.frustumCulled=false;pf.renderOrder=4;pf.visible=false;own.push(g,m);G.add(pf)}
  Q=1;const sm={thr:0,boost:0,p:0,y:0},tail=zE-.55+nz.z,ez=zE-.55+(nz.plz??nz.z);
  G.userData={len:7.95-tail,radius:rd==='foil'?5:rd==='droplet'?4.45:rd==='panel'?4.6:rd==='armoured'?2.6:RS+.3,nozzles:nz.n.map(n=>({p:[n[0],n[1],ez],r:n[2]})),eye:[0,.42,6.28],
    update(dt,s){const k=1-Math.exp(-dt*9),t=s.t??0,st=s.steer||[0,0,0];sm.thr+=((s.thr??0)-sm.thr)*k;sm.boost+=((s.boost??0)-sm.boost)*k;sm.p+=(st[0]-sm.p)*k;sm.y+=(st[1]-sm.y)*k;
      const pulse=rk==='pulsed'?.86+.14*sin(t*15):1;U.uE.value.set(clamp(s.heat??0,0,1.2),(.12+.8*sm.thr+.35*sm.boost)*(sm.thr>.02?1:.5)*pulse,1,sin(t*TAU*1.1)>.72?1:.04);U.uShd.value=.15+.85*(s.shield??1);U.uScorch.value=clamp((.6-(s.hull??1))/.6,0,1);
      gim.rotation.set(sm.p*.09,sm.y*.09,0);pl.userData.set(sm.thr*pulse,sm.boost,t);if(pf){pf.visible=abs(st[0])+abs(st[1])+abs(st[2])>.04;pf.material.uniforms.st.value.set(...st)}if(sheet)sheet.material.uniforms.time.value=t%100},
    dispose(){own.forEach(o=>o?.dispose?.());own.length=0}};
  G.userData.update(1,{thr:0,heat:0,hull:1,t:0});return G}

// ---------------------------------------------------------------- the engine bench
const CUT=[95*PI/180,355*PI/180];                       // the open quadrant faces +X +Y
const volute=(R,r0,r1,n=10)=>{const o=[],m=26;for(let i=0;i<=m;i++){const a=i/m*TAU*.97;o.push(V(cos(a)*(R+lerp(r0,r1,i/m)*.6),sin(a)*(R+lerp(r0,r1,i/m)*.6),0))}const e=o[m].clone();o.push(e.clone().add(V(.18,-.02,0)),e.clone().add(V(.42,-.02,0)));return pipe(o,t=>lerp(r0,r1,min(1,t*1.05)),n,0)};
const blades=(B,p,n,r0,r1,w,tw,z=0,th=.018)=>{for(let i=0;i<n;i++)B.u(p,at(rx(block((r1-r0),th,w,0),tw),(r0+r1)/2,0,z).rotateZ(i/n*TAU))};
const valve=(B,x,y,z,c=K.red)=>B.put(M4(x,y,z),q=>{q.u(K.brass,block(.16,.16,.2,.03));q.u(K.steel,at(rx(cyl(.025,.2,8),HP),0,.16,0));q.u(c,at(rx(torus(.09,.016,20,6),HP),0,.26,0),at(block(.17,.016,.02,0),0,.26,0),at(block(.02,.016,.17,0),0,.26,0))});
const hexGrid=(R,p)=>{const o=[],n=ceil(R/p)+1;for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){const x=(i+j*.5)*p,y=j*p*.866;if(hypot(x,y)<=R)o.push([x,y])}return o};

const BENCH={
 reactor(B,o){B.flange(K.steel,1.0,-1.12,.09,24);B.flange(K.steel,1.0,1.12,.09,24);for(let i=0;i<4;i++){const a=(i+.5)*HP+PI/4*0;B.u(tint(K.steel,{r:.18}),at(cyl(.03,5.2,10),cos(a)*.92,sin(a)*.92,-.2));for(const z of [-1.24,1.24])B.u(K.brass,at(lathe(tube(.065,.03,-.045,.045,.01),6),cos(a)*.92,sin(a)*.92,z))}
  if(o==='solid_core'){B.solid('uber',K.ti,tube(.98,.9,-1.06,1.06,.02),64,CUT);B.solid('uber',tint(K.graph,{r:.5}),tube(.89,.5,-1.0,1.0,.02),56,CUT,P('#3a3c40',.3,.5));for(let i=0;i<14;i++){const a=(i+.5)/14*TAU;if(a<CUT[0]&&a>.02)continue;B.u(K.steel,at(cyl(.1,.28,16,.02),cos(a)*.7,sin(a)*.7,1.1));B.u(K.gun,at(cyl(.045,.2,8,.01),cos(a)*.7,sin(a)*.7,1.32))}for(const z of [-.7,-.25,.25,.7])B.u(K.dsteel,at(torus(.985,.024,60,6,...CUT),0,0,z));B.u(K.cu,helix(1.03,.022,-.62,-.32,3,6,40))}
  if(o==='pebble'){const n=18,out=[],inn=[];for(let i=0;i<=n;i++){const a=-1.15+2.3*i/n;out.push([1.08*cos(a),1.1*sin(a)]);inn.unshift([.97*cos(a),1.0*sin(a)])}const p=[...out,...inn,out[0]];B.solid('uber',K.nickel,p,64,CUT);B.u(K.gun,...[-.6,0,.6].map(z=>at(torus(sqrt(1.17-z*z*.96),.032,60,6,...CUT),0,0,z)));B.u(K.steel,pipe([[-.3,-.95,.4],[-.6,-1.35,.6],[-.6,-1.35,1.2]],.13,14,.25));B.u(K.dsteel,at(lathe([[.12,0],[.32,.5],[.34,.5],[.34,.56],[.1,.02]],24),-.6,-1.35,1.15))}
  if(o==='tokamak'){const c=[];for(let i=0;i<=20;i++){const a=-HP+i/20*TAU;c.push([.72+.34*cos(a),.62*sin(a)])}const inn=[];for(let i=20;i>=0;i--){const a=-HP+i/20*TAU;inn.push([.72+.28*cos(a),.55*sin(a)])}B.u(P('#a5a8ab',1,.26),lathe(c,64,...CUT));B.u(P('#3a3c40',.8,.5),lathe(inn,64,...CUT));for(const [a,d] of [[CUT[0],-1],[CUT[1],1]])for(let i=0;i<20;i++)B.u(K.cut,face([c[i],c[i+1],inn[19-i],inn[20-i]],a,d));
    for(let i=0;i<14;i++){const a=(i+.5)/14*TAU;if(a<CUT[0])continue;B.put(M4(0,0,0,0,0,a),q=>{const pts=[];for(let j=0;j<=24;j++){const t=j/24*TAU;pts.push(V(.72+(cos(t)>0?.52:.44)*cos(t),0,.82*sin(t)))}q.u(i%2?K.cu:tint(K.cu,{c:'#a8603e'}),pipe(pts,.055,6,0))})}B.u(K.gun,cyl(.2,2.0,24,.03));B.u(K.cu,helix(.215,.02,-.8,.8,14,5,16));B.u(P('#ff9ae8',0,.3,1.6,2),torus(.72,.15,60,12));B.u(K.gun,...[-.95,.95].map(z=>at(torus(1.0,.06,56,8),0,0,z)))}
  if(o==='mirror'){B.solid('uber',K.steel,tube(.52,.44,-1.06,1.06,.02),48,CUT);for(const s of [-1,1]){B.solid('uber',K.gun,tube(.9,.54,s*.8-.16,s*.8+.16,.03),56,CUT);B.u(K.cu,...[-.1,-.03,.04,.11].map(z=>at(torus(.905,.03,56,6,...CUT),0,0,s*.8+z)))}for(const z of [-.36,-.12,.12,.36])B.u(tint(K.cu,{c:'#b56a42'}),at(lathe(tube(.64,.525,-.06,.06,.015),48,...CUT),0,0,z));B.u(P('#ff9ae8',0,.3,1.5,2),lathe([[.0,-1.3],[.05,-1.2],[.1,-.8],[.24,-.3],[.27,0],[.24,.3],[.1,.8],[.05,1.0],[0,1.0]],28));for(const y of [.55,-.55])B.u(K.dsteel,...[-.6].map(x=>at(block(.08,.1,1.4,.02),x,y,0)))}
  if(o==='pulsed'){const out=[],inn=[];for(let i=0;i<=18;i++){const a=-1.25+2.5*i/18;out.push([.8*cos(a),.8*sin(a)]);inn.unshift([.71*cos(a),.71*sin(a)])}B.solid('uber',K.dsteel,[...out,...inn,out[0]],56,CUT);for(let k=-1;k<=1;k++)for(let i=0;i<10;i++){const a=(i+(k&1)*.5)/10*TAU;if(a<CUT[0]-.1)continue;const t=k*.6,d=V(cos(a)*cos(t),sin(a)*cos(t),sin(t));B.put(new THREE.Matrix4().compose(d.clone().multiplyScalar(.78),new THREE.Quaternion().setFromUnitVectors(V(0,0,1),d),V(1,1,1)),q=>{q.u(K.white,lathe([[0,0],[.1,0],[.1,.22],[.07,.27],[.07,.42],[0,.42]],14));q.u(K.cu,at(torus(.1,.018,16,5),0,0,.12));q.u(P('#9fe0ff',0,.2,2,2),at(cyl(.045,.01,12),0,0,.425));q.u(K.orange,pipe([[.07,0,.36],[.14,0,.34],[.14,0,.08]],.012,5,.04))})}B.u(P('#ffe2a8',0,.3,3,2),sph(.1,14))}},
 fuel(B,o){if(o==='u_ceramic'){for(const [x,y] of hexGrid(.36,.165)){B.u(P('#54585a',.7,.5,.75,2),at(rz(lathe([[.03,-.8],[.088,-.8],[.092,-.78],[.092,.78],[.088,.8],[.03,.8]],6),PI/6),x,y,0));B.u(K.black,at(lathe([[.03,.8],[0,.79]],8),x,y,0));B.u(P('#120d0a',0,.9,1,2),at(lathe([[0,-.79],[.03,-.79]],8),x,y,0))}B.u(K.steel,...[-.6,0,.6].map(z=>at(lathe(tube(.5,.46,-.04,.04,.01),6),0,0,z)))}
  if(o==='u_carbide'){for(const [x,y] of hexGrid(.4,.118)){B.u(P('#7d6f52',.9,.36,.9,2),at(cyl(.038,1.5,10),x,y,0));B.u(K.steel,at(lathe(domed(.04,-.05,.05,.8,3),10),x,y,.78))}for(const z of [-.55,0,.55])B.u(K.gold,at(lathe(tube(.47,.43,-.03,.03,.008),36),0,0,z),...[-.3,-.1,.1,.3].map(k=>at(block(.86*sqrt(1-k*k*3.2),.01,.05,0),0,k,z)))}
  if(o==='coated'){const R=rng(3);B.u(K.steel,...[-.7,-.25,.2,.65].map(z=>at(torus(.45,.02,40,6),0,0,z)),...Array.from({length:12},(_,i)=>strut([cos(i/12*TAU)*.45,sin(i/12*TAU)*.45,-.7],[cos(i/12*TAU)*.45,sin(i/12*TAU)*.45,.65],.012,5)));for(let k=0;k<9;k++)for(const [x,y] of hexGrid(.36,.17))B.u(P(R()>.5?'#2c2c2f':'#38363a',.2,.42,.8,2),at(sph(.083,9),x+(R()-.5)*.03+(k%2)*.04,y+(R()-.5)*.03,-.62+k*.15));B.u(K.gun,at(lathe(tube(.47,.3,-.03,.03),36),0,0,-.74))}
  if(o==='dt'){B.u(K.ti,cyl(.09,1.5,16,.02));for(const z of [-.45,.05,.55]){B.u(K.steel,at(lathe(tube(.42,.1,-.05,.05,.015),40),0,0,z));for(let i=0;i<12;i++){const a=i/12*TAU;B.u(K.brass,at(lathe(tube(.075,.05,-.075,.075,.008),14),cos(a)*.33,sin(a)*.33,z));B.u(P('#f2c6d8',0,.25,.55,3),at(sph(.052,12),cos(a)*.33,sin(a)*.33,z+.05))}}B.u(K.gun,at(lathe(tube(.2,.08,-.1,.1),20),0,0,-.72))}
  if(o==='dhe3')for(const [s,c] of [[-1,'#58a8ff'],[1,'#a878ff']]){B.u(tint(K.steel,{r:.2}),at(lathe(domed(.21,-.72,.66,.8),30),s*.24,0,0));B.u(glow(c,1.8),...[-.3,0,.3].map(z=>at(lathe([[.213,-.05],[.216,-.05],[.216,.05],[.213,.05]],30),s*.24,0,z)));B.u(K.gun,...[-.42,-.15,.15,.42].map(z=>at(torus(.214,.016,28,5),s*.24,0,z)));B.u(K.brass,at(cyl(.06,.14,12,.01),s*.24,0,.74));B.u(K.cu,pipe([[s*.24,0,.8],[s*.24,0,.9],[0,.1,.92]],.022,7,.08));B.u(K.dsteel,at(block(.5,.06,.1,.02),0,-.2,s*.4))}},
 lining(B,o){const W=(p,pr,q,n=56)=>B.solid('uber',p,pr,n,CUT,q);const L=.44,cv=(r,t)=>{const a=[],b=[];for(let i=0;i<=10;i++){const k=i/10,z=lerp(-L,L,k),e=r-.2*pow(1-k,2.2);a.push([e+t,z]);b.unshift([e,z])}return[...a,...b,a[0]]};
  if(o==='cu_alloy'){W(P('#c97a50',1,.26,.35,2),cv(.6,.07),P('#e09468',1,.35));for(let i=0;i<54;i++){const a=i/54*TAU;if(a<CUT[0])continue;const pts=[];for(let j=0;j<=6;j++){const k=j/6;pts.push(V(cos(a)*(.68-.2*pow(1-k,2.2)),sin(a)*(.68-.2*pow(1-k,2.2)),lerp(-L,L,k)))}B.u(K.cu,pipe(pts,.014,4,0))}B.u(K.steel,at(torus(.7,.05,48,8,...CUT),0,0,L))}
  if(o==='w_line')for(let r=0;r<4;r++)for(let i=0;i<15;i++){const a0=CUT[0]+i/15*(CUT[1]-CUT[0])+.012,a1=CUT[0]+(i+1)/15*(CUT[1]-CUT[0])-.012,z=-L+r*.22,e=z=>.6-.2*pow(1-(z+L)/(2*L),2.2),pr=[[e(z),z],[e(z)+.13,z],[e(z+.205)+.13,z+.205],[e(z+.205),z+.205],[e(z),z]];B.solid('uber',tint(P((r+i)%3?'#55565c':'#64656b',1,.36),{h:.5,s:2}),pr,60,[a0,a1],K.tung)}
  if(o==='rhenium'){W(P('#d9d6d0',1,.1,.4,2),cv(.6,.045),P('#ece8e0',1,.2));W(P('#8b8894',1,.22),cv(.665,.03),K.gun);for(const z of [-.2,.02,.24])B.u(K.gold,at(torus(.7-.2*pow(1-(z+L)/.88,2.2),.018,50,6,...CUT),0,0,z))}
  if(o==='sic'){for(let r=0;r<5;r++)for(let i=0;i<20;i++){const a=((i+(r%2)*.5)/20)*TAU;if(a<CUT[0]+.08||a>CUT[1]-.05)continue;const z=-L+.09+r*.175,e=.66-.2*pow(1-(z+L)/(2*L),2.2);B.put(M4(cos(a)*e,sin(a)*e,z,0,0,a),q=>q.u(P((i*7+r*3)%4?'#1d2623':'#2a3a34',.15,.16,.5,2),ry(lathe(disc(.108,-.045,.045,.015),6),HP)))}W(P('#101413',.1,.6),cv(.57,.03),K.graph)}
  if(o==='li_wall'){const f=(s,t)=>{const a=lerp(CUT[0],CUT[1],s),r=.6-.2*pow(1-t,2.2)+.014*sin(a*9+t*22)+.01*sin(a*17-t*13);return V(cos(a)*r,sin(a)*r,lerp(-L,L,t))};B.u(P('#eef2f6',1,.05,.3,2),patch(f,span(0,1,90),span(0,1,26),{flip:-1}));W(K.dsteel,cv(.65,.05),K.cut);for(const z of [L+.02,-L+.02]){const r=z>0?.72:.52;B.u(P('#d5dade',1,.12),at(torus(r,.055,48,10,...CUT),0,0,z))}for(const a of [2.4,3.6,4.8])B.u(K.steel,pipe([[cos(a)*.72,sin(a)*.72,L],[cos(a)*.86,sin(a)*.86,L],[cos(a)*.86,sin(a)*.86,-.1]],.035,8,.1))}},
 nozzle(B,o){nozzle(B,o,CUT,true)},
 magnets(B,o){const zs=[-.36,-.12,.12,.36];
  if(o==='nbti')for(const z of [-.27,.27]){B.solid('uber',K.steel,tube(1.05,.76,z-.19,z+.19,.04),60,CUT,K.steel);for(const [a,d] of [[CUT[0],-1],[CUT[1],1]])for(let i=0;i<4;i++)for(let j=0;j<5;j++)B.u(K.cu,face([[.81+i*.055,z-.13+j*.055],[.85+i*.055,z-.13+j*.055],[.85+i*.055,z-.09+j*.055],[.81+i*.055,z-.09+j*.055]],a+d*.004,d));for(let i=0;i<10;i++){const a=CUT[0]+.2+i*.45;B.u(K.dsteel,at(block(.09,.2,.44,.02).rotateZ(a),cos(a)*1.06,sin(a)*1.06,z))}B.u(K.white,pipe([[-1.05,.1,z],[-1.25,.1,z],[-1.25,.1,z+.3]],.045,8,.1))}
  if(o==='nb3sn')for(const z of zs){for(let i=0;i<3;i++)for(let j=0;j<2;j++)B.u(P(['#9a7440','#b98d4f','#84632f'][(i+j)%3],1,.34),at(torus(.82+i*.082,.042,64,8,...CUT),0,0,z-.042+j*.084));B.u(K.gun,...[2.2,3.2,4.2,5.4].map(a=>at(block(.34,.07,.2,.015).rotateZ(a),cos(a)*.9,sin(a)*.9,z)))}
  if(o==='rebco')for(const z of zs){for(let i=0;i<9;i++)B.u(P(i%2?'#c9ccd2':'#c07a4e',1,.14),at(lathe([[.78+i*.028,-.06],[.798+i*.028,-.06],[.798+i*.028,.06],[.78+i*.028,.06],[.78+i*.028,-.06]],64,...CUT),0,0,z));for(const s of [-1,1])B.u(K.green,at(lathe(tube(1.08,.75,-.008,.008,.002),60,...CUT),0,0,z+s*.076));B.u(K.gold,at(block(.16,.1,.1,.01),-1.1,0,z))}
  if(o==='cu_coil'){B.u(tint(K.cu,{r:.2,c:'#d9804f'}),helix(.9,.075,-.5,.5,5,10,40));B.u(K.black,...[.6,2.2,3.8,5.4].map(a=>at(block(.09,.12,1.2,.02).rotateZ(a),cos(a)*1.03,sin(a)*1.03,0)));B.u(K.cu,at(block(.4,.14,.08,.015),1.1,0,-.5),at(block(.4,.14,.08,.015),1.1,0,.5));for(const z of [-.5,.5])for(const y of [-.04,.04])B.u(K.steel,at(cyl(.02,.13,6),1.22,y,z))}},
 igniter(B,o){if(o==='torch'){B.u(K.nickel,lathe([[0,-.1],[.2,-.1],[.2,.2],[.12,.28],[0,.28]],26));B.bolts(K.steel,.17,8,.22,.02,.03);B.u(K.steel,at(cyl(.07,.42,14,.01),0,0,-.3));B.u(P('#8fc6ff',0,.3,2.6,2),at(cone(.01,.055,.26,12),0,0,-.62));B.u(K.white,at(cyl(.055,.2,12,.01),0,0,.38));B.u(K.black,pipe([[0,0,.46],[0,.0,.6],[0,.25,.62],[.2,.4,.5]],.03,8,.12));for(const s of [-1,1]){B.u(K.steel,pipe([[s*.18,0,.05],[s*.42,0,.05],[s*.42,.0,.4]],.035,8,.1));valve(B,s*.42,0,.44,s>0?K.blue:K.red)}}
  if(o==='laser'){B.u(K.gun,at(block(.9,.5,.36,.04),0,0,.3));for(let i=0;i<3;i++)for(let j=0;j<2;j++){const x=(i-1)*.28,y=(j-.5)*.24;B.u(K.steel,at(cyl(.095,.5,18,.015),x,y,-.05));B.u(K.black,at(lathe(tube(.105,.07,-.04,.04,.01),18),x,y,-.32));B.u(P('#7a2bd0',.2,.05,1,3),at(sph(.072,12).scale(1,1,.35),x,y,-.32));B.u(K.cu,at(torus(.097,.012,18,5),x,y,.02))}for(let i=0;i<9;i++)B.u(K.dsteel,at(block(.84,.09,.02,0),0,.28,.16+i*.035));B.u(K.orange,pipe([[.4,0,.46],[.55,0,.5],[.62,-.3,.3]],.03,7,.1))}
  if(o==='pgun'){B.u(K.steel,lathe(tube(.24,.2,-.5,.05,.015),32,...CUT));B.u(K.cu,cyl(.05,.95,14,.01));B.u(K.cu,at(cone(.0,.05,.14,12),0,0,-.54));B.u(K.white,at(lathe(tube(.21,.05,-.06,.06,.01),28),0,0,0));for(let i=0;i<5;i++)B.u(K.brass,at(lathe(tube(.31,.24,-.025,.025,.008),32),0,0,-.42+i*.1));B.u(P('#c79bff',0,.3,1.6,3),at(torus(.13,.03,24,8),0,0,-.42));B.u(K.gun,at(cyl(.26,.3,24,.03),0,0,.28));B.u(K.orange,pipe([[0,.2,.3],[0,.42,.34],[.25,.5,.2]],.045,8,.15),pipe([[.1,.2,.36],[.1,.36,.42],[.32,.42,.3]],.03,8,.12))}
  if(o==='micro'){B.u(K.cu,at(block(.36,.18,.5,.01),0,0,.0));const h=(s,t)=>s;const c=[[-.18,-.09],[.18,-.09],[.18,.09],[-.18,.09]],d=c.map(([x,y])=>[x*1.9,y*2.4]);for(let i=0;i<4;i++){const j=(i+1)%4,f=(s,t)=>V(lerp(lerp(c[i][0],c[j][0],s),lerp(d[i][0],d[j][0],s),t),lerp(lerp(c[i][1],c[j][1],s),lerp(d[i][1],d[j][1],s),t),-.25-.36*t);B.u(K.cu,patch(f,[0,1],[0,1],{flip:-1}));B.u(P('#8a4e33',1,.4,.4,2),patch(f,[0,1],[0,1]))}for(const z of [-.25,.25]){B.u(K.brass,at(block(.48,.3,.04,.01),0,0,z));for(const x of [-.2,.2])for(const y of [-.11,.11])B.u(K.steel,at(cyl(.018,.08,6),x,y,z))}B.u(K.red,at(cyl(.17,.34,22,.02),0,.0,.46));for(let i=0;i<7;i++)B.u(K.steel,at(block(.44,.44,.012,0),0,0,.33+i*.042));B.u(K.white,at(cyl(.05,.14,12,.01),0,0,.7))}},
 injector(B,o){B.flange(K.steel,.86,0,.1,24);const pl=(p,z=-.02,r=.66)=>B.u(p,at(lathe(disc(r,-.05,.05,.015),48),0,0,z)),hole=(x,y,r,p=K.black)=>B.u(p,at(lathe([[r*1.25,0],[r,-.012],[0,-.006]].reverse(),10),x,y,-.075));
  for(const a of [2.4,5.4])B.u(K.steel,pipe([[cos(a)*.5,sin(a)*.5,.05],[cos(a)*.5,sin(a)*.5,.26],[cos(a)*1.0,sin(a)*1.0,.3]],.06,10,.12));
  if(o==='pintle'){pl(tint(K.nickel,{r:.22}));B.u(K.cu,at(lathe([[0,-.52],[.13,-.52],[.17,-.47],[.12,-.36],[.1,-.05],[.1,.4],[0,.4]],28),0,0,0));for(let i=0;i<16;i++){const a=i/16*TAU;B.u(K.black,at(rz(block(.02,.03,.07,0),a),cos(a)*.117,sin(a)*.117,-.3))}B.u(K.steel,at(lathe(tube(.24,.15,-.14,0,.02),32),0,0,-.04));B.u(K.gun,at(cyl(.17,.3,20,.02),0,0,.32))}
  if(o==='coax'){pl(K.steel);for(const [x,y] of hexGrid(.56,.16)){B.u(K.cu,at(lathe(tube(.055,.037,-.16,.0,.006),14),x,y,-.06));B.u(K.steel,at(lathe(tube(.022,.012,-.13,.0,.004),10),x,y,-.06));B.u(K.black,at(lathe([[0,0],[.037,0]],12),x,y,-.13))}}
  if(o==='showerhead'){pl(P('#cfd2d4',1,.2));for(let r=1;r<=6;r++)for(let i=0;i<r*7;i++){const a=i/(r*7)*TAU;hole(cos(a)*r*.096,sin(a)*r*.096,.014)}}
  if(o==='swirl'){pl(K.gun);for(const [x,y] of hexGrid(.5,.3)){B.u(K.brass,at(lathe(tube(.125,.1,-.1,0,.01),24),x,y,-.05));for(let i=0;i<8;i++){const a=i/8*TAU;B.u(K.gold,at(rx(block(.09,.012,.09,0),.75),.052,0,0).rotateZ(a).translate(x,y,-.1))}B.u(K.steel,at(sph(.026,8),x,y,-.13))}}
  if(o==='printed'){for(const [x,y] of hexGrid(.58,.115))for(const s of [-1,1])for(let k=0;k<3;k++){const a=k/3*TAU+(s>0?0:PI/3);B.u(P('#a9a49a',1,.46),strut([x,y,-.17],[x+cos(a)*.066,y+sin(a)*.066,s>0?-.09:-.25],.013,4))}B.u(K.ti,at(lathe(tube(.68,.63,-.12,.12,.02),48),0,0,-.16));pl(tint(K.ti,{r:.5}),.02)}},
 pump(B,o){const unit=(q,s=1)=>{q.u(K.nickel,volute(.3,.06,.15));q.solid('uber',tint(K.nickel,{r:.4}),tube(.33,.08,-.1,.1,.03),40,CUT);q.u(K.steel,at(cyl(.045,1.0,12),0,0,0));q.u(K.steel,at(lathe([[.16,.08],[.2,.4],[.2,.46],[.17,.46],[.13,.1]],28),0,0,0));q.u(K.brass,at(cone(.1,.02,.2,16),0,0,.3));for(let i=0;i<4;i++)q.u(K.brass,at(rx(block(.1,.014,.14,0),.8),.09,0,0).rotateZ(i*HP).translate(0,0,.3));q.bolts(K.dsteel,.29,14,.11,.018,.03)},
   turb=q=>{q.solid('uber',tint(K.gun,{c:'#4a4038'}),tube(.3,.25,-.6,-.28,.02),40,CUT);blades(q,P('#b8a58c',1,.3,.5,2),26,.1,.24,.09,.6,-.44);q.u(K.steel,at(lathe(disc(.11,-.05,.05,.01),20),0,0,-.44));q.u(K.ti,volute(.24,.04,.09).translate(0,0,-.34))};
  if(o==='single')B.put(M4(0,0,.1,0,0,0,1.15),q=>{unit(q);turb(q)});
  if(o==='twin'){for(const s of [-1,1])B.put(M4(s*.42,0,.05,0,0,s>0?0:PI,.92),q=>{unit(q);turb(q)});B.u(K.steel,pipe([[-.42,0,.5],[-.42,.35,.66],[.42,.35,.66],[.42,0,.5]],.07,10,.2));B.u(K.dsteel,at(block(.3,.2,.12,.03),0,-.02,-.2))}
  if(o==='electric'){unit(B);B.u(P('#2b5d8f',.3,.35),at(cyl(.27,.52,30,.03),0,0,-.42));for(let i=0;i<22;i++){const a=i/22*TAU;B.u(P('#2b5d8f',.3,.35),at(rz(block(.07,.018,.46,.004),a),cos(a)*.29,sin(a)*.29,-.42))}B.u(K.black,at(block(.26,.16,.3,.03),0,.36,-.42));for(const x of [-.07,0,.07])B.u(K.orange,pipe([[x,.42,-.35],[x,.6,-.3],[x,.66,.0],[x*2,.56,.3]],.028,8,.14))}
  if(o==='magbear'){B.u(tint(K.steel,{r:.12}),cyl(.06,1.3,18,.01));for(const z of [-.42,.36]){for(let i=0;i<8;i++){const a=i/8*TAU;B.u(K.cu,at(rz(lathe(tube(.055,.02,-.05,.05,.01),10).rotateY(HP),a),cos(a)*.18,sin(a)*.18,z))}B.solid('uber',K.gun,tube(.32,.24,z-.08,z+.08,.02),40,CUT);B.u(glow('#6fd0ff',1.6),at(torus(.085,.01,28,5),0,0,z))}B.u(K.brass,at(lathe([[.06,-.12],[.27,-.1],[.27,-.07],[.1,.06],[.06,.14]],32),0,0,0));for(let i=0;i<12;i++)B.u(K.gold,at(ry(block(.18,.016,.13,0),.5),.17,0,-.02).rotateZ(i/12*TAU));B.u(K.nickel,volute(.33,.05,.12).translate(0,0,-.05));B.u(K.dsteel,at(block(.5,.1,1.1,.03),0,-.4,-.02))}},
 propellant(B,o){const tank=(r,l,w,p,q,k=.6)=>{const a=domed(r,-l/2,l/2,k),b=domed(r-w,-l/2+w,l/2-w,k).reverse();B.solid('uber',p,[...a,...b,a[0]],56,CUT,q||K.cut)},fluid=(r,l,p,k=.6,fr=.8)=>{const a=domed(r,-l/2,l/2,k),z=lerp(-l/2,l/2,fr),o=a.filter(e=>e[1]<z);o.push([o[o.length-1][0],z],[0,z]);B.solid('uber',p,o,48,[CUT[0]+.02,CUT[1]-.02],p)};
  const fit=(z,p=K.steel)=>{B.u(p,at(cyl(.12,.16,16,.02),0,0,z));B.bolts(K.dsteel,.09,6,z+.09,.016,.03)};
  if(o==='h2'){tank(.92,1.7,.03,P('#d9dbdc',1,.22));{const a=domed(1.03,-.95,.95,.6);B.add('foil',lathe(a,48,2.2,5.6),P('#e4c481',1,.28));B.u(K.gold,face([...a],2.2,-1))}fluid(.86,1.6,P('#a9cfe6',.0,.08));B.u(K.steel,at(cyl(.04,1.3,10),0,0,.1),...[-.3,.1,.5].map(z=>at(lathe(tube(.6,.56,-.01,.01,.003),40,...CUT),0,0,z)))}
  if(o==='ch4'){tank(.84,1.6,.05,P('#c9ccce',1,.24));fluid(.78,1.5,P('#6fb0c0',0,.1),.6,.7);B.u(K.gun,...[-.35,0,.35].map(z=>at(torus(.85,.022,56,6,...CUT),0,0,z)));for(let i=0;i<14;i++){const a=2+i*.3;if(a<CUT[1])B.u(P('#aeb2b5',1,.3),strut([cos(a)*.85,sin(a)*.85,-.4],[cos(a)*.85,sin(a)*.85,.4],.015,4))}B.u(K.red,at(torus(.852,.03,56,6,...CUT),0,0,.2))}
  if(o==='nh3'){tank(.84,1.68,.07,P('#a9b3b0',1,.18),K.cut,1);fluid(.76,1.52,P('#c8d8a8',0,.12),1,.62);B.u(K.gun,torus(.86,.04,60,8,...CUT));B.u(K.yellow,at(rx(torus(.85,.02,60,6,PI,TAU),HP),0,0,0))}
  if(o==='water'){const c=domed(.84,-.75,.75,.35);tank(.84,1.5,.09,P('#d8dbdc',0,.35),P('#1f4e86',0,.4),.35);fluid(.74,1.32,P('#2f86b8',0,.05),.35,.86);B.u(K.blue,...[-.45,.45].map(z=>at(lathe([[.842,-.07],[.86,-.06],[.86,.06],[.842,.07]],56,...CUT),0,0,z)));B.u(K.steel,...[-.2,.2].map(z=>at(lathe(tube(.72,.68,-.01,.01,.003),44,...CUT),0,0,z)))}
  if(o==='slush'){tank(.88,1.7,.1,K.foam,P('#dca35c',0,.9));const R=rng(9);fluid(.77,1.48,P('#e6f0f6',0,.4),.6,.74);for(let i=0;i<70;i++){const a=lerp(CUT[0],CUT[1],R()),r=sqrt(R())*.7;B.u(K.frost,at(sph(.03+R()*.045,6),cos(a)*r,sin(a)*r,.36))}B.u(K.steel,at(cyl(.035,1.5,10),0,0,.15));for(const z of [-.45,.0,.4])for(let i=0;i<4;i++)B.u(K.steel,at(rx(block(.42,.016,.12,0),.6),.25,0,0).rotateZ(i*HP+z).translate(0,0,z));B.u(K.blue,at(cyl(.13,.24,18,.02),0,0,.98))}
  fit(.92);fit(-.92);B.u(K.dsteel,...[-.5,.5].map(z=>at(block(.9,.16,.1,.02),0,-.95,z)));valve(B,.0,.0,-1.06)},
 power(B,o){B.u(K.dsteel,at(block(1.2,.07,1.7,.02),0,-.5,0));for(const x of [-.5,.5])for(const z of [-.72,.72])B.u(K.steel,at(rx(cyl(.035,.06,6),HP),x,-.45,z));
  if(o==='brayton'){B.solid('uber',P('#9a958c',1,.3),[[.34,-.75],[.4,-.75],[.4,-.1],[.27,.05],[.27,.75],[.21,.75],[.21,.03],[.34,-.12],[.34,-.75]],44,CUT);B.u(K.steel,cyl(.05,1.7,14,.01));for(const [z,r] of [[-.62,.32],[-.44,.31],[-.26,.29]]){B.u(K.gun,at(cyl(.14,.09,20,.01),0,0,z));blades(B,P('#c0a27e',1,.28,.4,2),24,.13,r,.08,.65,z)}for(const z of [.18,.34,.5])blades(B,K.steel,18,.05,.2,.07,-.6,z);B.u(K.cu,helix(.3,.03,.14,.66,6,6,26));for(const z of [-.5,.4])B.u(K.gun,at(block(.5,.24,.1,.03),0,-.42,z));B.u(K.steel,pipe([[-.3,.1,-.6],[-.62,.1,-.6],[-.62,-.1,.5],[-.25,0,.5]],.08,10,.2))}
  if(o==='stirling'){B.u(K.gun,at(block(.8,.3,1.4,.05),0,-.3,0));for(const z of [-.45,0,.45])for(const s of [-1,1]){B.put(M4(s*.12,-.15,z,0,0,-s*.5),q=>{q.u(K.dsteel,at(rx(cyl(.11,.6,18,.01),HP),0,.3,0));for(let i=0;i<8;i++)q.u(K.nickel,at(rx(cyl(.165,.016,22),HP),0,.12+i*.045,0));q.u(P('#c8734a',1,.3,.4,2),at(rx(lathe(domed(.1,-.08,.08,.7,4),18),HP),0,.62,0))})}B.u(K.steel,at(lathe(tube(.36,.27,-.05,.05,.015),44),0,-.2,.82));for(let i=0;i<5;i++)B.u(K.steel,at(block(.3,.05,.05,.01).translate(.15,0,0).rotateZ(i/5*TAU),0,-.2,.82))}
  if(o==='supercap'){for(let i=0;i<5;i++)for(let j=0;j<3;j++){const x=(j-1)*.33,z=(i-2)*.32;B.u(tint(K.blue,{c:(i+j)%2?'#1f4e86':'#2a62a4'}),at(rx(cyl(.145,.62,22,.02),HP),x,-.14,z));B.u(P('#c9ccd0',1,.25),at(rx(cyl(.12,.02,20),HP),x,.18,z));B.u(K.steel,at(rx(cyl(.035,.1,6),HP),x,.24,z))}for(let j=0;j<3;j++)B.u(K.cu,at(block(.1,.03,1.5,.008),(j-1)*.33,.24,0));B.u(K.cu,at(block(.86,.05,.1,.01),0,.27,-.82));B.u(K.orange,pipe([[.33,.28,-.82],[.33,.5,-.9],[.0,.55,-.5]],.04,8,.12))}
  if(o==='solidbat'){for(let i=0;i<14;i++)B.u(i%2?K.graph:P('#93b3a2',.3,.35),at(block(.86,.62,.075,.008),0,-.14,-.6+i*.088));for(const s of [-1,1]){B.u(K.steel,at(block(.94,.7,.07,.02),0,-.12,s*.68));B.u(K.steel,...[-.3,.3].map(y=>strut([s*.47,y-.12,-.75],[s*.47,y-.12,.75],.022,8)))}B.u(K.cu,at(block(.12,.04,1.1,.01),-.25,.2,0),at(block(.12,.04,1.1,.01),.25,.2,0));B.u(glow('#5fe39a',2.4),...[0,1,2,3].map(i=>at(block(.05,.03,.01,0),-.12+i*.08,.12,.72)))}},
 radiator(B,o){const H=(h,c='#26282b',m=.2,r=.5)=>P(c,m,r,h,1);
  if(o==='panel'){for(let k=0;k<2;k++){B.u(H(1-k*.2),at(block(.06,.8,1.9,.015),0,.42+k*.86,0));for(let i=0;i<11;i++)B.u(H(1-k*.2,'#5a5d60',.9,.35),at(rx(cyl(.024,.76,8),HP),.04,.42+k*.86,-.85+i*.17));B.u(K.steel,...[-.7,0,.7].map(z=>at(cyl(.05,.18,12,.01),0,.85+k*.86,z)))}B.u(K.steel,at(cyl(.09,2.1,18,.02),0,0,0))}
  if(o==='droplet'){B.u(K.steel,at(cyl(.12,1.9,20,.03),0,0,0));B.u(K.ti,at(block(.26,.1,1.9,.03),0,1.7,0),...[-.93,.93].map(z=>strut([0,0,z],[0,1.7,z],.035,8)));for(let i=0;i<17;i++){const z=-.8+i*.1;B.u(K.cu,at(rx(cone(.012,.03,.1,8),HP).rotateX(PI),0,.15,z));for(let j=0;j<11;j++)B.u(H(1.1-j*.06,'#c9ccd0',1,.12),at(sph(.018,6),0,.24+j*.13+(i%3)*.04,z))}B.u(K.gun,at(cyl(.15,.3,18,.03),0,1.82,.3))}
  if(o==='foil'){for(let k=0;k<9;k++){const y=.15+k*.19,s=k%2?1:-1,f=(a,t)=>V(lerp(-.22,.22,a)*s,y+a*.19,lerp(-.95,.95,t));for(const e of [1,-1])B.add('foil',patch(f,span(0,1,2),span(0,1,8),{flip:e,uv:(a,t)=>[a*.4,t*2]}),tint(P(k%2?'#d9bd80':'#cfd2d4',1,.2),{h:.9-k*.05,s:1}));B.u(K.gun,strut([.22*s,y+.19,-.97],[.22*s,y+.19,.97],.014,5))}B.u(K.ti,strut([0,0,0],[0,1.9,0],.035,8),at(cyl(.08,2.0,16,.02),0,.05,0))}
  if(o==='armoured')for(const x of [-.42,0,.42]){B.u(H(.95,'#3a3b3d',.8,.55),plate([[0,-.95],[.7,-.95],[1.35,-.5],[1.35,.6],[1.05,.95],[0,.95]],.2).applyMatrix4(new THREE.Matrix4().makeBasis(V(0,1,0),V(1,0,0),V(0,0,-1))).translate(x,0,0));for(let i=0;i<5;i++)B.u(H(1,'#5d6063',.9,.45),at(block(.28,.9,.07,.02),x,.5,-.6+i*.28))}if(o==='armoured')B.u(K.gun,at(block(1.2,.14,2.0,.04),0,-.04,0),...[-.8,.8].flatMap(z=>[-.2,.2].map(x=>at(rx(cyl(.05,.08,6),HP),x,.05,z))));
  if(o==='stowed'){for(let k=0;k<6;k++)B.u(H(1-k*.08,k%2?'#2b2d30':'#383a3d'),at(block(.05,1.3,1.8,.015),-.25+k*.1,.68,0));B.u(K.yellow,...[-.6,.6].map(z=>at(block(.68,.07,.09,.015),0,1.36,z)));B.u(K.steel,...[-.5,-.17,.17,.5].map(z=>at(ry(cyl(.045,.66,12,.01),HP),0,.05,z)));B.u(K.gun,at(block(.8,.1,2.0,.03),0,-.06,0));B.u(K.brass,at(rx(cyl(.09,.24,16,.01),HP),.0,.0,1.05))}},
 coolant(B,o){const loop=(p,r,q=K.steel)=>{B.u(p,pipe([[-.55,-.2,-.75],[-.55,.35,-.75],[-.55,.35,.6],[.1,.35,.75],[.55,.35,.6],[.55,.35,-.5],[.55,-.2,-.75]],r,14,.25));for(const [x,z] of [[-.55,-.2],[.55,.1]])B.u(q,at(lathe(tube(r*1.7,r*.9,-.05,.05,.01),20),x,.35,z),at(lathe(tube(r*1.7,r*.9,-.04,.04,.01),20),x,.35,z+.1))};B.u(K.dsteel,at(block(1.5,.07,1.8,.02),0,-.32,0));
  if(o==='nak'){loop(P('#dfe4e8',1,.08),.1);B.u(K.gun,at(block(.4,.34,.6,.04),-.55,.35,-.42));for(let i=0;i<5;i++)B.u(K.cu,at(block(.46,.4,.05,.012),-.55,.35,-.62+i*.1));B.u(K.steel,at(lathe(domed(.24,-.3,.4,.8),28),0,.0,0));valve(B,.55,.42,-.2)}
  if(o==='hexe'){loop(P('#dcdeda',0,.45),.16);B.u(K.nickel,volute(.22,.06,.13).rotateX(HP).translate(0,.05,.0));B.u(K.ti,at(rx(cyl(.2,.42,24,.03),HP),0,-.02,0));for(let i=0;i<8;i++)B.u(P('#b9bbb8',0,.5),at(torus(.165,.016,22,5),-.55,.35,-.5+i*.05));B.u(K.gun,at(sph(.13,14),.0,.36,.28))}
  if(o==='li_loop'){loop(P('#4a2a1e',.8,.5,.95,1),.09,K.tung);for(let i=0;i<7;i++)B.u(K.white,at(lathe(tube(.17,.1,-.055,.055,.02),20),-.55,.35,-.5+i*.15),at(lathe(tube(.17,.1,-.055,.055,.02),20),.55,.35,-.4+i*.15));B.u(tint(K.tung,{h:.6,s:1}),at(lathe(domed(.28,-.4,.4,.8),30),0,.0,0));B.u(K.gold,...[-.2,0,.2].map(z=>at(torus(.285,.018,30,5),0,0,z)))}
  if(o==='glycol'){loop(P('#2470b0',0,.3),.075,K.steel);B.u(P('#d5dfe0',0,.2),at(block(.5,.46,.7,.08),0,.0,-.05));B.u(P('#3fa0c8',0,.15),at(block(.505,.26,.705,.06),0,-.1,-.05));B.u(K.black,at(rx(cyl(.09,.09,18,.01),HP),0,.28,-.05));for(const z of [-.55,-.05,.4])B.u(K.steel,at(lathe(tube(.09,.07,-.03,.03,.006),18),-.55,.35,z),at(lathe(tube(.09,.07,-.03,.03,.006),18),.55,.35,z-.1));B.u(K.black,at(cyl(.15,.3,20,.03),.1,-.1,.62))}
  B.u(K.brass,at(rx(cyl(.1,.04,22,.008),HP),.0,.62,.74));B.u(K.white,at(rx(cyl(.085,.01,20),HP),0,.645,.74));B.u(K.red,at(block(.012,.008,.07,0),.0,.655,.76));B.u(K.steel,at(rx(cyl(.02,.3,8),HP),.0,.47,.74))}
};
// home: assembled position, out: exploded position, both in bench space
const PLACE={propellant:[[0,0,2.95],[0,0,3.55]],pump:[[0,0,1.72],[0,0,2.1]],injector:[[0,0,1.14],[0,0,1.42]],igniter:[[0,.72,1.3],[0,1.6,1.5]],reactor:[[0,0,0],[0,0,0]],fuel:[[0,0,0],[0,1.95,0]],lining:[[0,0,-1.55],[0,0,-1.72]],magnets:[[0,0,-1.55],[0,1.95,-1.72]],nozzle:[[0,0,-2.08],[0,0,-2.62]],
  power:[[1.35,-1.35,1.0],[2.35,-1.0,1.45]],coolant:[[1.35,-1.35,-1.0],[2.35,-1.0,-.75]],radiator:[[-1.35,-.6,0],[-2.3,-.7,-.2]]};
export function buildBench(spec){Q=1;const G=new THREE.Group(),own=[],slots={},Us={},all=[];let pl=null,k0=1,hl=null;const glowC=new THREE.Color(paintOf(spec).glow);
  for(const id of Object.keys(PLACE)){const g=new THREE.Group(),B=new Bag(),U=Us[id]=uniforms(),o=optOf(spec,id).id;BENCH[id](B,o);const mats=materials(spec,U,own,0,null);B.build(g,mats,own,id);
    if(id==='nozzle'){const nz=nozzle(new Bag(),o,null,false);pl=plume(nz.n.map(n=>({p:n,r:n[2]*.92})),spec,own);pl.position.z=nz.plz??nz.z+.04;pl.userData.slot=id;pl.raycast=()=>{};g.add(pl)}
    const [h,e]=PLACE[id],axis=V(e[0]-h[0],e[1]-h[1],e[2]-h[2]);if(axis.lengthSq()<1e-6)axis.set(0,1,0);slots[id]={group:g,anchor:V(...e),axis:axis.normalize()};g.name=id;G.add(g);all.push(id)}
  const tone=()=>{for(const id of all){const U=Us[id];U.uDim.value=!hl||hl===id?1:.4;U.uHi.value.copy(glowC).multiplyScalar(hl===id?.55:0)}};
  G.userData={slots,explode(k){k0=clamp(k,0,1);for(const id of all){const [h,e]=PLACE[id],s=slots[id];s.group.position.set(lerp(h[0],e[0],k0),lerp(h[1],e[1],k0),lerp(h[2],e[2],k0));s.anchor.copy(s.group.position);if(id==='nozzle')s.anchor.z-=.9}},
    highlight(id){hl=slots[id]?id:null;tone()},
    update(dt,{fire=0,t=0}={}){const f=clamp(fire,0,1);for(const id of all)Us[id].uE.value.set(f*.85,f*(.92+.05*sin(t*31)),1,1);pl.userData.set(f*.8,0,t)},
    dispose(){own.forEach(o=>o?.dispose?.());own.length=0}};
  G.userData.explode(1);G.userData.update(0,{});return G}
