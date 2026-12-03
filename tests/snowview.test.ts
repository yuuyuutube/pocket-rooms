import { describe, expect, it } from 'vitest';
import { SNOWVIEW_INN } from '../src/content/furniture/snowview-inn';
import { FurnitureCatalog } from '../src/data/catalog';
import { renderModel } from '../src/art/models';
import { resolveRoom } from '../src/engine/resolve';
import { roomShape, validatePlacement } from '../src/engine/placement';
import { snowviewRoom } from '../src/content/rooms/snowview';
import { parseRoomJson } from '../src/model/validate';

describe('Snowview Inn original furniture collection',()=>{
  it('registers all 19 new designs, with usable surfaces and two palettes each',()=>{
    const catalog=new FurnitureCatalog();
    expect(SNOWVIEW_INN).toHaveLength(19);
    expect(new Set(SNOWVIEW_INN.map(d=>d.id)).size).toBe(19);
    expect(catalog.collection('snowview-inn')?.name).toBe('雪見溫泉旅館');
    for(const d of SNOWVIEW_INN){
      expect(catalog.get(d.id)).toBe(d);expect(d.variants).toHaveLength(2);
      expect(d.art).toEqual({kind:'procedural',model:`builtin.${d.id}`});
      for(const s of d.surfaces){expect(s.z).toBeLessThanOrEqual(d.height);expect(s.rect.x1).toBeLessThanOrEqual(d.footprint.w);expect(s.rect.y1).toBeLessThanOrEqual(d.footprint.d);}
    }
  });
  it('renders both palettes in every real direction without contour ink, raster shortcuts or invalid coordinates',()=>{
    for(const d of SNOWVIEW_INN)for(const v of d.variants)for(const r of d.availableRotations){
      if(d.art.kind!=='procedural')continue;
      const art=renderModel(d.art.model,v.params,r),label=`${d.id}/${v.id}/${r}`;
      expect([art.width,art.height,art.anchorX,art.anchorY].every(Number.isFinite),label).toBe(true);
      expect(art.svg,label).not.toMatch(/NaN|Infinity|<image|Gradient|<filter/);
      for(const tag of art.svg.match(/<path\b[^>]*>/g)??[]){
        const fill=tag.match(/\bfill="([^"]*)"/)?.[1],stroke=tag.match(/\bstroke="([^"]*)"/)?.[1];
        if(stroke)expect(stroke,label).toBe(fill);
      }
    }
  },25000);
  it('places the complete room legally, including tea on the new tabletop',()=>{
    const room=snowviewRoom(),catalog=new FurnitureCatalog(),resolved=resolveRoom(room,catalog),bad:string[]=[];
    expect(resolved.size).toBe(room.furnitureInstances.length);
    expect(new Set(room.furnitureInstances.map(i=>i.furnitureId))).toEqual(new Set(SNOWVIEW_INN.map(d=>d.id)));
    for(const r of resolved.values()){
      const result=validatePlacement(roomShape(room),resolved,r,new Set([r.inst.instanceId]));
      if(!result.ok)bad.push(`${r.def.id}: ${result.reason}`);
    }
    expect(bad).toEqual([]);
    expect([...resolved.values()].find(r=>r.def.id==='onsen-kyusu-set')?.box.z0).toBe(.65);
    expect(parseRoomJson(JSON.stringify(room)).furnitureInstances).toEqual(room.furnitureInstances);
  });
  it('renders steam and water animation frames in every direction with unchanged placement metadata',()=>{
    for(const d of SNOWVIEW_INN.filter(d=>d.animation)){
      if(d.art.kind!=='procedural')continue;
      const before=JSON.stringify(d);
      for(const r of d.availableRotations){
        const frames=Array.from({length:d.animation!.frames},(_,frame)=>renderModel(d.art.kind==='procedural'?d.art.model:'', {...d.variants[0].params,__frame:String(frame)},r));
        expect(new Set(frames.map(a=>a.svg)).size).toBe(d.animation!.frames);
        expect(frames.every(a=>[a.width,a.height,a.anchorX,a.anchorY].every(Number.isFinite))).toBe(true);
      }
      expect(JSON.stringify(d)).toBe(before);
    }
  },15000);
});
