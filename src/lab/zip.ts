/**
 * Minimal ZIP support (no dependency): a store-only writer for exported briefs / packs and a
 * reader for imported packs (stored and deflated entries; deflate uses the platform's
 * DecompressionStream). ZIP64, encryption and multi-disk archives are not supported.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  path: string;
  data: Uint8Array;
}

const enc = new TextEncoder();

/** Builds a store-only (uncompressed) ZIP. File names are UTF-8 (flag bit 11). */
export function zipStore(entries: ZipEntry[], date = new Date()): Uint8Array {
  const time = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)) & 0xffff;
  const day = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.path.replace(/\\/g, '/'));
    const crc = crc32(e.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, day, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, e.data.length, true);
    lv.setUint32(22, e.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, day, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, e.data.length, true);
    cv.setUint32(24, e.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, e.data);
    centrals.push(central);
    offset += local.length + e.data.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) { out.set(part, p); p += part.length; }
  return out;
}

/**
 * Inflates one entry, refusing to produce more than `max` bytes: the size in the ZIP header is
 * written by whoever made the file, so a hostile archive could claim 1KB and expand to gigabytes.
 */
async function inflateRaw(data: Uint8Array, max: number): Promise<Uint8Array> {
  const DS = (globalThis as { DecompressionStream?: typeof DecompressionStream }).DecompressionStream;
  if (!DS) throw new Error('此瀏覽器不支援解壓縮 ZIP');
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DS('deflate-raw' as CompressionFormat)).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw new Error('ZIP 內容解壓後比標示的大小還大'); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let p = 0;
  for (const part of parts) { out.set(part, p); p += part.length; }
  return out;
}

/** Limits keep a hostile archive from exhausting memory. */
export const ZIP_LIMITS = { entries: 2000, totalBytes: 200 * 1024 * 1024, ratio: 1000 };

/** Reads every file entry (directories skipped). Throws on unsupported or broken archives. */
export async function unzip(buf: Uint8Array, limits: { entries: number; totalBytes: number; ratio?: number } = ZIP_LIMITS): Promise<ZipEntry[]> {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP 檔');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  if (count > limits.entries) throw new Error(`ZIP 內檔案太多（${count}）`);
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP 目錄損毀');
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
    const lho = v.getUint32(p + 42, true);
    const path = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (path.endsWith('/')) continue;
    if (flags & 1) throw new Error(`不支援加密的 ZIP：${path}`);
    if (csize === 0xffffffff || usize === 0xffffffff) throw new Error('不支援 ZIP64');
    total += usize;
    if (total > limits.totalBytes) throw new Error('ZIP 解壓後太大');
    if (v.getUint32(lho, true) !== 0x04034b50) throw new Error(`ZIP 檔頭損毀：${path}`);
    const start = lho + 30 + v.getUint16(lho + 26, true) + v.getUint16(lho + 28, true);
    const raw = buf.subarray(start, start + csize);
    let data: Uint8Array;
    if (method === 0) data = raw.slice();
    else if (method === 8) {
      // a compression ratio no image or JSON reaches is a zip bomb
      if (usize > Math.max(1024 * 1024, csize * (limits.ratio ?? ZIP_LIMITS.ratio))) throw new Error(`ZIP 壓縮比異常：${path}`);
      data = await inflateRaw(raw, usize);
    } else throw new Error(`不支援的壓縮方式（${method}）：${path}`);
    if (data.length !== usize) throw new Error(`ZIP 內容大小不符：${path}`);
    out.push({ path, data });
  }
  return out;
}

export function isZip(buf: Uint8Array) {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 3 || buf[2] === 5);
}
