import { box, circ3, ellipsoid, prism, prismX, prismY, rbox, type Decal, type P3, type Prim } from '../../../art/iso3d';
import { lighten, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { C, SERIES, woodVariants, hoop, oval, steam, rod } from './common';

export const bath=builtIn({
  id:'onsen-hinoki-bath',name:'橢圓檜木暖湯池',category:'storage',collectionId:SERIES,tags:['溫泉','湯池','浴缸','檜木'],
  footprint:{w:2.75,d:2},height:.78,joinedSurfaces:true,variants:woodVariants,animation:{frames:6,fps:3},
  // Open interior: collision follows the four thick walls and bottom.
  collisionVolumes:[{x0:0,y0:0,z0:0,x1:2.75,y1:2,z1:.16},{x0:0,y0:0,z0:.16,x1:.25,y1:2,z1:.78},{x0:2.5,y0:0,z0:.16,x1:2.75,y1:2,z1:.78},{x0:.25,y0:0,z0:.16,x1:2.5,y1:.23,z1:.78},{x0:.25,y0:1.77,z0:.16,x1:2.5,y1:2,z1:.78}],
  model:p=>{
    const wood=p.wood??C.wood,phase=Number(p.__frame??0),decals:Decal[]=[];
    // Thin filled elliptical ripples move within the actual water plane.
    for(const [x,y,r] of [[-.35,-.1,.26],[.43,.18,.2]]) {
      const radius=r+phase*.014,outer=circ3([x,y,.543],[1,0,0],[0,1,0],radius,24,radius*.58),inner=circ3([x,y,.543],[1,0,0],[0,1,0],radius-.014,24,(radius-.014)*.58);
      for(let i=0;i<24;i++)decals.push({pts:[outer[i],outer[(i+1)%24],inner[(i+1)%24],inner[i]],fill:phase%3===0?'#c5e3d8':'#b9dbd0'});
    }
    const walls=hoop(1.32,.94,.12,.1,.75,wood,true);
    for(const board of walls) {
      // Hide the submerged interior below the waterline. Paint all visible dry
      // walls after the water, avoiding BSP cuts across a perfectly flat liquid.
      board.verts[2][2]=.54;board.verts[3][2]=.54;
      // Only the exposed outer wall, dry inner wall and top are visible. End
      // caps are internal stave joints; the sloped submerged underside must not
      // paint over the separate water plane.
      board.faces=board.faces.filter((_,i)=>i===1||i===2||i===4);
      board.faceColors={2:shade(wood,.12)};
    }
    const bands=[...hoop(1.335,.955,.024,.22,.27,C.brass),...hoop(1.335,.955,.024,.57,.62,C.brass)];
    // Only the outside of a flush band is exposed. Its buried inner faces would
    // otherwise become visible through the deliberately omitted submerged wall.
    for(const band of bands){band.faces=[band.faces[2]];band.faceColors=undefined;}
    const shell:Prim[]=[...walls,...bands,...hoop(1.36,.98,.18,.72,.78,wood)];
    for(const part of shell)part.layer=2;
    const parts:Prim[]=[prism(oval(1.28,.9),0,.15,shade(wood,.12)),
      prism(oval(1.195,.815),.16,.54,C.water,{layer:1,top:'#abd7cb',decals}),...shell];
    for(const [x,y,z,s] of [[-.55,-.06,.62,.57],[.47,-.18,.68,.48],[.04,.28,.61,.44]])parts.push(...steam(x,y,z,s,phase));
    return parts;
  }
});

export const bathStool=builtIn({
  id:'onsen-bath-stool',name:'鞍座檜木洗澡椅',category:'sofa',collectionId:SERIES,tags:['澡椅','凳子','檜木'],
  footprint:{w:1,d:.75},height:.42,joinedSurfaces:true,variants:woodVariants,
  surfaces:[surface('seat',.13,.1,.87,.65,.42,['small'])],
  model:p=>{
    const wood=p.wood??C.wood,parts:Prim[]=[];
    // A-shaped end boards with a generous arched foot opening.
    for(const x of [-.32,.32]) {
      parts.push(prismX([[-.3,0],[-.16,0],[-.11,.3],[-.23,.34]],x-.045,x+.045,wood),prismX([[.16,0],[.3,0],[.23,.34],[.11,.3]],x-.045,x+.045,wood),box(x-.045,-.24,.23,x+.045,.24,.34,wood));
    }
    parts.push(box(-.34,-.04,.14,.34,.04,.22,shade(wood,.12)));
    // Two saddle seat planks, central drain gap and raised outer ends.
    for(const [y0,y1] of [[-.32,-.014],[.014,.32]])parts.push(prismY([[-.46,.34],[-.39,.42],[-.24,.405],[.24,.405],[.39,.42],[.46,.34],[.38,.31],[-.38,.31]],y0,y1,wood));
    return parts;
  }
});

export const bucket=builtIn({
  id:'onsen-wash-bucket',name:'提耳木箍湯桶',category:'small',collectionId:SERIES,tags:['木桶','洗澡','提桶'],
  footprint:{w:.75,d:.75},height:.49,joinedSurfaces:true,variants:woodVariants,stackTags:['small'],
  model:p=>{
    const wood=p.wood??C.wood;
    const parts:Prim[]=[prism(oval(.27,.27),0,.07,wood),...hoop(.29,.29,.055,.045,.34,wood,true),...hoop(.30,.30,.025,.08,.11,C.brass),...hoop(.30,.30,.025,.27,.3,C.brass),...hoop(.31,.31,.065,.33,.37,C.end)];
    for(const x of [-.27,.27])parts.push(prismY([[x-.035,.27],[x+.035,.27],[x+.035,.44],[x,.49],[x-.035,.44]],-.055,.055,wood));
    parts.push(rod([-.27,0,.455],[.27,0,.455],.026,C.dark));
    return parts;
  }
});

export const towels=builtIn({
  id:'onsen-towel-tray',name:'三摺溫泉巾竹托',category:'small',collectionId:SERIES,tags:['毛巾','浴巾','竹托'],
  footprint:{w:1,d:.75},height:.35,joinedSurfaces:true,stackTags:['small'],
  variants:[{id:'milk',swatch:C.cream},{id:'mist',swatch:'#bed1ca',params:{towel:'#bed1ca'}}],
  model:p=>{
    const towel=p.towel??C.cream,parts:Prim[]=[rbox(-.46,-.32,0,.46,.32,.055,.08,C.wood)];
    for(let i=0;i<3;i++) {
      const x=-.36+i*.018,y=-.22+i*.025,z=.055+i*.09;
      const decals:Decal[]=[];
      for(const xx of [x+.04,x+.085])decals.push({pts:[[xx,y+.45,z+.082],[xx+.016,y+.45,z+.082],[xx+.016,y+.45,z+.017],[xx,y+.45,z+.017]],fill:C.sage});
      parts.push(rbox(x,y,z,x+.68,y+.45,z+.09,.035,i===1?lighten(towel,.05):towel,{decals}));
    }
    parts.push(ellipsoid([.22,-.07,.327],[.09,.1,.024],C.sage));
    return parts;
  }
});

export const noren=builtIn({
  id:'onsen-noren',name:'湯煙雙幅暖簾',category:'wall',collectionId:SERIES,tags:['暖簾','湯','布簾','入口'],
  footprint:{w:1.75,d:.25},height:1.16,placement:'wall',wallElevation:1.3,joinedSurfaces:true,
  variants:[{id:'indigo',swatch:C.ink},{id:'plum',swatch:C.plum,params:{cloth:C.plum}}],
  model:p=>{
    const cloth=p.cloth??C.ink,parts:Prim[]=[rod([-.86,0,1.105],[.86,0,1.105],.035,C.dark)];
    for(const side of [-1,1]) {
      const x0=side<0?-.78:.035,x1=side<0?-.035:.78;
      parts.push(prismY([[x0,.1],[x0+.15,.07],[x0+.34,.09],[x1,.04],[x1,1.12],[x0,1.12]],.005,.035,cloth));
      for(const x of [x0+.1,x1-.1])parts.push(box(x-.035,-.015,1.06,x+.035,.05,1.16,cloth));
    }
    // Pictorial bath crest: two semicircles separated by the fabric opening.
    for(const side of [-1,1]) {
      const cx=side*.25, y=.037; const pts:P3[]=[];
      for(let i=0;i<=16;i++){const a=Math.PI+i/16*Math.PI;pts.push([cx+Math.cos(a)*.19,y,.52+Math.sin(a)*.11]);}
      parts.push(prismY(pts.map(([x,,z])=>[x,z]),y,y+.006,C.cream));
      for(const x of [cx-.08,cx+.035])parts.push(prismY([[x,.63],[x+.025,.63],[x+.055,.83],[x+.025,.83]],y,y+.006,C.cream));
    }
    return parts;
  }
});
