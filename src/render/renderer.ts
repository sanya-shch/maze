import { objectTile } from "../core/autotile";
import { cameraOffset, chooseTileSize } from "../core/camera";
import type { Game } from "../core/game";
import type { Level } from "../core/level";
import { EMPTY_TILE, TILE_SOURCE_SIZE, tileSourceRect } from "../core/tileset";
import type { Point } from "../core/types";
import type { SkinId } from "../config";
import type { Assets } from "./assets";

const BACKGROUND = "#1b1b1b";
// The sprite is drawn slightly above its tile so the feet sit on the tile.
const PLAYER_LIFT = 0.4;

export interface RendererOptions {
  // Scale tiles so the whole world fits the canvas (home screen, editor).
  fitWorld?: boolean;
}

export interface EditorOverlay {
  hover: Point | null;
  // Tiles to flag with a warning outline (e.g. one-tile trees).
  warnings: readonly Point[];
  showGrid: boolean;
}

interface Viewport {
  offsetX: number;
  offsetY: number;
  firstCol: number;
  lastCol: number;
  firstRow: number;
  lastRow: number;
}

/**
 * Draws a level to a canvas. The canvas is sized in device pixels; all tile math
 * uses integer sizes so there are no seams between tiles.
 */
export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly assets: Assets;
  private readonly options: RendererOptions;
  private skin: SkinId;
  private tileSize = 48;
  private vignette: CanvasGradient | null = null;
  // Where the world was drawn last time (editor hit-testing).
  private lastView = { offsetX: 0, offsetY: 0, columns: 1, rows: 1 };

  constructor(
    canvas: HTMLCanvasElement,
    assets: Assets,
    skin: SkinId,
    options: RendererOptions = {},
  ) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2D canvas is not supported");
    this.canvas = canvas;
    this.ctx = ctx;
    this.assets = assets;
    this.skin = skin;
    this.options = options;
  }

  setSkin(skin: SkinId): void {
    this.skin = skin;
  }

  // Call when the canvas element or the world size changes.
  resize(worldColumns: number, worldRows: number): void {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    this.canvas.width = width;
    this.canvas.height = height;

    this.tileSize = this.options.fitWorld
      ? Math.max(1, Math.floor(Math.min(width / worldColumns, height / worldRows)))
      : chooseTileSize(width, height, worldColumns, worldRows);

    const radius = Math.hypot(width, height) / 2;
    const gradient = this.ctx.createRadialGradient(
      width / 2,
      height / 2,
      radius * 0.45,
      width / 2,
      height / 2,
      radius,
    );
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(1, "rgba(0,0,0,0.35)");
    this.vignette = this.options.fitWorld ? null : gradient;
  }

  // Gameplay view: the camera follows the player.
  render(game: Game): void {
    const { ctx, canvas, tileSize: ts } = this;
    const { level } = game;
    const { width, height } = canvas;
    this.clear();

    const position = game.position;
    const view = this.viewport(
      level,
      Math.round(cameraOffset((position.x + 0.5) * ts, width, level.width * ts)),
      Math.round(cameraOffset((position.y + 0.5) * ts, height, level.height * ts)),
    );
    this.drawGround(level, view);
    // The player is inserted at their own row, so objects south of the player
    // cover them and objects north of the player do not.
    const playerRow = Math.round(position.y);
    const drawPlayer = (): void => {
      this.drawSprite(position, game.facing, game.animationFrame, view);
    };
    this.drawObjects(level, view, (row) => {
      if (row === playerRow) drawPlayer();
    });
    // The player's row can lie outside the drawn rows (edge cases while the camera is clamped).
    if (playerRow < view.firstRow || playerRow > view.lastRow) drawPlayer();

    if (this.vignette) {
      ctx.fillStyle = this.vignette;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // Editor view: the whole map is centered and fitted, with a grid and markers.
  renderEditor(level: Level, overlay: EditorOverlay): void {
    const { ctx, canvas, tileSize: ts } = this;
    this.clear();

    const view = this.viewport(
      level,
      Math.round((canvas.width - level.width * ts) / 2),
      Math.round((canvas.height - level.height * ts) / 2),
    );
    this.lastView = {
      offsetX: view.offsetX,
      offsetY: view.offsetY,
      columns: level.width,
      rows: level.height,
    };

    this.drawGround(level, view);
    this.drawObjects(level, view);

    if (overlay.showGrid && ts >= 12) {
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= level.width; x++) {
        const px = view.offsetX + x * ts + 0.5;
        ctx.moveTo(px, view.offsetY);
        ctx.lineTo(px, view.offsetY + level.height * ts);
      }
      for (let y = 0; y <= level.height; y++) {
        const py = view.offsetY + y * ts + 0.5;
        ctx.moveTo(view.offsetX, py);
        ctx.lineTo(view.offsetX + level.width * ts, py);
      }
      ctx.stroke();
    }

    // start: the character, standing
    this.drawSprite(level.start, 0, 1, view);
    // finish: a gold marker
    if (level.finish) this.drawFinishMarker(level.finish, view);

    ctx.lineWidth = Math.max(2, Math.round(ts / 12));
    ctx.strokeStyle = "#ffb300";
    for (const tile of overlay.warnings) {
      this.outlineTile(tile, view, ctx.lineWidth);
    }
    if (overlay.hover) {
      ctx.strokeStyle = "#ffffff";
      this.outlineTile(overlay.hover, view, ctx.lineWidth);
    }
  }

  // Tile under a pointer position (editor), or null if outside the map.
  tileAt(clientX: number, clientY: number): Point | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const px = (clientX - rect.left) * (this.canvas.width / rect.width);
    const py = (clientY - rect.top) * (this.canvas.height / rect.height);
    const { offsetX, offsetY, columns, rows } = this.lastView;
    const x = Math.floor((px - offsetX) / this.tileSize);
    const y = Math.floor((py - offsetY) / this.tileSize);
    return x >= 0 && y >= 0 && x < columns && y < rows ? { x, y } : null;
  }

  private clear(): void {
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.fillStyle = BACKGROUND;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private viewport(level: Level, offsetX: number, offsetY: number): Viewport {
    const ts = this.tileSize;
    const { width, height } = this.canvas;
    return {
      offsetX,
      offsetY,
      firstCol: Math.max(0, Math.floor(-offsetX / ts)),
      lastCol: Math.min(level.width - 1, Math.floor((width - offsetX) / ts)),
      firstRow: Math.max(0, Math.floor(-offsetY / ts)),
      lastRow: Math.min(level.height - 1, Math.floor((height - offsetY) / ts)),
    };
  }

  private drawGround(level: Level, view: Viewport): void {
    const ts = this.tileSize;
    for (let y = view.firstRow; y <= view.lastRow; y++) {
      for (let x = view.firstCol; x <= view.lastCol; x++) {
        this.drawTile(level.groundAt(x, y), view.offsetX + x * ts, view.offsetY + y * ts);
      }
    }
  }

  // Objects row by row; `afterRow` lets the caller draw something between rows.
  private drawObjects(level: Level, view: Viewport, afterRow?: (row: number) => void): void {
    const ts = this.tileSize;
    for (let y = view.firstRow; y <= view.lastRow; y++) {
      for (let x = view.firstCol; x <= view.lastCol; x++) {
        const tile = objectTile(level, x, y);
        if (tile !== null) this.drawTile(tile, view.offsetX + x * ts, view.offsetY + y * ts);
      }
      afterRow?.(y);
    }
  }

  private drawTile(id: number, dx: number, dy: number): void {
    if (id === EMPTY_TILE) return;
    const { sx, sy } = tileSourceRect(id);
    this.ctx.drawImage(
      this.assets.tileset,
      sx,
      sy,
      TILE_SOURCE_SIZE,
      TILE_SOURCE_SIZE,
      dx,
      dy,
      this.tileSize,
      this.tileSize,
    );
  }

  private drawSprite(position: Point, facing: number, frame: number, view: Viewport): void {
    const sheet = this.assets.skins.get(this.skin);
    if (!sheet) return;
    const ts = this.tileSize;
    this.ctx.drawImage(
      sheet,
      frame * TILE_SOURCE_SIZE,
      facing * TILE_SOURCE_SIZE,
      TILE_SOURCE_SIZE,
      TILE_SOURCE_SIZE,
      view.offsetX + Math.round(position.x * ts),
      view.offsetY + Math.round((position.y - PLAYER_LIFT) * ts),
      ts,
      ts,
    );
  }

  private drawFinishMarker(tile: Point, view: Viewport): void {
    const { ctx, tileSize: ts } = this;
    const cx = view.offsetX + (tile.x + 0.5) * ts;
    const cy = view.offsetY + (tile.y + 0.5) * ts;
    const r = ts * 0.38;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fillStyle = "rgba(255, 215, 0, 0.85)";
    ctx.fill();
    ctx.lineWidth = Math.max(1, Math.round(ts / 16));
    ctx.strokeStyle = "#7a5d00";
    ctx.stroke();
  }

  private outlineTile(tile: Point, view: Viewport, lineWidth: number): void {
    const ts = this.tileSize;
    const inset = lineWidth / 2;
    this.ctx.strokeRect(
      view.offsetX + tile.x * ts + inset,
      view.offsetY + tile.y * ts + inset,
      ts - lineWidth,
      ts - lineWidth,
    );
  }
}
