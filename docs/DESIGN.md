# Rampline: design

A one-thumb, portrait surf racer with collectible cases, built as an iPhone Home Screen web app (PWA).
No real money anywhere. This is the brief picked in `docs/blueprint.html`, plus the two additions asked
for afterwards: a first-person camera next to the chase camera, and Golden-tier "holdables" with
inspect animations. Where the build differs from the brief, `docs/DECISIONS.md` says why.

## The run

- **Controls: thumb yaw.** Touch anywhere in the lower part of the screen (below `touchTop`, 42% down).
  Holding the thumb down grips the ramp: the game presses the strafe key toward the face you are on.
  Sliding sideways turns. In **rate** mode (default) the offset from where you touched sets the turn
  rate; in **drag** mode sideways movement turns like a mouse. A hard slide away from the face (past
  `hardFrac` of full offset) launches you off it. Lifting the thumb lets you fly. The second scheme,
  **Sides**, turns and strafes while a screen half is held. Edge guard ignores touches near the edges
  so iOS back-swipes never steer.
- **Physics: Source plus an assist layer.** A deterministic Source-style controller (air-accelerate
  150, 30 u wish cap, gravity 800, 32×32×72 hull, 100 Hz) on analytic swept-triangle ramps. Assist
  (0 to 100%) adds a ramp magnet, auto-align toward the next ramp in the air, a speed floor and
  strafe help. Assist is stored with every time and shown next to it; 0% is pure Source movement.
- **Camera: chase by default, first person as an option.** The chase camera sits behind and above,
  pitched down the ramp, so the tall screen shows the next ramp and the gap; field of view widens with
  speed (70° to 92°). First person rolls with your turn and shows your **holdable as a viewmodel** in
  a gloved right hand. The camera button in the run swaps between them; the choice is also in the
  pre-run sheet and settings.
- **Instant restart.** Restart button in the run, Retry as the biggest button on results. Retry
  reuses the loaded map: no load between attempts.
- **Ghosts.** Every run is a packed input log. Your best is saved with the physics hash and assist it
  was set with, and replays frame-exact. Each named map also has a **Gold ghost**: the bot run that set
  the gold time, in a gold suit. A live delta chip shows ahead/behind.
- **Live splits** at stage gates, against your best, with a green/red call.
- **Speed milestones** at 1000/1500/2000/2500/3000 u/s: call-out, sound, haptic tick.

## Learning

- **Surf School.** Six short lessons, one skill each, on courses generated for that skill (same
  generator and physics as every map, only the parameters differ, so the skill transfers): drop in and
  grip; ride the height (grip when low, let go when high); turn with the ramp; fly the gap and grip
  the landing; steer in the air; then a full course against the gold ghost. Each lesson has a sheet
  with an animated thumb diagram, **Watch** (the bot rides it at 0% assist with its thumb drawn on
  screen and a caption of what it is doing) and **Try it**. Stars: finish, no falls, and the skill on
  target (measured by the coach). Practice only: no rewards, records, quests or ghosts. Offered as the
  first thing on the Ride tab for a new player, as a card until every lesson has three stars, and on
  the Me tab.
- **The coach.** Watches every run tick by tick: height on the face against the fast line, view
  against the path, air steering toward the next ramp, gripping on landing, and why each fall happened.
  In runs it shows one short tip at a time (with hysteresis so it never flickers) and a height meter;
  on results it gives up to two notes, most useful first. Me → Settings → Coach tips in runs turns the
  in-run part off.

## Maps

- **Curated generator.** One seeded generator lays ramps *while the bot rides them*, so every map is
  finishable by construction, then re-validates with a fresh bot run at 0% assist. Medal times come
  from that run: gold ×1.0, silver ×1.12, bronze ×1.3.
- **12 named maps** in three worlds and tiers (Shallows, Undertow, Stormfront), unlocked by level,
  plus **3 bonus maps** with their own generator settings. Seeds chosen by `test/seeds.test.ts`.
- **Stages and hidden lines.** Maps have 4, 5 or 6 stages by tier (bonus maps 1 or 2), with gates; some ramps have a hidden ramp
  beside them (12/15/20% per ramp by tier) that is faster for those who find it.
- **Daily Wave.** A map generated from the date: everyone gets the same one. First finish of the day
  gives a key.
- **Per-world themes.** Each world has its own sky, ramp colours, fog and scenery; ramp shapes stay
  readable so skill transfers.

## Collecting

Everything is cosmetic. Rarity, wear and pattern seeds are the chase, and every time stays comparable.

- **Cases and keys.** Runs drop cases (capped per day), quests and medals give keys; a case opens when
  you have both. Coins (from runs and quests) buy cases (250) and streak freezes (150).
- **Rarities** (CS ratios), each with a colour *and* a shape so colour-blind players can read them:
  Foam ● 79.92%, Reef ◆ 15.98%, Barrel ▲ 3.2%, Tsunami ⬢ 0.64%, Golden ★ 0.26%.
- **Visible pity.** From pull 41 the Tsunami-or-better chance climbs 5% a pull; pull 60 guarantees it.
  The counter and the effective long-run rate are shown in the Odds sheet. Run drops count toward it.
- **Wear** (Mint, Clean, Ridden, Salted, Weathered) and a **pattern seed** (0–999) on boards and
  holdables. Boards carry an **odometer**: every best you set on them is stamped on the board.
- **Item types:** boards (3 shapes × 21 procedural patterns), trails (10 styles), suits & helmets
  (with printed patterns from Reef up), titles, banners (13 styles, some animated), speedometer skins
  (9 styles), stickers (vinyl, holo or gold foil, disc or die-cut, projected onto your board's deck),
  and holdables. 3 cases (one per world) of 42 items each (13 Foam, 15 Reef, 8 Barrel, 6 Tsunami),
  plus 54 Golden holdables shared by every case: 190 items in all.
- **Rarer means it moves.** Tsunami boards and suits carry an animated finish: holo foil that shifts
  with the view, glowing ink that pulses (Bioluminescence, Living Lightning, Stormrider), or metal leaf.
  Barrel and Tsunami stickers are holo or gold foil, Barrel banners animate, Barrel title plates are
  pinstriped and Tsunami ones are holo foil.
- **Holdables (Golden tier).** Pocket fidget tools with the appeal of CS knives: **Flip Comb**,
  **Hook Key**, **Fin Folder**, **Trident Fan** (three tines that fan into a peacock and a pinwheel),
  **Doubloon** (a knuckle-rolled coin, tossed on the rare inspect) and **Tide Yo** (a yo-yo that
  sleeps and goes round the world), each in nine finishes: Tidepool, Ember, Pearl, Abyss, Gilt, and
  four with a **seed trait** shown on the tile, in the locker and on the reveal. **Tidal Glass**
  comes in Phase 1–4 with three gems (Red Tide 1%, Bluewater 1.2%, Black Pearl 0.8% of patterns);
  **Sunset Fade** runs Fade 80–100% (99%+ is a full fade, under 2%); **Salt Fired** fires 12–80% of
  the blade blue (70%+ is a Blue Gem, about 4%); **Stormglass** has a glowing crackle.
  Every player starts with a stock Flip Comb so inspect works from minute one. Each model has
  `draw`, `idle`, `inspect` and `inspect_rare` clips. Inspect plays from the run (hand button, or
  first person), from the locker (button or double-tap the stage), and on reveal.
- **Reveal.** The 3D case unlocks with the key, then a roulette strip spins and lands; Skip is
  always there. Equip straight from the reveal.
- **Trade-ups.** Ten items of one rarity make one of the next (five Tsunami make a Golden); wear
  averages.
- **Wax from duplicates.** Melt an item for wax; wax buys keys.
- **Locker.** Filter by type, turntable showcase with drag-to-turn, inspect, equip, melt.

## Coming back

- **Daily quests** (3, claim all for a bonus key) and **weekly quests**.
- **Forgiving streak.** Play any run to keep it; freezes cover missed days; rewards at 3/7/14/30.
- **Free season pass.** 30 tiers paid by XP, with season items at the top.
- **Levels** unlock maps; **skill rank** (Grom → Legend) from medals.
- **Feats** (one-off goals with key rewards) and a **collection book** with per-rarity rewards.
- **First-runs bonus:** the first three finishes each day pay extra.
- **Map stars:** bronze, silver, gold per map; world gold counts on the Ride tab.

## Shell

- PWA with offline cache, a "new version" toast that reloads on tap, Wake Lock during runs.
- Saves in IndexedDB with `navigator.storage.persist()`, plus an **export code** to copy and restore.
- Add to Home Screen guide when not installed; landscape shows a rotate overlay.
- Settings: camera, controls, steering mode, assist, graphics (High/Med/Low/Saver), sound, haptics
  (iOS 18 switch trick), reduce motion, invert, left-hand layout, frame rate, and a full tuning sheet
  for every feel and physics constant (edited physics marks times as custom).
- Sound is effects only, synthesised in Web Audio: wind and board hiss mapped to speed, landings,
  gates, reveal stingers. Your own music plays underneath.

## Art

Every model is built in Blender from Python (see `docs/ASSETS.md`): the surfer (rigged, 7 clips),
three board shapes, the six holdables plus a glove for the viewmodel, the case and key with their
open animations, and a scenery kit. Ramp faces are the one exception: they are generated from the map
seed at runtime because they are the physics.
