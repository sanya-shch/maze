import { describe, expect, it } from "vitest";
import {
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  buildForestGround,
  generateLevel,
  normalizeSeed,
  randomSeed,
} from "../src/core/generator";
import { distanceField, shortestPath } from "../src/core/pathfinding";
import { isTree } from "../src/core/objects";
import level1 from "../src/data/levels/level-1.json";
import type { Level } from "../src/core/level";

const SEEDS = Array.from({ length: 40 }, (_, i) => `seed${i}`);

function snapshot(level: Level): string {
  const rows: string[] = [];
  for (let y = 0; y < level.height; y++) {
    let row = "";
    for (let x = 0; x < level.width; x++) row += `${level.groundAt(x, y)}:${level.objectAt(x, y)},`;
    rows.push(row);
  }
  return rows.join("\n");
}

describe("generateLevel", () => {
  it("is deterministic for a seed and varies between seeds", () => {
    expect(snapshot(generateLevel("abc", "normal"))).toBe(snapshot(generateLevel("abc", "normal")));
    expect(snapshot(generateLevel("abc", "normal"))).not.toBe(
      snapshot(generateLevel("abd", "normal")),
    );
    expect(snapshot(generateLevel("abc", "easy"))).not.toBe(snapshot(generateLevel("abc", "hard")));
  });

  for (const difficulty of DIFFICULTY_ORDER) {
    describe(difficulty, () => {
      it("always produces a solvable maze with every cell reachable", () => {
        for (const seed of SEEDS) {
          const level = generateLevel(seed, difficulty);
          const cells = DIFFICULTIES[difficulty].cells;
          expect(level.width).toBe(cells * 2 + 1);
          expect(level.finish).not.toBeNull();
          expect(shortestPath(level, level.start, level.finish!), seed).not.toBeNull();

          const distance = distanceField(level, level.start);
          for (let cy = 0; cy < cells; cy++) {
            for (let cx = 0; cx < cells; cx++) {
              const tile = (cy * 2 + 1) * level.width + (cx * 2 + 1);
              expect(distance[tile], `${seed} cell ${cx},${cy}`).toBeGreaterThanOrEqual(0);
            }
          }
        }
      });

      it("starts at the bottom middle and ends at the top middle", () => {
        const level = generateLevel("pos", difficulty);
        const middle = (level.width - 1) / 2;
        expect(level.start).toEqual({ x: middle, y: level.height - 2 });
        expect(level.finish).toEqual({ x: middle, y: 0 });
      });

      it("never makes the route trivial", () => {
        for (const seed of SEEDS) {
          const level = generateLevel(seed, difficulty);
          const length = shortestPath(level, level.start, level.finish!)!;
          expect(length, seed).toBeGreaterThanOrEqual(level.height - 2);
        }
      });

      it("only builds trees that are at least two tiles tall", () => {
        for (const seed of SEEDS.slice(0, 10)) {
          const level = generateLevel(seed, difficulty);
          for (let y = 0; y < level.height; y++) {
            for (let x = 0; x < level.width; x++) {
              if (!isTree(level.objectAt(x, y))) continue;
              const stacked = isTree(level.objectAt(x, y - 1)) || isTree(level.objectAt(x, y + 1));
              expect(stacked, `${seed} (${x},${y})`).toBe(true);
            }
          }
        }
      });
    });
  }
});

describe("buildForestGround", () => {
  it("reproduces the ground of the hand-made level 1", () => {
    expect(buildForestGround(27, 27, 13)).toEqual(level1.ground);
  });
});

describe("seeds", () => {
  it("accepts short alphanumeric seeds only", () => {
    expect(normalizeSeed("AbC123")).toBe("abc123");
    expect(normalizeSeed("")).toBeNull();
    expect(normalizeSeed(null)).toBeNull();
    expect(normalizeSeed("x".repeat(17))).toBeNull();
    expect(normalizeSeed("a b")).toBeNull();
    expect(normalizeSeed("<script>")).toBeNull();
  });

  it("generates valid random seeds", () => {
    for (let i = 0; i < 20; i++) expect(normalizeSeed(randomSeed())).not.toBeNull();
  });
});
