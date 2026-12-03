import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readPack, summary, type PackFile } from '../src/lab/packIO';

const ROOT = resolve('public/packs/little-workshop');
function walk(dir: string, out: PackFile[] = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push({ path: relative(ROOT, p).split('\\').join('/'), data: new Uint8Array(readFileSync(p)) });
  }
  return out;
}

describe('LITTLE WORKSHOP example pack', () => {
  it('imports cleanly with nothing to review', async () => {
    const r = await readPack(walk(ROOT), { builtIn: () => false, custom: () => false });
    const s = summary(r);
    expect(r.fileErrors).toEqual([]);
    expect(s.ok).toBe(12);
    expect(s.failed).toBe(0);
    expect(r.items.flatMap((i) => [...i.issues.filter((x) => x.level === 'error'), ...i.review])).toEqual([]);
    expect(r.unused).toEqual([]);
  });
  it('covers the series checklist', async () => {
    const r = await readPack(walk(ROOT), { builtIn: () => false, custom: () => false });
    const defs = r.items.filter((i) => i.kind === 'furniture').map((i) => i.value as import('../src/model/types').FurnitureDefinition);
    const mats = r.items.filter((i) => i.kind === 'material');
    expect(defs.some((d) => d.availableRotations.length === 4)).toBe(true);
    expect(defs.some((d) => d.surfaces.filter((s) => s.kind !== 'ground').length > 1)).toBe(true);
    expect(defs.some((d) => d.placementType === 'wall')).toBe(true);
    expect(defs.some((d) => d.placementType === 'rug')).toBe(true);
    expect(defs.some((d) => d.placementModes?.includes('spatial') && d.walkableSurfaces?.length)).toBe(true);
    expect(defs.some((d) => d.placementModes?.includes('spatial') && d.shadow === false && !d.surfaces.length)).toBe(true);
    expect(defs.some((d) => d.stackTags.includes('small'))).toBe(true);
    expect(mats.map((m) => (m.value as { kind: string }).kind).sort()).toEqual(['floor', 'wallpaper']);
  });
});
