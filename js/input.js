import {clamp,damp} from './util.js';
// Every command, its default key and what it does. basic = shown from the first race.
export const CMDS=[
 ['go','Go. Hold to fly forward',['KeyW'],1],['brake','Brake',['KeyS'],1],['left','Turn left',['KeyA','ArrowLeft'],1],['right','Turn right',['KeyD','ArrowRight'],1],
 ['up','Nose up',['ArrowUp'],1],['down','Nose down',['ArrowDown'],1],['boost','Boost. Uses fuel',['Space'],1],['srb','Booster rockets. One burn per place',['KeyG'],1],['fire','Laser. Hold to fire (or left mouse button)',['KeyE'],1],['dodge','Dodge roll',['KeyQ'],1],['align','Hold to point at the next target',['KeyF'],1],
 ['vent','Vent heat',['KeyC']],['repair','Send the engineer to repair',['KeyR']],['crew1','First crew command',['Digit1']],['crew2','Second crew command',['Digit2']],['crew3','Third crew command',['Digit3']],
 ['pe','Power to engines',['Digit4']],['ps','Power to shields',['Digit5']],['pc','Power to cooling',['Digit6']],['pb','Balance power',['Digit7']],
 ['view','Change view: outside, cockpit, nose',['KeyV']],['back','Look behind',['KeyB']],['route','Show the whole route',['Tab']],
 ['coast','Hold to coast: turn without changing course',['KeyT']],['rollL','Roll left',['KeyZ']],['rollR','Roll right',['KeyX']],['slideL','Slide left',['KeyJ']],['slideR','Slide right',['KeyL']],['slideU','Slide up',['KeyI']],['slideD','Slide down',['KeyK']],
 ['assist','Flight assist on or off',['KeyY']],['approach','Approach assist on or off',['KeyH']],['hud','Hide the display',['KeyP']],['respawn','Hold to respawn',['Backspace']],['pause','Pause',['Escape']]];
const NAMES={Space:'Space',ShiftLeft:'Shift',ShiftRight:'Right Shift',Escape:'Esc',Backspace:'Backspace',Tab:'Tab',Equal:'+',Minus:'-',ArrowUp:'Up',ArrowDown:'Down',ArrowLeft:'Left',ArrowRight:'Right',Enter:'Enter'};
export const keyName=c=>NAMES[c]||String(c).replace(/^(Key|Digit|Numpad)/,'');
const HOLD=new Set(['go','fire','up','down','left','right','boost','brake','align','back','coast','rollL','rollR','slideL','slideR','slideU','slideD','thrU','thrD','respawn','route']);
export class Input{
  constructor(set){this.set=set;this.down=new Set();this.on=()=>{};this.live=false;this.m={x:0,y:0};this.t={x:0,y:0,id:null,boost:false,brake:false,go:false,fire:false};this.pad={};this.x=this.y=0;this.thr=1;this.map={};this.rebuild();
    addEventListener('keydown',e=>{if(this.catch){e.preventDefault();const f=this.catch;this.catch=null;f(e.code);return}if(!this.live||e.metaKey||e.ctrlKey||e.altKey)return;if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName||''))return;const c=this.map[e.code];if(!c)return;if(this.paused&&c!=='pause')return;e.preventDefault();if(e.repeat)return;this.down.add(c);if(!HOLD.has(c))this.on(c)});
    addEventListener('keyup',e=>{const c=this.map[e.code];if(c)this.down.delete(c)});addEventListener('blur',()=>this.down.clear());
    addEventListener('mousemove',e=>{this.m.x=clamp((e.clientX/innerWidth-.5)*2.6,-1,1);this.m.y=clamp((e.clientY/innerHeight-.5)*2.6,-1,1)});}
  rebuild(){this.map={};for(const [id,,keys] of CMDS)for(const k of this.set.keys?.[id]?[this.set.keys[id]]:keys)this.map[k]=id}
  key(id){const c=CMDS.find(q=>q[0]===id);return keyName(this.set.keys?.[id]||c[2][0])}
  gamepad(){const g=[...(navigator.getGamepads?.()||[])].find(p=>p&&p.connected);if(!g)return null;const b=i=>!!g.buttons[i]?.pressed,dz=v=>Math.abs(v)<.12?0:(v-Math.sign(v)*.12)/.88;const o={go:b(7),fire:b(5),x:dz(g.axes[0]||0),y:dz(g.axes[1]||0),sx:dz(g.axes[2]||0),sy:dz(g.axes[3]||0),boost:b(0),brake:b(1)||b(6),coast:false,align:b(10),roll:0};
    const ed={4:'dodge',2:'vent',3:'view',8:'srb',9:'pause',11:'repair',12:'crew1',13:'crew3',14:'crew2',15:'vent'};for(const i in ed){if(b(+i)&&!this.pad[i])this.on(ed[i]);this.pad[i]=b(+i)}return o}
  // Returns the flight command for this frame. Steering is eased so keys feel like a stick.
  read(dt){const d=this.down,h=k=>d.has(k)?1:0,g=this.gamepad(),s=this.set,inv=s.invert?-1:1;let x=h('left')-h('right'),y=h('down')-h('up'),fast=0;
    if(s.mouse&&!this.touch&&!x&&!y){const q=v=>Math.sign(v)*Math.pow(Math.max(0,Math.abs(v)-.06),1.35);x=-q(this.m.x);y=q(this.m.y);fast=1}
    if(g&&(g.x||g.y)){x=-g.x*Math.abs(g.x);y=g.y*Math.abs(g.y);fast=1}if(this.t.id!=null){x=-this.t.x;y=this.t.y;fast=1}
    const se=.55+.9*(s.sens??.5),k=fast?14:(x||y?5.5:9);this.x=damp(this.x,x*Math.min(1,se),k,dt);this.y=damp(this.y,y*Math.min(1,se)*inv,k,dt);this.thr=s.autogo||h('go')||h('boost')||g?.go||g?.boost||this.t.go||this.t.boost?1:0;const dg=this.dg;this.dg=false;
    return {thr:this.thr,brk:h('brake')||g?.brake||this.t.brake?1:0,yaw:this.x,pitch:this.y,roll:h('rollR')-h('rollL'),sx:h('slideR')-h('slideL')+(g?.sx||0),sy:h('slideU')-h('slideD')-(g?.sy||0),boost:!!(h('boost')||g?.boost||this.t.boost),coast:!!(h('coast')||g?.coast),align:!!(h('align')||g?.align||this.t.align),back:!!h('back'),route:!!h('route'),fire:!!(h('fire')||g?.fire||this.t.fire||this.mfire),dodge:dg,respawn:!!h('respawn')}}
}
