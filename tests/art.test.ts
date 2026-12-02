import { describe, expect, it } from 'vitest';
import { MY_FIRST_ROOM } from '../src/content/furniture/my-first-room';
import { renderModel } from '../src/art/models';
import { CHRISTMAS } from '../src/content/furniture/christmas';

// Product art requirements across the entire shipped catalog, not per-model snapshots.
describe('built-in furniture art', () => {
  it('renders every colour and supported direction as finite, unoutlined flat art', () => {
    for (const def of [...MY_FIRST_ROOM, ...CHRISTMAS]) {
      if (def.art.kind !== 'procedural') continue;
      for (const variant of def.variants) for (const rotation of def.availableRotations) {
        const label = `${def.id}/${variant.id}/${rotation}`;
        const art = renderModel(def.art.model, variant.params, rotation);
        for (const value of [art.width, art.height, art.anchorX, art.anchorY]) expect(Number.isFinite(value), label).toBe(true);
        expect(art.width, label).toBeGreaterThan(0);
        expect(art.height, label).toBeGreaterThan(0);
        expect(art.svg, label).not.toMatch(/NaN|Infinity|<\s*(?:linearGradient|radialGradient|filter)\b/);
        expect(art.svg, label).toContain('xmlns="http://www.w3.org/2000/svg"');
        for (const tag of art.svg.match(/<(?:path|circle|ellipse|rect)\b[^>]*>/g) ?? []) {
          const fill = tag.match(/\bfill="([^"]*)"/)?.[1];
          const stroke = tag.match(/\bstroke="([^"]*)"/)?.[1];
          // Filled faces may overlap with an identical-colour anti-alias seam.
          // Functional open lines (hands, stems, keyboards) have fill="none".
          if (stroke && fill !== 'none') expect(stroke, `${label}: ${tag}`).toBe(fill);
          if (tag.includes('Z"')) expect(fill, label).not.toBe('none');
        }
      }
    }
  }, 15000);
});
