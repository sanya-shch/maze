# The MAZE Game

A pixel-art forest maze for the browser: find the way from the bottom of the island to the exit at the top.
Play the bundled levels, get a fresh random maze from a seed in three difficulties, or paint your own island in the built-in map editor and share it as a JSON file.

Written in plain **TypeScript** with **Canvas 2D** and bundled with **Vite**; the only runtime dependency is a self-hosted font. Works with keyboard, mouse and touch, on phones and desktops.

![Home](docs/screenshots/main.png)
![Game](docs/screenshots/game.png) 
![Editor](docs/screenshots/editor.png)

## Features

- **Scrolling camera.** The player stays centered and the world moves; near the map border the camera stops and the player walks to the edge.
- **Responsive.** The tile size adapts to the viewport, so a phone and a 4K monitor show a similar amount of world, and a small map always covers the screen. HiDPI aware. Touch devices get an on-screen D-pad in its own strip, so it never covers the player.
- **Seeded maze generator.** Recursive backtracker (plus optional loops) with three difficulties. Every maze is solvable, reproducible from its seed, and has a decorated clearing at the start and at the finish. Open a specific maze with `?seed=abc123&difficulty=hard`.
- **Semantic objects + autotiling.** Maps say _what_ is on a tile (tree, rock, bush, log); the renderer picks the sprite. Trees of any height are drawn as crown / body / trunk, and the player is depth-sorted against objects.
- **Map editor** (`E` on the home screen). Paint objects _and terrain_ (water / grass, with shores drawn automatically), move the start and finish, undo/redo, start from a blank map of any size (square or tall portrait maps for phones), a random maze or a classic level, test-play, and import/export JSON. Maps are validated (reachable finish; one-tile trees and one-tile-wide strips of land are flagged) and autosaved as a draft.
- **Keyboard, touch and mouse.** Arrows / WASD or the D-pad to play; the editor is fully keyboard operable too.

## Controls

| Where       | Keys                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------- |
| Game        | Arrow keys or WASD to walk; on touch devices use the on-screen D-pad                              |
| Home screen | `Enter` play · `R` random maze · `E` map editor · `Space` change skin                             |
| Editor      | see [Map editor notes](#map-editor-notes); `1`–`9`, `0`, `W`, `G` pick tools, `Ctrl+Z` / `Ctrl+Y` |

## Getting started

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev        # dev server
npm run build      # typecheck + production build into dist/
npm run preview    # serve the production build
```

| Script                            | What it does                                           |
| --------------------------------- | ------------------------------------------------------ |
| `npm test`                        | unit tests (vitest)                                    |
| `npm run typecheck`               | `tsc --noEmit` with strict options                     |
| `npm run lint` / `lint:fix`       | ESLint, strict type-checked rules                      |
| `npm run format` / `format:check` | Prettier                                               |
| `npm run check`                   | typecheck + lint + format check + tests (what CI runs) |

## Project layout

```
src/
  core/      level model + validation, autotiling, generator, pathfinding,
             editor logic, game state, camera math (no DOM)
  render/    asset loading, canvas renderer (game view and editor view)
  input/     keyboard handling
  ui/        screens (home, game, editor), tiny DOM helper, game loop
  data/      bundled level JSON files
  styles/    plain CSS
tests/       vitest unit tests
```

The game logic in `src/core` has no DOM access, so it is unit tested directly (movement, camera, autotiling, generator, editor). Rendering and screens are thin layers on top.

## How the generator works

Mazes live on a lattice: cells on odd coordinates, walls on the tiles between them. A recursive backtracker carves a perfect maze (exactly one route between any two cells), then `braid` removes a few extra walls to add loops on easier settings. A 3×2-cell plaza is opened at the start and at the finish; only wall _posts_ are used as decoration there, so decoration can never block a route. Vertical wall runs become tree stacks (2–5 tall), everything else becomes rocks, bushes or logs. Several layouts are tried and the first with a long enough route is kept. Tests check, over many seeds and all difficulties, that mazes are deterministic, solvable and fully connected.

## Map editor notes

- One pointer stroke is one undo step; fast strokes are interpolated so they leave no gaps.
- Keyboard: Tab to the map, arrows move the cursor, Enter / Space places the selected tool, Delete erases, `1`–`9`/`0` pick object tools, `W` / `G` pick water / grass, Ctrl+Z / Ctrl+Y undo / redo.
- **Map size:** type a width and a height (7–51 tiles each) and press _New blank map_, or pick a template such as _Blank 11×21 (portrait, phone)_. Tall, narrow maps fit a phone held upright; start and finish stay at the bottom and top centre. Creating a map is undoable.
- The palette has two rows: **Objects** (trees, rocks, ..., start, finish) and **Terrain** (water, grass). Right click erases an object.
- Terrain is painted as plain water or grass; the shore tiles (edges, outer and inner corners) are recomputed for the painted tile and its eight neighbours (`src/core/terrain.ts`), and the map border counts as water. The autotiler reproduces the bundled maps and every generated island exactly (tested). Land that is only one tile wide has no shore art in the tileset, so the editor flags it with a warning.
- Water is an obstacle: painting it removes the object on that tile, and it cannot be placed on the start or the finish. Grass can also be painted outside the island template to grow the land.
- Objects can only be placed on land, never on the start or finish.
- Exported files are plain level v2 JSON with one grid row per line, so they diff well in git.

## Level format (v2)

```jsonc
{
  "version": 2,
  "id": "1",
  "name": "Level 1",
  "tileset": "forest",
  "width": 27,
  "height": 27,
  "start": { "x": 13, "y": 25 },
  "finish": { "x": 13, "y": 0 },
  "ground": [[/* tileset ids, row-major: 8 is water, 17 is grass, the rest are shore tiles */]],
  "objects": [[/* ObjectKind: 0 none, 1-2 tree, 3 rock, 4 bush, 5 pebble, 6 shrub, 7 log */]],
}
```

Shore tiles are derived from the water around them (see `src/core/terrain.ts`), so a hand-written file only needs correct water and grass; the editor recomputes the shores of every tile you touch.

## Quality

- TypeScript in strict mode (`noUncheckedIndexedAccess`, `noUnusedLocals`, ...) and ESLint's strict type-checked rule set; formatting by Prettier.
- GitHub Actions runs typecheck, lint, format check, tests, build and `npm audit` on Node 22 and 24 for every push and pull request. Dependabot keeps dependencies and actions up to date.

## Security and privacy

- All external data is treated as untrusted and validated before use: bundled and imported levels (`parseLevelData`), the seed in the URL (`a-z0-9`, up to 16 characters), editor drafts and settings read from `localStorage`. Imports are size-limited.
- The DOM is built with `textContent` / `setAttribute` only; there is no `innerHTML`.
- Production builds ship a strict Content-Security-Policy (`default-src 'self'`, no inline scripts or styles, no third-party origins).
- The font (Raleway) is self-hosted, so the game makes no requests to third-party servers.
- One runtime dependency (the Raleway font package, bundled at build time); `npm audit` is clean.

## Accessibility

- Text and controls meet WCAG AA contrast; keyboard focus is always visible and moves to the new screen when you switch screens; each screen sets the page title and has a heading.
- The finish is announced once to screen readers (the visible countdown is hidden from them); confetti and title animations respect `prefers-reduced-motion`.
- The editor canvas is operable with the keyboard and announces the tile under the cursor.
- Automated check: axe-core reports no violations on the home, game and editor screens. The game itself is a visual, real-time maze and is not playable with a screen reader alone.
