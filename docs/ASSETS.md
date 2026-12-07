# Rampline: Blender asset contract

Every model in the game is built in Blender with Python (headless, `bpy` 5.2), one project folder per
asset under `art/`, and exported as GLB into `public/models/`. Ramp surfaces are the one exception:
they are generated at runtime from the map seed because they *are* the physics (see DECISIONS.md).

## Folder layout

```
art/<group>/<asset>/
  parts.json        every part with size (cm), position, material: written before modelling
  build.py          builds the parts and the rig, saves build/model.blend, renders build/<asset>/sheet.png
  anim.py           (rigged assets) one action per clip, saves build/anim.blend
  export.py         writes public/models/<file>.glb, reads the file back, asserts clips + budget
  build/            generated, ignored by git
```

Run any script with `bash $SKILL/scripts/bl.sh [file.blend] script.py`, where `$SKILL` is the Blender
skill directory (see CLAUDE.md). Blender exits non-zero when a script raises only through `bl.sh`.

## Conventions the game code depends on

- **Units**: metres, real-world scale. Export with +Y up (the exporter default); in three.js the model's
  forward is -Z, up is +Y. In Blender that means forward = +Y, up = +Z.
- **Origin**: the point that the game attaches or places. Listed per asset below.
- **Draw calls**: join parts that share a material into one mesh before export. Rigid parts that
  move with different bones are joined anyway: each vertex keeps 100% weight to its bone (vertex
  groups survive `join`), with one Armature modifier on the joined mesh. Target: one mesh per material.
- **Materials**: names below are keys the game looks up to recolour. Base colour, metallic and
  roughness only (procedural nodes are flattened on export); no image textures unless listed.
- **Clips**: one Blender action per clip, each on its own NLA track named after the clip before
  export, so the GLB holds animations under exactly these names. 30 fps. Clips start at frame 1.
- **Bones**: names below are looked up by the game (sockets for attachments).
- **Budget**: triangles per asset as listed; GLB under 600 kB each.
- **Verify**: `export.py` must read the written GLB back (`bk.file_info`) and assert clip names,
  mesh count and triangle budget. Send the sheet and a strip of each clip to the lead.

## Assets

### Surfer: `public/models/surfer.glb` (art/characters/surfer)
Stylised athletic surfer in a full wetsuit: one smooth continuous body (hood, booties and fist gloves
included) with automatic weights on the rig, a rounded surf helmet with a short peak and wraparound
goggles as rigid shells on `head` (no face, no skin). 1.75 m tall standing. One skinned mesh `surfer`
with six materials. Built by `body.py` (rig and stance from `build.py`, body solids in `body.py`,
helmet in `helmet.py`), then `anim.py`, `export.py`, `sheet.py` (proof renders from the GLB).
- Origin: midpoint between the feet on the board deck plane (feet at z = 0).
- Rest pose: riding stance, sideways on a board whose nose points +Y (Blender): rider faces +X,
  left foot toward +Y (regular stance), feet ~0.5 m apart, knees bent, arms out for balance.
- Bones: `root, hips, spine, chest, neck, head, upperarm_L/R, forearm_L/R, hand_L/R, thigh_L/R,
  shin_L/R, foot_L/R`. `hand_R` has a child bone `socket_R` at the palm centre, pointing along
  the closed fist's thumb direction: holdables attach there.
- Materials: `Suit` (main, hood), `Accent` (chest/shoulder yoke and a side panel from the ribs down
  the outer leg), `Helmet` (shell, peak, goggle frame), `Visor` (glossy dark lens), `Glove`, `Boot`.
- Clips: `ride` (2 s loop: weight shift, knee bob, breath, arms counter-balancing), `carve_toe` and
  `carve_heel` (1 s), `tuck` and `air` (0.667 s): held poses as seamless loops (first frame = last),
  because the game loops them and blends by weight; `land` (0.4 s squash and rebound, played once),
  `inspect_hold` (right hand up in front of the chest by ~0.6 s, head looks at it, then holds; it
  restarts from the stance if looped: `rider.ts` plays it once per inspect and fades its weight out after).
- Budget: 14k tris, 6 meshes at most.

### Boards: `public/models/boards.glb` (art/boards)
Three deck shapes the rider stands on, one mesh each, named `board_classic`, `board_pin`,
`board_fish`. Length ~1.45 m, width ~0.42 m, thickness ~5 cm with rails and rocker.
- Origin: deck top centre (where the feet stand), nose toward +Y.
- Materials: `Deck` (top face only; UV0 maps the top so u = 0..1 nose-to-tail and v = 0..1
  rail-to-rail, from a top-down projection normalised to the deck outline), `Rail`, `Bottom`, `Fin`.
  The game replaces `Deck` with a pattern shader, so the deck UVs must be clean and undistorted.
- Budget: 3k tris per board.

### Holdables: `public/models/holdables/<name>.glb` (art/holdables/<name>)
Pocket fidget objects with moving parts, knife-inspect style, the Golden tier of the loot table.
Real scale (a hand-sized object, 10 to 23 cm). Each one has its own mechanism:
- `flip_comb`: two handles that swing around a comb blade (done; re-export with joined meshes).
- `hook_key`: a ring-and-hook keychain tool that spins around the index finger.
- `fin_folder`: a folding surf-fin-shaped blade that flicks open from a grip on a pivot.
- Origin: where the hand grips (the grip bone head). Rest pose: open/deployed.
- Bones: a `grip` root bone plus one bone per moving part.
- Materials: `Handle`, `Blade`, `Hardware`, `Accent`. The game tints `Handle`/`Blade` per finish.
- Clips: `draw` (0.6 s, from closed to open in the hand), `idle` (2 s loop), `inspect` (2.5 to 3.5 s,
  a showy sequence of the mechanism), `inspect_rare` (2 to 3 s, a bigger trick, e.g. a toss).
- Budget: 15k tris, 4 meshes at most.

### Glove (first-person viewmodel): `public/models/glove.glb` (art/holdables/glove)
Right-hand glove in a relaxed grip, segmented rigid parts, cuff visible, wrist toward the camera.
- Origin: palm centre; empty or bone `socket` where the holdable's grip origin goes.
- Materials: `Glove`, `Accent`. Budget: 6k tris.

### Case and key: `public/models/case.glb`, `public/models/key.glb` (art/kit/case, art/kit/key)
A sturdy loot case (~45 x 30 x 18 cm) with latches and a hinged lid, and a matching key.
- Case: origin bottom centre; bones `body`, `lid` (hinge at the back edge), `latch_L`, `latch_R`.
  Clips: `idle` (2 s loop, slight hover bob), `unlock` (0.8 s latches flip), `open` (1.0 s lid swings
  open). Materials: `Shell`, `Trim`, `Latch`, `Glow` (inside, emissive in game).
- Key: origin at the blade tip; one mesh; materials `Key`, `Accent`. Clip `turn` (0.5 s 90 degree turn).
- Budget: case 8k, key 2k tris.

### Course kit: `public/models/kit.glb` (art/kit/course)
One file, one object (mesh) per piece, named exactly:
- `start_pad`: launch platform, 6 x 6 m top, 0.6 m thick, rails on three sides. Origin top centre.
- `gate_ring`: checkpoint ring, 7 m outer diameter, standing in the XZ plane. Origin ring centre.
- `finish_arch`: finish arch over a 10 m wide landing. Origin base centre.
- `portal_ring`: stage-end portal, 9 m diameter, thicker, with fins. Origin ring centre.
- `prop_rock`: floating rock island chunk ~12 m wide (instanced in the background).
- `prop_beacon`: tall beacon/buoy tower ~20 m.
- `prop_spire`: crystal spire cluster ~25 m.
Materials: `Frame`, `Trim`, `Glow` (emissive in game), `Rock`, `Crystal`. Budget: 4k tris per piece.
