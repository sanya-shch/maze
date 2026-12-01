import { describe, expect, it } from "vitest";
import { LevelEditor, findSingleTrees, serializeLevel } from "../src/core/editor";
import { generateLevel } from "../src/core/generator";
import { parseLevel, parseLevelData } from "../src/core/level";
import { ObjectKind } from "../src/core/objects";
import { LEVELS } from "../src/data/levels";

const tree = { kind: "object", object: ObjectKind.TreeA } as const;
const rock = { kind: "object", object: ObjectKind.Rock } as const;
const erase = { kind: "object", object: ObjectKind.None } as const;

describe("LevelEditor", () => {
  it("creates a blank map that is already playable", () => {
    const editor = LevelEditor.blank(15, 15);
    expect(editor.validate()).toEqual([]);
    expect(() => parseLevel(editor.data)).not.toThrow();
  });

  it("clamps the size of a blank map", () => {
    expect(LevelEditor.blank(2, 1000).data).toMatchObject({ width: 7, height: 51 });
  });

  it("creates rectangular maps, including tall phone-friendly ones", () => {
    for (const [width, height] of [
      [11, 21],
      [15, 27],
      [21, 41],
      [7, 51],
      [51, 7],
      [10, 24], // even width
    ] as const) {
      const editor = LevelEditor.blank(width, height);
      expect(editor.data, `${width}x${height}`).toMatchObject({ width, height });
      expect(editor.data.ground).toHaveLength(height);
      expect(editor.data.ground.every((row) => row.length === width)).toBe(true);
      expect(editor.data.start.y).toBeGreaterThan(editor.data.finish!.y);
      expect(editor.validate()).toEqual([]);
      expect(() => parseLevel(JSON.parse(editor.toJSON()))).not.toThrow();
    }
  });

  it("clamps each side of a rectangular map separately", () => {
    expect(LevelEditor.blank(3, 30).data).toMatchObject({ width: 7, height: 30 });
    expect(LevelEditor.blank(30, 999).data).toMatchObject({ width: 30, height: 51 });
  });

  it("places and erases objects", () => {
    const editor = LevelEditor.blank(15, 15);
    expect(editor.apply(rock, 3, 3)).toBe(true);
    expect(editor.level.isBlocked(3, 3)).toBe(true);
    expect(editor.apply(rock, 3, 3)).toBe(false);
    expect(editor.apply(erase, 3, 3)).toBe(true);
    expect(editor.level.isBlocked(3, 3)).toBe(false);
  });

  it("ignores clicks outside the map, on water, and on start/finish", () => {
    const editor = LevelEditor.blank(15, 15);
    const { start, finish } = editor.data;
    expect(editor.apply(rock, -1, 3)).toBe(false);
    expect(editor.apply(rock, 15, 3)).toBe(false);
    expect(editor.apply(rock, 0, 0)).toBe(false); // water
    expect(editor.apply(rock, start.x, start.y)).toBe(false);
    expect(editor.apply(rock, finish!.x, finish!.y)).toBe(false);
  });

  it("moves start and finish, clearing the object underneath", () => {
    const editor = LevelEditor.blank(15, 15);
    editor.apply(rock, 4, 4);
    expect(editor.apply({ kind: "start" }, 4, 4)).toBe(true);
    expect(editor.data.start).toEqual({ x: 4, y: 4 });
    expect(editor.level.isBlocked(4, 4)).toBe(false);
    expect(editor.apply({ kind: "finish" }, 0, 0)).toBe(false); // water
    expect(editor.apply({ kind: "finish" }, 4, 4)).toBe(false); // the start
  });

  it("treats a whole stroke as one undo step, and supports redo", () => {
    const editor = LevelEditor.blank(15, 15);
    editor.beginStroke();
    editor.apply(rock, 3, 3);
    editor.apply(rock, 4, 3);
    editor.apply(rock, 5, 3);
    expect(editor.endStroke()).toBe(true);

    expect(editor.undo()).toBe(true);
    expect([3, 4, 5].every((x) => !editor.level.isBlocked(x, 3))).toBe(true);
    expect(editor.canUndo).toBe(false);

    expect(editor.redo()).toBe(true);
    expect([3, 4, 5].every((x) => editor.level.isBlocked(x, 3))).toBe(true);
  });

  it("does not record empty strokes", () => {
    const editor = LevelEditor.blank(15, 15);
    editor.beginStroke();
    editor.apply(rock, 0, 0); // water: rejected
    expect(editor.endStroke()).toBe(false);
    expect(editor.canUndo).toBe(false);
  });

  it("clears redo history after a new edit", () => {
    const editor = LevelEditor.blank(15, 15);
    editor.apply(rock, 3, 3);
    editor.undo();
    editor.apply(rock, 4, 4);
    expect(editor.canRedo).toBe(false);
  });

  it("reports an unreachable finish", () => {
    const editor = LevelEditor.blank(15, 15);
    const { finish } = editor.data;
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, 1],
    ] as const) {
      editor.apply(rock, finish!.x + dx, finish!.y + dy);
    }
    const issues = editor.validate();
    expect(issues.some((i) => i.severity === "error" && /no route/i.test(i.message))).toBe(true);
    expect(editor.hasErrors()).toBe(true);
  });

  it("warns about one-tile trees and accepts stacked ones", () => {
    const editor = LevelEditor.blank(15, 15);
    editor.apply(tree, 5, 5);
    expect(findSingleTrees(editor.level)).toEqual([{ x: 5, y: 5 }]);
    expect(editor.validate()).toEqual([expect.objectContaining({ severity: "warning" })]);
    editor.apply(tree, 5, 6);
    expect(editor.validate()).toEqual([]);
  });

  it("can start from a classic or generated level and keeps it playable", () => {
    for (const level of [LEVELS[0]!, generateLevel("tpl", "normal")]) {
      const editor = LevelEditor.fromLevel(level);
      expect(editor.data.id).toBe("custom");
      expect(editor.hasErrors()).toBe(false);
    }
  });

  it("renames safely", () => {
    const editor = LevelEditor.blank(9, 9);
    editor.rename("  My <b>Great</b> Map!! ");
    expect(editor.data.name).toBe("My <b>Great</b> Map!!");
    expect(editor.data.id).toBe("my-b-great-b-map");
    editor.rename("   ");
    expect(editor.data).toMatchObject({ name: "Custom map", id: "custom" });
    editor.rename("x".repeat(200));
    expect(editor.data.name.length).toBe(64);
    expect(editor.data.id.length).toBeLessThanOrEqual(32);
    expect(() => parseLevel(editor.data)).not.toThrow();
  });

  it("replace is undoable", () => {
    const editor = LevelEditor.blank(15, 15);
    editor.replace(LevelEditor.blank(9, 9).data);
    expect(editor.data.width).toBe(9);
    editor.undo();
    expect(editor.data.width).toBe(15);
  });
});

describe("serializeLevel", () => {
  it("round-trips through JSON and the validator", () => {
    const editor = LevelEditor.fromLevel(generateLevel("rt", "easy"));
    const text = editor.toJSON();
    expect(parseLevelData(JSON.parse(text))).toEqual(editor.data);
    expect(text.split("\n").length).toBeLessThan(80); // one row per line
    expect(serializeLevel(editor.data)).toBe(text);
  });
});

describe("parseLevelData", () => {
  it("keeps a map whose start is blocked, while parseLevel rejects it", () => {
    const editor = LevelEditor.blank(9, 9);
    const data = structuredClone(editor.data);
    (data.objects[data.start.y] as number[])[data.start.x] = ObjectKind.Rock;
    expect(() => parseLevelData(data)).not.toThrow();
    expect(() => parseLevel(data)).toThrow(/start/);
  });
});
