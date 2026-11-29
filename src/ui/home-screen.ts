import type { SkinId } from "../config";
import { DIFFICULTIES, type Difficulty } from "../core/generator";
import { Game } from "../core/game";
import { START_LEVEL } from "../data/levels";
import { Keyboard } from "../input/keyboard";
import type { Assets } from "../render/assets";
import { Renderer } from "../render/renderer";
import { nextDifficulty, nextSkin, saveDifficulty, saveSkin } from "../storage";
import { el } from "./dom";
import { startLoop } from "./loop";
import type { Screen } from "./screen";

function titleLine(value: string): HTMLElement {
  const line = el("div", { className: "text", attrs: { "aria-hidden": "true" } });
  for (let i = 0; i < value.length; i++) {
    const char = value.charAt(i); // the title is plain ASCII
    const letter = el(
      "div",
      { className: "letter" },
      el("span", { className: "source", text: char }),
      el("span", { className: "shadow", text: char }),
      el("span", { className: "overlay", text: char }),
    );
    letter.style.setProperty("--delay", `${i * 0.2}s`);
    line.append(letter);
  }
  return line;
}

export interface HomeCallbacks {
  onPlay: () => void;
  onRandom: (difficulty: Difficulty) => void;
  onEditor: () => void;
}

export class HomeScreen implements Screen {
  private readonly keyboard: Keyboard;
  private readonly stopLoop: () => void;
  private readonly resizeObserver: ResizeObserver;

  constructor(
    root: HTMLElement,
    assets: Assets,
    private skin: SkinId,
    private difficulty: Difficulty,
    callbacks: HomeCallbacks,
  ) {
    const button = (text: string): HTMLButtonElement =>
      el("button", { className: "btn", text, attrs: { type: "button" } });

    const canvas = el("canvas", {
      attrs: { "aria-label": "Starting clearing. Walk around with the arrow keys." },
    });
    const playButton = button("Play");
    const randomButton = button("Random maze");
    const difficultyButton = button("");
    const editorButton = button("Map editor");
    const skinButton = button("Change skin");
    const renderDifficulty = (): void => {
      difficultyButton.textContent = `Difficulty: ${DIFFICULTIES[this.difficulty].label}`;
    };
    renderDifficulty();

    root.replaceChildren(
      el(
        "main",
        { className: "home", attrs: { tabindex: "-1" } },
        el(
          "h1",
          { className: "title-block", attrs: { "aria-label": "The MAZE Game" } },
          titleLine("The"),
          titleLine("MAZE"),
          titleLine("Game"),
        ),
        el("div", { className: "home__zone" }, canvas),
        el(
          "div",
          { className: "home__actions" },
          playButton,
          randomButton,
          difficultyButton,
          editorButton,
          skinButton,
        ),
        el("p", {
          className: "info",
          text: "SPACE: change skin | ENTER: play | R: random maze | E: map editor",
        }),
      ),
    );

    const game = new Game(START_LEVEL);
    const renderer = new Renderer(canvas, assets, skin, { fitWorld: true });
    const { width, height } = START_LEVEL;

    const changeSkin = (): void => {
      this.skin = nextSkin(this.skin);
      saveSkin(this.skin);
      renderer.setSkin(this.skin);
    };
    const changeDifficulty = (): void => {
      this.difficulty = nextDifficulty(this.difficulty);
      saveDifficulty(this.difficulty);
      renderDifficulty();
    };
    const playRandom = (): void => {
      callbacks.onRandom(this.difficulty);
    };

    this.keyboard = new Keyboard({
      onEnter: callbacks.onPlay,
      onSpace: changeSkin,
      onKey: (key) => {
        if (key === "r") playRandom();
        else if (key === "e") callbacks.onEditor();
      },
    });
    playButton.addEventListener("click", callbacks.onPlay);
    randomButton.addEventListener("click", playRandom);
    difficultyButton.addEventListener("click", changeDifficulty);
    editorButton.addEventListener("click", callbacks.onEditor);
    skinButton.addEventListener("click", changeSkin);

    this.resizeObserver = new ResizeObserver(() => {
      renderer.resize(width, height);
    });
    this.resizeObserver.observe(canvas);
    renderer.resize(width, height);

    this.stopLoop = startLoop((delta) => {
      game.update(delta, this.keyboard.direction);
      renderer.render(game);
    });
  }

  destroy(): void {
    this.stopLoop();
    this.keyboard.destroy();
    this.resizeObserver.disconnect();
  }
}
