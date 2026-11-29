import { describe, expect, it } from "vitest";
import { objectTile } from "../src/core/autotile";
import { parseLevel } from "../src/core/level";
import { LEVELS, START_LEVEL } from "../src/data/levels";
import { isTree } from "../src/core/objects";

const levelWithColumn = (input: number[]) => {
  const column = [...input, ...Array<number>(Math.max(0, 3 - input.length)).fill(0)];
  return parseLevel({
    version: 2,
    id: "a",
    name: "A",
    width: 3,
    height: column.length,
    start: { x: 0, y: 0 },
    finish: null,
    ground: column.map(() => [17, 17, 17]),
    objects: column.map((kind) => [0, kind, 0]),
  });
};

describe("objectTile (autotiling)", () => {
  it("draws a two-cell tree as crown + trunk", () => {
    const level = levelWithColumn([1, 1]);
    expect(objectTile(level, 1, 0)).toBe(5);
    expect(objectTile(level, 1, 1)).toBe(12);
  });

  it("inserts body tiles into taller trees", () => {
    const level = levelWithColumn([2, 2, 2, 2]);
    expect([0, 1, 2, 3].map((y) => objectTile(level, 1, y))).toEqual([6, 20, 20, 13]);
  });

  it("never mixes variants inside one stack", () => {
    const level = levelWithColumn([1, 2, 2]);
    expect([0, 1, 2].map((y) => objectTile(level, 1, y))).toEqual([6, 20, 13]);
  });

  it("separates stacks divided by a gap", () => {
    const level = levelWithColumn([1, 1, 0, 2, 2]);
    expect([0, 1, 3, 4].map((y) => objectTile(level, 1, y))).toEqual([5, 12, 6, 13]);
  });

  it("returns null for empty tiles and a fixed sprite for rocks", () => {
    const level = levelWithColumn([0, 3]);
    expect(objectTile(level, 1, 0)).toBeNull();
    expect(objectTile(level, 1, 1)).toBe(21);
  });
});

describe("bundled levels", () => {
  it("contain no one-cell trees (every tree stack is at least 2 tall)", () => {
    for (const level of [START_LEVEL, ...LEVELS]) {
      for (let x = 0; x < level.width; x++) {
        for (let y = 0; y < level.height; y++) {
          if (!isTree(level.objectAt(x, y))) continue;
          const stacked = isTree(level.objectAt(x, y - 1)) || isTree(level.objectAt(x, y + 1));
          expect(stacked, `${level.id} (${x},${y})`).toBe(true);
        }
      }
    }
  });
});
