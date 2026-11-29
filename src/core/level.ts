import type { Point } from "./types";
import { BLOCKING_GROUND, EMPTY_TILE, TILESET_TILE_COUNT } from "./tileset";
import { OBJECT_KIND_COUNT, ObjectKind, isBlockingObject } from "./objects";

export interface LevelData {
  version: 2;
  id: string;
  name: string;
  tileset: string;
  width: number;
  height: number;
  start: Point;
  finish: Point | null;
  // Row-major: `ground[y][x]`.
  // Ground tile ids (tileset indices).
  ground: number[][];
  // Semantic `ObjectKind` values, not tile ids.
  objects: number[][];
}

const MAX_SIZE = 256;

export class LevelValidationError extends Error {
  constructor(message: string) {
    super(`Invalid level: ${message}`);
    this.name = "LevelValidationError";
  }
}

export class Level {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly start: Point;
  readonly finish: Point | null;
  private readonly data: LevelData;
  private readonly blocked: Uint8Array;

  constructor(data: LevelData) {
    this.data = data;
    this.id = data.id;
    this.name = data.name;
    this.width = data.width;
    this.height = data.height;
    this.start = data.start;
    this.finish = data.finish;
    this.blocked = new Uint8Array(this.width * this.height);

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const isBlocked =
          isBlockingObject(this.objectAt(x, y)) || BLOCKING_GROUND.has(this.groundAt(x, y));
        this.blocked[y * this.width + x] = isBlocked ? 1 : 0;
      }
    }
  }

  // A deep copy of the underlying data, safe to edit.
  toData(): LevelData {
    return structuredClone(this.data);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  // Out-of-bounds cells are treated as walls.
  isBlocked(x: number, y: number): boolean {
    return !this.inBounds(x, y) || this.blocked[y * this.width + x] === 1;
  }

  groundAt(x: number, y: number): number {
    return this.data.ground[y]?.[x] ?? EMPTY_TILE;
  }

  objectAt(x: number, y: number): number {
    return this.data.objects[y]?.[x] ?? ObjectKind.None;
  }
}

function fail(message: string): never {
  throw new LevelValidationError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPoint(value: unknown, name: string): Point {
  if (!isRecord(value)) fail(`${name} must be an object`);
  const { x, y } = value;
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    fail(`${name} must have integer x and y`);
  }
  return { x: x as number, y: y as number };
}

function readGrid(
  value: unknown,
  name: string,
  width: number,
  height: number,
  min: number,
  max: number,
): number[][] {
  if (!Array.isArray(value) || value.length !== height) {
    fail(`${name} must have ${height} rows`);
  }
  return value.map((row: unknown, y) => {
    if (!Array.isArray(row) || row.length !== width) {
      fail(`${name} row ${y} must have ${width} columns`);
    }
    return row.map((id: unknown) => {
      if (!Number.isInteger(id) || (id as number) < min || (id as number) > max) {
        fail(`${name} row ${y} contains an invalid value`);
      }
      return id as number;
    });
  });
}

/**
 * Structural validation of untrusted JSON (bundled files, imported maps, saved
 * drafts). Does not require start/finish to be walkable, so an editor can keep
 * and show a map that is not playable yet.
 */
export function parseLevelData(raw: unknown): LevelData {
  if (!isRecord(raw)) fail("root must be an object");
  if (raw.version !== 2) fail("unsupported version");
  if (typeof raw.id !== "string" || raw.id.length === 0 || raw.id.length > 32) {
    fail("id must be a short non-empty string");
  }
  if (typeof raw.name !== "string" || raw.name.length > 64) {
    fail("name must be a string up to 64 characters");
  }
  const { width, height } = raw;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    (width as number) < 3 ||
    (height as number) < 3 ||
    (width as number) > MAX_SIZE ||
    (height as number) > MAX_SIZE
  ) {
    fail(`width and height must be integers in 3..${MAX_SIZE}`);
  }
  const w = width as number;
  const h = height as number;

  const data: LevelData = {
    version: 2,
    id: raw.id,
    name: raw.name,
    tileset: typeof raw.tileset === "string" ? raw.tileset : "forest",
    width: w,
    height: h,
    start: readPoint(raw.start, "start"),
    finish: raw.finish == null ? null : readPoint(raw.finish, "finish"),
    ground: readGrid(raw.ground, "ground", w, h, EMPTY_TILE, TILESET_TILE_COUNT - 1),
    objects: readGrid(raw.objects, "objects", w, h, 0, OBJECT_KIND_COUNT - 1),
  };

  return data;
}

// Validates untrusted JSON and turns it into a playable `Level`.
export function parseLevel(raw: unknown): Level {
  const data = parseLevelData(raw);
  const level = new Level(data);
  if (!level.inBounds(data.start.x, data.start.y)) fail("start is outside the map");
  if (data.finish && !level.inBounds(data.finish.x, data.finish.y)) {
    fail("finish is outside the map");
  }
  if (level.isBlocked(data.start.x, data.start.y)) fail("start is not walkable");
  if (data.finish && level.isBlocked(data.finish.x, data.finish.y)) {
    fail("finish is not walkable");
  }
  return level;
}
