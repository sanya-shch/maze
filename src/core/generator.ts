import { type Level, type LevelData, parseLevel } from "./level";
import { ObjectKind } from "./objects";
import { shortestPath } from "./pathfinding";
import { type Rng, createRng } from "./rng";

export const DIFFICULTIES = {
  easy: { label: "Easy", cells: 9, braid: 0.15 },
  normal: { label: "Normal", cells: 15, braid: 0.06 },
  hard: { label: "Hard", cells: 21, braid: 0 },
} as const;

export type Difficulty = keyof typeof DIFFICULTIES;
export const DIFFICULTY_ORDER: readonly Difficulty[] = ["easy", "normal", "hard"];

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === "string" && Object.hasOwn(DIFFICULTIES, value);
}

const SEED_PATTERN = /^[a-z0-9]{1,16}$/i;

// Returns a safe seed or `null`. Seeds can come from the URL, so they are validated.
export function normalizeSeed(input: string | null | undefined): string | null {
  return input && SEED_PATTERN.test(input) ? input.toLowerCase() : null;
}

export function randomSeed(): string {
  const [a = 0, b = 0] = crypto.getRandomValues(new Uint32Array(2));
  return (a.toString(36) + b.toString(36)).slice(0, 8);
}

// Ground tile ids in the forest tileset.
const WATER = 8;
const GRASS = 17;

/**
 * Island in the water with a shore ring and a small peninsula in the middle of
 * the top and bottom edges (where the maze starts and ends). With `size` 27 it
 * reproduces the hand-made level 1 exactly (covered by a test).
 */
export function buildForestGround(width: number, height: number, centerX: number): number[][] {
  const g = Array.from({ length: height }, () => Array<number>(width).fill(WATER));
  const set = (x: number, y: number, id: number): void => {
    (g[y] as number[])[x] = id;
  };

  for (let y = 1; y <= height - 2; y++) {
    for (let x = 1; x <= width - 2; x++) set(x, y, GRASS);
  }
  for (let x = 2; x <= width - 3; x++) {
    set(x, 1, 15);
    set(x, height - 2, 1);
  }
  for (let y = 2; y <= height - 3; y++) {
    set(1, y, 9);
    set(width - 2, y, 7);
  }
  set(1, 1, 3);
  set(width - 2, 1, 4);
  set(1, height - 2, 10);
  set(width - 2, height - 2, 11);

  // top peninsula (finish)
  set(centerX - 1, 0, 3);
  set(centerX, 0, 15);
  set(centerX + 1, 0, 4);
  set(centerX - 1, 1, 16);
  set(centerX, 1, GRASS);
  set(centerX + 1, 1, 14);
  // bottom peninsula (start)
  set(centerX - 1, height - 2, 2);
  set(centerX, height - 2, GRASS);
  set(centerX + 1, height - 2, 0);
  set(centerX - 1, height - 1, 10);
  set(centerX, height - 1, 1);
  set(centerX + 1, height - 1, 11);
  return g;
}

const SIMPLE_OBJECTS = [
  { kind: ObjectKind.Rock, weight: 2 },
  { kind: ObjectKind.Bush, weight: 4 },
  { kind: ObjectKind.Pebble, weight: 2 },
  { kind: ObjectKind.Shrub, weight: 3 },
  { kind: ObjectKind.Log, weight: 1 },
] as const;
const SIMPLE_WEIGHT_TOTAL = SIMPLE_OBJECTS.reduce((sum, o) => sum + o.weight, 0);

function pickSimpleObject(rng: Rng): number {
  let roll = rng.int(SIMPLE_WEIGHT_TOTAL);
  for (const { kind, weight } of SIMPLE_OBJECTS) {
    if (roll < weight) return kind;
    roll -= weight;
  }
  return ObjectKind.Bush;
}

// Share of vertical wall segments that become trees (the rest are rocks, bushes, logs...).
const TREE_CHANCE = 0.6;

interface Layout {
  width: number;
  height: number;
  // open[y][x]: true for walkable maze tiles.
  open: boolean[][];
  // Decorative blockers that must never be needed to walk through the maze.
  fixed: Map<number, number>;
}

/**
 * Carves a maze on the classic lattice: cells sit on odd coordinates, walls on
 * the tiles between them. Recursive backtracker => a "perfect" maze (exactly one
 * route between any two cells); `braid` then knocks out some extra walls to add loops.
 */
function carveMaze(cells: number, braid: number, rng: Rng): Layout {
  const size = cells * 2 + 1;
  const open = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const visited = new Uint8Array(cells * cells);
  const stack: Array<[number, number]> = [[rng.int(cells), rng.int(cells)]];
  visited[(stack[0] as [number, number])[1] * cells + (stack[0] as [number, number])[0]] = 1;
  (open[(stack[0] as [number, number])[1] * 2 + 1] as boolean[])[
    (stack[0] as [number, number])[0] * 2 + 1
  ] = true;

  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1] as [number, number];
    const options = DIRS.filter(([dx, dy]) => {
      const nx = cx + dx;
      const ny = cy + dy;
      return nx >= 0 && ny >= 0 && nx < cells && ny < cells && !visited[ny * cells + nx];
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const [dx, dy] = rng.pick(options);
    const nx = cx + dx;
    const ny = cy + dy;
    visited[ny * cells + nx] = 1;
    (open[cy * 2 + 1 + dy] as boolean[])[cx * 2 + 1 + dx] = true; // the wall between
    (open[ny * 2 + 1] as boolean[])[nx * 2 + 1] = true;
    stack.push([nx, ny]);
  }

  if (braid > 0) {
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const isWallBetweenCells = x % 2 !== y % 2;
        const row = open[y] as boolean[];
        if (isWallBetweenCells && !row[x] && rng.chance(braid)) row[x] = true;
      }
    }
  }
  return { width: size, height: size, open, fixed: new Map() };
}

/**
 * Opens a plaza (3x2 cells) at the start and at the finish and dresses it with
 * pillars, plus a small gate on each peninsula. Only wall *posts* (even, even
 * tiles) are used as decoration, so no maze route can be blocked by them.
 */
function addClearings(layout: Layout, centerX: number): void {
  const { width, height, open, fixed } = layout;
  const carve = (y0: number, y1: number): void => {
    for (let y = y0; y <= y1; y++) {
      for (let x = centerX - 2; x <= centerX + 2; x++) {
        if (!(x % 2 === 0 && y % 2 === 0)) (open[y] as boolean[])[x] = true;
      }
    }
  };
  const put = (x: number, y: number, kind: number): void => {
    fixed.set(y * width + x, kind);
  };

  carve(height - 4, height - 2); // start plaza
  put(centerX - 1, height - 3, ObjectKind.Log);
  put(centerX + 1, height - 3, ObjectKind.Shrub);
  put(centerX - 1, height - 1, ObjectKind.Pebble);
  put(centerX + 1, height - 1, ObjectKind.Pebble);

  carve(1, 3); // finish plaza
  put(centerX - 1, 2, ObjectKind.Rock);
  put(centerX + 1, 2, ObjectKind.Rock);
  put(centerX - 1, 0, ObjectKind.Shrub);
  put(centerX + 1, 0, ObjectKind.Shrub);
}

/**
 * Turns the wall layout into objects. Vertical wall runs become tree stacks
 * (2-5 tiles tall, so autotiling always has a crown and a trunk); everything
 * else becomes a random rock / bush / log.
 */
function dressWalls(layout: Layout, rng: Rng): number[][] {
  const { width, height, open, fixed } = layout;
  const objects = Array.from({ length: height }, () => Array<number>(width).fill(ObjectKind.None));
  const isWall = (x: number, y: number): boolean =>
    x >= 1 &&
    y >= 1 &&
    x <= width - 2 &&
    y <= height - 2 &&
    !(open[y] as boolean[])[x] &&
    !fixed.has(y * width + x);

  for (const [index, kind] of fixed) {
    (objects[Math.floor(index / width)] as number[])[index % width] = kind;
  }

  for (let x = 1; x <= width - 2; x++) {
    let y = 1;
    while (y <= height - 2) {
      if (!isWall(x, y)) {
        y++;
        continue;
      }
      let end = y;
      while (isWall(x, end + 1)) end++;

      let cursor = y;
      while (end - cursor + 1 >= 2) {
        let length = Math.min(end - cursor + 1, 2 + rng.int(4));
        if (end - cursor + 1 - length === 1) length++; // never leave a lone tile behind
        if (rng.chance(TREE_CHANCE)) {
          const kind = rng.chance(0.5) ? ObjectKind.TreeA : ObjectKind.TreeB;
          for (let k = cursor; k < cursor + length; k++) (objects[k] as number[])[x] = kind;
        }
        cursor += length;
      }
      y = end + 1;
    }
  }

  for (let y = 1; y <= height - 2; y++) {
    for (let x = 1; x <= width - 2; x++) {
      const row = objects[y] as number[];
      if (isWall(x, y) && row[x] === ObjectKind.None) row[x] = pickSimpleObject(rng);
    }
  }
  return objects;
}

function buildAttempt(seed: string, difficulty: Difficulty, rng: Rng): LevelData {
  const preset = DIFFICULTIES[difficulty];
  const layout = carveMaze(preset.cells, preset.braid, rng);
  const centerX = preset.cells; // middle cell column (cells is odd)
  addClearings(layout, centerX);

  return {
    version: 2,
    id: `gen-${difficulty[0]}-${seed}`,
    name: `${preset.label} maze`,
    tileset: "forest",
    width: layout.width,
    height: layout.height,
    start: { x: centerX, y: layout.height - 2 },
    finish: { x: centerX, y: 0 },
    ground: buildForestGround(layout.width, layout.height, centerX),
    objects: dressWalls(layout, rng),
  };
}

const MAX_ATTEMPTS = 24;
// A route shorter than this (in tiles per map width) feels like a straight walk.
const MIN_ROUTE_PER_WIDTH = 2;

/**
 * Generates a solvable level from a seed. Several layouts are tried and the
 * first one with a long enough route is used, so levels are never trivial.
 */
export function generateLevel(seed: string, difficulty: Difficulty): Level {
  const rng = createRng(`${seed}:${difficulty}`);
  let best: Level | null = null;
  let bestLength = -1;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const level = parseLevel(buildAttempt(seed, difficulty, rng));
    const length = level.finish ? (shortestPath(level, level.start, level.finish) ?? -1) : -1;
    if (length >= level.width * MIN_ROUTE_PER_WIDTH) return level;
    if (length > bestLength) {
      best = level;
      bestLength = length;
    }
  }
  return best as Level;
}
