/** Edit room categories: add, rename, pick an icon, reorder, delete. Rooms are never touched. */
import { useState } from 'preact/hooks';
import { Icon, IconButton, TextButton } from '../components/controls';
import { dialogs } from '../components/overlays';
import * as I from '../icons';
import { CATEGORY_ICONS, roomCategories, type RoomCategory } from '../../data/roomCategories';
import { CATEGORY_ICON, CATEGORY_ICON_LABEL } from './common';

export function CategoryEditor({ categories, counts, onChange, onClose }: {
  categories: RoomCategory[]; counts: Record<string, number>; onChange: () => Promise<void>; onClose: () => void;
}) {
  const [picking, setPicking] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>) => { await fn(); await onChange(); };

  const add = () => act(async () => {
    const name = await dialogs.prompt({ value: '', placeholder: '分類名稱', ok: '新增' });
    if (name) await roomCategories.add(name);
  });
  const rename = (c: RoomCategory) => act(async () => {
    const name = await dialogs.prompt({ value: c.name, ok: '好' });
    if (name) await roomCategories.update(c.id, { name });
  });
  const remove = (c: RoomCategory) => act(async () => {
    const n = counts[c.id] ?? 0;
    const ok = await dialogs.confirm({ message: n ? `刪除分類「${c.name}」？其中 ${n} 個房間會改為未分類，房間本身不受影響。` : `刪除分類「${c.name}」？`, ok: '刪除', danger: true });
    if (ok) await roomCategories.remove(c.id);
  });

  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !dialogs.isOpen()) { e.stopPropagation(); onClose(); } };
  return (
    <div class="modal-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={onKey}>
      <div class="dialog cat-editor" role="dialog" aria-modal="true" aria-label="編輯分類">
        <ul class="cat-list">
          {categories.map((c, i) => (
            <li key={c.id} class="cat-item">
              <IconButton icon={CATEGORY_ICON[c.icon] ?? I.mdiStarOutline} label="更換圖示" size="sm" active={picking === c.id} onClick={() => setPicking(picking === c.id ? null : c.id)} />
              <button type="button" class="cat-name" onClick={() => void rename(c)} aria-label={`重新命名 ${c.name}`}>{c.name}</button>
              <span class="cat-count">{counts[c.id] ?? 0}</span>
              <IconButton icon={I.mdiChevronUp} label="上移" size="sm" tone="ghost" disabled={i === 0} onClick={() => void act(() => roomCategories.move(c.id, -1))} />
              <IconButton icon={I.mdiChevronDown} label="下移" size="sm" tone="ghost" disabled={i === categories.length - 1} onClick={() => void act(() => roomCategories.move(c.id, 1))} />
              <IconButton icon={I.mdiDeleteOutline} label="刪除分類" size="sm" tone="ghost" onClick={() => void remove(c)} />
              {picking === c.id && (
                <div class="icon-pick">
                  {CATEGORY_ICONS.map((k) => (
                    <IconButton key={k} icon={CATEGORY_ICON[k]} label={CATEGORY_ICON_LABEL[k] ?? k} size="sm" active={c.icon === k}
                      onClick={() => void act(async () => { await roomCategories.update(c.id, { icon: k }); setPicking(null); })} />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
        <div class="dialog-actions">
          <TextButton onClick={() => void add()}><Icon path={I.mdiShapePlusOutline} size={18} />新增分類</TextButton>
          <div class="grow" />
          <TextButton tone="accent" onClick={onClose}>完成</TextButton>
        </div>
      </div>
    </div>
  );
}
