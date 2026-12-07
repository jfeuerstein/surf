# Rampline: build plan and gate status

Milestones and gates come from the brief. "CI" means a test checks it on every push
(`.github/workflows/pages.yml` runs typecheck and the test suite before deploying). "Phone" means it
can only be judged on a real iPhone: see `docs/playtest.md` for the checklist.

| | Milestone | Gate | Status |
| --- | --- | --- | --- |
| M0 | Spike | 60 fps for 10 min on the phone | Phone. Frame-rate readout in settings to check it. |
| | | Thumb drag steers with no scroll, zoom or edge-swipe leaks | Built (touch/gesture blocking, edge guard). Phone. |
| | | Speed builds on a ramp the way it should | CI (`sim.test.ts`: grip, release, launch, no rampbugs). |
| M1 | Feel slice | Both schemes tried; 20 runs and you want a 21st | Both schemes and the tuning sheet are in. Phone. |
| M2 | Maps | Bot finishes 200/200 generated seeds | CI (`npm run bot`: 200/200 on every tier). |
| | | 12 named maps across three tiers | CI (`maps.test.ts`: 12 + 3 bonus, each validates). |
| M3 | Run loop | Ghosts replay frame-exact from input logs | CI (`sim.test.ts`, `bot.test.ts`, every named map's gold ghost). |
| | | Finish to retry under 3 s | Results appear on the finish frame; Retry reuses the loaded map (one tap). Phone. |
| M4 | Cases & locker | Odds and pity over 1M simulated pulls | CI (`meta.test.ts`). |
| | | Every item renders on the board and in inspect | Screenshot set (`npm run shots`). |
| M5 | Come-back layer | A scripted month on a fake clock pays out as designed | CI (`meta.test.ts`: streak 30, level ~33, pass done, ~136 cases). |
| M6 | Look & sound | Screenshot set signed off | Waiting on you (`shots/`). |
| | | Still 60 fps on device with audio | Phone. |
| M7 | App shell | Plays in airplane mode | Offline precache of all JS, CSS, models and icons. Phone. |
| | | Updates without losing saves | Saves live in IndexedDB, separate from the cache. Phone. |
| | | Restores from an export code | Built (Me → Export / Import). Phone. |
| M8 | Balance & first session | First case inside 3 min; first Barrel inside 15 | CI (`meta.test.ts`, 300 simulated first sessions). |
| M9 | Online | Server re-simulates replays | Not picked for v1. |

## Feature checklist from the brief

Done: thumb yaw, second scheme, tuning sheet, sensitivity and curve, edge guard, high chase, first
person with holdable viewmodel, instant restart, curated generator, stages and bonuses, hidden lines,
medal times, ghost duels (your best, Gold ghost), level and unlock drip, map stars, live splits, all
eight item types (stickers yes, charms deferred), roulette reveal, run drops, CS-ratio rarities with
shapes, wear, pattern seeds, visible pity, trade-ups, wax from duplicates, inspect (holdables, in run
and locker), cases and keys, Daily Wave, skill rank, collection book, feats, forgiving streak, daily
and weekly quests, first-runs bonus, free season pass, per-world themes, synthesised sound, speed FOV
and streaks, speed milestones, wind and board hiss, left-hand layout, save export code, Add to Home
Screen guide, quality and battery modes, screen stays awake, reduced motion.

Not done in v1:
- **Rival ghost.** The save has the setting; it currently falls back to the Gold ghost. Needs a
  rule for which ghost is "just ahead of you" (for example the bot run scaled to your best minus 2%).
- **Near-miss call-outs.** Milestone call-outs are in; "almost fell" needs a detector in the sim
  (low clearance over a ramp edge at speed).
- **Medal-gated tools.** Not built; the brief left the tools themselves undefined.
- **Charms.** Deferred (stickers cover the slot).
- **Item icons** are drawn in CSS/SVG, not rendered from the 3D models.

## Later (seasons)

From the brief, untouched: haptic ticks beyond milestones, practice mode, Endless Swell (the
generator already supports it), Zen mode, style runs, ramp paints, finishers, odometer variants,
featured cases, technique unlocks, Daily Wave share card, surf shop earnings, weekend events,
welcome-back gift, best-run slow-mo, break nudge.
