import { box, ellipsoid, hexa, ngon, prism, prismX, prismY, rbox, type P2, type Prim } from '../../../art/iso3d';
import { lighten } from '../../../art/color';
import { builtIn,surface } from '../../define';
import { C,SERIES,variants,beam,sheepCrest,vapour,disc } from './common';

export const sweetCart=builtIn({
  id:'ny-wagashi-cart',name:'羊店長和菓子攤',category:'storage',collectionId:SERIES,tags:['羊年','新年','推車','和菓子','攤車'],
  footprint:{w:2.75,d:1.5},height:2.4,joinedSurfaces:true,variants,animation:{frames:6,fps:3},
  surfaces:[surface('counter',.3,.9,2.05,1.4,1.04,['small'])],
  model:p=>{
    const accent=p.accent??C.red,wool=p.wool??C.wool,phase=Number(p.__frame??0),parts:Prim[]=[];
    for(const x of [-1.06,1.06])for(const y of [-.45,.45]){
      const wheel=prismX(ngon(y,.21,.2,20),x-.045,x+.045,C.dark);parts.push(wheel);
      parts.push(beam([x-.055,y,.21],[x+.055,y,.21],.075,C.gold));
    }
    parts.push(rbox(-1.19,-.58,.29,1.19,.58,.39,.045,C.wood),rbox(-1.12,-.5,.37,1.12,.5,.94,.06,wool),
      box(-1.14,.49,.41,1.14,.53,.59,accent),rbox(-1.24,-.65,.94,1.24,.69,1.04,.055,C.wood,{top:'#e5bf8a'}));
    // Three deep, framed display cubbies contain original sculpted sweets.
    for(let i=0;i<3;i++){
      const x=-.78+i*.78;
      parts.push(box(x-.34,-.48,1.04,x+.34,-.44,1.42,C.dark),box(x-.34,-.44,1.04,x+.34,-.02,1.08,C.paper));
      for(const xx of [x-.34,x+.31])parts.push(box(xx,-.44,1.04,xx+.03,-.01,1.42,C.wood));
      parts.push(box(x-.34,-.44,1.39,x+.34,-.01,1.43,C.wood));
      for(const dx of [-.15,.15]){
        if(i===0){parts.push(rbox(x+dx-.1,-.32,1.08,x+dx+.1,-.13,1.19,.025,'#e6cfa8'),rbox(x+dx-.1,-.32,1.185,x+dx+.1,-.13,1.225,.025,accent));}
        else if(i===1){parts.push(ellipsoid([x+dx,-.23,1.17],[.11,.11,.09],wool));for(const ox of [-.065,0,.065])parts.push(ellipsoid([x+dx+ox,-.24,1.235],[.052,.045,.035],wool));}
        else {for(let petal=0;petal<5;petal++){const a=petal/5*Math.PI*2;parts.push(ellipsoid([x+dx+Math.cos(a)*.05,-.23+Math.sin(a)*.05,1.13],[.055,.055,.045],C.peach));}parts.push(disc(x+dx,-.23,1.16,.025,.015,C.gold));}
      }
    }
    for(const x of [-1.14,1.14])for(const y of [-.53,.53])parts.push(beam([x,y,1],[x,y,1.97],.035,C.dark));
    // Barrel canopy: real curved sections with a striped face, visible in back views too.
    for(let stripe=0;stripe<8;stripe++)for(let j=0;j<10;j++){
      const x0=-1.32+stripe*.33,x1=x0+.33,y0=-.73+j*.146,y1=y0+.146;
      const z=(y:number)=>1.91+.25*Math.sqrt(Math.max(0,1-(y/.78)**2));
      parts.push(hexa([[x0,y0,z(y0)],[x1,y0,z(y0)],[x1,y1,z(y1)],[x0,y1,z(y1)],[x0,y0,z(y0)+.035],[x1,y0,z(y0)+.035],[x1,y1,z(y1)+.035],[x0,y1,z(y1)+.035]],stripe%2?wool:accent));
    }
    // Each valance is a hanging cloth panel: flat top embedded in the roof,
    // straight shoulders and a semicircular lower edge. Both eaves are finished.
    const eave=1.91+.25*Math.sqrt(1-(.73/.78)**2);
    for(let stripe=0;stripe<8;stripe++){
      const x0=-1.32+stripe*.33,x1=x0+.33,cx=(x0+x1)/2,shoulder=eave-.045;
      const hem:P2[]=[[x0,eave+.03],[x1,eave+.03],[x1,shoulder]];
      for(let i=1;i<=12;i++){const a=i/12*Math.PI;hem.push([cx+Math.cos(a)*.165,shoulder-Math.sin(a)*.165]);}
      for(const [y0,y1] of [[.715,.75],[-.75,-.715]])parts.push(prismY(hem,y0,y1,stripe%2?wool:accent));
    }
    const badge=rbox(-.26,.6,1.94,.26,.66,2.39,.14,accent,{decals:sheepCrest(0,.662,2.16,.22)});parts.push(badge);
    // A small serving tea is part of this sculpted stall, with restrained steam.
    parts.push(disc(.89,.35,1.04,.115,.018,accent),prism(ngon(.89,.35,.071,20),1.058,1.2,'#9eb89d',{taper:1.16}),disc(.89,.35,1.195,.064,.007,'#9aab6b'),vapour(.89,.35,1.215,phase));
    // Back has its own cabinet door rather than a blank or mirrored front.
    parts.push(rbox(-.83,-.535,.47,.83,-.505,.86,.025,lighten(wool,.06)),beam([-.1,-.55,.67],[.1,-.55,.67],.018,C.gold));
    return parts;
  }
});
