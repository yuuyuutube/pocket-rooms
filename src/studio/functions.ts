/**
 * Functional furniture: STAGE 5.2 reservation (no functions run in STAGE 3).
 *
 * Definitions only *name* trusted built-in functions and pass plain values
 * (`FurnitureDefinition.functions`, validated by furnitureSchema). The future Function
 * Registry implements this interface; until one is registered, a tap in view mode on such
 * furniture does nothing, and imported JSON / SVG / packs can never supply code.
 *
 * Mode separation: in edit mode a tap selects furniture; only view mode activates functions.
 * World management (background music, weather…) must always keep a normal UI entry as well,
 * so removing a piece of furniture never locks the player out of a setting.
 */
import type { FurnitureDefinition, FurnitureFunctionBinding, FurnitureInstance } from '../model/types';

export interface FunctionHost {
  /** View mode tap on placed furniture whose definition declares functions. */
  activate(inst: FurnitureInstance, def: FurnitureDefinition, bindings: FurnitureFunctionBinding[]): void;
}
