/**
 * Regenerates docs/reference/*.png: grid, standard cube and plate, scale chart, rotation sheet and
 * blank drawing templates. Every image comes from the engine's own projection numbers.
 *   npm run reference
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { renderModel } from '../src/art/models';
import { BLOCK_STUDIO } from '../src/content/furniture/block-studio';
import { MY_FIRST_ROOM } from '../src/content/furniture/my-first-room';
import { referenceImage, referenceSheet, type ReferenceSpec } from '../src/lab/reference';
import { proceduralArt } from '../src/art/furnitureArt';
import type { FurnitureDefinition, Rotation } from '../src/model/types';

const OUT = 'docs/reference';
mkdirSync(OUT, { recursive: true });

function png(file: string, svg: string, width?: number) {
  const r = new Resvg(svg, { fitTo: width ? { mode: 'width', value: width } : { mode: 'original' }, font: { loadSystemFonts: false } });
  writeFileSync(`${OUT}/${file}`, r.render().asPng());
  console.log('wrote', `${OUT}/${file}`);
}

const def = (list: FurnitureDefinition[], id: string) => list.find((d) => d.id === id)!;
const spec = (d: FurnitureDefinition, rot: Rotation = 0): ReferenceSpec => {
  const p = proceduralArt(d)!;
  const art = renderModel(p.model, p.params, rot);
  return { footprint: d.footprint, height: d.height, placementType: d.placementType, surfaces: d.surfaces, art };
};

// one tile, 2x
{
  const r = referenceImage({ footprint: { w: 1, d: 1 }, height: 0.01, placementType: 'floor', scaleRefs: false }, 0);
  png('grid-tile-2x.png', r.svg);
}
// standard cube and plate (real BLOCK STUDIO art under the guides)
png('standard-cube-2x.png', referenceImage(spec(def(BLOCK_STUDIO, 'blk-cube')), 0).svg);
png('standard-plate-2x.png', referenceImage(spec(def(BLOCK_STUDIO, 'blk-plate')), 0).svg);

// scale chart: chair, table, sofa, bed with the mannequin, same scale
{
  const ids = ['mfr-dining-chair', 'mfr-round-table', 'mfr-loveseat', 'mfr-bed'];
  const imgs = ids.map((id) => MY_FIRST_ROOM.find((d) => d.id === id)).filter((d): d is FurnitureDefinition => !!d)
    .map((d) => referenceImage({ ...spec(d), pxPerWorld: 1 }, 0));
  const gap = 16;
  const W = imgs.reduce((a, i) => a + i.width + gap, gap), H = Math.max(...imgs.map((i) => i.height)) + gap * 2;
  let x = gap;
  const body = imgs.map((i) => { const s = i.svg.replace('<svg ', `<svg x="${x}" y="${H - gap - i.height}" `); x += i.width + gap; return s; }).join('');
  png('scale-chart.png', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>${body}</svg>`, W * 2);
}

// rotation sheet: one chair in all four directions
{
  const chair = MY_FIRST_ROOM.find((d) => d.id === 'mfr-dining-chair') ?? MY_FIRST_ROOM[0];
  const imgs = ([0, 1, 2, 3] as Rotation[]).map((r) => referenceImage({ ...spec(chair, r), pxPerWorld: 1, scaleRefs: false }, r));
  const gap = 16;
  const W = imgs.reduce((a, i) => a + i.width + gap, gap), H = Math.max(...imgs.map((i) => i.height)) + gap * 2;
  let x = gap;
  const body = imgs.map((i) => { const s = i.svg.replace('<svg ', `<svg x="${x}" y="${gap}" `); x += i.width + gap; return s; }).join('');
  png('rotations.png', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>${body}</svg>`, W * 2);
}

// blank templates (transparent, guides only): draw the furniture over them at 2x
for (const [name, s] of [
  ['template-1x1-h1', { footprint: { w: 1, d: 1 }, height: 1, placementType: 'floor' }],
  ['template-2x1-h1', { footprint: { w: 2, d: 1 }, height: 1, placementType: 'floor' }],
  ['template-wall-1x0.125-h1', { footprint: { w: 1, d: 0.125 }, height: 1, placementType: 'wall' }],
] as Array<[string, ReferenceSpec]>) {
  const r = referenceImage({ ...s, template: true }, 0);
  png(`${name}-r0-2x.png`, r.svg);
  writeFileSync(`${OUT}/${name}-r0-2x.json`, JSON.stringify({ width: r.width, height: r.height, anchor: r.anchor, scale: r.scale }, null, 2) + '\n');
}
png('sheet-2x1-all-rotations.png', referenceSheet({ footprint: { w: 2, d: 1 }, height: 1, placementType: 'floor' }, [0, 1, 2, 3]).svg);
