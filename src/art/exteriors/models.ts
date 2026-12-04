/** Original Japanese garden scenery, using the room's 2:1 projection and flat paint. */
import { box, ellipsoid, hexa, leaf, ngon, prism, prismY, rbox, renderPrims, type P2, type P3, type Prim, type RenderedArt } from '../iso3d';

export type SeasonalSceneryKind = 'rock-pool' | 'bamboo-fence' | 'bamboo' | 'snow-rock' | 'snow-lantern' | 'plum-tree' | 'torii' | 'shrine' | 'paper-lantern' | 'kadomatsu' | 'garden-pine';
export const SCENERY_KINDS: SeasonalSceneryKind[] = ['rock-pool','bamboo-fence','bamboo','snow-rock','snow-lantern','plum-tree','torii','shrine','paper-lantern','kadomatsu','garden-pine'];
const C={snow:'#f3f3e9',stone:'#7b898e',wood:'#9d8066',bamboo:'#719286',dark:'#535e65',red:'#bd5e50',gold:'#d4b77a',pine:'#66816a',cream:'#fff0cf'};
const ellipse=(rx:number,ry:number,n=24):P2[]=>Array.from({length:n},(_,i)=>[Math.cos(i/n*Math.PI*2)*rx,Math.sin(i/n*Math.PI*2)*ry]);
const disc=(x:number,y:number,z:number,r:number,h:number,color:string)=>prism(ngon(x,y,r,16),z,z+h,color);

function rod(a:P3,b:P3,r:number,color:string):Prim{
  const d=b.map((v,i)=>v-a[i]) as P3,len=Math.hypot(...d),n=d.map(v=>v/len) as P3;
  const ref:P3=Math.abs(n[2])<.9?[0,0,1]:[0,1,0];
  let u:P3=[n[1]*ref[2]-n[2]*ref[1],n[2]*ref[0]-n[0]*ref[2],n[0]*ref[1]-n[1]*ref[0]];
  const ul=Math.hypot(...u);u=u.map(v=>v/ul) as P3;
  const v:P3=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];
  const verts:P3[]=[];for(const p of [a,b])for(let i=0;i<8;i++){const t=i/8*Math.PI*2;verts.push(p.map((q,j)=>q+r*(Math.cos(t)*u[j]+Math.sin(t)*v[j])) as P3);}
  const faces:number[][]=[[7,6,5,4,3,2,1,0],[8,9,10,11,12,13,14,15]];
  for(let i=0;i<8;i++)faces.push([i,(i+1)%8,8+(i+1)%8,8+i]);
  return {kind:'poly',verts,faces,color,decals:[],layer:0};
}

function rockPool():Prim[]{
  const parts:Prim[]=[prism(ellipse(1.53,1.02),0,.12,'#7e8d94'),prism(ellipse(1.33,.84),.12,.29,'#92b9b3',{top:'#a7c8bf'})];
  // Convex dry-wall blocks surround an uninterrupted water plane. No submerged
  // inner caps or hidden backs may paint across the water.
  for(let i=0;i<16;i++){
    const a=i/16*Math.PI*2,b=(i+1)/16*Math.PI*2;
    const pt=(t:number,rx:number,ry:number,z:number):P3=>[Math.cos(t)*rx,Math.sin(t)*ry,z];
    const h=.48+(i%3)*.015;
    const stone=hexa([pt(a,1.65,1.12,.07),pt(b,1.65,1.12,.07),pt(b,1.33,.84,.29),pt(a,1.33,.84,.29),pt(a,1.65,1.12,h),pt(b,1.65,1.12,h),pt(b,1.33,.84,h),pt(a,1.33,.84,h)],i%3===0?'#879597':C.stone,{layer:1});
    stone.faces=stone.faces.filter((_,j)=>j===1||j===2||j===4);
    parts.push(stone);
  }
  for(const [x,y,rx,ry,z] of [[-1.18,-.58,.46,.25,.53],[.94,-.79,.43,.25,.53],[1.44,.17,.23,.31,.53],[-.79,.96,.39,.16,.53]])parts.push(ellipsoid([x,y,z],[rx,ry,.085],C.snow,{layer:1}));
  for(const [x,y,r] of [[-.4,-.2,.31],[.5,.23,.23]])for(let i=0;i<22;i++){
    const a=i/22*Math.PI*2,b=(i+1)/22*Math.PI*2;
    parts.push(prism([[x+Math.cos(a)*r,y+Math.sin(a)*r*.62],[x+Math.cos(b)*r,y+Math.sin(b)*r*.62],[x+Math.cos(b)*(r-.015),y+Math.sin(b)*(r-.015)*.62],[x+Math.cos(a)*(r-.015),y+Math.sin(a)*(r-.015)*.62]],.292,.294,'#c8e0d4'));
  }
  return parts;
}

function bambooFence():Prim[]{
  const parts:Prim[]=[];
  for(let i=0;i<15;i++){
    const x=-1.4+i*.2;
    parts.push(disc(x,0,0,.072,.98,i%3?C.bamboo:'#819b88'));
    for(const z of [.28,.69])parts.push(disc(x,0,z,.079,.025,'#a2b099'));
  }
  for(const z of [.24,.74])parts.push(box(-1.5,.07,z,1.5,.13,z+.065,C.wood));
  for(const x of [-1.45,1.45])parts.push(box(x-.06,-.08,0,x+.06,.14,1.06,C.wood),rbox(x-.09,-.1,1.04,x+.09,.16,1.1,.035,C.snow));
  parts.push(rbox(-1.49,-.08,.98,1.49,.08,1.04,.04,C.snow));return parts;
}

function bamboo():Prim[]{
  const parts:Prim[]=[];
  for(const [x,y,h] of [[-.23,.02,1.82],[0,-.1,2.35],[.25,.08,1.65],[-.1,.2,1.48]]){
    parts.push(disc(x,y,0,.043,h,C.bamboo));
    for(let z=.36;z<h;z+=.44)parts.push(disc(x,y,z,.052,.021,'#afbaa0'));
    for(const side of [-1,1])for(let i=0;i<3;i++)parts.push(leaf([x,y,h*.62+i*.07],[side*(.25+i*.06),.04,h*.08-i*.08],[0,1,.2],1,.055,i%2?C.bamboo:'#8fa68a'));
  }
  parts.push(ellipsoid([-.1,.07,.05],[.42,.3,.1],C.snow));return parts;
}

function rocks():Prim[]{
  const parts:Prim[]=[];
  for(const [x,y,r,h] of [[-.4,.02,.38,.34],[.16,.12,.46,.49],[.48,-.18,.27,.28]])parts.push(prism(ngon(x,y,r,7,.2),0,h,C.stone,{taper:.7}),ellipsoid([x,y,h],[r*.75,r*.6,.09],C.snow));
  return parts;
}

function stoneLantern():Prim[]{
  const parts:Prim[]=[prism(ngon(0,0,.4,6),0,.09,'#8e9a98')];
  for(let i=0;i<3;i++){const a=i/3*Math.PI*2;parts.push(rod([Math.cos(a)*.25,Math.sin(a)*.25,.06],[Math.cos(a)*.18,Math.sin(a)*.18,.46],.08,C.stone));}
  parts.push(prism(ngon(0,0,.34,6),.42,.52,C.stone),prism(ngon(0,0,.21,6),.53,.88,'#f4d497'));
  for(let i=0;i<6;i++){const a=i/6*Math.PI*2;parts.push(rod([Math.cos(a)*.27,Math.sin(a)*.27,.49],[Math.cos(a)*.27,Math.sin(a)*.27,.93],.037,C.stone));}
  parts.push(prism(ngon(0,0,.53,6),.91,1.1,C.stone,{taper:.24}),prism(ngon(0,0,.48,6),.99,1.17,C.snow,{taper:.12}),ellipsoid([0,0,1.19],[.08,.08,.08],C.stone));
  return parts;
}

function plumTree():Prim[]{
  const parts:Prim[]=[rod([0,0,0],[-.12,.02,1.4],.075,'#81706b'),rod([-.09,0,.65],[-.63,.03,1.55],.045,'#81706b'),rod([-.12,0,1.05],[.55,-.02,1.81],.038,'#81706b'),rod([.28,-.01,1.5],[.67,.04,1.52],.023,'#81706b'),ellipsoid([0,0,.04],[.38,.3,.1],C.snow)];
  for(const [x,y,z] of [[-.63,.03,1.55],[-.45,.02,1.27],[.55,-.02,1.81],[.36,-.02,1.58],[.67,.04,1.52],[-.13,.02,1.35]]){
    for(let i=0;i<5;i++){const a=i/5*Math.PI*2;parts.push(ellipsoid([x+Math.cos(a)*.06,y,z+Math.sin(a)*.06],[.057,.037,.057],'#d3a5ac'));}
    parts.push(ellipsoid([x,y+.036,z],[.025,.012,.025],C.cream));
  }
  return parts;
}

function torii():Prim[]{
  const parts:Prim[]=[];
  for(const side of [-1,1]){
    parts.push(prism(ngon(side*.94,0,.13,12),0,.17,C.dark),rod([side*.94,0,.12],[side*.84,0,2.18],.094,C.red));
  }
  parts.push(box(-1.14,-.09,1.65,1.14,.09,1.82,C.red),box(-.055,-.07,1.8,.055,.07,2.26,C.red));
  const roof:P2[]=[[-1.44,2.24],[-1.1,2.18],[0,2.13],[1.1,2.18],[1.44,2.24],[1.44,2.42],[1.1,2.32],[0,2.28],[-1.1,2.32],[-1.44,2.42]];
  // Convex slices retain the upward sweep without a concave cap being culled.
  for(let i=0;i<4;i++){
    const top=roof.slice(5).reverse();
    parts.push(prismY([roof[i],roof[i+1],top[i+1],top[i]],-.14,.14,C.red));
    parts.push(prismY([[roof[i][0],top[i][1]],[roof[i+1][0],top[i+1][1]],[roof[i+1][0],top[i+1][1]+.055],[roof[i][0],top[i][1]+.055]],-.16,.16,C.dark));
  }
  parts.push(box(-.15,.101,1.89,.15,.145,2.19,C.gold));
  for(let i=0;i<20;i++){
    const x0=-.79+i*.079,x1=x0+.079,z=(x:number)=>1.9-.16*Math.cos(x/.8*Math.PI/2);
    parts.push(rod([x0,.125,z(x0)],[x1,.125,z(x1)],.018,C.gold));
  }
  return parts;
}

function shrine():Prim[]{
  const parts:Prim[]=[box(-1.38,-.95,0,1.38,.95,.14,'#b9b5a0'),box(-1.25,-.84,.14,1.25,.84,.28,'#c7bda1'),box(-1.2,-.73,.28,1.2,.73,.42,C.wood),box(-1.1,-.6,.42,1.1,.6,1.62,'#cfb48c')];
  for(const x of [-1.04,1.04])for(const y of [-.56,.56])parts.push(box(x-.07,y-.07,.4,x+.07,y+.07,1.75,C.red));
  parts.push(box(-.42,.61,.42,.42,.64,1.47,'#806d5d'),box(-.035,.642,.45,.035,.66,1.45,C.gold));
  for(const x of [-.81,.81])for(let i=0;i<4;i++)parts.push(box(x-.18+i*.1,.61,.83,x-.16+i*.1,.65,1.37,C.wood));
  parts.push(box(-1.18,-.66,1.57,1.18,.66,1.73,C.red));
  for(const side of [-1,1])for(let i=0;i<6;i++){
    const y0=side*i*.19,y1=side*(i+1)*.19;
    const z=(y:number)=>2.44-Math.abs(y)*.62+Math.max(0,Math.abs(y)-.8)*.45;
    parts.push(hexa([[-1.5,y0,z(y0)],[1.5,y0,z(y0)],[1.5,y1,z(y1)],[-1.5,y1,z(y1)],[-1.5,y0,z(y0)+.09],[1.5,y0,z(y0)+.09],[1.5,y1,z(y1)+.09],[-1.5,y1,z(y1)+.09]],i%2?'#69746b':'#748075'));
  }
  parts.push(box(-1.55,-.055,2.45,1.55,.055,2.59,C.dark),box(-.51,.77,.28,.51,1.0,.4,C.wood),box(-.62,.92,.14,.62,1.15,.28,C.wood));
  return parts;
}

function paperLantern():Prim[]{
  const parts:Prim[]=[prism(ngon(0,0,.23,6),0,.09,C.dark),rod([0,0,.08],[0,0,1.78],.035,C.wood),rod([0,0,1.76],[.34,0,1.76],.03,C.wood),rod([.29,0,1.76],[.29,0,1.59],.009,C.dark),ellipsoid([.29,0,1.29],[.19,.18,.29],C.cream)];
  for(const z of [1.02,1.53])parts.push(disc(.29,0,z,.115,.045,C.red));
  for(const z of [1.14,1.29,1.44])parts.push(disc(.29,0,z,.185,.012,'#e5d2a5'));
  return parts;
}

function kadomatsu():Prim[]{
  const parts:Prim[]=[prism(ngon(0,0,.29,16),0,.39,'#cbaa70')];
  for(const [x,y,h] of [[-.12,.02,1.0],[.04,-.1,1.27],[.17,.04,.86]]){
    parts.push(prism(ngon(x,y,.067,12),.3,h,C.bamboo),disc(x,y,.54,.074,.018,'#a7b698'));
    for(const side of [-1,1])parts.push(leaf([x,y,.53],[side*.23,0,.19],[0,1,0],1,.06,C.pine));
  }
  parts.push(ellipsoid([-.045,.29,.27],[.075,.028,.055],C.red),ellipsoid([.045,.29,.27],[.075,.028,.055],C.red));return parts;
}

function gardenPine():Prim[]{
  const parts:Prim[]=[rod([0,0,0],[-.16,0,1.32],.07,C.wood)];
  for(const [x,y,z,rx,ry] of [[-.46,.02,1.05,.48,.35],[.34,-.02,1.37,.52,.35],[-.13,.02,1.69,.48,.38]]){
    parts.push(rod([-.1,0,.73],[x,y,z],.035,C.wood),ellipsoid([x,y,z],[rx,ry,.2],C.pine),ellipsoid([x-.15,y,z+.045],[rx*.6,ry*.7,.18],'#82977b'));
  }
  return parts;
}

export function seasonalSceneryModel(kind:SeasonalSceneryKind):Prim[]{
  switch(kind){case 'rock-pool':return rockPool();case 'bamboo-fence':return bambooFence();case 'bamboo':return bamboo();case 'snow-rock':return rocks();case 'snow-lantern':return stoneLantern();case 'plum-tree':return plumTree();case 'torii':return torii();case 'shrine':return shrine();case 'paper-lantern':return paperLantern();case 'kadomatsu':return kadomatsu();case 'garden-pine':return gardenPine();}
}
const cache=new Map<string,RenderedArt>();
export function seasonalSceneryArt(kind:SeasonalSceneryKind,rotation=0){
  const key=`${kind}:${rotation}`;
  let art=cache.get(key);if(!art){art=renderPrims(seasonalSceneryModel(kind),rotation,2,true);cache.set(key,art);}return art;
}
