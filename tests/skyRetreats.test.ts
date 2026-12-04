import { describe,expect,it } from 'vitest';
import { SKY_RETREATS } from '../src/content/rooms/skyRetreats';
import { FurnitureCatalog } from '../src/data/catalog';
import { resolveRoom } from '../src/engine/resolve';
import { roomShape,validatePlacement } from '../src/engine/placement';
import { parseRoomJson } from '../src/model/validate';

describe('sky retreat example rooms',()=>{
  for(const {name,make} of SKY_RETREATS)it(`${name} preserves legal three-dimensional construction and supported furniture`,()=>{
    const room=make(),catalog=new FurnitureCatalog(),resolved=resolveRoom(room,catalog),bad:string[]=[];
    expect(resolved.size).toBe(room.furnitureInstances.length);
    for(const r of resolved.values()){
      expect(r.missing,r.def.id).toBe(false);
      if(r.inst.variant)expect(r.def.variants.some(v=>v.id===r.inst.variant),r.def.id).toBe(true);
      const validity=validatePlacement(roomShape(room),resolved,r,new Set([r.inst.instanceId]));
      if(!validity.ok)bad.push(`${r.def.id} @ ${JSON.stringify(r.box)}: ${validity.reason} / ${validity.blockers.map(id=>resolved.get(id)?.def.id).join(',')}`);
      if(r.def.placementType==='floor'&&!r.spatial&&r.box.z0>0)expect(r.parentId).toBeTruthy();
    }
    expect(bad.join('\n'),name).toBe('');
    expect([...resolved.values()].some(r=>r.box.z0>6)).toBe(true);
    expect(new Set([...resolved.values()].filter(r=>r.def.category!=='block').map(r=>r.def.collectionId)).size).toBeGreaterThanOrEqual(3);
    expect(parseRoomJson(JSON.stringify(room)).furnitureInstances).toEqual(room.furnitureInstances);
    expect(make().id).not.toBe(room.id);
  });
});
