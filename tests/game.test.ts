import { describe, expect, it, vi } from "vitest";
import { Game, MOVE_DURATION_MS } from "../src/core/game";
import { parseLevel } from "../src/core/level";
import { Direction } from "../src/core/types";

const level = parseLevel({
  version: 2,
  id: "g",
  name: "G",
  width: 5,
  height: 3,
  start: { x: 0, y: 1 },
  finish: { x: 4, y: 1 },
  ground: Array.from({ length: 3 }, () => Array<number>(5).fill(17)),
  objects: [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 3, 0, 0, 0], // rock at (1,2)
  ],
});

describe("Game", () => {
  it("moves one tile after MOVE_DURATION_MS", () => {
    const game = new Game(level);
    game.update(MOVE_DURATION_MS / 2, Direction.Right);
    expect(game.isMoving).toBe(true);
    expect(game.position.x).toBeCloseTo(0.5);
    game.update(MOVE_DURATION_MS / 2, null);
    expect(game.tile).toEqual({ x: 1, y: 1 });
    expect(game.isMoving).toBe(false);
  });

  it("turns to face a wall without moving", () => {
    const game = new Game(level);
    game.update(16, Direction.Left);
    expect(game.facing).toBe(Direction.Left);
    expect(game.tile).toEqual({ x: 0, y: 1 });
    expect(game.isMoving).toBe(false);
  });

  it("does not walk into obstacles", () => {
    const game = new Game(level);
    game.update(MOVE_DURATION_MS / 2, Direction.Right);
    game.update(MOVE_DURATION_MS / 2, null); // -> (1,1)
    game.update(50, Direction.Down); // rock at (1,2)
    expect(game.tile).toEqual({ x: 1, y: 1 });
    expect(game.isMoving).toBe(false);
  });

  it("keeps walking while a direction is held and fires onFinish once", () => {
    const onFinish = vi.fn();
    const game = new Game(level, { onFinish });
    for (let i = 0; i < 40; i++) game.update(MOVE_DURATION_MS / 2, Direction.Right);
    expect(game.tile).toEqual({ x: 4, y: 1 });
    expect(game.status).toBe("finished");
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("ignores huge frame gaps (hidden tab)", () => {
    const game = new Game(level);
    game.update(60_000, Direction.Right);
    expect(game.tile.x).toBeLessThanOrEqual(1);
  });
});
