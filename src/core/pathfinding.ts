import type { Level } from "./level";
import type { Point } from "./types";

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

// Breadth-first distances from `from` to every reachable tile (-1 = unreachable).
export function distanceField(level: Level, from: Point): Int32Array {
  const { width, height } = level;
  const distance = new Int32Array(width * height).fill(-1);
  if (level.isBlocked(from.x, from.y)) return distance;

  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  distance[from.y * width + from.x] = 0;
  queue[tail++] = from.y * width + from.x;

  while (head < tail) {
    const index = queue[head++] as number;
    const x = index % width;
    const y = (index - x) / width;
    const d = distance[index] as number;
    for (const [dx, dy] of STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      if (level.isBlocked(nx, ny)) continue;
      const next = ny * width + nx;
      if (distance[next] !== -1) continue;
      distance[next] = d + 1;
      queue[tail++] = next;
    }
  }
  return distance;
}

// Shortest walkable path length in steps, or `null` if there is none.
export function shortestPath(level: Level, from: Point, to: Point): number | null {
  if (!level.inBounds(to.x, to.y)) return null;
  const d = distanceField(level, from)[to.y * level.width + to.x] as number;
  return d === -1 ? null : d;
}
