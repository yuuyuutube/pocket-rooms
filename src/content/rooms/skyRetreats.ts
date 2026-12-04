import { createRoom,newId } from '../../model/room';
import type { FurnitureInstance,Rotation } from '../../model/types';
import { RoomBuilder,type Kids } from './seed';

/** All building parts remain ordinary, editable BLOCK STUDIO instances. */
class SkyBuilder extends RoomBuilder {
  on(parent:FurnitureInstance,id:string,x:number,y:number,variant?:string,rot:Rotation=0,kids:Kids=[],surface='top'){
    const inst:FurnitureInstance={instanceId:newId('fi'),furnitureId:id,rotation:rot,variant,
      position:{x:0,y:0,z:0},parentInstanceId:parent.instanceId,surfaceId:surface,localPosition:{x,y}};
    this.items.push(inst);
    for(const k of kids)this.on(inst,k.id,k.at[0],k.at[1],k.variant,k.rot??0,k.kids??[],k.surface??'top');
    return inst;
  }
  column(x:number,y:number,bottom:number,top:number,variant='milk'){
    let z=bottom;
    for(const [id,h] of [['blk-pillar',2],['blk-cube',1],['blk-half',.5],['blk-plate',.125]] as const){
      while(z+h<=top){this.block(id,x,y,z,variant);z+=h;}
    }
  }
  deck(x:number,y:number,w:number,d:number,z:number,variant='milk'){
    const tiles=new Map<string,FurnitureInstance>();
    for(let dx=0;dx<w;dx+=2)for(let dy=0;dy<d;dy+=2)tiles.set(`${dx},${dy}`,this.block('blk-big-plate',x+dx,y+dy,z,variant));
    return (dx:number,dy:number)=>tiles.get(`${dx},${dy}`)!;
  }
}

/** Three progressively smaller storeys, with exposed front rooms and two flights of stairs. */
export function cloudTeaHouseRoom(){
  const room=createRoom('雲上茶宿',10,10),b=new SkyBuilder();
  room.wallData.left.visible=false;room.wallData.right.visible=false;
  room.floorData.tiles.fill('wood-dark');room.environmentSettings.background='#dce7eb';

  // Cutaway structure: the front edge is open, while four stacked columns support each storey.
  for(const [x,y] of [[0,0],[5,0],[0,5],[5,5]])b.column(x,y,0,3);
  const mid=b.deck(0,0,6,6,3,'milk');
  for(const [x,y] of [[0,0],[3,0],[0,3],[3,3]])b.column(x,y,3.125,6.125,'maple');
  const top=b.deck(0,0,4,4,6.125,'milk');

  // Ground-floor cafe and open-air bath; the front apron stays visible below the terraces.
  b.floor('mfr-rug',1,1,0,'mint');
  b.floor('mfr-loveseat',1,1,0,'mint',[
    {id:'mfr-cushion',at:[.5,.6],variant:'butter',surface:'seat'},
  ]);
  b.floor('mfr-round-table',2,3,0,'oak',[{id:'mfr-book-stack',at:[.5,.5]}]);
  b.floor('ny-wagashi-cart',.5,6.5,0,'apricot');
  b.floor('mfr-long-table',4,7,0,'cream',[
    {id:'mfr-strawberry-cake',at:[.4,.5]},
    {id:'mfr-coffee-cup',at:[1,.5],variant:'mint'},
    {id:'mfr-vase',at:[1.6,.5],variant:'cream'},
  ]);
  b.floor('mfr-dining-chair',4,6,0,'oak-mint');
  b.floor('mfr-dining-chair',5,6,0,'oak-pink');
  b.floor('onsen-hinoki-bath',7,5,0,'hinoki');
  b.floor('onsen-bath-stool',7,7.5);
  b.floor('onsen-wash-bucket',8.25,7.5);
  b.floor('onsen-bamboo-screen',6.5,8.75);
  b.floor('onsen-stone-lantern',8.5,8.5);
  b.floor('onsen-lucky-cat',3.25,9);
  b.floor('mfr-big-plant',0,9,0,'white');
  b.floor('onsen-plum-vase',1.5,9);

  // Middle storey: reading nook, a sofa, a fan-shaped tea table and a leafy balcony.
  b.on(mid(0,2),'mfr-bookcase',1,.5,'white');
  b.on(mid(0,2),'mfr-floor-lamp',1.625,1.625,'cream');
  b.on(mid(0,4),'mfr-big-plant',.5,.5,'white');
  b.on(mid(0,4),'onsen-daruma',1.5,1.5,'ivory');
  b.on(mid(2,4),'mfr-loveseat',1,.75,'mint',0,[
    {id:'mfr-plush-bear',at:[.5,.6],variant:'cream',surface:'seat'},
    {id:'mfr-cushion',at:[1.5,.6],variant:'butter',surface:'seat'},
  ]);
  b.on(mid(4,4),'ny-fan-table',1,1,'apricot',0,[{id:'onsen-dango',at:[1,.875]}]);

  // Sky suite: bed at the rear; the treasure-ship lamp and armchair face the view.
  b.on(top(0,0),'mfr-double-bed',1,1,'sky',0,[{id:'mfr-cushion',at:[.5,.5],variant:'butter'}]);
  b.on(top(2,0),'mfr-desk',1,.5,'white',0,[
    {id:'mfr-laptop',at:[.6,.5],variant:'mint'},
    {id:'mfr-desk-lamp',at:[1.6,.4],variant:'butter'},
  ]);
  b.on(top(2,0),'mfr-small-plant',1.5,1.5,'white');
  b.on(top(0,2),'ny-treasure-ship',1,1,'apricot');
  b.on(top(2,2),'mfr-armchair',.5,.5,'sky');
  b.on(top(2,2),'mfr-big-plant',1.5,1.5,'white');

  // Wide milk-white floating treads follow the two exposed sides of the stepped building.
  for(let i=0;i<4;i++)b.block('blk-long-plate',9-i,2,.625+i*.75,'milk',1);
  for(let i=0;i<4;i++)b.block('blk-long-plate',4,3-i,3.75+i*.75,'milk');
  room.furnitureInstances=b.items;return room;
}

/** A nine-unit garden wall, hollow window niches and two cantilevered flower balconies. */
export function forestLightCourtRoom(){
  const room=createRoom('森光高庭',10,10),b=new SkyBuilder();
  room.wallData.left.visible=false;room.wallData.right.visible=false;
  room.floorData.tiles=room.floorData.tiles.map((_,i)=>Math.floor(i/10)>6?'stone':(i+Math.floor(i/10))%2?'carpet':'tile-white');
  room.environmentSettings.background='#e3e8db';

  // The wall is sculpted from individual cubes. Empty cells are genuine through-openings.
  const heights=[6,7,8,9,9,8,7,6];
  const wall=new Map<string,FurnitureInstance>();
  for(let x=0;x<8;x++)for(let z=0;z<heights[x];z++){
    if(((x===1||x===2)&&z===4)||((x===3||x===4)&&z===7))continue;
    wall.set(`${x},${z}`,b.block('blk-cube',x,0,z,z%3===1?'milk':'maple'));
  }
  for(const x of [0,2,3,4,5,7])b.on(wall.get(`${x},${heights[x]-1}`)!,'mfr-big-plant',.5,.5,x%2?'terracotta':'white');
  for(const [x,z] of [[1,3],[2,3],[3,6],[4,6]])b.on(wall.get(`${x},${z}`)!,'mfr-vase',.5,.5,x%2?'rose':'cream');

  for(const x of [0,7])b.column(x,1,0,3,'maple');
  const low=b.deck(0,1,8,2,3,'maple');
  b.on(low(0,0),'mfr-low-cabinet',1,.5,'walnut-cream',0,[
    {id:'mfr-book-stack',at:[.4,.5]},
    {id:'mfr-radio',at:[1.3,.5],variant:'red'},
  ]);
  b.on(low(2,0),'mfr-armchair',.5,.5,'mustard');
  b.on(low(2,0),'mfr-big-plant',1.5,1.5,'white');
  b.on(low(4,0),'mfr-long-table',1,1,'cream',0,[
    {id:'onsen-dango',at:[.5,.5]},
    {id:'xmas-cocoa',at:[1.5,.5],variant:'forest'},
  ]);
  b.on(low(6,0),'ny-horn-rocker',1,1,'apricot');

  const high=b.deck(1,1,6,2,6.125,'milk');
  b.on(high(0,0),'ny-treasure-ship',1,1,'vermilion');
  b.on(high(2,0),'onsen-plum-vase',1,1,'white');
  b.on(high(4,0),'onsen-stone-lantern',1,1,'sand');
  // A return landing links the upper balcony to a long descending flight.
  b.block('blk-big-plate',7,1,6.125,'milk');
  for(let i=0;i<7;i++)b.block('blk-long-plate',8,3+i,5.375-i*.75,'milk');

  // Stepped planters on the left, a welcoming tea court and a translucent water mosaic.
  for(const [y,h] of [[3,2],[4,1.5],[5,1],[6,.5]]){
    b.column(0,y,0,h,'maple');
    const pot=b.block('blk-plate',0,y,h,'milk');
    b.on(pot,'mfr-small-plant',.5,.5,y%2?'pink':'white');
  }
  b.floor('ny-sheep-bench',1.5,4,0,'apricot');
  b.floor('ny-fan-table',3,6,0,'apricot',[{id:'onsen-rabbit-manju',at:[1,.875]}]);
  b.floor('mfr-big-plant',6,4,0,'terracotta');
  b.floor('onsen-stone-lantern',6,6);
  b.floor('onsen-lucky-cat',1.25,6.25);
  for(let x=0;x<6;x++)for(let y=8;y<10;y++)b.block('blk-plate',x,y,0,(x+y)%2?'glass-sky':'sky');
  for(const x of [1,3,5])b.block('blk-half',x,8,.125,'milk');
  const garden=b.block('blk-big-plate',6,8,0,'maple');
  b.on(garden,'mfr-big-plant',.5,.5,'white');
  b.on(garden,'mfr-vase',1.5,1.5,'rose');
  room.furnitureInstances=b.items;return room;
}

export const SKY_RETREATS=[
  {id:'tpl-cloud-tea-house',name:'雲上茶宿',make:cloudTeaHouseRoom},
  {id:'tpl-forest-light-court',name:'森光高庭',make:forestLightCourtRoom},
];
