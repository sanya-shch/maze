import { buildForestGround } from "./generator";
import { Level, type LevelData } from "./level";
import { ObjectKind, isTree } from "./objects";
import { shortestPath } from "./pathfinding";
import { type TerrainKind, findNarrowLand, reshoreAround } from "./terrain";
import { BLOCKING_GROUND, GRASS_TILE, WATER_TILE } from "./tileset";
import type { Point } from "./types";

export type EditorTool =
  | { kind: "object"; object: ObjectKind } // ObjectKind.None erases
  | { kind: "ground"; ground: TerrainKind } // water or grass; shores are drawn automatically
  | { kind: "start" }
  | { kind: "finish" };

export interface Issue {
  severity: "error" | "warning";
  message: string;
}

export const EDITOR_MIN_SIZE = 7;
export const EDITOR_MAX_SIZE = 51;
const MAX_HISTORY = 100;

// Tree tiles that are not part of a vertical stack of at least two.
export function findSingleTrees(level: Level): Point[] {
  const result: Point[] = [];
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (!isTree(level.objectAt(x, y))) continue;
      if (!isTree(level.objectAt(x, y - 1)) && !isTree(level.objectAt(x, y + 1))) {
        result.push({ x, y });
      }
    }
  }
  return result;
}

// Pretty JSON with one grid row per line, so maps diff well in git.
export function serializeLevel(data: LevelData): string {
  const grid = (rows: number[][]): string =>
    `[\n${rows.map((row) => `    [${row.join(",")}]`).join(",\n")}\n  ]`;
  return [
    "{",
    `  "version": 2,`,
    `  "id": ${JSON.stringify(data.id)},`,
    `  "name": ${JSON.stringify(data.name)},`,
    `  "tileset": ${JSON.stringify(data.tileset)},`,
    `  "width": ${data.width},`,
    `  "height": ${data.height},`,
    `  "start": ${JSON.stringify(data.start)},`,
    `  "finish": ${JSON.stringify(data.finish)},`,
    `  "ground": ${grid(data.ground)},`,
    `  "objects": ${grid(data.objects)}`,
    "}",
    "",
  ].join("\n");
}

/**
 * Editable level with undo/redo. Pure logic (no DOM) so it can be unit tested.
 *
 * A "stroke" (pointer down .. pointer up) is one undo step. Calling `apply`
 * outside a stroke makes each call its own undo step.
 */
export class LevelEditor {
  private current: LevelData;
  private cachedLevel: Level | null = null;
  private readonly undoStack: LevelData[] = [];
  private readonly redoStack: LevelData[] = [];
  private pending: LevelData | null = null;
  private strokeChanged = false;

  constructor(data: LevelData) {
    this.current = structuredClone(data);
  }

  static blank(width: number, height: number): LevelEditor {
    const w = Math.min(EDITOR_MAX_SIZE, Math.max(EDITOR_MIN_SIZE, Math.round(width)));
    const h = Math.min(EDITOR_MAX_SIZE, Math.max(EDITOR_MIN_SIZE, Math.round(height)));
    const centerX = Math.floor(w / 2);
    return new LevelEditor({
      version: 2,
      id: "custom",
      name: "Custom map",
      tileset: "forest",
      width: w,
      height: h,
      start: { x: centerX, y: h - 2 },
      finish: { x: centerX, y: 0 },
      ground: buildForestGround(w, h, centerX),
      objects: Array.from({ length: h }, () => Array<number>(w).fill(ObjectKind.None)),
    });
  }

  // Starts from an existing level (a classic one or a generated maze).
  static fromLevel(level: Level): LevelEditor {
    return new LevelEditor({ ...level.toData(), id: "custom", name: "Custom map" });
  }

  // The live data. Treat as read-only; change it through the editor's methods.
  get data(): LevelData {
    return this.current;
  }

  // Level view of the current data (not validated, so start/finish may be blocked).
  get level(): Level {
    this.cachedLevel ??= new Level(this.current);
    return this.cachedLevel;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  beginStroke(): void {
    this.pending = structuredClone(this.current);
    this.strokeChanged = false;
  }

  // Returns true if the stroke changed anything.
  endStroke(): boolean {
    const changed = this.strokeChanged;
    this.pending = null;
    this.strokeChanged = false;
    return changed;
  }

  // Applies a tool to one tile. Returns true if the map changed.
  apply(tool: EditorTool, x: number, y: number): boolean {
    const d = this.current;
    if (x < 0 || y < 0 || x >= d.width || y >= d.height) return false;
    const objects = d.objects[y] as number[];
    const onWater = BLOCKING_GROUND.has((d.ground[y] as number[])[x] as number);
    const isStart = d.start.x === x && d.start.y === y;
    const { finish } = d;
    const isFinish = finish !== null && finish.x === x && finish.y === y;

    switch (tool.kind) {
      case "object": {
        if (objects[x] === tool.object) return false;
        if (tool.object !== ObjectKind.None && (onWater || isStart || isFinish)) return false;
        this.recordSnapshot();
        objects[x] = tool.object;
        break;
      }
      case "ground": {
        const makeWater = tool.ground === "water";
        if (makeWater === onWater) return false;
        if (makeWater && (isStart || isFinish)) return false;
        this.recordSnapshot();
        if (makeWater) objects[x] = ObjectKind.None; // nothing grows in water
        (d.ground[y] as number[])[x] = makeWater ? WATER_TILE : GRASS_TILE;
        reshoreAround(d, x, y);
        break;
      }
      case "start": {
        if (onWater || isStart || isFinish) return false;
        this.recordSnapshot();
        objects[x] = ObjectKind.None;
        d.start = { x, y };
        break;
      }
      case "finish": {
        if (onWater || isStart || isFinish) return false;
        this.recordSnapshot();
        objects[x] = ObjectKind.None;
        d.finish = { x, y };
        break;
      }
    }
    this.cachedLevel = null;
    return true;
  }

  // Sets the map name; the id is a safe slug of it (letters, digits, dashes; up to 32 chars).
  rename(name: string): void {
    const trimmed = name.trim().slice(0, 64);
    const slug = trimmed
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);
    this.current.name = trimmed.length > 0 ? trimmed : "Custom map";
    this.current.id = slug.length > 0 ? slug : "custom";
  }

  // Replaces the whole map (template, import). Undoable.
  replace(next: LevelData): void {
    this.pushUndo(structuredClone(this.current));
    this.redoStack.length = 0;
    this.current = structuredClone(next);
    this.cachedLevel = null;
  }

  undo(): boolean {
    const previous = this.undoStack.pop();
    if (!previous) return false;
    this.redoStack.push(structuredClone(this.current));
    this.current = previous;
    this.cachedLevel = null;
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.pushUndo(structuredClone(this.current));
    this.current = next;
    this.cachedLevel = null;
    return true;
  }

  // Problems that stop the map from being played (errors) or look odd (warnings).
  validate(): Issue[] {
    const issues: Issue[] = [];
    const { start, finish } = this.current;
    const level = this.level;

    if (level.isBlocked(start.x, start.y)) {
      issues.push({ severity: "error", message: "The start tile is blocked." });
    }
    if (!finish) {
      issues.push({ severity: "error", message: "Place a finish." });
    } else if (level.isBlocked(finish.x, finish.y)) {
      issues.push({ severity: "error", message: "The finish tile is blocked." });
    } else if (start.x === finish.x && start.y === finish.y) {
      issues.push({ severity: "error", message: "Start and finish are on the same tile." });
    } else if (!level.isBlocked(start.x, start.y) && shortestPath(level, start, finish) === null) {
      issues.push({
        severity: "error",
        message: "There is no route from the start to the finish.",
      });
    }

    const single = findSingleTrees(level).length;
    if (single > 0) {
      issues.push({
        severity: "warning",
        message: `${single} tree${single === 1 ? " is" : "s are"} one tile tall; trees look right when stacked two or more high.`,
      });
    }

    const narrow = findNarrowLand(level).length;
    if (narrow > 0) {
      issues.push({
        severity: "warning",
        message: `${narrow} land tile${narrow === 1 ? " is" : "s are"} too narrow for the shore art; make strips of land at least two tiles wide.`,
      });
    }
    return issues;
  }

  hasErrors(): boolean {
    return this.validate().some((issue) => issue.severity === "error");
  }

  toJSON(): string {
    return serializeLevel(this.current);
  }

  private recordSnapshot(): void {
    if (this.strokeChanged) return;
    this.pushUndo(this.pending ?? structuredClone(this.current));
    this.redoStack.length = 0;
    if (this.pending) this.strokeChanged = true;
  }

  private pushUndo(snapshot: LevelData): void {
    this.undoStack.push(snapshot);
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
  }
}
