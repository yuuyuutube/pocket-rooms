import { box, circ3, ellipsoid, hexa, leaf, prism, prismY, rbox, type Decal, type P2, type P3, type Prim } from '../../../art/iso3d';
import { builtIn } from '../../define';
import { C,SERIES,variants,beam,cord,disc,sheepCrest,ellipse } from './common';

export const kagamiMochi=builtIn({
  id:'ny-kagami-mochi',name:'蜜柑鏡餅與三方供台',category:'small',collectionId:SERIES,tags:['新年','鏡餅','蜜柑','供台'],
  footprint:{w:1,d:1},height:.96,joinedSurfaces:true,variants,stackTags:['small'],
  model:p=>{
    const accent=p.accent??C.red;
    const parts:Prim[]=[rbox(-.36,-.36,0,.36,.36,.055,.035,C.wood)];
    // Four solid corners leave a visible arched opening on each side of the pedestal.
    for(const x of [-.29,.22])for(const y of [-.29,.22])parts.push(box(x,y,.05,x+.07,y+.07,.28,C.wood));
    for(const y of [-.29,.22])parts.push(box(-.29,y,.23,.29,y+.07,.29,C.wood));
    for(const x of [-.29,.22])parts.push(box(x,-.22,.23,x+.07,.22,.29,C.wood));
    parts.push(rbox(-.46,-.46,.28,.46,.46,.34,.025,C.wood),box(-.4,-.41,.34,.4,.41,.355,C.paper),
      // One continuous red ribbon lies above the white sheet, then folds over
      // the outer tray edge. Its hanging face is outside the wood, never inside it.
      box(-.21,-.05,.355,.21,.481,.362,accent),
      prismY([[-.21,.362],[.21,.362],[.21,.18],[0,.12],[-.21,.18]],.47,.481,accent),
      ellipsoid([0,0,.47],[.35,.33,.125],C.paper),ellipsoid([0,0,.65],[.26,.25,.115],C.paper),
      ellipsoid([0,0,.845],[.115,.11,.105],'#e5a34e'),leaf([.015,0,.93],[.12,.03,.02],[0,1,0],1,.043,C.pine));
    return parts;
  }
});

export const hamaya=builtIn({
  id:'ny-hamaya',name:'福羊破魔矢架',category:'small',collectionId:SERIES,tags:['新年','破魔矢','繪馬','招福'],
  footprint:{w:1.25,d:.625},height:1.7,joinedSurfaces:true,variants,stackTags:['small'],
  model:p=>{
    const accent=p.accent??C.red,parts:Prim[]=[rbox(-.49,-.24,0,.49,.24,.09,.12,C.dark),prismY([[-.29,.08],[.29,.08],[.17,.26],[-.17,.26]],-.14,.14,C.wood)];
    for(let i=0;i<4;i++){
      const x=(i-1.5)*.29,tipz=1.59-Math.abs(i-1.5)*.11,a:P3=[(i-1.5)*.06,0,.17],b:P3=[x,0,tipz];
      parts.push(beam(a,b,.018,C.wood));
      const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz),ux=dx/len,uz=dz/len;
      const at=(t:number,side:number):P2=>[a[0]+ux*t-uz*side,a[2]+uz*t+ux*side];
      for(const side of [-1,1])parts.push(prismY([at(len-.44,0),at(len-.33,side*.1),at(len-.06,side*.1),at(len-.16,0)],-.018,.018,i%2?C.paper:accent));
      parts.push(prismY([at(len,0),at(len-.08,-.045),at(len-.08,.045)],-.025,.025,C.gold));
    }
    const plaque=prismY([[-.22,.48],[.22,.48],[.22,.73],[0,.86],[-.22,.73]],.1,.16,C.wood,{decals:sheepCrest(0,.162,.66,.18)});
    parts.push(beam([0,0,1.1],[0,.12,.82],.012,accent),plaque);return parts;
  }
});

/** A hollow, diagonally cut bamboo section, built from convex wall wedges. */
function bamboo(x:number,y:number,h:number,r:number):Prim[]{
  const parts:Prim[]=[];const n=16;
  for(let i=0;i<n;i++){
    const a=i/n*Math.PI*2,b=(i+1)/n*Math.PI*2;
    const ring=(rad:number,t:number,z:number):P3=>[x+Math.cos(t)*rad,y+Math.sin(t)*rad,z];
    const top=(rad:number,t:number)=>h+Math.cos(t)*rad*.7;
    parts.push(hexa([ring(r,a,.34),ring(r,b,.34),ring(r-.027,b,.34),ring(r-.027,a,.34),ring(r,a,top(r,a)),ring(r,b,top(r,b)),ring(r-.027,b,top(r-.027,b)),ring(r-.027,a,top(r-.027,a))],C.pine,{top:'#d5d6a1',faces:{4:'#4d7056'}}));
  }
  for(const z of [.61,1.02,1.39])if(z<h-.13)parts.push(disc(x,y,z,r+.009,.023,'#71946a'));
  return parts;
}

export const kadomatsu=builtIn({
  id:'ny-kadomatsu',name:'竹節迎春門松',category:'plant',collectionId:SERIES,tags:['新年','門松','竹','稻草'],
  footprint:{w:1.25,d:1},height:1.8,joinedSurfaces:true,variants,
  model:p=>{
    const accent=p.accent??C.red,decals:Decal[]=[];
    for(let i=0;i<24;i++){
      const a=i/24*Math.PI*2,x=Math.cos(a)*.37,y=Math.sin(a)*.34;
      decals.push({pts:[[x,y,.045],[x+.008,y,.045],[x+.008,y,.41],[x,y,.41]],fill:'#b68b54',normal:[Math.cos(a),Math.sin(a),0]});
    }
    const parts:Prim[]=[prism(ellipse(.38,.35),0,.44,C.wood,{top:'#e7c68b',decals}),...bamboo(-.19,0,1.4,.12),...bamboo(.04,-.12,1.69,.13),...bamboo(.23,.04,1.2,.12)];
    // Spreading fan-shaped pine sprays; no reused conifer-tier silhouette.
    for(const [cx,cy,z,s] of [[-.3,.03,.76,.37],[.3,.11,.66,.36],[0,.19,.57,.39]]){
      for(let i=0;i<7;i++){
        const a=(i/6*Math.PI*.8)+Math.PI*.1;
        parts.push(leaf([cx,cy,z],[Math.cos(a)*s,0,Math.sin(a)*s],[0,1,.1],1,.07,i%2?C.pine:'#719575'));
      }
    }
    for(const z of [.12,.33]){
      const points=circ3([0,0,z],[1,0,0],[0,1,0],.39,32,.36);points.push(points[0]);parts.push(...cord(points,.018,C.gold));
    }
    parts.push(...cord([[-.18,.35,.3],[0,.39,.21],[.18,.35,.3]],.018,accent),ellipsoid([0,.39,.21],[.045,.025,.045],accent),
      prismY([[0,.2],[-.13,.055],[-.03,.09],[.03,.045],[.05,.2]],.36,.39,accent));
    return parts;
  }
});

export const ropeBell=builtIn({
  id:'ny-shimenawa-bell',name:'稻穗注連繩與羊陶鈴',category:'wall',collectionId:SERIES,tags:['新年','注連繩','陶鈴','羊'],
  footprint:{w:2,d:.25},height:1.1,placement:'wall',wallElevation:1.55,joinedSurfaces:true,variants,animation:{frames:6,fps:2},
  model:p=>{
    const accent=p.accent??C.red,wool=p.wool??C.wool,phase=Number(p.__frame??0),sway=Math.sin(phase/6*Math.PI*2+.18)*.065;
    const parts:Prim[]=[];
    for(let strand=0;strand<2;strand++){
      const points:P3[]=[];
      for(let i=0;i<=36;i++){const t=i/36,x=-.92+t*1.84,a=t*Math.PI*12+strand*Math.PI;points.push([x,Math.cos(a)*.035,.92-.14*Math.sin(t*Math.PI)+Math.sin(a)*.035]);}
      parts.push(...cord(points,.035,strand?C.wood:'#e6c68b'));
    }
    // Folded paper strips hang from the rope, with a real accordion profile.
    for(const x of [-.52,.49]){
      const points:P2[]=[[x-.07,.83],[x+.07,.83],[x+.07,.69],[x+.15,.64],[x+.15,.48],[x+.02,.48],[x+.02,.58],[x-.07,.61]];
      parts.push(prismY(points,.01,.035,C.paper));
    }
    for(let i=0;i<5;i++){
      const x=.63+i*.04;
      parts.push(beam([.7,0,.92],[x,.035,.35+i*.045],.007,C.gold));
      for(let j=0;j<4;j++)parts.push(ellipsoid([x+(j%2?-.015:.015),.04,.42+j*.055+i*.025],[.022,.017,.038],'#debd78'));
    }
    parts.push(beam([0,0,.79],[sway,.03,.51],.012,accent),...sheepBell(sway,.03,.29,wool),
      ellipsoid([-.7,.03,.89],[.08,.045,.07],accent));return parts;
  }
});

function sheepBell(x:number,y:number,z:number,color:string):Prim[]{
  const center:P3=[x,y,z+.08],r:P3=[.16,.1,.18],body=ellipsoid(center,r,color);
  for(const side of [-1,1])body.decals.push({pts:circ3([x+side*.055,y+.102,z+.1],[1,0,0],[0,0,1],.012,10),fill:C.ink,normal:[0,1,0]});
  return [body,ellipsoid([x,y+.098,z+.02],[.028,.014,.014],C.face),...[-1,1].map(side=>ellipsoid([x+side*.18,y,z+.14],[.075,.035,.03],C.face)),
    ellipsoid([x,y,z+.25],[.12,.08,.055],color),disc(x,y,z-.07,.13,.035,C.gold),beam([x-.04,y+.105,z-.025],[x+.04,y+.105,z-.025],.009,C.dark)];
}
