import 'fake-indexeddb/auto';
import { beforeEach,describe,expect,it,vi } from 'vitest';
import { db } from '../src/data/db';
import { prefs,roomsRepo } from '../src/data/repo';
import { installSkyRetreats } from '../src/data/skyRetreatSeeds';
import { sampleRoom,seedRooms } from '../src/content/rooms/seed';
import { SKY_RETREATS } from '../src/content/rooms/skyRetreats';

beforeEach(async()=>{const database=await db();await database.clear('rooms');await database.clear('kv');});
describe('sky retreat release delivery',()=>{
  it('adds cloud and court first for new players while keeping the original four rooms',async()=>{
    for(const r of seedRooms())await roomsRepo.put(r);
    await prefs.setSeedLevel(2);await installSkyRetreats();
    const list=await roomsRepo.list();
    expect(list).toHaveLength(6);
    for(const key of ['createdAt','updatedAt'] as const)
      expect([...list].sort((a,b)=>b[key]-a[key]).slice(0,2).map(r=>r.name)).toEqual(['雲上茶宿','森光高庭']);
    expect(await prefs.seedLevel()).toBe(3);
  });
  it('preserves existing layouts, metadata, current room and favourites, and never delivers twice',async()=>{
    const existing={...sampleRoom(),name:'玩家改造的房間',favorite:true,tags:['保留'],camera:{x:14,y:28,zoom:1.25}};
    await roomsRepo.put(existing);await prefs.setLastRoom(existing.id);await prefs.setFavorites(['mfr-bed']);await prefs.setSeedLevel(2);
    await Promise.all([installSkyRetreats(),installSkyRetreats()]);
    const before=await roomsRepo.allRecords();
    await installSkyRetreats();
    expect(await roomsRepo.allRecords()).toEqual(before);
    expect(await roomsRepo.roomCount()).toBe(3);
    expect(await roomsRepo.get(existing.id)).toEqual(existing);
    expect(await prefs.lastRoom()).toBe(existing.id);
    expect(await prefs.favorites()).toEqual(['mfr-bed']);
    const cloud=before.find(r=>r.origin?.from==='tpl-cloud-tea-house')!;
    await roomsRepo.delete(cloud.id);await installSkyRetreats();
    expect(await roomsRepo.roomCount()).toBe(2);
  });
  it('rolls back a partially written delivery and can safely retry',async()=>{
    const failed=vi.spyOn(SKY_RETREATS[1],'make').mockImplementationOnce(()=>{throw new Error('template unavailable');});
    try{await expect(installSkyRetreats()).rejects.toThrow('template unavailable');}finally{failed.mockRestore();}
    expect(await roomsRepo.roomCount()).toBe(0);
    expect(await prefs.seedLevel()).toBe(1);
    await installSkyRetreats();expect(await roomsRepo.roomCount()).toBe(2);
  });
});
