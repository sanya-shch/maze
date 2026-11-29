import type { Level } from "./level";
import { DIRECTION_VECTORS, Direction, type Point } from "./types";

export const MOVE_DURATION_MS = 150;
// Longest simulated step; protects against huge jumps after a tab was hidden.
const MAX_FRAME_MS = 100;

export type GameStatus = "playing" | "finished";

export interface GameEvents {
  onFinish?: () => void;
}

/**
 * Pure game state: no DOM, no canvas. The player moves tile by tile with a
 * short interpolation between tiles so the camera can scroll smoothly.
 */
export class Game {
  readonly level: Level;
  facing: Direction = Direction.Down;
  status: GameStatus = "playing";

  private from: Point;
  private to: Point;
  private progress = 0;
  private moving = false;
  private stepParity = 0;
  private readonly events: GameEvents;

  constructor(level: Level, events: GameEvents = {}) {
    this.level = level;
    this.events = events;
    this.from = level.start;
    this.to = level.start;
  }

  // The tile the player currently stands on (or is leaving).
  get tile(): Point {
    return this.from;
  }

  get isMoving(): boolean {
    return this.moving;
  }

  // Fractional tile coordinates, suitable for rendering and the camera.
  get position(): Point {
    return {
      x: this.from.x + (this.to.x - this.from.x) * this.progress,
      y: this.from.y + (this.to.y - this.from.y) * this.progress,
    };
  }

  // Column of the skin sprite sheet: 0 / 2 are the steps, 1 is standing.
  get animationFrame(): 0 | 1 | 2 {
    if (!this.moving || this.progress < 0.25 || this.progress > 0.75) return 1;
    return this.stepParity === 0 ? 0 : 2;
  }

  update(deltaMs: number, input: Direction | null): void {
    let remaining = Math.min(deltaMs, MAX_FRAME_MS);

    while (remaining > 0 && this.status === "playing") {
      if (!this.moving) {
        if (input === null) return;
        this.facing = input;
        const vector = DIRECTION_VECTORS[input];
        const next = { x: this.from.x + vector.x, y: this.from.y + vector.y };
        if (this.level.isBlocked(next.x, next.y)) return;
        this.to = next;
        this.moving = true;
        this.progress = 0;
      }

      const needed = (1 - this.progress) * MOVE_DURATION_MS;
      if (remaining >= needed) {
        remaining -= needed;
        this.arrive();
      } else {
        this.progress += remaining / MOVE_DURATION_MS;
        remaining = 0;
      }
    }
  }

  private arrive(): void {
    this.from = this.to;
    this.progress = 0;
    this.moving = false;
    this.stepParity ^= 1;

    const { finish } = this.level;
    if (finish && finish.x === this.from.x && finish.y === this.from.y) {
      this.status = "finished";
      this.events.onFinish?.();
    }
  }
}
