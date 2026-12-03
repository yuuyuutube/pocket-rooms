import { box, circ3, ellipsoid, hexa, leaf, prism, prismY, rbox, type Decal, type P2, type P3, type PolyPrim, type Prim } from '../../../art/iso3d';
import { lighten } from '../../../art/color';
import { builtIn } from '../../define';
import { C,SERIES,variants,beam,bloom,sheepCrest,sheepHead } from './common';

export const lionToy=builtIn({
  id:'ny-sheep-shishimai',name:'羊羊獅子舞玩具',category:'small',collectionId:SERIES,tags:['羊年','新年','獅子舞','玩具'],
  footprint:{w:1.25,d:1},height:1.18,joinedSurfaces:true,variants,stackTags:['small'],animation:{frames:4,fps:2},
  model:p=>{
    const accent=p.accent??C.red,wool=p.wool??C.wool,phase=Number(p.__frame??0),angle=[0,-.08,-.18,-.08][phase];
    const parts:Prim[]=[];
    for(const x of [-.28,.28])for(const y of [-.28,.24])parts.push(ellipsoid([x,y,.18],[.1,.1,.15],wool),rbox(x-.08,y-.08,0,x+.08,y+.08,.08,.025,C.dark));
    // Pleated green dance cloth forms the rear body, with broad cream spots.
    for(let i=0;i<6;i++){
      const y=-.47+i*.1,z=.55+(i%2)*.07;
      parts.push(prismY([[-.4,.27],[.4,.27],[.37,z],[.21,z+.13],[-.21,z+.13],[-.37,z]],y,y+.105,C.pine));
      if(i%2===0)parts.push(ellipsoid([-.18,y+.05,z+.1],[.07,.05,.018],C.paper));
    }
    const face=rbox(-.46,-.02,.65,.46,.43,1.04,.13,accent);
    const eyes:Decal[]=[];
    for(const x of [-.21,.21]){
      eyes.push({pts:circ3([x,.432,.865],[1,0,0],[0,0,1],.105,16,.085),fill:C.paper,normal:[0,1,0]},
        {pts:circ3([x,.435,.866],[1,0,0],[0,0,1],.043,12,.054),fill:C.ink,normal:[0,1,0]});
    }
    face.decals.push(...eyes);
    parts.push(face,box(-.32,.385,.47,.32,.425,.72,C.dark),ellipsoid([0,.44,.72],[.105,.065,.07],C.pine));
    for(const x of [-.21,.21])parts.push(rbox(x-.13,.38,.97,x+.13,.45,1.055,.05,C.gold));
    for(const side of [-1,1])parts.push(ellipsoid([side*.43,.04,1.04],[.13,.095,.08],wool),ellipsoid([side*.33,-.015,1.1],[.16,.12,.08],wool));
    const jaw:PolyPrim[]=[rbox(-.38,.03,.48,.38,.46,.58,.06,accent)];
    for(let i=0;i<5;i++)jaw.push(box(-.29+i*.12,.405,.57,-.215+i*.12,.445,.63,C.paper));
    // Rotate every jaw point and decal about its rear hinge; it never floats.
    const rotate=([x,y,z]:P3):P3=>[x,.04+(y-.04)*Math.cos(angle)-(z-.6)*Math.sin(angle),.6+(y-.04)*Math.sin(angle)+(z-.6)*Math.cos(angle)];
    for(const j of jaw){j.verts=j.verts.map(rotate);for(const d of j.decals)d.pts=d.pts.map(rotate);parts.push(j);}
    for(const x of [-.35,.35])parts.push(beam([x,.04,.51],[x,.04,.71],.035,C.gold));
    return parts;
  }
});

export const hagoita=builtIn({
  id:'ny-hagoita',name:'梅枝羽子板屏飾',category:'small',collectionId:SERIES,tags:['新年','羽子板','羽根','梅花'],
  footprint:{w:1.5,d:.625},height:1.8,joinedSurfaces:true,variants,stackTags:['small'],
  model:p=>{
    const accent=p.accent??C.red,parts:Prim[]=[rbox(-.65,-.27,0,.65,.27,.1,.11,C.dark)];
    for(const [x,y,lean,h,color] of [[-.24,-.08,-.19,1.7,accent],[.26,.04,.18,1.42,C.gold]] as const){
      const shape:P2[]=[[-.06,.08],[.06,.08],[.06,.52],[.23,.61],[.29,h-.15],[.17,h],[-.17,h],[-.29,h-.15],[-.23,.61],[-.06,.52]];
      const board=prismY(shape,y-.028,y+.028,color);
      const art:Prim[]=[board,prismY([[-.05,.09],[.05,.09],[.05,.5],[-.05,.5]],y+.03,y+.04,C.wood)];
      if(x<0){board.decals.push(...sheepCrest(0,y+.03,1.18,.25));art.push(...bloom(.08,y+.05,.76,.13,C.paper));}
      else {art.push(...bloom(-.05,y+.05,.95,.16,C.paper),...bloom(.12,y+.05,1.17,.095,accent));}
      const tilt=([px,py,pz]:P3):P3=>[x+px*Math.cos(lean)+pz*Math.sin(lean),py,-px*Math.sin(lean)+pz*Math.cos(lean)];
      for(const part of art){if(part.kind!=='poly')continue;part.verts=part.verts.map(tilt);if(part.rounded)part.rounded=undefined;for(const d of part.decals)d.pts=d.pts.map(tilt);parts.push(part);}
    }
    // The shuttlecock stands on its seed, with five individually tilted feathers.
    parts.push(ellipsoid([.38,.18,.17],[.075,.065,.075],C.ink));
    for(let i=0;i<5;i++){const a=i/5*Math.PI*2;parts.push(leaf([.38,.18,.2],[Math.cos(a)*.12,Math.sin(a)*.08,.25],[Math.cos(a+Math.PI/2),Math.sin(a+Math.PI/2),0],1,.035,i%2?C.paper:accent));}
    return parts;
  }
});

export const treasureShip=builtIn({
  id:'ny-treasure-ship',name:'初夢寶船小夜燈',category:'light',collectionId:SERIES,tags:['羊年','新年','寶船','小夜燈','初夢'],
  footprint:{w:2,d:1.5},height:1.97,joinedSurfaces:true,variants,animation:{frames:6,fps:2},
  model:p=>{
    const accent=p.accent??C.red,wool=p.wool??C.wool,phase=Number(p.__frame??0),glow=lighten(C.gold,.1+.15*(1+Math.sin(phase/6*Math.PI*2+.18))),parts:Prim[]=[];
    const outer:P2[]=[[-.97,0],[-.7,-.37],[.55,-.4],[.95,0],[.55,.4],[-.7,.37]];
    const lower=outer.map(([x,y]):P3=>[x*.62,y*.6,.08]),upper=outer.map(([x,y]):P3=>[x,y,.5]);
    // Six thick hull planks create a genuinely hollow boat around the deck.
    for(let i=0;i<6;i++){
      const j=(i+1)%6,a=lower[i],b=lower[j],c=upper[j],d=upper[i];
      const inset=(v:P3):P3=>[v[0]*.84,v[1]*.76,v[2]];
      parts.push(hexa([a,b,inset(b),inset(a),d,c,inset(c),inset(d)],accent));
    }
    parts.push(prism(outer.map(([x,y])=>[x*.82,y*.7]),.21,.3,C.wood));
    // Upturned bow and stern carry a continuous carved curl.
    for(const side of [-1,1]){
      const points:P3[]=[];
      for(let i=0;i<=12;i++){const a=-Math.PI/2+i/12*Math.PI*1.2;points.push([side*(.82+Math.cos(a)*.12),0,.6+Math.sin(a)*.14]);}
      for(let i=1;i<points.length;i++)parts.push(beam(points[i-1],points[i],.045,C.gold));
    }
    parts.push(beam([0,-.15,.25],[0,-.15,1.91],.028,C.dark),beam([-.67,-.15,1.76],[.67,-.15,1.76],.023,C.wood));
    // Curved sail is solid cloth with two sides, not a flat rectangle in space.
    for(let j=0;j<6;j++)for(let i=0;i<6;i++){
      const point=(u:number,v:number):P3=>[(u-.5)*1.24*(.93+.07*Math.sin(v*Math.PI)),-.13+Math.sin(u*Math.PI)*Math.sin(v*Math.PI)*.23,.68+v*1.08];
      const a=point(i/6,j/6),b=point((i+1)/6,j/6),c=point((i+1)/6,(j+1)/6),d=point(i/6,(j+1)/6);
      const cloth=hexa([a,b,c,d,...[a,b,c,d].map(([x,y,z]):P3=>[x,y-.018,z])],i===0||i===5?accent:C.paper);parts.push(cloth);
    }
    // Raised sun medallion sits on the sail's curved belly.
    parts.push(ellipsoid([0,.108,1.24],[.18,.035,.18],glow));
    const passenger=sheepHead([-.4,.015,.58],.17,wool);
    parts.push(...passenger,ellipsoid([-.4,-.015,.39],[.2,.16,.15],wool));
    const bag=ellipsoid([.4,.02,.5],[.18,.16,.2],C.gold);parts.push(bag,ellipsoid([.4,.02,.71],[.07,.06,.05],accent));
    for(const x of [-.43,0,.43]){
      const window=ellipsoid([x,.367,.37],[.083,.022,.065],glow);parts.push(window);
    }
    parts.push(...[-.43,.43].map(x=>rbox(x-.13,-.16,0,x+.13,.16,.09,.025,C.dark)));
    return parts;
  }
});
