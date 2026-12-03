import { describe, expect, it } from 'vitest';
import {
  agentPrompt, artFile, briefFromDefinition, briefMarkdown, canvases, deliverables, imagePrompt, newBrief, packTemplate, slugify, type Brief,
} from '../src/lab/brief';
import { referenceImage } from '../src/lab/reference';
import { checkFurnitureDefinition } from '../src/model/furnitureSchema';
import { crc32, isZip, unzip, zipStore } from '../src/lab/zip';
import { MY_FIRST_ROOM as BUILT_IN_FURNITURE } from '../src/content/furniture/my-first-room';

const shelf = (): Brief => ({
  ...newBrief(), name: '雙層展示架', slug: 'display-shelf', series: 'Little Workshop', category: 'storage',
  footprint: { w: 1, d: 0.5 }, height: 1.5, rotations: [0, 1], placement: 'floor',
  surfaces: [{ name: '下層', z: 0.5 }, { name: '上層', z: 1.5 }],
  variants: [{ name: '奶油', color: '#fff4e6' }, { name: '草莓', color: '#f4a7b9' }],
});
const ctx = { styleNames: ['圓桌'], scaleName: '圓桌' };

describe('furniture generation brief', () => {
  it('canvas and anchor match the reference template exactly', () => {
    const b = shelf();
    for (const c of canvases(b)) {
      const t = referenceImage({ footprint: b.footprint, height: b.height, placementType: 'floor', template: true, pxPerWorld: 2,
        surfaces: packTemplate(b).furniture[0].surfaces as never }, c.rot);
      expect(c).toEqual({ rot: c.rot, width: t.width, height: t.height, anchor: t.anchor, scale: 0.5 });
    }
  });

  it('JSON template validates once files are replaced by asset ids', () => {
    for (const b of [shelf(), { ...newBrief(), name: '窗', placement: 'wall' as const, footprint: { w: 1, d: 0.125 }, rotations: [0, 1, 2] as never },
      { ...newBrief(), name: '杯子', placement: 'tabletop' as const, footprint: { w: 0.25, d: 0.25 }, height: 0.3 },
      { ...newBrief(), name: '星星', placement: 'spatial' as const }, { ...newBrief(), name: '地毯', placement: 'rug' as const, height: 0.03 }]) {
      const pack = packTemplate(b, 1);
      expect(pack.kind).toBe('pocket-rooms/furniture');
      const raw = JSON.parse(JSON.stringify(pack.furniture[0]).replace(/"file":"([^"]+)"/g, '"assetId":"$1"'));
      const r = checkFurnitureDefinition(raw, { assets: () => true });
      expect(r.issues.filter((i) => i.level === 'error'), b.name).toEqual([]);
      if (b.placement === 'wall') expect(raw.availableRotations).toEqual([0, 1]);
    }
  });

  it('lists every deliverable file and each variant has its own images', () => {
    const b = shelf();
    const files = deliverables(b);
    expect(files).toContain('furniture.json');
    expect(files).toContain(artFile(b, 0));
    expect(files).toContain('images/display-shelf-v2-r1.png');
    const json = JSON.stringify(packTemplate(b));
    for (const f of files.slice(1)) expect(json).toContain(f);
  });

  it('prompts carry the real numbers, the guide-line rule and the originality clause', () => {
    const b = shelf();
    const img = imagePrompt(b, ctx);
    const c0 = canvases(b)[0];
    expect(img).toContain(`Canvas ${c0.width} × ${c0.height} px`);
    expect(img).toContain(`(${c0.anchor.x}, ${c0.anchor.y})`);
    expect(img).toContain('192 × 96 px');
    expect(img).toMatch(/construction guides only/);
    expect(img).toMatch(/Ameba Pigg/);
    expect(img).toMatch(/NO outlines/);
    const agent = agentPrompt(b, ctx);
    expect(agent).toContain('furniture:validate');
    expect(agent).toContain('Ameba Pigg');
    expect(agent).toContain('"file": "images/display-shelf-r0.png"');
    const md = briefMarkdown(b, ctx);
    expect(md).toContain('## A.');
    expect(md).toContain('## B.');
    expect(md).toContain('reference/display-shelf-r0-template.png');
  });

  it('prefills from an existing definition', () => {
    const d = BUILT_IN_FURNITURE.find((x) => x.surfaces.length && x.variants.length)!;
    const b = briefFromDefinition(d);
    expect(b.footprint).toEqual(d.footprint);
    expect(b.surfaces.length).toBe(d.surfaces.length);
    expect(b.variants.length).toBe(d.variants.length);
    expect(slugify('Cream Soda!! 2')).toBe('cream-soda-2');
  });
});

describe('zip', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('store-only archive round-trips with utf-8 names', async () => {
    const te = new TextEncoder();
    const files = [{ path: 'furniture.json', data: te.encode('{"a":1}') }, { path: 'images/草莓-r0.png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) }];
    const z = zipStore(files);
    expect(isZip(z)).toBe(true);
    const back = await unzip(z);
    expect(back.map((e) => e.path)).toEqual(files.map((f) => f.path));
    expect([...back[1].data]).toEqual([...files[1].data]);
  });

  it('reads deflated entries', async () => {
    const data = new TextEncoder().encode('pocket rooms '.repeat(200));
    const cs = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const comp = new Uint8Array(await new Response(cs).arrayBuffer());
    // patch a stored archive into a deflated one
    const z = zipStore([{ path: 'a.txt', data: comp }]);
    const v = new DataView(z.buffer);
    const cd = v.getUint32(z.length - 22 + 16, true);
    v.setUint16(8, 8, true); v.setUint32(14, crc32(data), true); v.setUint32(22, data.length, true);
    v.setUint16(cd + 10, 8, true); v.setUint32(cd + 16, crc32(data), true); v.setUint32(cd + 24, data.length, true);
    const [e] = await unzip(z);
    expect(new TextDecoder().decode(e.data)).toBe('pocket rooms '.repeat(200));
  });

  it('rejects broken archives', async () => {
    await expect(unzip(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow();
  });
});
