import { describe,expect,it } from 'vitest';
import { EXTERIORS,exteriorById } from '../src/content/exteriors';
import { CURRENT_RELEASE } from '../src/content/releases';
import { exteriorBounds,exteriorSky } from '../src/art/exterior';
import { seasonalLayout,seasonalMotion } from '../src/art/exteriors/seasonal';
import { seasonalSceneryArt,SCENERY_KINDS } from '../src/art/exteriors/models';
import { createRoom } from '../src/model/room';
import { parseRoomJson } from '../src/model/validate';
import { snowviewRoom } from '../src/content/rooms/snowview';
import { sheepNewYearRoom } from '../src/content/rooms/sheepNewYear';

describe('dedicated seasonal exteriors',()=>{
  it('registers a distinct exterior per collection, includes both in NEW and new sample rooms',()=>{
    expect(exteriorById('onsen-snow-garden')?.collectionId).toBe('snowview-inn');
    expect(exteriorById('new-year-shrine')?.collectionId).toBe('sheep-new-year');
    expect(snowviewRoom().environmentSettings.exterior).toBe('onsen-snow-garden');
    expect(sheepNewYearRoom().environmentSettings.exterior).toBe('new-year-shrine');
    for(const id of ['onsen-snow-garden','new-year-shrine']){
      expect(CURRENT_RELEASE.exteriors).toContain(id);
      const room=createRoom('round trip',8,7);room.environmentSettings.exterior=id;
      expect(parseRoomJson(JSON.stringify(room)).environmentSettings.exterior).toBe(id);
    }
    expect(new Set(EXTERIORS.map(d=>d.id)).size).toBe(EXTERIORS.length);
  });
  it('renders all original scenery in both orientations as finite flat polygon art',()=>{
    for(const kind of SCENERY_KINDS)for(const rotation of [0,1]){
      const art=seasonalSceneryArt(kind,rotation),label=`${kind}/${rotation}`;
      expect([art.width,art.height,art.anchorX,art.anchorY].every(Number.isFinite),label).toBe(true);
      expect(art.svg,label).not.toMatch(/NaN|Infinity|<clipPath|<filter|Gradient|<image/);
      for(const tag of art.svg.match(/<path\b[^>]*>/g)??[]){
        const fill=tag.match(/\bfill="([^"]*)"/)?.[1],stroke=tag.match(/\bstroke="([^"]*)"/)?.[1];
        if(stroke)expect(stroke,label).toBe(fill);
      }
    }
  },15000);
  it('keeps composed scenery within bounds for small, large and rectangular rooms',()=>{
    for(const id of ['onsen-snow-garden','new-year-shrine'])for(const [w,d,h] of [[3,3,2],[9,8,3.1],[24,24,3.1],[3,24,3.1],[24,3,3.1],[3,3,6]]){
      const room=createRoom('layout',w,d);room.wallData.height=h;room.environmentSettings.exterior=id;
      const b=exteriorBounds(room),layout=seasonalLayout(room,b);
      expect(layout).toEqual(seasonalLayout(room,b));
      expect(layout.some(p=>p.kind===(id==='onsen-snow-garden'?'rock-pool':'torii'))).toBe(true);
      for(const p of layout){
        const art=seasonalSceneryArt(p.kind,p.rotation),label=`${id}/${w}x${d}/${p.kind}`;
        expect(p.x-art.anchorX*p.scale,label).toBeGreaterThanOrEqual(b.left);
        expect(p.x+(art.width-art.anchorX)*p.scale,label).toBeLessThanOrEqual(b.right);
        expect(p.y-art.anchorY*p.scale,label).toBeGreaterThanOrEqual(b.top);
        expect(p.y+(art.height-art.anchorY)*p.scale,label).toBeLessThanOrEqual(b.bottom);
      }
    }
  });
  it('moves connected paper and rising steam without modifying room data or persisting motion',()=>{
    for(const id of ['onsen-snow-garden','new-year-shrine']){
      const room=createRoom('motion',8,7);room.environmentSettings.exterior=id;
      const original=JSON.stringify(room),b=exteriorBounds(room),start=exteriorSky(room,0),later=exteriorSky(room,2100);
      expect(start).not.toEqual(later);expect(start).toEqual(seasonalMotion(room,b,0));
      expect(exteriorSky(room,NaN)).toEqual(start);
      for(const shape of later){
        expect([shape.x,shape.y,shape.rx,shape.ry,shape.alpha,...(shape.points??[])].every(Number.isFinite)).toBe(true);
        expect(shape.alpha).toBeGreaterThanOrEqual(0);expect(shape.alpha).toBeLessThanOrEqual(1);
      }
      if(id==='new-year-shrine'){
        const papers=start.filter(s=>s.points),next=later.filter(s=>s.points);
        expect(papers).toHaveLength(4);
        expect(papers.map(s=>s.points!.slice(0,4))).toEqual(next.map(s=>s.points!.slice(0,4)));
      }
      expect(JSON.stringify(room)).toBe(original);
    }
  });
});
