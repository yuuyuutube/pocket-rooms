import type { FurnitureDefinition } from '../../../model/types';
import { registerModel } from '../../../art/models';
import * as seating from './seating';
import * as tables from './tables';
import * as storage from './storage';
import * as living from './living';
import * as plants from './plants';
import * as food from './food';
import * as small from './small';
import * as wall from './wall';

registerModel('missing', wall.missingModel);

const pick = (m: Record<string, unknown>) =>
  Object.values(m).filter((v): v is FurnitureDefinition => !!v && typeof v === 'object' && 'footprint' in (v as object));

/** MY FIRST ROOM: the starter series, in inventory order. */
export const MY_FIRST_ROOM: FurnitureDefinition[] = [
  ...pick(seating),
  ...pick(tables),
  ...pick(storage),
  ...pick(living),
  ...pick(plants),
  ...pick(food),
  ...pick(small),
  ...pick(wall),
];
