import { readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
const root = resolve('dist');
for (const file of ['index.html', 'gallery.html']) {
  const html = await readFile(resolve(root, file), 'utf8');
  if (html.includes('%BASE_URL%') || html.includes('/src/')) throw new Error(`${file}: source paths remain in production HTML`);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = match[1];
    if (/^(https?:|data:|#)/.test(url)) continue;
    const path = resolve(root, url);
    if (!path.startsWith(root)) throw new Error(`${file}: asset outside deployment directory`);
    await access(path);
  }
}
for (const [file, width, height] of [['og.png', 1200, 630], ['favicon.png', 32, 32], ['apple-touch-icon.png', 180, 180]]) {
  const png = await readFile(resolve(root, file));
  if (png.toString('hex', 0, 8) !== '89504e470d0a1a0a' || png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) throw new Error(`${file}: unexpected PNG dimensions`);
}
if (/<text\b|<foreignObject\b/.test(await readFile(resolve(root, 'og.svg'), 'utf8'))) throw new Error('OG artwork must remain text-free');
await access(resolve(root, '.nojekyll'));
console.log('Verified both entry points, relative assets, icons and text-free OG artwork.');
