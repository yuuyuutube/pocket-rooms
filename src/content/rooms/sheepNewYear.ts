import { createRoom,newId } from '../../model/room';
import type { FurnitureInstance,Rotation } from '../../model/types';

/** Optional preview, explicitly created by the user; no save migration. */
export function sheepNewYearRoom(){
  const room=createRoom('綿羊迎春・福氣小町',10,8);
  room.floorData.tiles.fill('wood-light');
  room.wallData.left.wallpaper='cream-stripe';
  room.wallData.right.wallpaper='wood-panel';
  room.environmentSettings={background:'#f0e8db',exterior:'new-year-shrine'};
  const items:FurnitureInstance[]=[];
  const add=(id:string,x:number,y:number,rotation:Rotation=0)=>{
    const inst:FurnitureInstance={instanceId:newId('fi'),furnitureId:id,rotation,position:{x,y,z:0}};
    items.push(inst);return inst;
  };
  add('ny-wagashi-cart',.5,.3);
  add('ny-kadomatsu',.25,2.0);
  add('ny-kadomatsu',3.35,.55,1);
  add('ny-hamaya',4.9,.45);
  add('ny-fuji-cabinet',6.8,.3);
  add('ny-hagoita',8.3,1.7);
  add('ny-kagami-mochi',7.9,3.1);
  add('ny-fan-table',1.05,3.0);
  add('ny-sheep-bench',.55,4.6);
  add('ny-horn-rocker',4.1,3.5,1);
  add('ny-treasure-ship',6.2,4.8);
  add('ny-sheep-shishimai',4.4,6.3);
  const rope=add('ny-shimenawa-bell',7.0,0);rope.position.z=1.65;
  room.furnitureInstances=items;return room;
}
