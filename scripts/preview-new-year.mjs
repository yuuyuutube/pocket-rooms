/** Review both palettes of the New Year collection in all supported views. */
import { createServer } from 'vite';
import { Resvg } from '@resvg/resvg-js';
import { mkdir,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const target=resolve(process.argv[2]??'../tmp/new-year-art');
await mkdir(target,{recursive:true});
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
try{
  const {SHEEP_NEW_YEAR}=await server.ssrLoadModule('/src/content/furniture/sheep-new-year/index.ts');
  const {renderModel}=await server.ssrLoadModule('/src/art/models.ts');
  for(let variant=0;variant<2;variant++)for(let page=0;page<3;page++){
    const defs=SHEEP_NEW_YEAR.slice(page*4,page*4+4),parts=[];
    for(let row=0;row<defs.length;row++){
      const d=defs[row],v=d.variants[variant];
      parts.push(`<text x="20" y="${row*260+26}" fill="#5e544b" font-size="18">${d.name} · ${v.id}</text>`);
      for(const rot of d.availableRotations){
        const art=renderModel(d.art.model,v.params,rot),k=Math.min(2.4,305/art.width,207/art.height);
        parts.push(`<g transform="translate(${rot*330+(330-art.width*k)/2},${row*260+35+(207-art.height*k)/2}) scale(${k})">${art.svg}</g>`);
        parts.push(`<text x="${rot*330+158}" y="${row*260+253}" fill="#8c7d6a" font-size="13">${rot}</text>`);
      }
    }
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="1040"><rect width="100%" height="100%" fill="#eee8dc"/>${parts.join('')}</svg>`;
    const name=`palette-${variant+1}-sheet-${page+1}.png`;
    await writeFile(resolve(target,name),new Resvg(svg).render().asPng());console.log(name);
  }
}finally{await server.close();}
