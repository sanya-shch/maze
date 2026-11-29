/**
 * Camera offset along one axis, in pixels (add it to world coordinates to get
 * screen coordinates).
 *
 * - World smaller than the viewport: the world is centered.
 * - Otherwise the player stays in the middle of the screen, and the camera
 *   stops at the world edges so the player walks to the border instead.
 */
export function cameraOffset(
  playerCenter: number,
  viewSize: number,
  worldSize: number,
): number {
  if (worldSize <= viewSize) return (viewSize - worldSize) / 2;
  const centered = viewSize / 2 - playerCenter;
  return Math.min(0, Math.max(viewSize - worldSize, centered));
}

const TILE_SIZE_CANDIDATES = [48, 72, 96, 144, 192] as const;
const TARGET_TILES_ON_SHORT_SIDE = 9;

/**
 * Picks the on-screen tile size (in device pixels) for a viewport so roughly
 * the same amount of world is visible on a phone and on a 4K monitor.
 */
export function chooseTileSize(viewWidth: number, viewHeight: number): number {
  const ideal = Math.min(viewWidth, viewHeight) / TARGET_TILES_ON_SHORT_SIDE;
  let best: number = TILE_SIZE_CANDIDATES[0];
  for (const candidate of TILE_SIZE_CANDIDATES) {
    if (candidate <= ideal) best = candidate;
  }
  return best;
}
