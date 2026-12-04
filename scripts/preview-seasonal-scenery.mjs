import {createServer} from 'vite';
import {Resvg} from '@resvg/resvg-js';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const target=resolve(process.argv[2]??'../tmp/seasonal-exteriors');await mkdir(target,{recursive:true});
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
try{
  const {SCENERY_KINDS,seasonalSceneryArt}=await server.ssrLoadModule('/src/art/exteriors/models.ts');
  for(let page=0;page<2;page++){
    const parts=[];
    for(let i=0;i<6;i++){
      const kind=SCENERY_KINDS[page*6+i],x=(i%2)*600,y=Math.floor(i/2)*260;
      if(!kind)continue;
      parts.push(`<text x="${x+16}" y="${y+24}" font-size="17" fill="#4c5e5c">${kind}</text>`);
      for(const rot of [0,1]){
        const art=seasonalSceneryArt(kind,rot),s=Math.min(2.3,280/art.width,215/art.height);
        parts.push(`<g transform="translate(${x+rot*300+(300-art.width*s)/2},${y+34+(215-art.height*s)/2}) scale(${s})">${art.svg}</g>`);
      }
    }
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="780"><rect width="100%" height="100%" fill="#d8dfdc"/>${parts.join('')}</svg>`;
    await writeFile(resolve(target,`scenery-${page+1}.png`),new Resvg(svg).render().asPng());
  }
  console.log(`Wrote two scenery review sheets to ${target}`);
}finally{await server.close();}
