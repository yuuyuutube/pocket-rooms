/**
 * Room categories for MY WORLD. The list lives in kv (`roomCategories`) and is fully editable;
 * the defaults are only the starting point. Rooms keep a category id; a deleted or unknown id
 * simply reads as "uncategorised", so deleting a category never touches room records.
 */
import { kvGet, kvSet } from './db';
import { newId } from '../model/room';

export interface RoomCategory { id: string; name: string; icon: string }

/** Icon keys map to MDI paths in the UI (ui/roomCategoryIcons). */
export const CATEGORY_ICONS = ['home', 'store', 'food', 'tree', 'brush', 'gallery', 'cube', 'star', 'heart', 'snow', 'music', 'flask'] as const;

export const DEFAULT_ROOM_CATEGORIES: RoomCategory[] = [
  { id: 'cat-home', name: '住宅', icon: 'home' },
  { id: 'cat-shop', name: '商店', icon: 'store' },
  { id: 'cat-restaurant', name: '餐廳', icon: 'food' },
  { id: 'cat-outdoor', name: '戶外空間', icon: 'tree' },
  { id: 'cat-studio', name: '工作室', icon: 'brush' },
  { id: 'cat-gallery', name: '展覽空間', icon: 'gallery' },
  { id: 'cat-lab', name: '建築實驗', icon: 'cube' },
];

const KEY = 'roomCategories';
const MAX = 40;

const clean = (list: unknown): RoomCategory[] | undefined => {
  if (!Array.isArray(list)) return undefined;
  const seen = new Set<string>();
  const out: RoomCategory[] = [];
  for (const c of list) {
    if (!c || typeof c !== 'object') continue;
    const { id, name, icon } = c as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_\-.:]{1,80}$/.test(id) || seen.has(id)) continue;
    if (typeof name !== 'string' || !name.trim()) continue;
    seen.add(id);
    out.push({ id, name: name.trim().slice(0, 16), icon: CATEGORY_ICONS.includes(icon as never) ? (icon as string) : 'star' });
  }
  return out.slice(0, MAX);
};

export const roomCategories = {
  async list(): Promise<RoomCategory[]> {
    return clean(await kvGet<unknown>(KEY, undefined)) ?? DEFAULT_ROOM_CATEGORIES.map((c) => ({ ...c }));
  },
  async save(list: RoomCategory[]) {
    await kvSet(KEY, clean(list) ?? []);
  },
  async add(name: string, icon = 'star'): Promise<RoomCategory | undefined> {
    const list = await this.list();
    const n = name.trim().slice(0, 16);
    if (!n || list.length >= MAX) return undefined;
    const c = { id: newId('cat'), name: n, icon };
    await this.save([...list, c]);
    return c;
  },
  async update(id: string, patch: Partial<Omit<RoomCategory, 'id'>>) {
    const list = await this.list();
    await this.save(list.map((c) => (c.id === id ? { ...c, ...patch, name: (patch.name ?? c.name).trim().slice(0, 16) || c.name } : c)));
  },
  async remove(id: string) {
    await this.save((await this.list()).filter((c) => c.id !== id));
  },
  async move(id: string, dir: -1 | 1) {
    const list = await this.list();
    const i = list.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await this.save(list);
  },
};
