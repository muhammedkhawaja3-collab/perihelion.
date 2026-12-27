import * as THREE from 'three';
const T={};
export const LIST=['rock_n','rock_a','deck_n','hull_n','hull_d','foil_n','tps_n','tps_a','carbon_a','carbon_n','earth','earth_brc','earth_n','moon','mars','jupiter','saturn','ring','milky'];
const COLOR=new Set(['deck_a','earth','earth_n','moon','mars','mercury','jupiter','saturn','uranus','neptune','ring','carbon_a','milky']);
export const tex=n=>T[n];
export async function load(onp=()=>{},only=LIST){
  const L=new THREE.TextureLoader(),base=new URL('../tex/',import.meta.url).href;let k=0;const miss=[];
  await Promise.all(only.map(async n=>{try{const t=await L.loadAsync(`${base}${n}.${n==='puff'?'png':'jpg'}`);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;if(COLOR.has(n))t.colorSpace=THREE.SRGBColorSpace;T[n]=t}
    catch{miss.push(n);const nm=n.endsWith('_n')&&n!=='earth_n';const t=new THREE.DataTexture(new Uint8Array(nm?[128,128,255,255]:[150,150,150,255]),1,1);t.needsUpdate=true;T[n]=t}
    onp(++k/only.length)}));
  return miss;
}
