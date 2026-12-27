import * as THREE from 'three';
import {Race,Ship,occluded,FWD} from './sim.js';
import {Cosmos,bakeSky} from './cosmos.js';
import {buildShip} from './ship.js';
import {buildCockpit} from './cockpit.js';
import {CLASSES,region,REGIONS,ladder} from './data.js';
import {clamp,damp,smooth,lerp,RNG} from './util.js';
const V=THREE.Vector3,Q=THREE.Quaternion,HALF=new Q().setFromAxisAngle(new V(0,1,0),Math.PI),t1=new V(),t2=new V(),t3=new V(),q1=new Q(),q2=new Q(),ax=new V(0,0,1);
const VIEWS=['chase','cockpit','nose'];
export class Game{
  constructor(R,audio,input,set,hud){
    Object.assign(this,{R,audio,input,set,hud,mode:'off',skies:new Map(),models:[],t:0,msgs:[],hit:0,shake:0,white:0,tun:0,view:0,look:{x:0,y:0},lookAt:{x:0,y:0},cal:0});
    this.far=new THREE.PerspectiveCamera(70,1,60,700000);this.near=new THREE.PerspectiveCamera(70,1,.5,9500);this.inCam=new THREE.PerspectiveCamera(70,1,.02,40);this.inScene=new THREE.Scene();
    this.C=new V();this.camQ=new Q();this.glows=[];this.acc=0;
  }
  // ---------------------------------------------------------------- places and skies
  sky(id){let s=this.skies.get(id);if(!s){s=bakeSky(this.R,id,this.R.quality);this.skies.set(id,s)}return s}
  world(place,nextId){this.detach();this.W?.dispose();const keep=new Set([place.id,nextId,this.keepSky]);for(const [k,s] of this.skies)if(!keep.has(k)){s.dispose();this.skies.delete(k)}
    this.W=new Cosmos(this.R,place,this.sky(place.id),nextId?this.sky(nextId):null,this.R.quality);this.place=place;for(const m of this.models)if(m)this.W.near.add(m);if(!this.glowG){this.glowG=new THREE.PlaneGeometry(1,1)}
    this.R.r.compile(this.W.far,this.far);this.shade=1}
  detach(){for(const m of this.models)m?.parent?.remove(m)}
  clear(){this.detach();for(const m of this.models)m?.userData.dispose();this.models=[];if(this.cock){this.inScene.remove(this.cock);this.cock.userData.dispose();this.cock=null}this.race=null;this.me=null;this.rep=null}
  // ---------------------------------------------------------------- a race
  start(cfg){
    this.clear();this.cfg=cfg;this.mode='race';this.brief=!!cfg.brief;this.over=false;this.paused=false;this.view=this.set.view||0;this.count=cfg.count??3.6;this.lastC=9;this.msgs=[];this.white=1;this.dilLost=0;this.buf=[];this.cap=null;this.best=9;this.hold=0;this.endAt=0;this.turn=false;this.wrongT=0;this.boom=0;this.jump=false;this.acc=0;this.auto=this.set.auto!==false;this.tut=cfg.tutorial?0:-1;this.input.thr=1;
    const ships=cfg.ships.map((s,i)=>new Ship(i,s));this.race=new Race(cfg.route,cfg.seed,CLASSES[cfg.cls],ships,{events:cfg.events!==false,adapt:cfg.adapt,on:(t,s,d)=>this.event(t,s,d)});this.me=ships[cfg.me??0];
    this.models=ships.map(s=>{const m=buildShip(s.spec,{lod:s===this.me&&this.R.quality?0:1});m.add(this.engineGlow(s.spec.paint.glow));return m});
    this.world(this.race.places[0],cfg.route[1]);this.stage=0;this.bakeAt=3;this.camQ.copy(this.me.q);this.C.copy(this.me.p);this.audio.music(cfg.route[0]);this.hud.begin(this);
    this.ghost=cfg.ghost||null;this.gi=0;this.rec=[];this.recT=0;if(VIEWS[this.view]==='cockpit')this.cockpit()}
  engineGlow(c){const m=new THREE.Sprite(this.glowM||(this.glowM=new THREE.SpriteMaterial({map:glowTex(),color:new THREE.Color(1.6,1.9,2.6),blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,sizeAttenuation:true})));m.position.z=-9;m.name='far';return m}
  cockpit(){if(this.cock||!this.me)return;this.cock=buildCockpit(this.me.spec);this.inScene.add(this.cock);this.syncSwitches()}
  syncSwitches(){const u=this.cock?.userData,s=this.me;if(!u||!s.power)return;u.set('assist',s.assist);u.set('approach',s.approach);u.set('lights',1)}
  say(text,sub='',kind='',t=2.4){this.hud.say(text,sub,kind,t)}
  event(t,s,d){const me=this.me,mine=s===me,A=this.audio;
    if(t==='finish'){if(mine){A.play('finish');this.say('Finished '+ord(s.done),'','good',3);this.endAt=this.t+3.2;this.saveGhost()}return}
    if(!mine){if(t==='lost'&&me&&s.stage===me.stage&&s.p.distanceTo(me.p)<16000)this.say(s.name+' is out',(w=>w[0].toUpperCase()+w.slice(1))(d.why.replace(/^You /,'')),'',1.8);return}
    if(t==='pass'){A.play('pass'+d.t);const n=['Wide pass','Clean pass','Close pass','Razor pass'][d.t];this.say(n,d.t?'+'+[0,10,25,50][d.t]+'% speed':'Get closer to steal speed',d.t>1?'good':'',2);this.shake+=d.t*.25;if(d.x<this.best){this.best=d.x;this.capAt=this.t+1.8;this.capInfo={name:d.g.name,x:d.x,alt:d.alt/d.g.b.R,v:s.v.length(),t:d.t,body:d.g.b.id,at:this.t}}}
    if(t==='gate')A.play('pass1',.5);
    if(t==='jump'){A.play('jump');this.white=1.2;this.tun=1;this.jump=true}
    if(t==='launch'){A.play('boost');this.say('Perfect launch','','good',1.4)}
    if(t==='wall'){A.play('wall');this.shake+=.5;this.say('Barrier','Stay on the arrows','bad',1.1)}
    if(t==='hit'){A.play('hit',clamp(d.a*3,.4,1));this.hit=1;this.shake+=1.2;this.say(d.why,'','bad',1.4)}
    if(t==='lost'){A.play('lost');this.hit=1;this.shake+=2;this.say('Ship lost',d.why,'bad',2.8)}
    if(t==='respawn'){A.play('respawn');this.camQ.copy(s.q)}
    if(t==='overheat'){A.play('overheat');this.say('Boost locked','Too hot. Vent with '+this.input.key('vent'),'bad',2.2)}
    if(t==='vent')A.play('vent');if(t==='crew'){A.play('crew');this.say(d.c.active.name,d.c.name,'good',1.5)}if(t==='ping')A.play('ping',.7);if(t==='crest')A.play('crest');
    if(t==='blind'){A.play('blind');this.white=.8}if(t==='safe')this.say('Shielded by '+d.by,'','good',2);if(t==='repair')this.say('Repairing','Your engineer has left the station','',1.6);if(t==='block')this.say('Hard Flash took the hit','','good',1.6);
    if(t==='event'){A.play(d.L.threat>3?'alarm':'warn');if(d.id==='merger')A.play('chirp');if(d.id==='supernova'||d.id==='nova'||d.id==='kilonova')this.boom=d.t0+this.race.enter[s.stage]}}
  command(c){const s=this.me,r=this.race;if(this.mode!=='race'||!s||s.done)return;
    const pw=(a,n)=>{s.power=a;this.auto=false;this.audio.play('switch');this.say(n,'','',.9)};
    if(c==='vent')this.once='vent';if(c==='repair'){this.once2='repair';if(s.hull>=.97)this.say('Hull is fine','','',.9)}
    if(/^crew\d$/.test(c)){if(!r.crewCmd(s,+c[4]-1))this.audio.play('no')}
    if(c==='pe')pw([4,1,1],'Power to engines');if(c==='ps')pw([1,4,1],'Power to shields');if(c==='pc')pw([1,1,4],'Power to cooling');if(c==='pb')pw([2,2,2],'Power balanced');
    if(c==='assist'){s.assist=!s.assist;this.audio.play('switch');this.say('Flight assist '+(s.assist?'on':'off'),s.assist?'':'You will drift','',1.4);this.syncSwitches()}if(c==='approach'){s.approach=!s.approach;this.audio.play('switch');this.say('Approach assist '+(s.approach?'on':'off'),'','',1.4);this.syncSwitches()}
    if(c==='view'){this.view=(this.view+1)%3;this.set.view=this.view;this.look.x=this.look.y=0;if(VIEWS[this.view]==='cockpit')this.cockpit()}if(c==='hud')this.hud.toggle()}
  // the point to fly at: beside the body, on whichever side you are already heading
  aim(s,o,wide=0){this.aim0(s,o,wide);const g=this.place?.gates[s.gate];if(!this.place||s.stage>=this.race.places.length)return o;
    // if another world is in the way, aim round the edge of it on the shorter side
    for(const b of this.race.places[s.stage].bodies){if(g&&b===g.b)continue;const d=new V().subVectors(o,s.p),L=d.length(),to=new V().subVectors(b.p,s.p),D=to.length();if(L<1)break;d.divideScalar(L);const al=to.dot(d),m=b.bh?b.R*4.4:b.star?b.R*1.15+700:b.compact?1500:b.R*1.1+260;if(al<=0||al>L)continue;const off=d.clone().multiplyScalar(al).sub(to);if(off.length()>=m)continue;to.divideScalar(D);off.addScaledVector(to,-off.dot(to));if(off.lengthSq()<1)off.set(0,1,0).addScaledVector(to,-to.y);off.normalize();if(D>m*1.04)o.copy(b.p).addScaledVector(off,Math.min(D*m/Math.sqrt(D*D-m*m),m*4));else o.copy(s.p).addScaledVector(off,6000).addScaledVector(to,-1500)}
    return o}
  aim0(s,o,wide=0){const g=s.stage<this.race.places.length?this.race.places[s.stage].gates[s.gate]:null;if(!g)return o;if(!g.b)return o.copy(g.p);const b=g.b.p,to=t1.subVectors(b,s.p),L=to.length(),to1=to.divideScalar(L||1),al=1;o.copy(g.p).sub(b);o.addScaledVector(to1,-o.dot(to1));if(o.length()<g.base*.05||al<=0){o.copy(g.p).sub(b);o.addScaledVector(to1,-o.dot(to1))}
    if(o.lengthSq()<1)o.set(0,1,0);const rr=g.base+g.sc*(g.b.bh?.95:g.b.star||g.b.compact?.85:.6)+g.sc*wide;/* already at the right height: carry on round and ease outward, so you swing past instead of circling in */if(L<rr*1.08){const w=new V().copy(FWD).applyQuaternion(s.q);w.addScaledVector(to1,-w.dot(to1));if(w.lengthSq()<.01)w.copy(g.p).sub(s.p).addScaledVector(to1,-t3.copy(g.p).sub(s.p).dot(to1));if(w.lengthSq()<.01)w.set(0,1,0);return o.copy(s.p).addScaledVector(w.normalize(),9000).addScaledVector(to1,-9000*clamp(.22+(rr-L)/g.sc*.9,.1,1.2))}/* aim along the tangent so the line really clears the body */o.setLength(L>rr*1.03?Math.min(L*rr/Math.sqrt(L*L-rr*rr),rr*4):rr*4);return o.add(b)}
  control(dt){const s=this.me,I=this.input.read(dt);this.I=I;this.I0=I;const r=this.race;
    if(s.assist&&!s.done){const pl=r.places[s.stage],co=pl.course,a=I.align&&!this.turn?this.aim(s,this.av||(this.av=new V())):(this.av||(this.av=new V())).copy(co.p[Math.min(co.n,(s.ci||0)+Math.round(clamp(s.v.length()*1.5/420,4,16)))]),l=t1.subVectors(a,s.p).normalize().applyQuaternion(q1.copy(s.q).invert());const idle=Math.abs(I.yaw)+Math.abs(I.pitch)<.08;
      // facing the wrong way: say so, then turn the ship round for them
      if(r.go){const bad=(s.along??1)<-.05||(s.edge>.88&&s.along<.4);this.wrongT=bad?(this.wrongT||0)+dt:0;if(this.wrongT>1.3&&!this.turn){this.turn=true;this.audio.play('alarm')}if(this.turn&&(s.along??1)>.75)this.turn=false}
      if(this.turn||I.align||(this.set.guide!==false&&idle)){const k=this.turn||I.align?3.2:2.4,m=this.turn||I.align?1:.7;if(this.turn){I.boost=false;I.brk=l.z<0?1:0}I.yaw=clamp(l.x*k+(l.z<0?Math.sign(l.x||1):0),-m,m);I.pitch=clamp(-l.y*k,-m,m)}
      if(this.set.level!==false&&!I.roll&&!I.coast){const up=t1.set(0,1,0).applyQuaternion(s.q).y,left=t2.set(1,0,0).applyQuaternion(s.q).y;if(Math.hypot(up,left)>.25)I.roll=clamp(-Math.atan2(left,up)*1.3,-.55,.55)}}
    I.vent=this.once==='vent';I.repair=this.once2==='repair';this.once=this.once2=null;
    if(this.auto){s.power=s.shield<.35?[1,4,1]:s.heat>.7?[2,1,3]:[3,2,1];if(s.heat>.9&&!I.boost)I.vent=true;if(s.hull<.5&&s.repair<=0&&(!s.warn||s.warn.level<2))I.repair=true}
    this.hold=I.respawn?this.hold+dt:0;if(this.hold>.7&&s.dead<=0){this.hold=0;r.lose(s,'You called for a respawn',1)}return I}
  tick(dt){const r=this.race,s=this.me;
    if(!r.go){this.count-=dt;r.count=this.count;const c=Math.ceil(this.count);if(c!==this.lastC&&c<=3&&c>0){this.audio.play('count');this.hud.big(c)}this.lastC=c;if(this.count<=0){r.go=true;this.audio.play('go');this.hud.big('Go')}}
    const inp={};inp[s.i]=this.control(dt);r.step(dt,inp);if(r.go&&!s.done)this.dilLost+=dt*(1-s.dil);
    if(this.boom&&r.t>this.boom){this.boom=0;this.audio.play('boom')}
    this.recT-=dt;if(this.recT<=0&&r.go){this.recT=.05;this.buf.push({st:s.stage,p:s.p.clone(),q:s.q.clone(),v:s.v.clone(),T:r.clock(s.stage),b:s.boosting,th:s.thr});if(this.buf.length>130)this.buf.shift();if(!s.done&&(this.gn=(this.gn||0)+1)%5===0&&this.rec.length<3200)this.rec.push([s.stage,...s.p.toArray().map(Math.round)])}
    if(this.capAt&&this.t>this.capAt){this.capAt=0;this.cap={...this.capInfo,f:this.buf.filter(b=>b.st===s.stage)}}}
  saveGhost(){this.ghostOut={t:this.me.time,p:this.rec}}
  // ---------------------------------------------------------------- one frame
  frame(dt){this.t+=dt;const s=this.me;if(this.mode==='off')return;this.white=Math.max(0,this.white-dt*1.3);this.tun=Math.max(0,this.tun-dt*.55);this.hit=Math.max(0,this.hit-dt*2.2);this.shake=Math.min(2.5,this.shake*Math.exp(-dt*4));
    if(this.mode==='race'){if(!this.paused&&!this.brief){this.acc=Math.min(this.acc+dt,.1);while(this.acc>=1/60){this.tick(1/60);this.acc-=1/60;if(this.jump)break}}
      if(this.jump){this.jump=false;this.stage=s.stage;const nx=this.cfg.route[s.stage+1];this.world(this.race.places[s.stage],nx);this.bakeAt=this.t+5;this.camQ.copy(s.q);this.audio.music(this.cfg.route[s.stage]);this.hud.place(this.place,s.stage,this.cfg.route.length)}
      if(this.bakeAt&&this.t>this.bakeAt){this.bakeAt=0;const id=this.cfg.route[this.stage+2];this.keepSky=id;if(id)this.sky(id)}
      if(this.endAt&&this.t>this.endAt){this.endAt=0;this.onEnd?.()}
      this.drawRace(dt)}
    else if(this.mode==='replay')this.drawReplay(dt);else if(this.mode==='title')this.drawTitle(dt)}
  drawRace(dt){const r=this.race,s=this.me,I=this.I||{},calm=!!this.set.calm,view=VIEWS[this.view],a=this.acc;const P=t1.copy(s.p).addScaledVector(s.v,s.dead>0||!r.go?0:a).clone(),sp=s.v.length(),vk=clamp(sp/2600,0,1.6);
    this.camQ.slerp(s.q,1-Math.exp(-dt*(view==='chase'?5.2:40)));const f=t2.copy(FWD).applyQuaternion(this.camQ).clone(),u=new V(0,1,0).applyQuaternion(this.camQ),m=this.models[s.i],len=m.userData.len||16;
    let fov=calm?70:66+vk*9+s.boosting*7,q=this.camQ.clone();if(this.R.W<this.R.H)fov+=16;
    if(view==='chase'){this.dist=damp(this.dist||30,len*1.3+(calm?0:s.boosting*4+vk*3),3,dt);this.C.copy(P).addScaledVector(f,-this.dist).addScaledVector(u,len*.34);q.multiply(q1.setFromAxisAngle(t3.set(1,0,0),.02));if(I.back){this.C.copy(P).addScaledVector(f,this.dist).addScaledVector(u,len*.3);q.multiply(HALF)}}
    else{const e=m.userData.eye||[0,1.4,3];this.C.copy(P).add(t3.set(...(view==='nose'?[0,.6,len*.6]:e)).applyQuaternion(s.q));q.copy(s.q);if(this.lookT>0&&(this.lookT-=dt)<=0)this.lookAt.x=this.lookAt.y=0;this.look.x=damp(this.look.x,I.back?Math.PI*.8:this.lookAt.x,7,dt);this.look.y=damp(this.look.y,this.lookAt.y,7,dt)}
    this.shipQ=q.clone();if(!calm&&view!=='cockpit'){const k=(this.shake+s.strain*.35+s.fdens*.05+s.boosting*.12)*.006;q.multiply(q1.set(k*Math.sin(this.t*43),k*Math.sin(this.t*37+1),k*.6*Math.sin(this.t*51+2),1).normalize())}
    const cq=q.multiply(HALF);if(view==='cockpit')cq.multiply(q1.setFromEuler(new THREE.Euler(this.look.y,this.look.x,0,'YXZ')));
    // ships
    for(const o of r.ships){const g=this.models[o.i],same=o.stage===s.stage&&o.dead<=0&&!o.gone&&!(o.done&&o!==s&&r.t-o.time>4);let vis=same&&!(o===s&&view!=='chase');const p=o===s?P:t1.copy(o.p).addScaledVector(o.v,r.go?a:0);const d=p.distanceTo(this.C);if(vis&&d>9000)vis=false;if(vis&&d>400&&(this.t*8+o.i|0)%4===0)o.hid=!!occluded(this.place,this.C,p);if(o.hid&&d>400)vis=false;g.visible=vis;if(!vis)continue;
      g.position.subVectors(p,this.C);const st=o.in||{},bk=o.bank=damp(o.bank||0,clamp(-(st.yaw||0)*.62,-.7,.7),4,dt);g.quaternion.copy(o.q).multiply(q1.setFromAxisAngle(ax,bk));const gl=g.children[g.children.length-1];gl.visible=o===s?true:d>120;if(o===s)gl.scale.setScalar(1.3+1.5*o.thr+3*o.boosting+Math.sin(this.t*39)*.12);else if(gl.visible)gl.scale.setScalar(clamp(d*.022,4,150)*(.6+o.boosting*.7));
      g.userData.update(dt,{thr:o.thr,boost:o.boosting,heat:o.heat,steer:[st.pitch||0,st.yaw||0,st.roll||0],hull:o.hull,t:this.t+o.i,shield:o.sh>0?1:0})}
    if((this.sht=(this.sht||0)-dt)<=0){this.sht=.15;this.shT=occluded(this.place,s.p,this.place.light.p,this.place.light)?.12:1}this.shade=damp(this.shade,this.shT,3,dt);
    const layers=[];if(view==='cockpit'&&this.cock){const c=this.cock.userData;c.update(dt,this.cockState(s));this.inCam.quaternion.copy(HALF).multiply(q1.setFromEuler(new THREE.Euler(this.look.y,this.look.x,0,'YXZ')));this.inScene.environment=this.W.near.environment;this.inScene.environmentIntensity=.5;this.inScene.environmentRotation.setFromQuaternion(q2.copy(s.q));layers.push([this.inScene,this.inCam]);fov=Math.max(fov*.95,66)}
    const near=s.near?.bh?smooth(6,1.5,s.alt/s.near.R):0;this.nearK=near;this.render(dt,cq,fov,s.v,s.gate,r.clock(s.stage),layers,{focus:view==='chase'?this.models[s.i].position:new V(),wave:calm?0:s.wave*.6,tun:Math.max(calm?0:s.strain*.6,near*.55),white:clamp(Math.max(this.white,(s.wash||0)*.5*(calm?.3:1)),0,1),red:s.dead>0?.35:0,blur:calm?0:clamp((s.boosting*.5+vk*.18+this.tun)*.9,0,1),noise:s.blind>0?.5:0,hit:calm?0:this.hit*.5,sat:1-near*.25,dust:s.warn?.id==='meteoroid'&&s.warn.level>1?.4:s.fdens*.12});
    this.audio.engine(!s.done||r.t-s.time<4,sp/20,s.thr,s.boosting>.5,true,near);this.hud.update(this,dt)}
  cockState(s){const r=this.race,G=this.place.gates[s.gate],iq=q2.copy(s.q).invert(),dir=(p,k)=>{const v=t1.subVectors(p,s.p),d=v.length();v.normalize().applyQuaternion(iq);return{x:v.x,y:v.y,z:v.z,k,d:clamp(d/40000,0,1)}};if(!this.rad||(this.rt=(this.rt||0)+1)%8===0){this.rad=[dir(G.p,'gate'),...r.ships.filter(o=>o!==s&&o.stage===s.stage&&!o.done).map(o=>dir(o.p,'racer')),...this.place.bodies.slice(0,6).map(b=>dir(b.p,'body'))]}
    const l=t2.copy(this.W.sunDir||FWD).applyQuaternion(q2.copy(s.q).invert());return {speed:s.v.length()*20,vmax:s.cap*20,thr:s.thr,boost:s.boosting,heat:s.heat,shield:s.shield,hull:s.hull,g:s.g,rank:s.rank,racers:r.ships.length,gate:{name:G.name,dist:(s.dg||0)*20,eta:(s.dg||0)/Math.max(s.v.length(),1)},stage:s.stage+1,stages:r.places.length,power:s.power,assist:s.assist,approach:s.approach,warn:s.warn,crewCd:s.crew.map(c=>c.cd>0?c.cd/(c.max||30):0),steer:[this.I?.pitch||0,this.I?.yaw||0,this.I?.roll||0],region:this.place.def.place,clock:r.t,dil:s.dil,threat:(s.warn?.level||0)/3,body:s.near?{name:s.near.name,dist:s.alt*20,g:s.near.g/300}:{name:'',dist:0,g:0},radar:this.rad,light:'#'+this.W.sc.getHexString(),lightDir:[l.x,l.y,l.z],t:this.t}}
  render(dt,q,fov,vel,cur,T,layers,fx){const R=this.R,asp=R.W/R.H,W=this.W;for(const c of [this.far,this.near,this.inCam]){c.fov=c===this.inCam?Math.min(fov,78):fov;c.aspect=asp;c.updateProjectionMatrix()}this.far.quaternion.copy(q);this.near.quaternion.copy(q);this.far.updateMatrixWorld();this.near.updateMatrixWorld();
    if(layers.length){this.far.fov=this.near.fov=this.inCam.fov;this.far.updateProjectionMatrix();this.near.updateProjectionMatrix()}
    W.update(dt,T,this.C,this.far,vel,cur,R.d*1.15,{dust:fx.dust||0,calm:!!this.set.calm,focus:fx.focus,shade:this.shade??1,at:this.mode==='race'&&this.me&&!this.me.done?this.me.ci||0:null});const sd=t1.copy(W.sunDir).multiplyScalar(1000).project(this.far),front=t2.copy(W.sunDir).dot(t3.set(0,0,-1).applyQuaternion(q))>0,vis=front&&Math.abs(sd.x)<1.3&&Math.abs(sd.y)<1.3&&(this.shT??1)>.5&&!layers.length;
    R.draw([[W.far,this.far],[W.near,this.near],...layers],null,{time:this.t%100,expo:1.05,bloom:.13,vig:.3,sun:vis?{x:sd.x*.5+.5,y:sd.y*.5+.5}:null,suncol:W.sc,...fx})}
  project(p,o){const v=t1.subVectors(p,this.C),z=t2.set(0,0,-1).applyQuaternion(this.far.quaternion).dot(v);v.project(this.far);o.x=(v.x*.5+.5)*this.R.cw;o.y=(.5-v.y*.5)*this.R.ch;o.back=z<=0;o.on=z>0&&Math.abs(v.x)<1&&Math.abs(v.y)<1;return o}
  // ---------------------------------------------------------------- closest pass, shown again behind the results
  replay(){const c=this.cap;if(!c||!c.f.length||this.race.places.length<=c.f[0].st)return false;const P=this.race.places[c.f[0].st];if(this.place!==P)this.world(P,this.cfg.route[c.f[0].st+1]);this.mode='replay';this.rp=0;this.rcut=0;const b=P.body(c.body);let k=0,m=1e12;c.f.forEach((x,i)=>{const d=x.p.distanceTo(b.p);if(d<m){m=d;k=i}});this.rb=b;this.rk=k;const h=c.f[k],o=h.p.clone().sub(b.p).normalize(),v=h.v.clone().normalize();this.rcam=h.p.clone().addScaledVector(o,54).addScaledVector(v,46).addScaledVector(new V().crossVectors(o,v),22);return true}
  drawReplay(dt){const c=this.cap,f=c.f,s=this.me;const slow=smooth(26,3,Math.abs(this.rp-this.rk));this.rp+=dt*20*lerp(.8,.16,slow);if(this.rp>=f.length-1.01)this.rp=Math.max(0,this.rk-34);const i=Math.floor(this.rp),k=this.rp-i,a=f[i],b=f[i+1]||a,p=a.p.clone().lerp(b.p,k),q=a.q.clone().slerp(b.q,k);for(const m of this.models)m.visible=false;const m=this.models[s.i];m.visible=true;this.C.copy(this.rcam);
    const d=p.distanceTo(this.C);m.position.subVectors(p,this.C);m.quaternion.copy(q);m.children[m.children.length-1].visible=false;m.userData.update(dt*.3,{thr:a.th,boost:a.b,heat:.5,steer:[0,0,0],hull:1,t:this.t,shield:0});
    const M=new THREE.Matrix4().lookAt(this.C,p.clone().lerp(this.rb.p,.0),p.clone().sub(this.rb.p).normalize()),cq=new Q().setFromRotationMatrix(M);this.render(dt,cq,clamp(3200/Math.max(d,34),13,62),a.v.clone().multiplyScalar(.2),99,lerp(a.T,b.T,k),[],{focus:m.position,blur:0,vig:.45});this.audio.engine(false,0,0,false,true,0)}
  // ---------------------------------------------------------------- behind the menu
  title(spec,id='twins'){this.mode='title';const r=new Race([id],1,CLASSES[1],[new Ship(0,{name:'',spec,human:true})],{events:false});this.clear();this.race=null;this.models=[buildShip(spec,{lod:this.R.quality?0:1})];this.world(r.places[0],null);const b=this.place.body('cyg');this.tb=b;this.tp=b.p.clone().add(new V(3.4,2.9,8.6).multiplyScalar(1000));this.tt=0}
  setTitleShip(spec){if(this.mode!=='title')return;const o=this.models[0];o?.parent?.remove(o);o?.userData.dispose();this.models=[buildShip(spec,{lod:this.R.quality?0:1})];this.W.near.add(this.models[0])}
  drawTitle(dt){this.tt+=dt;const m=this.models[0],to=this.tb.p.clone().sub(this.tp).normalize(),side=new V(0,1,0).cross(to).normalize(),up=to.clone().cross(side),w=this.R.W/this.R.H,a=Math.sin(this.tt*.045)*.16;
    this.C.copy(this.tp);const port=w<1;m.position.copy(to).multiplyScalar(port?46:37).addScaledVector(side,port?1:-1.2+a*3).addScaledVector(up,port?3.5:-3.0+Math.sin(this.tt*.21)*.18);const dir=to.clone().multiplyScalar(.72).addScaledVector(side,-.75+a*.4).addScaledVector(up,.16).normalize();const Mx=new THREE.Matrix4().lookAt(dir,new V(),up);m.quaternion.setFromRotationMatrix(Mx).multiply(q1.setFromAxisAngle(ax,Math.sin(this.tt*.17)*.05-.14));m.visible=true;
    m.userData.update(dt,{thr:.45,boost:0,heat:.45,steer:[0,Math.sin(this.tt*.3)*.1,0],hull:1,t:this.t,shield:0});const look=to.clone().addScaledVector(side,port?0:.40).addScaledVector(up,port?.16:-.02);const q=new Q().setFromRotationMatrix(new THREE.Matrix4().lookAt(new V(),look,up));this.shade=1;this.render(dt,q,port?66:48,to.clone().multiplyScalar(40),99,this.tt,[],{focus:m.position,vig:.35,blur:0});this.audio.engine(false,0,0,false,true,0)}
}
export const ord=n=>n+(['th','st','nd','rd'][(n%100>>3^1&&n%10)]||'th');
let GT;function glowTex(){if(GT)return GT;const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.1,'rgba(255,255,255,.55)');r.addColorStop(.25,'rgba(255,255,255,.12)');r.addColorStop(.55,'rgba(255,255,255,.02)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return GT=new THREE.CanvasTexture(c)}
