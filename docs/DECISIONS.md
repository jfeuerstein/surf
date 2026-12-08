# Rampline: decisions

Choices made while building that the brief did not settle, or where the build departs from it.
Newest at the bottom.

## Ramps are generated at runtime, not modelled in Blender
Every other model comes from Blender. Ramp faces are the physics: the sim collides against the exact
triangles the generator lays down, ghosts replay against them, and the Daily Wave makes a new map
every day. Modelling them would mean a second source of truth that can drift from the collision. The
renderer builds ramp meshes from the same data the sim uses; Blender supplies the scenery kit around
them.

## Analytic ramps instead of three-mesh-bvh
The brief named three-mesh-bvh. Each ramp is two to four triangles swept along a spline, so the sim
sweeps the hull against analytic triangles (exact Minkowski hull) with a per-ramp bounding box test.
This keeps the sim free of three.js, deterministic, and testable in Node. three-mesh-bvh is not a
dependency.

## The generator rides its own maps
`gen/mapgen.ts` places each ramp where the bot actually lands, then validates the finished map with a
fresh bot run at 0% assist. That run is the gold medal time and is stored as `map.author`, which the
game shows as the Gold ghost. This is how M2's "200 of 200 seeds" holds by construction rather than by
filtering out bad seeds.

## Ghosts carry their assist and physics hash
A ghost only replays exactly with the physics and assist it was recorded with. Saved bests store both;
a best set under different physics (an edited tuning sheet, a future PHYS_VERSION) is not offered as a
ghost, and the Gold ghost is used instead. Times set with edited physics are marked custom and never
become records or medals.

## Map generation runs in a Web Worker
Generating a tier 3 map takes a few hundred ms (the bot rides it twice). `gen/client.ts` runs it in a
worker with a cache, prefetches the next maps when idle, and falls back to the main thread if workers
fail. The attract run and `play()` are guarded by a sequence number so a slow load never replaces a
newer one.

## Named-map seeds were picked by a script
`test/seeds.test.ts` (run with `PICK_SEEDS=1`) scores candidate seeds per tier on bot time inside the
tier band, hidden lines, and how much the course turns, and prints the best. The chosen seeds are in
`src/meta/maps.ts`; `test/maps.test.ts` pins them. Changing the generator changes every map, so
re-run both tests after any generator change and expect to re-pick seeds.

## Hidden ramps: fixed placement, lower chance
Hidden ramps were almost never placed because the overlap check counted the parent ramp. With that
fixed, the original chances (30/40/50%) cluttered the courses, so they are 12/15/20% per ramp.

## Everyone starts with a stock Flip Comb
Holdables are Golden (0.26%), so most players would never see inspect. The starter kit includes
"Flip Comb | Stock" (rarity Foam, no wear) so the hand button, the first-person viewmodel and the
locker inspect work from the first run. It does not count for the "Pocket Gold" feat (Golden only).

## Economy: generous on purpose
`xpForLevel = 220 + 150 × (level − 1)` and `PASS_TIER_XP = 2400`. The scripted month in
`meta.test.ts` lands at level ~33, the pass finished, ~136 cases opened. Coins pile up faster than
there is anything to spend them on; that is intended for v1 (no shop beyond cases and freezes) and is
the first knob to turn if it feels cheap. All constants are at the top of `src/meta/progress.ts`.

## Medal quests count any medal
The weekly "earn 6 medals" quest originally counted only new stars, which became impossible once a
player had gold everywhere. Any medal on a finish now counts.

## Charms deferred
The brief listed stickers and charms together. Stickers are in; charms (a dangling model on the
board) need a physics-free swing and another model, and were cut for v1.

## Stickers are decals projected onto the deck
The deck pattern is a shader, so a sticker cannot be painted into a texture. It is a
`DecalGeometry` projected straight down onto the board's `Deck` mesh near the tail, which follows the
rocker and concave of each shape. The sticker art is a canvas texture (disc, white die-cut border,
the glyph), cached per look. Picking a sticker in the locker shows it on your equipped board.

## Blender clips are shifted to start at zero
The asset contract has clips start at frame 1, which the glTF exporter writes as t = 1/30 s. The
loader shifts any clip whose first key is under 0.1 s back to zero so loops do not hitch
(`startClipsAtZero` in `src/render/clips.ts`). Each track gets its own shifted copy of its key times:
GLTFLoader shares one times array between every track keyed on the same frames, and the first version
shifted in place, so a shared array moved once per track. Clips came out truncated (the rider's 2 s
ride looped at 1.43 s with a pop, `land` had no length, holdable inspects were cut short) until
`test/clips.test.ts` pinned it.

## Hook Key clips the glove in first person
The Hook Key's ring sits where the glove's index finger closes. The viewmodel uses the same grip for
all holdables; Hook Key needs either a per-model offset or an index-finger pose in the glove. Visible
only in first person, mostly during inspect.

## Left-hand layout mirrors buttons only
Steering already works anywhere in the lower part of the screen, so a left thumb needs no change to
controls. The left-hand setting swaps the run's top button groups so camera and inspect sit on the
left.

## Item icons: 3D studio shots for objects, SVG for effects
Replaces "item icons are CSS and SVG". Boards, holdables, suits and cases are rendered once each by a
small offscreen three.js renderer (`src/render/thumbs.ts`) with one studio rig, one pose per type
and the game's tone mapping, cached as blob URLs and queued one per frame. The renderer's context
is released after a few idle seconds because iOS allows only a few live WebGL contexts. Effect items
are drawn as themselves in SVG (trail ribbon off a stock board, die-cut sticker, nameplate, mini
profile header, the real speedometer widget). The CSS gradient stand-ins were the most "placeholder"
thing in the game.

## One art direction, written down
`docs/ART.md` came out of four research passes (art direction, collectibles, rendering technique,
game UI). Everything visual is checked against it: five inks and one accent per world, fog equal to
the horizon, the ocean always below, full saturation only for rider, trail, lips and gates.

## Neutral tone mapping and one shared atmosphere chunk
ACES shifted the picked palette (oranges to yellow, cyans to white). Khronos PBR Neutral keeps
colours as picked and only compresses highlights. Custom shaders include `tonemapping_fragment`
before fog, as three does. Fog, sun and rim live in one set of uniforms (`src/render/look.ts`) used by
ramps, sea, spray and, through `stylize()`, every GLB material, so nothing reads as pasted in.

## stylize() patches MeshStandardMaterial instead of replacing it
Banded half-Lambert light plus a rim is patched into the standard shader at one line
(`dotNL` in `lights_physical_pars_fragment`), so metals keep environment reflections and the deck
pattern's own `onBeforeCompile` still runs. If a three upgrade renames that line, `stylize` warns at
load and the game falls back to plain PBR light.

## Scenery rises from the sea
Floating islands and crystals read as generic fantasy. Scenery is now sea stacks, arches,
headlands, a lighthouse and buoys standing on a sea plane placed 2600 units below the lowest ramp.
Pieces near the route are scaled down so they stay 40 m under the course and never block a line.

## The CS rarity ladder stays
The research suggested a green/blue/purple ladder. The game keeps Foam grey, Reef blue, Barrel
purple, Tsunami pink-red and Golden gold because it maps to the CS ladder players already read, and
because the world palettes never use those colours (rarity is the only place they appear).

## Interface: ink, sand, one signal colour
The glass panels, teal/pink neon and system font were the clearest "AI default" tells. The interface
is now opaque ink chrome and sand cards, one signal orange for the main action and for "you", Barlow
Condensed italics for headings and numbers, 7° skewed plates (a pseudo-element, so italic text is not
slanted twice), hard offset shadows and no blur. Icons are Phosphor fill plus game-icons glyphs,
generated into one TypeScript module so only used glyphs ship. game-icons is CC BY 3.0 and credited in
Me.

## The reel is vertical and short
The horizontal 44-tile strip took 5 s whatever the result. The reel is now a vertical column of real
tiles (3.4 visible on a phone), quintic ease-out with a 10 px overshoot, 5.6 s for Barrel and up and
3.4 s otherwise, and a tap anywhere skips. The light behind the window stays white and only takes the
rarity colour in the last 300 ms, and only for Barrel and up, so a common pull never fakes a tease.
The result is still decided and saved before the reel starts.

## Lightning is visual only
Stormfront flashes the cloud deck every 6 to 15 s using `Math.random` in the renderer. It never
touches the sim, and it is off with Reduce motion.

## The rider is one skinned wetsuit body
The first rider was rigid armour segments in a full-face helmet: it read as a robot, and its export set
the rig to the rest pose first, so every clip held two identical keys and the rider never moved. The
rider is now one continuous wetsuit body (hood, booties, fist gloves) on the same 19 bones with
automatic weights, a cream surf helmet and goggles, and an accent yoke and side panel cut into the mesh
so the suit colours read as print shapes. The export now refuses a clip that has fewer keys than frames
or barely moves. Held poses (carves, tuck, air) are seamless loops because the game loops and blends
them; `land` and `inspect_hold` play once.

## The sea writes no depth; scenery clips itself at the waterline
Scenery foam skirts sit a few tenths of a metre above the sea, and at a few hundred metres the depth
buffer cannot tell them from the water, so island bases shimmered. The sea now draws right after the
sky without writing depth (everything above water simply covers it), kit materials discard any pixel
below sea level (`stylize(m, { clipSea: true })`), and the main camera's near plane went from 0.05 m to
0.2 m, which makes far depth precision four times finer. Nothing in the game is meant to be seen
below the surface, so nothing needs the sea's depth.

## One action in charge, crossfades between clips
three averages clips by weight, so two clips at full weight play each at half strength, and a binding
whose last action stops snaps to the bind pose. Holdables therefore go through `HoldAnim`
(`src/render/holdanim.ts`) on the stage, the rider's hand and the first-person hands: draw plays once,
then hands over to idle; an inspect crossfades in and hands back over its last 0.2 s. The case hands
idle to unlock to open with short crossfades (the lid used to open half way). On the rider,
`inspect_hold` drives the upper body only, so the legs keep riding, and its share of the blend (not its
weight) eases in and out; carve, tuck and air weights are eased so steering leans the body smoothly.

## Nothing but controls over the thumb zone, and an early thumb counts
The new-version bar used to be a full-width strip that took touches, sat 84 px above the bottom edge
and stayed up during runs, right where a thumb rests, so a hold there never reached the canvas and the
run would not drop in. Now only its card takes touches, and it hides while the HUD, results, a case
opening or a sheet is up. A full-screen veil (the case opening) is removed in a `finally`. And a thumb
that goes down in the zone while input is off (the loading screen) is remembered and becomes the hold
the moment the run is live, instead of having to be lifted and pressed again (touch only: a mouse
released over a menu never reports its pointerup to the canvas).

## One clock for frame time, and no part of a frame can stop the rest
The loop took frame times from the rAF timestamp but reset its clock with `performance.now()` on
resume. Where those two disagree, one frame time came out hugely negative, the fixed-step
accumulator sank far below one tick, and the sim stopped stepping: the thumb guide still drew (the HUD
runs every frame) but the run never dropped in, until a restart. Frame times now come from
`performance.now()` only and are clamped to 0..0.25 s; the session also refuses a negative or NaN
accumulator. Each part of the frame (sim, HUD, audio, render) runs in its own guard, and an error is
shown on screen once (a phone has no console), as is a lost WebGL context. Me → Show frame rate also
shows the run state: `waiting/live · thumb down/up · tick N`, plus `paused` or `bot` when either is on.
The attract run re-checks that it still owns the session after its awaits; it used to be able to hand a
run started meanwhile to the autopilot.

## Surf School teaches what the bot does, and the coach measures it
The tutorial is built from what makes the bot fast, tested by breaking one habit at a time on
Glasswater and the Tier 1 and 2 maps. Bot: 28.0 s on Glasswater. Assist 50%: 35.7 s. Gripping all the
time: 34.6 s, and a fall on Kelp Run. Coasting in the air instead of steering: 36.5 s, falls on Neon Reef
and Riptide. Not turning on ramps: did not finish. View 15° off the path: slower everywhere. Steering
three times as jerky: a fall on Riptide. So the lessons are, in order: grip (thumb down sticks you to
the face), height (grip when low, let go when high: sinking down the face is the speed), turning with
the ramp, flying the gap and gripping the landing, air strafing toward the next ramp, then all of it
against the gold ghost.

Each lesson runs on a course generated for it (`SCHOOL_MAPS`: one long ramp, long straight ramps, bent
ramps, real gaps, turning gaps, a full two-stage course). They use only generator parameters, so the
generator, the physics and every other map are unchanged. The coach (`src/game/coach.ts`) reads the
same numbers the bot steers by: height against the route line (band −70..+100 u), view against
`velYaw + 0.35 × (line − velYaw)` within 12°, side held toward the line in the air when the line is more
than 60 u off, thumb down within 0.25 s of touching a ramp, and the cause of each respawn.
`test/school.test.ts` holds the calibration: the bot gets three stars on every lesson at 0% and 50%
assist, and each broken habit (lifting too much, always gripping, not turning, gripping late, coasting
off the line) gets fewer, with a note that names the fix. Watch mode is the bot at 0% assist with the
thumb position it implies drawn on screen (turn rate mapped back through the rate curve).

Lessons give no rewards and set no records, so they cannot be farmed and cannot change the economy
tests; the stars live in `save.school`.
A new player's Ride tab leads with Surf School and keeps Ride Glasswater one tap below it; the first
case still comes from the first finish on a map, so the M8 first-session timing is unchanged for anyone
who skips the lessons.

## More loot: rarer means it moves, and the seed sets the gem
Each case went from about 24 items to 42, and the Golden pool from 15 to 54 (six holdables in nine
finishes). Two rules decide what a new item looks like. First, desirability comes from motion and
light, not just colour: every Tsunami board and suit has an animated finish (holo, glow or metal leaf),
Barrel stickers are holo, Barrel banners animate, and the speedometers at Barrel are the ones that do
something (split-flap, tide gauge, chrome). Foam items stay flat so the step up is visible on the tile.
Second, the chase inside the Golden tier is the pattern seed, as in CS: three new finishes turn the
seed into a named trait (Tidal Glass phases with three gems, Sunset Fade %, Salt Fired blue %), and
`traitRoll` scrambles the seed (`(seed × 7919 + 104729) mod 1000`, a bijection) so neighbouring
pattern numbers do not share a trait and the rates are exact per thousand (`test/catalog.test.ts`).
Trait colours are exact rather than hue-shifted by the seed, so every Red Tide is the same red.

All of it is cosmetic: no item touches physics, and the gacha odds, pity and economy constants are
unchanged (`test/meta.test.ts` passes as before). The new holdables were built headless in Blender by
three parallel agents from one brief (the asset contract plus a quality checklist: parts table,
sheet, clip filmstrips, glove fit check with 0 overlapping triangles, a hero render).

