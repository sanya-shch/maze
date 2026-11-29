import { cameraOffset, chooseTileSize } from "../core/camera";
import type { Game } from "../core/game";
import { objectTile } from "../core/autotile";
import { EMPTY_TILE, TILE_SOURCE_SIZE, tileSourceRect } from "../core/tileset";
import type { SkinId } from "../config";
import type { Assets } from "./assets";

const BACKGROUND = "#1b1b1b";
// The sprite is drawn slightly above its tile so the feet sit on the tile.
const PLAYER_LIFT = 0.4;

export interface RendererOptions {
  // Scale tiles so the whole world fits the canvas (used by the home screen).
  fitWorld?: boolean;
}

/**
 * Draws the visible part of the world to a canvas. The canvas is sized in
 * device pixels; all tile math uses integer sizes so there are no seams.
 */
export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly assets: Assets;
  private readonly options: RendererOptions;
  private skin: SkinId;
  private tileSize = 48;
  private vignette: CanvasGradient | null = null;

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

  // Call when the canvas element changes size (ResizeObserver).
  resize(worldColumns: number, worldRows: number): void {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    this.canvas.width = width;
    this.canvas.height = height;

    this.tileSize = this.options.fitWorld
      ? Math.max(1, Math.floor(Math.min(width / worldColumns, height / worldRows)))
      : chooseTileSize(width, height);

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

  render(game: Game): void {
    const { ctx, canvas, tileSize: ts } = this;
    const { level } = game;
    const { width, height } = canvas;

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, width, height);

    const position = game.position;
    const offsetX = Math.round(cameraOffset((position.x + 0.5) * ts, width, level.width * ts));
    const offsetY = Math.round(cameraOffset((position.y + 0.5) * ts, height, level.height * ts));

    const firstCol = Math.max(0, Math.floor(-offsetX / ts));
    const lastCol = Math.min(level.width - 1, Math.floor((width - offsetX) / ts));
    const firstRow = Math.max(0, Math.floor(-offsetY / ts));
    const lastRow = Math.min(level.height - 1, Math.floor((height - offsetY) / ts));

    for (let y = firstRow; y <= lastRow; y++) {
      for (let x = firstCol; x <= lastCol; x++) {
        this.drawTile(level.groundAt(x, y), offsetX + x * ts, offsetY + y * ts);
      }
    }

    // Objects are drawn row by row; the player is inserted at their own row so
    // trees south of the player cover them and trees north do not.
    const playerRow = Math.round(position.y);
    let playerDrawn = false;
    for (let y = firstRow; y <= lastRow; y++) {
      for (let x = firstCol; x <= lastCol; x++) {
        this.drawTile(objectTile(level, x, y) ?? EMPTY_TILE, offsetX + x * ts, offsetY + y * ts);
      }
      if (y === playerRow) {
        this.drawPlayer(game, offsetX, offsetY);
        playerDrawn = true;
      }
    }
    if (!playerDrawn) this.drawPlayer(game, offsetX, offsetY);

    if (this.vignette) {
      ctx.fillStyle = this.vignette;
      ctx.fillRect(0, 0, width, height);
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

  private drawPlayer(game: Game, offsetX: number, offsetY: number): void {
    const sheet = this.assets.skins.get(this.skin);
    if (!sheet) return;
    const ts = this.tileSize;
    const { x, y } = game.position;
    this.ctx.drawImage(
      sheet,
      game.animationFrame * TILE_SOURCE_SIZE,
      game.facing * TILE_SOURCE_SIZE,
      TILE_SOURCE_SIZE,
      TILE_SOURCE_SIZE,
      offsetX + Math.round(x * ts),
      offsetY + Math.round((y - PLAYER_LIFT) * ts),
      ts,
      ts,
    );
  }
}
