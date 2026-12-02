import { afterEach, describe, expect, it, vi } from 'vitest';
import { capturePhoto } from '../src/render/photo';
import type { RoomScene } from '../src/render/scene';

afterEach(() => vi.unstubAllGlobals());
function photoScene(fail = false) {
  const context = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
  const world = {
    x: 27, y: 42, scale: { x: 0.8, set(n: number) { this.x = n; } },
    position: { set(x: number, y: number) { world.x = x; world.y = y; } },
  };
  const frames: Array<{ width: number; exterior: boolean; resolution: number }> = [];
  const scene = {
    world, resolution: 2, editAidsVisible: true, exteriorVisible: true,
    frozen: false,
    freezeMotion() { this.frozen = true; return () => { this.frozen = false; }; },
    contentBounds: (include: boolean) => ({ left: 0, top: 0, right: include ? 600 : 300, bottom: 400 }),
    setEditAidsVisible(v: boolean) { this.editAidsVisible = v; },
    setExteriorVisible(v: boolean) { this.exteriorVisible = v; },
    whenLoaded: vi.fn(async () => {}),
    rerender() { this.exteriorVisible = true; },
    app: { renderer: { extract: { canvas: ({ frame, resolution }: { frame: { width: number }; resolution: number }) => {
      expect(world.scale.x).toBe(1); expect(world.x).toBe(0); expect(world.y).toBe(0);
      expect(scene.editAidsVisible).toBe(false);
      expect(scene.frozen).toBe(true);
      frames.push({ width: frame.width, exterior: scene.exteriorVisible, resolution });
      if (fail) throw new Error('GPU export failed');
      return {};
    } } } },
  };
  return { scene, frames, context };
}

describe('photos with room exteriors', () => {
  it('captures scenery by default and can export a transparent room cutout with tighter bounds', async () => {
    const { scene, frames, context } = photoScene();
    await capturePhoto(scene as unknown as RoomScene, { scale: 4, crop: 'auto', background: '#fff' });
    await capturePhoto(scene as unknown as RoomScene, { scale: 4, crop: 'auto', background: null, includeExterior: false });
    expect(frames).toEqual([{ width: 656, exterior: true, resolution: 4 }, { width: 356, exterior: false, resolution: 4 }]);
    expect(scene.whenLoaded).toHaveBeenCalledTimes(2);
    expect(context.fillRect).toHaveBeenCalledTimes(1);
    expect(context.drawImage).toHaveBeenCalledTimes(2);
    expect(scene.resolution).toBe(2);
    expect(scene.frozen).toBe(false);
    expect(scene.exteriorVisible).toBe(true);
    expect(scene.editAidsVisible).toBe(true);
    expect([scene.world.x, scene.world.y, scene.world.scale.x]).toEqual([27, 42, 0.8]);
  });

  it('restores the camera, art resolution and visibility even when export fails', async () => {
    const { scene } = photoScene(true);
    scene.exteriorVisible = false;
    await expect(capturePhoto(scene as unknown as RoomScene, { scale: 4, crop: 'auto', background: null })).rejects.toThrow('GPU export failed');
    expect(scene.exteriorVisible).toBe(false);
    expect(scene.frozen).toBe(false);
    expect(scene.editAidsVisible).toBe(true);
    expect(scene.resolution).toBe(2);
    expect([scene.world.x, scene.world.y, scene.world.scale.x]).toEqual([27, 42, 0.8]);
  });
});
