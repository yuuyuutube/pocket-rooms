import { SKY_RETREATS } from '../content/rooms/skyRetreats';
import { FurnitureCatalog } from '../data/catalog';
import { resolveRoom } from '../engine/resolve';
import { RoomScene } from '../render/scene';
import { canvasToBlob,capturePhoto,downloadBlob } from '../render/photo';

/** Read-only previews: no Studio, IndexedDB access, migrations or implicit room creation. */
export async function showSkyRooms(main:HTMLElement){
  main.innerHTML='<h2>空中樓閣範例房</h2><p>可下載房間 JSON 後匯入遊戲，或從「我的房間們 → 新房間」建立。平台上的家具可隨平台移動。</p>';
  const style=document.createElement('style');
  style.textContent='.sky-rooms{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));gap:20px;margin-top:16px}.sky-room{min-width:0;border-radius:16px;overflow:hidden;background:white}.sky-room header{padding:16px}.sky-room h3{margin:0}.sky-preview{height:680px;position:relative;overflow:hidden}.sky-preview canvas{display:block;pointer-events:none}';
  main.appendChild(style);
  const grid=document.createElement('div');grid.className='sky-rooms';main.appendChild(grid);
  const catalog=new FurnitureCatalog();
  for(const [i,{name,make}] of SKY_RETREATS.entries()){
    const room=make(),card=document.createElement('article'),header=document.createElement('header'),host=document.createElement('div');
    card.className='sky-room';host.className='sky-preview';host.style.background=room.environmentSettings.background;
    header.innerHTML=`<h3>${name}</h3><p>${i===0?'三層茶宿 · 漂浮階梯 · 閱讀露台 · 空中臥房':'高低花牆 · 鏤空花窗 · 雙層露台 · 水上步石'}</p>`;
    const actions=document.createElement('nav');
    const json=document.createElement('button');json.textContent='下載房間 JSON';
    json.onclick=()=>downloadBlob(new Blob([JSON.stringify({kind:'pocket-rooms/room',schemaVersion:room.schemaVersion,room},null,1)],{type:'application/json'}),`${name}.json`);
    const png=document.createElement('button');png.textContent='下載圖片';png.disabled=true;
    actions.append(json,png);header.appendChild(actions);card.append(header,host);grid.appendChild(card);
    const scene=new RoomScene();
    const render=()=>{scene.app.renderer.resize(host.clientWidth,host.clientHeight);scene.update({room,resolved:resolveRoom(room,catalog),showGrid:false,selection:null,ghostIds:new Set(),ghostValid:true,highlights:[]});scene.fit(room,{top:28,bottom:28,left:20,right:20});};
    await scene.init(host,render);render();await scene.whenLoaded();render();
    const resize=new ResizeObserver(()=>requestAnimationFrame(render));resize.observe(host);
    png.disabled=false;
    png.onclick=async()=>{
      png.disabled=true;
      try{const canvas=await capturePhoto(scene,{scale:2,crop:'auto',background:room.environmentSettings.background});if(canvas)downloadBlob(await canvasToBlob(canvas),`${name}.png`);}
      finally{png.disabled=false;}
    };
  }
}
