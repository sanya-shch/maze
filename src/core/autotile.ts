import type { Level } from "./level";
import { ObjectKind, isTree } from "./objects";

// Tile ids in the forest tileset for each tree variant.
const TREE_TILES = {
  [ObjectKind.TreeA]: { top: 5, trunk: 12, middle: 19 },
  [ObjectKind.TreeB]: { top: 6, trunk: 13, middle: 20 },
} as const;

const SIMPLE_TILES: Readonly<Record<number, number>> = {
  [ObjectKind.Rock]: 21,
  [ObjectKind.Bush]: 22,
  [ObjectKind.Pebble]: 23,
  [ObjectKind.Shrub]: 24,
  [ObjectKind.Log]: 25,
};

/**
 * Sprite for the object on tile (x, y), or `null` if the tile is empty.
 *
 * Trees are vertical stacks: the first cell is the crown, the last one the
 * trunk and everything in between is the body. The variant of the whole stack
 * follows its bottom cell so a stack never mixes two kinds of tree.
 * A one-cell "stack" (only possible in hand-made maps) is drawn as a trunk.
 */
export function objectTile(level: Level, x: number, y: number): number | null {
  const kind = level.objectAt(x, y);
  if (kind === ObjectKind.None) return null;

  if (!isTree(kind)) return SIMPLE_TILES[kind] ?? null;

  const hasTreeAbove = isTree(level.objectAt(x, y - 1));
  const hasTreeBelow = isTree(level.objectAt(x, y + 1));

  let bottom = y;
  while (isTree(level.objectAt(x, bottom + 1))) bottom++;
  const variant = level.objectAt(x, bottom) as 1 | 2;
  const tiles = TREE_TILES[variant];

  if (hasTreeBelow) return hasTreeAbove ? tiles.middle : tiles.top;
  return tiles.trunk;
}
