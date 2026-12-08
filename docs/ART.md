# Rampline: art direction

What the game should look like, why, and the rules that keep it cohesive. Built from four research
passes (art direction, collectible presentation, rendering technique, game UI) done in December 2026;
sources at the bottom. Where a source could only be read through search excerpts it is marked (excerpt).

## The pitch

**A 1960s surf-film poster you can ride.** Each world is a limited-ink screenprint: a banded sky, an
ocean always far below, and ramps that read as glassy breaking waves frozen into prisms with
foam-white lips. Lighting is authored per world (Alto's Adventure), geometry reads before decoration
(Lonely Mountains: Downhill), and the only full-strength colour on screen is the rider and their line.

The interface is a surf-shop print, not a glass dashboard: opaque ink and sand surfaces, one signal
colour for the action that matters, condensed italic type taken from highway-sign lettering, hard
offset shadows, and a 7° skew that matches the italic angle.

## What we took from where

| Reference | What transfers |
| --- | --- |
| Alto's Adventure / Odyssey | Lighting as authored colour presets per time and weather, not simulation; background layers muted so the foreground pops; glows and silhouettes for night. |
| Lonely Mountains: Downhill | Faceted low poly chosen for readability; partially smoothed normals so flat faces still shade; colour from a small palette; the path always reads first. |
| CS surf maps (KSF mapping guide, surf_kitsune, surf_utopia) | Contrast the spine, face and underside of every ramp; the surfable edge must be visible before you arrive; per-stage colour shifts. |
| Journey, Sky | A colour script across the experience; "ocean specular" glitter; neutral tones carry emotion; filmic grading. |
| The Endless Summer poster, Morning of the Earth | Flat inks, Day-Glo orange/magenta/yellow, duotone silhouettes. |
| CS:GO / CS2 | Rarity is loudness (common skins are quiet on purpose); procedural finishes; wear bands and pattern seeds as the chase; `Item \| Finish (Wear)` naming; the reel is theatre and the result is decided first. |
| Rocket League, Fortnite, Valorant | Rarity colour on the tile background (Fortnite removed it in 2024 and players complained the shop got harder to read); a shape per tier; counters on effect items. |
| Overwatch, Hearthstone, Apex, gacha meteors | Tease rarity only at the last moment before the reveal; a longer reveal for higher rarity. |
| Pokémon TCG Pocket, Marvel Snap | Physical one-thumb reveals; rarity adds treatments (foil, frame break) to the same art; always skippable. |
| Trackmania, racing HUDs | Bold condensed italic numerals; ahead/behind delta in a fixed spot; a medal ladder. |
| Hearthstone (GDC 2015) | The UI as a physical object, not a window. |

## World palettes (five inks and one accent each)

Every world colour lives in `src/render/themes.ts`; nothing else in code picks world colours.
Value structure, checked in greyscale: ridge and upper face lightest, sky mid-light, sea and
undersides dark. **Fog colour = horizon colour**, always.

| World | Sky high | Horizon = fog | Sea | Ramp lit | Underside | Accent |
| --- | --- | --- | --- | --- | --- | --- |
| Shallows (midday coast) | azure | pale aqua | teal | sand white | deep teal | coral |
| Undertow (moonlit reef) | ink navy | violet | near black | slate violet | near black | bioluminescent cyan (one accent only) |
| Stormfront (squall) | slate | grey-green | dark green-grey | bone white | charcoal | safety yellow |
| Daybreak (Daily Wave) | magenta → orange bands | warm yellow | plum | cream | maroon | teal |

Rarity colours never appear in world palettes.

## World rules

1. Fog colour equals the sky's horizon haze, so distant ramps, scenery and the sea melt into the sky.
2. Ramps outrank scenery in contrast; scenery stays muted and fogged.
3. Full saturation only for the rider, trail, ridge lips and gates.
4. Everything belongs to the ocean or surf culture: sea stacks, arches, headlands, a lighthouse,
   buoys, coral spires at night, basalt columns in the storm. No crystals, no floating islands.
5. One faceted shape language for every model; no smooth sculpts or photo textures mixed in.
6. The surfable edge reads before the jump; spine, face and underside always contrast.
7. One light direction per world, matching the sun or moon in the sky.
8. No noise textures, no chromatic aberration, no heavy blur, no rainbow neon, no bloom on everything.
9. Speed effects scale with speed and stay cheap: FOV, streaks, spray.

## Rendering recipe

- **Tone mapping:** Khronos PBR Neutral everywhere (main view, showcase, thumbnails). Picked
  colours show as picked; only highlights compress. Custom shaders include `tonemapping_fragment`
  before fog, the same order three uses.
- **One atmosphere chunk** (`src/render/look.ts`) shared by ramps, sea, trail and every GLB
  material: distance fog that is denser low down, tinted toward the sun when looking at it (aerial
  perspective).
- **Stylised light on GLB materials:** half-Lambert lighting quantised into soft bands plus a rim in
  the sky colour, patched into `MeshStandardMaterial` so metals keep their reflections. The
  environment map is built from each world's sky so chrome reflects that world.
- **Sky:** zenith → horizon gradient (banded for Daybreak), horizon haze = fog, hard-edged sun or
  moon with halo, two-tone clouds with crisp edges, dithered against gradient banding.
- **Sea:** one plane below the course's lowest point, depth colour, fresnel sky reflection, ripples
  fading with distance, a sun-glint path broken into sparkles, foam contour lines.
- **Ramps:** foam-white lip with a broken lower edge, wave-face gradient from lit to world colour,
  cavity darkening at the base, faint stripes along the line that fade before they shimmer, a glint
  on the ridge, undersides in the darkest ink.
- **Effects:** foam ribbon trail with soft edges and an accent fringe, spray from the board, quad
  speed streaks. Vignette is CSS (the compositor draws it for free). No bloom pass.

## Models

Faceted low poly with normals smoothed by angle (~35°), chunky silhouettes that read at 1000 m
through fog. Colour comes from named materials that the game recolours per world (`docs/ASSETS.md`).
The rider is a faceless surfer in a full wetsuit and a brimmed surf helmet with goggles, one smooth
skinned body with flat screenprint-style colour panels.

## Collectibles

- **One studio for every thumbnail** (`src/render/thumbs.ts`): same square, subject ~70% of the
  frame, warm key, cool rim, hemisphere fill, a fixed pose per type, rarity colour only in the tile
  background. Boards deck-up nose to the upper right; holdables open, blade up-right; suits as a
  helmet-and-shoulders bust.
- **Effect items are drawn as themselves:** a trail is its ribbon curving off a stock board; a
  sticker is a die-cut vinyl with a white border on a patch of deck; a title is the nameplate as it
  appears under your name; a banner is a miniature profile header; a speedometer is the real HUD
  widget frozen at a number.
- **Tiles by rarity:** dark radial background tinted by rarity, shape glyph, rarity bar. Treatments
  step up: Foam matte and quiet, Reef fine hatch, Barrel wave contour lines, Tsunami moving foil,
  Golden gold-leaf frame with sparkle.
- **Reveal beats:** case unlock (haptic on latches) → tease light from the seam, white, with rarity
  colour only in the last 300 ms and only for Barrel and up → vertical reel of real tiles, ease-out,
  ticks slowing, Golden shown as a gold "★" mystery tile → land with a small overshoot, losers dim →
  the tile grows into the hero card; Tsunami and Golden get rays and the 3D turntable. Higher rarity
  holds longer. A tap always skips.
- **Wear** as a five-segment bar (Mint, Clean, Ridden, Salted, Weathered) with a marker at the
  exact value; pattern as plain "Pattern #412".
- **Effects step up with rarity, never down to Foam.** Deck patterns (`src/render/skins.ts`) carry an
  ink mask, and Tsunami decks put an effect on it: holo foil (thin-film colour that moves with the view
  angle), glow (the accent ink emissive, pulsing on the shared `FX_TIME` clock) or metal leaf. Suit
  prints are a triplanar projection in bind-pose space so they sit still on the moving body; Tsunami
  suits add foil, a glowing accent or chrome. Stickers come in vinyl, holo (iridescent physical
  material in 3D, a drifting tinted rainbow on the tile) and gold foil, as a disc or die-cut round the
  glyph; pale stickers take a dark glyph. Trails add helix, lightning, bubbles, comet, crest and ink
  brush. Banners add seigaiha, a halftone sunset, isobars, night palms, plankton and a static front,
  drawn as SVG layers in the banner's own colours; animated ones get a slow light sweep. Speedometers
  add chrome lettering, a split-flap board whose slow digits flip, and a tide gauge that fills with
  speed.
- **Holdable finishes with traits.** Tidal Glass (two-tone glass with a phase set by the seed), Sunset
  Fade (a gradient whose reach is the fade %), Salt Fired (case-hardened steel whose blue share is the
  seed's; the threshold is mapped through measured quantiles of the shader's noise so "74% blue" is
  74% of the blade), Stormglass (a glowing crackle). Gem traits get a gold tag, a twinkle on the tile
  and a second sting on the reveal.

## Interface

- **Type:** Barlow Condensed (600, 800 italic, 900 italic) for headings and numbers; Barlow (500,
  700) for text. OFL. Timers use tabular figures.
- **Icons:** Phosphor (MIT), fill style, for interface icons; game-icons.net (CC BY 3.0, credited
  in Me) for surf glyphs on stickers, feats and world badges. No emoji anywhere.
- **Colour:** Ink `#0E141B` for chrome and HUD plates, Sand `#EFE7D6` for sheets and cards, Signal
  `#FF5B2E` for the one main action on a screen and for "you". Rarity colours only on items. Medal
  metals only on medals. Blue ahead, red behind.
- **Shape:** buttons, tabs and plates skewed −7°; cards with 4 px corners; hard offset shadows; die-
  cut stickers with a white stroke; no glass, no blur, no pills except toggles.
- **HUD:** speed in Barlow Condensed 900 italic, white with an ink stroke, unit in small caps beside
  it; timer fixed width with dimmer hundredths; delta always in the same spot.
- **Motion:** press = 0.96 scale and 2 px drop, 70 ms; screen changes 200 ms slide; stagger lists
  35 ms, six items at most, first visit only; overshoot only on presses and rewards; reduced motion
  swaps movement for short fades.

## Tells we removed

Glass cards with backdrop blur; cyan and pink neon on navy; glow text shadows; a monospace "tech"
speedometer; the system font stack; emoji stickers; CSS gradient bars standing in for trails;
colour swatches standing in for banners; the same dark tile for every rarity; items drawn at mixed
angles; crystal spires and floating islands; a two-stop sky with mismatched fog; pale flat ramps
under default light; scenery that ignored fog.

## Sources

Art direction: dribbble.com/shots/1578755-Dynamic-Lighting-System; discussions.unity.com/t/611522;
insights.dice.com/2018/02/23/altos-odyssey-winning-mobile-game; 80.lv/articles/level-game-production-
lonely-mountains-downhill (excerpt); makinggames.biz/art/the-art-of-lonely-mountains-downhill (excerpt);
ksfclan.com/forum/archive/index.php/t-4107.html; docs.momentum-mod.org/guide/mapping/create_surf_ramps;
refrag.gg/blog/best-surf-maps-in-cs2; cgw.com (Mysterious Journey, 2012); gdcvault.com/play/1017742;
alanzucconi.com/2019/10/08/journey-sand-shader-1; cgworld.jp/feature/202008-gdcsky.html;
blog.voxagon.se/2014/05/13/cracking-destruction.html; collectorsweekly.com/stories/162064;
mubi.com/en/notebook/posts/movie-poster-of-the-week-the-endless-summer.

Collectibles: win.gg/news/valve-style-guide-reveals-the-true-meaning-of-csgo-skin-rarity;
gdcvault.com/play/1020988/Building-the-Content-that-Drives; cs.money/blog/cs-go-skins (float bands);
pattern.wiki/wiki/pattern_offsets; epicgames.com help (Rocket League certified items);
pcgamer.com (Fortnite rarity removal, loot box psychology); support-valorant.riotgames.com (price
tiers); overwatch.blizzard.com/en-us/blog/20034301; hearthstone.wiki.gg/wiki/Card_pack;
gamewith.net/pokemon-tcg-pocket/49002; snap.fan/news/infinity-splits-and-frame-breaks;
medium.com/n3twork/choreographed-emotion-6-steps-to-a-great-card-reveal-ux-a6e6bb8487dd.

Technique: three.js r187 source (WebGLProgram, WebGLPrograms, lights_physical_pars_fragment,
meshphysical.glsl, Water.js); modelviewer.dev/examples/tone-mapping; developer.valvesoftware.com/
wiki/Half_Lambert; bgolus.medium.com/the-best-darn-grid-shader-yet; iquilezles.org/articles/fog;
developer.apple.com/videos/play/wwdc2020/10632; docs.blender.org (baking, weighted normal, glTF).

Interface: fonts.google.com/specimen/Barlow/about; github.com/jpt/barlow; npm @fontsource/barlow,
@fontsource/barlow-condensed, @phosphor-icons/core, @iconify-json/game-icons;
developer.apple.com/design/human-interface-guidelines/designing-for-games and /motion;
developer.apple.com/news/?id=sosm2p7q (Marvel Snap); gdcvault.com/play/1022036 (Hearthstone UI);
claude.com/blog/improving-frontend-design-through-skills (AI UI tells).
