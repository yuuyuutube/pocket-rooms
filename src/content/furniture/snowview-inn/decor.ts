import { curvedFront, ellipsoid, ngon, prism, prismY, rbox, type P2, type Prim } from '../../../art/iso3d';
import { builtIn } from '../../define';
import { C, SERIES, disc, hoop, oval, rod, steam } from './common';

export const teaSet=builtIn({
  id:'onsen-kyusu-set',name:'橫手急須與雙人煎茶',category:'food',collectionId:SERIES,tags:['茶','急須','煎茶','茶盤'],
  footprint:{w:1,d:.75},height:.34,artScale:.8,stackTags:['small'],joinedSurfaces:true,animation:{frames:6,fps:3},
  variants:[{id:'celadon',swatch:'#91b7a5'},{id:'clay',swatch:'#b97658',params:{ceramic:'#b97658'}}],
  model:p=>{
    const ceramic=p.ceramic??'#91b7a5',phase=Number(p.__frame??0);
    const parts:Prim[]=[prism(oval(.59,.38),0,.045,C.dark,{top:C.wood}),...hoop(.59,.38,.025,.04,.07,C.dark)];
    parts.push(ellipsoid([-.17,-.06,.2],[.2,.17,.16],ceramic),disc(-.17,-.06,.325,.14,.035,ceramic),ellipsoid([-.17,-.06,.386],[.035,.035,.025],C.dark),
      rod([-.32,-.08,.24],[-.51,-.12,.29],.045,ceramic),rod([-.13,.04,.24],[-.09,.27,.29],.048,C.dark));
    for(const [x,y] of [[.27,-.18],[.29,.19]]) {
      parts.push(disc(x,y,.05,.125,.02,C.dark),disc(x,y,.07,.084,.13,ceramic,1.14));
      const rings=hoop(.101,.101,.018,.188,.214,ceramic);for(const ring of rings)ring.verts=ring.verts.map(([a,b,z])=>[a+x,b+y,z]);parts.push(...rings,disc(x,y,.19,.08,.005,'#9ba866'));
      parts.push(...steam(x,y,.225,.32,phase+(x+y)*3));
    }
    return parts;
  }
});

export const dango=builtIn({
  id:'onsen-dango',name:'笹舟三色糰子',category:'food',collectionId:SERIES,tags:['糰子','點心','笹舟'],
  footprint:{w:.75,d:.5},height:.2,artScale:.8,stackTags:['small'],joinedSurfaces:true,
  variants:[{id:'spring',swatch:'#dda6ae'},{id:'roasted',swatch:'#c49163',params:{sauce:'yes'}}],
  model:p=>{
    const leaf:P2[]=[[-.41,0],[-.27,-.24],[.25,-.2],[.42,0],[.25,.2],[-.27,.24]];
    const parts:Prim[]=[prism(leaf,0,.045,C.sage)];
    for(const y of [-.11,.1]) {
      parts.push(rod([-.34,y,.095],[.33,y,.095],.014,C.wood));
      for(let i=0;i<3;i++) {
        const x=-.16+i*.165,color=p.sauce?(i%2?'#bb804b':'#e5c594'):['#dda6ae',C.paper,'#a1b88b'][i];
        parts.push(ellipsoid([x,y,.139],[.084,.086,.09],color));
        if(p.sauce)parts.push(ellipsoid([x,y,.207],[.062,.057,.019],'#a96e42'));
      }
    }
    return parts;
  }
});

export const rabbitManju=builtIn({
  id:'onsen-rabbit-manju',name:'月兔饅頭小皿',category:'food',collectionId:SERIES,tags:['兔子','饅頭','和菓子'],
  footprint:{w:.625,d:.5},height:.2,artScale:.7,joinedSurfaces:true,stackTags:['small'],
  variants:[{id:'milk',swatch:C.paper},{id:'sakura',swatch:'#efd0cc',params:{bun:'#efd0cc'}}],
  model:p=>{
    const bun=p.bun??C.paper,parts:Prim[]=[prism(oval(.4,.27),0,.04,'#9cb8b7'),prism(oval(.34,.21),.04,.052,'#c2d9cf')];
    for(const [x,y,scale] of [[-.14,-.025,1],[.15,.055,.83]]) {
      const center:[number,number,number]=[x,y,.14],r:[number,number,number]=[.145*scale,.135*scale,.105*scale];
      const body=ellipsoid(center,r,bun);
      body.decals.push(...curvedFront(center,r,x-.045*scale,.163,.009,.012,'#a16565'),...curvedFront(center,r,x+.045*scale,.163,.009,.012,'#a16565'));
      parts.push(body);
      for(const side of [-1,1]) {
        parts.push(ellipsoid([x+side*.047*scale,y-.055,.23*scale+.008],[.025*scale,.065*scale,.027*scale],bun),ellipsoid([x+side*.047*scale,y-.045,.253*scale+.008],[.009*scale,.038*scale,.006*scale],'#dda2a5'));
      }
    }
    return parts;
  }
});

export const luckyCat=builtIn({
  id:'onsen-lucky-cat',name:'舉掌招福三花貓',category:'small',collectionId:SERIES,tags:['招財貓','三花貓','招福'],
  footprint:{w:.875,d:.75},height:.98,joinedSurfaces:true,stackTags:['small'],
  variants:[{id:'calico',swatch:C.cream},{id:'black',swatch:'#555961',params:{fur:'#555961',patch:'#9b8270'}}],
  model:p=>{
    const fur=p.fur??C.cream,patch=p.patch??'#c08b56';
    const head:[number,number,number]=[0,.015,.706],r:[number,number,number]=[.29,.215,.24];
    const h=ellipsoid(head,r,fur);h.decals.push(...curvedFront(head,r,-.096,.73,.014,.022,C.ink),...curvedFront(head,r,.096,.73,.014,.022,C.ink),...curvedFront(head,r,0,.667,.019,.012,C.plum),...curvedFront(head,r,-.2,.8,.07,.06,patch));
    return [rbox(-.36,-.29,0,.36,.29,.055,.1,C.plum),ellipsoid([0,-.015,.32],[.245,.2,.3],fur),
      ellipsoid([-.155,.12,.1],[.12,.16,.075],fur),ellipsoid([.155,.12,.1],[.12,.16,.075],fur),
      ellipsoid([.17,.15,.34],[.075,.085,.2],fur),
      rod([-.16,.025,.35],[-.29,.06,.67],.075,fur),ellipsoid([-.29,.06,.68],[.082,.075,.09],fur),
      prismY([[-.24,.82],[-.09,.86],[-.215,.98]],-.09,.07,fur),prismY([[.09,.86],[.24,.82],[.215,.98]],-.09,.07,patch),
      prismY([[-.212,.86],[-.138,.875],[-.207,.943]],.071,.075,'#d7a3a1'),prismY([[.138,.875],[.212,.86],[.207,.943]],.071,.075,'#d7a3a1'),h,
      ellipsoid([0,.027,.493],[.205,.177,.032],C.plum),ellipsoid([0,.206,.46],[.043,.025,.045],C.brass),
      ellipsoid([.02,.197,.25],[.094,.025,.133],C.brass),
      rod([.13,-.12,.12],[.3,-.22,.18],.06,fur),ellipsoid([.31,-.2,.23],[.06,.055,.1],patch)];
  }
});

export const daruma=builtIn({
  id:'onsen-daruma',name:'雪眉祈願達摩',category:'small',collectionId:SERIES,tags:['達摩','祈願','招福'],
  footprint:{w:.75,d:.75},height:.66,joinedSurfaces:true,stackTags:['small'],
  variants:[{id:'vermilion',swatch:C.plum},{id:'ivory',swatch:C.cream,params:{body:C.cream}}],
  model:p=>{
    const center:[number,number,number]=[0,0,.31],r:[number,number,number]=[.29,.25,.31];
    const body=ellipsoid(center,r,p.body??C.plum);
    body.decals.push(...curvedFront(center,r,0,.416,.212,.148,C.paper));
    for(const x of [-.079,.079]) {
      body.decals.push(...curvedFront(center,r,x,.43,.039,.041,C.ink),...curvedFront(center,r,x-.007,.442,.01,.012,C.paper));
      for(let i=0;i<3;i++)body.decals.push(...curvedFront(center,r,x+(i-1)*.024,.496-Math.abs(i-1)*.012,.023,.009,C.dark));
    }
    body.decals.push(...curvedFront(center,r,0,.376,.035,.016,C.plum));
    for(const x of [-.13,0,.13])body.decals.push(...curvedFront(center,r,x,.2,.014,.057,C.brass));
    return [disc(0,0,0,.24,.045,C.dark),body];
  }
});

export const lantern=builtIn({
  id:'onsen-stone-lantern',name:'六角雪帽石燈籠',category:'light',collectionId:SERIES,tags:['石燈籠','庭園','雪'],
  footprint:{w:1.25,d:1.25},height:1.69,joinedSurfaces:true,
  variants:[{id:'stone',swatch:'#a4afa5'},{id:'sand',swatch:'#c3b69c',params:{stone:'#c3b69c'}}],
  model:p=>{
    const stone=p.stone??'#a4afa5',parts:Prim[]=[prism(ngon(0,0,.46,6),0,.12,stone),prism(ngon(0,0,.31,6),.1,.22,stone,{taper:.68}),prism(ngon(0,0,.16,6),.2,.77,stone,{taper:.78}),prism(ngon(0,0,.34,6),.75,.85,stone)];
    // A hollow light chamber with six stone posts, not a painted solid cube.
    parts.push(prism(ngon(0,0,.23,6),.87,1.16,'#f5ce80',{top:'#ffe8aa'}));
    for(let i=0;i<6;i++){const a=i/6*Math.PI*2;parts.push(rod([Math.cos(a)*.29,Math.sin(a)*.29,.83],[Math.cos(a)*.29,Math.sin(a)*.29,1.23],.038,stone));}
    parts.push(prism(ngon(0,0,.34,6),1.18,1.25,stone),prism(ngon(0,0,.56,6),1.24,1.43,stone,{taper:.35}),prism(ngon(0,0,.53,6),1.29,1.47,C.paper,{taper:.29}),ellipsoid([0,0,1.51],[.105,.105,.09],stone),ellipsoid([0,0,1.62],[.046,.046,.07],stone));
    return parts;
  }
});

export const plumVase=builtIn({
  id:'onsen-plum-vase',name:'一枝春梅陶壺',category:'plant',collectionId:SERIES,tags:['梅花','花瓶','陶壺','冬季'],
  footprint:{w:1.25,d:.875},height:1.35,joinedSurfaces:true,stackTags:['small'],
  variants:[{id:'rose',swatch:C.plum},{id:'white',swatch:C.paper,params:{flower:C.paper,pot:'#91aca5'}}],
  model:p=>{
    const pot=p.pot??'#ac8c6d',flower=p.flower??C.plum;
    const parts:Prim[]=[prism(ngon(0,0,.19,10),0,.07,pot),prism(ngon(0,0,.19,10),.05,.32,pot,{taper:1.25}),prism(ngon(0,0,.2375,10),.32,.48,pot,{taper:.52}),...hoop(.128,.128,.035,.47,.53,pot)];
    const nodes:[number,number,number][]=[[0,0,.47],[-.12,0,.77],[-.38,.015,1.03],[-.48,.015,1.15],[.18,-.025,.93],[.39,-.025,1.23],[.48,-.01,1.31]];
    for(const [i,j,r] of [[0,1,.026],[1,2,.02],[2,3,.013],[1,4,.018],[4,5,.014],[5,6,.009]])parts.push(rod(nodes[i],nodes[j],r,C.dark));
    for(const [x,y,z] of [[-.48,.015,1.15],[-.32,.015,1.01],[-.15,.02,.83],[.16,-.025,.94],[.36,-.025,1.19],[.48,-.01,1.29]]) {
      for(let i=0;i<5;i++){const a=i/5*Math.PI*2;parts.push(ellipsoid([x+Math.cos(a)*.043,y,z+Math.sin(a)*.043],[.041,.023,.04],flower));}
      parts.push(ellipsoid([x,y+.025,z],[.018,.01,.018],C.brass));
    }
    return parts;
  }
});
