import {Vector3 as V} from 'three';
import {clamp,damp,time,esc} from './util.js';
import {ord} from './game.js';
import {NEED,FX} from './data.js';
import {order,short} from './guide.js';
// The race display. A thin canvas for marks tied to the world, plain elements for everything you read.
const $=(e,s)=>e.querySelector(s),o1={},o2={},v=new V(),TIER=['Wide','Clean','Close','Razor'];
const put=(e,t)=>{if(e._t!==t){e._t=t;e.textContent=t}},cls=(e,c,on)=>{on=!!on;const k='_'+c;if(e[k]!==on){e[k]=on;e.classList.toggle(c,on)}};
export class Hud{
  constructor(el,set){this.el=el;this.set=set;el.innerHTML=`<canvas aria-hidden="true"></canvas>
   <div class="hr"><b class="rk"></b><div><span class="of"></span><span class="tm"></span><span class="gap"></span></div></div>
   <ol class="ls"></ol><div class="ob"><span></span><b></b><i></i></div><div class="ww"><b>Wrong way</b><span></span></div>
   <div class="wn" role="status"><b></b><span></span></div>
   <div class="ms" aria-live="polite"><b></b><span></span></div><div class="bg"></div>
   <div class="pl"><b></b><span></span><em></em></div>
   <div class="sp"><div class="nm"><b></b><i>km/s</i></div><div class="bars"><label>Gravity boost<u class="sl"></u></label><label>Heat<u class="ht"></u></label><label class="hu">Hull<u class="hl"></u></label><label>Shield<u class="sh"></u></label></div></div>
   <div class="cr"></div>
   <div class="st"></div>
   <div class="ck"><b></b><span></span></div>`;this.c=$(el,'canvas');this.g=this.c.getContext('2d');this.off=false;this.E={};for(const k of ['rk','of','tm','gap','wn','ms','bg','pl','sp','sl','ht','hl','sh','hu','cr','st','ck','ls','ob','ww'])this.E[k]=$(el,'.'+k)}
  begin(G){this.el.hidden=false;this.lk=null;this.off=false;this.el.classList.remove('hide');this.mt=0;this.E.ms.className='ms';this.E.bg.className='bg';this.tt=0;this.hist=new Map();
    this.E.cr.innerHTML=G.me.crew.map((c,i)=>`<button type="button" data-c="crew${i+1}"><kbd>${esc(G.input.key('crew'+(i+1)))}</kbd><b>${esc(c.c.active.name)}</b><i></i></button>`).join('')+`<div class="pw"></div>`;this.cb=[...this.E.cr.querySelectorAll('button')];this.pw=$(this.E.cr,'.pw');this.cb.forEach(b=>b.onclick=()=>G.command(b.dataset.c));
    this.E.st.innerHTML=['Cruise limit','Of light','Height','Gravity','Load','Ship clock','Power','Closest'].map(n=>`<span>${n}</span><b></b>`).join('');this.sb=[...this.E.st.querySelectorAll('b')];this.place(G.place,0,G.cfg.route.length);this.tuts(G)}
  // the list of targets in this place, with the one you are on picked out
  list(G){const s=G.me,q=G.race.places[s.stage].gates,end=s.stage===G.race.places.length-1;this.E.ls.innerHTML=q.map((g,i)=>`<li class="${i<s.gate?'dn':i===s.gate?'on':''}">${esc(short(g,end))}</li>`).join('');this.lk=s.stage+'.'+s.gate}
  tuts(G){const k=n=>G.input.key(n),touch=G.input.touch;this.T=G.tut<0?[]:[
      {t:touch?'Follow the orange arrows. Drag on the left to steer':'Follow the orange arrows. Steer with '+k('up')+k('left')+k('down')+k('right')+' or the arrow keys',ok:g=>Math.abs(g.input.x)+Math.abs(g.input.y)>.4,min:2.5},
      {t:(touch?'Hold Boost':'Hold '+k('boost'))+' to go faster. Let go when Heat is high',ok:g=>g.me.boosting>.8,min:1.5},
      {t:'Fly close past the Moon. The closer you get, the bigger the speed boost',ok:g=>g.me.gate>0,min:2},
      {t:'Blue streaks carry you faster. So does flying behind a rival',ok:(g,t)=>t>6||g.me.gate>1,min:3},
      {t:'Fly into the wormhole. Blue is easy. Orange is risky but faster',ok:g=>g.me.stage>0,min:2,when:g=>g.me.gate>1},
      {t:'Black hole. Aim beside it, never at it',ok:(g,t)=>t>8,min:3,when:g=>g.me.stage>0&&g.me.gate>0}]}
  place(P,i,n){const d=P.def,need=FX.find(f=>f[0]===NEED[P.id])?.[1]||'';put($(this.E.pl,'b'),d.name);put($(this.E.pl,'span'),`${d.place}. ${d.dist}`);put($(this.E.pl,'em'),`Place ${i+1} of ${n}. Rewards ${need.toLowerCase()}`);this.pt=5}
  say(t,s,k,d){const m=this.E.ms;put(m.children[0],t);put(m.children[1],s||'');m.className='ms on '+(k||'');this.mt=d}
  big(t){const b=this.E.bg;b.textContent=t;b.className='bg';void b.offsetWidth;b.className='bg pop'}
  toggle(){this.off=!this.off;this.el.classList.toggle('hide',this.off)}
  hide(){this.el.hidden=true}
  update(G,dt){const s=G.me,r=G.race,E=this.E,n=r.ships.length,sp=s.v.length();
    put(E.rk,ord(s.rank));put(E.of,'of '+n);put(E.tm,time(r.t).replace(/\d$/,''));const near=r.order[s.rank-2]||r.order[s.rank];if(near&&!near.done&&r.go){const gp=Math.abs(near.prog-s.prog)/Math.max(sp,500);put(E.gap,near.rank<s.rank?`${near.name} +${gp.toFixed(1)} s`:`${near.name} −${gp.toFixed(1)} s`)}else put(E.gap,'');
    if(this.lk!==s.stage+'.'+s.gate)this.list(G);
    {const q=r.places[s.stage].gates,g=q[s.gate],end=s.stage===r.places.length-1,turn=G.turn||G.wrongT>.5;cls(E.ob,'on',!s.done&&!s.dead);put(E.ob.children[0],`Target ${s.gate+1} of ${q.length}`);put(E.ob.children[1],order(g,end));const t=s.dg/Math.max(sp,400);put(E.ob.children[2],!r.go?'Get ready':s.dead>0?'':t<90?Math.ceil(t)+' seconds away':'');cls(E.ww,'on',turn&&!s.dead&&!s.done);if(turn)put(E.ww.children[1],G.turn?'Turning you round':'Turn round. Follow the arrows')}
    if(this.mt>0&&(this.mt-=dt)<=0)E.ms.className='ms';if(this.pt>0){this.pt-=dt;cls(E.pl,'on',this.pt>0)}
    const w=s.warn;cls(E.wn,'on',w&&!s.dead&&!s.done);if(w){put(E.wn.children[0],w.title);put(E.wn.children[1],w.text);cls(E.wn,'l2',w.level===2);cls(E.wn,'l3',w.level>=3)}
    put($(E.sp,'.nm b'),Math.round(sp*20/10)*10===0?'0':(Math.round(sp*2)*10).toLocaleString('en'));const bar=(e,x)=>{x=clamp(x,0,1);x=Math.round(x*100);if(e._x!==x){e._x=x;e.style.setProperty('--x',x+'%')}};bar(E.sl,s.sling/1.2);const hp=s.wake>.4?'Drafting':s.cur>.4?'In a current':'Gravity boost';if(E.sl._h!==hp){E.sl._h=hp;E.sl.parentNode.firstChild.nodeValue=hp}bar(E.ht,s.heat);bar(E.hl,s.hull);bar(E.sh,s.shield);cls(E.ht,'hot',s.heat>.8||s.lock>0);cls(E.hl,'hot',s.hull<.4);cls(E.hu,'dim',s.hull>.98);
    s.crew.forEach((c,i)=>{const b=this.cb[i];cls(b,'cd',c.cd>0);cls(b,'act',c.on>0);b.lastChild.style.width=(c.cd>0?100-100*c.cd/(c.max||30):100)+'%'});put(this.pw,G.auto?'Ship systems: automatic':'Engines '+s.power[0]+'  Shields '+s.power[1]+'  Cooling '+s.power[2]);
    if((this.sc=(this.sc||0)-dt)<=0){this.sc=.12;const a=[Math.round(s.cap*2)*10+' km/s',(sp*20/2998).toFixed(1)+'%',s.near?(s.alt/s.near.R).toFixed(2)+' radii, '+s.near.name:'',(r.places[s.stage].gravity(s.p,v).length()/300).toFixed(2)+' g',s.g.toFixed(1)+' g of '+s.S.gtol.toFixed(0),(s.dil*100).toFixed(1)+'%',s.power.join(' / '),G.capInfo?G.capInfo.alt.toFixed(2)+' radii':'none yet'];a.forEach((x,i)=>put(this.sb[i],x))}
    cls(this.el,'incab',G.view===1);const dk=s.dil<.97&&!s.done;cls(E.ck,'on',dk);if(dk){put(E.ck.children[0],'Time at '+Math.round(s.dil*100)+'%');put(E.ck.children[1],'The race outside runs ahead of you. '+G.dilLost.toFixed(1)+' s lost')}
    // first flight hints, one at a time
    const t=this.T?.[0];if(t&&r.go&&(!t.when||t.when(G))){this.tt+=dt;if(this.mt<=0||E.ms.classList.contains('tip')){put(E.ms.children[0],t.t);put(E.ms.children[1],'');E.ms.className='ms on tip';this.mt=.3}if(this.tt>9||this.tt>t.min&&t.ok(G,this.tt)){this.T.shift();this.tt=0}}
    this.draw(G,dt)}
  draw(G,dt){const g=this.g,W=G.R.cw,H=G.R.ch,s=G.me,r=G.race,P=G.place,dp=Math.min(devicePixelRatio||1,2);if(this.c.width!==Math.round(W*dp)||this.c.height!==Math.round(H*dp)){this.c.width=Math.round(W*dp);this.c.height=Math.round(H*dp)}g.setTransform(dp,0,0,dp,0,0);g.clearRect(0,0,W,H);if(this.off||s.dead>0)return;const F=(sz,w=600)=>g.font=`${w} ${sz}px "Saira Condensed",sans-serif`;g.textAlign='center';g.shadowColor='rgba(0,0,0,.8)';g.shadowBlur=3;
    const cx=W/2,cy=H/2,edge=(o,m=46)=>{let x=o.x-cx,y=o.y-cy;if(o.back){x=-x;y=-y;if(Math.hypot(x,y)<1)y=1;const k=Math.max(Math.abs(x)/(cx-m),Math.abs(y)/(cy-m));x/=k;y/=k}else{const k=Math.max(Math.abs(x)/(cx-m),Math.abs(y)/(cy-m),1);x/=k;y/=k}return[cx+x,cy+y,Math.atan2(y,x)]};
    // rivals. A name is left out where it would cover another name or the readouts
    const used=[[0,0,300,120],[W-280,0,280,190],[W-270,H-200,270,200],[cx-190,0,380,100]],free=(x,y)=>{for(const b of used)if(x+45>b[0]&&x-45<b[0]+b[2]&&y>b[1]&&y-15<b[1]+b[3])return false;used.push([x-45,y-15,90,17]);return true};
    for(const o of r.ships){if(o===s||o.stage!==s.stage||o.dead>0||o.done||o.gone)continue;const d=o.p.distanceTo(s.p);G.project(o.p,o1);if(!o1.on)continue;const a=clamp(1.15-d/26000,.25,.9);g.globalAlpha=a;g.fillStyle='#f3efe6';g.beginPath();g.moveTo(o1.x,o1.y-14);g.lineTo(o1.x-4,o1.y-20);g.lineTo(o1.x+4,o1.y-20);g.fill();if((d<9000||Math.abs(o.rank-s.rank)===1)&&free(o1.x,o1.y-25)){F(15);g.fillText(o.name,o1.x,o1.y-25)}}
    g.globalAlpha=1;if(s.done)return;
    const q=G.race.places[s.stage].gates,cur=q[s.gate],nxt=q[s.gate+1];
    if(nxt){G.project(nxt.b?nxt.b.p:nxt.p,o1);if(o1.on){g.globalAlpha=.55;g.strokeStyle='#cfd6da';g.lineWidth=1;g.strokeRect(o1.x-7,o1.y-7,14,14);F(14,500);g.fillStyle='#cfd6da';g.fillText('Then '+nxt.name,o1.x,o1.y+24);g.globalAlpha=1}}
    if(G.I?.route||G.mapOn)for(let i=s.gate+2;i<q.length;i++){G.project(q[i].b?q[i].b.p:q[i].p,o1);if(o1.on){F(14,500);g.fillStyle='#cfd6da';g.fillText((i-s.gate+1)+'. '+q[i].name,o1.x,o1.y)}}
    // where you will be in five seconds
    if((this.pd=(this.pd||0)-dt)<=0&&r.go){this.pd=.08;this.path=r.predict(s)}if(this.path&&s.blind<=0&&r.go){g.fillStyle='#f3efe6';this.path.pts.forEach((p,i)=>{if(i<3)return;G.project(p,o1);if(!o1.on)return;g.globalAlpha=.62*(1-i/30);g.beginPath();g.arc(o1.x,o1.y,Math.max(1,2.6-i*.06),0,6.3);g.fill()});g.globalAlpha=1;const h=this.path.hit;if(h){G.project(this.path.pts[this.path.pts.length-1],o1);if(o1.on){g.strokeStyle='#ff6a4d';g.lineWidth=2.5;g.beginPath();g.moveTo(o1.x-9,o1.y-9);g.lineTo(o1.x+9,o1.y+9);g.moveTo(o1.x+9,o1.y-9);g.lineTo(o1.x-9,o1.y+9);g.stroke();F(18,700);g.fillStyle='#ff8d74';g.fillText(`Impact in ${h.t.toFixed(1)} s`,o1.x,o1.y-18)}}}
    // the target
    if(s.blind<=0){G.aim(s,v);const d=v.distanceTo(s.p),eta=d/Math.max(s.v.length(),1);G.project(v,o1);const near=cur.b&&s.px!=null&&s.px<4.6&&s.cmin<1e11;g.strokeStyle=g.fillStyle='#ffcf8a';g.lineWidth=2.2;if(o1.on){const z=clamp(14000/d*9,11,34),x=o1.x,y=o1.y;g.beginPath();for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){g.moveTo(x+a*z,y+b*z*.45);g.lineTo(x+a*z,y+b*z);g.lineTo(x+a*z*.45,y+b*z)}g.stroke();F(19,700);g.fillText(cur.worm&&s.stage===r.places.length-1?'Finish':cur.worm?'Wormhole':cur.name,x,y+z+20);F(15,500);g.fillText(eta<60?eta.toFixed(1)+' s':'',x,y+z+36)}
      else{const [x,y,a]=edge(o1);g.save();g.translate(x,y);g.rotate(a);g.beginPath();g.moveTo(16,0);g.lineTo(-8,-11);g.lineTo(-3,0);g.lineTo(-8,11);g.fill();g.restore();F(17,700);g.fillText(cur.name,clamp(x,60,W-60),y+(y>cy?-20:30))}
      if(cur.risk&&s.stage<r.places.length-1){G.project(cur.risk.p,o1);if(o1.on){g.strokeStyle=g.fillStyle='#ff9d74';g.lineWidth=1.6;g.beginPath();g.moveTo(o1.x,o1.y-13);g.lineTo(o1.x+13,o1.y);g.lineTo(o1.x,o1.y+13);g.lineTo(o1.x-13,o1.y);g.closePath();g.stroke();F(16,600);g.fillText('Risky wormhole, +50%',o1.x,o1.y+30)}}
      // height gauge while you are close enough for the pass to count
      if(near){const x=W<760?W-34:cx+Math.min(330,W*.27),h=Math.min(230,H*.34),y0=cy+h/2,Y=k=>y0-h*clamp(k/2.2,0,1);g.textAlign='left';g.fillStyle='rgba(12,14,16,.5)';g.fillRect(x-3,y0-h,6,h);const B=[[0,.34,3,'#ffcf8a'],[.34,.8,2,'#e8e2d2'],[.8,1.6,1,'#9fb0b8'],[1.6,2.2,0,'#5d686e']];const k=clamp(s.px,0,2.2);for(const [a,b,t,c] of B){g.fillStyle=c;g.globalAlpha=k>=a&&k<b?1:.45;g.fillRect(x-3,Y(b),6,Y(a)-Y(b)-2);if(W>=760){F(15,k>=a&&k<b?700:500);g.fillText(['No boost','+10%','+25%','+50%'][t],x+12,(Y(a)+Y(b))/2+5)}}if(W>=760){F(15,600);g.globalAlpha=1;g.fillStyle='#f3efe6';g.fillText('Get closer',x-16,y0-h-12)}g.globalAlpha=1;g.fillStyle='#fff';g.beginPath();g.moveTo(x-6,Y(k));g.lineTo(x-17,Y(k)-6);g.lineTo(x-17,Y(k)+6);g.fill();g.textAlign='center'}
      if(s.missed){F(22,700);g.fillStyle='#ff8d74';g.fillText('Turn back to '+cur.name,cx,H*.3)}}
    // your best run on this course
    const gh=G.ghost;if(gh&&r.go){const i=Math.floor(r.t*4),p=gh.p[i];if(p&&p[0]===s.stage){v.set(p[1],p[2],p[3]);G.project(v,o1);if(o1.on){g.globalAlpha=.8;g.strokeStyle='#9be0ff';g.lineWidth=1.6;g.beginPath();g.arc(o1.x,o1.y,6,0,6.3);g.stroke();F(14,500);g.fillStyle='#9be0ff';g.fillText('Your best',o1.x,o1.y-12);g.globalAlpha=1}}}
  }
}
