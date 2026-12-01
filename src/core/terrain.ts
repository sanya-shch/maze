import type { Level, LevelData } from "./level";
import { GRASS_TILE, WATER_TILE } from "./tileset";
import type { Point } from "./types";

/**
 * Ground autotiling. A map only really has two kinds of ground: water and
 * grass. The shore tiles in between are derived from the water around a tile,
 * so the editor can paint plain water / grass and the coast always looks right.
 * Cells outside the map count as water (the map is an island).
 */

// Which neighbours of a land tile are water (orthogonal ones, as a bit mask).
const N = 1;
const E = 2;
const S = 4;
const W = 8;

// Tile ids in the forest tileset. Edge tiles show water on one side, outer
// corners on two adjacent sides; inner corners show water on one diagonal only.
const EDGE_TILES: ReadonlyMap<number, number> = new Map([
  [N, 15],
  [E, 7],
  [S, 1],
  [W, 9],
  [N | W, 3],
  [N | E, 4],
  [S | W, 10],
  [S | E, 11],
]);
const INNER_CORNER_TILES = [
  { dx: 1, dy: 1, tile: 0 }, // water to the south-east
  { dx: -1, dy: 1, tile: 2 }, // south-west
  { dx: 1, dy: -1, tile: 14 }, // north-east
  { dx: -1, dy: -1, tile: 16 }, // north-west
] as const;

// Used to settle land that is squeezed between water on opposite sides (no art exists for it).
const FALLBACK_ORDER = [N | W, N | E, S | W, S | E, N, S, W, E] as const;

export type TerrainKind = "water" | "grass";

export type WaterTest = (x: number, y: number) => boolean;

export function isWaterTile(id: number): boolean {
  return id === WATER_TILE;
}

export function waterTestFor(data: Pick<LevelData, "width" | "height" | "ground">): WaterTest {
  return (x, y) =>
    x < 0 ||
    y < 0 ||
    x >= data.width ||
    y >= data.height ||
    isWaterTile(data.ground[y]?.[x] ?? WATER_TILE);
}

function waterSides(isWater: WaterTest, x: number, y: number): number {
  return (
    (isWater(x, y - 1) ? N : 0) |
    (isWater(x + 1, y) ? E : 0) |
    (isWater(x, y + 1) ? S : 0) |
    (isWater(x - 1, y) ? W : 0)
  );
}

// Land squeezed between water on opposite sides, or surrounded on 3-4 sides: the tileset has no art for it.
function hasNoShoreArt(sides: number): boolean {
  return sides !== 0 && !EDGE_TILES.has(sides);
}

/** Ground tile for (x, y): water stays water, land gets the shore tile that matches its surroundings. */
export function groundTileAt(isWater: WaterTest, x: number, y: number): number {
  if (isWater(x, y)) return WATER_TILE;
  const sides = waterSides(isWater, x, y);

  if (sides === 0) {
    const corner = INNER_CORNER_TILES.find(({ dx, dy }) => isWater(x + dx, y + dy));
    return corner?.tile ?? GRASS_TILE;
  }
  const exact = EDGE_TILES.get(sides);
  if (exact !== undefined) return exact;

  const fallback = FALLBACK_ORDER.find((mask) => (sides & mask) === mask);
  return (fallback === undefined ? undefined : EDGE_TILES.get(fallback)) ?? GRASS_TILE;
}

/**
 * Recomputes the shore tiles of the 3x3 block around (x, y) after that tile
 * changed. Edits `data.ground` in place.
 */
export function reshoreAround(data: LevelData, x: number, y: number): void {
  const isWater = waterTestFor(data);
  for (let ty = y - 1; ty <= y + 1; ty++) {
    for (let tx = x - 1; tx <= x + 1; tx++) {
      const row = data.ground[ty];
      if (row === undefined || tx < 0 || tx >= data.width) continue;
      row[tx] = groundTileAt(isWater, tx, ty);
    }
  }
}

// Land tiles the shore art cannot draw properly (a 1-tile-wide strip or tip of land).
export function findNarrowLand(level: Level): Point[] {
  const isWater: WaterTest = (x, y) => !level.inBounds(x, y) || isWaterTile(level.groundAt(x, y));
  const result: Point[] = [];
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (!isWater(x, y) && hasNoShoreArt(waterSides(isWater, x, y))) result.push({ x, y });
    }
  }
  return result;
}
