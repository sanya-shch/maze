/**
 * Semantic object layer. Levels store *what* is on a tile, not *which sprite*:
 * the sprite is chosen at render time (see `autotile.ts`), so a tree is always
 * drawn correctly no matter how tall it is.
 */
export const ObjectKind = {
  None: 0,
  TreeA: 1,
  TreeB: 2,
  Rock: 3,
  Bush: 4,
  Pebble: 5,
  Shrub: 6,
  Log: 7,
} as const;
export type ObjectKind = (typeof ObjectKind)[keyof typeof ObjectKind];

export const OBJECT_KIND_COUNT = 8;

export function isTree(kind: number): boolean {
  return kind === ObjectKind.TreeA || kind === ObjectKind.TreeB;
}

// Every object is an obstacle; only `None` can be walked on.
export function isBlockingObject(kind: number): boolean {
  return kind !== ObjectKind.None;
}
