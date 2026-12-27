// Rooms that work on any website. Browsers talk to each other directly; the player who makes the room passes messages on.
// Nothing a player sends is trusted here beyond its shape: net.js checks every value.
const PRE='perihelion-game-',MAX=9000;
const lib=()=>window.Peer?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src=new URL('../vendor/peerjs.min.js',import.meta.url).href;s.onload=ok;s.onerror=()=>no(new Error('offline'));document.head.append(s)});
const merge=(a,p)=>{const o={...a};for(const k in p)if(p[k]===null)delete o[k];else if(p[k]!==undefined)o[k]=p[k];return o};
const plain=p=>p&&typeof p==='object'&&!Array.isArray(p)&&JSON.stringify(p).length<MAX;
export const IN_CLAUDE=()=>!!window.claude?.use||/claudeusercontent\.com$/.test(location.hostname);
export async function joinRoom(name,create){
  await lib();const hub=PRE+name,opt=window.__PEER||{};const me=create?new Peer(hub,opt):new Peer(opt);
  await new Promise((ok,no)=>{const t=setTimeout(()=>no(new Error('offline')),12000);me.on('open',()=>{clearTimeout(t);ok()});me.on('error',e=>{clearTimeout(t);no(new Error(e.type==='unavailable-id'?'taken':'offline'))})}).catch(e=>{me.destroy();throw e});
  const id=me.id,all=new Map([[id,{peer:id,kind:'viewer',sameTab:true,presence:{}}]]),subs=new Set(),links=new Map();let queued=0,n=0,dead=false,lost=()=>{};
  const fire=()=>{if(queued)return;queued=1;setTimeout(()=>{queued=0;subs.forEach(f=>f())},4)},put=(pid,p)=>{all.set(pid,{peer:pid,kind:'viewer',sameTab:false,presence:Object.freeze(p)});fire()};
  const tell=(m,not)=>{for(const [k,c] of links)if(k!==not&&c.open)c.send(m)};const room={t0:1,presence(p){all.get(id).presence=merge(all.get(id).presence,p);const m={k:'p',id,p:all.get(id).presence};tell(m);fire();return Promise.resolve()},peers:()=>[...all.values()],onPeers(f,bad){subs.add(f);lost=bad||lost;fire();return()=>subs.delete(f)},leave(){dead=true;me.destroy();return Promise.resolve()}};
  // everyone says hello every two seconds, so a closed tab is noticed
  const seen=new Map(),drop=new Map(),beat=setInterval(()=>{if(dead){clearInterval(beat);return}tell({k:'i'});const now=Date.now();for(const k of links.keys())if(now-(seen.get(k)||now)>12000)drop.get(k)?.()},2000);
  if(create){me.on('connection',c=>{if(links.size>=7){c.on('open',()=>{c.send({k:'full'});setTimeout(()=>c.close(),300)});return}
      c.on('open',()=>{links.set(c.peer,c);seen.set(c.peer,Date.now());c.send({k:'hi',n:++n});for(const [k,v] of all)c.send({k:'p',id:k,p:v.presence})});
      c.on('data',m=>{seen.set(c.peer,Date.now());if(m?.k==='p'&&plain(m.p)&&links.has(c.peer)){put(c.peer,m.p);tell({k:'p',id:c.peer,p:m.p},c.peer)}});
      drop.set(c.peer,()=>{bye();c.close()});const bye=()=>{if(links.delete(c.peer)){all.delete(c.peer);tell({k:'bye',id:c.peer});fire()}};c.on('close',bye);c.on('error',bye);c.on('iceStateChanged',s=>{if(s==='failed'||s==='closed')bye()})});
    me.on('disconnected',()=>{if(!dead)me.reconnect()})}
  else{const c=me.connect(hub,{reliable:true});await new Promise((ok,no)=>{const t=setTimeout(()=>no(new Error('blocked')),15000),bad=e=>{clearTimeout(t);no(e)};me.on('error',e=>bad(new Error(e.type==='peer-unavailable'?'none':'offline')));
      c.on('data',m=>{seen.set(hub,Date.now());if(m?.k==='hi'){clearTimeout(t);room.t0=1000+(Number(m.n)||1);links.set(hub,c);ok()}else if(m?.k==='full')bad(new Error('full'));else if(m?.k==='p'&&typeof m.id==='string'&&m.id!==id&&plain(m.p)&&all.size<12)put(m.id,m.p);else if(m?.k==='bye'){all.delete(m.id);fire()}})}).catch(e=>{me.destroy();throw e});
    const end=()=>{if(!dead){dead=true;me.destroy();links.clear();lost()}};drop.set(hub,end);c.on('close',end);c.on('iceStateChanged',s=>{if(s==='failed'||s==='closed')end()})}
  return room}
