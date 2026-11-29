import { describe, expect, it } from "vitest";
import { cameraOffset, chooseTileSize } from "../src/core/camera";

describe("cameraOffset", () => {
  it("centers a world smaller than the viewport", () => {
    expect(cameraOffset(10, 500, 300)).toBe(100);
  });

  it("keeps the player in the middle of the screen in open space", () => {
    // viewport 400, world 2000, player at 1000 -> player drawn at x=200
    expect(cameraOffset(1000, 400, 2000) + 1000).toBe(200);
  });

  it("stops at the world edges so the player moves instead", () => {
    expect(cameraOffset(50, 400, 2000)).toBe(0);
    expect(cameraOffset(1990, 400, 2000)).toBe(-1600);
  });
});

describe("chooseTileSize", () => {
  it("shows a comparable amount of world on different screens", () => {
    const phone = chooseTileSize(390 * 3, 844 * 3);
    const desktop = chooseTileSize(1920, 1080);
    expect([48, 72, 96, 144, 192]).toContain(phone);
    expect([48, 72, 96, 144, 192]).toContain(desktop);
    expect(chooseTileSize(100, 100)).toBe(48);
  });
});
