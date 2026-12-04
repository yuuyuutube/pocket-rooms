import type { RoomData } from '../../model/types';
import { ENGINE,HALF_H,HALF_W } from '../../engine/config';
import { proj,type P3 } from '../iso3d';
import { compileSvg,paintArt,type PaintableArt } from '../svgPaint';
import { seasonalSceneryArt,type SeasonalSceneryKind } from './models';

export type ExteriorRoom=Pick<RoomData,'size'|'wallData'|'environmentSettings'>;
export interface ExteriorBounds {left:number;right:number;top:number;bottom:number}
export interface ExteriorMotionShape {x:number;y:number;rx:number;ry:number;color:string;alpha:number;points?:number[]}
export const isSeasonalExterior=(id?:string)=>id==='onsen-snow-garden'||id==='new-year-shrine';
export interface SeasonalPlacement {kind:SeasonalSceneryKind;x:number;y:number;scale:number;rotation:number;back:boolean}
const P=(x:number,y:number,z=0)=>[(x-y)*HALF_W,(x+y)*HALF_H-z*ENGINE.zPx] as const;

/** Conservative wall silhouette. Back-row models stay wholly above the room. */
function wallTop(room:ExteriorRoom,x:number){
  const t=ENGINE.wallThickness,center=P(-t,-t),left=P(-t,room.size.d),right=P(room.size.w,-t);
  if(x<left[0]||x>right[0])return Infinity;
  const end=x<center[0]?left:right;
  return center[1]+(end[1]-center[1])*(x-center[0])/(end[0]-center[0])-room.wallData.height*ENGINE.zPx;
}

/** Hand-composed silhouettes, responsive to room dimensions, never random scenery swaps. */
export function seasonalLayout(room:ExteriorRoom,b:ExteriorBounds):SeasonalPlacement[]{
  const width=b.right-b.left,mid=(b.left+b.right)/2,horizon=b.top+180;
  const leftY=room.size.d*HALF_H,rightY=room.size.w*HALF_H;
  const slots:Array<[SeasonalSceneryKind,number,number,number,number,boolean]>=room.environmentSettings.exterior==='onsen-snow-garden'?[
    ['bamboo-fence',b.left+width*.28,horizon+12,.7,0,true],
    ['bamboo',b.left+width*.21,horizon-9,.65,0,true],
    ['bamboo',b.left+width*.34,horizon+1,.54,0,true],
    ['snow-rock',b.right-width*.24,horizon+24,.7,0,true],
    ['garden-pine',b.right-width*.23,horizon-1,.58,0,true],
    ['rock-pool',b.left+85,leftY+72,.62,0,false],
    ['bamboo-fence',b.left+72,leftY-36,.55,1,false],
    ['snow-lantern',b.left+74,leftY-86,.8,0,false],
    ['plum-tree',b.right-86,rightY+36,.8,0,false],
    ['snow-lantern',b.right-68,rightY+110,.86,0,false],
    ['snow-rock',mid-105,b.bottom-33,.72,0,false],
    ['snow-rock',mid+105,b.bottom-34,.64,1,false],
  ]:[
    ['torii',b.left+width*.27,horizon+12,.76,0,true],
    ['shrine',b.left+width*.72,horizon+20,.62,0,true],
    ['garden-pine',b.left+width*.13,horizon+28,.6,0,true],
    ['garden-pine',b.left+width*.88,horizon+29,.59,1,true],
    ['paper-lantern',b.left+68,leftY-44,.87,0,false],
    ['paper-lantern',b.right-83,rightY-25,.87,1,false],
    ['kadomatsu',b.left+77,leftY+44,.88,0,false],
    ['kadomatsu',b.right-84,rightY+57,.88,1,false],
    ['paper-lantern',mid-123,b.bottom-38,.71,1,false],
    ['paper-lantern',mid+127,b.bottom-38,.71,0,false],
  ];
  return slots.map(([kind,x,y,scale,rotation,back])=>{
    const art=seasonalSceneryArt(kind,rotation);
    const l=x-art.anchorX*scale,r=l+art.width*scale;
    // Back-row architecture must not disappear behind tall/rectangular rooms.
    if(back){
      const sample=[l,r,(l+r)/2,Math.max(l,Math.min(r,0))];
      const limit=Math.min(...sample.map(q=>wallTop(room,q)))-12;
      y=Math.min(y,limit-(art.height-art.anchorY)*scale);
    }
    // Shrink only if a high wall or tiny room brings the art to the canvas edge.
    const top=y-art.anchorY*scale;
    if(top<b.top+8)scale*=Math.max(.35,(y-b.top-8)/(y-top));
    const minX=b.left+5+art.anchorX*scale,maxX=b.right-5-(art.width-art.anchorX)*scale;
    x=Math.max(minX,Math.min(maxX,x));
    const maxY=b.bottom-5-(art.height-art.anchorY)*scale;y=Math.min(maxY,y);
    return {kind,x,y,scale,rotation,back};
  }).sort((a,b)=>a.y-b.y||a.x-b.x);
}

/** Steam and folded paper use one coordinate source in scene, thumbnail and photo. */
export function seasonalMotion(room:ExteriorRoom,b:ExteriorBounds,timeMs=0):ExteriorMotionShape[]{
  const shapes:ExteriorMotionShape[]=[],time=Number.isFinite(timeMs)?Math.max(0,timeMs):0;
  if(room.environmentSettings.exterior==='onsen-snow-garden'){
    const pool=seasonalLayout(room,b).find(p=>p.kind==='rock-pool')!;
    for(let column=0;column<3;column++)for(let i=0;i<8;i++){
      const t=((i/8+time/9000+column*.21)%1),[px,py]=proj([(column-1)*.55,0,.34]);
      shapes.push({x:pool.x+px*pool.scale+Math.sin(t*5+column)*6*pool.scale,y:pool.y+py*pool.scale-t*67*pool.scale,rx:(3+t*9)*pool.scale,ry:(1.6+t*3.5)*pool.scale,color:'#f5f2e9',alpha:Math.sin(t*Math.PI)*.3});
    }
    // Narrow high mist, gentler than the snowy Christmas clouds.
    for(const [x,y,rx] of [[b.left+110,b.top+57,42],[b.right-138,b.top+78,54]])shapes.push({x:x+Math.sin(time/16000)*9,y,rx,ry:4.5,color:'#e2e7e6',alpha:.38});
  }else if(room.environmentSettings.exterior==='new-year-shrine'){
    const gate=seasonalLayout(room,b).find(p=>p.kind==='torii')!;
    for(const [index,x] of [-.53,-.24,.25,.54].entries()){
      const z=1.9-.16*Math.cos(x/.8*Math.PI/2),wind=Math.sin(time/2300+index*.6)*.085;
      const local:P3[]=[[x-.045,.15,z],[x+.045,.15,z],[x+.045+wind*.35,.15,z-.11],[x+.11+wind*.5,.15,z-.14],[x+.11+wind,.15,z-.28],[x+.025+wind,.15,z-.28],[x+.025+wind*.6,.15,z-.2],[x-.045+wind*.4,.15,z-.17]];
      const points=local.flatMap(p=>{const q=proj(p);return [gate.x+q[0]*gate.scale,gate.y+q[1]*gate.scale];});
      const [cx,cy]=proj([x,.15,z-.14]);
      shapes.push({x:gate.x+cx*gate.scale,y:gate.y+cy*gate.scale,rx:.1,ry:.1,color:'#fff6df',alpha:1,points});
    }
    for(const [x,y,rx] of [[b.left+120,b.top+65,44],[b.right-120,b.top+52,56]])shapes.push({x:x+Math.sin(time/19000)*8,y,rx,ry:4,color:'#fff1d7',alpha:.62});
  }
  return shapes;
}

export function paintSeasonalMotion(c:CanvasRenderingContext2D,shapes:ExteriorMotionShape[]){
  c.save();
  for(const s of shapes){
    c.globalAlpha=s.alpha;c.fillStyle=s.color;c.beginPath();
    if(s.points){for(let i=0;i<s.points.length;i+=2)i?c.lineTo(s.points[i],s.points[i+1]):c.moveTo(s.points[i],s.points[i+1]);c.closePath();}
    else c.ellipse(s.x,s.y,s.rx,s.ry,0,0,Math.PI*2);
    c.fill();
  }
  c.restore();
}

const paintCache=new Map<string,PaintableArt>();
function artFor(kind:SeasonalSceneryKind,rotation:number){
  const key=`${kind}:${rotation}`;let art=paintCache.get(key);
  if(!art){const source=seasonalSceneryArt(kind,rotation);art={ops:compileSvg(source.svg),left:-source.anchorX,top:-source.anchorY,right:source.width-source.anchorX,bottom:source.height-source.anchorY};paintCache.set(key,art);}return art;
}

export function renderSeasonalExterior(room:ExteriorRoom,b:ExteriorBounds,resolution:number,includeMotion:boolean){
  const width=b.right-b.left,height=b.bottom-b.top,res=Math.min(Math.max(.125,resolution),4096/width,4096/height);
  const canvas=document.createElement('canvas');canvas.width=Math.ceil(width*res);canvas.height=Math.ceil(height*res);
  const c=canvas.getContext('2d')!;c.scale(res,res);c.translate(-b.left,-b.top);
  const onsen=room.environmentSettings.exterior==='onsen-snow-garden';
  const fill=(color:string)=>{c.fillStyle=color;};
  const oval=(x:number,y:number,rx:number,ry:number,color:string)=>{c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);fill(color);c.fill();};
  const poly=(pts:ReadonlyArray<readonly number[]>,color:string)=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();fill(color);c.fill();};
  fill(onsen?'#94a5b4':'#f2dfbd');c.fillRect(b.left,b.top,width,height);
  const horizon=b.top+180;
  if(onsen){oval(b.right-87,b.top+51,15,15,'#eee4cf');oval(b.right-81,b.top+47,14,14,'#94a5b4');}
  else oval(b.right-93,b.top+56,23,23,'#fff0cf');
  for(let row=0;row<3;row++){
    c.beginPath();c.moveTo(b.left-25,b.bottom+10);c.lineTo(b.left-25,horizon-95+row*28);
    for(let i=0;i<6;i++){
      const x=b.left+i*width/5,y=horizon-86+row*27+Math.sin(i*1.8+row)*15;
      c.quadraticCurveTo(x-width*.09,y-24,x+width*.1,y);
    }
    c.lineTo(b.right+40,b.bottom+10);c.closePath();fill((onsen?['#869aa7','#a9b9bf','#d9e4e2']:['#bbc1a4','#cdd0ac','#e7ddbe'])[row]);c.fill();
  }
  if(onsen){
    // Broad snowbanks wrap the room; no falling holiday snow or Christmas pines.
    oval((b.left+b.right)/2,b.bottom-35,width*.65,110,'#edf0e8');
    for(const [x,y,rx] of [[b.left+75,horizon+160,74],[b.right-85,horizon+180,93]])oval(x,y,rx,rx*.36,'#e8eeea');
  }else{
    // Two front edges form an actual iso paving ring outside the room footprint.
    for(let i=0;i<room.size.w+1;i++)for(let j=0;j<2;j++){
      const x=i,y=room.size.d+.2+j*.64;
      poly([P(x,y),P(x+.96,y),P(x+.96,y+.6),P(x,y+.6)],(i+j)%2?'#cabea5':'#d9cfb6');
    }
    for(let i=0;i<room.size.d+2;i++)for(let j=0;j<2;j++){
      const x=room.size.w+.2+j*.64,y=i;
      poly([P(x,y),P(x+.6,y),P(x+.6,y+.96),P(x,y+.96)],(i+j)%2?'#d0c3a8':'#ded2b7');
    }
    for(const [x,y,rx] of [[b.left+70,horizon+120,61],[b.right-65,horizon+155,68]])oval(x,y,rx,rx*.45,'#c4c5a0');
  }
  for(const p of seasonalLayout(room,b)){
    const art=artFor(p.kind,p.rotation);
    const rx=Math.min(art.right-art.left,140)*p.scale*.31;
    c.globalAlpha=.23;oval(p.x+3,p.y+2,rx,rx*.33,onsen?'#819da2':'#9e987d');c.globalAlpha=1;
    if(p.kind==='snow-lantern'||p.kind==='paper-lantern'){
      const local=p.kind==='snow-lantern'?[0,-34]:[14,-60];
      for(const [r,a] of [[31,.06],[21,.09],[12,.13]]){c.globalAlpha=a;oval(p.x+local[0]*p.scale,p.y+local[1]*p.scale,r*p.scale,r*p.scale*.85,'#ffe5ac');}
      c.globalAlpha=1;
    }
    paintArt(c,art,p.x,p.y,p.scale);
  }
  if(includeMotion)paintSeasonalMotion(c,seasonalMotion(room,b));
  return {canvas,originX:b.left,originY:b.top,res};
}
