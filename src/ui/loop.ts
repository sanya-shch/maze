/** Runs `frame(deltaMs)` every animation frame. Returns a stop function. */
export function startLoop(frame: (deltaMs: number) => void): () => void {
  let handle = 0;
  let last = performance.now();

  const tick = (now: number): void => {
    const delta = now - last;
    last = now;
    frame(delta);
    handle = requestAnimationFrame(tick);
  };
  handle = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(handle);
  };
}
