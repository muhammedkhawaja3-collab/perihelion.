import * as THREE from 'three';
const VS='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const tri=new THREE.BufferGeometry();tri.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));tri.setAttribute('uv',new THREE.BufferAttribute(new Float32Array([0,0,2,0,0,2]),2));
const mk=(fs,u,o={})=>new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:'varying vec2 v;'+fs,uniforms:u,depthTest:false,depthWrite:false,...o});
export class Renderer{
  constructor(canvas){
    const r=this.r=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',stencil:false});
    r.autoClear=false;r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFSoftShadowMap;r.toneMapping=THREE.NoToneMapping;r.info.autoReset=true;
    this.cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);this.sc=new THREE.Scene();this.q=new THREE.Mesh(tri,null);this.q.frustumCulled=false;this.sc.add(this.q);
    this.down=mk(`uniform sampler2D t;uniform vec2 px;uniform float first;
      vec3 s(vec2 o){vec3 c=texture2D(t,v+o*px).rgb;c=min(c,vec3(40.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.95,2.4,l);c/=1.+l*.04;}return c;}
      void main(){vec3 c=s(vec2(0.))*.25+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125+(s(vec2(0.,-2.))+s(vec2(0.,2.))+s(vec2(2.,0.))+s(vec2(-2.,0.)))*.0625;gl_FragColor=vec4(c,1.);}`,{t:{value:null},px:{value:new THREE.Vector2()},first:{value:0}});
    this.up=mk(`uniform sampler2D t;uniform vec2 px;uniform float k;void main(){vec3 c=texture2D(t,v).rgb*4.;
      c+=(texture2D(t,v+px*vec2(-1.,0.)).rgb+texture2D(t,v+px*vec2(1.,0.)).rgb+texture2D(t,v+px*vec2(0.,1.)).rgb+texture2D(t,v+px*vec2(0.,-1.)).rgb)*2.;
      c+=texture2D(t,v+px).rgb+texture2D(t,v-px).rgb+texture2D(t,v+px*vec2(1.,-1.)).rgb+texture2D(t,v+px*vec2(-1.,1.)).rgb;gl_FragColor=vec4(c/16.*k,1.);}`,{t:{value:null},px:{value:new THREE.Vector2()},k:{value:1}},{blending:THREE.AdditiveBlending,transparent:true});
    this.fin=mk(`
uniform sampler2D t,b;uniform vec2 px,sun;uniform vec3 suncol,tint;uniform float asp,blur,bloom,expo,time,flare,noise,vig,sat,fade,hit,wave,tun,white,red,fall,ice,rad,glitch;uniform vec3 edge;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      vec2 v0(){vec2 q=v-.5;float l=length(q*vec2(asp,1.));q*=1.+wave*.05*sin(l*16.-time*9.)*smoothstep(0.,.25,l);return q+.5;}
      vec3 agx(vec3 c){ // AgX base curve with a little punch
        const mat3 a=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
        const mat3 i=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
        c=a*max(c,vec3(1e-6));c=clamp(log2(c),-12.47393,4.026069);c=(c+12.47393)/16.5;vec3 x2=c*c,x4=x2*x2;
        c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
        float l=dot(c,vec3(.2126,.7152,.0722));c=pow(max(c,0.),vec3(1.22));c=l+(1.18*sat)*(c-l);c=i*c;return max(c,0.);}
      vec2 vh(vec2 x){return fract(sin(vec2(dot(x,vec2(127.1,311.7)),dot(x,vec2(269.5,183.3))))*43758.5453);}
      float cr(vec2 x){vec2 i=floor(x),f=fract(x);float a=9.,b=9.;for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){vec2 g=vec2(float(z),float(y));float d=length(g+vh(i+g)-f);if(d<a){b=a;a=d;}else b=min(b,d);}return b-a;}
      void main(){vec2 w0=v0(),raw=w0;float fr=0.;
        if(glitch>.01){float g=h(vec2(floor(w0.y*24.),floor(time*8.)));w0.x+=(g>.84?(g-.92)*.7:0.)*glitch;}
        if(fall>.001){vec2 z=(w0-.5)*vec2(asp,1.);fr=length(z)+1e-4;z*=max(1.-fall*fall/(fr*fr),0.);w0=z/vec2(asp,1.)+.5;}
#define v w0
vec2 d=v-.5;float r2=dot(d,d);vec3 c=vec3(0.);
        float ca=.0012+blur*.006;
        if(blur>.004||hit>.01){float w=0.;float j=h(v+time);for(int i=0;i<7;i++){float f=(float(i)+j)/7.;vec2 o=d*f*(blur*.16+hit*.05)*smoothstep(.02,.4,r2);vec2 e=d*ca*r2*4.;vec3 s=vec3(texture2D(t,v-o-e).r,texture2D(t,v-o).g,texture2D(t,v-o+e).b);c+=min(s,vec3(30.));w+=1.;}c/=w;}
        else{vec2 e=d*ca*r2*4.;c=vec3(texture2D(t,v-e).r,texture2D(t,v).g,texture2D(t,v+e).b);}
        vec3 B=texture2D(b,v).rgb;c+=B*bloom;
        if(sun.x>-5.){ // lens: visible only when the sun's own pixels are bright
          float vis=0.;for(int i=0;i<5;i++){vec2 o=vec2(float(i-2)*.003,0.);vis+=smoothstep(8.,30.,texture2D(t,clamp(sun+o,vec2(.001),vec2(.999))).r)*.2;}
          vec2 q=(v-sun)*vec2(asp,1.);float l=length(q);vec3 f=suncol*(.012/(l+.035)+.008/(abs(q.y)*34.+.12)*exp(-abs(q.x)*2.6)*2.);
          vec2 g=-(sun-.5);for(int i=0;i<4;i++){float k=.35+float(i)*.42;vec2 gp=(v-.5-g*k)*vec2(asp,1.);float rr=.035+.03*float(i);float gl=smoothstep(rr,rr*.86,length(gp));f+=vec3(.7,.85-.12*float(i),.5+.16*float(i))*gl*.016;}
          c+=f*vis;}
        c=mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(1.25,.75,.45),red*.6);
        float e2=dot(raw-.5,raw-.5);if(edge.r+edge.g+edge.b>.004)c+=edge*smoothstep(.06,.5,e2)*(.65+.35*sin(time*2.3+raw.y*9.+sin(raw.x*7.+time)));
        if(ice>.01){vec2 z=raw*vec2(asp,1.);float g=min(cr(z*9.),cr(z*21.+3.)*1.4),q=smoothstep(.2,.5,e2+.07*(1.-smoothstep(0.,.3,g)))*ice;c=mix(c,vec3(.55,.75,.9)*(.12+.75*smoothstep(.16,.0,g)),q*.72);}
        if(rad>.01){vec2 z=floor(gl_FragCoord.xy/2.);float a=h(z+floor(time*11.)*3.7);c+=vec3(.95,.9,1.)*step(1.-.0016*rad,a)*5.;vec2 y=floor(gl_FragCoord.xy/vec2(17.,2.));c+=vec3(.8,.7,1.)*step(1.-.0011*rad,h(y+floor(time*9.)*1.9))*2.2;}
        if(fall>.001){float q=smoothstep(fall,fall*1.05+.004,fr);c*=q;c+=vec3(1.5,1.02,.62)*exp(-abs(fr-fall*1.05)*(34./(.35+fall)))*2.2*smoothstep(0.,.12,fall)*q;}
        c+=white*vec3(.9,.92,1.);c*=expo*tint;c*=1.-tun*smoothstep(.02+.25*(1.-tun),.05+.45*(1.-tun*.6),r2);c*=1.-vig*smoothstep(.12,.75,r2);
        c=agx(c);float n=h(v*vec2(917.,613.)+fract(time)*7.)-.5;c+=n*(.022+noise*.35);
        if(noise>.01){float ln=step(.985-noise*.05,h(vec2(floor(v.y*160.),floor(time*22.))));c+=ln*noise*.35*h(vec2(floor(v.x*70.),floor(time*30.)));}
        c.r+=hit*.25*smoothstep(.1,.5,r2);
        gl_FragColor=vec4(c*fade,1.);}`,
      {t:{value:null},b:{value:null},px:{value:new THREE.Vector2()},sun:{value:new THREE.Vector2(-9,0)},suncol:{value:new THREE.Color(1,.95,.88)},tint:{value:new THREE.Color(1,1,1)},asp:{value:1.7},blur:{value:0},bloom:{value:.14},expo:{value:1},time:{value:0},flare:{value:1},noise:{value:0},vig:{value:.35},sat:{value:1},fade:{value:1},hit:{value:0},wave:{value:0},tun:{value:0},white:{value:0},red:{value:0},fall:{value:0},ice:{value:0},rad:{value:0},glitch:{value:0},edge:{value:new THREE.Color(0,0,0)}});
    this.scale=1;this.sets={};this.quality=2;
  }
  // buffers are kept per view size
  buffers(w,h){const k=w+'x'+h+'q'+this.quality;if(this.sets[k])return this.sets[k];
    for(const o in this.sets){if(o.endsWith('q'+this.quality)&&Object.keys(this.sets).length<3)continue;this.sets[o].all.forEach(t=>t.dispose());delete this.sets[o]}
    const main=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,samples:this.quality>0?4:0,depthBuffer:true}),mips=[];let a=w,b=h;
    for(let i=0;i<(this.quality>0?6:5);i++){a=Math.max(2,a>>1);b=Math.max(2,b>>1);mips.push(new THREE.WebGLRenderTarget(a,b,{type:THREE.HalfFloatType,depthBuffer:false}))}
    return this.sets[k]={main,mips,all:[main,...mips]}}
  resize(w,h,dpr){const d=Math.min(dpr,this.quality===2?2:this.quality===1?1.25:1)*this.scale;this.r.setPixelRatio(d);this.r.setSize(w,h,false);this.W=Math.floor(w*d);this.H=Math.floor(h*d);this.d=d;this.cw=w;this.ch=h}
  pass(m,target){this.q.material=m;this.r.setRenderTarget(target);this.r.render(this.sc,this.cam)}
  // view = {x,y,w,h} as fractions with y from the bottom
  draw(scene,camera,fx,view={x:0,y:0,w:1,h:1}){
    const r=this.r,w=Math.max(2,Math.floor(this.W*view.w)),h=Math.max(2,Math.floor(this.H*view.h)),B=this.buffers(w,h);
    r.setRenderTarget(B.main);r.clear();if(Array.isArray(scene)){scene.forEach(([sc,cm],i)=>{if(i)r.clearDepth();r.render(sc,cm)})}else r.render(scene,camera);
    let src=B.main.texture,sw=w,sh=h;this.down.uniforms.first.value=1;
    for(const m of B.mips){this.down.uniforms.t.value=src;this.down.uniforms.px.value.set(1/sw,1/sh);this.pass(this.down,m);src=m.texture;sw=m.width;sh=m.height;this.down.uniforms.first.value=0}
    for(let i=B.mips.length-1;i>0;i--){this.up.uniforms.t.value=B.mips[i].texture;this.up.uniforms.px.value.set(1/B.mips[i].width,1/B.mips[i].height);this.up.uniforms.k.value=.92;this.pass(this.up,B.mips[i-1])}
    const u=this.fin.uniforms;u.t.value=B.main.texture;u.b.value=B.mips[0].texture;u.asp.value=w/h;
    for(const k of ['blur','bloom','expo','time','noise','vig','sat','fade','hit','wave','tun','white','red','fall','ice','rad','glitch'])u[k].value=fx[k]??{blur:0,bloom:.14,expo:1,time:0,noise:0,vig:.35,sat:1,fade:1}[k]??0;
    if(fx.edge)u.edge.value.copy(fx.edge);else u.edge.value.setRGB(0,0,0);u.sun.value.set(fx.sun?.x??-9,fx.sun?.y??0);if(fx.suncol)u.suncol.value.copy(fx.suncol);if(fx.tint)u.tint.value.copy(fx.tint);else u.tint.value.setRGB(1,1,1);
    r.setRenderTarget(null);r.setViewport(view.x*this.cw,view.y*this.ch,view.w*this.cw,view.h*this.ch);this.q.material=this.fin;r.render(this.sc,this.cam);r.setViewport(0,0,this.cw,this.ch);
  }
}
