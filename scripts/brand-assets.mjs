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
  const { roomShape, validatePlacement } = await vite.ssrLoadModule('/src/engine/placement.ts');
  const { createRoom } = await vite.ssrLoadModule('/src/model/room.ts');
  const catalog = new FurnitureCatalog(), room = createRoom('brand', 8, 8);
  const spec = [
    ['mfr-rug', .45, 1.55, 0, 'rose'], ['mfr-loveseat', .15, 1.65, 1, 'coral'],
    ['mfr-long-table', 1.45, 2, 0, 'oak'], ['mfr-big-plant', 2.9, .65, 0, 'terracotta'],
    ['mfr-bookcase', .5, .1, 0, 'oak'],
  ];
  room.furnitureInstances = spec.map(([furnitureId, x, y, rotation, variant], i) => ({ instanceId: `brand${i}`, furnitureId, variant, rotation, position: { x, y, z: 0 } }));
  for (const [furnitureId, parentInstanceId, surfaceId, x, y, variant] of [
    ['mfr-plush-bear', 'brand1', 'seat', .6, .6, 'honey'],
    ['mfr-cushion', 'brand1', 'seat', 1.35, .63, 'butter'],
    ['mfr-strawberry-cake', 'brand2', 'top', .7, .55, 'classic'],
    ['mfr-coffee-cup', 'brand2', 'top', 1.36, .48, 'mint'],
  ]) room.furnitureInstances.push({ instanceId: `brand${room.furnitureInstances.length}`, furnitureId, variant, rotation: 0, position: { x: 0, y: 0, z: 0 }, parentInstanceId, surfaceId, localPosition: { x, y } });
  for (const { furnitureId } of room.furnitureInstances) {
    if (catalog.get(furnitureId)?.collectionId !== 'my-first-room') throw new Error(`Brand artwork requires evergreen furniture: ${furnitureId}`);
  }
  const resolved = resolveRoom(room, catalog);
  for (const r of resolved.values()) {
    const placement = validatePlacement(roomShape(room), resolved, r, new Set([r.inst.instanceId]));
    if (!placement.ok) throw new Error(`Brand scene: ${r.def.id} ${placement.reason}`);
  }
  const P = (x, y, z = 0) => [(x - y) * 48, (x + y) * 24 - z * 48];
  const polygon = (points, fill) => `<path d="M${points.map((p) => P(...p).join(' ')).join('L')}Z" fill="${fill}"/>`;
  // Full-bleed room crop: the floor edges and wall tops stay outside the frame.
  let contents = polygon([[0, 0, 0], [0, 8, 0], [0, 8, 4], [0, 0, 4]], '#f4e4d4');
  contents += polygon([[0, 0, 0], [8, 0, 0], [8, 0, 4], [0, 0, 4]], '#ecdbc5');
  contents += polygon([[0, 0, 0], [8, 0, 0], [8, 8, 0], [0, 8, 0]], '#e4c49b');
  const boards = ['#e8cba4', '#e5c59c', '#ebcfaa'];
  for (let row = 0; row < 20; row++) for (let col = -1; col < 5; col++) {
    const x0 = Math.max(0, col * 2 + (row % 2)), x1 = Math.min(8, col * 2 + (row % 2) + 1.988);
    if (x1 <= x0) continue;
    contents += polygon([[x0, row * .4, 0], [x1, row * .4, 0], [x1, row * .4 + .39, 0], [x0, row * .4 + .39, 0]], boards[(row + col + 3) % boards.length]);
  }
  contents += polygon([[0, 0, 0], [0, 8, 0], [0, 8, .09], [0, 0, .09]], '#dab793');
  contents += polygon([[0, 0, 0], [8, 0, 0], [8, 0, .09], [0, 0, .09]], '#cda77a');
  const ancestors = (r) => { const ids = []; while (r.parentId) { ids.push(r.parentId); r = resolved.get(r.parentId); } return ids; };
  const ids = depthSort([...resolved.values()].map((r) => ({ id: r.inst.instanceId, box: r.box, ancestors: ancestors(r) })));
  const rugs = ids.filter((id) => resolved.get(id).def.placementType === 'rug');
  for (const id of [...rugs, ...ids.filter((id) => !rugs.includes(id))]) {
    const r = resolved.get(id), art = renderModel(r.def.art.model, r.def.variants.find((v) => v.id === r.inst.variant)?.params ?? r.def.variants[0].params, r.absRot);
    const [x, y] = P((r.box.x0 + r.box.x1) / 2, (r.box.y0 + r.box.y1) / 2, r.box.z0);
    contents += `<g transform="translate(${x} ${y})">${art.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</g>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" data-collection="my-first-room"><rect width="1200" height="630" fill="#f4e4d4"/><g transform="translate(720 40) scale(3.6)">${contents}</g></svg>`;
  await writeFile('public/og.svg', svg);
  await writeFile('public/og.png', new Resvg(svg).render().asPng());
  console.log('Created favicon, touch icon and text-free 1200×630 OG artwork.');
} finally { await vite.close(); }
