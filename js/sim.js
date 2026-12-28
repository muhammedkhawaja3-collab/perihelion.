import {Vector3 as V3,Quaternion as Q4,CatmullRomCurve3} from 'three';
import {RNG,clamp,lerp,damp,smooth} from './util.js';
import {region,stats,ladder,crew,LADDER,PASS,NEED,PACE} from './data.js';
// Flight model. Distances in units, 1000 units = 1 in data.js. No drawing happens here.
const qv=new V3(),K=1000,tmp=new V3(),tmp2=new V3(),tmp3=new V3(),gs=new V3(),oa=new V3(),ob=new V3(),qd=new Q4();
export const FWD=new V3(0,0,1);
const TYPE={star:{g:420},earth:{g:300},tex:{g:300},proc:{g:260},bh:{g:3400},pulsar:{g:1500},magnetar:{g:1400}};
// ---------------------------------------------------------------- one star system
export class Place{
  constructor(id,seed,stage){
    const d=this.def=region(id);this.id=id;this.stage=stage;this.r=RNG(seed*31+stage*977+7);
    
    // every race turns and mirrors the whole system and nudges the planets, so no two runs share a line
    const u=seed===1?0:1,an=u*this.r.range(-.75,.75),mx=u&&this.r()<.5?-1:1,my=u&&this.r()<.5?-1:1,ca=Math.cos(an),sa=Math.sin(an),X=this.X=v=>{const x=v.x*mx,y=v.y*my;v.x=x*ca-y*sa;v.y=x*sa+y*ca;return v},nud={};
    this.bodies=d.bodies.map(b=>{const o=b[7]||{},R=b[6]*K,t=TYPE[b[2]];const g=b[2]==='pulsar'||b[2]==='magnetar'?t.g:o.g||t.g;const q={id:b[0],name:b[1],type:b[2],p:X(new V3(b[3]*K,b[4]*K,b[5]*K).add(nud[b[0]]=new V3().copy(b[2]==='bh'||b[2]==='star'?{x:0,y:0,z:0}:{x:u*this.r.range(-900,900),y:u*this.r.range(-700,700),z:u*this.r.range(-900,900)}))),R,o,g,bh:b[2]==='bh',star:b[2]==='star',compact:b[2]==='bh'||b[2]==='pulsar'||b[2]==='magnetar'};
      // pull at distance d is g*(ref/d)^2 ; compact objects reach much further than their size
      q.ref=q.compact?(q.bh?R*4.2:1700):R;q.solid=q.bh?R*1.02:R;if(o.ring){q.n=new V3(0,1,0).applyEuler({x:o.tilt[0],y:0,z:o.tilt[2],order:'XYZ',isEuler:true,_x:o.tilt[0],_y:0,_z:o.tilt[2],_order:'XYZ'});X(q.n);q.r0=R*o.ring[0];q.r1=R*o.ring[1]}if(q.bh)q.dn=X(new V3(.28,.93,-.22).normalize());return q});
    this.fields=(d.fields||[]).map((f,i)=>({c:X(new V3(...f.at).multiplyScalar(K)),r:new V3(...f.r).multiplyScalar(K),d:f.d,kind:f.kind,size:f.size,seed:seed+i*13+stage*101,t0:-1}));
    for(const b of this.bodies)if(b.r0)this.fields.push({ring:b,c:b.p,r:new V3(b.r1,b.r1,b.r1),d:.42,kind:'ice',size:[10,70],seed:seed+77,t0:-1});
    this.start=X(new V3(...d.start).multiplyScalar(K));
    const pm=PASS[id]||{};this.gates=d.gates.filter(g=>pm[g.name||g[0]]!==0).map((g,i)=>{if(!Array.isArray(g)){const b=this.body(g.ring),u=new V3(1,0,0).addScaledVector(b.n,-b.n.x).normalize(),v=new V3().crossVectors(b.n,u);return {name:g.name,p:b.p.clone().addScaledVector(u,Math.cos(g.a)*b.R*g.k).addScaledVector(v,Math.sin(g.a)*b.R*g.k),r:g.r*K}}return {name:g[0],p:X(new V3(g[1],g[2],g[3]).multiplyScalar(K).add(nud[pm[g[0]]]||{x:0,y:0,z:0})),r:g[4]*K,b:pm[g[0]]?this.body(pm[g[0]]):null}});
    for(const g of this.gates)if(g.b){const b=g.b;g.name=b.name;g.sc=b.bh?b.R*1.2+600:b.compact?1300:b.star?b.R*.3+800:b.R*.35+500;g.base=b.bh?b.R*2.7:b.compact?b.R+650:b.star?b.R*1.06+100:b.R;g.reach=g.base+g.sc*4.6}
    this.gates.forEach((g,i)=>{const a=i?this.gates[i-1].p:this.start,b=this.gates[i+1]?.p||null;g.d=g.p.clone().sub(a).normalize();if(b)g.d.add(b.clone().sub(g.p).normalize()).normalize();g.i=i});
    this.len=[];let q=this.start;for(const g of this.gates){this.len.push(g.p.distanceTo(q));q=g.p}this.total=this.len.reduce((a,b)=>a+b,0);
    this.light=this.bodies.filter(b=>b.star).sort((a,b)=>b.R-a.R)[0]||this.bodies.find(b=>b.compact);
    this.events=[];this.jets=[];
    // the second mouth: smaller, buried in rubble, and it throws you out faster
    const G=this.gates[this.gates.length-1];G.worm=1;{const v=new V3(0,1,0).cross(G.d).normalize(),w=new V3().crossVectors(G.d,v),a=this.r.range(-.5,.5)+(this.r()<.5?0:3.1416);G.risk={p:G.p.clone().addScaledVector(v,Math.cos(a)*5200).addScaledVector(w,Math.sin(a)*5200),r:G.r*.62}}
    this.fields.push({c:G.risk.p.clone().addScaledVector(G.d,-900),r:new V3(2300,2300,2300),d:.62,kind:'rubble',size:[24,150],seed:seed+stage*37+5,t0:-1,mouth:1});
    this.chart();this.fill(seed,stage);
    // drifting currents: a faster line that bends away from the straight one. Never needed, never a wall.
    this.streams=[];this.gates.forEach((g,i)=>{if(this.len[i]<9000||this.r()>.8)return;const a=i?this.gates[i-1].p:this.start,b=g.p,d=b.clone().sub(a).normalize(),v=new V3(.2,1,.1).cross(d).normalize(),w=new V3().crossVectors(d,v);for(let k=0;k<6;k++){const an=this.r()*6.283,of=Math.min(1500,this.len[i]*this.r.range(.1,.16)),m=a.clone().lerp(b,.5).addScaledVector(v,Math.cos(an)*of*2).addScaledVector(w,Math.sin(an)*of*2),pts=[];for(let j=0;j<=26;j++){const t=.14+.66*j/26,q=1-t;pts.push(new V3().addScaledVector(a,q*q).addScaledVector(m,2*q*t).addScaledVector(b,t*t))}if(pts.some(p=>this.off(p,i)>.8)||pts.some(p=>this.bodies.some(o=>o.p.distanceTo(p)<(o.bh?o.R*5:o.R*1.25+500))))continue;this.streams.push({leg:i,pts,r:430,a,m,b,v,w});break}});
    for(const b of this.bodies){if(b.o.jet)this.jets.push({b,dir:X(new V3(.32,.92,.22).normalize()),len:90*K,w0:1100,w1:9000,big:1});if(b.o.jets)this.jets.push({b,dir:X(new V3(.75,.6,-.28).normalize()),len:22*K,w0:260,w1:1700})}
  }
  // The marked course: one smooth line past every target, bent clear of anything solid, with a barrier around it.
  chart(){const G=this.gates,last=G[G.length-1],ctl=[this.start.clone(),...G.map(g=>g.p.clone())];ctl.push(last.p.clone().addScaledVector(last.d,3600));
    const n=Math.round((this.total+3600)/420),pts=new CatmullRomCurve3(ctl,false,'centripetal').getSpacedPoints(n),clear=b=>{const g=G.find(q=>q.b===b);const m=b.bh?b.R*4.6:b.compact?2200:b.star?b.R*1.15+900:b.R*1.12+500;return g?Math.min(Math.max(g.p.distanceTo(b.p)*.97,g.base+g.sc*.8),Math.max(m,g.base+g.sc*1.3)):m};
    const cl=this.bodies.map(clear);for(let k=0;k<60;k++){for(let i=3;i<n-8;i++){const p=pts[i];this.bodies.forEach((b,j)=>{tmp.subVectors(p,b.p);const d=tmp.length();if(d<cl[j])p.addScaledVector(d>1?tmp.divideScalar(d):tmp.set(0,1,0),cl[j]-d)})}if(k<52)for(let i=2;i<n-7;i++)pts[i].lerp(tmp.addVectors(pts[i-1],pts[i+1]).multiplyScalar(.5),.5)}
    const T=pts.map((p,i)=>pts[Math.min(n,i+1)].clone().sub(pts[Math.max(0,i-1)]).normalize());let at=0;this.end=G.map(g=>{let b=1e18,k=at;for(let i=at;i<=n;i++){const d=pts[i].distanceToSquared(g.p);if(d<b){b=d;k=i}}return at=k});
    let R=pts.map((p,i)=>{let r=2700;for(const g of G)if(g.b&&p.distanceTo(g.b.p)<g.reach)r=Math.max(r,g.sc*.95);if(i<24)r=Math.max(r,3400);for(const g of G)if(g.b){const q=p.distanceTo(g.b.p);if(q<g.reach)r=Math.max(r,q-g.base+150)}return Math.max(r,2700+4300*smooth(26,6,this.end[G.length-1]-i))});for(let k=0;k<6;k++)R=R.map((r,i)=>(R[Math.max(0,i-1)]+r*2+R[Math.min(n,i+1)])/4);this.course={p:pts,t:T,r:R,n}}
  // Things in the way, laid along the whole course from the seed so every computer agrees: loose rocks, tight gaps, drifting rocks, wrecks, and fuel.
  fill(seed,stage){const c=this.course,r=RNG(seed*53+stage*11+3),easy=stage===0?1.25:1;this.obs=[];this.pods=[];this.frames=c.t.map(t=>{const u=new V3(0,1,0).addScaledVector(t,-t.y);if(u.lengthSq()<.05)u.set(1,0,0).addScaledVector(t,-t.x);u.normalize();return{u,s:new V3().crossVectors(u,t)}});
    const at=(i,x,y)=>{const k=clamp(Math.round(i),0,c.n),f=this.frames[k];return c.p[k].clone().addScaledVector(f.s,x).addScaledVector(f.u,y)},gs=()=>(r()+r()+r()-1.5)*1.35;
    const ok=(p,R)=>this.bodies.every(b=>b.p.distanceTo(p)>(b.bh?b.R*3.2:b.solid*1.04)+R+260);
    const add=(k,i,x,y,R,o={})=>{const p=at(i,x,y);if(!ok(p,R+(o.amp||0)))return null;const q={k,ci:clamp(Math.round(i),0,c.n),p0:p,p:p.clone(),R,hp:1,h:r(),h2:r(),n:this.obs.length,...o};this.obs.push(q);return q},pod=(i,x,y)=>{const p=at(i,x,y);if(ok(p,60))this.pods.push({ci:clamp(Math.round(i),0,c.n),p,got:0,n:this.pods.length})};
    // one spinning station a place, with a clear run in, and slow freighters using the same lane
    {let k=Math.round(c.n*r.range(.42,.62));for(let q=0;q<60&&!ok(c.p[k],700);q++)k=Math.min(c.n-24,k+3);if(ok(c.p[k],700)&&k<c.n-20){const f=this.frames[k];this.station={ci:k,p:c.p[k].clone().addScaledVector(f.s,r()<.5?300:-300),t:c.t[k],s:f.s,u:f.u,R:540,w:r.range(.16,.26)*(r()<.5?-1:1),h:r()*6}}}
    this.trucks=[];for(let q=0;q<3;q++){const i0=Math.round(c.n*(.12+.3*q)+r()*12),a=r()*6.28;for(let k=0;k<2;k++)this.trucks.push({i0:i0+k*3.4,span:Math.max(8,Math.min(46,c.n-22-i0)),x:Math.cos(a)*300,y:Math.sin(a)*230+k*60,p:new V3(),d:new V3(0,0,1),L:330,R:62,h:r(),n:this.trucks.length})}
    let i=13,last='';while(i<c.n-18){if(this.station&&Math.abs(i+5-this.station.ci)<13){i=this.station.ci+8;continue}const len=r.int(8,13)*easy;let t;do t=r.weighted({scatter:4,gap:3.4,drift:2.6,wreck:2.2,pods:1.4});while(t===last);last=t;const X=gs()*420,Y=gs()*300;
      if(t==='scatter'){for(let k=0;k<11;k++)add('rock',i+r()*len,gs()*(k<5?260:820),gs()*(k<5?190:620),r.range(50,k<5?150:200));pod(i+len*.5,X,Y)}
      if(t==='gap'){const m=i+len*.5;for(const [n,rad] of [[8,560],[12,1120]])for(let k=0;k<n;k++){const a=(k+r()*.5)/n*6.283;add('rock',m+gs()*.8,X+Math.cos(a)*rad,Y+Math.sin(a)*rad,r.range(150,rad>800?330:235))}for(let k=-1;k<2;k++)pod(m+k*.9,X,Y)}
      if(t==='drift'){for(let k=0;k<5;k++){const a=r()*3.1416;add('rock',i+(k+.5)/5*len,gs()*260,gs()*200,r.range(80,200),{amp:r.range(450,950),w:r.range(.45,.95),ph:r()*6.28,ax:Math.cos(a),ay:Math.sin(a)})}pod(i+len*.45,X,Y)}
      if(t==='wreck'){add('wreck',i+len*.5,X,Y,r.range(170,260));for(let k=0;k<7;k++)add('scrap',i+len*(.2+.6*r()),X+gs()*640,Y+gs()*520,r.range(26,60));pod(i+len*.5,X+420*(r()<.5?-1:1),Y)}
      if(t==='pods'){const a=r()*6.28;for(let k=0;k<5;k++)pod(i+k*len/5,Math.cos(a+k*.45)*430,Math.sin(a+k*.45)*320)}
      i+=len+r.range(1,3)*easy}
    // mass drivers: four magnetic rings in a row that fling you along. Anything in the way is cleared.
    this.coils=[];for(let q=0;q<3;q++){let k=Math.round(c.n*(.16+.29*q+r()*.08));const X=gs()*300,Y=gs()*220;for(let z=0;z<24&&!(ok(at(k,X,Y),240)&&ok(at(k+6,X,Y),240)&&(!this.station||Math.abs(k+3-this.station.ci)>12));z++)k+=2;if(k>c.n-22||!ok(at(k+6,X,Y),240)||!ok(at(k,X,Y),240))continue;for(let j=0;j<4;j++){const i1=Math.round(k+j*2);this.coils.push({ci:i1,p:at(i1,X,Y),t:c.t[i1],R:185,n:this.coils.length,set:q})}}
    this.obs=this.obs.filter(o=>!this.coils.some(k=>Math.abs(o.ci-k.ci)<4&&o.p0.distanceTo(k.p)<o.R+(o.amp||0)+330));this.obs.forEach((o,i)=>o.n=i);
    for(const o of this.obs)if(o.amp){const f=this.frames[o.ci];o.av=f.s.clone().multiplyScalar(o.ax*o.amp).addScaledVector(f.u,o.ay*o.amp)}
    const bk=l=>{const B=Array.from({length:c.n+1},()=>[]);for(const o of l)B[o.ci].push(o);return B};this.obsAt=bk(this.obs);this.podAt=bk(this.pods)}
  // freighters crawl along the course and start again further back
  truck(o,T){const c=this.course,k=clamp(o.i0+((T*.75+o.h*20)%o.span),1,c.n-2),i=Math.floor(k),f=k-i,F=this.frames[i];o.ci=i;o.p.lerpVectors(c.p[i],c.p[i+1],f).addScaledVector(F.s,o.x).addScaledVector(F.u,o.y);o.d.lerpVectors(c.t[i],c.t[i+1],f).normalize();o.hide=this.bodies.some(b=>b.p.distanceTo(o.p)<(b.bh?b.R*3.4:b.solid)+480)||!!(this.station&&Math.abs(i-this.station.ci)<4);return o}
  // where a drifting rock is now
  place(o,T){if(o.amp)o.p.copy(o.p0).addScaledVector(o.av,Math.sin(T*o.w+o.ph));return o.p}
  *near(B,ci,a,b){for(let i=Math.max(0,ci-a);i<=Math.min(B.length-1,ci+b);i++)yield* B[i]}
  // how far off the middle a point is, 1 = at the barrier
  off(p,leg){const c=this.course,a=leg?this.end[leg-1]:0;let b=1e18,k=a;for(let i=a;i<=this.end[leg];i++){const d=c.p[i].distanceToSquared(p);if(d<b){b=d;k=i}}return Math.sqrt(b)/c.r[k]}
  body(id){return this.bodies.find(b=>b.id===id)}
  schedule(seed,on){ // random events, identical for everybody
    if(!on)return;const r=RNG(seed*131+this.stage*17+5),w={...this.def.ev};let t=r.range(9,14);
    while(t<1000){const id=r.weighted(w),L=ladder(id),e={id,L,n:this.events.length,warn:t-4,t0:t,t1:t+(L.dur||12),dur:L.dur||12,seed:r.int(1,1e6)};if(SHELL[id]){e.dur=20;e.t1=t+20}this.aim(e,RNG(e.seed));this.events.push(e);w[id]*=.5;t=e.t1+r.range(5,14)}}
  aim(e,q){
    const g=this.gates,i=q.int(0,g.length-1),a=i?g[i-1].p:this.start,b=g[i].p;e.leg=i;const m=a.clone().lerp(b,q.range(.45,.7));
    if(['cme'].includes(e.id)){const s=this.light;e.c=s.p;e.r0=s.R;e.v=0}
    if(['nova','kilonova','supernova'].includes(e.id)){const big=e.id==='supernova'&&this.bodies.find(b=>b.star&&b.R>9000);e.c=big?big.p.clone():m.clone().add(new V3(q.range(-1,1),q.range(.1,.6),q.range(-1,1)).normalize().multiplyScalar(17*K));e.r0=big?big.R:600;e.big=!!big}
    if(e.id==='grb'||e.id==='meteoroid'){e.c=m;e.dir=b.clone().sub(a).normalize();const s=new V3(q.range(-1,1),q.range(-.4,.4),q.range(-1,1)).normalize();if(e.id==='grb'){e.dir.lerp(s,.35).normalize();e.w=1500}else{e.dir=s;e.w=3400}}
    if(e.id==='comet'){const s=this.light;e.dir=new V3(q.range(-1,1),q.range(-.25,.25),q.range(-1,1)).normalize();e.c=m.addScaledVector(e.dir,-6*K).add(new V3(0,q.range(-900,900),0));e.v=q.range(520,820);e.w=1500}
    if(e.id==='tidal'){e.c=m;e.f={c:m,r:new V3(5200,3200,5200),d:.55,kind:'rubble',size:[12,95],seed:e.seed,t0:e.t0,t1:e.t1+6,ev:e};this.fields.push(e.f)}
    if(e.id==='magnetar'){const s=this.bodies.find(b=>b.type==='magnetar')||this.light;e.c=s.p}
    if(e.id==='merger')e.c=m.clone().add(new V3(q.range(-1,1),q.range(.2,1),q.range(-1,1)).normalize().multiplyScalar(80*K))}
  gravity(p,out){out.set(0,0,0);for(const b of this.bodies){gs.subVectors(b.p,p);const d=Math.max(gs.length(),b.solid*.9),a=b.g*(b.ref/d)*(b.ref/d);if(a>.4)out.addScaledVector(gs.normalize(),Math.min(a,1500))}return out}
  // rocks come from a hash of their cell, so every computer agrees where they are
  density(f,p,t){if(f.t0>=0&&(t<f.t0||t>f.t1))return 0;if(f.ring){const b=f.ring;tmp3.subVectors(p,b.p);const h=Math.abs(tmp3.dot(b.n)),d=tmp3.length();if(h>330||d<b.r0||d>b.r1)return 0;const x=(d/b.R-b.o.ring[0])/(b.o.ring[1]-b.o.ring[0]);return x>.565&&x<.655?0:f.d}
    const x=(p.x-f.c.x)/f.r.x,y=(p.y-f.c.y)/f.r.y,z=(p.z-f.c.z)/f.r.z,q=x*x+y*y+z*z;return q>1?0:f.d*Math.min(1,(1-q)*3)}
  rocks(p,range,t,fn){const C=720,n=Math.ceil(range/C),cx=Math.floor(p.x/C),cy=Math.floor(p.y/C),cz=Math.floor(p.z/C),c=tmp2;
    for(const f of this.fields){if(f.t0>=0&&(t<f.t0||t>f.t1))continue;tmp3.subVectors(p,f.c);if(Math.abs(tmp3.x)>f.r.x+range||Math.abs(tmp3.y)>f.r.y+range||Math.abs(tmp3.z)>f.r.z+range)continue;
      const grow=f.t0>=0?smooth(0,5,t-f.t0):1;
      for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++)for(let k=-n;k<=n;k++){const X=cx+i,Y=cy+j,Z=cz+k,h=hash(X,Y,Z,f.seed);c.set((X+.15+h*.7)*C,(Y+.15+hash(Y,Z,X,f.seed+1)*.7)*C,(Z+.15+hash(Z,X,Y,f.seed+2)*.7)*C);const h2=hash(X+9,Y,Z,f.seed+3);if(f.ring){const b=f.ring;tmp3.subVectors(c,b.p);const o=tmp3.dot(b.n);if(Math.abs(o)>C*.5)continue;c.addScaledVector(b.n,-o*.72)}if(h2>this.density(f,c,t))continue;const s=f.size[0]+(f.size[1]-f.size[0])*Math.pow(hash(X,Y+5,Z,f.seed+4),1.9);if(fn(c,s*(.35+.65*grow),h,h2,f)===false)return}}}
}
const SHELL={cme:3300,nova:2700,kilonova:3100,supernova:3000};
const hash=(x,y,z,s)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(z,2147483647)+Math.imul(s|0,1274126177)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296};
export const occluded=(pl,a,b,skip)=>{const d=oa.subVectors(b,a),L=d.length();d.divideScalar(L);for(const q of pl.bodies){if(q.p===b||q===skip||q.compact)continue;ob.subVectors(q.p,a);const s=ob.dot(d);if(s>0&&s<L&&ob.lengthSq()-s*s<q.R*q.R)return q}return null};
// ---------------------------------------------------------------- a ship
export class Ship{
  constructor(i,o){Object.assign(this,{i,name:o.name,team:o.team,spec:o.spec,ai:!!o.ai,human:!!o.human,remote:!!o.remote,peer:o.peer||null,skill:o.skill??1,xp:o.xp||{}});const S=this.S=stats(o.spec);
    this.crew=o.spec.crew.map(id=>({c:crew(id),cd:0,on:0}));
    Object.assign(this,{stage:0,gate:0,p:new V3(),v:new V3(),q:new Q4(),w:new V3(),thr:0,heat:.18,shield:1,hull:1,power:[2,2,2],assist:true,approach:true,sling:0,boosting:0,lock:0,vent:0,repair:0,blind:0,dead:0,inv:0,done:0,time:0,rank:i+1,dil:1,lost:0,g:1,strain:0,alt:1e9,near:null,cap:1000,fdens:0,warn:null,cause:'',hits:0,vtop:0,gmax:1,slingT:0,boostT:0,splits:[],trace:[],prog:0,flags:{},in:{},push:new V3(),fuel:.6,roll:0,rollD:1,rollCd:0,jam:0,shots:0,smash:0,pods:0,jams:0,dodged:0,srb:1,srbT:0,srbAt:.2+((i*37)%50)/100,draftT:0,burns:0,coils:0,lockT:0,atk:9+i*2.3,charge:0,tgt:null,beam:null,wave:0,transit:0,wake:0,hist:[],early:0,closest:1e9,clean:0});}
  has(id,name){return this.crew.some(c=>c.c.active.name===name&&c.on>0)}
  // officers get better with races flown, up to 25 percent on their own station
  skillOf(c){return 1+.25*Math.min(1,(this.xp[c.c.id]||0)/12)}
  get fwd(){return FWD.clone().applyQuaternion(this.q)}
}
const EFF={pilot:'turn',engineer:'cooling',navigator:'sensor',physicist:'boost',medic:'gtol','shield tech':'shield'};
export class Race{
  constructor(route,seed,cls,ships,o={}){
    this.route=route;this.seed=seed;this.cls=cls;this.ships=ships;this.o=o;this.t=0;this.go=false;this.on=o.on||(()=>{});this.r=RNG(seed*7+3);this.finishers=0;
    this.places=route.map((id,i)=>{const p=new Place(id,seed,i);p.schedule(seed,o.events!==false);return p});
    // Events run on each system's own clock, which starts when the leader arrives.
    this.enter=route.map((_,i)=>i?null:0);
    this.total=this.places.reduce((a,p)=>a+p.total,0);const g=this.places[0].gates[0].p,s=this.places[0].start,f=g.clone().sub(s).normalize(),x=new V3(0,1,0).cross(f).normalize(),y=f.clone().cross(x);
    ships.forEach((h,i)=>{const row=i>>2,col=i%4-1.5;h.p.copy(s).addScaledVector(f,-row*95).addScaledVector(x,-col*62).addScaledVector(y,row*22);h.q.setFromUnitVectors(FWD,f);h.lane=[Math.cos(i*2.4)*.45,Math.sin(i*2.4)*.45]});this.rank()}
  emit(t,s,d){this.on(t,s,d)}
  clock(stage){const e=this.enter[stage];return e==null?0:this.t-e}
  open(stage,t=this.t){if(stage<this.enter.length&&(this.enter[stage]==null||t<this.enter[stage]))this.enter[stage]=t}
  step(dt,inputs){
    if(this.go)this.t+=dt;
    for(const h of this.ships)if(h.lockT>0){const b=h.lockBy;if(!b||b.dead>0||h.dead>0||h.done||b.stage!==h.stage||(b.jam||0)>0){h.lockT=0;b&&(b.beamT=0);this.emit('lockoff',h);continue}h.lockT-=dt;if(h.lockT<=0){h.lockT=0;b.beamT=.28;b.beamAt=h;if(b.p.distanceTo(h.p)>4200)this.emit('lockoff',h);else this.zapped(h,b.name)}}
    for(const b of this.ships)if(b.beamT>0)b.beamT-=dt;
    for(const s of this.ships){if(s.out)continue;if(s.remote){this.coast(s,dt);continue}const i=s.ai||s.done?this.think(s,dt):inputs[s.i]||NIL;this.fly(s,i,dt)}
    if(this.go){this.bump(dt);this.rank();if(this.o.mode==='elim')this.elim(dt)}}
  // last place is knocked out every few seconds until one ship is left
  elim(dt){const live=this.ships.filter(s=>!s.out&&!s.done);if(this.elimT==null){this.elimT=32;this.elimN=0}if(live.length<2){if(live[0]&&!this.elimEnd){this.elimEnd=1;live[0].done=++this.finishers;live[0].time=Math.round(this.t*100)/100;this.emit('finish',live[0])}return}
    this.elimT-=dt;if(this.elimT<=0){this.elimT=Math.max(11,20-this.elimN++*1.5);const l=[...this.order].reverse().find(s=>!s.out&&!s.done);if(l){l.knock=this.order.indexOf(l)+1;l.out=this.t;l.gone=true;l.dead=1;l.time=Math.round(this.t*100)/100;this.emit('out',l)}}}
  coast(s,dt){const n=s.net;if(!n)return;n.age+=dt;if(n.age>8&&!s.done){s.gone=true;s.dead=1;return}if(s.gone){s.gone=false;s.dead=0}if(s.stage!==n.stage){s.stage=n.stage;this.open(s.stage);s.p.copy(n.p)}n.p.addScaledVector(n.v,dt);if(s.p.distanceTo(n.p)>2500)s.p.copy(n.p);else s.p.addScaledVector(n.v,dt).lerp(n.p,Math.min(1,dt*5));s.v.copy(n.v);s.q.slerp(n.q,Math.min(1,dt*8));s.alt=1e9;s.thr=damp(s.thr,n.thr,6,dt)}
  mul(s,k){let m=s.S[k];for(const c of s.crew)if(EFF[c.c.role]===k&&!(s.repair>0&&c.c.role==='engineer'))m*=1+(s.skillOf(c)-1)*.3;return m}
  damage(s,a,why,kind='hit'){
    if(s.inv>0||s.done||s.dead>0||!this.go)return;if(kind==='hit'&&s.has('','Hard Flash')){s.inv=1;for(const c of s.crew)if(c.c.active.name==='Hard Flash')c.on=0;this.emit('block',s);return}
    if(kind==='zone')a*=4.4;const res=this.mul(s,'shield')*(1+.13*(s.power[1]-2));let x=a/res;const ab=Math.min(s.shield,x*(kind==='hit'?.7:1));s.shield-=ab;x-=ab;s.sh=1.2;s.hull-=Math.max(0,x)/this.mul(s,'hull');s.cause=why;if(kind==='hit'){s.hits++;s.inv=.7;this.emit('hit',s,{why,a})}
    if(s.hull<=0)this.lose(s,why)}
  lose(s,why,t=3){if(s.dead>0||s.done)return;s.dead=t;s.lost++;if(s.bold)s.bold=Math.min(2.4,s.bold+.6);s.cause=why;s.v.set(0,0,0);this.emit('lost',s,{why})}
  respawn(s){const P=this.places[s.stage],g=P.gates[s.gate],a=s.gate?P.gates[s.gate-1].p:P.start;s.back=null;{const c=P.course,lo=s.gate?P.end[s.gate-1]:0;let b=1e18,k=lo;for(let i=lo;i<=P.end[s.gate];i++){const d=c.p[i].distanceToSquared(s.p);if(d<b){b=d;k=i}}k=Math.max(lo,k-5);s.ci=k;s.p.copy(c.p[k]);if(!g.b&&!g.worm&&false)s.p.copy(a)}
    for(const b of P.bodies){tmp.subVectors(s.p,b.p);const m=b.bh?b.R*6:b.R*1.35+300;if(tmp.length()<m)s.p.copy(b.p).addScaledVector(tmp.normalize(),m)}
    s.v.copy(P.course.t[s.ci]);s.q.setFromUnitVectors(FWD,s.v);s.v.multiplyScalar(900);s.fuel=Math.max(s.fuel,.35);s.roll=0;s.cmin=1e12;s.came=false;s.w.set(0,0,0);s.hull=Math.max(s.hull,.6);s.shield=.5;s.heat=.3;s.sling=0;s.inv=3;s.strain=0;this.emit('respawn',s)}
  crewCmd(s,n){const c=s.crew[n];if(!c||c.cd>0||s.dead>0)return false;const A=c.c.active,cd=A.cooldown_s*(1-.02*s.S.focus)/s.skillOf(c);c.cd=c.max=cd;
    c.on={'Thread the Needle':3,'Slingshot Line':5,'Vent Everything':.6,'Overdrive':4,'Clear Path':6,'Early Warning':12,'Bend the Odds':5,'Burst Shadow':12,'Steady Hands':6,'Hard Flash':1.6}[A.name]||4;c.dur=c.on;if(A.name==='Vent Everything'){s.heat=Math.max(.05,s.heat-.35);s.lock=0}this.emit('crew',s,{c:c.c});return true}
  fly(s,I,dt0){
    const P=this.places[s.stage],T=this.clock(s.stage);s.in=I;for(const c of s.crew){if(c.cd>0)c.cd-=dt0;if(c.on>0)c.on-=dt0}
    for(const k of ['inv','lock','vent','blind','sh','transit','roll','rollCd','jam','srbT'])if(s[k]>0)s[k]-=dt0;
    if(s.dead>0){s.dead-=dt0;if(s.dead<=0){s.dead=0;this.respawn(s)}return}
    // nearest body, black hole time dilation
    let near=null,na=1e12,dil=1,tide=0;for(const b of P.bodies){const d=tmp.subVectors(b.p,s.p).length(),a=d-b.solid;if(a/b.ref<na){na=a/b.ref;near=b;s.alt=a}if(b.bh){const k=Math.sqrt(Math.max(.05,1-b.R/Math.max(d,b.R*1.02)));dil=Math.min(dil,k);if(d<b.R*3)tide=Math.max(tide,(b.R*3-d)/(b.R*2))}}
    s.near=near;s.dil=dil;const dt=dt0*dil;
    const f=FWD.clone().applyQuaternion(s.q);
    if(!this.go){s.thr=damp(s.thr,I.thr*.5,4,dt);s.pre=I.thr>.3?(s.pre||0)+dt0:0;return}
    if(s.pre!=null){if(s.pre>.35&&s.pre<1.15){s.sling+=.14;this.emit('launch',s)}s.pre=null}
    if(tide>0){this.damage(s,tide*.42*dt0,near.name+' stretched the hull apart','zone');s.flags.tide=tide}else s.flags.tide=0;
    if(near.bh&&s.alt<near.R*.03){s.back=.03;this.lose(s,'You crossed the event horizon of '+near.name,3.6);return}
    // ---- power, heat, shields, repair
    const [pe,ps,pc]=s.power,cool=this.mul(s,'cooling'),ov=s.has('','Overdrive');
    const boost=I.boost&&s.lock<=0&&s.repair<=0&&s.blind<=0&&(!s.human||s.fuel>.01);if(s.human)s.fuel=clamp(s.fuel+(boost?-.125/Math.sqrt(this.mul(s,'boost')):.012)*dt,0,1);s.boosting=damp(s.boosting,boost?1:0,8,dt);
    let heatIn=.032+.05*s.thr+(boost?(s.human?.15:.235)/Math.sqrt(this.mul(s,'boost')):0)+(ov?.10:0);
    for(const b of P.bodies)if(b.star){const d=tmp.subVectors(b.p,s.p).length();heatIn+=Math.pow(b.R/d,2)*.23*clamp((b.o.T||5000)/6000,.7,2)}
    if(near.o.disc&&near.bh){const h=Math.abs(tmp.subVectors(s.p,near.p).dot(discN(near)));if(h<near.R*.55&&s.alt<near.R*8)heatIn+=.3;}
    if(near.o.atm&&s.alt<near.R*.03)heatIn+=.35;
    const coolOut=.105*cool*(1+.16*(pc-2))*(s.vent>0?3.4:1)*(.35+s.heat);s.heat=clamp(s.heat+(heatIn-coolOut)*dt,0.02,1.15);if(s.heat>1&&s.lock<=0){s.lock=4;s.heat=.96;this.emit('overheat',s)}
    if(I.vent&&!s.ventCd&&s.heat>.25){s.vent=1.8;s.ventCd=12;this.emit('vent',s)}if(s.ventCd>0)s.ventCd=Math.max(0,s.ventCd-dt);
    if(!(s.sh>0))s.shield=Math.min(1,s.shield+dt*.026*(1+.3*(ps-2))*this.mul(s,'shield'));
    if(I.repair&&s.repair<=0&&s.hull<.97){s.repair=6;this.emit('repair',s)}if(s.repair>0){s.repair-=dt;s.hull=Math.min(1,s.hull+dt*.055)}
    // ---- attitude
    const strain=s.has('','Steady Hands')?0:s.strain,tm=this.mul(s,'turn')/Math.sqrt(s.S.massK)*(s.has('','Thread the Needle')?1.8:1)*(1-.35*strain)*(I.coast?1.35:1),ra=1.12*tm;
    s.w.x=damp(s.w.x,I.pitch*ra,6.5,dt);s.w.y=damp(s.w.y,I.yaw*ra,6.5,dt);s.w.z=damp(s.w.z,I.roll*2.3*tm,7,dt);
    qd.set(s.w.x*dt*.5,s.w.y*dt*.5,s.w.z*dt*.5,1).normalize();s.q.multiply(qd).normalize();
    // ---- speed limit. The drive field weakens near mass, but only when you head at it. A fast sideways pass keeps its speed.
    const sp=s.v.length(),vmax=this.cls.v*(1+(this.mul(s,'topspeed')-1)*.20)*(1+.016*(pe-2))*(s.rub||1);const head=sp>1?clamp(tmp.subVectors(near.p,s.p).normalize().dot(tmp2.copy(s.v).divideScalar(sp)),0,1):0;
    const lim=330+s.alt*(.34+.02*(6-pe)),side=vmax*.72+s.alt*.3;let cap=Math.min(vmax,lerp(Math.max(lim,side),lim,Math.pow(head,1.5)));
    let den=0;for(const F of P.fields)den=Math.max(den,P.density(F,s.p,T));s.fdens=damp(s.fdens,den>0?1:0,3,dt);cap=lerp(cap,Math.min(cap,1250+90*(this.mul(s,'sensor')-1)*5),s.fdens);
    cap*=lerp(.80,1,s.hull);cap*=1-.42*clamp(1.07-this.mul(s,NEED[P.id]||'turn'),0,.25);if(s.vent>0)cap*=.9;if(s.wake>0)cap*=1+.085*s.wake;s.cur=damp(s.cur||0,this.stream(s,P),3,dt);cap*=1+.2*s.cur;
    const G=P.gates[s.gate],dg=tmp.subVectors(G.p,s.p).length(),al=tmp.normalize().dot(f);s.dg=dg;s.al=al;
    if(s.approach&&!s.done&&s.blind<=0){if(al<.94)cap=Math.min(cap,Math.max(520,dg*.55));cap*=.97}
    cap*=1+Math.min(1.4,s.sling);if(s.jam>0)cap*=.66;if(s.srbT>0)cap*=1+.7*Math.min(1,s.srbT*2);if(I.srb&&s.srb>0&&s.srbT<=0&&this.go){s.srb=0;s.srbT=4.2;this.emit('srb',s)}const bk=1+(.38+.45*(this.mul(s,'boost')-1))*s.boosting;cap*=bk*(ov?1.12:1);s.cap=cap;
    // ---- thrust
    let thr=clamp(I.thr,0,1);s.thr=damp(s.thr,boost?1.35:thr,7,dt);const acc=.62*this.mul(s,'thrust')/s.S.massK*(1+.12*(pe-2))*(boost?1.9:1)*(s.srbT>0?2.6:1)*(ov?1.25:1),grav=P.gravity(s.p,tmp3).clone();if(s.has('','Bend the Odds')&&near.bh)grav.multiplyScalar(.5);
    const assist=s.assist&&!I.coast&&s.blind<=0,v0=s.v.clone();s.pull=grav.length();s.air=!near.bh&&!near.star&&!near.compact&&(near.o.atm||near.type==='earth')?clamp(1-s.alt/(near.R*.16+140),0,1):0;if(s.air>0){s.heat+=s.air*.34*dt*clamp(sv0(s)/1800,.2,1.6);s.v.multiplyScalar(1-s.air*.22*dt)}
    if(assist){const want=cap*Math.max(0,thr-(I.brk?1:0)),along=s.v.dot(f),lat=s.v.clone().addScaledVector(f,-along);const over=along>want;
      let k=over?(I.brk?1.5:thr<.05?.8:.5):acc;s.v.addScaledVector(f,(want-along)*Math.min(1,dt*k));s.v.addScaledVector(lat,-Math.min(1,dt*1.75*tm));
      s.v.addScaledVector(grav,dt*(s.human?(s.inv>1?.25:near.bh||near.star||near.compact?.7+.3*(1-clamp(sv0(s)/900,0,1)):2.1+1.6*(1-clamp(sv0(s)/900,0,1))):.55))}
    else{s.v.addScaledVector(f,cap*acc*(thr-(I.brk?.8:0))*dt*.75);s.v.addScaledVector(grav,dt);if(s.v.length()>cap*1.25)s.v.multiplyScalar(1-dt*.4)}
    if(I.sx||I.sy){tmp.set(-I.sx,I.sy,0).applyQuaternion(s.q);s.v.addScaledVector(tmp,300*tm*dt)}
    s.v.addScaledVector(s.push,dt);
    // ---- slingshot: speed gained by a close, fast pass. It carries away from the body and fades slowly.
    const gl=grav.length(),sv=s.v.length()||1,cross=1-Math.pow(Math.abs(s.v.dot(grav)/(sv*(gl||1))),2);
    if(gl>26&&sv>400){const gain=Math.min(.22,gl/1300)*cross*(s.has('','Slingshot Line')?1.4:1)*(I.boost&&s.lock<=0?1.25:1);s.sling=Math.min(1.4,s.sling+gain*dt);s.slingT+=gain*dt;s.flags.sling=gain}else s.flags.sling=0;s.sling*=Math.exp(-dt*.105);
    if(near&&s.alt<s.closest){s.closest=s.alt;s.closestName=near.name}
    // ---- g load on the crew
    const ga=s.v.clone().sub(v0).length()/Math.max(dt,1e-4)/150;s.g=damp(s.g,1+Math.min(14,ga),5,dt);s.gmax=Math.max(s.gmax,s.g);s.strain=clamp(s.strain+(s.g>s.S.gtol?(s.g-s.S.gtol)*.16:-.5)*dt,0,1);
    const old=s.p.clone();s.p.addScaledVector(s.v,dt);s.push.set(0,0,0);s.vtop=Math.max(s.vtop,sv);
    this.world(s,P,T,dt0,old);if(s.dead>0)return;this.touch(s,P,T,old);if(s.dead>0)return;this.track(s,P);if(s.human)this.fence(s,P);this.things(s,I,P,T,old,dt0);if(s.dead>0)return;this.pass(s,P,old);
    if(!s.ai&&(s.tn=(s.tn||0)+dt0)>.4&&s.trace.length<1500){s.tn=0;s.trace.push(Math.round(sv))}}
  // ----------------------------------------------------------- the ladder acts on you
  world(s,P,T,dt,old){
    let warn=null;const say=(L,lv,txt)=>{if(!warn||lv>warn.level)warn={id:L.id,title:L.name,text:txt||L.tell,level:lv}},imm=s.done;const soft=s.inv>0?0:1;/* what is touching the ship, for the animations only */if(s.human){s.hz=s.hz||{};for(const i in s.hz)s.hz[i].k=0}const H=(id,k,d)=>{if(!s.human)return;const h=s.hz[id]||(s.hz[id]={k:0,d:new V3()});if(k>=h.k){h.k=k;if(d)h.d.copy(d)}};if(s.blind>0)H('magnetar',Math.min(1,s.blind/1.6));if(s.air>.1)H('air',clamp(s.air,0,1),tmp.copy(s.v).negate().normalize());s.wave=0;s.wash=0;
    const B=ladder('bh');if(s.near.bh&&s.alt<s.near.R*7)say(B,s.alt<s.near.R*2?3:s.alt<s.near.R*3.4?2:1,s.alt<s.near.R*2?'Too close. Pull away and boost':s.alt<s.near.R*3.4?'Tides building. Hold the edge':'Aim beside it, not at it');
    if(s.air>.12)say({id:'air',name:s.near.name+' atmosphere'},s.air>.45?3:2,'Too low, you are burning. Pull up');
    if(s.human&&s.pull>55&&s.v.length()<750&&!s.near.bh)say({id:'pull',name:s.near.name+' has you'},2,'Its gravity is winning. Boost away');
    if(s.near.star&&s.alt<s.near.R*.35+900)say({id:'cme',name:s.near.name},1,'Heat rising. Put power in cooling');
    if(s.fdens>.4)say(ladder('boulder'),1,'Drive limited. Thread the gaps');
    // radiation belts
    for(const b of P.bodies)if(b.o.belt){const d=b.p.distanceTo(s.p)/b.R;if(d>b.o.belt[0]&&d<b.o.belt[1]&&Math.abs(s.p.y-b.p.y)<b.R*.6){H('belt',.7);this.damage(s,.028*dt,'Radiation belt','zone');say({id:'belt',name:b.name+' radiation belt'},1,'Power to shields')}}
    // rotating beams
    for(const b of P.bodies)if(b.type==='pulsar'||b.type==='magnetar'){const per=b.o.period||14,a=(T/per)*6.283,ax=beamAxis(a,tmp2);tmp.subVectors(s.p,b.p);const d=tmp.length();if(d<42*K){const c=Math.abs(tmp.normalize().dot(ax)),ang=Math.acos(clamp(c,0,1)),w=.085+260/d;if(ang<w&&!occluded(P,s.p,b.p,b)){const k=1-ang/w;H('pulsar',Math.min(1,k*1.6),tmp);this.damage(s,.34*k*dt*soft,'The beam of the '+b.name,'zone');s.push.addScaledVector(tmp,420*k);s.wash=Math.max(s.wash,k*.6);say(ladder('pulsar'),3,'In the beam. Get out')}else if(ang<w*3.2)say(ladder('pulsar'),2,'Beam closing')}}
    // jets
    for(const j of P.jets){tmp.subVectors(s.p,j.b.p);const al=tmp.dot(j.dir),a=Math.abs(al);if(a>j.b.R*1.1&&a<j.len){const w=lerp(j.w0,j.w1,a/j.len),r=tmp.addScaledVector(j.dir,-al).length()/w;if(r<1.5){const L=ladder('jet');H('jet',clamp(1.25-r*.6,0,1),tmp2.copy(j.dir).multiplyScalar(Math.sign(al)));if(r<.55){this.damage(s,(j.big?.62:.26)*(1-r)*dt*soft,'The core of the jet','zone');say(L,3,'In the core. Move to the edge');s.wash=.5}else{say(L,1,'Good. Stay on the edge');s.sling=Math.min(1.4,s.sling+dt*(j.big?.42:.3))}s.push.addScaledVector(j.dir,Math.sign(al)*(j.big?520:260)*(1-r/1.6))}}}
    for(const e of P.events){const lead=s.has('','Early Warning')?12:4+(this.mul(s,'sensor')-1)*8;if(T<e.t0-lead||T>e.t1)continue;const k=T-e.t0,L=e.L;if(!s.ai&&!s.flags['e'+s.stage+'_'+e.n]){s.flags['e'+s.stage+'_'+e.n]=1;this.emit('event',s,e)}
      if(k<0){say(L,L.threat>3?2:1,L.tell+'. '+Math.ceil(-k)+' s');continue}
      if(['cme','nova','kilonova','supernova'].includes(e.id)){const R=shellR(e,k),th=shellW(e);tmp.subVectors(s.p,e.c);const d=tmp.length(),x=(d-R)/th;tmp.divideScalar(d);const pw={cme:1,nova:1.5,kilonova:2,supernova:2.6}[e.id];if(x>0&&x<9)say(L,x<3?2:1,L.tell);
        if(Math.abs(x)<1&&!occluded(P,s.p,e.c)){const c=1-Math.abs(x);H(e.id,Math.min(1,c*2.2),tmp);const out=tmp.dot(s.fwd),surf=clamp((out-.35)/.4,0,1);s.push.addScaledVector(tmp,(260+300*surf)*pw*c);s.sling=Math.min(1.4,s.sling+surf*c*.34*pw*dt);this.damage(s,.15*pw*c*dt*(1-.75*surf)*soft,'The shell from a '+L.name.toLowerCase(),'zone');s.heat+=.10*pw*c*dt*(1-.6*surf);s.wash=c*.25*pw;say(L,3,surf>.4?'Surfing. Stay with it':'Turn away from the blast and surf')}}
      if(e.id==='meteoroid'){tmp.subVectors(s.p,e.c);const al=tmp.dot(e.dir),r=tmp.addScaledVector(e.dir,-al).length();if(r<e.w&&Math.abs(al)<16*K){H('meteoroid',1,e.dir);this.damage(s,.075*dt*soft,'Micrometeoroids','zone');say(L,2,'In the stream. Power to shields');if(Math.random()<dt*5)this.emit('ping',s)}else if(r<e.w*2.4)say(L,1)}
      if(e.id==='comet'){tmp.subVectors(s.p,cometP(e,k,tmp2));const d=tmp.length();if(d<420)this.damage(s,.5,'You hit the comet');else{const ta=tailDir(P,e,k,new V3()),al=tmp.dot(ta),r=tmp.clone().addScaledVector(ta,-al).length(),w=300+al*.13;if(al>0&&al<13*K&&r<w){H('comet',Math.min(1,1.5*(1-r/w)+.25),ta);s.push.addScaledVector(ta,380*(1-r/w));if(ta.dot(s.fwd)>.35){s.sling=Math.min(1.4,s.sling+dt*.24);say(L,1,'Tail wind. Stay in it')}else say(L,1);this.damage(s,.012*dt,'Comet dust','zone')}else if(d<14*K)say(L,1)}}
      if(e.id==='magnetar'){if(k<2.4&&!e['h'+s.i]){e['h'+s.i]=1;const c=occluded(P,s.p,e.c);if(c)this.emit('safe',s,{by:c.name});else{s.blind=3.4;this.damage(s,.3*soft,'A magnetar flare','zone');this.emit('blind',s)}}say(L,k<2.4?3:1,s.blind>0?'Instruments down. Fly by eye':L.tell)}
      if(e.id==='grb'){tmp.subVectors(s.p,e.c);const al=tmp.dot(e.dir),r=tmp.addScaledVector(e.dir,-al).length()/e.w;const fire=k>1&&k<4.2;if(fire){if(r<3)H('grb',r<1?1:(3-r)*.22,e.dir);if(r<1){this.damage(s,(s.has('','Burst Shadow')?.28:.75)*dt*soft,'A gamma-ray burst','zone');s.wash=1;say(L,3,'You are in it. Out, now')}else if(r<3){s.push.addScaledVector(tmp.normalize(),200*(3-r));s.sling=Math.min(1.4,s.sling+dt*.30*(3-r)/2);say(L,2,'Riding the edge')}else say(L,1,'Burst in progress')}else if(k<=1)say(L,r<1.3?3:1)}
      if(e.id==='merger'){const ph=k*1.9*(1+k*.08),w=Math.sin(ph*Math.PI)*smooth(0,1,k)*(1-smooth(e.dur-2,e.dur,k));s.wave=w;if(w>.6&&I_boost(s)&&!(s.flags.crest>T)){s.flags.crest=T+.7;s.sling=Math.min(1.4,s.sling+.24);this.emit('crest',s)}say(L,1,w>.6?'Crest. Boost':'Wait for the crest')}
    }
    if(s.heat>.86)say({id:'heat',name:'Engine heat'},2,s.lock>0?'Boost locked. Vent now':'Ease off boost or vent');if(s.hull<.3)say({id:'hull',name:'Hull critical'},3,'Repair now');
    s.warn=warn}
  touch(s,P,T,old){
    for(const b of P.bodies){if(b.bh)continue;tmp.subVectors(s.p,b.p);const d=tmp.length(),R=b.R+9;if(d<R){tmp.divideScalar(d);if(b.star||b.compact){s.back=.03;this.lose(s,'You flew into '+b.name,3);return}
        s.p.copy(b.p).addScaledVector(tmp,R+4);const vn=s.v.dot(tmp),hard=clamp(-vn/1100,0,1.4);s.v.addScaledVector(tmp,-vn*1.35).multiplyScalar(.45);s.sling*=.3;if(hard>.95){this.lose(s,'You hit '+b.name+' at '+Math.round(-vn*20).toLocaleString('en')+' km/s',3)}else this.damage(s,.18+hard*.8,'You scraped '+b.name);return}}
    if(s.fdens>.02&&(!s.ai||s.close)){const L=s.p.distanceTo(old);P.rocks(s.p,150,T,(c,r)=>{if(r<70&&s.has('','Clear Path'))return;const d=segD(old,s.p,c),R=r*.86+6;if(d<R){tmp.subVectors(s.p,c).normalize();const vn=Math.max(0,-s.v.dot(tmp));s.p.copy(c).addScaledVector(tmp,R+3);s.v.addScaledVector(tmp,vn*1.3).multiplyScalar(.5);this.damage(s,.13+clamp(r/120,0,1)*.3+vn/4200,'You hit a rock');return false}})}
    else if(s.ai&&s.fdens>.3&&this.r()<(1/60)*.45*(1.25-s.skill))this.damage(s,.55,'You hit a rock')}
  // The barrier. It pushes back near the edge and cannot be crossed. It also knows when you point the wrong way.
  track(s,P){const c=P.course,lo=s.gate?Math.max(0,P.end[s.gate-1]-6):0,hi=Math.min(c.n,P.end[s.gate]+14);let b=1e18,k=s.ci??lo;const a0=s.cl===s.gate?Math.max(lo,k-4):lo,a1=s.cl===s.gate?Math.min(hi,k+10):hi;for(let i=a0;i<=a1;i++){const d=c.p[i].distanceToSquared(s.p);if(d<b){b=d;k=i}}s.ci=k;s.cl=s.gate}
  fence(s,P){const c=P.course,k=s.ci,t=c.t[k],o=tmp.subVectors(s.p,c.p[k]);o.addScaledVector(t,-o.dot(t));const d=o.length(),x=d/c.r[k];s.edge=x;const nb=s.near;if(nb?.bh&&s.alt<nb.R*4.5&&o.dot(tmp3.subVectors(nb.p,s.p))>0){s.along=tmp2.copy(FWD).applyQuaternion(s.q).dot(t);return}/* no barrier between you and a black hole */if(x>.86&&d>1){o.divideScalar(d);const vn=s.v.dot(o);if(vn>0)s.v.addScaledVector(o,-vn*Math.min(1,(x-.86)*3));if(x>1){s.p.addScaledVector(o,-(d-c.r[k]));if(vn>0)s.v.addScaledVector(o,-Math.max(0,s.v.dot(o))-Math.min(500,vn*.35)).multiplyScalar(.985);if(!(s.wallT>this.t)){s.wallT=this.t+1.2;this.emit('wall',s)}}}
    s.along=tmp2.copy(FWD).applyQuaternion(s.q).dot(t)}
  // rocks and wrecks to hit or shoot, fuel to pick up, the laser and the dodge roll
  things(s,I,P,T,old,dt){
    if(I.dodge&&s.rollCd<=0){s.roll=.62;s.rollCd=2.1;s.rollD=Math.abs(I.yaw)>.12?Math.sign(I.yaw):-s.rollD;s.v.addScaledVector(tmp.set(1,0,0).applyQuaternion(s.q),s.rollD*620);this.emit('dodge',s)}
    for(const o of P.near(P.obsAt,s.ci,5,5)){if(o.hp<=0)continue;P.place(o,T);const d=segD(old,s.p,o.p),R=o.R*(o.k==='wreck'?.72:.86)+7;if(d<R){tmp.subVectors(s.p,o.p).normalize();s.p.copy(o.p).addScaledVector(tmp,R+5);const vn=Math.max(0,-s.v.dot(tmp));s.v.addScaledVector(tmp,vn*1.25).multiplyScalar(.52);s.sling*=.6;const nm=o.k==='rock'?'You hit an asteroid':'You hit wreckage';if(s.ai&&!s.human)this.damage(s,.12,nm);else this.damage(s,.10+clamp(o.R/260,0,1)*.24+vn/5200,nm);if(o.R<75){o.hp=0;this.emit('burst',s,{o,small:1})}break}
      else if(s.human&&d<R+95&&s.v.length()>900&&!(o.nm===s.i)){o.nm=s.i;s.sling=Math.min(1.5,s.sling+.035);this.emit('graze',s,{o})}}
    for(const k of P.coils){if(Math.abs(k.ci-s.ci)>4)continue;const a=tmp.subVectors(old,k.p).dot(k.t),b=tmp.subVectors(s.p,k.p).dot(k.t);if(a<0&&b>=0){const rr=tmp.addScaledVector(k.t,-b).length();if(rr<k.R-18){s.coils++;s.sling=Math.min(1.5,s.sling+.13);s.v.addScaledVector(k.t,190);this.emit('coil',s,{k})}else if(rr<k.R+26&&!s.ai){this.damage(s,.16,'You clipped a launch ring')}}}
    for(const o of P.trucks){P.truck(o,T);if(o.hide||Math.abs(o.ci-s.ci)>5)continue;tmp.subVectors(s.p,o.p);const al=clamp(tmp.dot(o.d),-o.L,o.L);tmp.addScaledVector(o.d,-al);const d=tmp.length();if(d<o.R+9){tmp.divideScalar(d||1);s.p.addScaledVector(tmp,o.R+12-d);const vn=Math.max(0,-s.v.dot(tmp));s.v.addScaledVector(tmp,vn*1.3).multiplyScalar(.6);this.damage(s,s.ai?.1:.16+vn/4200,'You hit a freighter')}}
    const st=P.station;if(st&&s.human&&Math.abs(s.ci-st.ci)<5){const a=tmp.subVectors(old,st.p).dot(st.t),b=tmp.subVectors(s.p,st.p).dot(st.t);if(a<0&&b>=0){const x=tmp.dot(st.s),y=tmp.dot(st.u),rr=Math.hypot(x,y),q=(Math.atan2(y,x)-(st.h+T*st.w))/1.5708,off=Math.abs(q-Math.round(q))*1.5708;if(rr<st.R+72){if(rr<84||Math.abs(rr-st.R)<66||Math.sin(off)*rr<30){this.damage(s,.34,'You hit the station');/* knocked through, never back, so nobody is trapped */const m=300/Math.max(rr,1);s.p.copy(st.p).addScaledVector(st.s,x*m).addScaledVector(st.u,y*m).addScaledVector(st.t,70);s.v.copy(st.t).multiplyScalar(620);s.inv=Math.max(s.inv,1.2)}else{s.hull=Math.min(1,s.hull+.4);s.shield=1;s.fuel=Math.min(1,s.fuel+.6);s.heat=Math.min(s.heat,.25);s.sling=Math.min(1.5,s.sling+.15);s.docks=(s.docks||0)+1;this.emit('dock',s)}}}}
    if(!s.human)return;
    for(const o of P.near(P.podAt,s.ci,4,4))if(!o.got&&segD(old,s.p,o.p)<115){o.got=1;s.pods++;s.fuel=Math.min(1,s.fuel+.2);this.emit('pod',s,{o})}
    // laser: locks on to whatever is nearest the nose, rock or rival
    const f=tmp3.copy(FWD).applyQuaternion(s.q);let best=null,bs=0;for(const o of P.near(P.obsAt,s.ci,0,11)){if(o.hp<=0)continue;tmp.subVectors(o.p,s.p);const d=tmp.length(),a=tmp.dot(f)/d;if(d>4300||a<.965-clamp(o.R/d,0,.12))continue;const q=(a-.9)*10+1.6*(1-d/4300);if(q>bs){bs=q;best=o}}
    for(const o of this.ships){if(o===s||o.stage!==s.stage||o.dead>0||o.done||o.gone||(o.jam||0)>0||s.jamCd>this.t)continue;tmp.subVectors(o.p,s.p);const d=tmp.length(),a=tmp.dot(f)/d;if(d>3000||a<.985)continue;const q=(a-.9)*14+1.4;if(q>bs){bs=q;best=o}}
    if(best!==s.tgt){s.tgt=best;s.charge=0}s.beam=null;
    if(I.fire&&s.lock<=0&&s.blind<=0){s.heat+=.05*dt;if(best){s.beam=best.p;if(best.S){s.charge+=dt/.75;if(s.charge>=1){s.charge=0;s.jams++;s.jamCd=this.t+3.5;s.shot={i:best.i,n:(s.shot?.n||0)+1};if(!best.remote){best.jam=1.8;best.sling*=.4;best.heat=Math.min(.98,best.heat+.25)}else best.jam=1.8;this.emit('jam',s,{o:best})}}
        else{best.hp-=dt*430/(best.R*(best.k==='wreck'?1.7:1)+45);if(best.hp<=0){best.hp=0;s.smash++;s.fuel=Math.min(1,s.fuel+.05);this.emit('burst',s,{o:best})}}}}
    else s.charge=Math.max(0,s.charge-dt)}
  // a hit from somebody else's laser. Rolling as it fires makes it miss.
  zapped(s,by){if(s.dead>0||s.done||s.inv>0)return;if(s.roll>0){s.dodged++;s.sling=Math.min(1.5,s.sling+.12);this.emit('evade',s,{by});return}this.damage(s,.26,'A laser from '+by,'laser');s.jam=1.1;s.sling*=.6;this.emit('zap',s,{by})}
  // which current you are in, 0 to 1
  stream(s,P){for(const m of P.streams)if(m.leg===s.gate){let b=1e9;for(const q of m.pts){const d=q.distanceToSquared(s.p);if(d<b)b=d}const d=Math.sqrt(b);return d<m.r*1.5?clamp((m.r*1.5-d)/(m.r*.6),0,1):0}return 0}
  // A pass counts once you have swung by the body and start to leave it. The closer you were, the more speed you keep.
  pass(s,P,old){const g=P.gates[s.gate];if(s.done)return;
    if(g.b){const d=tmp.subVectors(s.p,g.b.p).length(),out=tmp.dot(s.v)>0;s.cmin=Math.min(s.cmin??1e12,d);s.px=(d-g.base)/g.sc;if(!out)s.came=true;if(s.came&&out&&d<g.reach){const x=(s.cmin-g.base)/g.sc,t=x<.34?3:x<.8?2:x<1.6?1:0;s.sling=Math.min(1.5,s.sling+[0,.10,.25,.5][t]);/* burning at the lowest point pays best: the Oberth effect */if(t&&(s.boosting>.45||s.srbT>0)&&x<3){s.sling=Math.min(1.5,s.sling+.2);s.burns++;this.emit('burn',s)}s.passes=(s.passes||0)+1;s.razors=(s.razors||0)+(t===3?1:0);s.best=Math.min(s.best??9,x);this.emit('pass',s,{t,x,alt:s.cmin-g.b.R,g});this.next(s,P,g);return}s.missed=false;if(s.ci>P.end[s.gate]+9){this.emit('pass',s,{t:0,x:3,alt:d-g.b.R,g});this.next(s,P,g)}return}
    // nobody has to turn back: crossing level with a waypoint is enough, and the wormhole pulls you in
    if((s.human||!g.worm||s.ci>P.end[s.gate]+4)&&s.ci>=P.end[s.gate]&&tmp.subVectors(s.p,g.p).dot(g.d)>0&&(s.edge??0)<=1.05){s.risk=0;this.next(s,P,g);return}
    if(g.risk&&s.stage<this.places.length-1&&segD(old,s.p,g.risk.p)<g.risk.r){s.risk=1;this.next(s,P,g);return}
    if(segD(old,s.p,g.p)<g.r){s.risk=0;this.next(s,P,g);return}
    const past=tmp.subVectors(s.p,g.p).dot(g.d);s.missed=!s.human&&past>900&&s.dg<9*K&&s.al<.2}
  next(s,P,g){s.missed=false;s.cmin=1e12;s.came=false;s.px=null;if(s.gate>=P.gates.length-1)s.ci=0;s.splits.push(this.t);if(s.gate<P.gates.length-1){s.gate++;this.emit('gate',s,{g});return}
    if(s.stage<this.places.length-1){s.stage++;s.gate=0;s.flags={};s.srb=1;this.open(s.stage);const N=this.places[s.stage],f=N.gates[0].p.clone().sub(N.start).normalize(),x=new V3(0,1,0).cross(f).normalize(),y=f.clone().cross(x);s.p.copy(N.start).addScaledVector(x,s.lane[0]*420).addScaledVector(y,s.lane[1]*420);const v=Math.min(s.v.length(),this.cls.v);s.q.setFromUnitVectors(FWD,f);s.v.copy(f).multiplyScalar(v);s.w.set(0,0,0);if(s.risk){s.sling=Math.min(1.5,s.sling+.5);s.p.addScaledVector(f,N.len[0]*.1);s.risks=(s.risks||0)+1}s.transit=2.2;s.inv=3;s.heat=Math.max(.1,s.heat-.2);this.emit('jump',s,{place:N,risk:s.risk});return}
    s.done=++this.finishers;s.time=Math.round(this.t*100)/100;this.emit('finish',s)}
  bump(dt){const S=this.ships;for(let i=0;i<S.length;i++){let w=0;const a=S[i];if(a.dead>0||a.remote)continue;for(let j=0;j<S.length;j++){const b=S[j];if(i===j||b.stage!==a.stage||b.dead>0)continue;tmp.subVectors(b.p,a.p);const d=tmp.length();if(d<900&&d>30&&tmp.dot(a.v)>d*a.v.length()*.965&&b.v.length()>500)w=1;if(d<15&&d>.01&&i<j){tmp.divideScalar(d);const pen=(15-d)*.5;a.p.addScaledVector(tmp,-pen);if(!b.remote)b.p.addScaledVector(tmp,pen);const rv=tmp2.subVectors(a.v,b.v).dot(tmp);if(rv>0){a.v.addScaledVector(tmp,-rv*.8);if(!b.remote)b.v.addScaledVector(tmp,rv*.8);if(rv>60){this.damage(a,.05,'Contact with '+b.name);if(!b.remote)this.damage(b,.05,'Contact with '+a.name)}}}}if(w)a.draftT=Math.min(2,a.draftT+dt);else{if(a.draftT>.8&&a.human){a.sling=Math.min(1.5,a.sling+.16);this.emit('sling',a)}a.draftT=0}a.wake=damp(a.wake,w,3,dt);if(!w&&a.wake<.05)a.wake=0}}
  progress(s){let d=0;for(let i=0;i<s.stage;i++)d+=this.places[i].total;const P=this.places[s.stage];for(let i=0;i<s.gate;i++)d+=P.len[i];const g=P.gates[s.gate];return d+Math.max(0,P.len[s.gate]-g.p.distanceTo(s.p))}
  rank(){for(const s of this.ships)s.prog=s.out?s.out-1e6:s.done?1e12-s.time-s.i*1e-3:this.progress(s);this.order=this.ships.slice().sort((a,b)=>b.prog-a.prog);this.order.forEach((s,i)=>s.rank=i+1)}
  // where you will be in the next few seconds if you hold this course
  predict(s,n=26,T=5){const P=this.places[s.stage],o=[],p=s.p.clone(),v=s.v.clone(),f=s.fwd,dt=T/n,g=new V3();let hit=null;const along=Math.max(v.length(),1);for(let i=0;i<n;i++){P.gravity(p,g);v.addScaledVector(g,dt*(s.assist?.55:1));if(s.assist){const a=v.dot(f),l=v.clone().addScaledVector(f,-a);v.addScaledVector(l,-Math.min(1,dt*1.75))}p.addScaledVector(v,dt);o.push(p.clone());for(const b of P.bodies)if(b.p.distanceTo(p)<b.solid*(b.bh?1.6:1)){hit={b,t:(i+1)*dt};break}if(hit)break}return {pts:o,hit}}
  // ----------------------------------------------------------- rivals fly the same ship through the same physics
  think(s,dt){
    const I=s.inp||(s.inp={thr:1,brk:0,pitch:0,yaw:0,roll:0,sx:0,sy:0,boost:false,coast:false}),P=this.places[s.stage],g=P.gates[s.gate],R=s.rr||(s.rr=RNG(this.seed+s.i*71+5));
    if(!this.go){I.thr=this.count<(s.lt??(s.lt=R()<.6*s.skill?R.range(.45,1):R.range(.1,2)))?1:0;return I}
    const aim=s.aim||(s.aim=new V3());s.at=(s.at||0)-dt;if(s.at<=0){s.at=.1;
      const ln=s.lane,u=tmp.set(0,1,0).cross(g.d).normalize().clone(),w=g.d.clone().cross(u);const C=P.course,sp0=s.v.length(),la=Math.min(C.n,(s.ci||0)+Math.round(clamp(sp0*1.25/420,3,9))),fr=P.frames[la];const direct=g.worm&&P.end[s.gate]-(s.ci||0)<14;aim.copy(g.p);if(!direct){aim.copy(C.p[la]).addScaledVector(fr.s,ln[0]*820).addScaledVector(fr.u,ln[1]*560)}else if(g.b){const bx=s.bold??(s.bold=clamp(1.8-1.1*s.skill+R.range(-.35,.45),.5,1.7));aim.sub(g.b.p).setLength(g.base+g.sc*(bx+(g.b.star||g.b.compact?.35:0))).add(g.b.p)}else if(g.risk&&s.stage<this.places.length-1){if(s.rk!==s.stage){s.rk=s.stage;s.takes=R()<.28}if(s.takes)aim.copy(g.risk.p)}if(direct)aim.addScaledVector(u,ln[0]*(g.risk&&s.takes?g.risk.r:g.r)*.8).addScaledVector(w,ln[1]*(g.risk&&s.takes?g.risk.r:g.r)*.8);const sm=P.streams.find(m=>m.leg===s.gate);if(sm&&(s.i+s.gate+s.stage)%5<3){let bi=0,bd=1e12;sm.pts.forEach((q,i)=>{const d=q.distanceToSquared(s.p);if(d<bd){bd=d;bi=i}});if(bi<22&&bd<16e6)aim.copy(sm.pts[Math.min(26,bi+4)]).addScaledVector(u,ln[0]*300).addScaledVector(w,ln[1]*300)}
      // go round anything in the way, and take the close side when it is safe
      for(let pass=0;pass<2;pass++)for(const b of P.bodies){const d=tmp.subVectors(aim,s.p),L=d.length();d.divideScalar(L);const to=tmp2.subVectors(b.p,s.p),al=to.dot(d);const m=b===g.b?(g.base+g.sc*((s.bold??1)*.85+(b.star||b.compact?.35:0)))/1.12:(b.bh?b.R*(4.6-.5*s.skill):b.star?b.R*1.22+800:b.compact?1500:b.R*1.12+260);if(al<0||al>L+b.R*.3)continue;const off=to.clone().addScaledVector(d,-al),o=off.length();if(o<m&&to.length()>m*.9){if(o<1)off.set(0,1,0);aim.copy(b.p).addScaledVector(off.normalize(),-m*1.12)}else if(to.length()<=m*.9&&b.p.distanceTo(g.p)>m*.8)aim.copy(s.p).addScaledVector(to.normalize(),-3000).lerp(g.p,.4)}
      const T=this.clock(s.stage);{const d=tmp.subVectors(aim,s.p),L=d.length()||1;d.divideScalar(L);const dv=qv.set(0,0,0);for(const o of P.near(P.obsAt,s.ci||0,0,7)){if(o.hp<=0)continue;P.place(o,T+.5);const to=tmp2.subVectors(o.p,s.p),al=to.dot(d);if(al<0||al>3000)continue;to.addScaledVector(d,-al);const l=to.length(),m=o.R+95;if(l<m)dv.addScaledVector(l>1?to.divideScalar(l):to.set(0,1,0),-(m-l)*1.7*Math.min(3,L/Math.max(al,300)))}for(const o of P.trucks){if(o.hide||Math.abs(o.ci-(s.ci||0))>7)continue;const to=tmp2.subVectors(o.p,s.p),al=to.dot(d);if(al<-200||al>3000)continue;to.addScaledVector(d,-al);const l=to.length();if(l<210)dv.addScaledVector(l>1?to.divideScalar(l):to.set(0,1,0),-(210-l)*2.2)}aim.add(dv.clampLength(0,2200))}
      s.close=this.ships.some(q=>(q.human)&&!s.human&&q.stage===s.stage&&q.p.distanceTo(s.p)<5000);
      if(s.fdens>.2&&s.close){const sp=s.v.length()||1,d=s.v.clone().divideScalar(sp),ah=s.p.clone().addScaledVector(d,sp*.5);const dv=new V3();P.rocks(ah,720,T,(c,r)=>{const to=c.clone().sub(s.p),al=to.dot(d);if(al>0&&al<1100){const o=to.addScaledVector(d,-al),l=o.length(),m=r+46;if(l<m)dv.addScaledVector(o.divideScalar(l||1),-(m-l)*(1.3-al/1100)*9)}});aim.add(dv.clampLength(0,2600))}
      for(const e of P.events)if(e.id==='grb'&&T>e.t0-3&&T<e.t0+4.3){tmp.subVectors(s.p,e.c);const al=tmp.dot(e.dir),r=tmp.addScaledVector(e.dir,-al);if(r.length()<e.w*1.35)aim.copy(s.p).addScaledVector(r.normalize(),2600).addScaledVector(s.fwd,1500)}
      // gentle pack keeping around the best human
      // Rivals stay in sight: those far behind push harder and those far ahead ease off. In between, and over the last stretch, they just race.
      const hs=this.ships.filter(q=>q.human&&!q.gone);let gap=0;if(s.ai&&hs.length&&this.o.adapt!==false&&!hs.every(h=>h.done)){const lead=Math.max(...hs.map(h=>h.done?0:h.prog)),d=s.prog-lead,ends=smooth(.86,.97,lead/this.total);if(d<-1700)gap=Math.min(.62,(-1700-d)/5200);else if(d>2600)gap=-Math.min(.3,(d-2600)/6500);gap*=1-ends*.75}
      s.rub=damp(s.rub||1,(s.ai?this.cls.ai*s.skill*(PACE[P.id]||1):.8)*(1+gap),1,.1);
      // now and then one behind you takes a shot
      if(s.ai&&this.t>14&&(s.atk-=.1)<=0){const h=hs.find(h=>!h.remote&&h.stage===s.stage&&h.dead<=0&&!h.done&&!(h.lockT>0)&&(tmp.subVectors(h.p,s.p).length()<2800)&&tmp.length()>260&&tmp.normalize().dot(s.fwd)>.93);if(h&&!(this.lockCd>this.t)){this.lockCd=this.t+7;s.atk=R.range(13,26);h.lockT=1.7;h.lockBy=s;this.emit('lockon',h,{by:s})}else s.atk=1.5}
      const [e0,s0]=[s.heat>.72,s.shield<.45||s.warn?.level>1];s.power=s0?[1,4,1]:e0?[1,1,4]:[4,1,1];
      for(let i=0;i<3;i++)if(s.crew[i].cd<=0&&R()<.012)this.crewCmd(s,i)}
    const l=tmp.subVectors(aim,s.p).normalize().applyQuaternion(qd.copy(s.q).invert()),k=s.warn?.id==='cme'&&s.warn.level===3?2:3.4;
    I.yaw=clamp(l.x*k+(l.z<0?Math.sign(l.x||1):0),-1,1);I.pitch=clamp(-l.y*k,-1,1);I.roll=clamp(-I.yaw*.0+Math.sin(this.t*.4+s.i)*.05,-1,1);
    I.thr=s.done?.35:l.z<.35?.35:1;I.brk=(l.z<-.1||(s.dg<6500&&l.z<.86))&&s.v.length()>650?1:0;if(s.dg<6500&&l.z<.93)I.thr=.45;I.boost=!s.done&&!(s.jam>0)&&l.z>.965&&s.heat<.62+.2*Math.sin(this.t*.23+s.i*2)&&s.fdens<.1&&s.alt>600;I.vent=s.heat>.9;I.repair=s.hull<.45&&s.fdens<.1;I.srb=!s.done&&s.srb>0&&(s.ci||0)>P.course.n*s.srbAt&&l.z>.98;return I}
}
const I_boost=s=>s.in?.boost;
const sv0=s=>s.v.length();
const segD=(a,b,c)=>{const abx=b.x-a.x,aby=b.y-a.y,abz=b.z-a.z,l=abx*abx+aby*aby+abz*abz,t=l?clamp(((c.x-a.x)*abx+(c.y-a.y)*aby+(c.z-a.z)*abz)/l,0,1):0;return Math.hypot(a.x+abx*t-c.x,a.y+aby*t-c.y,a.z+abz*t-c.z)};
// shared with the renderer so what you see is what hits you
export const discN=b=>b.dn;
export const beamAxis=(a,o)=>o.set(Math.cos(a)*.94,.34,Math.sin(a)*.94).normalize();
export const shellR=(e,k)=>e.r0+SHELL[e.id]*Math.max(0,k-(e.id==='supernova'?2.5:1.2));
export const shellW=e=>({cme:4200,nova:4600,kilonova:3800,supernova:6500}[e.id]);
export const cometP=(e,k,o)=>o.copy(e.c).addScaledVector(e.dir,e.v*k);
export const tailDir=(P,e,k,o)=>cometP(e,k,o).sub(P.light.p).normalize();
const NIL={srb:false,fire:false,dodge:false,thr:0,brk:0,pitch:0,yaw:0,roll:0,sx:0,sy:0,boost:false,coast:false};
