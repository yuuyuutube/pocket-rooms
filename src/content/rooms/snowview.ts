import { createRoom, newId } from '../../model/room';
import type { FurnitureInstance, Rotation } from '../../model/types';

/** Optional demonstration room. Never inserted into existing saves automatically. */
export function snowviewRoom() {
  const room=createRoom('雪見溫泉旅館',9,8);
  room.floorData.tiles.fill('wood-light');
  room.wallData.left.wallpaper='cream-stripe';
  room.wallData.right.wallpaper='wood-panel';
  room.environmentSettings={background:'#e4e9e4',exterior:'onsen-snow-garden'};
  const items:FurnitureInstance[]=[];
  const add=(id:string,x:number,y:number,rotation:Rotation=0,variant?:string)=>{
    const inst:FurnitureInstance={instanceId:newId('fi'),furnitureId:id,position:{x,y,z:0},rotation,variant};items.push(inst);return inst;
  };
  const on=(parent:FurnitureInstance,id:string,x:number,y:number,surface='top')=>{
    items.push({instanceId:newId('fi'),furnitureId:id,rotation:0,position:{x:0,y:0,z:0},parentInstanceId:parent.instanceId,surfaceId:surface,localPosition:{x,y}});
  };
  add('onsen-tatami',.25,3.5);
  const table=add('onsen-kotatsu',.5,3.75);
  on(table,'onsen-kyusu-set',1.1,.75);
  on(table,'onsen-dango',.88,1.38);
  on(table,'onsen-rabbit-manju',1.63,1.38);
  add('onsen-plum-zabuton',1.2,2.6);
  add('onsen-paw-zabuton',1.2,5.85);
  add('onsen-futon',.45,.2,1,'sage');
  add('onsen-hinoki-bath',5.4,.4);
  add('onsen-bath-stool',5.65,2.7);
  add('onsen-wash-bucket',6.9,2.7);
  add('onsen-towel-tray',7.75,2.7);
  add('onsen-bamboo-screen',4.4,.8,1);
  add('onsen-stone-lantern',7.5,5.8);
  add('onsen-plum-vase',4.6,5.9);
  add('onsen-lucky-cat',3.55,5.95);
  add('onsen-daruma',3.6,7.0);
  const door=add('onsen-shoji',.4,0,0);door.position.z=.6;
  const curtain=add('onsen-noren',5.7,0,0);curtain.position.z=1.6;
  room.furnitureInstances=items;
  return room;
}
