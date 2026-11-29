import m1 from "./assets/skins/m1_96.png";
import f1 from "./assets/skins/f1_96.png";
import m2 from "./assets/skins/m2_96.png";
import f2 from "./assets/skins/f2_96.png";
import e1 from "./assets/skins/e1_96.png";
import forestTileset from "./assets/tiles/forest.png";

export const SKINS = [
  { id: "m1", url: m1 },
  { id: "f1", url: f1 },
  { id: "m2", url: m2 },
  { id: "f2", url: f2 },
  { id: "e1", url: e1 },
] as const;

export type SkinId = (typeof SKINS)[number]["id"];
export const DEFAULT_SKIN: SkinId = "m1";

export const TILESET_URLS: Readonly<Record<string, string>> = {
  forest: forestTileset,
};

// Seconds on the "Congratulations" screen before the next level starts.
export const FINISH_COUNTDOWN_SECONDS = 5;
