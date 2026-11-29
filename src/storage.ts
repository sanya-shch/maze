import { DEFAULT_SKIN, SKINS, type SkinId } from "./config";
import { DIFFICULTY_ORDER, type Difficulty, isDifficulty } from "./core/generator";
import { type LevelData, parseLevelData } from "./core/level";

const SKIN_KEY = "maze:skin";
const DIFFICULTY_KEY = "maze:difficulty";
export const DEFAULT_DIFFICULTY: Difficulty = "normal";

function isSkinId(value: unknown): value is SkinId {
  return SKINS.some((skin) => skin.id === value);
}

// localStorage can throw (private mode, disabled storage): never let it crash the game.
export function loadSkin(): SkinId {
  try {
    const value = window.localStorage.getItem(SKIN_KEY);
    return isSkinId(value) ? value : DEFAULT_SKIN;
  } catch {
    return DEFAULT_SKIN;
  }
}

export function saveSkin(skin: SkinId): void {
  try {
    window.localStorage.setItem(SKIN_KEY, skin);
  } catch {
    // Ignore: the skin simply won't persist.
  }
}

export function nextSkin(current: SkinId): SkinId {
  const index = SKINS.findIndex((skin) => skin.id === current);
  return SKINS[(index + 1) % SKINS.length]?.id ?? DEFAULT_SKIN;
}

export function loadDifficulty(): Difficulty {
  try {
    const value = window.localStorage.getItem(DIFFICULTY_KEY);
    return isDifficulty(value) ? value : DEFAULT_DIFFICULTY;
  } catch {
    return DEFAULT_DIFFICULTY;
  }
}

export function saveDifficulty(difficulty: Difficulty): void {
  try {
    window.localStorage.setItem(DIFFICULTY_KEY, difficulty);
  } catch {
    // Ignore: the choice simply won't persist.
  }
}

export function nextDifficulty(current: Difficulty): Difficulty {
  const index = DIFFICULTY_ORDER.indexOf(current);
  return DIFFICULTY_ORDER[(index + 1) % DIFFICULTY_ORDER.length] ?? DEFAULT_DIFFICULTY;
}

const DRAFT_KEY = "maze:draft";
const MAX_DRAFT_CHARS = 500_000;

// The editor's autosaved map. Validated on load: storage content is untrusted.
export function loadDraft(): LevelData | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw || raw.length > MAX_DRAFT_CHARS) return null;
    return parseLevelData(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveDraft(data: LevelData): void {
  try {
    const text = JSON.stringify(data);
    if (text.length <= MAX_DRAFT_CHARS) window.localStorage.setItem(DRAFT_KEY, text);
  } catch {
    // Ignore: the draft simply won't persist.
  }
}
