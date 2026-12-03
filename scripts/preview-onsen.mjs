/** Reproducible contact sheets for art review, outside the tracked source tree. */
import { createServer } from 'vite';
import { Resvg } from '@resvg/resvg-js';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const target=resolve(process.argv[2]??'../tmp/snowview-art');
await mkdir(target,{recursive:true});
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
try {
  const {SNOWVIEW_INN}=await server.ssrLoadModule('/src/content/furniture/snowview-inn/index.ts');
  const {renderModel}=await server.ssrLoadModule('/src/art/models.ts');
  for(let page=0;page<4;page++) {
    const defs=SNOWVIEW_INN.slice(page*5,page*5+5), parts=[];
    for(let row=0;row<defs.length;row++) {
      const d=defs[row];
      parts.push(`<text x="20" y="${row*250+27}" fill="#43574e" font-size="18">${d.name}</text>`);
      for(const rot of d.availableRotations) {
        const art=renderModel(d.art.model,d.variants[0].params,rot);
        const k=Math.min(2.2,300/art.width,192/art.height);
        parts.push(`<g transform="translate(${rot*330+(330-art.width*k)/2},${row*250+40+(192-art.height*k)/2}) scale(${k})">${art.svg}</g>`);
        parts.push(`<text x="${rot*330+155}" y="${row*250+235}" fill="#6e8278" font-size="14">${rot}</text>`);
      }
    }
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="${defs.length*250}"><rect width="100%" height="100%" fill="#eeeae0"/>${parts.join('')}</svg>`;
    await writeFile(resolve(target,`sheet-${page+1}.png`),new Resvg(svg).render().asPng());
    console.log(`sheet-${page+1}.png: ${defs.map(d=>d.id).join(', ')}`);
  }
} finally {await server.close();}
