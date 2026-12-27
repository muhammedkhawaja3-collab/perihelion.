export const NOISE=`
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
float fbm3(vec3 p){float a=.55,s=0.;for(int i=0;i<3;i++){s+=a*vn(p);p=p*2.1+vec3(1.7,9.2,3.1);a*=.5;}return s;}
float ridg(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){float n=1.-abs(vn(p)*2.-1.);s+=a*n*n;p=p*2.07+vec3(4.7,1.2,7.1);a*=.5;}return s;}`;
// Whole sky as a function of direction. Baked once into a cube map per place.
export const SKY=NOISE+`
varying vec3 d;uniform sampler2D mwT;uniform float mw,neb,mode,seed;uniform vec3 c1,c2;uniform mat3 rot;
void main(){vec3 v=normalize(d),w=rot*v;vec2 u=vec2(atan(w.z,w.x)/6.28318+.5,asin(clamp(w.y,-1.,1.))/3.14159+.5);
 vec3 t=textureLod(mwT,u,0.).rgb;t=max(t-vec3(.0012,.0012,.0016),0.);vec3 c=(1.-exp(-t*9.))*vec3(1.05,.98,.95)*.34*mw;
 float band=exp(-pow(w.y*4.2,2.));float mn=fbm(w*5.+3.);c+=mw*band*(.30+.7*mn)*mix(vec3(.030,.034,.048),vec3(.075,.056,.040),pow(max(dot(w,vec3(1,0,0)),0.),2.))*smoothstep(.25,.75,1.-fbm(w*vec3(7.,16.,7.)+9.)*.95+.1);
 if(mode>3.5&&mode<4.5){float g=pow(max(dot(w,vec3(1,0,0)),0.),3.);c+=vec3(.55,.34,.18)*g*(.10+.5*pow(fbm(w*6.),2.))*(1.-.8*smoothstep(.45,.7,fbm(w*vec3(5.,13.,5.)+4.)));}
 if(neb>.01){vec3 col=vec3(0.);float tr=1.;vec3 q=v*1.35+seed;vec3 wp=vec3(fbm3(q*1.3),fbm3(q*1.3+7.),fbm3(q*1.3+15.))-.5;
  for(int i=0;i<18;i++){float z=float(i)/18.;vec3 p=(v*(1.+z*.75))*1.55+seed+wp*1.25;float n=fbm(p*1.7);float r=mode>1.5&&mode<2.5?ridg(p*2.6):ridg(p*1.4);
   float den=smoothstep(.47,.86,n+r*.22)*neb;float hot=smoothstep(.35,.8,fbm3(p*.8+30.));
   vec3 e=mix(c2,c1,hot)*(.35+1.5*pow(r,3.));if(mode>1.5&&mode<2.5){float fil=pow(r,6.)*2.1;vec3 cc=sqrt(c1*mix(vec3(1.),vec3(1.25,.95,.75),hot));e=sqrt(c2)*(.16+.30*n)+cc*fil*.75+vec3(.42,.62,.60)*pow(ridg(p*3.7+5.),7.)*.9;den=max(den*.7,fil*.22);}
   float dust=smoothstep(.55,.78,fbm(p*2.3+50.))*neb;col+=tr*e*e*den*.20;tr*=1.-clamp(den*.055+dust*.13,0.,.6);}
  c=c*mix(1.,tr,.85)+col*1.35;}
 if(mode>.5&&mode<1.5){float az=atan(v.z,v.x),el=asin(v.y);vec3 g=vec3(0.);
  for(int i=0;i<4;i++){float fi=float(i);float a0=1.45+fi*.40+sin(fi*7.)*.08,top=.62-.17*fi+.09*sin(fi*5.),w0=.17-.022*fi;float dz=az-a0;dz-=6.28318*floor(dz/6.28318+.5);float x=(dz-(el+.6)*.10*sin(fi*3.+1.))/(w0*(1.25-.75*smoothstep(-1.,top,el)));
   vec3 pp=vec3(az*5.,el*5.,fi*4.);float n=fbm(pp*1.6)-.5,n2=ridg(pp*3.);float edge=abs(x)+n*1.15;float m=smoothstep(1.02,.88,edge)*smoothstep(top+.02,top-.05,el+n*.28);
   float rim=smoothstep(.45,1.,edge)*(.5+.8*n2)+smoothstep(top-.30,top,el+n*.28)*(.5+.9*n2);vec3 pc=mix(vec3(.020,.012,.009)+c1*.10*pow(ridg(pp*2.2+3.),2.),c1*vec3(1.1,.85,.62),rim*rim*.70)+c2*pow(rim,4.)*.5;pc*=.45+.75*n2;c=mix(c,pc*(.62+.4*fi*.3),m);}}
 if(mode>4.5){for(int k=0;k<3;k++){float sc=9.+float(k)*8.;vec3 p=v*sc,i=floor(p),f=fract(p)-.5;float h=h31(i+float(k)*17.);if(h>.86){vec3 o=(vec3(h31(i+1.),h31(i+2.),h31(i+3.))-.5)*.5;vec3 e=f-o;float st=1.+h31(i+5.)*3.;vec3 ax=normalize(vec3(h31(i+7.)-.5,h31(i+8.)-.5,h31(i+9.)-.5));float al=dot(e,ax);float r=length(vec2(length(e-ax*al)*st,al));c+=mix(vec3(1.,.72,.45),vec3(.6,.75,1.),h31(i+4.))*exp(-r*22.)*.09*(h-.8)*5.;}}}
 gl_FragColor=vec4(c,1.);}`;
export const PLANET=NOISE+`
varying vec3 n,p,o;varying vec2 u2;uniform sampler2D t,t2,t3;uniform vec3 sun,sc,atm;uniform float ak,time,kind,R,shR0,shR1,k0;uniform vec3 rn;
vec3 surf(vec3 q,float lod,out float sp,out vec3 em,out float cl){sp=0.;em=vec3(0.);cl=0.;vec3 c=vec3(.5);
 float n1=fbm(q*2.1),n2=fbm(q*5.3+11.),n3=mix(.5,fbm(q*46.),lod),n4=mix(.5,fbm3(q*230.),lod*lod);
 if(kind<.5){float cr=ridg(q*3.2+3.);c=mix(vec3(.48,.60,.68),vec3(.86,.90,.92),n1);c=mix(c,vec3(.34,.24,.20),smoothstep(.72,.9,cr)*.75);c*=.72+.5*n3;sp=.35;}
 else if(kind<1.5){c=mix(vec3(.012,.045,.09),vec3(.03,.10,.15),n2);sp=1.;cl=smoothstep(.44,.72,fbm(q*vec3(2.2,4.4,2.2)+fbm3(q*3.)*1.6+time*.004));}
 else if(kind<2.5){float l=smoothstep(.49,.52,n1+(n2-.5)*.35);vec3 land=mix(vec3(.11,.13,.05),vec3(.34,.25,.15),n2);land=mix(land,vec3(.8),smoothstep(.62,.8,abs(q.y)+n2*.2));c=mix(vec3(.010,.032,.07),land*(.7+.6*n3),l);sp=1.-l;cl=smoothstep(.50,.74,fbm(q*vec3(2.4,4.,2.4)+fbm3(q*3.+5.)*1.7+time*.004));}
 else if(kind<3.5){float cr=ridg(q*4.);c=mix(vec3(.17,.145,.125),vec3(.40,.35,.30),n1*.6+cr*.4);c*=.55+.5*n3+.4*n4;}
 else if(kind<4.5){float w=fbm(q*vec3(1.6,5.,1.6)+fbm3(q*2.)*1.8+time*.003);c=mix(vec3(.55,.38,.20),vec3(.92,.80,.58),w);}
 else if(kind<5.5){float cr=1.-smoothstep(.0,.16,abs(fbm(q*3.4)-.5));float cr2=1.-smoothstep(0.,.10,abs(fbm(q*9.+4.)-.5));c=mix(vec3(.045,.038,.036),vec3(.15,.12,.105),n2)*(.6+.7*n3);em=vec3(2.6,.42,.05)*pow(cr*.8+cr2*.35*cr,2.4)*(.6+.6*n2);}
 else{float w=fbm(q*vec3(1.2,7.,1.2)+fbm3(q*2.4)*1.3+time*.004);c=mix(vec3(.030,.040,.060),vec3(.14,.17,.22),w);float st=smoothstep(.72,.85,fbm(q*4.+9.));em=vec3(.05,.07,.12)*st*step(.96,vn(vec3(time*1.1)+floor(q*4.)));}
 return c;}
void main(){vec3 N=normalize(n),V=normalize(-p);float dist=length(p),lod=clamp(1.-dist/(R*3.2),0.,1.);float ndl=dot(N,sun);vec3 c,em=vec3(0.);float sp=0.,cl=0.;
#ifdef EARTH
 vec3 q=texture2D(t2,u2).rgb;c=texture2D(t,u2).rgb;float det=mix(.5,fbm(o*40.),lod);c*=.7+.6*det;sp=smoothstep(.55,.25,q.g);vec2 cu=u2+vec2(time*.0004,0.);cl=smoothstep(.12,.85,texture2D(t2,cu).b+(det-.5)*.5*lod);em=pow(texture2D(t3,u2).rgb,vec3(1.35))*vec3(1.9,1.4,.85)*smoothstep(.08,-.10,ndl)*(1.-cl*.8);c*=1.5;
#elif defined(TEX)
 vec2 uu=u2;
 #ifdef GAS
 uu.x+=time*.0006*(1.+.4*sin(u2.y*40.));uu+=(vec2(fbm3(o*vec3(9.,22.,9.)+time*.01),fbm3(o*vec3(9.,22.,9.)+20.))-.5)*.006*(.3+lod);
 #endif
 c=texture2D(t,uu).rgb;c*=mix(1.,.62+.76*fbm(o*
 #ifdef GAS
 vec3(24.,90.,24.)
 #else
 60.
 #endif
 ),lod*.8);
#else
 c=surf(normalize(o),lod,sp,em,cl);
#endif
#ifdef BUMP
 {vec3 q=normalize(o)*k0;float e=.012;float h0=fbm(q);vec3 g=vec3(fbm(q+vec3(e*k0,0,0)),fbm(q+vec3(0,e*k0,0)),fbm(q+vec3(0,0,e*k0)))-h0;N=normalize(N-(g-dot(g,N)*N)*(1.6+2.*lod));ndl=dot(N,sun);}
#endif
 float day=smoothstep(-.08,.22,ndl);float sh=1.;
#ifdef RING
 {float a=dot(sun,rn);float s=-dot(o*R,rn)/a;if(s>0.){float r=length(o*R+sun*s);float x=(r-shR0)/(shR1-shR0);if(x>0.&&x<1.)sh=1.-.8*smoothstep(.03,.28,texture2D(t2,vec2(x,.5)).g);}}
#endif
 vec3 L=sc*sh;vec3 H=normalize(sun+V);vec3 col=c*L*max(ndl,0.)*2.2;col+=L*pow(max(dot(N,H),0.),110.)*sp*(1.-cl)*1.6*day;col=mix(col,L*max(ndl+.05,0.)*2.*vec3(.92,.94,.97),cl*.9);col+=em*(1.-cl*.7)+c*.006;
 float f=1.-max(dot(normalize(n),V),0.);vec3 A=mix(atm*vec3(1.5,.75,.45),atm,smoothstep(-.05,.35,ndl));col=mix(col,A*L*day*1.1,clamp((pow(f,3.2)*.9+.05)*ak*1.6,0.,1.));
 gl_FragColor=vec4(col,1.);}`;
export const STAR=NOISE+`
varying vec3 n,p,o;uniform vec3 sc;uniform float time,rough,k;
void main(){vec3 N=normalize(n),V=normalize(-p);float mu=max(dot(N,V),0.);vec3 q=normalize(o);float s=mix(26.,3.6,rough);
 float g=fbm(q*s+vec3(time*.05)+fbm3(q*s*.5-time*.03)*1.4);float cells=1.-abs(vn(q*s*2.6+time*.11)*2.-1.);float fine=vn(q*s*9.+time*.3);
 float b=.62+.65*g+.20*cells+.10*fine;float spot=smoothstep(.72,.80,fbm(q*5.3+40.))*(1.-.6*rough);b*=1.-.72*spot;
 float limb=.30+.70*pow(mu,.62);vec3 c=pow(sc,vec3(1.+.9*(1.-b*limb)))*b*b*limb*k;float rim=pow(1.-mu,5.);c+=sc*rim*k*.25*(.5+fbm(q*9.+time*.15));gl_FragColor=vec4(c,1.);}`;
export const HOLE=NOISE+`
varying vec3 wp;uniform vec3 ce,dn,tint;uniform float rs,disc,dT,time,feed,sp;uniform samplerCube sky;uniform mat3 dm;
vec3 bb(float x){return mix(mix(vec3(1.,.20,.035),vec3(1.,.62,.30),smoothstep(.0,.55,x)),vec3(.62,.78,1.15),smoothstep(.55,1.25,x));}
void main(){vec3 rd=normalize(wp),ro=-ce/rs;float B=dot(ro,rd),C=dot(ro,ro)-196.;float D=B*B-C;if(D<0.)discard;float t0=max(-B-sqrt(D),0.);vec3 x=ro+rd*t0,v=rd;vec3 h=cross(x,v);float h2=dot(h,h);
 float imp=length(cross(ro,rd));vec3 col=vec3(0.);float tr=1.;bool cap=false;float yo=dot(x,dn);float jit=h31(vec3(gl_FragCoord.xy,time))*.6;
 for(int i=0;i<STEPS;i++){float r2=dot(x,x),r=sqrt(r2);if(r<1.){cap=true;break;}if(r>14.2&&dot(x,v)>0.)break;float dt=clamp((r-.92)*.17,.035,1.5)*(i==0?1.-jit*.5:1.);v+=-1.5*h2*x/(r2*r2*r)*dt;vec3 nx=x+v*dt;float y=dot(nx,dn);
  if(disc>.01&&y*yo<0.){float f=yo/(yo-y);vec3 q=mix(x,nx,f);float R=length(q);if(R>2.55&&R<10.5){vec3 e=dm*q;float an=atan(e.z,e.x);float om=1.9/pow(R,1.5);float ph=an+time*om*sp;
    float nz=fbm(vec3(cos(ph)*R*1.1,sin(ph)*R*1.1,R*2.7))*.8+.5*fbm3(vec3(cos(ph*1.)*R*3.,sin(ph)*R*3.,R*8.));float ringy=.55+.9*fbm3(vec3(R*4.2,nz*1.5,2.));nz=pow(nz,1.7)*1.9;
    float T=pow(3./R,.75)*pow(max(1.-sqrt(2.5/R),0.001),.25)*2.05;vec3 vd=normalize(cross(dn,q));float be=.62/sqrt(R-.9);float dop=1./(1.+be*dot(vd,normalize(v)))*sqrt(1.-be*be)*sqrt(max(1.-1./R,.05));
    float I=pow(dop,3.4)*T*T*nz*ringy*smoothstep(10.5,6.,R)*smoothstep(2.55,3.,R);float a=clamp(disc*(.35+nz*.75)*smoothstep(10.5,7.,R)*smoothstep(2.55,2.95,R),0.,.96);col+=tr*bb((T*dop-.42)*dT)*I*1.35*disc*(1.+feed);tr*=1.-a;}}
  yo=y;x=nx;if(tr<.02)break;}
 float edge=smoothstep(14.,10.5,imp);if(!cap){vec3 b=textureCube(sky,vec3(-v.x,v.yz)).rgb;col+=tr*b;tr=0.;}else tr=0.;
 float a=length(ro)<13.5?1.:edge;gl_FragColor=vec4(col,a);}`;
export const WORM=NOISE+`
varying vec3 n,p;uniform samplerCube a,b;uniform float time,on;uniform vec3 tint;
void main(){vec3 N=normalize(n),V=normalize(p);float mu=max(dot(-V,N),0.);float r=sqrt(1.-mu*mu);vec3 rf=refract(V,N,.55);vec3 dir=normalize(mix(V,-reflect(V,N),pow(r,1.6)*.85));vec3 in2=textureCube(b,vec3(-dir.x,dir.yz)).rgb*1.35;
 vec3 o2=textureCube(a,vec3(-reflect(V,N).x,reflect(V,N).yz)).rgb;float ring=exp(-pow((r-.955)*24.,2.));float k=smoothstep(.90,.99,r);vec3 c=mix(in2,o2,k);c+=(tint*.5+.5)*ring*(1.1+.5*vn(vec3(atan(N.y,N.x)*4.,time*.6,r*8.)))*1.5;c+=tint*.05*pow(r,3.);gl_FragColor=vec4(c,1.);}`;
export const SHELL=NOISE+`
varying vec3 n,p,o;uniform vec3 c;uniform float k,time,sd,thin;
void main(){vec3 N=normalize(n),V=normalize(-p);float f=1.-abs(dot(N,V));vec3 q=normalize(o);float r=ridg(q*5.+sd+time*.015),g=fbm(q*2.4+sd);float fil=pow(r,3.2)*2.6*smoothstep(.30,.62,g);float a=(pow(f,2.2)*1.3+.13)*(.18+fil);gl_FragColor=vec4(c*a*k*smoothstep(40.,900.,length(p)),1.);}`;
export const CONE=NOISE+`
varying vec3 o,p;varying float l;uniform vec3 c;uniform float k,time,kn,core;
void main(){float r=length(o.xy);float a=exp(-r*r*3.4)+core*exp(-r*r*34.);float e=smoothstep(1.,.72,r);float n=fbm(vec3(o.xy*2.6,l*kn*9.-time*1.6));float kk=mix(1.,.35+1.5*pow(vn(vec3(l*kn*5.-time*.35,2.,3.)),2.),min(kn,1.));gl_FragColor=vec4(c*a*e*(.45+n)*kk*k*smoothstep(1.,.55,l)*smoothstep(0.,.012,l)*smoothstep(20.,500.,length(p)),1.);}`;
export const BASIC='varying vec3 n,p,o;varying vec2 u2;void main(){u2=uv;o=normalize(position);n=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';
