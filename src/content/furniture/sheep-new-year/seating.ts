import { box, ellipsoid, prism, prismY, rbox, type Decal, type P2, type Prim } from '../../../art/iso3d';
import { lighten } from '../../../art/color';
import { builtIn,surface } from '../../define';
import { C,SERIES,variants,sheepHead,horn,beam,panel } from './common';

export const sheepBench=builtIn({
  id:'ny-sheep-bench',name:'綿羊迎春長椅',category:'sofa',collectionId:SERIES,tags:['羊年','新年','綿羊','長椅'],
  footprint:{w:3,d:1.5},height:1.3,joinedSurfaces:true,variants,
  surfaces:[surface('seat',1.05,.49,2.29,1.01,.64,['soft'])],
  model:p=>{
    const wool=p.wool??C.wool,accent=p.accent??C.red,parts:Prim[]=[];
    for(const x of [-.43,.83])for(const y of [-.33,.33])parts.push(rbox(x-.08,y-.08,0,x+.08,y+.08,.14,.025,C.ink),beam([x,y,.12],[x,y,.41],.064,C.face));
    parts.push(ellipsoid([.2,0,.4],[.93,.5,.2],wool));
    for(const [x,y] of [[-.49,-.27],[.1,-.34],[.7,-.28],[-.49,.28],[.16,.35],[.75,.29]])parts.push(ellipsoid([x,y,.44],[.31,.21,.15],wool));
    // The head is centred directly over the short neck in both floor axes.
    // All parts share surface sorting so the joint remains correct in all views.
    const neck:[number,number,number]=[-.73,-.1,.57];
    parts.push(rbox(-.56,-.33,.56,.9,.33,.64,.18,lighten(wool,.03)),
      ellipsoid(neck,[.25,.2,.21],wool),...sheepHead([neck[0],neck[1],.86],.31,wool),
      ellipsoid([1.18,0,.58],[.16,.14,.18],wool),
      ellipsoid([-.73,.09,.59],[.13,.04,.06],accent),ellipsoid([-.73,.12,.52],[.04,.035,.05],C.gold));
    return parts;
  }
});

export const hornRocker=builtIn({
  id:'ny-horn-rocker',name:'捲角羊羊搖椅',category:'sofa',collectionId:SERIES,tags:['羊年','新年','搖椅','羊角'],
  footprint:{w:1.5,d:1.5},height:1.4,joinedSurfaces:true,variants,
  surfaces:[surface('seat',.5,.56,1,1.08,.56,['soft'])],
  model:p=>{
    const wool=p.wool??C.wool,accent=p.accent??C.red,parts:Prim[]=[];
    // Long curved runners with outward-rising ends, not ordinary chair feet.
    for(const x of [-.49,.49])for(let i=0;i<12;i++){
      const y0=-.7+i*1.4/12,y1=-.7+(i+1)*1.4/12,z0=.025+.23*(y0/.7)**2,z1=.025+.23*(y1/.7)**2;
      parts.push(panel([x-.055,y0,z0],[x+.055,y0,z0],[x+.055,y1,z1],[x-.055,y1,z1],.075,C.wood));
    }
    for(const x of [-.39,.39])for(const y of [-.32,.32])parts.push(beam([x,y,.15],[x*.88,y*.82,.51],.04,C.dark));
    parts.push(ellipsoid([0,.03,.43],[.48,.48,.15],wool),rbox(-.34,-.25,.49,.34,.4,.56,.18,accent,{layer:1}));
    const upper:Prim[]=[ellipsoid([0,-.39,.84],[.46,.17,.37],wool)];
    for(const x of [-.27,0,.27])upper.push(ellipsoid([x,-.39,1.12],[.21,.17,.19],wool));
    for(const x of [-.5,.5])upper.push(beam([x,-.27,.48],[x,-.23,.84],.06,C.gold),...horn(x,.04,.79,.29,C.gold));
    for(const part of upper)part.layer=2;parts.push(...upper);
    return parts;
  }
});

export const fanTable=builtIn({
  id:'ny-fan-table',name:'扇開迎春茶几',category:'table',collectionId:SERIES,tags:['新年','摺扇','茶几','金箔'],
  footprint:{w:2,d:1.5},height:.67,joinedSurfaces:true,variants,
  surfaces:[surface('top',.6,.55,1.4,1.2,.67,['small','soft'])],
  model:p=>{
    const accent=p.accent??C.red,poly:P2[]=[[0,-.65]],decals:Decal[]=[];
    for(let i=0;i<=20;i++){const a=(15+i*150/20)*Math.PI/180;poly.push([Math.cos(a)*.99,-.65+Math.sin(a)*1.28]);}
    for(let i=0;i<=8;i++){
      const a=(15+i*150/8)*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a);
      decals.push({pts:[[0,-.635,.672],[dx*.9-.007,-.65+dy*1.16,.672],[dx*.9+.007,-.65+dy*1.16,.672]],fill:C.gold});
    }
    for(const [x,y] of [[-.52,.17],[.36,.33],[.15,-.13]])decals.push({pts:[[x-.035,y,.673],[x,y-.035,.673],[x+.035,y,.673],[x,y+.035,.673]],fill:C.paper});
    const parts:Prim[]=[];
    for(const y of [-.18,.26])parts.push(prismY([[-.61,0],[-.42,0],[.43,.57],[.22,.57]],y-.055,y+.055,C.wood),prismY([[.42,0],[.61,0],[-.22,.57],[-.43,.57]],y-.055,y+.055,C.wood));
    parts.push(prism(poly,.55,.67,accent,{top:lighten(accent,.1),decals,layer:1}));return parts;
  }
});

export const fujiCabinet=builtIn({
  id:'ny-fuji-cabinet',name:'初日山形矮櫃',category:'storage',collectionId:SERIES,tags:['新年','富士山','矮櫃','抽屜'],
  footprint:{w:2.5,d:1},height:1.4,joinedSurfaces:true,
  variants:[{id:'blue',swatch:'#86a7b7'},{id:'sage',swatch:C.mint,params:{mountain:C.mint}}],
  surfaces:[surface('summit',.88,.12,1.48,.88,1.4,['small'])],
  model:p=>{
    const color=p.mountain??'#86a7b7',outline:P2[]=[[-1.2,.03],[1.2,.03],[.85,.64],[.23,1.4],[-.37,1.4],[-1.2,.34]];
    const parts:Prim[]=[prismY(outline,-.44,.44,color),prismY([[-.37,1.4],[.23,1.4],[.53,1.03],[.24,1.12],[.04,1.03],[-.15,1.15],[-.53,1.2]],.441,.46,C.paper),box(-.37,-.44,1.36,.23,.44,1.4,C.paper)];
    // Offset drawer sizes follow the mountain's asymmetric shoulder.
    for(const [x0,x1,z0,z1] of [[-.87,.67,.12,.35],[-.56,.43,.4,.64]]){
      parts.push(rbox(x0,.445,z0,x1,.49,z1,.035,lighten(color,.08)),beam([(x0+x1)/2-.075,.5,(z0+z1)/2],[(x0+x1)/2+.075,.5,(z0+z1)/2],.02,C.gold));
    }
    parts.push(ellipsoid([.62,.453,.8],[.145,.022,.145],C.peach));return parts;
  }
});
