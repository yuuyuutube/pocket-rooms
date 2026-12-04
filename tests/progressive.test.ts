import { describe, expect, it } from 'vitest';
import { LIST_MARGIN, nearEnd } from '../src/ui/progressive';

const box = (o: Partial<Parameters<typeof nearEnd>[0]>) => ({ scrollLeft: 0, scrollTop: 0, clientWidth: 800, clientHeight: 600, scrollWidth: 800, scrollHeight: 600, ...o });

describe('progressive lists (STAGE 4.7)', () => {
  it('a vertical grid grows only when its bottom comes near', () => {
    expect(nearEnd(box({ scrollHeight: 20000 }))).toBe(false);
    expect(nearEnd(box({ scrollHeight: 20000, scrollTop: 20000 - 600 - LIST_MARGIN }))).toBe(true);
    expect(nearEnd(box({ scrollHeight: 20000, scrollTop: 20000 - 600 - LIST_MARGIN - 1 }))).toBe(false);
  });

  it('a horizontal row (the inventory tray) is measured along x', () => {
    expect(nearEnd(box({ scrollWidth: 30000, clientHeight: 120, scrollHeight: 120 }))).toBe(false);
    expect(nearEnd(box({ scrollWidth: 30000, scrollLeft: 30000 - 800 - 100, clientHeight: 120, scrollHeight: 120 }))).toBe(true);
  });

  it('a first batch that does not fill the view asks for more at once', () => {
    expect(nearEnd(box({ scrollHeight: 400 }))).toBe(true);
    expect(nearEnd(box({ scrollWidth: 500 }))).toBe(true);
  });
});
