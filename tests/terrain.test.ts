import { describe, expect, it } from "vitest";
import { LevelEditor } from "../src/core/editor";
import { DIFFICULTY_ORDER, buildForestGround, generateLevel } from "../src/core/generator";
import { parseLevel, type LevelData } from "../src/core/level";
import { ObjectKind } from "../src/core/objects";
import { findNarrowLand, groundTileAt, reshoreAround, waterTestFor } from "../src/core/terrain";
import { WATER_TILE } from "../src/core/tileset";
import { LEVELS, START_LEVEL } from "../src/data/levels";

const water = { kind: "ground", ground: "water" } as const;
const grass = { kind: "ground", ground: "grass" } as const;
const rock = { kind: "object", object: ObjectKind.Rock } as const;

// Re-derives every land tile from the water layout alone.
function reshoreAll(data: LevelData): number[][] {
  const isWater = waterTestFor(data);
  return data.ground.map((row, y) => row.map((_, x) => groundTileAt(isWater, x, y)));
}

describe("ground autotiling", () => {
  it("reproduces the island template at every editor size", () => {
    for (let size = 7; size <= 51; size++) {
      const centerX = Math.floor(size / 2);
      const ground = buildForestGround(size, size, centerX);
      const data = { ...LevelEditor.blank(size, size).data, ground };
      expect(reshoreAll(data), `${size}x${size}`).toEqual(ground);
    }
  });

  it("reproduces the island template on rectangular maps", () => {
    for (const [width, height] of [
      [11, 21],
      [15, 27],
      [21, 41],
      [10, 24],
      [51, 7],
      [7, 51],
    ] as const) {
      const ground = buildForestGround(width, height, Math.floor(width / 2));
      const data = { ...LevelEditor.blank(width, height).data, ground };
      expect(reshoreAll(data), `${width}x${height}`).toEqual(ground);
    }
  });

  it("reproduces generated mazes and the hand-made first level and start area", () => {
    for (const difficulty of DIFFICULTY_ORDER) {
      const data = generateLevel("terrain", difficulty).toData();
      expect(reshoreAll(data)).toEqual(data.ground);
    }
    for (const level of [LEVELS[0]!, START_LEVEL]) {
      const data = level.toData();
      expect(reshoreAll(data), level.id).toEqual(data.ground);
    }
  });

  it("draws a one-tile pond with the matching 3x3 ring of shore tiles", () => {
    const data = LevelEditor.blank(15, 15).data;
    data.ground[7]![7] = WATER_TILE;
    reshoreAround(data, 7, 7);
    const ring = [6, 7, 8].map((y) => [6, 7, 8].map((x) => data.ground[y]![x]));
    // The pond block of the tileset: corners 0 2 / 14 16, edges 1 7 9 15, water 8 in the middle.
    expect(ring).toEqual([
      [0, 1, 2],
      [7, 8, 9],
      [14, 15, 16],
    ]);
  });

  it("flags land the shore art cannot draw (a one-tile strip)", () => {
    const editor = LevelEditor.blank(15, 15);
    expect(findNarrowLand(editor.level)).toEqual([]);
    editor.apply(water, 6, 7);
    editor.apply(water, 8, 7);
    expect(findNarrowLand(editor.level)).toEqual([{ x: 7, y: 7 }]);
    expect(editor.validate().some((issue) => issue.message.includes("too narrow"))).toBe(true);
  });
});

describe("editor ground tools", () => {
  it("turns land into water, clears the object on it and blocks the tile", () => {
    const editor = LevelEditor.blank(15, 15);
    editor.apply(rock, 4, 4);
    expect(editor.apply(water, 4, 4)).toBe(true);
    expect(editor.data.ground[4]![4]).toBe(WATER_TILE);
    expect(editor.data.objects[4]![4]).toBe(ObjectKind.None);
    expect(editor.level.isBlocked(4, 4)).toBe(true);
    expect(editor.apply(water, 4, 4)).toBe(false); // already water
  });

  it("grass undoes water exactly, shores included", () => {
    const editor = LevelEditor.blank(15, 15);
    const before = structuredClone(editor.data.ground);
    editor.apply(water, 5, 5);
    editor.apply(water, 6, 5);
    expect(editor.data.ground).not.toEqual(before);
    editor.apply(grass, 5, 5);
    editor.apply(grass, 6, 5);
    expect(editor.data.ground).toEqual(before);
    expect(editor.apply(grass, 5, 5)).toBe(false); // already grass
  });

  it("can extend the map's land into the surrounding water", () => {
    const editor = LevelEditor.blank(15, 15);
    expect(editor.apply(grass, 0, 7)).toBe(true);
    expect(editor.level.isBlocked(0, 7)).toBe(false);
    expect(editor.apply(rock, 0, 7)).toBe(true);
  });

  it("never floods the start or the finish", () => {
    const editor = LevelEditor.blank(15, 15);
    const { start, finish } = editor.data;
    expect(editor.apply(water, start.x, start.y)).toBe(false);
    expect(editor.apply(water, finish!.x, finish!.y)).toBe(false);
  });

  it("makes a whole stroke one undo step", () => {
    const editor = LevelEditor.blank(15, 15);
    const before = structuredClone(editor.data);
    editor.beginStroke();
    for (const x of [4, 5, 6, 7]) editor.apply(water, x, 4);
    expect(editor.endStroke()).toBe(true);
    expect(editor.undo()).toBe(true);
    expect(editor.data).toEqual(before);
    expect(editor.canUndo).toBe(false);
  });

  it("detects a finish cut off by water", () => {
    const editor = LevelEditor.blank(15, 15);
    for (let x = 1; x <= 13; x++) editor.apply(water, x, 4);
    const issues = editor.validate();
    expect(issues.some((i) => i.severity === "error" && /no route/i.test(i.message))).toBe(true);
    expect(editor.hasErrors()).toBe(true);
  });

  it("keeps a lake map playable and exportable", () => {
    const editor = LevelEditor.blank(21, 21);
    for (const [x, y] of [
      [5, 8],
      [6, 8],
      [5, 9],
      [6, 9],
    ] as const) {
      editor.apply(water, x, y);
    }
    expect(editor.hasErrors()).toBe(false);
    const level = parseLevel(JSON.parse(editor.toJSON()));
    expect(level.isBlocked(5, 8)).toBe(true);
    expect(level.groundAt(5, 8)).toBe(WATER_TILE);
    expect(level.groundAt(4, 8)).toBe(7); // shore: water to the east
  });
});
