import { Direction } from "../core/types";

const KEY_TO_DIRECTION: Readonly<Record<string, Direction>> = {
  ArrowDown: Direction.Down,
  ArrowLeft: Direction.Left,
  ArrowRight: Direction.Right,
  ArrowUp: Direction.Up,
  s: Direction.Down,
  a: Direction.Left,
  d: Direction.Right,
  w: Direction.Up,
};

const PREVENT_DEFAULT_KEYS = new Set(["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", " "]);

export interface KeyboardOptions {
  onEnter?: () => void;
  onSpace?: () => void;
  // Any other key (lower-cased), e.g. "r".
  onKey?: (key: string) => void;
}

/**
 * Tracks held direction keys. The most recently pressed key wins, so switching
 * direction while another key is still held feels responsive.
 */
export class Keyboard {
  private readonly held: Direction[] = [];
  private readonly options: KeyboardOptions;

  constructor(options: KeyboardOptions = {}) {
    this.options = options;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.clear);
  }

  // Direction currently requested, or null.
  get direction(): Direction | null {
    return this.held.at(-1) ?? null;
  }

  press(direction: Direction): void {
    this.release(direction);
    this.held.push(direction);
  }

  release(direction: Direction): void {
    const index = this.held.indexOf(direction);
    if (index !== -1) this.held.splice(index, 1);
  }

  destroy(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.clear);
    this.clear();
  }

  private readonly clear = (): void => {
    this.held.length = 0;
  };

  private static toDirection(key: string): Direction | undefined {
    return KEY_TO_DIRECTION[key.length === 1 ? key.toLowerCase() : key];
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (PREVENT_DEFAULT_KEYS.has(event.key)) event.preventDefault();
    if (event.repeat) return;

    const direction = Keyboard.toDirection(event.key);
    if (direction !== undefined) this.press(direction);
    else if (event.key === "Enter") this.options.onEnter?.();
    else if (event.key === " ") this.options.onSpace?.();
    else this.options.onKey?.(event.key.toLowerCase());
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const direction = Keyboard.toDirection(event.key);
    if (direction !== undefined) this.release(direction);
  };
}
