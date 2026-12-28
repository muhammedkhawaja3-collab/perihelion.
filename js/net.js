import {Vector3,Quaternion} from 'three';
import {unpackSpec,packSpec,CLASSES,REGIONS,cleanName,TEAMS} from './data.js';
import {clamp} from './util.js';
import {joinRoom,IN_CLAUDE} from './rooms.js';
// Online play. Every player flies their own ship; the host also flies the computer rivals.
// Nothing received is trusted: numbers are clamped, text is trimmed, ships are rebuilt from known parts.
const num=(v,a,b,d=0)=>typeof v==='number'&&Number.isFinite(v)?clamp(v,a,b):d,q1=(v,k=1)=>Math.round(v*k)/k;
export class Net{
  constructor(){this.state='idle';this.players=[];this.last=new Map();this.onChange=()=>{}}
  async ready(){if(this.room)return true;if(!IN_CLAUDE()){this.room={join:joinRoom};return true}if(!window.claude?.use)return false;try{this.room=await Promise.race([window.claude.use('room'),new Promise(r=>setTimeout(()=>r(null),9000))])}catch{this.room=null}return !!this.room}
  async join(code,me,create){if(!await this.ready())throw new Error('offline');this.code=code;this.nr=await this.room.join('ph-'+code.toLowerCase(),create);this.t0=this.nr.t0||Date.now();this.state='lobby';this.last.clear();this.raceId=null;
    await this.nr.presence({n:me.name,s:packSpec(me.spec),tm:me.team,t0:this.t0,rd:0,ld:null,cfg:null,p:null,bt:null,en:null});
    this.off=this.nr.onPeers(()=>{if(this.nr)this.sync()},()=>{this.state='lost';this.onChange()})}
  leave(){try{this.off?.();this.nr?.leave().catch(()=>{})}catch{}this.nr=null;this.state='idle';this.cfg=null;this.raceId=null;this.players=[]}
  set(p){return this.nr?.presence(p).catch(()=>{})}
  sync(){const ps=this.nr.peers().filter(p=>p.kind==='viewer'&&p.presence?.t0);
    this.players=ps.map(p=>({peer:p.peer,me:p.sameTab,name:cleanName(p.presence.n),spec:unpackSpec(p.presence.s),team:TEAMS.some(t=>t.id===p.presence.tm)?p.presence.tm:'',t0:num(p.presence.t0,0,9e15),rd:!!p.presence.rd,ld:String(p.presence.ld||'').slice(0,24),raw:p.presence})).sort((a,b)=>a.t0-b.t0||(a.peer<b.peer?-1:1)).slice(0,8);
    this.host=this.players[0];this.isHost=!!this.host?.me;const c=this.host?.raw.cfg;
    if(c&&typeof c==='object'){const r=(Array.isArray(c.r)?c.r:[]).filter(id=>REGIONS.some(q=>q.id===id)).slice(0,9);this.cfg={route:r.length?r:['near','twins'],cls:Math.floor(num(c.c,0,CLASSES.length-1,1)),bots:Math.floor(num(c.b,0,7)),seed:Math.floor(num(c.sd,1,1e6,1)),id:c.id?String(c.id).slice(0,24):null,order:Array.isArray(c.o)?c.o.slice(0,8).map(String):[],go:!!c.go}}
    this.onChange()}
  begin(id){this.raceId=id;this.set({p:null,bt:null,en:null})}
  // [ship, stage, x,y,z, vx,vy,vz, q*1000 x4, throttle, gate, flags, finish time]
  pack(s){return [s.i,s.stage,q1(s.p.x),q1(s.p.y),q1(s.p.z),q1(s.v.x),q1(s.v.y),q1(s.v.z),q1(s.q.x*1000),q1(s.q.y*1000),q1(s.q.z*1000),q1(s.q.w*1000),q1(s.thr,10),s.gate,(s.dead>0?1:0)|(s.boosting>.5?2:0),s.done?q1(s.time,100):0,s.shot?s.shot.i:-1,s.shot?s.shot.n:0]}
  push(race){const now=performance.now();if(now-(this.lt||0)<100)return;this.lt=now;const m={rid:this.raceId,p:null,bt:null};for(const s of race.ships){if(s.remote)continue;if(s.human)m.p=this.pack(s);else (m.bt=m.bt||[]).push(this.pack(s))}if(this.isHost)m.en=race.enter.map(e=>e==null?-1:q1(e,100));this.set(m)}
  pull(race){for(const p of this.players){if(p.me||p.raw.rid!==this.raceId||p.raw===this.last.get(p.peer))continue;this.last.set(p.peer,p.raw);const host=p.peer===this.host?.peer;
      // the host's clock for each place wins, so everyone meets the same event at the same moment
      if(host&&Array.isArray(p.raw.en))p.raw.en.slice(0,race.enter.length).forEach((e,i)=>{const t=num(e,-1,1e5,-1);if(t>=0)race.open(i,t)});
      for(const a of [p.raw.p,...(host&&Array.isArray(p.raw.bt)?p.raw.bt.slice(0,8):[])]){if(!Array.isArray(a))continue;const s=race.ships[Math.floor(num(a[0],0,7,-1))];if(!s||!s.remote||(s.peer?s.peer!==p.peer:!host))continue;
        const n=s.net||(s.net={p:new Vector3(),v:new Vector3(),q:new Quaternion(),stage:0,thr:0,age:0});const L=4e5,Vm=2e4;n.stage=Math.floor(num(a[1],0,race.places.length-1));n.p.set(num(a[2],-L,L),num(a[3],-L,L),num(a[4],-L,L));n.v.set(num(a[5],-Vm,Vm),num(a[6],-Vm,Vm),num(a[7],-Vm,Vm));n.q.set(num(a[8],-1e3,1e3),num(a[9],-1e3,1e3),num(a[10],-1e3,1e3),num(a[11],-1e3,1e3,1e3));if(n.q.lengthSq()<1)n.q.set(0,0,0,1);n.q.normalize();n.thr=num(a[12],0,2);n.age=0;
        s.gate=Math.floor(num(a[13],0,race.places[n.stage].gates.length-1));const f=Math.floor(num(a[14],0,255));s.dead=f&1?1:0;s.boosting=f&2?1:0;const t=num(a[15],0,1e5);if(t&&!s.done){s.done=++race.finishers;s.time=t;race.emit('finish',s)}
        // another player's laser: this computer decides whether its own ship was hit
        const hit=Math.floor(num(a[17],0,1e6));if(hit>(s.shotSeen??hit)){const me=race.ships[Math.floor(num(a[16],0,7,-1))];if(me&&!me.remote)race.zapped(me,s.name)}s.shotSeen=hit}}}
}
export const newCode=()=>{const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return [...Array(5)].map(()=>a[Math.floor(Math.random()*a.length)]).join('')};
