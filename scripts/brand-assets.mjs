/** Evergreen, text-free brand art. Only MY FIRST ROOM furniture belongs here. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { Resvg } from '@resvg/resvg-js';

await mkdir('public', { recursive: true });
const favicon = await readFile('public/favicon.svg', 'utf8');
for (const [file, width] of [['favicon.png', 32], ['apple-touch-icon.png', 180]]) {
  await writeFile(`public/${file}`, new Resvg(favicon, { fitTo: { mode: 'width', value: width } }).render().asPng());
}
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const { FurnitureCatalog } = await vite.ssrLoadModule('/src/data/catalog.ts');
  const { renderModel } = await vite.ssrLoadModule('/src/art/models.ts');
  const { resolveRoom } = await vite.ssrLoadModule('/src/engine/resolve.ts');
  const { depthSort } = await vite.ssrLoadModule('/src/engine/depthSort.ts');
  const { createRoom } = await vite.ssrLoadModule('/src/model/room.ts');
  const catalog = new FurnitureCatalog(), room = createRoom('brand', 5, 4);
  const spec = [
    ['mfr-rug', 1, 1.5, 0, 'rose'], ['mfr-loveseat', 0, 1.5, 1, 'coral'],
    ['mfr-long-table', 1.5, 2.3, 0, 'oak'], ['mfr-big-plant', 3.8, 0.2, 0, 'terracotta'],
    ['mfr-bookcase', 1.3, 0, 0, 'oak'],
  ];
  for (const [id] of spec) {
    if (catalog.get(id)?.collectionId !== 'my-first-room') throw new Error(`Brand artwork requires evergreen furniture: ${id}`);
  }
  room.furnitureInstances = spec.map(([furnitureId, x, y, rotation, variant], i) => ({ instanceId: `brand${i}`, furnitureId, variant, rotation, position: { x, y, z: 0 } }));
  const resolved = resolveRoom(room, catalog);
  const P = (x, y, z = 0) => [(x - y) * 48, (x + y) * 24 - z * 48];
  const polygon = (points, fill) => `<path d="M${points.map((p) => P(...p).join(' ')).join('L')}Z" fill="${fill}"/>`;
  let contents = polygon([[0, 0, 0], [0, 4, 0], [0, 4, 2.7], [0, 0, 2.7]], '#f0dcc2');
  contents += polygon([[0, 0, 0], [5, 0, 0], [5, 0, 2.7], [0, 0, 2.7]], '#e8cfaf');
  contents += polygon([[0, 4, 0], [5, 4, 0], [5, 4, -0.12], [0, 4, -0.12]], '#b78057');
  contents += polygon([[5, 0, 0], [5, 4, 0], [5, 4, -0.12], [5, 0, -0.12]], '#9b6b4b');
  contents += polygon([[0, 0, 0], [5, 0, 0], [5, 4, 0], [0, 4, 0]], '#d6aa7d');
  const ids = depthSort([...resolved.values()].map((r) => ({ id: r.inst.instanceId, box: r.box, ancestors: [] })));
  const rugs = ids.filter((id) => resolved.get(id).def.placementType === 'rug');
  for (const id of [...rugs, ...ids.filter((id) => !rugs.includes(id))]) {
    const r = resolved.get(id), art = renderModel(r.def.art.model, r.def.variants.find((v) => v.id === r.inst.variant)?.params ?? r.def.variants[0].params, r.absRot);
    const [x, y] = P((r.box.x0 + r.box.x1) / 2, (r.box.y0 + r.box.y1) / 2, r.box.z0);
    contents += `<g transform="translate(${x} ${y})">${art.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</g>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#faf3e9"/><g transform="translate(564 231) scale(1.38)">${contents}</g></svg>`;
  await writeFile('public/og.svg', svg);
  await writeFile('public/og.png', new Resvg(svg).render().asPng());
  console.log('Created favicon, touch icon and text-free 1200×630 OG artwork.');
} finally { await vite.close(); }
