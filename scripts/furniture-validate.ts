/**
 * npm run furniture:validate -- <folder | furniture.json | pack.zip> [...more]
 *
 * Checks structured furniture files with exactly the rules the in-game import uses
 * (src/lab/packIO.ts + src/model/furnitureSchema.ts): JSON format, versions, required fields,
 * ids, image files (type, size), footprint, height, collision, rotations, surfaces, variants,
 * placement. It cannot judge whether the art looks right; "檢查" lines are for a person.
 * Exit code 1 when anything has an error.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { readPack, formatReport, summary, type PackFile } from '../src/lab/packIO';
import { MY_FIRST_ROOM } from '../src/content/furniture/my-first-room';
import { BLOCK_STUDIO } from '../src/content/furniture/block-studio';
import { CHRISTMAS } from '../src/content/furniture/christmas';

const args = process.argv.slice(2).filter((a) => a !== '--');
if (!args.length) {
  console.log('用法：npm run furniture:validate -- <資料夾 | furniture.json | 素材包.zip> …');
  process.exit(2);
}

function walk(dir: string, root: string, out: PackFile[]) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || name === 'node_modules') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, root, out);
    else out.push({ path: relative(root, p).replace(/\\/g, '/'), data: new Uint8Array(readFileSync(p)) });
  }
}

const builtIn = new Set([...MY_FIRST_ROOM, ...BLOCK_STUDIO, ...CHRISTMAS].map((d) => d.id));
let failed = false;
for (const a of args) {
  const p = resolve(a);
  const files: PackFile[] = [];
  if (statSync(p).isDirectory()) walk(p, p, files);
  else if (/\.json$/i.test(p)) {
    // a JSON next to its images: take the folder's images, but only this JSON
    const dir = resolve(p, '..');
    walk(dir, dir, files);
    const self = relative(dir, p).split('\\').join('/');
    files.splice(0, files.length, ...files.filter((f) => f.path === self || !/\.json$/i.test(f.path)));
  }
  else files.push({ path: relative(resolve(p, '..'), p), data: new Uint8Array(readFileSync(p)) });
  const report = await readPack(files, { builtIn: (id) => builtIn.has(id), custom: () => false });
  console.log(`\n== ${a}`);
  console.log(formatReport(report));
  const s = summary(report);
  if (s.failed || report.fileErrors.length) failed = true;
}
process.exit(failed ? 1 : 0);
