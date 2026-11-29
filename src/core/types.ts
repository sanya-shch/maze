export interface Point {
  readonly x: number;
  readonly y: number;
}

// Values double as the row index of the direction in a skin sprite sheet.
export const Direction = { Down: 0, Left: 1, Right: 2, Up: 3 } as const;
export type Direction = (typeof Direction)[keyof typeof Direction];

export const DIRECTION_VECTORS: Readonly<Record<Direction, Point>> = {
  [Direction.Down]: { x: 0, y: 1 },
  [Direction.Left]: { x: -1, y: 0 },
  [Direction.Right]: { x: 1, y: 0 },
  [Direction.Up]: { x: 0, y: -1 },
};
