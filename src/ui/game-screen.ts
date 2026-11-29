import { FINISH_COUNTDOWN_SECONDS, type SkinId } from "../config";
import { Game } from "../core/game";
import type { Level } from "../core/level";
import { Direction } from "../core/types";
import { Keyboard } from "../input/keyboard";
import type { Assets } from "../render/assets";
import { Renderer } from "../render/renderer";
import { el } from "./dom";
import { startLoop } from "./loop";
import type { Screen } from "./screen";

const CONFETTI_SHAPES = ["square", "pentagram", "rectangle", "hexagram", "dodecagram", "wavy-line"];
const CONFETTI_COLORS = [
  "yellow",
  "white",
  "green",
  "blue",
  "red",
  "pink",
  "purple",
  "cyan",
  "orange",
];

function randomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}

function createConfetti(count = 90): HTMLElement {
  const confetti = el("div", { className: "confetti" });
  for (let i = 0; i < count; i++) {
    const piece = el("i", { className: randomItem(CONFETTI_SHAPES) });
    piece.style.setProperty("--speed", String(5 + Math.floor(Math.random() * 45)));
    piece.style.setProperty("--bg", randomItem(CONFETTI_COLORS));
    confetti.append(piece);
  }
  return el("div", { className: "confetti-container", attrs: { "aria-hidden": "true" } }, confetti);
}

export interface GameScreenConfig {
  level: Level;
  // Small caption under the title, e.g. the seed of a generated maze.
  subtitle: string | null;
  // Text of the button in the corner that leaves the game.
  exitLabel: string;
  // What happens after the finish countdown, e.g. "Next level".
  finishLabel: string;
}

export interface GameCallbacks {
  onExit: () => void;
  // Called when the finish countdown ends.
  onContinue: () => void;
}

export class GameScreen implements Screen {
  private readonly keyboard = new Keyboard();
  private readonly stopLoop: () => void;
  private readonly resizeObserver: ResizeObserver;
  private countdownTimer: number | undefined;

  constructor(
    private readonly root: HTMLElement,
    assets: Assets,
    skin: SkinId,
    private readonly config: GameScreenConfig,
    private readonly callbacks: GameCallbacks,
  ) {
    const { level } = config;

    const canvas = el("canvas", {
      attrs: { "aria-label": `${level.name}. Reach the exit at the top of the map.` },
    });
    const title = el("button", {
      className: "game__title",
      text: config.exitLabel,
      attrs: { type: "button" },
    });
    title.addEventListener("click", callbacks.onExit);

    const hud = el("div", { className: "game__hud" }, title);
    if (config.subtitle)
      hud.append(el("p", { className: "game__subtitle", text: config.subtitle }));

    root.replaceChildren(
      el(
        "main",
        { className: "game", attrs: { tabindex: "-1" } },
        el("h1", { className: "sr-only", text: level.name }),
        canvas,
        hud,
        this.createDpad(),
      ),
    );

    const game = new Game(level, {
      onFinish: () => {
        this.showFinish();
      },
    });
    const renderer = new Renderer(canvas, assets, skin);

    this.resizeObserver = new ResizeObserver(() => {
      renderer.resize(level.width, level.height);
    });
    this.resizeObserver.observe(canvas);
    renderer.resize(level.width, level.height);

    this.stopLoop = startLoop((delta) => {
      game.update(delta, this.keyboard.direction);
      renderer.render(game);
    });
  }

  destroy(): void {
    this.stopLoop();
    this.keyboard.destroy();
    this.resizeObserver.disconnect();
    window.clearInterval(this.countdownTimer);
  }

  // On-screen arrows, shown only on touch devices (see CSS).
  private createDpad(): HTMLElement {
    const buttons: [string, string, Direction][] = [
      ["up", "▲", Direction.Up],
      ["left", "◀", Direction.Left],
      ["right", "▶", Direction.Right],
      ["down", "▼", Direction.Down],
    ];
    const pad = el("div", { className: "dpad" });
    for (const [name, label, direction] of buttons) {
      const button = el("button", {
        className: `dpad__btn dpad__btn--${name}`,
        text: label,
        attrs: { type: "button", "aria-label": name },
      });
      const press = (event: Event): void => {
        event.preventDefault();
        this.keyboard.press(direction);
      };
      const release = (): void => {
        this.keyboard.release(direction);
      };
      button.addEventListener("pointerdown", press);
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("pointerleave", release);
      pad.append(button);
    }
    return pad;
  }

  private showFinish(): void {
    let seconds = FINISH_COUNTDOWN_SECONDS;
    // The visible countdown ticks every second; screen readers get one calm announcement instead.
    const text = el("div", { className: "finish-text", attrs: { "aria-hidden": "true" } });
    const announcement = el("p", {
      className: "sr-only",
      text: `Congratulations! ${this.config.finishLabel} in ${String(FINISH_COUNTDOWN_SECONDS)} seconds.`,
      attrs: { role: "status" },
    });
    const render = (): void => {
      text.textContent = `Congratulations!!! ${this.config.finishLabel} in ${String(seconds)}.`;
    };
    render();

    this.root.querySelector(".game")?.append(createConfetti(), text, announcement);

    this.countdownTimer = window.setInterval(() => {
      seconds -= 1;
      if (seconds > 0) {
        render();
        return;
      }
      window.clearInterval(this.countdownTimer);
      this.callbacks.onContinue();
    }, 1000);
  }
}
