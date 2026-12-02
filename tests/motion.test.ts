import { describe, expect, it } from 'vitest';
import { motionFrame, frameParams } from '../src/art/motion';
import { exteriorSky, exteriorBounds } from '../src/art/exterior';
import { CHRISTMAS } from '../src/content/furniture/christmas';
import { renderModel } from '../src/art/models';
import { createRoom } from '../src/model/room';
import { plaidFabric } from '../src/art/patterns';
import { box } from '../src/art/iso3d';

describe('lightweight furniture motion', () => {
  it('loops on the declared cadence and freezes at frame zero for reduced motion', () => {
    const animation = { frames: 4, fps: 6 };
    expect([0, 166, 167, 500, 667].map((t) => motionFrame(animation, t))).toEqual([0, 0, 1, 3, 0]);
    expect(motionFrame(animation, 500, true)).toBe(0);
    expect(motionFrame(null, 500)).toBe(0);
    expect(motionFrame(animation, -100)).toBe(0);
    expect(motionFrame(animation, NaN)).toBe(0);
    const params = { cup: '#fff' };
    expect(frameParams(params, animation, 7)).toEqual({ cup: '#fff', __frame: '3' });
    expect(params).toEqual({ cup: '#fff' });
  });

  it('renders every animation frame without invalid geometry, and each effect visibly changes', () => {
    for (const def of CHRISTMAS.filter((d) => d.animation)) {
      if (def.art.kind !== 'procedural' || !def.animation) continue;
      const frames: string[] = [];
      for (let frame = 0; frame < def.animation.frames; frame++) {
        const art = renderModel(def.art.model, frameParams(def.variants[0].params, def.animation, frame), 0);
        expect(art.svg, `${def.id}/${frame}`).not.toMatch(/NaN|Infinity|Gradient/);
        expect([art.width, art.height, art.anchorX, art.anchorY].every(Number.isFinite)).toBe(true);
        frames.push(art.svg.replace(/a[0-9a-z]+/g, 'id'));
      }
      expect(new Set(frames).size, def.id).toBeGreaterThan(1);
      for (const rotation of [1, 2, 3]) {
        const art = renderModel(def.art.model, frameParams(def.variants[0].params, def.animation, def.animation.frames - 1), rotation);
        expect(art.svg).not.toMatch(/NaN|Infinity/);
      }
    }
  }, 30000);

  it('keeps the square fabric grid on actual faces, including top, front, side and back', () => {
    const model = plaidFabric(box(-0.5, -0.5, 0, 0.5, 0.5, 1, '#c84d58'));
    for (const direction of [[0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]) {
      expect(model.decals.some((d) => d.normal?.every((n, i) => Math.abs(n - direction[i]) < 0.001))).toBe(true);
    }
    expect(model.decals.every((d) => d.pts.every((p) => p.every(Number.isFinite)))).toBe(true);
  });
});

describe('exterior sky motion', () => {
  it('moves clouds gently within the scenery and changes star brightness without moving stars', () => {
    const room = createRoom('sky');
    room.environmentSettings.exterior = 'snow-pines';
    const initial = exteriorSky(room, 0), next = exteriorSky(room, 10000), bounds = exteriorBounds(room);
    expect(initial[0].x).not.toBe(next[0].x);
    for (const shape of next) {
      expect(shape.x - shape.rx).toBeGreaterThan(bounds.left);
      expect(shape.x + shape.rx).toBeLessThan(bounds.right);
    }
    room.environmentSettings.exterior = 'aurora-night';
    const stars = exteriorSky(room, 0), later = exteriorSky(room, 900);
    expect(stars.map((s) => [s.x, s.y])).toEqual(later.map((s) => [s.x, s.y]));
    expect(stars.map((s) => s.alpha)).not.toEqual(later.map((s) => s.alpha));
    expect(later.every((s) => s.alpha >= 0.4 && s.alpha <= 1)).toBe(true);
  });
});
