export const clamp=(v,a,b)=>v<a?a:v>b?b:v;
export const lerp=(a,b,t)=>a+(b-a)*t;
export const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
export function RNG(seed){
  let a=(seed>>>0)||1;
  const f=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  f.range=(lo,hi)=>lo+f()*(hi-lo);
  f.int=(lo,hi)=>Math.floor(f.range(lo,hi+1));
  f.pick=arr=>arr[Math.floor(f()*arr.length)];
  f.shuffle=arr=>{const b=arr.slice();for(let i=b.length-1;i>0;i--){const j=Math.floor(f()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b};
  f.weighted=o=>{let t=0;for(const k in o)t+=o[k];let r=f()*t;for(const k in o){r-=o[k];if(r<=0)return k}return Object.keys(o)[0]};
  return f;
}
// value noise used by terrain
const P=new Uint8Array(512);{const r=RNG(77);const p=[...Array(256).keys()];for(let i=255;i>0;i--){const j=Math.floor(r()*(i+1));[p[i],p[j]]=[p[j],p[i]]}for(let i=0;i<512;i++)P[i]=p[i&255]}
export function noise2(x,y){
  const X=Math.floor(x),Y=Math.floor(y),fx=x-X,fy=y-Y,u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10);
  const h=(i,j)=>P[(P[(X+i)&255]+Y+j)&255]/127.5-1;
  return lerp(lerp(h(0,0),h(1,0),u),lerp(h(0,1),h(1,1),u),v);
}
export function fbm(x,y,o=5){let a=.5,s=0,f=1;for(let i=0;i<o;i++){s+=a*noise2(x*f,y*f);f*=2.03;a*=.5}return s}
export const ridge=(x,y,o=5)=>{let a=.5,s=0,f=1;for(let i=0;i<o;i++){s+=a*(1-Math.abs(noise2(x*f+7,y*f))*2);f*=2.03;a*=.5}return s};
export const time=t=>{if(!isFinite(t))return '--';const m=Math.floor(t/60),s=t-m*60;return m+':'+(s<10?'0':'')+s.toFixed(2)};
export const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const store={get(k,d){try{const v=localStorage.getItem('ph.'+k);return v==null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem('ph.'+k,JSON.stringify(v))}catch{}}};
