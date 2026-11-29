import { describe, expect, it } from "vitest";
import { LevelValidationError, parseLevel } from "../src/core/level";
import { LEVELS, START_LEVEL } from "../src/data/levels";
import { shortestPath } from "../src/core/pathfinding";

const grid = (w: number, h: number, v: number): number[][] =>
  Array.from({ length: h }, () => Array<number>(w).fill(v));

const valid = () => ({
  version: 2,
  id: "t",
  name: "Test",
  width: 4,
  height: 4,
  start: { x: 0, y: 0 },
  finish: { x: 3, y: 3 },
  ground: grid(4, 4, 17),
  objects: grid(4, 4, 0),
});

describe("parseLevel", () => {
  it("accepts a valid level", () => {
    const level = parseLevel(valid());
    expect(level.width).toBe(4);
    expect(level.isBlocked(1, 1)).toBe(false);
    expect(level.isBlocked(-1, 0)).toBe(true);
    expect(level.isBlocked(4, 0)).toBe(true);
  });

  it("rejects malformed data", () => {
    expect(() => parseLevel(null)).toThrow(LevelValidationError);
    expect(() => parseLevel({ ...valid(), version: 99 })).toThrow(LevelValidationError);
    expect(() => parseLevel({ ...valid(), width: 5 })).toThrow(LevelValidationError);
    expect(() => parseLevel({ ...valid(), width: 100000 })).toThrow(LevelValidationError);
    expect(() => parseLevel({ ...valid(), ground: grid(4, 4, 999) })).toThrow(LevelValidationError);
    expect(() => parseLevel({ ...valid(), objects: grid(4, 4, 8) })).toThrow(LevelValidationError);
    expect(() => parseLevel({ ...valid(), start: { x: "0", y: 0 } })).toThrow(LevelValidationError);
  });

  it("rejects a start or finish on a blocked tile", () => {
    const objects = grid(4, 4, 0);
    (objects[0] as number[])[0] = 3; // rock
    expect(() => parseLevel({ ...valid(), objects })).toThrow(/start/);
  });
});

describe("bundled levels", () => {
  it("are all solvable, with the same shortest path as the original game", () => {
    const expected: Record<string, number> = { "1": 113, "2": 90, "3": 140 };
    for (const level of LEVELS) {
      expect(level.finish).not.toBeNull();
      const length = shortestPath(level, level.start, level.finish!);
      expect(length).toBe(expected[level.id]);
    }
  });

  it("start from the bottom middle and finish near the top middle", () => {
    for (const level of LEVELS) {
      expect(Math.abs(level.start.x - level.width / 2)).toBeLessThanOrEqual(2);
      expect(level.start.y).toBeGreaterThan(level.height - 4);
      expect(level.finish!.y).toBeLessThanOrEqual(1);
    }
  });

  it("has a walkable start clearing", () => {
    expect(START_LEVEL.finish).toBeNull();
    expect(START_LEVEL.isBlocked(START_LEVEL.start.x, START_LEVEL.start.y)).toBe(false);
  });
});
