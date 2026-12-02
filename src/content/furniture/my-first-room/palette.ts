/** MY FIRST ROOM series palette: warm woods, creamy whites and candy accents. */
export const C = {
  woodLight: '#dba75c',
  wood: '#bd783e',
  woodDark: '#754d35',
  woodRed: '#b8694a',
  cream: '#fff4de',
  white: '#fbf8f2',
  paper: '#fffaf0',
  coral: '#ef725d',
  pink: '#ee8eae',
  rose: '#d75d83',
  mint: '#61bf9a',
  teal: '#329b87',
  sky: '#6db9de',
  navy: '#4d6998',
  butter: '#f5cc55',
  mustard: '#e8ad35',
  lavender: '#ab91d2',
  leaf: '#64b65a',
  leafDark: '#38894d',
  leafLight: '#97ce70',
  terracotta: '#da8459',
  brown: '#7a4e35',
  coffee: '#6b3f2a',
  red: '#e8574f',
  gold: '#e8c15a',
  silver: '#cfd6de',
  ink: '#46405a',
  screen: '#3c4f7a',
} as const;

export const SERIES_ID = 'my-first-room';

/** Small deterministic PRNG so procedural details (book colours...) are stable. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000;
  };
}

export function heartXZ(cx: number, cz: number, size: number, seg = 24): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const z = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    out.push([cx + (x / 17) * size, cz + (z / 17) * size]);
  }
  return out;
}
