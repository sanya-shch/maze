/**
 * Tileset description. A tile id is `column + row * TILESET_COLUMNS`
 * (the sprite sheet is read left-to-right, top-to-bottom). `-1` means "empty".
 */
export const EMPTY_TILE = -1;
export const TILE_SOURCE_SIZE = 96;
export const TILESET_COLUMNS = 7;
export const TILESET_ROWS = 4;
export const TILESET_TILE_COUNT = TILESET_COLUMNS * TILESET_ROWS;

// Plain ground tiles. Shore tiles (the other ground ids) are derived from them, see `terrain.ts`.
export const WATER_TILE = 8;
export const GRASS_TILE = 17;

// Ground tiles the player cannot cross: water.
export const BLOCKING_GROUND: ReadonlySet<number> = new Set([WATER_TILE]);

export function tileSourceRect(id: number): { sx: number; sy: number } {
  return {
    sx: (id % TILESET_COLUMNS) * TILE_SOURCE_SIZE,
    sy: Math.floor(id / TILESET_COLUMNS) * TILE_SOURCE_SIZE,
  };
}
