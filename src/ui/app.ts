import { LevelEditor } from "../core/editor";
import type { Level } from "../core/level";
import { LEVELS } from "../data/levels";
import {
  type Difficulty,
  DIFFICULTIES,
  generateLevel,
  isDifficulty,
  normalizeSeed,
  randomSeed,
} from "../core/generator";
import { loadAssets, type Assets } from "../render/assets";
import { DEFAULT_DIFFICULTY, loadDifficulty, loadDraft, loadSkin } from "../storage";
import { el } from "./dom";
import { EditorScreen } from "./editor-screen";
import { GameScreen, type GameScreenConfig } from "./game-screen";
import { HomeScreen } from "./home-screen";
import type { Screen } from "./screen";

const APP_TITLE = "The MAZE Game";

type Session =
  | { kind: "classic"; index: number }
  | { kind: "random"; seed: string; difficulty: Difficulty }
  | { kind: "test"; level: Level };

function createLoader(): HTMLElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  circle.setAttribute("cx", "70");
  circle.setAttribute("cy", "70");
  circle.setAttribute("r", "70");
  svg.append(circle);
  return el(
    "div",
    { className: "loader", attrs: { role: "status", "aria-label": "Loading" } },
    svg,
  );
}

// `?seed=abc123&difficulty=hard` opens that exact maze. Both values are validated.
function sharedSession(): Session | null {
  const params = new URLSearchParams(window.location.search);
  const seed = normalizeSeed(params.get("seed"));
  if (!seed) return null;
  const difficulty = params.get("difficulty");
  return {
    kind: "random",
    seed,
    difficulty: isDifficulty(difficulty) ? difficulty : DEFAULT_DIFFICULTY,
  };
}

// Owns the current screen and switches between them.
export class App {
  private current: Screen | null = null;
  private assets: Assets | null = null;
  // Kept between screens so a test play returns to the same unsaved map.
  private editor: LevelEditor | null = null;

  constructor(private readonly root: HTMLElement) {}

  async start(): Promise<void> {
    this.root.replaceChildren(createLoader());
    try {
      this.assets = await loadAssets();
    } catch (error) {
      console.error(error);
      this.root.replaceChildren(
        el("p", {
          className: "fatal",
          text: "Could not load game assets. Please reload the page.",
        }),
      );
      return;
    }
    const shared = sharedSession();
    if (shared) this.showGame(shared);
    else this.showHome();
  }

  private show(title: string, create: (assets: Assets) => Screen): void {
    if (!this.assets) return;
    this.current?.destroy();
    this.current = create(this.assets);
    document.title = title === APP_TITLE ? APP_TITLE : `${title} · ${APP_TITLE}`;
    // The old screen's DOM is gone, so focus would fall back to <body>: move it to the new screen.
    this.root.querySelector("main")?.focus({ preventScroll: true });
  }

  showHome(): void {
    this.show(
      APP_TITLE,
      (assets) =>
        new HomeScreen(this.root, assets, loadSkin(), loadDifficulty(), {
          onPlay: () => {
            this.showGame({ kind: "classic", index: 0 });
          },
          onRandom: (difficulty) => {
            this.showGame({ kind: "random", seed: randomSeed(), difficulty });
          },
          onEditor: () => {
            this.showEditor();
          },
        }),
    );
  }

  private showEditor(): void {
    this.editor ??= new LevelEditor(loadDraft() ?? LevelEditor.blank(27, 27).data);
    const editor = this.editor;
    this.show(
      "Map editor",
      (assets) =>
        new EditorScreen(this.root, assets, loadSkin(), editor, {
          onExit: () => {
            this.showHome();
          },
          onTest: (level) => {
            this.showGame({ kind: "test", level });
          },
        }),
    );
  }

  private showGame(session: Session): void {
    const { config, onContinue, onExit } = this.describe(session);
    this.show(config.level.name, (assets) => {
      return new GameScreen(this.root, assets, loadSkin(), config, {
        onExit:
          onExit ??
          (() => {
            this.showHome();
          }),
        onContinue,
      });
    });
  }

  private describe(session: Session): {
    config: GameScreenConfig;
    onContinue: () => void;
    onExit?: () => void;
  } {
    if (session.kind === "test") {
      return {
        config: {
          level: session.level,
          subtitle: "Test play",
          exitLabel: "← Back to editor",
          finishLabel: "Back to the editor",
        },
        onContinue: () => {
          this.showEditor();
        },
        onExit: () => {
          this.showEditor();
        },
      };
    }

    if (session.kind === "random") {
      return {
        config: {
          level: generateLevel(session.seed, session.difficulty),
          subtitle: `Seed ${session.seed} · ${DIFFICULTIES[session.difficulty].label}`,
          exitLabel: "The MAZE Game",
          finishLabel: "Next maze",
        },
        onContinue: () => {
          this.showGame({ kind: "random", seed: randomSeed(), difficulty: session.difficulty });
        },
      };
    }

    const level = LEVELS[session.index];
    if (!level) throw new Error(`Unknown level index: ${session.index}`);
    const isLast = session.index === LEVELS.length - 1;
    return {
      config: {
        level,
        subtitle: null,
        exitLabel: "The MAZE Game",
        finishLabel: isLast ? "To the main one" : "Next level",
      },
      onContinue: () => {
        if (isLast) this.showHome();
        else this.showGame({ kind: "classic", index: session.index + 1 });
      },
    };
  }
}
