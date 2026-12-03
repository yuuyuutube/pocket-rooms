import { describe, expect, it } from 'vitest';
import { blank, type Rgba } from '../src/lab/imageOps';
import { averageColor, looksIsometric, mirrorTile, seamReport, unprojectIso } from '../src/lab/materialOps';
import { checkCustomMaterial } from '../src/model/furnitureSchema';

/** 4 x 4 checker of solid colours (flat). */
function flatChecker(n = 64): Rgba {
  const img = blank(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    const on = (Math.floor((x * 4) / n) + Math.floor((y * 4) / n)) % 2 === 0;
    img.data[i] = on ? 240 : 40; img.data[i + 1] = x < n / 2 ? 200 : 60; img.data[i + 2] = y < n / 2 ? 220 : 30; img.data[i + 3] = 255;
  }
  return img;
}

/** Forward engine projection of a flat tile into a W x W/2 diamond (nearest sample). */
function project(flat: Rgba, W = 192): Rgba {
  const H = W / 2;
  const out = blank(W, H);
  for (let sy = 0; sy < H; sy++) for (let sx = 0; sx < W; sx++) {
    const px = sx + 0.5, py = sy + 0.5;
    const u = px / W - 0.5 + py / H, v = py / H - px / W + 0.5;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
    const fx = Math.floor(u * flat.w), fy = Math.floor(v * flat.h);
    const s = (fy * flat.w + fx) * 4, d = (sy * W + sx) * 4;
    for (let k = 0; k < 4; k++) out.data[d + k] = flat.data[s + k];
  }
  return out;
}

describe('floor and wallpaper image operations', () => {
  it('un-projects an isometric tile back to the flat square the engine projects', () => {
    const flat = flatChecker();
    const iso = project(flat);
    expect(looksIsometric(iso)).toBe(true);
    expect(looksIsometric(flat)).toBe(false);
    const back = unprojectIso(iso, 64, { x: 0, y: 0, w: 192, h: 96 });
    let bad = 0;
    for (let y = 4; y < 60; y++) for (let x = 4; x < 60; x++) {
      const i = (y * 64 + x) * 4;
      if (Math.abs(back.data[i] - flat.data[i]) > 60 || Math.abs(back.data[i + 1] - flat.data[i + 1]) > 60 || back.data[i + 3] < 250) bad++;
    }
    // only pixels on the checker's colour borders may differ (resampling)
    expect(bad / (56 * 56)).toBeLessThan(0.08);
    // corners of the square map to the diamond's corners: top-left = top vertex colour
    expect(back.data[3]).toBeGreaterThan(200);
  });

  it('reports seams, gaps and fixes seams by mirroring', () => {
    const flat = flatChecker();
    const r = seamReport(flat);
    expect(r.horizontal).toBeGreaterThan(28);
    expect(r.transparent).toBe(0);
    const m = mirrorTile(flat);
    expect(m.w).toBe(128);
    const rm = seamReport(m);
    expect(rm.horizontal).toBe(0);
    expect(rm.vertical).toBe(0);
    const holey = flatChecker();
    for (let i = 3; i < 400; i += 4) holey.data[i] = 0;
    expect(seamReport(holey).transparent).toBeGreaterThan(0);
    expect(averageColor(flat)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('validates custom materials including the mirror flag', () => {
    const base = { id: 'mat_a', kind: 'floor', name: '磁磚', swatch: '#ffffff', assetId: 'img-a', repeat: 1, mode: 'iso', mirror: true };
    const { value } = checkCustomMaterial(base);
    expect(value!.mode).toBe('iso');
    expect(value!.mirror).toBe(true);
    expect(checkCustomMaterial({ ...base, repeat: 20 }).value).toBeUndefined();
    expect(checkCustomMaterial({ ...base, kind: 'wallpaper', fit: 'stretch' }).value!.fit).toBe('stretch');
  });
});
