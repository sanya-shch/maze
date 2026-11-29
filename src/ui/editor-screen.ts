import type { SkinId } from "../config";
import { LevelEditor, type EditorTool, findSingleTrees } from "../core/editor";
import { DIFFICULTIES, DIFFICULTY_ORDER, generateLevel, randomSeed } from "../core/generator";
import { type Level, type LevelData, parseLevel, parseLevelData } from "../core/level";
import { ObjectKind } from "../core/objects";
import { shortestPath } from "../core/pathfinding";
import { BLOCKING_GROUND, TILE_SOURCE_SIZE, tileSourceRect } from "../core/tileset";
import type { Point } from "../core/types";
import { LEVELS } from "../data/levels";
import type { Assets } from "../render/assets";
import { Renderer } from "../render/renderer";
import { saveDraft } from "../storage";
import { el } from "./dom";
import { startLoop } from "./loop";
import type { Screen } from "./screen";

const MAX_IMPORT_BYTES = 1_000_000;

interface ToolDef {
  label: string;
  tool: EditorTool;
  // Tile shown on the button, if the tool places a sprite.
  icon: number | null;
}

const TOOLS: readonly ToolDef[] = [
  { label: "Tree", tool: { kind: "object", object: ObjectKind.TreeA }, icon: 5 },
  { label: "Tree 2", tool: { kind: "object", object: ObjectKind.TreeB }, icon: 6 },
  { label: "Rock", tool: { kind: "object", object: ObjectKind.Rock }, icon: 21 },
  { label: "Bush", tool: { kind: "object", object: ObjectKind.Bush }, icon: 22 },
  { label: "Pebble", tool: { kind: "object", object: ObjectKind.Pebble }, icon: 23 },
  { label: "Shrub", tool: { kind: "object", object: ObjectKind.Shrub }, icon: 24 },
  { label: "Log", tool: { kind: "object", object: ObjectKind.Log }, icon: 25 },
  { label: "Erase", tool: { kind: "object", object: ObjectKind.None }, icon: null },
  { label: "Start", tool: { kind: "start" }, icon: null },
  { label: "Finish", tool: { kind: "finish" }, icon: null },
];
const OBJECT_NAMES = ["empty", "tree", "tree 2", "rock", "bush", "pebble", "shrub", "log"] as const;
const ERASE: EditorTool = { kind: "object", object: ObjectKind.None };
// Keys 1..9, 0 select the tools in order.
const TOOL_KEYS = "1234567890";

const TEMPLATES: readonly { value: string; label: string }[] = [
  { value: "blank-15", label: "Blank 15×15" },
  { value: "blank-27", label: "Blank 27×27" },
  { value: "blank-41", label: "Blank 41×41" },
  ...DIFFICULTY_ORDER.map((d) => ({
    value: `random-${d}`,
    label: `Random (${DIFFICULTIES[d].label})`,
  })),
  ...LEVELS.map((_, i) => ({ value: `classic-${i}`, label: `Classic level ${i + 1}` })),
];

function templateData(value: string): LevelData | null {
  const [kind, arg = ""] = value.split("-");
  if (kind === "blank") {
    const size = Number(arg);
    return Number.isInteger(size) ? LevelEditor.blank(size, size).data : null;
  }
  if (kind === "random") {
    const difficulty = DIFFICULTY_ORDER.find((d) => d === arg);
    return difficulty ? LevelEditor.fromLevel(generateLevel(randomSeed(), difficulty)).data : null;
  }
  if (kind === "classic") {
    const level = LEVELS[Number(arg)];
    return level ? LevelEditor.fromLevel(level).data : null;
  }
  return null;
}

// Tiles on the straight line between two tiles (inclusive), so fast strokes leave no gaps.
function tilesBetween(from: Point, to: Point): Point[] {
  const tiles: Point[] = [];
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const sx = from.x < to.x ? 1 : -1;
  const sy = from.y < to.y ? 1 : -1;
  let err = dx - dy;
  let { x, y } = from;
  for (;;) {
    tiles.push({ x, y });
    if (x === to.x && y === to.y) return tiles;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}

export interface EditorCallbacks {
  onExit: () => void;
  onTest: (level: Level) => void;
}

export class EditorScreen implements Screen {
  private readonly renderer: Renderer;
  private readonly stopLoop: () => void;
  private readonly resizeObserver: ResizeObserver;
  private readonly toolButtons: HTMLButtonElement[] = [];
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;
  private readonly testButton: HTMLButtonElement;
  private readonly nameInput: HTMLInputElement;
  private readonly messageEl: HTMLElement;
  private readonly issuesEl: HTMLElement;
  private readonly canvas: HTMLCanvasElement;

  private toolIndex = 2;
  private hover: Point | null = null;
  private stroke: { pointerId: number; tool: EditorTool; last: Point | null } | null = null;
  private dirty = true;

  constructor(
    root: HTMLElement,
    private readonly assets: Assets,
    skin: SkinId,
    private readonly editor: LevelEditor,
    private readonly callbacks: EditorCallbacks,
  ) {
    const button = (text: string, onClick: () => void): HTMLButtonElement => {
      const b = el("button", { className: "btn btn--small", text, attrs: { type: "button" } });
      b.addEventListener("click", onClick);
      return b;
    };

    this.canvas = el("canvas", {
      attrs: {
        tabindex: "0",
        role: "application",
        "aria-label":
          "Map canvas. Arrow keys move the cursor, Enter or Space places the selected tool, Delete erases.",
      },
    });

    // tool palette
    const palette = el("div", {
      className: "editor__tools",
      attrs: { role: "group", "aria-label": "Tools" },
    });
    TOOLS.forEach((def, index) => {
      const b = el("button", {
        className: "tool",
        attrs: { type: "button", title: `${def.label} (${TOOL_KEYS[index]})` },
      });
      if (def.icon !== null) b.append(this.createIcon(def.icon));
      b.append(el("span", { text: def.label }));
      b.addEventListener("click", () => {
        this.selectTool(index);
      });
      this.toolButtons.push(b);
      palette.append(b);
    });

    // actions
    this.undoButton = button("Undo", () => {
      this.undo();
    });
    this.redoButton = button("Redo", () => {
      this.redo();
    });
    this.testButton = button("Test play", () => {
      this.testPlay();
    });
    const exportButton = button("Export", () => {
      this.exportJson();
    });
    const importInput = el("input", {
      attrs: { type: "file", accept: ".json,application/json", hidden: "" },
    });
    importInput.addEventListener("change", () => void this.importFile(importInput));
    const importButton = button("Import", () => {
      importInput.click();
    });

    const templateSelect = el("select", { attrs: { "aria-label": "Template" } });
    for (const t of TEMPLATES)
      templateSelect.append(el("option", { text: t.label, attrs: { value: t.value } }));
    templateSelect.value = "blank-27";
    const loadButton = button("Load template", () => {
      this.loadTemplate(templateSelect.value);
    });
    const backButton = button("Back", callbacks.onExit);

    this.nameInput = el("input", {
      className: "editor__name",
      attrs: { type: "text", maxlength: "64", "aria-label": "Map name", placeholder: "Map name" },
    });
    this.nameInput.addEventListener("input", () => {
      this.editor.rename(this.nameInput.value);
      this.persist();
    });

    this.messageEl = el("p", { className: "editor__message", attrs: { role: "status" } });
    this.issuesEl = el("ul", { className: "editor__issues" });

    root.replaceChildren(
      el(
        "main",
        { className: "editor", attrs: { tabindex: "-1" } },
        el("h1", { className: "sr-only", text: "Map editor" }),
        el(
          "div",
          { className: "editor__bar" },
          palette,
          el(
            "div",
            { className: "editor__actions" },
            this.nameInput,
            this.undoButton,
            this.redoButton,
            this.testButton,
            exportButton,
            importButton,
            templateSelect,
            loadButton,
            backButton,
            importInput,
          ),
          el("div", { className: "editor__status" }, this.messageEl, this.issuesEl),
          el("p", {
            className: "editor__hint",
            text: "Left click / drag: paint · Right click: erase · 1-9, 0: tools · Ctrl+Z / Ctrl+Y: undo / redo · Keyboard: Tab to the map, arrows move, Enter / Space paints, Delete erases",
          }),
        ),
        el("div", { className: "editor__stage" }, this.canvas),
      ),
    );

    this.renderer = new Renderer(this.canvas, assets, skin, { fitWorld: true });
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onPointerEnd);
    this.canvas.addEventListener("pointercancel", this.onPointerEnd);
    this.canvas.addEventListener("pointerleave", this.onPointerLeave);
    this.canvas.addEventListener("keydown", this.onCanvasKeyDown);
    this.canvas.addEventListener("contextmenu", (event) => {
      event.preventDefault();
    });
    window.addEventListener("keydown", this.onKeyDown);

    this.resizeObserver = new ResizeObserver(() => {
      this.relayout();
    });
    this.resizeObserver.observe(this.canvas);
    this.selectTool(this.toolIndex);
    this.nameInput.value = this.editor.data.name;
    this.relayout();
    this.refresh();

    this.stopLoop = startLoop(() => {
      if (!this.dirty) return;
      this.dirty = false;
      this.renderer.renderEditor(this.editor.level, {
        hover: this.hover,
        warnings: findSingleTrees(this.editor.level),
        showGrid: true,
      });
    });
  }

  destroy(): void {
    this.stopLoop();
    this.resizeObserver.disconnect();
    window.removeEventListener("keydown", this.onKeyDown);
  }

  private createIcon(tile: number): HTMLCanvasElement {
    const icon = el("canvas", { attrs: { width: "36", height: "36", "aria-hidden": "true" } });
    const ctx = icon.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      const { sx, sy } = tileSourceRect(tile);
      ctx.drawImage(this.assets.tileset, sx, sy, TILE_SOURCE_SIZE, TILE_SOURCE_SIZE, 0, 0, 36, 36);
    }
    return icon;
  }

  private relayout(): void {
    this.renderer.resize(this.editor.data.width, this.editor.data.height);
    this.dirty = true;
  }

  private selectTool(index: number): void {
    this.toolIndex = index;
    this.toolButtons.forEach((b, i) => {
      b.setAttribute("aria-pressed", String(i === index));
    });
  }

  // Re-reads the editor state into the toolbar; `message` is a one-off note.
  private refresh(message = ""): void {
    this.dirty = true;
    this.undoButton.disabled = !this.editor.canUndo;
    this.redoButton.disabled = !this.editor.canRedo;
    this.messageEl.textContent = message;

    const issues = this.editor.validate();
    this.testButton.disabled = issues.some((issue) => issue.severity === "error");
    this.issuesEl.replaceChildren();
    for (const issue of issues) {
      this.issuesEl.append(
        el("li", { className: `issue issue--${issue.severity}`, text: issue.message }),
      );
    }
    if (issues.every((issue) => issue.severity !== "error")) {
      const { level } = this.editor;
      const route = level.finish ? shortestPath(level, level.start, level.finish) : null;
      if (route !== null) {
        this.issuesEl.prepend(
          el("li", {
            className: "issue issue--ok",
            text: `Playable. Shortest route: ${route} steps.`,
          }),
        );
      }
    }
  }

  private persist(): void {
    saveDraft(this.editor.data);
  }

  private undo(): void {
    if (this.editor.undo()) this.afterBulkChange();
  }

  private redo(): void {
    if (this.editor.redo()) this.afterBulkChange();
  }

  private afterBulkChange(message = ""): void {
    this.nameInput.value = this.editor.data.name;
    this.persist();
    this.relayout();
    this.refresh(message);
  }

  private testPlay(): void {
    try {
      this.callbacks.onTest(parseLevel(this.editor.data));
    } catch (error) {
      this.refresh(error instanceof Error ? error.message : "This map cannot be played.");
    }
  }

  private loadTemplate(value: string): void {
    const data = templateData(value);
    if (!data) return;
    this.editor.replace(data);
    this.afterBulkChange("Template loaded. Use Undo to go back.");
  }

  private exportJson(): void {
    const blob = new Blob([this.editor.toJSON()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const filename = `maze-${this.editor.data.id.replace(/[^a-z0-9_-]/gi, "_")}.json`;
    const link = el("a", { attrs: { href: url, download: filename } });
    link.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
    this.refresh(`Exported ${filename}.`);
  }

  private async importFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = ""; // allow importing the same file again
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      this.refresh("That file is too large to be a map.");
      return;
    }
    try {
      const data = parseLevelData(JSON.parse(await file.text()));
      this.editor.replace(data);
      this.afterBulkChange(`Imported "${data.name}". Use Undo to go back.`);
    } catch (error) {
      this.refresh(error instanceof Error ? error.message : "Could not read that file.");
    }
  }

  private paint(tile: Point): void {
    if (!this.stroke) return;
    const path = this.stroke.last ? tilesBetween(this.stroke.last, tile) : [tile];
    for (const { x, y } of path) this.editor.apply(this.stroke.tool, x, y);
    this.stroke.last = tile;
    this.dirty = true;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.button !== 2) return;
    const tile = this.renderer.tileAt(event.clientX, event.clientY);
    if (!tile) return;
    event.preventDefault();
    this.canvas.setPointerCapture(event.pointerId);
    this.editor.beginStroke();
    this.stroke = {
      pointerId: event.pointerId,
      tool: event.button === 2 ? ERASE : (TOOLS[this.toolIndex]?.tool ?? ERASE),
      last: null,
    };
    this.paint(tile);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const tile = this.renderer.tileAt(event.clientX, event.clientY);
    if (tile?.x !== this.hover?.x || tile?.y !== this.hover?.y) {
      this.hover = tile;
      this.dirty = true;
    }
    if (this.stroke?.pointerId === event.pointerId && tile) this.paint(tile);
  };

  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (this.stroke?.pointerId !== event.pointerId) return;
    this.stroke = null;
    if (this.editor.endStroke()) this.persist();
    this.refresh();
  };

  private readonly onPointerLeave = (): void => {
    this.hover = null;
    this.dirty = true;
  };

  private describeTile({ x, y }: Point): string {
    const { level } = this.editor;
    let what: string;
    if (level.start.x === x && level.start.y === y) what = "start";
    else if (level.finish?.x === x && level.finish.y === y) what = "finish";
    else if (BLOCKING_GROUND.has(level.groundAt(x, y))) what = "water";
    else what = OBJECT_NAMES[level.objectAt(x, y)] ?? "empty";
    return `Tile ${String(x + 1)}, ${String(y + 1)}: ${what}`;
  }

  /** Keyboard cursor: arrows move it, Enter / Space applies the selected tool, Delete erases. */
  private readonly onCanvasKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { width, height } = this.editor.data;
    const step: Partial<Record<string, Point>> = {
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
    };

    const move = step[event.key];
    if (move) {
      event.preventDefault();
      const from = this.hover ?? { x: Math.floor(width / 2), y: Math.floor(height / 2) };
      this.hover = {
        x: Math.min(width - 1, Math.max(0, this.hover ? from.x + move.x : from.x)),
        y: Math.min(height - 1, Math.max(0, this.hover ? from.y + move.y : from.y)),
      };
      this.messageEl.textContent = this.describeTile(this.hover);
      this.dirty = true;
      return;
    }

    const isErase = event.key === "Delete" || event.key === "Backspace";
    if (!isErase && event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!this.hover) return;

    const tool = isErase ? ERASE : (TOOLS[this.toolIndex]?.tool ?? ERASE);
    this.editor.beginStroke();
    const changed = this.editor.apply(tool, this.hover.x, this.hover.y);
    if (this.editor.endStroke()) this.persist();
    this.refresh(changed ? this.describeTile(this.hover) : "Nothing can be placed there.");
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return;

    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === "z") {
      event.preventDefault();
      if (event.shiftKey) this.redo();
      else this.undo();
    } else if ((event.ctrlKey || event.metaKey) && key === "y") {
      event.preventDefault();
      this.redo();
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      const index = TOOL_KEYS.indexOf(event.key);
      if (event.key.length === 1 && index !== -1 && index < TOOLS.length) this.selectTool(index);
    }
  };
}
