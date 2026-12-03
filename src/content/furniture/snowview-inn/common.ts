/** Original Snowview Inn geometry. No models from earlier collections are reused. */
import { box, circ3, ellipsoid, ngon, prism, type Decal, type P2, type P3, type PolyPrim, type Prim } from '../../../art/iso3d';
import { lighten, shade } from '../../../art/color';

export const SERIES = 'snowview-inn';
export const C = { wood: '#cb9b61', end: '#e3bd84', dark: '#825d43', cream: '#faf0d7', plum: '#b95466', sage: '#8eab8b', ink: '#455664', water: '#95c9c5', brass: '#b99b61', paper: '#fff6de' };
export const clothVariants = [
  { id: 'plum', swatch: C.plum, params: { cloth: C.plum, accent: '#efc7b2' } },
  { id: 'sage', swatch: C.sage, params: { cloth: C.sage, accent: '#e6dbb7' } },
];
export const woodVariants = [
  { id: 'hinoki', swatch: C.wood, params: { wood: C.wood } },
  { id: 'walnut', swatch: '#987253', params: { wood: '#987253' } },
];
export const disc = (x: number, y: number, z: number, r: number, h: number, color: string, taper = 1) => prism(ngon(x, y, r, 24), z, z + h, color, { taper });
export const oval = (rx: number, ry: number, n = 32): P2[] => Array.from({ length: n }, (_, i) => [Math.cos(i / n * Math.PI * 2) * rx, Math.sin(i / n * Math.PI * 2) * ry]);

/** A genuinely open oval ring: separate outside, inside and top faces. */
export function hoop(rx: number, ry: number, wall: number, z0: number, z1: number, color: string, staves = false): PolyPrim[] {
  const n = 32, outer = oval(rx, ry, n), inner = oval(rx - wall, ry - wall, n);
  const pieces:PolyPrim[]=[];
  for (let i=0;i<n;i++) {
    const j=(i+1)%n;
    // Each stave is convex. A single concave ring would have its inward normals
    // flipped by the existing renderer's convex-centre culling convention.
    pieces.push(prism([outer[i],outer[j],inner[j],inner[i]],z0,z1,staves&&i%3===1?shade(color,.07):color,{top:lighten(color,.18),faces:{4:shade(color,.12)}}));
  }
  return pieces;
}

/** Low, filled steam ribbons rather than stroked contour lines. */
export function steam(x: number,y: number,z: number,size: number,phase: number): Prim[] {
  const points: P3[] = [], n=10;
  for(let i=0;i<=n;i++) {
    const t=i/n, dx=Math.sin(t*7+phase*.8)*size*.12, width=size*.07*Math.sin(Math.PI*t);
    points.push([x+dx-width,y,z+t*size]);
  }
  for(let i=n;i>=0;i--) {
    const t=i/n, dx=Math.sin(t*7+phase*.8)*size*.12, width=size*.07*Math.sin(Math.PI*t);
    points.push([x+dx+width,y,z+t*size]);
  }
  // Decal opacity is supported by the joined-surface path too; primitive opacity
  // alone would be ignored there. A zero normal keeps steam pale in all views.
  return [{kind:'poly',verts:points,faces:[],color:'#fff9ed',decals:[{pts:points,fill:'#fff9ed',opacity:.65,normal:[0,0,0]}],layer:3}];
}

export function plum(cx:number,cy:number,z:number,r:number,color:string): Decal[] {
  const decals:Decal[]=[];
  for(let i=0;i<5;i++) {
    const a=i*Math.PI*2/5;
    decals.push({pts:circ3([cx+Math.cos(a)*r*.48,cy+Math.sin(a)*r*.48,z],[1,0,0],[0,1,0],r*.42,12),fill:color});
  }
  decals.push({pts:circ3([cx,cy,z+.001],[1,0,0],[0,1,0],r*.14,10),fill:C.brass});
  return decals;
}

/** Tapered wooden branch/handle as actual solid geometry. */
export function rod(a:P3,b:P3,r:number,color:string): PolyPrim {
  const d:P3=[b[0]-a[0],b[1]-a[1],b[2]-a[2]], len=Math.hypot(...d), axis:P3=d.map(v=>v/len) as P3;
  const ref:P3=Math.abs(axis[2])<.9?[0,0,1]:[0,1,0];
  let u:P3=[axis[1]*ref[2]-axis[2]*ref[1],axis[2]*ref[0]-axis[0]*ref[2],axis[0]*ref[1]-axis[1]*ref[0]];
  const ul=Math.hypot(...u); u=u.map(v=>v/ul) as P3;
  const v:P3=[axis[1]*u[2]-axis[2]*u[1],axis[2]*u[0]-axis[0]*u[2],axis[0]*u[1]-axis[1]*u[0]];
  const verts:P3[]=[]; const n=10;
  for(const [c,k] of [[a,1],[b,.86]] as const) for(let i=0;i<n;i++) {
    const t=i/n*Math.PI*2;
    verts.push([0,1,2].map(j=>c[j]+(Math.cos(t)*u[j]+Math.sin(t)*v[j])*r*k) as P3);
  }
  const faces:number[][]=[Array.from({length:n},(_,i)=>n-1-i),Array.from({length:n},(_,i)=>n+i)];
  for(let i=0;i<n;i++) faces.push([i,(i+1)%n,n+(i+1)%n,n+i]);
  return {kind:'poly',verts,faces,color,decals:[],layer:0};
}

export function feet():Prim[] { return [-.3,.3].flatMap(x=>[-.22,.22].map(y=>box(x-.045,y-.04,0,x+.045,y+.04,.11,C.dark))); }
export function petalCushion(color:string): Prim[] {
  const parts:Prim[]=[];
  for(let i=0;i<5;i++) { const a=i/5*Math.PI*2; parts.push(ellipsoid([Math.cos(a)*.15,Math.sin(a)*.15,.12],[.21,.21,.12],color)); }
  parts.push(ellipsoid([0,0,.14],[.24,.24,.09],color),ellipsoid([0,0,.212],[.027,.027,.014],shade(color,.14)));
  return parts;
}
