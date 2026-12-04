/**
 * ROOM STUDIO controller. Owns the editing state machine and is the only place that
 * mutates the current room. The scene (Pixi) and UI (Preact) are views of its state.
 */
import type { FunctionHost } from './functions';
import { ENGINE } from '../engine/config';
import { gridToScreen, screenToGrid, screenToWall, type Vec2 } from '../engine/iso';
import { isSpatial, nearestRotation } from '../engine/geometry';
import {
  computeDrop, planeTarget, resolveCandidate, roomShape, snapZ, surfaceTarget, validatePlacement,
  applyDrop, type DropTarget, type SpatialDropOpts,
} from '../engine/placement';
import { resolveRoom, resolvedSurfaces, subtreeIds, type ResolvedMap, type ResolvedInstance } from '../engine/resolve';
import {
  History, addInstances, cloneRoom, cloneSubtree, createRoom, fillFloor, newId, removeInstances, replaceInstance,
  resizeRoom, setFloorTiles, setWallVisible, setWallpaper,
} from '../model/room';
import type { FurnitureDefinition, FurnitureInstance, RoomCamera, RoomData, RoomOrigin, Rotation } from '../model/types';
import type { FurnitureCatalog } from '../data/catalog';
import { prefs, roomsRepo, type RoomMeta } from '../data/repo';
import { kvGet, kvSet } from '../data/db';
import type { Highlight, RoomScene } from '../render/scene';
import { exteriorById } from '../content/exteriors';
import { placeBlueprint, rotateBlueprint, rotationBlockers, captureBlueprint, type CaptureMeta, type CaptureResult, type PlaceResult } from '../engine/blueprint';
import { blueprintStep, type Blueprint, type Vec3 } from '../model/blueprint';
import { GROUP_REASON_TEXT, closureOf, duplicateGroup, rootsOf, transformGroup, type GroupProblem, type GroupReason, type GroupResult } from '../engine/group';
import { arrayOffsets, buildArray, defaultStairs, selectionSize, type ArrayResult, type ArraySpec } from '../engine/array';

export type Mode = 'edit' | 'view';
export type FloorBrush = 'brush' | 'rect' | 'fill';
export type Tool =
  | { kind: 'select' }
  | { kind: 'place'; defId: string; variant?: string; rotation: Rotation }
  | { kind: 'floor'; material: string; brush: FloorBrush }
  | { kind: 'wallpaper'; material: string }
  | { kind: 'blueprint'; id: string; turns: Rotation }
  /** Eyedropper (STAGE 4.4c): tap an item to place more of the same. */
  | { kind: 'pick' };

/** Height filter (STAGE 4.4c): items are grouped by the base height of their root item. */
export interface LayerFilter {
  /** above: hide everything above `z`; only: edit only the layer at `z` (others dimmed and locked); hide: hide the layer at `z`. */
  mode: 'above' | 'only' | 'hide';
  z: number;
}

export interface ArrayState {
  spec: ArraySpec;
  good: number;
  bad: number;
  tooMany: boolean;
  /** First reasons of the copies that cannot be placed (item name + reason). */
  reasons: Array<{ name: string; reason: GroupReason }>;
  /** Size of one copy (step defaults). */
  size: { w: number; d: number; h: number };
}

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error';

export interface StudioState {
  room: RoomData;
  mode: Mode;
  tool: Tool;
  selection: string | null;
  canUndo: boolean;
  canRedo: boolean;
  save: SaveStatus;
  rooms: RoomMeta[];
  favorites: string[];
  recents: string[];
  showGrid: boolean;
  photo: boolean;
  dragging: boolean;
  /** Increments when a placement is rejected (UI can shake). */
  bump: number;
  /** Increments when the camera moves (floating UI repositions). */
  viewTick: number;
  /** Spatial building: height plane for placing (used when heightAuto is off). */
  buildZ: number;
  /** Height snap step (one of ENGINE.zSnapOptions). */
  zSnap: number;
  /** Lab test room: a throwaway room that is never saved (null = the player's real room). */
  sandbox: { scene: string } | null;
  /** Auto height: spatial items snap onto faces they touch, else rest on the floor. */
  heightAuto: boolean;
  /** Height of the spatial ghost currently shown (null when none). */
  ghostZ: number | null;
  /** STAGE 4.4 multi-selection (2+ items; `selection` is null while it is set). */
  group: string[];
  /** Touch-friendly multi-select: taps add / remove, drags draw a selection box. */
  boxSelect: boolean;
  /** Box select by the items' screen projection or by their floor position. */
  marqueeMode: 'screen' | 'ground';
  /** Everything under the pointer at the last pick, front-most first (overlap list). */
  stack: string[];
  /** Blueprint placement preview: why it cannot be placed (per item) and what is worth knowing. */
  bpPreview: { ok: boolean; problems: GroupProblem[]; notes: PlaceResult['notes']; names: Record<string, string> } | null;
  /** Batch building preview (repeat / stairs) for the current selection; null when off. */
  array: ArrayState | null;
  /** Height filter; null when off. View state only (never saved, never in undo). */
  layer: LayerFilter | null;
  /** PHOTO STUDIO: walls shown in photos (view only, the room keeps its own setting). */
  photoWalls: { left: boolean; right: boolean };
}

export type Marquee = { x0: number; y0: number; x1: number; y1: number };

export interface UiBridge {
  confirm(opts: { message: string; ok: string; danger?: boolean }): Promise<boolean>;
  toast(msg: string): void;
  /** Several choices; resolves with the chosen id, or null when dismissed. Optional (tests). */
  choose?(opts: { message: string; options: Array<{ id: string; text: string; tone?: 'accent' | 'danger' | 'default' }> }): Promise<string | null>;
}

/** Room metadata (MY WORLD): never part of undo / redo, edited without touching the layout. */
export type RoomMetaPatch = Partial<Pick<RoomData, 'categoryId' | 'tags' | 'favorite' | 'archived'>>;
const META_KEYS = ['categoryId', 'tags', 'favorite', 'archived', 'camera', 'lastOpenedAt', 'origin'] as const;
export const MAX_SNAPSHOTS = 20;

type Drag =
  | { kind: 'pending'; id: string; start: Vec2; hits: string[]; wasSelected: boolean; multi: boolean; groupSet?: string[] }
  | { kind: 'marquee'; start: Vec2; cur: Vec2; additive: boolean; inside: string[] }
  | { kind: 'groupMove'; ids: string[]; startRoom: RoomData; start: Vec2; step: number; key: string; result?: GroupResult }
  | { kind: 'bp'; pressed: boolean; at?: Vec3; result?: PlaceResult; key: string }
  | { kind: 'move'; rootId: string; ids: Set<string>; base: ResolvedMap; startRoom: RoomData; rotation: Rotation; grab: Vec2; target?: DropTarget; valid: boolean; z0: number }
  | { kind: 'place'; pressed: boolean; target?: DropTarget; valid: boolean; instId: string }
  | { kind: 'paint'; start: [number, number]; cells: Map<string, [number, number]>; last?: [number, number] };

const DRAG_START_PX = 6;
const NO_IDS: Set<string> = new Set();
type LayerSets = { hidden: Set<string>; dimmed: Set<string>; locked: Set<string> };
const NO_LAYER: LayerSets = { hidden: NO_IDS, dimmed: NO_IDS, locked: NO_IDS };

export class Studio {
  state: StudioState;
  private history = new History();
  private listeners = new Set<() => void>();
  private drag?: Drag;
  /** Room currently displayed (committed room or a live preview). */
  private display?: { room: RoomData; resolved: ResolvedMap; ghost: Set<string>; valid: boolean; highlights: Highlight[]; marquee?: Marquee; group?: string[] };
  private resolvedCache?: { room: RoomData; map: ResolvedMap };
  private saveTimer?: number;
  private hoverPoint?: Vec2;

  constructor(public catalog: FurnitureCatalog, public scene: RoomScene, public ui: UiBridge, room: RoomData) {
    this.state = {
      room, mode: 'edit', tool: { kind: 'select' }, selection: null, canUndo: false, canRedo: false,
      save: 'saved', rooms: [], favorites: [], recents: [], showGrid: true, photo: false, dragging: false, bump: 0, viewTick: 0,
      buildZ: 0, zSnap: ENGINE.zSnapDefault, heightAuto: true, ghostZ: null, sandbox: null,
      group: [], boxSelect: false, marqueeMode: 'screen', stack: [], bpPreview: null, array: null, layer: null, photoWalls: { left: true, right: true },
    };
  }

  // ------------------------------------------------------------------ plumbing
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<StudioState>) {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  emit() {
    this.renderScene();
    for (const l of this.listeners) l();
  }

  resolved(room = this.state.room): ResolvedMap {
    if (this.resolvedCache?.room === room) return this.resolvedCache.map;
    const map = resolveRoom(room, this.catalog);
    if (room === this.state.room) this.resolvedCache = { room, map };
    return map;
  }

  renderScene() {
    const d = this.display;
    let room = d?.room ?? this.state.room;
    if (this.state.photo) {
      // photo walls are a view setting: the room data is never changed
      const w = this.state.photoWalls;
      if (w.left !== room.wallData.left.visible || w.right !== room.wallData.right.visible) {
        room = { ...room, wallData: { ...room.wallData, left: { ...room.wallData.left, visible: w.left }, right: { ...room.wallData.right, visible: w.right } } };
      }
    }
    const editing = this.state.mode === 'edit' && !this.state.photo;
    this.scene.update({
      room,
      resolved: d?.resolved ?? this.resolved(),
      showGrid: this.state.mode === 'edit' && this.state.showGrid && !this.state.photo,
      selection: this.state.mode === 'edit' && !this.state.photo ? this.state.selection : null,
      ghostIds: d?.ghost ?? new Set(),
      ghostValid: d?.valid ?? true,
      highlights: d?.highlights ?? [],
      buildPlane: this.buildPlane(),
      group: editing ? new Set(d?.group ?? this.state.group) : undefined,
      marquee: d?.marquee,
      hidden: editing ? this.layerSets().hidden : undefined,
      dimmed: editing ? this.layerSets().dimmed : undefined,
    });
  }

  /** Screen space covered by UI chrome; the App keeps this up to date. */
  insets: () => { top: number; bottom: number; left: number; right: number } = () => ({ top: 72, bottom: 24, left: 16, right: 16 });

  fitView() {
    this.scene.fit(this.state.room, this.insets());
    this.viewChanged();
  }

  /**
   * Last camera of the room when it has one, else fit the room. The stored zoom is relative to
   * the fit zoom, so a camera saved on a desktop still frames the room sensibly on a phone.
   */
  restoreView() {
    const c = this.state.room.camera;
    const fit = c && this.scene.fitZoom?.(this.state.room, this.insets());
    if (c && fit && this.scene.setCamera) {
      this.scene.setCamera({ x: c.x, y: c.y, zoom: c.zoom * fit });
      this.viewChanged();
    } else this.fitView();
  }

  private savedCamera?: RoomCamera;
  /** Camera of the open room (undefined in tests without a real scene). */
  camera(): RoomCamera | undefined {
    if (this.state.sandbox) return undefined;
    const c = this.scene.getCamera?.();
    const fit = this.scene.fitZoom?.(this.state.room, this.insets());
    if (!c || !fit) return undefined;
    return { x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10, zoom: Math.round((c.zoom / fit) * 1000) / 1000 };
  }
  /** True when the camera moved noticeably since the last save. */
  cameraMoved(): boolean {
    const c = this.camera(), s = this.savedCamera;
    if (!c) return false;
    return !s || Math.abs(c.x - s.x) > 2 || Math.abs(c.y - s.y) > 2 || Math.abs(c.zoom - s.zoom) > 0.02;
  }

  viewChanged() {
    this.state = { ...this.state, viewTick: this.state.viewTick + 1 };
    for (const l of this.listeners) l();
  }

  /** Commit a new room version with undo. */
  private commit(next: RoomData, opts: { keepSelection?: boolean } = {}) {
    // any other change ends an open batch preview (it was computed for the old room)
    if (this.state.array) { this.arrayRun = undefined; this.state = { ...this.state, array: null }; }
    const prev = this.state.room;
    this.history.push(prev);
    next = { ...next, updatedAt: Date.now() };
    const keep = opts.keepSelection !== false;
    const sel = keep && this.state.selection && next.furnitureInstances.some((i) => i.instanceId === this.state.selection) ? this.state.selection : null;
    const group = keep ? this.existing(next, this.state.group) : [];
    this.display = undefined;
    this.set({ room: next, selection: sel, group: group.length > 1 ? group : [], canUndo: this.history.canUndo, canRedo: this.history.canRedo, save: 'dirty' });
    this.scheduleSave();
  }

  private scheduleSave() {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.saveNow(), 700);
  }

  /** Set while a world restore replaces the database: nothing in memory may be written back. */
  frozen = false;
  freeze(on = true) {
    window.clearTimeout(this.saveTimer);
    this.frozen = on;
  }

  async saveNow() {
    window.clearTimeout(this.saveTimer);
    if (this.frozen) return;
    // test rooms are never written anywhere
    if (this.state.sandbox) { if (this.state.save !== 'saved') this.set({ save: 'saved' }); return; }
    const room = this.state.room;
    this.set({ save: 'saving' });
    try {
      const camera = this.camera();
      await roomsRepo.put(camera ? { ...room, camera } : room);
      this.savedCamera = camera;
      await prefs.setLastRoom(room.id);
      if (this.state.room === room) this.set({ save: 'saved' });
      await this.refreshRooms();
    } catch (e) {
      console.error(e);
      this.set({ save: 'error' });
    }
  }

  async refreshRooms() {
    this.set({ rooms: await roomsRepo.list() });
  }

  async loadPrefs() {
    const [favorites, recents] = await Promise.all([prefs.favorites(), prefs.recents()]);
    this.set({ favorites, recents });
  }

  // ------------------------------------------------------------------ modes & tools
  setMode(mode: Mode) {
    this.cancel();
    this.set({ mode, tool: { kind: 'select' }, selection: mode === 'view' ? null : this.state.selection, group: mode === 'view' ? [] : this.state.group });
  }

  setPhoto(photo: boolean) {
    this.cancel();
    const w = this.state.room.wallData;
    // photo walls start as the room shows them
    this.set({ photo, selection: null, group: [], tool: { kind: 'select' }, photoWalls: { left: w.left.visible, right: w.right.visible } });
  }

  /** PHOTO STUDIO: show / hide a wall in photos only. */
  setPhotoWall(side: 'left' | 'right', visible: boolean) {
    this.set({ photoWalls: { ...this.state.photoWalls, [side]: visible } });
  }

  toggleGrid() {
    this.set({ showGrid: !this.state.showGrid });
  }

  setTool(tool: Tool) {
    this.cancel();
    if (tool.kind !== 'blueprint') this.blueprint = undefined;
    this.set({ tool, selection: tool.kind === 'select' ? this.state.selection : null, group: tool.kind === 'select' ? this.state.group : [], bpPreview: null });
    if ((tool.kind === 'place' || tool.kind === 'blueprint') && this.hoverPoint) this.hover(this.hoverPoint);
  }

  /** Inventory click: start (continuous) placing a definition. */
  startPlacing(defId: string, variant?: string) {
    const t = this.state.tool;
    if (t.kind === 'place' && t.defId === defId && t.variant === variant) {
      this.setTool({ kind: 'select' });
      return;
    }
    const def = this.catalog.get(defId);
    if (!def) return;
    const rotation = def.placementType === 'wall' ? 0 : t.kind === 'place' ? t.rotation : 0;
    this.setTool({ kind: 'place', defId, variant: variant ?? def.variants[0]?.id, rotation: nearestRotation(def, rotation) });
  }

  /** Like startPlacing but never toggles off (inventory drag & drop). */
  ensurePlacing(defId: string, variant?: string) {
    const t = this.state.tool;
    if (t.kind === 'place' && t.defId === defId) return;
    this.startPlacing(defId, variant);
  }

  /** Id of the last instance created by the place tool. */
  lastPlacedId?: string;

  setPlaceVariant(variant: string) {
    const t = this.state.tool;
    if (t.kind !== 'place') return;
    this.state = { ...this.state, tool: { ...t, variant } };
    if (this.drag?.kind === 'place' && this.hoverPoint) this.updatePlace(this.hoverPoint);
    else this.emit();
  }

  toggleFavorite(defId: string) {
    const fav = this.state.favorites.includes(defId) ? this.state.favorites.filter((x) => x !== defId) : [defId, ...this.state.favorites];
    this.set({ favorites: fav });
    if (!this.state.sandbox) void prefs.setFavorites(fav);
  }

  private touchRecent(defId: string) {
    if (this.state.sandbox) return;
    const rec = [defId, ...this.state.recents.filter((x) => x !== defId)].slice(0, 24);
    this.state = { ...this.state, recents: rec };
    void prefs.setRecents(rec);
  }

  select(id: string | null) {
    this.set({ selection: id, group: [] });
  }

  /** Esc: cancel the current gesture, then the current tool, then the selection. */
  cancel() {
    const had = !!this.drag || !!this.display || !!this.state.array;
    this.drag = undefined;
    this.display = undefined;
    this.arrayRun = undefined;
    if (had) {
      this.set({ dragging: false, ghostZ: null, bpPreview: null, array: null });
      return true;
    }
    return false;
  }

  escape() {
    // a hover-only ghost is not a gesture: Esc leaves the tool directly
    const hoverGhost = (this.drag?.kind === 'place' || this.drag?.kind === 'bp') && !this.drag.pressed;
    if (!hoverGhost && this.cancel()) return;
    if (this.state.tool.kind !== 'select') return this.setTool({ kind: 'select' });
    if (this.state.selection || this.state.group.length) this.select(null);
  }

  // ------------------------------------------------------------------ history
  undo() {
    this.cancel();
    const undone = this.history.undo(this.state.room);
    if (!undone) return;
    const prev = this.keepMeta(undone);
    this.set({ room: prev, canUndo: this.history.canUndo, canRedo: this.history.canRedo, selection: this.keepSel(prev), group: this.keepGroup(prev), save: 'dirty' });
    this.scheduleSave();
  }

  redo() {
    this.cancel();
    const redone = this.history.redo(this.state.room);
    if (!redone) return;
    const next = this.keepMeta(redone);
    this.set({ room: next, canUndo: this.history.canUndo, canRedo: this.history.canRedo, selection: this.keepSel(next), group: this.keepGroup(next), save: 'dirty' });
    this.scheduleSave();
  }

  /** Copies the current metadata onto a layout taken from history. */
  private keepMeta(r: RoomData): RoomData {
    const cur = this.state.room as unknown as Record<string, unknown>;
    const out = { ...r } as unknown as Record<string, unknown>;
    for (const k of META_KEYS) {
      if (cur[k] === undefined) delete out[k];
      else out[k] = cur[k];
    }
    return out as unknown as RoomData;
  }

  private keepSel(room: RoomData) {
    const s = this.state.selection;
    return s && room.furnitureInstances.some((i) => i.instanceId === s) ? s : null;
  }

  private keepGroup(room: RoomData) {
    const g = this.existing(room, this.state.group);
    return g.length > 1 ? g : [];
  }

  private existing(room: RoomData, ids: string[]) {
    if (!ids.length) return ids;
    const has = new Set(room.furnitureInstances.map((i) => i.instanceId));
    return ids.filter((id) => has.has(id));
  }

  // ------------------------------------------------------------------ pointer input
  /** Returns 'pan' when the gesture should move the camera instead. */
  pointerDown(p: Vec2, info: { touch: boolean; shift?: boolean }): 'drag' | 'pan' {
    if (this.state.mode === 'view' || this.state.photo) return 'pan';
    // the batch preview stays put while it is open: the room only pans
    if (this.state.array) return 'pan';
    const tool = this.state.tool;
    if (tool.kind === 'pick') {
      const id = this.scene.pickAll(p).find((h) => !this.hiddenIds().has(h));
      if (!id) return 'pan';
      this.eyedrop(id);
      return 'drag';
    }
    if (tool.kind === 'place') {
      this.drag = { kind: 'place', pressed: true, valid: false, instId: newId('fi') };
      this.updatePlace(p);
      return 'drag';
    }
    if (tool.kind === 'blueprint') {
      this.drag = { kind: 'bp', pressed: true, key: '' };
      this.updateBlueprintPlace(p);
      return 'drag';
    }
    if (tool.kind === 'floor') {
      const cell = this.cellAt(p);
      if (!cell) return 'pan';
      if (tool.brush === 'fill') {
        this.commit(fillFloor(this.state.room, tool.material));
        return 'drag';
      }
      this.drag = { kind: 'paint', start: cell, cells: new Map([[cell.join(','), cell]]), last: cell };
      this.updatePaint(cell);
      return 'drag';
    }
    if (tool.kind === 'wallpaper') {
      const side = this.wallAt(p);
      if (!side) return 'pan';
      this.commit(setWallpaper(this.state.room, side, tool.material));
      return 'drag';
    }
    const hits = this.scene.pickAll(p).filter((h) => !this.hiddenIds().has(h));
    const multi = !!info.shift || this.state.boxSelect;
    if (!hits.length) {
      if (!multi) return 'pan';
      this.drag = { kind: 'marquee', start: p, cur: p, additive: true, inside: [] };
      return 'drag';
    }
    const group = this.state.group;
    const inGroup = hits.find((h) => group.includes(h));
    if (inGroup) {
      // pressing on the multi-selection drags all of it (a click picks one item / toggles it off)
      this.drag = { kind: 'pending', id: inGroup, start: p, hits, wasSelected: true, multi, groupSet: group };
      return 'drag';
    }
    // pressing on the current selection drags it even when something else is drawn on top
    const sel = this.state.selection;
    const wasSelected = !!sel && hits.includes(sel);
    const id = wasSelected ? sel! : hits[0];
    const set = this.groupSetOf(id);
    this.drag = { kind: 'pending', id, start: p, hits, wasSelected, multi, groupSet: !multi && !wasSelected && set.length > 1 ? set : undefined };
    return 'drag';
  }

  pointerMove(p: Vec2, clientDist: number) {
    const d = this.drag;
    if (!d) return;
    if (d.kind === 'pending') {
      if (clientDist < DRAG_START_PX) return;
      if (d.groupSet) {
        this.beginGroupMove(d.groupSet, d.start);
        this.updateGroupMove(p);
      } else if (d.multi) {
        this.drag = { kind: 'marquee', start: d.start, cur: p, additive: true, inside: [] };
        this.updateMarquee(p);
      } else {
        this.beginMove(d.id, d.start);
        this.updateMove(p);
      }
      return;
    }
    if (d.kind === 'marquee') {
      if (clientDist >= DRAG_START_PX) this.updateMarquee(p);
      return;
    }
    if (d.kind === 'groupMove') return this.updateGroupMove(p);
    if (d.kind === 'move') this.updateMove(p);
    else if (d.kind === 'place') this.updatePlace(p);
    else if (d.kind === 'bp') this.updateBlueprintPlace(p);
    else if (d.kind === 'paint') {
      const cell = this.cellAt(p, true);
      if (cell) this.updatePaint(cell);
    }
  }

  pointerUp(p: Vec2, info: { touch: boolean }) {
    const d = this.drag;
    if (!d) return;
    if (d.kind === 'pending') {
      this.drag = undefined;
      if (d.multi) return this.toggleSelected(d.id);
      this.state = { ...this.state, stack: d.hits };
      // a player group selects as a whole; a click inside a multi-selection picks that one item
      if (d.groupSet && !this.state.group.length) return this.setSelection(d.groupSet);
      if (d.groupSet) return this.select(d.id);
      // clicking the selection again cycles through everything stacked under the pointer
      if (d.wasSelected && d.hits.length > 1) {
        const i = d.hits.indexOf(d.id);
        this.select(d.hits[(i + 1) % d.hits.length]);
      } else this.select(d.id);
      return;
    }
    if (d.kind === 'marquee') {
      this.drag = undefined;
      this.display = undefined;
      const base = d.additive ? this.selectionIds() : [];
      this.state = { ...this.state, dragging: false };
      this.setSelection([...base, ...d.inside]);
      return;
    }
    if (d.kind === 'groupMove') {
      this.updateGroupMove(p);
      this.finishGroupMove();
      return;
    }
    if (d.kind === 'move') {
      this.updateMove(p);
      this.finishMove();
      return;
    }
    if (d.kind === 'place') {
      this.updatePlace(p);
      this.finishPlace(info.touch);
      return;
    }
    if (d.kind === 'bp') {
      this.updateBlueprintPlace(p);
      this.finishBlueprintPlace(info.touch);
      return;
    }
    if (d.kind === 'paint') {
      const room = this.display?.room;
      this.drag = undefined;
      this.display = undefined;
      if (room) this.commit({ ...this.state.room, floorData: room.floorData });
      else this.emit();
    }
  }

  /** Mouse hover without buttons (desktop ghost preview). */
  hover(p: Vec2) {
    this.hoverPoint = p;
    if (this.state.mode !== 'edit') return;
    const tool = this.state.tool;
    if (tool.kind === 'place') {
      if (!this.drag || this.drag.kind !== 'place') this.drag = { kind: 'place', pressed: false, valid: false, instId: newId('fi') };
      this.updatePlace(p);
    } else if (tool.kind === 'blueprint') {
      if (!this.drag || this.drag.kind !== 'bp') this.drag = { kind: 'bp', pressed: false, key: '' };
      this.updateBlueprintPlace(p);
    } else if (tool.kind === 'floor' && !this.drag) {
      const cell = this.cellAt(p);
      this.display = cell
        ? { room: this.state.room, resolved: this.resolved(), ghost: new Set(), valid: true, highlights: [{ kind: 'cells', cells: tool.brush === 'fill' ? this.allCells() : [cell], valid: true }] }
        : undefined;
      this.renderScene();
    } else if (tool.kind === 'wallpaper') {
      const side = this.wallAt(p);
      const room = this.state.room;
      this.display = side
        ? {
            room, resolved: this.resolved(), ghost: new Set(), valid: true,
            highlights: [{ kind: 'wall', wall: side, valid: true, box: side === 'right' ? { x0: 0, y0: 0, z0: 0, x1: room.size.w, y1: 0, z1: room.wallData.height } : { x0: 0, y0: 0, z0: 0, x1: 0, y1: room.size.d, z1: room.wallData.height } }],
          }
        : undefined;
      this.renderScene();
    }
  }

  hoverLeave() {
    this.hoverPoint = undefined;
    if ((this.drag?.kind === 'place' || this.drag?.kind === 'bp') && !this.drag.pressed) {
      this.drag = undefined;
      if (this.state.bpPreview) this.state = { ...this.state, bpPreview: null };
      this.display = undefined;
      this.renderScene();
    } else if (!this.drag && this.display && !this.state.array) {
      this.display = undefined;
      this.renderScene();
    }
  }

  /** Second finger / gesture interruption: abort without committing. */
  abortGesture() {
    if (this.drag) this.cancel();
  }

  tapEmpty() {
    if (this.state.tool.kind === 'select') this.select(null);
  }

  /** Function registry (STAGE 5.2); none is registered yet. See studio/functions.ts. */
  functionHost?: FunctionHost;

  /**
   * A tap that did not start a drag. Edit mode: clears the selection. View mode: activates the
   * functions of the furniture under the pointer (when a registry is present); never selects.
   */
  tap(p: Vec2) {
    if (this.state.mode === 'view' && !this.state.photo) {
      const id = this.scene.pickAll(p)[0];
      const r = id ? this.resolved().get(id) : undefined;
      if (r && r.def.functions?.length) this.functionHost?.activate(r.inst, r.def, r.def.functions);
      return;
    }
    this.tapEmpty();
  }

  // ------------------------------------------------------------------ move
  private beginMove(id: string, start: Vec2) {
    const room = this.state.room;
    const res = this.resolved().get(id);
    if (!res) return;
    const ids = new Set(subtreeIds(room, id));
    const without = { ...room, furnitureInstances: room.furnitureInstances.filter((i) => !ids.has(i.instanceId)) };
    const base = resolveRoom(without, this.catalog);
    const anchor = gridToScreen((res.box.x0 + res.box.x1) / 2, (res.box.y0 + res.box.y1) / 2, res.box.z0);
    this.drag = { kind: 'move', rootId: id, ids, base, startRoom: room, rotation: res.absRot, grab: { x: start.x - anchor.x, y: start.y - anchor.y }, valid: true, z0: res.box.z0 };
    this.state = { ...this.state, selection: id, dragging: true };
  }

  private updateMove(p: Vec2) {
    const d = this.drag;
    if (d?.kind !== 'move') return;
    const inst = d.startRoom.furnitureInstances.find((i) => i.instanceId === d.rootId)!;
    const def = this.catalog.get(inst.furnitureId);
    if (!def) return;
    const point = { x: p.x - d.grab.x, y: p.y - d.grab.y };
    const spatial: SpatialDropOpts = { plane: d.z0, contact: this.state.heightAuto, zSnap: this.state.zSnap };
    const target = computeDrop({ shape: roomShape(d.startRoom), resolved: d.base, drawOrder: this.scene.order, def, rotation: d.rotation, point, exclude: d.ids, spatial });
    if (!target) return;
    const cand = resolveCandidate(inst, def, target, d.base);
    const v = validatePlacement(roomShape(d.startRoom), d.base, cand, d.ids);
    d.target = target;
    d.valid = v.ok;
    const room = replaceInstance(d.startRoom, applyDrop(inst, target));
    this.showPreview(room, d.ids, v.ok, cand);
  }

  private finishMove() {
    const d = this.drag;
    if (d?.kind !== 'move') return;
    this.drag = undefined;
    this.display = undefined;
    this.state = { ...this.state, dragging: false, ghostZ: null };
    if (!d.valid || !d.target) {
      this.set({ bump: this.state.bump + 1 });
      return;
    }
    const inst = d.startRoom.furnitureInstances.find((i) => i.instanceId === d.rootId)!;
    const next = replaceInstance(this.state.room, applyDrop(inst, d.target));
    if (JSON.stringify(next.furnitureInstances) === JSON.stringify(this.state.room.furnitureInstances)) {
      this.emit();
      return;
    }
    this.commit(next);
  }

  /** R while dragging rotates the dragged item. */
  rotateDrag(): boolean {
    const d = this.drag;
    if (d?.kind === 'move') {
      const inst = d.startRoom.furnitureInstances.find((i) => i.instanceId === d.rootId)!;
      const def = this.catalog.get(inst.furnitureId);
      if (!def || def.placementType === 'wall') return true;
      d.rotation = this.nextRotation(def, d.rotation);
      if (this.lastPointer) this.updateMove(this.lastPointer);
      return true;
    }
    return false;
  }

  private lastPointer?: Vec2;
  trackPointer(p: Vec2) { this.lastPointer = p; }

  private nextRotation(def: FurnitureDefinition, r: Rotation): Rotation {
    const list = def.availableRotations.length ? def.availableRotations : [0 as Rotation];
    const i = list.indexOf(r);
    return list[(i + 1) % list.length];
  }

  // ------------------------------------------------------------------ place
  private updatePlace(p: Vec2) {
    const d = this.drag;
    const tool = this.state.tool;
    if (d?.kind !== 'place' || tool.kind !== 'place') return;
    const def = this.catalog.get(tool.defId);
    if (!def) return;
    const room = this.state.room;
    const resolved = this.resolved();
    const point = def.placementType === 'wall' ? { x: p.x, y: p.y + (def.height * ENGINE.zPx) / 2 } : p;
    const spatial: SpatialDropOpts = { plane: this.state.heightAuto ? 0 : this.state.buildZ, contact: this.state.heightAuto, zSnap: this.state.zSnap };
    const target = computeDrop({ shape: roomShape(room), resolved, drawOrder: this.scene.order, def, rotation: tool.rotation, point, exclude: new Set(), spatial });
    if (!target) {
      d.target = undefined;
      this.display = undefined;
      this.renderScene();
      return;
    }
    const inst: FurnitureInstance = { instanceId: d.instId, furnitureId: def.id, variant: tool.variant, rotation: target.rotation, position: target.position };
    const cand = resolveCandidate(inst, def, target, resolved);
    const v = validatePlacement(roomShape(room), resolved, cand, new Set());
    d.target = target;
    d.valid = v.ok;
    this.showPreview(addInstances(room, [applyDrop(inst, target)]), new Set([d.instId]), v.ok, cand);
  }

  private finishPlace(touch: boolean) {
    const d = this.drag;
    const tool = this.state.tool;
    if (d?.kind !== 'place' || tool.kind !== 'place') return;
    d.pressed = false;
    if (!d.target || !d.valid) {
      this.set({ bump: this.state.bump + 1 });
      if (touch) { this.drag = undefined; this.display = undefined; this.set({ dragging: false, ghostZ: null }); }
      return;
    }
    const def = this.catalog.get(tool.defId)!;
    const inst: FurnitureInstance = applyDrop({ instanceId: d.instId, furnitureId: def.id, variant: tool.variant, rotation: d.target.rotation, position: d.target.position }, d.target);
    this.touchRecent(def.id);
    this.lastPlacedId = inst.instanceId;
    this.drag = touch ? undefined : { kind: 'place', pressed: false, valid: false, instId: newId('fi') };
    if (touch) this.state = { ...this.state, dragging: false, ghostZ: null };
    this.commit(addInstances(this.state.room, [inst]), { keepSelection: false });
    if (!touch && this.hoverPoint) this.updatePlace(this.hoverPoint);
  }

  rotatePlacing() {
    const t = this.state.tool;
    if (t.kind !== 'place') return;
    const def = this.catalog.get(t.defId);
    if (!def || def.placementType === 'wall') return;
    this.state = { ...this.state, tool: { ...t, rotation: this.nextRotation(def, t.rotation) } };
    if (this.drag?.kind === 'place' && this.lastPointer) this.updatePlace(this.lastPointer);
    else this.emit();
  }

  private showPreview(room: RoomData, ghost: Set<string>, valid: boolean, cand: ResolvedInstance) {
    const resolved = resolveRoom(room, this.catalog);
    const highlights: Highlight[] = [];
    if (cand.wall) highlights.push({ kind: 'wall', wall: cand.wall, box: cand.box, valid });
    else highlights.push({ kind: 'box', box: cand.box, valid, spatial: cand.spatial });
    this.display = { room, resolved, ghost, valid, highlights };
    this.state = { ...this.state, dragging: true, ghostZ: cand.spatial ? cand.box.z0 : null };
    this.emit();
  }

  // ------------------------------------------------------------------ paint
  private cellAt(p: Vec2, clampToRoom = false): [number, number] | undefined {
    const g = screenToGrid(p.x, p.y, 0);
    const { w, d } = this.state.room.size;
    let x = Math.floor(g.x);
    let y = Math.floor(g.y);
    if (clampToRoom) {
      x = Math.max(0, Math.min(w - 1, x));
      y = Math.max(0, Math.min(d - 1, y));
    }
    if (x < 0 || y < 0 || x >= w || y >= d) return undefined;
    return [x, y];
  }

  private allCells(): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    for (let y = 0; y < this.state.room.size.d; y++) for (let x = 0; x < this.state.room.size.w; x++) out.push([x, y]);
    return out;
  }

  private updatePaint(cell: [number, number]) {
    const d = this.drag;
    const tool = this.state.tool;
    if (d?.kind !== 'paint' || tool.kind !== 'floor') return;
    let cells: Array<[number, number]>;
    if (tool.brush === 'rect') {
      cells = [];
      const [x0, x1] = [Math.min(d.start[0], cell[0]), Math.max(d.start[0], cell[0])];
      const [y0, y1] = [Math.min(d.start[1], cell[1]), Math.max(d.start[1], cell[1])];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells.push([x, y]);
    } else {
      // interpolate so fast strokes leave no gaps
      const from = d.last ?? cell;
      const steps = Math.max(Math.abs(cell[0] - from[0]), Math.abs(cell[1] - from[1]), 1);
      for (let i = 0; i <= steps; i++) {
        const c: [number, number] = [Math.round(from[0] + ((cell[0] - from[0]) * i) / steps), Math.round(from[1] + ((cell[1] - from[1]) * i) / steps)];
        d.cells.set(c.join(','), c);
      }
      d.last = cell;
      cells = [...d.cells.values()];
    }
    const room = setFloorTiles(this.state.room, cells, tool.material);
    this.display = { room, resolved: this.resolved(), ghost: new Set(), valid: true, highlights: [{ kind: 'cells', cells, valid: true }] };
    this.renderScene();
  }

  private wallAt(p: Vec2): 'left' | 'right' | undefined {
    const room = this.state.room;
    const H = room.wallData.height;
    const hits: Array<'left' | 'right'> = [];
    if (room.wallData.right.visible) {
      const w = screenToWall(p.x, p.y, 'right');
      if (w.along >= 0 && w.along <= room.size.w && w.z >= 0 && w.z <= H) hits.push('right');
    }
    if (room.wallData.left.visible) {
      const w = screenToWall(p.x, p.y, 'left');
      if (w.along >= 0 && w.along <= room.size.d && w.z >= 0 && w.z <= H) hits.push('left');
    }
    if (hits.length > 1) return p.x >= 0 ? 'right' : 'left';
    return hits[0];
  }

  applyWallpaperBoth(material: string) {
    this.commit(setWallpaper(this.state.room, 'both', material));
  }

  // ------------------------------------------------------------------ selection actions
  selected(): ResolvedInstance | undefined {
    return this.state.selection ? this.resolved().get(this.state.selection) : undefined;
  }

  rotateSelected() {
    if (this.rotateDrag()) return;
    if (this.state.tool.kind === 'place') return this.rotatePlacing();
    if (this.state.tool.kind === 'blueprint') return this.rotateBlueprintTool();
    if (this.state.group.length) return this.transformSelection({ turns: 1 });
    const r = this.selected();
    if (!r) return;
    const room = this.state.room;
    const ids = new Set(subtreeIds(room, r.inst.instanceId));
    const without = { ...room, furnitureInstances: room.furnitureInstances.filter((i) => !ids.has(i.instanceId)) };
    const base = resolveRoom(without, this.catalog);
    const shape = roomShape(room);
    const def = r.def;
    let target: DropTarget | undefined;
    if (r.def.placementType === 'wall') {
      const other = r.wall === 'right' ? 'left' : 'right';
      if (!(other === 'left' ? room.wallData.left.visible : room.wallData.right.visible)) return this.bumpIt();
      const along = r.wall === 'right' ? r.box.x0 : r.box.y0;
      const len = other === 'right' ? room.size.w : room.size.d;
      const a = Math.min(along, Math.max(0, len - def.footprint.w));
      target = { kind: 'wall', rotation: other === 'right' ? 0 : 1, position: other === 'right' ? { x: a, y: 0, z: r.box.z0 } : { x: 0, y: a, z: r.box.z0 } };
    } else {
      const next = this.nextRotation(def, r.absRot);
      if (next === r.absRot) return this.bumpIt();
      const c = { x: (r.box.x0 + r.box.x1) / 2, y: (r.box.y0 + r.box.y1) / 2 };
      if (r.parentId) {
        const parent = base.get(r.parentId);
        const surf = parent && resolvedSurfaces(parent).find((s) => s.surfaceId === r.inst.surfaceId);
        if (surf) target = surfaceTarget(surf, def, next, c);
      } else {
        target = planeTarget(shape, def, next, { x: c.x, y: c.y }, r.box.z0);
      }
    }
    if (!target) return this.bumpIt();
    const cand = resolveCandidate(r.inst, def, target, base);
    if (!validatePlacement(shape, base, cand, ids).ok) return this.bumpIt();
    this.commit(replaceInstance(room, applyDrop(r.inst, target)));
  }

  private bumpIt() {
    this.set({ bump: this.state.bump + 1 });
  }

  setVariant(variant: string) {
    const r = this.selected();
    if (!r) return;
    this.commit(replaceInstance(this.state.room, { ...r.inst, variant }));
  }

  duplicateSelected() {
    if (this.state.group.length) return this.duplicateSelection();
    const r = this.selected();
    if (!r) return;
    const room = this.state.room;
    const copies = cloneSubtree(room, r.inst.instanceId);
    const root = copies[0];
    const spot = this.findFreeSpot(room, r, root);
    if (!spot) return this.bumpIt();
    copies[0] = applyDrop(root, spot);
    this.commit(addInstances(room, copies));
    this.select(copies[0].instanceId);
  }

  /** Searches outward from the original for the nearest valid spot. */
  private findFreeSpot(room: RoomData, orig: ResolvedInstance, inst: FurnitureInstance): DropTarget | undefined {
    const shape = roomShape(room);
    const resolved = this.resolved(room);
    const def = orig.def;
    const tryT = (t: DropTarget | undefined) => {
      if (!t) return false;
      const cand = resolveCandidate(inst, def, t, resolved);
      return validatePlacement(shape, resolved, cand, new Set()).ok;
    };
    if (orig.parentId) {
      const parent = resolved.get(orig.parentId);
      const surf = parent && resolvedSurfaces(parent).find((s) => s.surfaceId === orig.inst.surfaceId);
      if (surf) {
        const step = ENGINE.subGrid;
        for (let y = surf.rect.y0; y <= surf.rect.y1; y += step) {
          for (let x = surf.rect.x0; x <= surf.rect.x1; x += step) {
            const t = surfaceTarget(surf, def, orig.absRot, { x, y });
            if (tryT(t)) return t;
          }
        }
      }
    }
    if (def.placementType === 'wall') {
      for (const side of ['right', 'left'] as const) {
        const len = side === 'right' ? room.size.w : room.size.d;
        for (let a = 0; a + def.footprint.w <= len + 1e-6; a += 0.25) {
          const t: DropTarget = { kind: 'wall', rotation: side === 'right' ? 0 : 1, position: side === 'right' ? { x: a, y: 0, z: orig.box.z0 } : { x: 0, y: a, z: orig.box.z0 } };
          if (tryT(t)) return t;
        }
      }
      return undefined;
    }
    const c = { x: (orig.box.x0 + orig.box.x1) / 2, y: (orig.box.y0 + orig.box.y1) / 2 };
    const step = Number.isInteger(def.footprint.w) && Number.isInteger(def.footprint.d) ? 1 : 0.25;
    const rot = orig.absRot;
    const ringSearch = (z: number, from: number, to: number) => {
      for (let ring = from; ring < to; ring++) {
        for (let dy = -ring; dy <= ring; dy++) {
          for (let dx = -ring; dx <= ring; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
            const t = planeTarget(shape, def, rot, { x: c.x + dx * step, y: c.y + dy * step }, z);
            if (tryT(t)) return t;
          }
        }
      }
      return undefined;
    };
    if (!orig.spatial) return ringSearch(0, 1, 30);
    // spatial: next to it at the same height, then stacked on top, then further away
    return ringSearch(orig.box.z0, 1, 3) ?? ringSearch(orig.box.z1, 0, 1) ?? ringSearch(orig.box.z0, 3, 30);
  }

  async deleteSelected() {
    if (this.state.group.length) return this.deleteSelection();
    const r = this.selected();
    if (!r) return;
    const room = this.state.room;
    const ids = subtreeIds(room, r.inst.instanceId);
    if (ids.length > 1) {
      const ok = await this.ui.confirm({ message: `連同上方的 ${ids.length - 1} 件物品一起移除？`, ok: '一起移除', danger: true });
      if (!ok) return;
    }
    // the room as it is now (not as it was when the question was asked); gone already: nothing to do
    const now = this.state.room;
    if (!now.furnitureInstances.some((i) => i.instanceId === r.inst.instanceId)) return;
    this.commit(removeInstances(now, [r.inst.instanceId]), { keepSelection: false });
  }

  // ------------------------------------------------------------------ multi-selection (STAGE 4.4)
  /** Items hidden by the height tools: not drawn, not pickable, not box-selected. */
  hiddenIds(): Set<string> {
    return this.layerSets().locked;
  }

  private layerCache?: { room: RoomData; layer: LayerFilter | null; zSnap: number; sets: LayerSets };
  /** Height filter result: hidden (not drawn), dimmed (drawn faint), locked (hidden + dimmed: not pickable). */
  layerSets(): LayerSets {
    const layer = this.state.mode === 'edit' && !this.state.photo ? this.state.layer : null;
    if (!layer) return NO_LAYER;
    const room = this.state.room;
    const c = this.layerCache;
    if (c && c.room === room && c.layer === layer && c.zSnap === this.state.zSnap) return c.sets;
    const hidden = new Set<string>(), dimmed = new Set<string>();
    const resolved = this.resolved();
    const band = this.state.zSnap;
    for (const r of resolved.values()) {
      const z = this.levelOf(r, resolved);
      const inLayer = z >= layer.z - 1e-6 && z < layer.z + band - 1e-6;
      const id = r.inst.instanceId;
      if (layer.mode === 'above' && z > layer.z + 1e-6) hidden.add(id);
      else if (layer.mode === 'hide' && inLayer) hidden.add(id);
      else if (layer.mode === 'only' && !inLayer) dimmed.add(id);
    }
    const sets = { hidden, dimmed, locked: new Set([...hidden, ...dimmed]) };
    this.layerCache = { room, layer, zSnap: this.state.zSnap, sets };
    return sets;
  }

  /** Level of an item: the base height of its root (a cup belongs to the table's level). */
  private levelOf(r: ResolvedInstance, resolved: ResolvedMap): number {
    let cur = r;
    for (let n = 0; cur.parentId && n < 64; n++) {
      const p = resolved.get(cur.parentId);
      if (!p) break;
      cur = p;
    }
    return cur.box.z0;
  }

  /** Turns the height filter on / off or changes it; items it hides leave the selection. */
  setLayer(layer: LayerFilter | null) {
    if (layer) layer = { mode: layer.mode, z: Math.max(0, Math.min(ENGINE.maxBuildHeight, Math.round(layer.z * 1e6) / 1e6)) };
    this.cancel();
    this.state = { ...this.state, layer };
    // single-layer editing builds on that layer
    if (layer?.mode === 'only') this.state = { ...this.state, buildZ: layer.z, heightAuto: false };
    const locked = this.layerSets().locked;
    const keep = this.selectionIds().filter((id) => !locked.has(id));
    this.state = { ...this.state, selection: null, group: [] };
    this.setSelection(keep);
  }

  /** Where the height filter starts: the selected item's level, else the build height. */
  layerStart(): number {
    const r = this.selected();
    return r ? this.levelOf(r, this.resolved()) : this.state.buildZ;
  }

  /** Moves the height filter one snap step up / down. */
  stepLayer(dir: 1 | -1) {
    const l = this.state.layer;
    if (!l) return;
    if (dir < 0 && l.z <= 1e-6) return this.bumpIt();
    this.setLayer({ ...l, z: Math.max(0, this.stepZ(l.z, dir)) });
  }

  // ------------------------------------------------------------------ eyedropper (STAGE 4.4c)
  /**
   * Places more of an existing item: same definition, colour and facing. A floating spatial item
   * also sets the fixed build height to its height, so a row of plates stays at one height.
   */
  eyedrop(id: string) {
    const r = this.resolved().get(id);
    if (!r || r.missing) return this.bumpIt();
    const def = r.def;
    const rotation = def.placementType === 'wall' ? 0 : nearestRotation(def, r.absRot);
    if (isSpatial(def)) {
      const floating = !r.parentId && r.box.z0 > 1e-6;
      this.state = { ...this.state, heightAuto: !floating, buildZ: floating ? r.box.z0 : this.state.buildZ };
    }
    this.setTool({ kind: 'place', defId: def.id, variant: r.inst.variant ?? def.variants[0]?.id, rotation });
  }

  togglePick() {
    this.setTool(this.state.tool.kind === 'pick' ? { kind: 'select' } : { kind: 'pick' });
  }

  // ------------------------------------------------------------------ batch building (STAGE 4.4c)
  private arrayRun?: { ids: string[]; result?: ArrayResult };

  /** Opens the batch preview for the current selection (repeat along directions, or stairs). */
  startArray(kind: ArraySpec['kind']) {
    const ids = this.selectionIds();
    if (!ids.length) return;
    const size = selectionSize(this.state.room, this.catalog, ids);
    const spec: ArraySpec = kind === 'grid'
      ? { kind: 'grid', nx: 4, ny: 1, nz: 1, dirX: 1, dirY: 1, gap: 0, gapZ: 0 }
      : defaultStairs(size);
    this.cancel();
    this.arrayRun = { ids };
    this.setArray(spec);
  }

  /** Recomputes the preview: accepted copies drawn as ghosts, rejected ones as red boxes. */
  setArray(spec: ArraySpec) {
    const run = this.arrayRun;
    if (!run) return;
    const room = this.state.room;
    const size = selectionSize(room, this.catalog, run.ids);
    const result = buildArray(room, this.catalog, run.ids, arrayOffsets(spec, size));
    run.result = result;
    const closure = closureOf(room, run.ids);
    const src = room.furnitureInstances.filter((i) => closure.has(i.instanceId));
    const highlights: Highlight[] = result.badBoxes.map((box) => ({ kind: 'box', box, valid: false, spatial: box.z0 > 0.01 }));
    this.display = { room: result.room, resolved: resolveRoom(result.room, this.catalog), ghost: new Set(result.added), valid: true, highlights, group: [...closure] };
    const reasons: ArrayState['reasons'] = [];
    const seen = new Set<string>();
    for (const c of result.copies) {
      if (c.ok) continue;
      for (const pr of c.problems) {
        const n = c.ids.indexOf(pr.id);
        const name = (n >= 0 && this.catalog.get(src[n].furnitureId)?.name) || '家具';
        const k = `${name}|${pr.reason}`;
        if (seen.has(k)) continue;
        seen.add(k);
        reasons.push({ name, reason: pr.reason });
      }
      if (reasons.length >= 4) break;
    }
    this.set({ array: { spec, good: result.good, bad: result.bad, tooMany: result.tooMany, reasons, size: { w: size.w, d: size.d, h: size.h } } });
  }

  /**
   * Places every copy that fits as one undo step and selects the result (original + copies).
   * Copies that do not fit are never placed; when there are some, `skipBad` must be set (the UI
   * shows how many and why first).
   */
  applyArray(skipBad = false) {
    const run = this.arrayRun;
    const r = run?.result;
    if (!run || !r || !r.good || (r.bad && !skipBad)) return this.bumpIt();
    const roots = rootsOf(this.state.room, closureOf(this.state.room, run.ids)).map((i) => i.instanceId);
    const copies = r.copies.filter((c) => c.ok).flatMap((c) => c.ids);
    this.arrayRun = undefined;
    this.state = { ...this.state, array: null };
    this.commit(r.room, { keepSelection: false });
    const all = new Set([...roots, ...copies]);
    const resolved = this.resolved();
    // select the roots only (what they carry comes along with any group operation)
    this.setSelection([...all].filter((id) => { const p = resolved.get(id)?.parentId; return !p || !all.has(p); }));
  }

  /** Everything selected right now (single or multi). */
  selectionIds(): string[] {
    return this.state.group.length ? this.state.group : this.state.selection ? [this.state.selection] : [];
  }

  /** Selects exactly these items (deduplicated, existing only): 0 → none, 1 → single, 2+ → multi. */
  setSelection(ids: string[]) {
    const uniq = this.existing(this.state.room, [...new Set(ids)]);
    if (uniq.length <= 1) this.set({ selection: uniq[0] ?? null, group: [] });
    else this.set({ selection: null, group: uniq });
  }

  /** The player group an item belongs to (itself when ungrouped). */
  groupSetOf(id: string): string[] {
    const g = this.state.room.furnitureInstances.find((i) => i.instanceId === id)?.groupId;
    return g ? this.state.room.furnitureInstances.filter((i) => i.groupId === g).map((i) => i.instanceId) : [id];
  }

  /** Shift-click / box-select tap: adds or removes the item (with its player group). */
  toggleSelected(id: string) {
    const cur = this.selectionIds();
    const set = this.groupSetOf(id);
    const on = set.every((x) => cur.includes(x));
    this.setSelection(on ? cur.filter((x) => !set.includes(x)) : [...cur, ...set]);
  }

  setBoxSelect(on: boolean) {
    this.cancel();
    this.set({ boxSelect: on, tool: on ? { kind: 'select' } : this.state.tool });
  }

  setMarqueeMode(m: 'screen' | 'ground') {
    this.set({ marqueeMode: m });
  }

  /** Items inside a world-space rectangle (screen projection or floor position, see marqueeMode). */
  marqueeIds(m: Marquee, mode = this.state.marqueeMode): string[] {
    const x0 = Math.min(m.x0, m.x1), x1 = Math.max(m.x0, m.x1), y0 = Math.min(m.y0, m.y1), y1 = Math.max(m.y0, m.y1);
    const inside = (p: Vec2) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
    const hidden = this.hiddenIds();
    const out: string[] = [];
    for (const r of this.resolved().values()) {
      if (hidden.has(r.inst.instanceId)) continue;
      const b = r.box;
      if (mode === 'ground') {
        if (inside(gridToScreen((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0))) out.push(r.inst.instanceId);
        continue;
      }
      const corners = [gridToScreen(b.x0, b.y0, b.z1), gridToScreen(b.x1, b.y0, b.z0), gridToScreen(b.x0, b.y1, b.z0), gridToScreen(b.x1, b.y1, b.z0), gridToScreen(b.x1, b.y0, b.z1), gridToScreen(b.x0, b.y1, b.z1)];
      if (corners.every(inside)) out.push(r.inst.instanceId);
    }
    return out;
  }

  private updateMarquee(p: Vec2) {
    const d = this.drag;
    if (d?.kind !== 'marquee') return;
    d.cur = p;
    const m = { x0: d.start.x, y0: d.start.y, x1: p.x, y1: p.y };
    d.inside = this.marqueeIds(m);
    const base = d.additive ? this.selectionIds() : [];
    this.display = { room: this.state.room, resolved: this.resolved(), ghost: new Set(), valid: true, highlights: [], marquee: m, group: [...new Set([...base, ...d.inside])] };
    this.state = { ...this.state, dragging: true };
    this.emit();
  }

  private beginGroupMove(ids: string[], start: Vec2) {
    const room = this.state.room;
    const res = this.resolved();
    const roots = rootsOf(room, closureOf(room, ids)).map((i) => res.get(i.instanceId)).filter((r): r is ResolvedInstance => !!r);
    const whole = roots.every((r) => [r.box.x0, r.box.y0, r.box.x1, r.box.y1].every((v) => Math.abs(v - Math.round(v)) < 1e-6));
    this.drag = { kind: 'groupMove', ids, startRoom: room, start, step: whole ? 1 : ENGINE.subGrid, key: '' };
    this.state = { ...this.state, group: ids.length > 1 ? ids : this.state.group, selection: ids.length > 1 ? null : this.state.selection, dragging: true };
  }

  private updateGroupMove(p: Vec2) {
    const d = this.drag;
    if (d?.kind !== 'groupMove') return;
    const a = screenToGrid(d.start.x, d.start.y, 0);
    const b = screenToGrid(p.x, p.y, 0);
    const dx = Math.round((b.x - a.x) / d.step) * d.step;
    const dy = Math.round((b.y - a.y) / d.step) * d.step;
    const key = `${dx},${dy}`;
    if (key === d.key) return;
    d.key = key;
    const r = transformGroup(d.startRoom, this.catalog, d.ids, { dx, dy });
    d.result = r;
    this.showGroupPreview(r);
  }

  private showGroupPreview(r: GroupResult) {
    const resolved = resolveRoom(r.room, this.catalog);
    const bad = new Set(r.problems.map((x) => x.id));
    const highlights: Highlight[] = [];
    for (const i of rootsOf(r.room, r.moved)) {
      const c = resolved.get(i.instanceId);
      if (!c) continue;
      const valid = r.ok || !bad.has(i.instanceId);
      if (c.wall) highlights.push({ kind: 'wall', wall: c.wall, box: c.box, valid });
      else highlights.push({ kind: 'box', box: c.box, valid, spatial: c.spatial });
    }
    for (const id of bad) {
      const c = resolved.get(id);
      if (c && c.parentId && r.moved.has(id)) highlights.push({ kind: 'box', box: c.box, valid: false });
    }
    this.display = { room: r.room, resolved, ghost: r.moved, valid: r.ok, highlights, group: [] };
    this.state = { ...this.state, dragging: true, ghostZ: null };
    this.emit();
  }

  private finishGroupMove() {
    const d = this.drag;
    if (d?.kind !== 'groupMove') return;
    this.drag = undefined;
    this.display = undefined;
    this.state = { ...this.state, dragging: false, ghostZ: null };
    const r = d.result;
    if (!r || d.key === '0,0') return this.emit();
    if (!r.ok) {
      this.explain(r.problems);
      return this.bumpIt();
    }
    this.commit(r.room);
  }

  /** Explains why a group operation was refused (which item, why). Nothing is dropped silently. */
  private explain(problems: GroupProblem[]) {
    if (!problems.length) return;
    const room = this.state.room;
    const name = (id: string) => {
      const inst = room.furnitureInstances.find((i) => i.instanceId === id);
      return (inst && this.catalog.get(inst.furnitureId)?.name) || '家具';
    };
    const first = problems[0];
    const more = problems.length > 1 ? ` 等 ${problems.length} 件` : '';
    this.ui.toast(`${name(first.id)}${more}：${GROUP_REASON_TEXT[first.reason]}`);
  }

  /** Moves / turns / raises the whole selection as one undo step. */
  transformSelection(t: { dx?: number; dy?: number; dz?: number; turns?: number }) {
    const ids = this.selectionIds();
    if (!ids.length) return;
    const r = transformGroup(this.state.room, this.catalog, ids, t);
    if (!r.ok) {
      this.explain(r.problems);
      return this.bumpIt();
    }
    this.commit(r.room);
  }

  duplicateSelection() {
    const ids = this.selectionIds();
    if (!ids.length) return;
    const r = duplicateGroup(this.state.room, this.catalog, ids);
    if (!r) {
      this.ui.toast('附近沒有空間放下整組複本');
      return this.bumpIt();
    }
    const roots = rootsOf(r.room, new Set(r.ids)).map((i) => i.instanceId);
    this.commit(r.room, { keepSelection: false });
    this.setSelection(roots.length > 1 ? roots : r.ids.slice(0, 1));
  }

  async deleteSelection() {
    const ids = this.selectionIds();
    if (!ids.length) return;
    const room = this.state.room;
    const all = closureOf(room, ids);
    const ok = await this.ui.confirm({ message: `收回選取的 ${all.size} 件家具？`, ok: '收回', danger: true });
    if (!ok) return;
    const now = this.state.room;
    const left = [...all].filter((id) => now.furnitureInstances.some((i) => i.instanceId === id));
    if (!left.length) return;
    this.commit(removeInstances(now, left), { keepSelection: false });
  }

  /** The player group shared by every selected item, if any. */
  selectionGroupId(): string | undefined {
    const ids = this.selectionIds();
    const room = this.state.room;
    const gs = new Set(ids.map((id) => room.furnitureInstances.find((i) => i.instanceId === id)?.groupId));
    const g = gs.size === 1 ? [...gs][0] : undefined;
    return g && room.furnitureInstances.filter((i) => i.groupId === g).length === ids.length ? g : undefined;
  }

  /** Groups the selection: later a click on any member selects all of them. One undo step. */
  makeGroup() {
    const ids = new Set(this.selectionIds());
    if (ids.size < 2) return;
    const g = newId('grp');
    const room = this.state.room;
    this.commit({ ...room, furnitureInstances: room.furnitureInstances.map((i) => (ids.has(i.instanceId) ? { ...i, groupId: g } : i)) });
  }

  ungroup() {
    const room = this.state.room;
    const ids = new Set(this.selectionIds());
    const gs = new Set(room.furnitureInstances.filter((i) => ids.has(i.instanceId) && i.groupId).map((i) => i.groupId));
    if (!gs.size) return;
    this.commit({
      ...room,
      furnitureInstances: room.furnitureInstances.map((i) => {
        if (!i.groupId || !gs.has(i.groupId)) return i;
        const { groupId: _drop, ...rest } = i;
        void _drop;
        return rest;
      }),
    });
  }

  /** Adds every item of the same furniture as the selection. */
  selectSameType() {
    const room = this.state.room;
    const ids = new Set(this.selectionIds());
    const types = new Set(room.furnitureInstances.filter((i) => ids.has(i.instanceId)).map((i) => i.furnitureId));
    const hidden = this.hiddenIds();
    this.setSelection(room.furnitureInstances.filter((i) => types.has(i.furnitureId) && !hidden.has(i.instanceId)).map((i) => i.instanceId));
  }

  /** Adds every item standing at the same height as a selected one. */
  selectSameHeight() {
    const res = this.resolved();
    const zs = this.selectionIds().map((id) => res.get(id)?.box.z0).filter((z): z is number => z !== undefined);
    const hidden = this.hiddenIds();
    this.setSelection([...res.values()].filter((r) => !hidden.has(r.inst.instanceId) && zs.some((z) => Math.abs(r.box.z0 - z) < 1e-3)).map((r) => r.inst.instanceId));
  }

  /** Adds everything the selection carries. */
  selectWithChildren() {
    this.setSelection([...closureOf(this.state.room, this.selectionIds())]);
  }

  selectAll() {
    const hidden = this.hiddenIds();
    this.setSelection(this.state.room.furnitureInstances.map((i) => i.instanceId).filter((id) => !hidden.has(id)));
  }

  // ------------------------------------------------------------------ blueprints (STAGE 4.4)
  /** Blueprint being placed (the tool only carries its id). */
  blueprint?: Blueprint;

  /** Captures the current selection (with what it carries) as a blueprint (not stored here). */
  captureSelection(meta: CaptureMeta, opts: { withSupports?: boolean; detach?: boolean } = {}): CaptureResult {
    let ids = this.selectionIds();
    if (opts.withSupports) {
      const byId = new Map(this.state.room.furnitureInstances.map((i) => [i.instanceId, i]));
      const out = new Set<string>();
      for (const id of ids) for (let c: string | undefined = id, n = 0; c && n < 64; c = byId.get(c)?.parentInstanceId, n++) out.add(c);
      ids = [...out];
    }
    return captureBlueprint(this.state.room, this.catalog, ids, meta, { detach: opts.detach });
  }

  /** Starts placing a blueprint (clicking the same one again stops). */
  startBlueprint(bp: Blueprint) {
    const t = this.state.tool;
    if (t.kind === 'blueprint' && t.id === bp.id) return this.setTool({ kind: 'select' });
    this.setTool({ kind: 'blueprint', id: bp.id, turns: 0 });
    this.blueprint = bp;
    if (this.hoverPoint) this.hover(this.hoverPoint);
  }

  /** True when every root can float (free blocks): the blueprint then has its own height plane. */
  blueprintFloats(bp: Blueprint): boolean {
    return bp.items.every((i) => {
      if (i.parentKey) return true;
      const def = this.catalog.get(i.furnitureId);
      return !!def && isSpatial(def);
    });
  }

  rotateBlueprintTool() {
    const t = this.state.tool;
    const bp = this.blueprint;
    if (t.kind !== 'blueprint' || !bp) return;
    if (bp.rotations.length < 2) {
      const res = this.catalog;
      const names = [...new Set(rotationBlockers(bp, res, 1).map((k) => bp.items.find((i) => i.key === k)?.furnitureId).map((id) => (id && res.get(id)?.name) || '家具'))];
      this.ui.toast(`這個藍圖只能朝這個方向（${names.slice(0, 3).join('、')}${names.length > 3 ? '…' : ''}）`);
      return this.bumpIt();
    }
    const i = bp.rotations.indexOf(t.turns);
    this.state = { ...this.state, tool: { ...t, turns: bp.rotations[(i + 1) % bp.rotations.length] } };
    if (this.drag?.kind === 'bp') this.drag.key = '';
    const p = this.hoverPoint ?? this.lastPointer;
    if (this.drag?.kind === 'bp' && p) this.updateBlueprintPlace(p);
    else this.emit();
  }

  private bpAnchorCache?: { bp: Blueprint; turns: number; anchor: Vec3 };
  private turnedAnchor(bp: Blueprint, turns: number): Vec3 {
    const c = this.bpAnchorCache;
    if (c && c.bp === bp && c.turns === turns) return c.anchor;
    const anchor = turns ? rotateBlueprint(bp, this.catalog, turns).anchor : bp.anchor;
    this.bpAnchorCache = { bp, turns, anchor };
    return anchor;
  }

  /** Where the blueprint anchor lands for a pointer position. */
  blueprintPoint(p: Vec2): Vec3 | undefined {
    const t = this.state.tool;
    const bp = this.blueprint;
    if (t.kind !== 'blueprint' || !bp) return undefined;
    const z = this.blueprintFloats(bp) && !this.state.heightAuto ? this.state.buildZ : 0;
    const a = this.turnedAnchor(bp, t.turns);
    const g = screenToGrid(p.x, p.y, z);
    const step = blueprintStep(bp);
    const snap = (v: number) => Math.round(v / step) * step;
    const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
    return { x: r6(snap(g.x - a.x) + a.x), y: r6(snap(g.y - a.y) + a.y), z: r6(z + a.z) };
  }

  private updateBlueprintPlace(p: Vec2) {
    const d = this.drag;
    const t = this.state.tool;
    const bp = this.blueprint;
    if (d?.kind !== 'bp' || t.kind !== 'blueprint' || !bp) return;
    const at = this.blueprintPoint(p);
    if (!at) return;
    const key = `${at.x},${at.y},${at.z},${t.turns}`;
    if (key === d.key && d.result) return;
    d.key = key;
    d.at = at;
    const r = placeBlueprint(bp, this.catalog, this.state.room, at, { turns: t.turns, idOf: (k) => `bpv_${k}`, archived: (id) => this.catalog.isArchived?.(id) ?? false });
    d.result = r;
    const resolved = resolveRoom(r.room, this.catalog);
    const bad = new Set(r.problems.map((x) => x.id));
    const highlights: Highlight[] = [{ kind: 'box', box: r.bounds, valid: r.ok, spatial: r.bounds.z0 > 0.01 }];
    for (const id of bad) {
      const c = resolved.get(id);
      if (!c) continue;
      if (c.wall) highlights.push({ kind: 'wall', wall: c.wall, box: c.box, valid: false });
      else highlights.push({ kind: 'box', box: c.box, valid: false });
    }
    this.display = { room: r.room, resolved, ghost: new Set(r.ids), valid: r.ok, highlights, group: [] };
    const names: Record<string, string> = {};
    for (const x of [...r.problems.map((q) => q.id), ...r.notes.map((q) => q.id)]) names[x] = resolved.get(x)?.def.name ?? '家具';
    this.state = { ...this.state, dragging: d.pressed, ghostZ: at.z, bpPreview: { ok: r.ok, problems: r.problems, notes: r.notes, names } };
    this.emit();
  }

  private finishBlueprintPlace(touch: boolean) {
    const d = this.drag;
    const t = this.state.tool;
    const bp = this.blueprint;
    if (d?.kind !== 'bp' || t.kind !== 'blueprint' || !bp) return;
    d.pressed = false;
    const at = d.at;
    if (!at || !d.result?.ok) {
      if (d.result) this.explain(d.result.problems.map((x) => x));
      this.set({ bump: this.state.bump + 1, dragging: false });
      if (touch) { this.drag = undefined; this.display = undefined; this.set({ ghostZ: null, bpPreview: null }); }
      return;
    }
    // real ids for the committed copy (the preview used stable ones)
    const r = placeBlueprint(bp, this.catalog, this.state.room, at, { turns: t.turns });
    if (!r.ok) { this.explain(r.problems); return this.bumpIt(); }
    this.drag = touch ? undefined : { kind: 'bp', pressed: false, key: '' };
    this.state = { ...this.state, dragging: false, ghostZ: touch ? null : this.state.ghostZ, bpPreview: touch ? null : this.state.bpPreview };
    this.commit(r.room, { keepSelection: false });
    if (!touch && this.hoverPoint) this.updateBlueprintPlace(this.hoverPoint);
  }

  // ------------------------------------------------------------------ spatial height
  /** What the height controls act on right now. */
  heightTarget(): 'place' | 'selection' | null {
    if (this.state.mode !== 'edit' || this.state.photo || this.state.array) return null;
    const t = this.state.tool;
    if (t.kind === 'place') {
      const def = this.catalog.get(t.defId);
      return def && isSpatial(def) ? 'place' : null;
    }
    if (t.kind === 'select') return this.selected()?.spatial ? 'selection' : null;
    if (t.kind === 'blueprint') return this.blueprint && this.blueprintFloats(this.blueprint) ? 'place' : null;
    return null;
  }

  /** Height plane drawn in the scene while placing on a fixed height. */
  private buildPlane(): number | null {
    return this.heightTarget() === 'place' && !this.state.heightAuto ? this.state.buildZ : null;
  }

  setZSnap(step: number) {
    if (!ENGINE.zSnapOptions.includes(step)) return;
    this.set({ zSnap: step });
  }

  setHeightAuto(on: boolean) {
    this.state = { ...this.state, heightAuto: on };
    this.refreshGhost();
  }

  /** Sets the placing height (switches to a fixed height plane). */
  setBuildZ(z: number) {
    const zz = Math.max(0, Math.min(ENGINE.maxBuildHeight, Math.round(z * 1e6) / 1e6));
    this.state = { ...this.state, buildZ: zz, heightAuto: false };
    this.refreshGhost();
  }

  private refreshGhost() {
    const p = this.hoverPoint ?? this.lastPointer;
    if (this.drag?.kind === 'place' && p) this.updatePlace(p);
    else if (this.drag?.kind === 'bp' && p) { this.drag.key = ''; this.updateBlueprintPlace(p); }
    else this.emit();
  }

  /** Next height on the snap grid in direction `dir` (+1 up, -1 down). */
  private stepZ(z: number, dir: 1 | -1): number {
    const s = this.state.zSnap;
    const k = z / s;
    const next = dir > 0 ? Math.floor(k + 1e-6) + 1 : Math.ceil(k - 1e-6) - 1;
    return snapZ(next * s, s);
  }

  /** Raise (+1) or lower (-1) the placing height or the selected spatial item by one snap step. */
  nudgeHeight(dir: 1 | -1) {
    if (this.state.group.length && this.state.tool.kind === 'select') return this.transformSelection({ dz: dir * this.state.zSnap });
    const target = this.heightTarget();
    if (target === 'place') {
      const from = this.state.heightAuto ? (this.state.ghostZ ?? this.state.buildZ) : this.state.buildZ;
      const def = this.state.tool.kind === 'place' ? this.catalog.get(this.state.tool.defId) : undefined;
      const top = ENGINE.maxBuildHeight - (def?.height ?? 0);
      const z = Math.max(0, Math.min(top, this.stepZ(from, dir)));
      this.state = { ...this.state, buildZ: z, heightAuto: false };
      this.refreshGhost();
      return;
    }
    if (target !== 'selection') return;
    const r = this.selected()!;
    if (dir < 0 && r.box.z0 <= 1e-6) return this.bumpIt();
    this.moveSelectedTo(Math.max(0, this.stepZ(r.box.z0, dir)));
  }

  /** Moves the selected spatial item to height z (same x / y). Rejected moves shake the UI. */
  moveSelectedTo(z: number) {
    const r = this.selected();
    if (!r?.spatial) return;
    const room = this.state.room;
    const ids = new Set(subtreeIds(room, r.inst.instanceId));
    const without = { ...room, furnitureInstances: room.furnitureInstances.filter((i) => !ids.has(i.instanceId)) };
    const base = resolveRoom(without, this.catalog);
    const t: DropTarget = { kind: 'spatial', rotation: r.absRot, position: { x: r.box.x0, y: r.box.y0, z: Math.round(z * 1e6) / 1e6 } };
    if (t.position.z === r.box.z0) return;
    const cand = resolveCandidate(r.inst, r.def, t, base);
    if (!validatePlacement(roomShape(room), base, cand, ids).ok) return this.bumpIt();
    this.commit(replaceInstance(room, applyDrop(r.inst, t)));
  }

  // ------------------------------------------------------------------ room settings
  async resize(w: number, d: number) {
    const room = this.state.room;
    if (w === room.size.w && d === room.size.d) return;
    const next = resizeRoom(room, w, d);
    const res = resolveRoom(next, this.catalog);
    // hidden walls keep their items (they come back with the wall); only size matters here
    const shape = { ...roomShape(next), leftWall: true, rightWall: true };
    const out: string[] = [];
    for (const r of res.values()) {
      if (r.parentId) continue;
      if (!validatePlacement(shape, new Map(), r, new Set()).ok) out.push(r.inst.instanceId);
    }
    if (out.length) {
      // never silently: the user sees how many, can keep a snapshot, and Undo brings them back
      const message = `有 ${out.length} 件家具（連同上面的物品）會超出新的範圍並收起。可以用復原或快照找回。`;
      const choice = this.ui.choose
        ? await this.ui.choose({ message, options: [{ id: 'snap', text: '先建立快照，再調整', tone: 'accent' }, { id: 'go', text: '收起並調整', tone: 'danger' }] })
        : ((await this.ui.confirm({ message, ok: '收起並調整', danger: true })) ? 'go' : null);
      if (!choice) return;
      if (choice === 'snap' && !(await this.createSnapshot(room.id, `調整為 ${w}×${d} 前`, true))) return;
    }
    this.commit(removeInstances(next, out));
    this.fitView();
  }

  setWallVisible(side: 'left' | 'right', visible: boolean) {
    this.commit(setWallVisible(this.state.room, side, visible));
  }

  setBackground(color: string) {
    this.commit({ ...this.state.room, environmentSettings: { ...this.state.room.environmentSettings, background: color } });
  }

  setExterior(id?: string) {
    if (id && !exteriorById(id)) return;
    if (id === this.state.room.environmentSettings.exterior) return;
    this.cancel();
    const environmentSettings = { ...this.state.room.environmentSettings };
    if (id) environmentSettings.exterior = id;
    else delete environmentSettings.exterior;
    this.commit({ ...this.state.room, environmentSettings });
    this.fitView();
  }

  rename(name: string) {
    const n = name.trim().slice(0, 40);
    if (!n || n === this.state.room.name) return;
    this.commit({ ...this.state.room, name: n });
  }

  /** Switch to another room (saves the current one first). */
  async openRoom(id: string) {
    if (id === this.state.room.id) return;
    await this.saveNow();
    const room = await roomsRepo.get(id);
    if (!room || room.snapshot) return;
    this.loadRoom(room);
    await this.markOpened();
  }

  loadRoom(room: RoomData) {
    this.cancel();
    this.history.clear();
    this.resolvedCache = undefined;
    this.savedCamera = room.camera;
    this.set({ room, selection: null, group: [], stack: [], tool: { kind: 'select' }, canUndo: false, canRedo: false, save: 'saved' });
    this.restoreView();
    void prefs.setLastRoom(room.id);
    // the previous room's textures are no longer drawn (after this room's first draw)
    setTimeout(() => this.scene.releaseUnused(), 0);
  }

  /** Records that the open room was used now (MY WORLD "recently used"). */
  async markOpened() {
    if (this.state.sandbox) return;
    this.set({ room: { ...this.state.room, lastOpenedAt: Date.now() } });
    await this.saveNow();
  }

  async createRoom(name: string, w: number, d: number, opts: { floor?: string; wallpaper?: string; categoryId?: string } = {}) {
    const room = createRoom(name, w, d, {
      ...(opts.floor ? { floorData: { tiles: new Array(w * d).fill(opts.floor) } } : {}),
      ...(opts.wallpaper ? { wallData: { left: { wallpaper: opts.wallpaper, visible: true }, right: { wallpaper: opts.wallpaper, visible: true }, height: ENGINE.wallHeight } } : {}),
    });
    if (opts.categoryId) room.categoryId = opts.categoryId;
    await roomsRepo.put(room);
    await this.saveNow();
    this.loadRoom(room);
    await this.markOpened();
    await this.refreshRooms();
  }

  /** New room from a built-in example (always fresh ids, so the same example can be added twice). */
  async createFromTemplate(template: RoomData, templateId: string) {
    const room = cloneRoom(template, { name: template.name, origin: { kind: 'template', from: templateId, name: template.name, at: Date.now() } });
    delete room.thumbnail;
    await roomsRepo.put(room);
    await this.refreshRooms();
    return room;
  }

  /** Full copy with new room and instance ids (parent links remapped). Works for snapshots too. */
  async duplicateRoom(id: string, name?: string): Promise<RoomData | undefined> {
    if (id === this.state.room.id) await this.saveNow();
    const src = id === this.state.room.id ? this.state.room : await roomsRepo.get(id);
    if (!src) return undefined;
    const origin: RoomOrigin = src.snapshot
      ? { kind: 'snapshot', from: src.snapshot.of, name: src.name, at: Date.now() }
      : { kind: 'duplicate', from: src.id, name: src.name, at: Date.now() };
    const copy = cloneRoom(src, { name: (name ?? `${src.name} 2`).slice(0, 40), origin });
    delete copy.favorite;
    delete copy.archived;
    await roomsRepo.put(copy);
    // the automatic preview of the source is a fine first cover until the copy is opened
    const thumb = src.snapshot ? null : await kvGet<string | null>(`thumb:${src.id}`, null);
    if (thumb && !copy.thumbnail) await kvSet(`thumb:${copy.id}`, thumb);
    await this.refreshRooms();
    return copy;
  }

  /** Favourite / category / tags / archive. Not undoable, never changes the layout or updatedAt. */
  async updateRoomMeta(id: string, patch: RoomMetaPatch) {
    const apply = (r: RoomData): RoomData => {
      const out = { ...r, ...patch } as unknown as Record<string, unknown>;
      for (const [k, v] of Object.entries(patch)) if (v === undefined || v === false || v === '' || (Array.isArray(v) && !v.length)) delete out[k];
      return out as unknown as RoomData;
    };
    if (id === this.state.room.id && !this.state.sandbox) {
      this.set({ room: apply(this.state.room) });
      await this.saveNow();
    } else {
      const r = await roomsRepo.get(id);
      if (!r || r.snapshot) return;
      await roomsRepo.put(apply(r));
    }
    await this.refreshRooms();
  }

  // ------------------------------------------------------------------ snapshots
  /**
   * Saves a copy of a room's current state (same instance ids, so restoring is exact).
   * Manual snapshots are capped; automatic ones (before a restore / resize) are not.
   */
  async createSnapshot(roomId: string, label?: string, auto = false): Promise<RoomData | undefined> {
    if (roomId === this.state.room.id) await this.saveNow();
    const src = roomId === this.state.room.id ? this.state.room : await roomsRepo.get(roomId);
    if (!src || src.snapshot) return undefined;
    if (!auto && (await roomsRepo.snapshots(roomId)).length >= MAX_SNAPSHOTS) {
      this.ui.toast(`每個房間最多 ${MAX_SNAPSHOTS} 個快照，請先刪除舊的快照`);
      return undefined;
    }
    const now = Date.now();
    const snap: RoomData = { ...JSON.parse(JSON.stringify(src)), id: newId('snap'), snapshot: { of: roomId, at: now, ...(label ? { label: label.slice(0, 40) } : {}) } };
    for (const k of ['favorite', 'archived', 'camera', 'lastOpenedAt'] as const) delete snap[k];
    await roomsRepo.put(snap);
    await this.refreshRooms();
    return snap;
  }

  /**
   * Puts a snapshot's layout back into its room. The current state is snapshotted first, and
   * for the open room the restore is one undo step. Room identity and metadata stay.
   */
  async restoreSnapshot(snapId: string): Promise<boolean> {
    const snap = await roomsRepo.get(snapId);
    if (!snap?.snapshot) return false;
    const roomId = snap.snapshot.of;
    const open = roomId === this.state.room.id && !this.state.sandbox;
    const cur = open ? this.state.room : await roomsRepo.get(roomId);
    if (!cur) return false;
    if (!(await this.createSnapshot(roomId, '還原快照前', true))) return false;
    const base = open ? this.state.room : cur;
    const restored: RoomData = {
      ...base,
      size: snap.size, floorData: snap.floorData, wallData: snap.wallData, furnitureInstances: snap.furnitureInstances,
      environmentSettings: snap.environmentSettings, updatedAt: Date.now(),
    };
    if (snap.functionState) restored.functionState = snap.functionState;
    else delete restored.functionState;
    if (open) {
      this.cancel();
      this.commit(restored, { keepSelection: false });
      await this.saveNow();
      this.fitView();
    } else {
      await roomsRepo.put(restored);
    }
    await this.refreshRooms();
    return true;
  }

  async deleteSnapshot(snapId: string) {
    const snap = await roomsRepo.get(snapId);
    if (!snap?.snapshot) return;
    await roomsRepo.delete(snapId);
    await this.refreshRooms();
  }

  async renameSnapshot(snapId: string, label: string) {
    const snap = await roomsRepo.get(snapId);
    if (!snap?.snapshot) return;
    const l = label.trim().slice(0, 40);
    const next = { ...snap.snapshot };
    if (l) next.label = l;
    else delete next.label;
    await roomsRepo.put({ ...snap, snapshot: next });
  }

  async renameRoom(id: string, name: string) {
    const n = name.trim().slice(0, 40);
    if (!n) return;
    if (id === this.state.room.id) {
      // the open room: undoable rename, then save so the room list shows it right away
      this.rename(n);
      await this.saveNow();
      await this.refreshRooms();
      return;
    }
    const r = await roomsRepo.get(id);
    if (!r) return;
    await roomsRepo.put({ ...r, name: n, updatedAt: Date.now() });
    await this.refreshRooms();
  }

  /** Deletes a room together with its snapshots. */
  async deleteRoom(id: string) {
    const list = await roomsRepo.list();
    if (list.length <= 1) return this.ui.toast('至少需要保留一個房間');
    for (const sn of await roomsRepo.snapshots(id)) await roomsRepo.delete(sn.id);
    await roomsRepo.delete(id);
    if (id === this.state.room.id) {
      const next = list.find((r) => r.id !== id)!;
      const room = await roomsRepo.get(next.id);
      if (room) this.loadRoom(room);
    }
    await this.refreshRooms();
  }

  async importRoom(room: RoomData) {
    const existing = await roomsRepo.get(room.id);
    const now = Date.now();
    // never overwrite silently: imported rooms always become new rooms
    const base: RoomData = existing ? cloneRoom(room, { name: room.name }) : { ...room };
    delete base.snapshot;
    const fresh: RoomData = { ...base, origin: room.origin ?? { kind: 'import', name: room.name, at: now } };
    await roomsRepo.put(fresh);
    await this.refreshRooms();
    return fresh;
  }

  async setCover(assetId: string) {
    if (this.state.sandbox) return;
    this.commit({ ...this.state.room, thumbnail: assetId });
    await this.saveNow();
  }

  /** Back to the automatic cover (the custom image asset is kept; cleanup handles orphans). */
  async clearCover(id: string) {
    if (id === this.state.room.id && !this.state.sandbox) {
      if (!this.state.room.thumbnail) return;
      const next = { ...this.state.room };
      delete next.thumbnail;
      this.commit(next);
      await this.saveNow();
    } else {
      const r = await roomsRepo.get(id);
      if (!r?.thumbnail) return;
      delete r.thumbnail;
      await roomsRepo.put(r);
      await this.refreshRooms();
    }
  }

  // ------------------------------------------------------------------ lab test room
  private sandboxPrev?: { room: RoomData; history: History };
  /** Set by the lab while a test room is shown (scene switching, back to the lab). */
  sandboxControl?: {
    scenes: Array<{ id: string; name: string }>;
    switchTo(id: string): void;
    back(): void;
    /** Label of the back button (default: back to the lab). */
    backLabel?: string;
    /** Extra actions (blueprint editing: save as a new version / blueprint). */
    actions?: Array<{ icon: string; label: string; run(): void; tone?: 'accent' }>;
  };

  /**
   * Shows a throwaway room built by the lab. The real room is saved first and restored by
   * exitSandbox(); nothing done in the sandbox reaches IndexedDB (saveNow is a no-op).
   * `overlay` lets the room use definitions that are not published yet.
   */
  async enterSandbox(room: RoomData, overlay: FurnitureDefinition[], scene: string) {
    this.cancel();
    if (!this.sandboxPrev) {
      await this.saveNow();
      this.sandboxPrev = { room: this.state.room, history: this.history };
    }
    this.catalog.setOverlay(overlay);
    this.history = new History();
    this.display = undefined;
    this.resolvedCache = undefined;
    this.set({ room, sandbox: { scene }, selection: null, group: [], stack: [], tool: { kind: 'select' }, canUndo: false, canRedo: false, save: 'saved', photo: false, mode: 'edit' });
    this.fitView();
  }

  exitSandbox() {
    const prev = this.sandboxPrev;
    if (!prev) return;
    this.cancel();
    this.sandboxPrev = undefined;
    this.catalog.setOverlay([]);
    this.history = prev.history;
    this.display = undefined;
    this.resolvedCache = undefined;
    this.set({ room: prev.room, sandbox: null, selection: null, group: [], stack: [], tool: { kind: 'select' }, canUndo: this.history.canUndo, canRedo: this.history.canRedo, save: 'saved', photo: false });
    this.fitView();
  }

  /** Re-render when textures or definitions change. */
  refresh() {
    this.resolvedCache = undefined;
    this.emit();
  }
}
