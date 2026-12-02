/** Flat-painted scenery in world coordinates. Shared by room, photos and thumbnails. */
import { exteriorById } from '../content/exteriors';
import type { RoomData } from '../model/types';

type RoomShape = Pick<RoomData, 'size' | 'wallData' | 'environmentSettings'>;
export function exteriorBounds(room: RoomShape) {
  return {
    left: -room.size.d * 48 - 170, right: room.size.w * 48 + 170,
    top: -room.wallData.height * 48 - 150, bottom: (room.size.w + room.size.d) * 24 + 100,
  };
}

export function exteriorSky(room: RoomShape, timeMs = 0) {
  const def = exteriorById(room.environmentSettings.exterior);
  if (!def) return [];
  const b = exteriorBounds(room), width = b.right - b.left;
  const shapes: Array<{ x: number; y: number; rx: number; ry: number; color: string; alpha: number }> = [];
  if (def.id === 'aurora-night') {
    for (let i = 0; i < 38; i++) {
      const radius = i % 4 ? 1.3 : 2.2;
      shapes.push({ x: b.left + 18 + ((i * 127) % Math.floor(width - 36)), y: b.top + 16 + ((i * 47) % 100), rx: radius, ry: radius, color: '#fff5d8', alpha: 0.4 + (Math.sin(timeMs / 1100 + i * 1.7) + 1) * 0.3 });
    }
  } else {
    const drift = Math.sin(timeMs / 11000) * 28;
    for (const [x, y, s] of [[b.left + 125 + drift, b.top + 63, 1], [b.right - 145 - drift * 0.75, b.top + 90, 0.8]]) {
      shapes.push({ x, y, rx: 46 * s, ry: 12 * s, color: '#edf4f1', alpha: 1 }, { x: x - 15 * s, y: y - 9 * s, rx: 22 * s, ry: 16 * s, color: '#edf4f1', alpha: 1 });
    }
  }
  return shapes;
}

export function renderExterior(room: RoomShape, resolution = 1, includeMotion = true) {
  const def = exteriorById(room.environmentSettings.exterior);
  if (!def) return undefined;
  const b = exteriorBounds(room), width = b.right - b.left, height = b.bottom - b.top;
  const res = Math.min(resolution, 4096 / width, 4096 / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * res); canvas.height = Math.ceil(height * res);
  const c = canvas.getContext('2d')!;
  c.scale(res, res); c.translate(-b.left, -b.top);
  const night = def.id === 'aurora-night';
  const poly = (points: number[][], fill: string) => {
    c.beginPath(); points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fillStyle = fill; c.fill();
  };
  const oval = (x: number, y: number, rx: number, ry: number, fill: string) => {
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fillStyle = fill; c.fill();
  };
  const rect = (x: number, y: number, w: number, h: number, fill: string) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
  const horizon = b.top + 180, cx = (b.left + b.right) / 2;
  rect(b.left, b.top, width, height, def.sky);
  if (night) {
    for (let band = 0; band < 3; band++) {
      const pts: number[][] = [];
      for (let i = 0; i <= 32; i++) pts.push([b.left + width * i / 32, b.top + 65 + Math.sin(i / 7 + band * 0.5) * 28 + band * 16]);
      for (let i = 32; i >= 0; i--) pts.push([b.left + width * i / 32, b.top + 82 + Math.sin(i / 7 + band * 0.5) * 28 + band * 16]);
      poly(pts, ['#4b9e9a', '#78c5b1', '#8998c6'][band]);
    }
    oval(b.right - 95, b.top + 52, 17, 17, '#fff0c8');
    oval(b.right - 88, b.top + 47, 15, 15, def.sky);
  }
  if (includeMotion) for (const s of exteriorSky(room)) {
    c.globalAlpha = s.alpha; oval(s.x, s.y, s.rx, s.ry, s.color);
  }
  c.globalAlpha = 1;
  poly([[b.left, horizon + 20], [b.left + width * 0.18, horizon - 60], [cx - 30, horizon + 12], [cx + 100, horizon - 72], [b.right, horizon + 35], [b.right, b.bottom], [b.left, b.bottom]], night ? '#647a98' : '#a8c5cd');
  poly([[b.left, horizon + 55], [cx - 150, horizon + 2], [cx + 120, horizon + 40], [b.right, horizon - 12], [b.right, b.bottom], [b.left, b.bottom]], night ? '#a5bdcf' : '#d7e7e9');
  oval(cx, (room.size.w + room.size.d) * 12 + 50, width * 0.72, height * 0.52, night ? '#d9e7ed' : '#edf4f2');
  oval(cx + 70, b.bottom + 20, width * 0.8, 125, night ? '#e8f0f2' : '#f9faf3');
  const pine = (x: number, y: number, s: number, pale = false) => {
    rect(x - 5 * s, y - 32 * s, 10 * s, 33 * s, '#8f7363');
    for (let j = 0; j < 3; j++) {
      const z = y - (26 + j * 31) * s, r = (41 - j * 9) * s;
      poly([[x, z - 48 * s], [x + r, z + 8 * s], [x, z + 17 * s], [x - r, z + 8 * s]], pale ? '#91aeb5' : night ? '#3e6a78' : '#518c7e');
      poly([[x, z - 48 * s], [x + r * 0.7, z - 8 * s], [x + r * 0.2, z - 12 * s], [x, z - 4 * s], [x - r * 0.25, z - 13 * s], [x - r * 0.7, z - 8 * s]], '#f2f6ed');
    }
    oval(x + 4 * s, y + 2 * s, 34 * s, 8 * s, night ? '#b7cedb' : '#d9e8e6');
  };
  if (def.id === 'christmas-town') {
    for (let i = 0; i < 5; i++) {
      const x = b.left + 75 + i * (width - 150) / 4, y = horizon + 56 + Math.abs(i - 2) * 6;
      const house = ['#b67865', '#638d88', '#c6a477', '#7a87a1', '#a96b71'][i];
      rect(x - 30, y - 58, 60, 58, house);
      poly([[x - 39, y - 55], [x, y - 96], [x + 39, y - 55]], '#f8f4e9');
      poly([[x - 39, y - 55], [x, y - 96], [x, y - 86], [x - 31, y - 53]], '#c5d7df');
      rect(x + 17, y - 90, 8, 22, '#9a7062'); rect(x + 15, y - 92, 12, 4, '#f8f4e9');
      rect(x - 20, y - 41, 13, 16, '#ffe5a3'); rect(x + 7, y - 41, 13, 16, '#ffe5a3');
      rect(x - 5, y - 24, 12, 24, '#805d5b'); oval(x, y + 2, 39, 5, '#ecf2ed');
    }
  } else {
    for (let i = 0; i < 7; i++) pine(b.left + 48 + i * (width - 96) / 6, horizon + 83 + i % 2 * 20, 0.62 + i % 3 * 0.13, true);
  }
  // Trees flank the room. Keeping their bases outside the footprint makes all sizes usable.
  for (const [x, y, s] of [[b.left + 58, 72, 1.15], [b.right - 55, 65, 1.05], [b.left + 77, b.bottom - 58, 0.82], [b.right - 77, b.bottom - 65, 0.86]]) pine(x, y, s);
  if (def.id === 'christmas-town') {
    for (const x of [b.left + 130, b.right - 120]) {
      rect(x - 3, 35, 6, 57, '#5c6873'); rect(x - 10, 21, 20, 22, '#ffe4a0');
      poly([[x - 14, 21], [x, 10], [x + 14, 21]], '#687c85'); oval(x, 94, 21, 5, '#ccdfe2');
    }
  }
  for (let i = 0; i < 45; i++) {
    const x = b.left + 14 + ((i * 83) % Math.floor(width - 28)), y = b.top + 22 + ((i * 71) % Math.floor(height - 44));
    oval(x, y, i % 3 ? 1.7 : 2.5, i % 3 ? 1.7 : 2.5, '#ffffff');
  }
  return { canvas, originX: b.left, originY: b.top, res };
}

const previews = new Map<string, string>();
export function exteriorThumb(id: string) {
  if (!previews.has(id)) {
    const art = renderExterior({ size: { w: 3, d: 3 }, wallData: { height: 2, left: { visible: true, wallpaper: '' }, right: { visible: true, wallpaper: '' } }, environmentSettings: { background: '', exterior: id } }, 0.5);
    if (art) previews.set(id, art.canvas.toDataURL());
  }
  return previews.get(id);
}
