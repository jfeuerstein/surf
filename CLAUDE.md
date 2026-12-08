# Rampline

One-thumb portrait surf racer with cosmetic cases, shipped as an iPhone Home Screen PWA. Vite 8,
TypeScript, three.js r187, no backend. Design: `docs/DESIGN.md`. Gates and what is left:
`docs/PLAN.md`. Why things are the way they are: `docs/DECISIONS.md`. Models: `docs/ASSETS.md`.

## Commands

```bash
npm run dev          # vite on the LAN (open on the phone at http://<ip>:5173)
npm run check        # typecheck + tests + build: run before every commit
npm test             # vitest: sim, maps, odds/economy, bot (25 seeds per tier by default), lessons
npm run bot          # the M2 gate: bot on 200 generated seeds per tier (~35 s)
npx vite build && npm run shots   # headless iPhone screenshots into shots/ (fails on page errors)
PICK_SEEDS=1 SEEDS=60 npx vitest run test/seeds.test.ts   # rank candidate seeds for named maps
```

Pushing to `main` or the dev branch deploys to GitHub Pages (`.github/workflows/pages.yml`) at
`/surf/` after typecheck and tests pass. Pages must be set to Source: GitHub Actions.

## Layout

- `src/sim/`: the deterministic simulation. No three.js, no DOM, no `Math.sin/cos/atan2/random`.
  `phys.ts` constants, `player.ts` Source movement, `world.ts` swept-triangle ramps,
  `run.ts` a run (input log, gates, splits, respawn), `bot.ts` the autopilot, `fmath.ts` trig tables.
- `src/gen/`: `mapgen.ts` builds a map by riding it with the bot; `worker.ts`/`client.ts` run it off
  the main thread with a cache.
- `src/game/`: `session.ts` fixed-step loop (100 Hz) feeding the sim and the ghost, `input.ts`
  touch schemes, `tuning.ts` every feel constant and its slider range, `coach.ts` the run analyser
  (tips, height meter, results notes, Watch captions).
- `src/render/`: `view.ts` scene, cameras, first-person viewmodel; `showcase.ts` the menu stage
  (turntable, inspect, case opening); `rider.ts` surfer, board, trail, sticker; `models.ts` GLB
  loading; `skins.ts` deck pattern shader, suits, finishes; `themes.ts` per-world looks.
- `src/meta/`: `items.ts` catalog, `gacha.ts` odds and pity, `progress.ts` rewards, quests, pass,
  streak, feats (economy constants at the top), `maps.ts` named maps, Surf School courses and the
  Daily Wave, `school.ts` the lessons and their scoring, `state.ts` the save shape.
- `src/ui/`: DOM screens on `#ui` over the canvas. `app.ts` owns state and the loop; one file per tab;
  `school.ts` the Surf School sheets and lesson results.
- `src/save/store.ts`: IndexedDB, ghosts, export codes.
- `art/`: Blender Python per asset (`build.py`, `anim.py`, `export.py`) writing `public/models/*.glb`.

## Rules that are easy to break

- **Determinism.** Anything under `src/sim/` and `src/gen/` must give identical results on every
  device: only + − × ÷ and `Math.sqrt`, trig through `fmath.ts`, randomness through `rng.ts`
  (mulberry32), no `Date`, no iteration over object keys whose order could differ. `sim.test.ts`,
  `bot.test.ts` and `maps.test.ts` catch most slips (ghosts stop replaying exactly).
- **Changing physics or the generator changes every map and invalidates saved ghosts.** Bump
  `PHYS_VERSION` for physics changes. After a generator change run `npm run bot` and
  `test/maps.test.ts`; if a named map fails its tier band, re-pick seeds with `test/seeds.test.ts`
  and record it in DECISIONS.md.
- **Ghosts replay with their own assist and physics hash.** Never replay a log under different
  settings; `session.start` takes the ghost's assist.
- **Pointer events.** `#ui` is `pointer-events: none`; only real controls opt in. The canvas
  under it is the thumb zone in runs and the drag surface in menus. A new full-screen element
  that takes pointer events will kill steering.
- **No page scroll, zoom or edge swipes.** `main.ts` blocks touchmove and gestures except inside
  `.body, .modal-card, .chips, .pass, .scroll`, text areas and range inputs. A new scrollable list
  goes inside one of those (or gets the `scroll` class).
- **Cosmetics only.** Nothing from cases, the pass or quests may change physics or times.
- **Times with edited physics are custom** and never become records, medals or ghosts.
- **Economy changes:** run `test/meta.test.ts`; the first-session and scripted-month tests are the
  M8 and M5 gates.

## Models

Built headless with the Blender skill (`anthropic-skills:blender`, `bl.sh` runner). The contract
for every asset (origins, axes, bone and material names the code looks up, clip names, budgets) is
`docs/ASSETS.md`. Re-export with `art/<group>/<asset>/export.py`; each export reads the GLB back and
asserts clips and triangle counts. Blender is not installed in a fresh container: the skill's
`doctor` command installs it (about 30 s).

## Debugging aids

- `window.rampline` is the App: `.autopilot(true)` lets the bot drive, `.session.frame(dt)` steps
  time, `.save` is the live save (call `.commit()` after editing it).
- Me → Show frame rate. Me → Tune feel and physics for every constant.
- `COL_DEBUG`, `GEN_DEBUG` and `GEN_TRACE` flags in the sim and generator print collision and
  placement traces (off by default).
