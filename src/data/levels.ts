import { parseLevel, type Level } from "../core/level";
import startRaw from "./levels/level-start.json";
import level1Raw from "./levels/level-1.json";
import level2Raw from "./levels/level-2.json";
import level3Raw from "./levels/level-3.json";

export const START_LEVEL: Level = parseLevel(startRaw);

// Playable levels in order. Parsed (and validated) once at startup.
export const LEVELS: readonly Level[] = [level1Raw, level2Raw, level3Raw].map(parseLevel);
