import { describe,expect,it } from 'vitest';
import { SHEEP_NEW_YEAR } from '../src/content/furniture/sheep-new-year';
import { SNOWVIEW_INN } from '../src/content/furniture/snowview-inn';
import { CHRISTMAS } from '../src/content/furniture/christmas';
import { MY_FIRST_ROOM } from '../src/content/furniture/my-first-room';
import { renderModel } from '../src/art/models';
import { FurnitureCatalog } from '../src/data/catalog';
import { sheepNewYearRoom } from '../src/content/rooms/sheepNewYear';
import { resolveRoom } from '../src/engine/resolve';
import { roomShape,validatePlacement } from '../src/engine/placement';
import { parseRoomJson } from '../src/model/validate';
import type { FurnitureDefinition } from '../src/model/types';
import { createRoom } from '../src/model/room';

const geometry=(d:FurnitureDefinition)=>d.art.kind==='procedural'?(renderModel(d.art.model,d.variants[0].params,0).svg.match(/\bd="[^"]*"/g)??[]).join('|'):'';

describe('original Sheep New Year furniture',()=>{
  it('registers twelve distinct new geometries, two palettes and valid usable surfaces',()=>{
    const catalog=new FurnitureCatalog(),old=new Set([...MY_FIRST_ROOM,...CHRISTMAS,...SNOWVIEW_INN].map(geometry));
    expect(SHEEP_NEW_YEAR).toHaveLength(12);
    expect(catalog.collection('sheep-new-year')?.name).toBe('綿羊迎春・福氣小町');
    expect(new Set(SHEEP_NEW_YEAR.map(geometry)).size).toBe(12);
    for(const d of SHEEP_NEW_YEAR){
      expect(catalog.get(d.id)).toBe(d);expect(d.variants).toHaveLength(2);
      expect(old.has(geometry(d)),`${d.id} must have new geometry`).toBe(false);
      for(const s of d.surfaces){
        expect(s.z).toBeLessThanOrEqual(d.height);
        expect(s.rect.x0).toBeGreaterThanOrEqual(0);expect(s.rect.y0).toBeGreaterThanOrEqual(0);
        expect(s.rect.x1).toBeLessThanOrEqual(d.footprint.w);expect(s.rect.y1).toBeLessThanOrEqual(d.footprint.d);
      }
    }
  },20000);
  it('renders all 92 palette/direction views as finite, unoutlined flat artwork',()=>{
    let count=0;
    for(const d of SHEEP_NEW_YEAR)for(const v of d.variants)for(const r of d.availableRotations){
      if(d.art.kind!=='procedural')continue;
      const art=renderModel(d.art.model,v.params,r),label=`${d.id}/${v.id}/${r}`;count++;
      expect([art.width,art.height,art.anchorX,art.anchorY].every(Number.isFinite),label).toBe(true);
      expect(art.svg,label).not.toMatch(/NaN|Infinity|<image|Gradient|<filter/);
      for(const path of art.svg.match(/<path\b[^>]*>/g)??[]){
        const fill=path.match(/\bfill="([^"]*)"/)?.[1],stroke=path.match(/\bstroke="([^"]*)"/)?.[1];
        if(stroke)expect(stroke,label).toBe(fill);
      }
    }
    expect(count).toBe(92);
  },20000);
  it('places the complete preview room legally and round-trips its independent IDs',()=>{
    const room=sheepNewYearRoom(),res=resolveRoom(room,new FurnitureCatalog()),bad:string[]=[];
    expect(res.size).toBe(room.furnitureInstances.length);
    expect(new Set(room.furnitureInstances.map(i=>i.furnitureId))).toEqual(new Set(SHEEP_NEW_YEAR.map(d=>d.id)));
    for(const r of res.values()){
      const result=validatePlacement(roomShape(room),res,r,new Set([r.inst.instanceId]));
      if(!result.ok)bad.push(`${r.def.id}: ${result.reason}`);
    }
    expect(bad).toEqual([]);
    expect(parseRoomJson(JSON.stringify(room)).furnitureInstances).toEqual(room.furnitureInstances);
  });
  it('supports actual soft toys and small props on its safe seating, table, counter and summit surfaces',()=>{
    const catalog=new FurnitureCatalog();
    for(const [parentId,surfaceId,childId,x,y,z] of [
      ['ny-sheep-bench','seat','mfr-plush-bear',1.6,.75,.64],
      ['ny-horn-rocker','seat','mfr-plush-bear',.75,.82,.56],
      ['ny-fan-table','top','mfr-coffee-cup',1,.875,.67],
      ['ny-wagashi-cart','counter','mfr-coffee-cup',1.1,1.15,1.04],
      ['ny-fuji-cabinet','summit','mfr-coffee-cup',1.18,.5,1.4],
    ] as const){
      const room=createRoom('surface check',6,6);
      room.furnitureInstances=[
        {instanceId:'parent',furnitureId:parentId,rotation:0,position:{x:1,y:1,z:0}},
        {instanceId:'child',furnitureId:childId,rotation:0,position:{x:0,y:0,z:0},parentInstanceId:'parent',surfaceId,localPosition:{x,y}},
      ];
      const res=resolveRoom(room,catalog),child=res.get('child')!;
      expect(validatePlacement(roomShape(room),res,child,new Set(['child'])).ok,parentId).toBe(true);
      expect(child.box.z0,parentId).toBe(z);
    }
  });
  it('animates all four designs in both palettes and all directions without changing physical metadata',()=>{
    const animated=SHEEP_NEW_YEAR.filter(d=>d.animation);expect(animated).toHaveLength(4);
    for(const d of animated){
      if(d.art.kind!=='procedural')continue;
      const before=JSON.stringify(d),model=d.art.model;
      for(const v of d.variants)for(const r of d.availableRotations){
        const frames=Array.from({length:d.animation!.frames},(_,f)=>renderModel(model,{...v.params,__frame:String(f)},r));
        expect(frames.every(a=>[a.width,a.height,a.anchorX,a.anchorY].every(Number.isFinite)),`${d.id}/${r}`).toBe(true);
        expect(new Set(frames.map(a=>a.svg)).size,`${d.id}/${r}`).toBeGreaterThan(1);
      }
      expect(JSON.stringify(d)).toBe(before);
    }
  },20000);
});
