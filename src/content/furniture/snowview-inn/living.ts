import { box, ellipsoid, prism, prismY, rbox, topRect, type Decal, type P3, type Prim } from '../../../art/iso3d';
import { lighten, shade } from '../../../art/color';
import { builtIn, surface } from '../../define';
import { C, SERIES, clothVariants, woodVariants, petalCushion, plum } from './common';

export const kotatsu = builtIn({
  id:'onsen-kotatsu', name:'梅結厚被暖桌',category:'table',collectionId:SERIES,
  tags:['溫泉','旅館','暖桌','被爐','こたつ'],footprint:{w:2.5,d:2},height:.65,joinedSurfaces:true,variants:clothVariants,
  surfaces:[surface('top',.43,.36,2.07,1.64,.65,['small','food','soft','appliance'])],
  model:p=>{
    const fabric=p.cloth??C.plum, accent=p.accent??'#efc7b2';
    const parts:Prim[]=[]; const n=12, verts:P3[]=[], faces:number[][]=[],faceColors:Record<number,string>={};
    for(let j=0;j<=n;j++) for(let i=0;i<=n;i++) {
      const x=(i/n*2-1)*1.21,y=(j/n*2-1)*.96;
      const edge=Math.max(Math.abs(x)/1.21,Math.abs(y)/.96),drop=Math.max(0,(edge-.62)/.38);
      const folds=Math.cos((Math.abs(x)>Math.abs(y)?y:x)*22)*.018*drop;
      verts.push([x,y,.535-drop*.49+folds]);
    }
    for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
      const k=j*(n+1)+i; faces.push([k,k+1,k+n+2,k+n+1]);
      if(i===0||j===0||i===n-1||j===n-1) faceColors[faces.length-1]=accent;
      else if((i===2||i===9)&&(j>1&&j<10)) faceColors[faces.length-1]=lighten(fabric,.08);
    }
    const hem=[...Array.from({length:n},(_,i)=>i),...Array.from({length:n},(_,j)=>j*(n+1)+n),...Array.from({length:n},(_,i)=>n*(n+1)+n-i),...Array.from({length:n},(_,j)=>(n-j)*(n+1))];
    for(let i=0;i<hem.length;i++) {
      const a=hem[i],b=hem[(i+1)%hem.length],v=verts.length;
      verts.push([verts[a][0],verts[a][1],Math.max(.008,verts[a][2]-.032)],[verts[b][0],verts[b][1],Math.max(.008,verts[b][2]-.032)]);
      faces.push([a,v,v+1,b]);faceColors[faces.length-1]=shade(accent,.08);
    }
    parts.push({kind:'poly',verts,faces,color:fabric,faceColors,decals:[],layer:0});
    // Distinct short trestles under a wide, softly draped quilt.
    for(const x of [-.59,.59]) parts.push(prismY([[x-.11,0],[x+.11,0],[x+.07,.52],[x-.07,.52]],-.44,.44,C.dark));
    parts.push(rbox(-.87,-.67,.53,.87,.67,.65,.11,C.wood,{layer:1,top:C.end,decals:[...plum(-.65,-.43,.652,.08,C.plum),{pts:topRect(-.75,.39,.75,.403,.652),fill:'#d2a574'}]}));
    return parts;
  }
});

export const plumZabuton=builtIn({
  id:'onsen-plum-zabuton',name:'五瓣梅花座布團',category:'sofa',collectionId:SERIES,tags:['坐墊','梅花','和室'],
  footprint:{w:1,d:1},height:.24,joinedSurfaces:true,variants:clothVariants,stackTags:['soft'],
  model:p=>petalCushion(p.cloth??C.plum)
});
export const pawZabuton=builtIn({
  id:'onsen-paw-zabuton',name:'肉球圓掌座布團',category:'sofa',collectionId:SERIES,tags:['坐墊','貓掌','和室'],
  footprint:{w:1,d:1},height:.23,joinedSurfaces:true,stackTags:['soft'],
  variants:[{id:'milk',swatch:C.cream},{id:'sesame',swatch:'#7b8186',params:{fur:'#7b8186',pad:'#c8b9c5'}}],
  model:p=>{
    const fur=p.fur??C.cream,pad=p.pad??'#dda1a4';
    const parts:Prim[]=[ellipsoid([0,.075,.115],[.35,.29,.115],fur),ellipsoid([0,.13,.216],[.19,.14,.012],pad)];
    for(const [x,y,r] of [[-.3,-.12,.13],[-.12,-.25,.145],[.12,-.25,.145],[.3,-.12,.13]]) parts.push(ellipsoid([x,y,.1],[r,r,.1],fur),ellipsoid([x,y,.192],[r*.56,r*.62,.013],pad));
    return parts;
  }
});

export const futon=builtIn({
  id:'onsen-futon',name:'雪宿厚被日式床鋪',category:'bed',collectionId:SERIES,tags:['床','布團','棉被','旅館'],
  footprint:{w:1.75,d:2.5},height:.45,joinedSurfaces:true,variants:clothVariants,
  surfaces:[surface('quilt',.2,1.0,1.55,2.2,.34,['soft'])],
  model:p=>{
    const fabric=p.cloth??C.plum, accent=p.accent??'#efc7b2';
    const motif:Decal[]=[];
    for(const [x,y,r] of [[-.45,.1,.11],[.3,.48,.15],[.46,-.1,.08],[-.3,.73,.08]]) motif.push(...plum(x,y,.342,r,accent));
    return [rbox(-.83,-1.19,0,.83,1.19,.12,.18,'#d5c8a9'),rbox(-.8,-1.16,.09,.8,1.16,.22,.18,C.cream),
      rbox(-.78,-.48,.2,.78,1.14,.34,.17,fabric,{decals:motif}),
      // Turned-down duvet is a bulged roll, with a contrasting exposed lining.
      ellipsoid([0,-.43,.3],[.74,.19,.15],accent),
      rbox(-.47,-1.07,.22,.47,-.63,.37,.16,C.paper),
      ...[-.36,.36].map(x=>box(x-.01,-1.04,.368,x+.01,-.67,.375,accent)),
      box(-.77,1.105,.15,.77,1.125,.27,shade(fabric,.1))];
  }
});

export const shoji=builtIn({
  id:'onsen-shoji',name:'雙扇格子障子門',category:'wall',collectionId:SERIES,tags:['門','障子','和室','拉門'],
  footprint:{w:2.5,d:.25},height:2.1,placement:'wall',wallElevation:0,joinedSurfaces:true,variants:woodVariants,
  model:p=>{
    const wood=p.wood??C.wood,parts:Prim[]=[box(-1.23,-.1,0,1.23,.1,.09,C.dark),box(-1.23,-.1,2.01,1.23,.1,2.1,wood)];
    for(const x of [-1.2,0,1.2]) parts.push(box(x-.035,-.09,.08,x+.035,.08,2.04,wood));
    for(const [x0,x1,y] of [[-1.16,-.04,-.025],[.04,1.16,.025]]) {
      parts.push(box(x0,y-.025,.13,x1,y,1.98,C.paper),box(x0,y,.13,x1,y+.035,.55,wood));
      for(let i=1;i<4;i++) {const x=x0+(x1-x0)*i/4;parts.push(box(x-.012,y,.55,x+.012,y+.035,1.99,wood));}
      for(const z of [.55,.9,1.25,1.6,1.98]) parts.push(box(x0,y,z-.013,x1,y+.035,z+.013,wood));
      const handle=x0<0?x1-.07:x0+.07;
      parts.push(box(handle-.025,y+.035,.72,handle+.025,y+.05,.93,C.dark));
    }
    return parts;
  }
});

export const bambooScreen=builtIn({
  id:'onsen-bamboo-screen',name:'山折三連竹屏風',category:'storage',collectionId:SERIES,tags:['屏風','竹','隔間'],
  footprint:{w:2,d:.75},height:1.65,joinedSurfaces:true,variants:[{id:'moss',swatch:C.sage},{id:'golden',swatch:C.wood,params:{bamboo:C.wood}}],
  model:p=>{
    const color=p.bamboo??C.sage,parts:Prim[]=[];
    for(let panel=0;panel<3;panel++) {
      const x=-.92+panel*.63, y=panel===1?-.25:.02, h=panel===1?1.65:1.48;
      parts.push(box(x,y-.04,.12,x+.59,y+.04,.2,C.dark),box(x,y-.04,h-.1,x+.59,y+.04,h,C.dark));
      for(let i=0;i<6;i++) {
        const xx=x+.045+i*.1;
        parts.push(prismY([[xx-.035,.16],[xx+.035,.16],[xx+.035,h-.08],[xx,h-.035],[xx-.035,h-.08]],y-.03,y+.03,i%2?color:lighten(color,.1)));
        for(const z of [.46,.86,1.26]) if(z<h-.1)parts.push(box(xx-.039,y-.035,z,xx+.039,y+.035,z+.018,shade(color,.1)));
      }
      parts.push(box(x-.025,y-.055,0,x+.025,y+.055,h,C.dark),box(x+.565,y-.055,0,x+.615,y+.055,h,C.dark));
    }
    // Diagonal hinges connect the staggered panels in three dimensions.
    for(const [x,dir] of [[-.3,-1],[.33,1]]) for(const z of [.35,1.2]) parts.push(prism([[x-.025,-.25],[x+.025,-.25],[x+dir*.025,.02],[x-dir*.025,.02]],z,z+.07,C.brass));
    return parts;
  }
});

export const tatami=builtIn({
  id:'onsen-tatami',name:'四疊織邊榻榻米',category:'rug',collectionId:SERIES,tags:['榻榻米','和室','地墊'],
  footprint:{w:3,d:3},height:.035,placement:'rug',joinedSurfaces:true,
  variants:[{id:'rush',swatch:'#bfc291'},{id:'fresh',swatch:'#a9bd91',params:{rush:'#a9bd91',edge:'#5e806e'}}],
  model:p=>{
    const rush=p.rush??'#bfc291',edge=p.edge??'#626e5e',parts:Prim[]=[];
    for(const [x0,y0,x1,y1,rot] of [[-1.48,-1.48,0,-.01,0],[.01,-1.48,1.48,-.01,1],[-1.48,.01,-.01,1.48,1],[.01,.01,1.48,1.48,0]]) {
      const decals:Decal[]=[];
      for(let d=.07;d<1.44;d+=.065) decals.push({pts:rot?topRect(x0+d,y0+.06,x0+d+.012,y1-.06,.037):topRect(x0+.06,y0+d,x1-.06,y0+d+.012,.037),fill:shade(rush,.07)});
      for(const x of [x0,x1-.055]) {decals.push({pts:topRect(x,y0,x+.055,y1,.038),fill:edge}); for(let y=y0+.06;y<y1;y+=.13)decals.push({pts:[[x+.027,y-.025,.039],[x+.048,y,.039],[x+.027,y+.025,.039],[x+.007,y,.039]],fill:lighten(edge,.25)});}
      parts.push(box(x0,y0,0,x1,y1,.035,rush,{decals}));
    }
    return parts;
  }
});
