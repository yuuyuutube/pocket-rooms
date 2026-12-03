/** Original New Year forms. Helpers describe geometry, never borrow another collection's models. */
import { circ3, curvedFront, ellipsoid, hexa, ngon, prism, type Decal, type P2, type P3, type PolyPrim, type Prim } from '../../../art/iso3d';
import { lighten } from '../../../art/color';
import { splitSurface } from '../../../art/surfaceOrder';

export const SERIES = 'sheep-new-year';
export const C = { wool:'#fff1d8', face:'#e9c8a2', red:'#cb594d', peach:'#e6ab83', pine:'#527d66', mint:'#a3b99a', gold:'#d6b164', wood:'#d0a16c', dark:'#715549', ink:'#4e5059', paper:'#fff7e6' };
export const variants = [
  {id:'vermilion',swatch:C.red,params:{accent:C.red,wool:C.wool}},
  {id:'apricot',swatch:C.peach,params:{accent:C.peach,wool:'#f8e7d1'}},
];

export const ellipse=(rx:number,ry:number,n=24):P2[]=>Array.from({length:n},(_,i)=>[Math.cos(i/n*Math.PI*2)*rx,Math.sin(i/n*Math.PI*2)*ry]);
export const disc=(x:number,y:number,z:number,r:number,h:number,color:string)=>prism(ngon(x,y,r,20),z,z+h,color);

export function beam(a:P3,b:P3,r:number,color:string):PolyPrim {
  const axis=b.map((v,i)=>v-a[i]) as P3, len=Math.hypot(...axis);
  const d=axis.map(v=>v/len) as P3, ref:P3=Math.abs(d[2])<.9?[0,0,1]:[0,1,0];
  let u:P3=[d[1]*ref[2]-d[2]*ref[1],d[2]*ref[0]-d[0]*ref[2],d[0]*ref[1]-d[1]*ref[0]];
  const ul=Math.hypot(...u);u=u.map(v=>v/ul) as P3;
  const v:P3=[d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]];
  const verts:P3[]=[];const n=8;
  for(const c of [a,b])for(let i=0;i<n;i++){const t=i/n*Math.PI*2;verts.push(c.map((vv,j)=>vv+r*(Math.cos(t)*u[j]+Math.sin(t)*v[j])) as P3);}
  const faces:number[][]=[Array.from({length:n},(_,i)=>n-1-i),Array.from({length:n},(_,i)=>n+i)];
  for(let i=0;i<n;i++)faces.push([i,(i+1)%n,n+(i+1)%n,n+i]);
  return {kind:'poly',verts,faces,color,decals:[],layer:0};
}
export function cord(points:P3[],r:number,color:string):Prim[]{return points.slice(1).map((p,i)=>beam(points[i],p,r,color));}

/** A curled solid horn in a YZ plane; its root stays embedded in the furniture. */
export function horn(x:number,y:number,z:number,size:number,color:string):Prim[]{
  const points:P3[]=[];
  for(let i=0;i<=20;i++){const t=i/20,a=-Math.PI*.8+t*Math.PI*2.15,r=size*(1-t*.7);points.push([x,y+Math.cos(a)*r,z+Math.sin(a)*r]);}
  return cord(points,size*.17,color);
}

export function sheepHead(c:P3,size:number,wool=C.wool):Prim[]{
  const r:P3=[size*.78,size*.65,size],face=ellipsoid(c,r,C.face);
  for(const side of [-1,1])face.decals.push(...curvedFront(c,r,c[0]+side*size*.28,c[2]+size*.05,size*.045,size*.065,C.ink));
  face.decals.push(...curvedFront(c,r,c[0],c[2]-size*.28,size*.075,size*.043,'#ad7c72'));
  // Paint the entire upper skull as wool, including the space under the tufts.
  // Split the actual skin geometry too: no overlapping coplanar paint or exposed
  // skin wedges can appear between the crown and bangs in another direction.
  const skin:PolyPrim={...face,verts:[],faces:[]};
  const cap:PolyPrim={...face,verts:[],faces:[],color:wool,decals:[]};
  for(const indices of face.faces){
    const cut=splitSurface({points:indices.map(i=>face.verts[i]),fill:C.face},[0,0,1],c[2]+size*.24);
    for(const [target,fragment] of [[skin,cut.back],[cap,cut.front]] as const){
      if(!fragment)continue;
      const start=target.verts.length;target.verts.push(...fragment.points);
      target.faces.push(fragment.points.map((_,i)=>start+i));
    }
  }
  const parts:Prim[]=[skin,cap];
  for(const side of [-1,1])parts.push(ellipsoid([c[0]+side*size*.85,c[1],c[2]+size*.25],[size*.4,size*.19,size*.15],C.face));
  for(const [x,y,z,radius] of [[-.5,-.1,.7,.42],[0,-.2,.89,.46],[.5,-.1,.7,.42]])parts.push(ellipsoid([c[0]+x*size,c[1]+y*size,c[2]+z*size],[radius*size,radius*size*.8,radius*size*.7],wool));
  // Connected bangs cover the forehead, rather than sitting only behind the skull.
  // Their lower edge stays above the eyes in every real rotated view.
  for(const [x,y,z,rx] of [[-.4,.4,.57,.35],[0,.43,.63,.38],[.4,.4,.57,.35]])parts.push(ellipsoid([c[0]+x*size,c[1]+y*size,c[2]+z*size],[rx*size,.31*size,.32*size],wool));
  return parts;
}

/** Front-facing sheep crest, useful on an actual board or flag rather than as text. */
export function sheepCrest(x:number,y:number,z:number,s:number):Decal[]{
  const decals:Decal[]=[];
  for(const [dx,dz,r] of [[-.4,.2,.38],[0,.4,.42],[.4,.2,.38],[0,-.05,.45]])decals.push({pts:circ3([x+dx*s,y,z+dz*s],[1,0,0],[0,0,1],r*s,16),fill:C.wool,normal:[0,1,0]});
  decals.push({pts:circ3([x,y+.001,z-.12*s],[1,0,0],[0,0,1],s*.29,16,s*.35),fill:C.face,normal:[0,1,0]});
  for(const side of [-1,1])decals.push({pts:circ3([x+side*s*.1,y+.002,z-.08*s],[1,0,0],[0,0,1],s*.025,8),fill:C.ink,normal:[0,1,0]});
  return decals;
}

export function bloom(x:number,y:number,z:number,r:number,color:string):Prim[]{
  const parts:Prim[]=[];
  for(let i=0;i<5;i++){const a=i/5*Math.PI*2;parts.push(ellipsoid([x+Math.cos(a)*r*.5,y,z+Math.sin(a)*r*.5],[r*.42,r*.17,r*.42],color));}
  parts.push(ellipsoid([x,y+r*.18,z],[r*.17,r*.07,r*.17],C.gold));return parts;
}

export function vapour(x:number,y:number,z:number,phase:number):Prim {
  const left:P3[]=[],right:P3[]=[];
  for(let i=0;i<=10;i++){const t=i/10,dx=Math.sin(t*7+phase*.9)*.026,w=Math.sin(t*Math.PI)*.012;left.push([x+dx-w,y,z+t*.35]);right.unshift([x+dx+w,y,z+t*.35]);}
  const pts=[...left,...right];
  return {kind:'poly',verts:pts,faces:[],color:C.paper,decals:[{pts,fill:C.paper,normal:[0,0,0],opacity:.7}],layer:4};
}

/** Thick curved strip with the same topology in every frame. */
export function panel(a:P3,b:P3,c:P3,d:P3,thickness:number,color:string):PolyPrim{
  return hexa([a,b,c,d,...[a,b,c,d].map(([x,y,z]):P3=>[x,y,z+thickness])],color);
}
export const pale=(color:string)=>lighten(color,.3);
