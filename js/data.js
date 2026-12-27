import {SLOTS,CREW} from './catalog.js';
import {clamp} from './util.js';
export {SLOTS,CREW};
export const slot=id=>SLOTS.find(s=>s.id===id), opt=(sid,oid)=>{const s=slot(sid);return s.options.find(o=>o.id===oid)||s.options[0]}, crew=id=>CREW.find(c=>c.id===id)||CREW[0];
// ---------------------------------------------------------------- the strength ladder
// Ranked by total energy released (order of magnitude). threat = how dangerous it is to a ship in this game, 1 to 5.
export const LADDER=[
 {id:'meteoroid',name:'Micrometeoroid stream',j:'200 J per grain',e:2.3,threat:2,fact:'A grain weighing a milligram hits like a bullet at 20 km/s.',does:'Eats the shield, then the hull.',use:'The dusty lane is usually the short one. Put power in shields and take it.',tell:'Power to shields',dur:9},
 {id:'boulder',name:'Asteroid and ring boulders',j:'2 × 10¹¹ J',e:11.3,threat:4,fact:'A one-tonne rock at 20 km/s carries about 50 tonnes of TNT.',does:'A hit can take half your hull.',use:'Fields limit your drive, but the way round is longer.',tell:'Rocks ahead'},
 {id:'comet',name:'Comet',j:'2 × 10²³ J',e:23.3,threat:2,fact:'A comet’s tail always points away from its star.',does:'Ice and gas batter you near the head.',use:'Fly along the tail and the gas pushes you.',tell:'Ride the tail',dur:16},
 {id:'tidal',name:'Moon torn apart by tides',j:'2 × 10²⁴ J',e:24.3,threat:3,fact:'Too close to a planet, tides beat a moon’s own gravity.',does:'Fills the lane with fresh rubble.',use:'The gaps open as the cloud spreads. Late is safer than early.',tell:'Fresh rubble on the route',dur:16},
 {id:'cme',name:'Stellar flare and mass ejection',j:'10²⁵ J',e:25,threat:3,fact:'The flash reaches Earth in 8 minutes. The cloud takes a day or more.',does:'Heats the ship and drains shields.',use:'Point away from the star as the front hits and surf it.',tell:'Turn your tail to the star and surf',dur:15},
 {id:'nova',name:'White dwarf nova',j:'10³⁸ J',e:38,threat:3,fact:'Only the surface explodes. The star survives and can do it again.',does:'A hot shell rolls over the whole region.',use:'Same trick as a flare, with twice the push.',tell:'Shell inbound. Surf it',dur:16},
 {id:'magnetar',name:'Magnetar giant flare',j:'2 × 10³⁹ J',e:39.3,threat:4,fact:'In gamma rays, one in 2004 briefly outshone the full Moon.',does:'Knocks out your instruments and flight assist.',use:'Put a planet between you and it. Rivals in the open go blind.',tell:'Get behind something solid',dur:7},
 {id:'pulsar',name:'Pulsar beam',j:'10⁴² J over its life',e:42.2,threat:3,fact:'The Crab pulsar spins 30 times a second. It is slowed right down here.',does:'Strips shields while the beam is on you.',use:'Cross just behind the beam. Its wind pushes you outward.',tell:'Cross behind the beam'},
 {id:'kilonova',name:'Kilonova',j:'10⁴⁴ J',e:44,threat:4,fact:'Two neutron stars collide and forge gold and platinum.',does:'A radioactive shell, fast and hot.',use:'Leave on the chirp and stay ahead of the shell.',tell:'Outrun the shell or shield up',dur:16},
 {id:'grb',name:'Gamma-ray burst',j:'10⁴⁵ J in a narrow beam',e:45,threat:5,fact:'The brightest explosions we know of, squeezed into a thin jet.',does:'Destroys almost anything inside the beam.',use:'The beam shoves everything beside it. Pass close, never through.',tell:'Leave the red corridor now',dur:8},
 {id:'bh',name:'Feeding black hole',j:'2 × 10⁴⁶ J per star eaten',e:46.3,threat:5,fact:'Falling matter gives up far more energy than nuclear fusion.',does:'Pulls you in, stretches the hull and slows your clock.',use:'The closest pass is the fastest exit. Too close and time costs you more than you gain.',tell:'Hold your line'},
 {id:'supernova',name:'Core-collapse supernova',j:'3 × 10⁴⁶ J',e:46.5,threat:5,fact:'About 99 percent of the energy leaves as neutrinos, hours before the light.',does:'The biggest shell in the game.',use:'The neutrino alert comes first. Run, then surf.',tell:'Neutrino alert. Run',dur:20},
 {id:'merger',name:'Black hole merger',j:'5 × 10⁴⁷ J',e:47.7,threat:1,fact:'The first one ever detected turned three Suns of mass into ripples in space.',does:'Nearly harmless. Space itself stretches and squeezes.',use:'Boost on the crest of a wave for a huge kick. The size of the kick is invented.',tell:'Boost on each crest',dur:12},
 {id:'jet',name:'Supermassive black hole jet',j:'10⁵⁵ J over its life',e:55,threat:5,fact:'M87’s jet is about 5,000 light years long.',does:'The core of the beam is deadly.',use:'Skim the pale edge of the jet. Nothing pushes harder.',tell:'Skim the edge, stay out of the core'}];
export const ladder=id=>LADDER.find(l=>l.id===id);
// ---------------------------------------------------------------- places. Coordinates in thousands of units.
// body: [id,name,type,x,y,z,radius,options]   gate: [name,x,y,z,radius]
export const REGIONS=[
{id:'near',name:'Leaving Home',place:'Earth to Mars',dist:'Where you live',note:'Past the Moon, through the rubble, round Mars and gone.',sky:{neb:0,mw:1},start:[0,1,-9],
 bodies:[['sun','Sun','star',62,16,-72,6.2,{T:5772}],['earth','Earth','earth',-5.2,-1.7,3,3.2],['moon','Moon','tex',5.7,.2,17,.9,{t:'moon'}],['mars','Mars','tex',9,2,50,1.9,{t:'mars',atm:'#c98a5a',ak:.35}],['jupiter','Jupiter','tex',-44,-6,134,9,{t:'jupiter',gas:1,atm:'#caa986',ak:.4}]],
 fields:[{at:[5,1,34],r:[9,3.5,5],d:.4,kind:'rock',size:[14,110]}],
 gates:[['Moon flyby',4.1,.9,18.4,.42],['Mars',6.7,2.6,51.5,.42],['Gateway',2,7,78,.7]],
 ev:{cme:5,comet:3,meteoroid:3}},
{id:'home',name:'Home Run',place:'Solar System',dist:'Where you live',note:'Past the Moon, through the belt, round Jupiter and out through a gap in Saturn’s rings.',sky:{neb:0,mw:1},start:[0,1,-9],
 bodies:[['sun','Sun','star',62,16,-72,6.2,{T:5772}],['earth','Earth','earth',-5.2,-1.7,3,3.2],['moon','Moon','tex',5.7,.2,17,.9,{t:'moon'}],['mars','Mars','tex',13,2,58,1.9,{t:'mars',atm:'#c98a5a',ak:.35}],['jupiter','Jupiter','tex',-14,-6,94,9,{t:'jupiter',gas:1,atm:'#caa986',ak:.4,belt:[1.25,1.95]}],['saturn','Saturn','tex',-42,8,130,7.4,{t:'saturn',gas:1,atm:'#d8c79a',ak:.4,ring:[1.24,2.27],tilt:[.42,0,.3]}]],
 fields:[{at:[4,1,38],r:[12,4.5,9],d:.5,kind:'rock',size:[14,120]}],
 gates:[['Moon flyby',4.1,.9,18.4,.42],['Belt exit',5,1.4,50,.46],['Mars',10.7,2.6,59.5,.42],['Jupiter',-26,-3,99,.6],{name:'Ring gap',ring:'saturn',k:1.87,a:-.5,r:.62},['Gateway',-60,13,154,.6]],
 ev:{cme:5,comet:3,meteoroid:4}},
{id:'trappist',name:'Seven Worlds',place:'TRAPPIST-1',dist:'41 light years',note:'Seven rocky planets packed around a tiny red star that flares without warning.',sky:{neb:0,mw:1},start:[0,.5,-11],
 bodies:[['star','TRAPPIST-1','star',0,-3.4,54,4.4,{T:2566}],['h','Planet h','proc',6,1,8,.75,{k:'ice'}],['g','Planet g','proc',-5.2,0,21,1.13,{k:'ocean',atm:'#8fb6d8'}],['f','Planet f','proc',9,2,33,1.05,{k:'ice',atm:'#a8c2d2'}],['e','Planet e','proc',-10,-1,43,.92,{k:'terra',atm:'#7fb2e8'}],['d','Planet d','proc',9,-2,66,.78,{k:'rock'}],['c','Planet c','proc',-6,1,78,1.1,{k:'venus',atm:'#e0b070'}],['b','Planet b','proc',4.6,3,92,1.12,{k:'lava',atm:'#c86a3a'}]],
 fields:[],gates:[['Planet g',-3.3,.7,22,.42],['Planet f',7.2,3,34.5,.42],['Star skim',-6.6,.2,57,.5],['Planet c',-4.2,2,79.5,.42],['Gateway',7,4,110,.6]],
 ev:{cme:9,tidal:3,meteoroid:3}},
{id:'betelgeuse',name:'Supergiant’s Edge',place:'Betelgeuse',dist:'About 550 to 700 light years',note:'A dying star so wide it would swallow the orbit of Mars. It could go at any moment.',sky:{neb:.35,c1:'#7a2c18',c2:'#2a3350',mw:.8},start:[8,2,-14],
 bodies:[['star','Betelgeuse','star',-36,-11,62,27,{T:3500,rough:1}],['cinder','Cinder','proc',14.5,3,24,1.6,{k:'lava'}],['wanderer','Wanderer','proc',4,-7,96,1.3,{k:'rock'}]],
 fields:[{at:[6,-1,80],r:[9,5,7],d:.42,kind:'rock',size:[14,110]}],
 gates:[['Cinder',11.7,4.2,25,.42],['The wall of fire',-3.6,1,62,.5],['Wanderer',5.8,-5.4,97.5,.42],['Gateway',-34,8,128,.6]],
 ev:{cme:6,supernova:3,meteoroid:2,comet:2}},
{id:'pillars',name:'Pillars of Creation',place:'Eagle Nebula',dist:'6,500 light years',note:'Columns of gas taller than the gap between stars, lit by newborn giants.',sky:{neb:1,c1:'#b0673a',c2:'#1f6f86',pillars:1,mw:.5},start:[0,0,-13],
 bodies:[['ostar','Newborn giant','star',44,30,96,5.5,{T:33000}],['rogue','Rogue planet','proc',-7.5,1,25,2.4,{k:'gasdark',atm:'#4a5a78'}],['proto','Protostar','star',11,-4,56,2.4,{T:4200,disc:1,jets:1}],['frost','Frost','proc',-13,5,88,1.5,{k:'ice'}]],
 fields:[{at:[0,1,72],r:[10,5,8],d:.45,kind:'dust',size:[16,130]}],
 gates:[['Rogue planet',-4.4,2.4,26,.42],['Protostar jet',6.6,0,53,.5],['Dust lane exit',0,2,84,.46],['Frost',-10.9,6.2,89.5,.42],['Gateway',5,3,116,.6]],
 ev:{meteoroid:6,comet:4,cme:3}},
{id:'eta',name:'Twin Giants',place:'Eta Carinae',dist:'7,500 light years',note:'Two monstrous stars throwing wind at each other inside a cloud from an old eruption.',sky:{neb:.75,c1:'#a8502c',c2:'#41568c',lobes:1,mw:.6},start:[-2,3,-13],
 bodies:[['a','Eta Carinae A','star',0,-7,60,10,{T:22000,rough:.6}],['b','Eta Carinae B','star',15,5,74,4.2,{T:37000}],['slag','Slag','proc',-12.5,2,23,1.3,{k:'lava'}]],
 fields:[{at:[-9,3,40],r:[7,4,7],d:.5,kind:'rock',size:[14,110]}],
 gates:[['Slag',-9.9,3.2,24,.42],['Giant’s shoulder',-12.4,1,59,.5],['Between the giants',8.6,.2,67,.45],['Bow shock',10,-6,92,.5],['Gateway',-8,9,122,.6]],
 ev:{cme:6,nova:5,supernova:2,meteoroid:2}},
{id:'crab',name:'The Lighthouse',place:'Crab Nebula',dist:'6,500 light years',note:'A dead star the size of a city sweeps the course with its beam.',sky:{neb:1,c1:'#c2552e',c2:'#2f7f74',crab:1,mw:.5},start:[0,1,-12],
 bodies:[['pulsar','Crab pulsar','pulsar',0,0,58,.34,{T:60000,g:2600,period:9}],['p1','Husk','proc',10.5,-2,30,1.1,{k:'rock'}],['magnetar','Magnetar','magnetar',-17,6,96,.34,{T:40000,g:2200}],['shade','Shade','proc',-9,3,84,1.7,{k:'gasdark'}]],
 fields:[{at:[-4,1,74],r:[8,5,6],d:.4,kind:'rock',size:[14,100]}],
 gates:[['Husk',8.4,-.9,31,.42],['Pulsar flyby',4.4,1.6,60,.46],['Shade',-6.4,4,85.5,.42],['Magnetar',-13.4,7.6,98,.46],['Gateway',4,5,122,.6]],
 ev:{magnetar:6,meteoroid:3,kilonova:2}},
{id:'twins',name:'Dark Twins',place:'Gaia BH1 and Cygnus X-1',dist:'1,560 and 7,200 light years',note:'One black hole you can’t see until it bends the stars. One you can’t miss.',sky:{neb:.25,c1:'#3a2c58',c2:'#1a3a5c',mw:1},start:[10,1,-13],
 bodies:[['sunlike','Companion','star',19,5,32,5,{T:5850}],['bh1','Gaia BH1','bh',0,-1,46,.46,{disc:0}],['drift','Drift','proc',-10,2,70,1.5,{k:'ice'}],['cyg','Cygnus X-1','bh',-24,3,102,.8,{disc:1,dT:1.25}],['blue','Blue supergiant','star',-52,12,126,12,{T:31000}]],
 fields:[],gates:[['Companion',12.4,2,30,.5],['Gaia BH1',3,.4,48,.46],['Drift',-7.6,3.2,71.5,.42],['Cygnus X-1',-18.6,4.6,105,.5],['Gateway',-12,11,138,.6]],
 ev:{merger:7,meteoroid:2,cme:2}},
{id:'heart',name:'Heart of the Galaxy',place:'Sagittarius A*',dist:'27,000 light years',note:'Four million Suns of darkness in the middle of everything.',sky:{neb:.5,c1:'#8a5a34',c2:'#5a3c6c',core:1,mw:1.5},start:[8,3,-14],
 bodies:[['s2','Star S2','star',16,7,30,3.4,{T:28000}],['bh','Sagittarius A*','bh',0,-5,82,3.2,{disc:.7,dT:.8}],['exile','Exile','proc',-12,2,46,1.8,{k:'gasdark'}],['s38','Star S38','star',-34,14,108,3,{T:26000}]],
 fields:[{at:[-3,2,62],r:[9,4,6],d:.35,kind:'rock',size:[14,110]}],
 gates:[['Star S2',11,4.4,27,.5],['Exile',-9.2,3,47.5,.42],['Last stable orbit',14,-3,86,.6],['Gateway',-4,9,136,.6]],
 ev:{grb:4,kilonova:4,merger:2,meteoroid:2}},
{id:'m87',name:'The Monster',place:'Messier 87',dist:'54 million light years',note:'6.5 billion Suns and a jet longer than a galaxy is thick. The end of the line.',sky:{neb:.12,c1:'#6a4a2c',c2:'#2c3a58',far:1,mw:0},start:[-6,4,-16],
 bodies:[['bh','M87*','bh',0,-8,92,6.4,{disc:1,dT:.95,jet:1}],['last','Last Light','proc',-12,3,26,2,{k:'ice'}],['ember','Ember','star',30,8,58,3.6,{T:3900}]],
 fields:[{at:[-16,1,50],r:[8,5,8],d:.45,kind:'rock',size:[14,120]}],
 gates:[['Last Light',-9.2,4.4,27.5,.44],['Rubble exit',-19,2,62,.48],['Inside the glow',-29,-5,100,.7],['Jet sheath',-4.6,20,112,.7],['Finish',14,10,150,.7]],
 ev:{grb:5,merger:2,kilonova:2}}];
// Which body each waypoint swings round. 0 removes a waypoint that was only a ring in empty space.
export const PASS={near:{'Moon flyby':'moon',Mars:'mars'},home:{'Moon flyby':'moon','Belt exit':0,Mars:'mars',Jupiter:'jupiter'},trappist:{'Planet g':'g','Planet f':'f','Star skim':'star','Planet c':'c'},betelgeuse:{Cinder:'cinder','The wall of fire':'star',Wanderer:'wanderer'},pillars:{'Rogue planet':'rogue','Protostar jet':'proto','Dust lane exit':0,Frost:'frost'},eta:{Slag:'slag','Giant’s shoulder':'a','Between the giants':'b','Bow shock':0},crab:{Husk:'p1','Pulsar flyby':'pulsar',Shade:'shade',Magnetar:'magnetar'},twins:{Companion:'sunlike','Gaia BH1':'bh1',Drift:'drift','Cygnus X-1':'cyg'},heart:{'Star S2':'s2',Exile:'exile','Last stable orbit':'bh'},m87:{'Last Light':'last','Rubble exit':0,'Inside the glow':'bh'}};
// The strength each place asks for. Fall short and you are slower there.
// Rivals fly some places better than others. This evens it out.
export const PACE={eta:1.13,heart:1.07,twins:1.02,home:.965,near:.965};
export const NEED={near:'thrust',home:'sensor',trappist:'thrust',betelgeuse:'cooling',pillars:'turn',eta:'hull',crab:'shield',twins:'boost',heart:'turn',m87:'topspeed'};
export const region=id=>REGIONS.find(r=>r.id===id)||REGIONS[0];
export const ROUTES=[
 {name:'First Flight',note:'Earth to Mars, then a black hole. About two minutes.',r:['near','twins']},
 {name:'Out of the Cradle',note:'The whole Solar System, then seven worlds, then the middle of the galaxy.',r:['home','trappist','heart']},
 {name:'Nursery to Grave',note:'Where stars are born, then where they die.',r:['pillars','betelgeuse','crab']},
 {name:'Heavy Weather',note:'Flares, novas and very big stars.',r:['trappist','eta','betelgeuse']},
 {name:'Into the Dark',note:'Four black holes in one race.',r:['twins','heart','m87']},
 {name:'The Long Way',note:'Nine places, one end of the universe to the other. About 12 minutes.',r:['home','trappist','betelgeuse','pillars','eta','crab','twins','heart','m87']}];
export const CLASSES=[{name:'Survey',note:'Gentle speeds. Learn to fly.',v:1350,ai:.86},{name:'Courier',note:'The standard race.',v:1850,ai:.99},{name:'Interceptor',note:'You will need gravity.',v:2400,ai:1.03},{name:'Relativistic',note:'Barely flyable.',v:3000,ai:1.05}];
export const PCOL=[['hull','Hull'],['accent','Accent'],['trim','Trim'],['glow','Lights'],['cabin','Cabin'],['thread','Stitching']];

// ---------------------------------------------------------------- builds
const first=()=>Object.fromEntries(SLOTS.map(s=>[s.id,s.options[0].id]));
const mk=(name,num,paint,pattern,crewIds,parts,wear=.25,decal=2)=>({name,num,paint,pattern,crew:crewIds,parts:{...first(),...parts},wear,decal});
const P=(hull,accent,trim,glow,cabin,thread)=>({hull,accent,trim,glow,cabin,thread});
export const TEAMS=[
 {id:'meridian',name:'Meridian Survey',motto:'Balanced and forgiving',spec:mk('Longwave','14',P('#e7e5df','#1f5f9e','#2b2f33','#cfe4ff','#3c4147','#d8a24a'),1,['ines_okafor','priya_vantongeren','yuna_castellanos'],{frame:'c_comp',skin:'ti_skin',paint:'satin',colour:'white',rcs:'cold_gas',reactor:'tokamak',fuel:'dhe3',lining:'cu_alloy',nozzle:'bell',magnets:'nb3sn',injector:'coax',pump:'single',propellant:'ch4',power:'stirling',radiator:'panel',coolant:'glycol',debris:'whipple',radshield:'poly',field:'plasma_bub',seat:'foam_seat',fabric:'nomex',panels:'poly_panel',floor:'rubber',lighting:'white_l',displays:'oled',trim:'alu',suit:'cooled'})},
 {id:'tallow',name:'Tallow Deep Works',motto:'Takes a beating and keeps going',spec:mk('Bad Weather','03',P('#6d6f6c','#d2551f','#1d1f21','#ffd9a0','#2c2a27','#d2551f'),4,['anton_mbeki_rowe','kofi_marchetti','leilani_brandt'],{frame:'steel_mono',skin:'inconel',paint:'bare',colour:'warm',rcs:'methox',reactor:'tokamak',fuel:'dhe3',lining:'w_line',nozzle:'long_bell',magnets:'nbti',injector:'swirl',pump:'twin',propellant:'water',power:'brayton',radiator:'armoured',coolant:'nak',debris:'stuffed',radshield:'water_wall',field:'dipole',seat:'shell',fabric:'beta',panels:'al_panel',floor:'grid',lighting:'amber',displays:'gauges',trim:'bare_trim',suit:'gsuit'},.75)},
 {id:'sable',name:'Sable Line',motto:'Pure top speed, poor brakes',spec:mk('Quiet Knife','77',P('#141518','#b9a46a','#0c0d0f','#ff5a3c','#101113','#b9a46a'),3,['tomasz_lindqvist','rashid_holmgren','mei_abernathy'],{frame:'w_keel',skin:'cc_skin',paint:'matte',colour:'black',rcs:'methox',reactor:'mirror',fuel:'u_carbide',lining:'rhenium',nozzle:'long_bell',magnets:'rebco',igniter:'micro',injector:'printed',pump:'magbear',propellant:'h2',power:'stirling',radiator:'armoured',coolant:'li_loop',debris:'foam',radshield:'minimal',field:'sensorfirst',seat:'gimbal',fabric:'leather',panels:'cf_panel',floor:'cork',lighting:'red',displays:'hud',trim:'wood',suit:'light_suit'},.1)},
 {id:'aurelia',name:'Aurelia Works',motto:'Stays cool next to a star',spec:mk('Sun Thief','21',P('#e9dcc0','#b4781e','#3a3128','#ffe2a8','#4a3f33','#e9dcc0'),9,['priya_vantongeren','samir_kowalczyk','ines_okafor'],{frame:'al_li',skin:'al_skin',paint:'gold',colour:'custom',rcs:'hydrazine',reactor:'pebble',fuel:'coated',lining:'li_wall',nozzle:'bell',magnets:'nb3sn',injector:'coax',pump:'electric',propellant:'nh3',power:'brayton',radiator:'droplet',coolant:'li_loop',debris:'foam',radshield:'poly',field:'plasma_bub',seat:'recline',fabric:'pbi',panels:'felt',floor:'cork',lighting:'adaptive',displays:'oled',trim:'wood',suit:'cooled'},.2)},
 {id:'hektor',name:'Hektor Yard',motto:'Launches hard, turns harder',spec:mk('Short Fuse','48',P('#8e1f1f','#e8e4da','#202226','#ffffff','#26282b','#c03030'),2,['kofi_marchetti','ines_okafor','anton_mbeki_rowe'],{frame:'c_comp',skin:'ti_skin',paint:'gloss',colour:'warm',rcs:'methox',reactor:'pulsed',fuel:'dt',lining:'sic',nozzle:'aerospike',magnets:'cu_coil',igniter:'laser',injector:'swirl',pump:'twin',propellant:'h2',power:'supercap',radiator:'panel',coolant:'nak',debris:'whipple',radshield:'bnnt',field:'burst',seat:'shell',fabric:'suede',panels:'cf_panel',floor:'magplate',lighting:'white_l',displays:'visor',trim:'alu',suit:'light_suit'},.3)},
 {id:'fjord',name:'Fjordlys Expedition',motto:'Sees everything coming',spec:mk('North Lantern','62',P('#2f4d4a','#cfd8d2','#1c2423','#a8ffe4','#2f3a39','#cfd8d2'),6,['yuna_castellanos','samir_kowalczyk','leilani_brandt'],{frame:'ti_truss',skin:'sio2',paint:'ceramic',colour:'cool',rcs:'ion_trim',reactor:'tokamak',fuel:'dhe3',lining:'cu_alloy',nozzle:'aerospike',magnets:'nb3sn',igniter:'pgun',injector:'pintle',pump:'electric',propellant:'slush',power:'solidbat',radiator:'panel',coolant:'hexe',debris:'foam',radshield:'shadow',field:'sensorfirst',seat:'foam_seat',fabric:'suede',panels:'felt',floor:'rubber',lighting:'adaptive',displays:'eink',trim:'soft',suit:'rad_vest'},.35)},
 {id:'orrery',name:'Orrery Collective',motto:'Built for black holes',spec:mk('Second Opinion','90',P('#3d2f52','#d9b8ff','#17141d','#c79aff','#221d2b','#d9b8ff'),5,['mei_abernathy','tomasz_lindqvist','anton_mbeki_rowe'],{frame:'w_keel',skin:'ti_skin',paint:'satin',colour:'black',rcs:'hydrazine',reactor:'tokamak',fuel:'coated',lining:'cu_alloy',nozzle:'bell',magnets:'nbti',igniter:'laser',injector:'coax',pump:'magbear',propellant:'ch4',power:'brayton',radiator:'armoured',coolant:'hexe',debris:'stuffed',radshield:'bnnt',field:'dipole',seat:'gimbal',fabric:'leather',panels:'poly_panel',floor:'magplate',lighting:'amber',displays:'hud',trim:'soft',suit:'gsuit'},.3)},
 {id:'kestral',name:'Halfway Freight',motto:'Cheap, loud and quicker than it looks',spec:mk('Return to Sender','55',P('#c9a227','#23262a','#3b3f43','#fff1c9','#3a3a36','#c9a227'),8,['rashid_holmgren','kofi_marchetti','leilani_brandt'],{frame:'steel_mono',skin:'al_skin',paint:'satin',colour:'warm',rcs:'methox',reactor:'pebble',fuel:'u_ceramic',lining:'cu_alloy',nozzle:'aerospike',magnets:'nbti',igniter:'laser',injector:'showerhead',pump:'single',propellant:'ch4',power:'supercap',radiator:'foil',coolant:'li_loop',debris:'whipple',radshield:'poly',field:'burst',seat:'foam_seat',fabric:'pbi',panels:'al_panel',floor:'grid',lighting:'amber',displays:'gauges',trim:'bare_trim',suit:'cooled'},.85)}];
export const team=id=>TEAMS.find(t=>t.id===id)||TEAMS[0];
export const clone=o=>JSON.parse(JSON.stringify(o));
const hex=(c,d)=>/^#[0-9a-f]{6}$/i.test(c)?c:d;
const txt=(s,n,d)=>{const t=String(s??'').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,n);return t||d};
export const cleanName=(s,d='Pilot')=>txt(s,16,d);
// Anything from storage or another player is rebuilt from known values here.
export function cleanSpec(s){
  const base=TEAMS[0].spec;s=s&&typeof s==='object'?s:{};const o={name:txt(s.name,18,base.name),num:String(s.num??'14').replace(/[^0-9A-Za-z]/g,'').slice(0,3),parts:{},paint:{},pattern:clamp(Math.floor(+s.pattern)||0,0,9),wear:clamp(+s.wear||0,0,1),decal:clamp(Math.floor(+s.decal)||0,0,5),crew:[]};
  for(const q of SLOTS)o.parts[q.id]=opt(q.id,s.parts?.[q.id]).id;for(const [k] of PCOL)o.paint[k]=hex(s.paint?.[k],base.paint[k]);
  for(const c of Array.isArray(s.crew)?s.crew:[]){const f=CREW.find(q=>q.id===c);if(f&&!o.crew.includes(f.id)&&o.crew.length<3)o.crew.push(f.id)}for(const c of CREW)if(o.crew.length<3&&!o.crew.includes(c.id))o.crew.push(c.id);return o}
// Compact form for sending to other players.
export const packSpec=s=>[s.name,s.num,SLOTS.map(q=>q.options.findIndex(o=>o.id===s.parts[q.id])).join(''),PCOL.map(([k])=>s.paint[k].slice(1)).join(''),s.pattern,Math.round(s.wear*10),s.decal,s.crew.map(c=>CREW.findIndex(q=>q.id===c)).join('')];
export function unpackSpec(a){if(!Array.isArray(a))return cleanSpec(null);const d=String(a[2]||''),c=String(a[3]||'');return cleanSpec({name:a[0],num:a[1],parts:Object.fromEntries(SLOTS.map((q,i)=>[q.id,q.options[+d[i]]?.id])),paint:Object.fromEntries(PCOL.map(([k],i)=>[k,'#'+c.slice(i*6,i*6+6)])),pattern:a[4],wear:(+a[5]||0)/10,decal:a[6],crew:[...String(a[7]||'')].map(i=>CREW[+i]?.id)})}
export const FX=[['thrust','Acceleration'],['topspeed','Top speed'],['turn','Turning'],['cooling','Cooling'],['hull','Hull'],['shield','Shields'],['sensor','Sensors'],['boost','Boost']];
export function stats(spec){
  const t={thrust:0,topspeed:0,turn:0,cooling:0,hull:0,shield:0,sensor:0,boost:0,mass:-15,focus:0,gtol:0,glare:0};const add=o=>{for(const k in o||{})if(k in t)t[k]+=o[k]};
  const loud={rcs:2.2,colour:1.6,suit:2,igniter:2.2,coolant:2,seat:2,floor:2};
  for(const s of SLOTS){const o=opt(s.id,spec.parts[s.id]),k=loud[s.id]||1;for(const f of [o.fx,o.feel])for(const q in f||{})if(q in t)t[q]+=f[q]*k}
  t.sensor-=Math.max(0,t.glare)*.3;
  for(const id of spec.crew){const c=crew(id);add(c.passive.fx);add(c.drawback.fx)}
  const m=k=>1+.24*Math.tanh(t[k]/8),o={raw:t};for(const [k] of FX)o[k]=m(k);
  o.massK=1+.16*Math.tanh(t.mass/8);o.tons=Math.round(212*(1+t.mass*.028));o.focus=clamp(t.focus,-10,10);o.gtol=6+t.gtol*.55;o.glare=clamp(t.glare,-4,4);
  o.bars=Object.fromEntries(FX.map(([k])=>[k,clamp((o[k]-.76)/.48,0.03,1)]));o.roles=spec.crew.map(id=>crew(id).role);return o}
export const starColor=T=>{const t=T/100;let r,g,b;r=t<=66?255:329.7*Math.pow(t-60,-.1332);g=t<=66?99.47*Math.log(t)-161.12:288.12*Math.pow(t-60,-.0755);b=t>=66?255:t<=19?0:138.52*Math.log(t-10)-305.04;return [r,g,b].map(v=>Math.pow(clamp(v,0,255)/255,2.2))};
