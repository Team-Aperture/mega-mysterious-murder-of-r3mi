# How it is built

Everything you see is made at run time by code in this repository: models, textures, animation, light,
sound. There are no model, texture or audio files; the only image is the logo. This page explains how the
pieces fit, for anybody who wants to change or add something.

## Technology

- **three.js** (WebGL 2) for rendering, **postprocessing** for bloom, depth of field, vignette and tone
  mapping, **TypeScript**, **Vite**. A static site: no server code, no accounts, no paid services.
- Fonts via @fontsource (bundled): Nunito, Cinzel, Special Elite.
- Tests: Vitest (unit) and Playwright (the whole chapter in a real browser).

## Conventions

- Metres. Y is up. The floor is y = 0.
- **Characters** are modelled facing +Z, their left is +X, feet on y = 0.
- **The cabin**: X runs along it (cockpit toward -X, tail toward +X, seats face -X). Z runs across it:
  the aisle is centred on z = 0, seats and windows are on the far side (-Z), the near side (+Z) is cut
  away, the camera looks from +Z. Every measurement is in `src/set/layout.ts`.
- An actor's heading is in degrees: 0 faces the camera, 90 faces the tail, -90 the cockpit.
- Rotation deltas in poses: `rx` > 0 nods a head forward or swings a hanging limb back, `ry` > 0 turns
  left, `rz` > 0 tilts right (and lifts a hanging left arm sideways).

## The pieces

| Folder | What is in it |
| --- | --- |
| `src/three` | `stage.ts`: renderer, post-processing, quality tiers. `env.ts`: the procedural studio that lights everything through reflections. `materials.ts`: palette and physically based materials, canvas-drawn textures. `geo.ts`: the modelling kit (capsules, tapered tubes, joint discs, lathed profiles, rounded boxes). |
| `src/rig` | `rig.ts`: a tree of rigid parts and a pose (rotation, offset, scale per part, plus free parameters). `clip.ts`: keyframed clips and `blocked()`, which builds a clip from key poses. `animator.ts`: layered playback with cross-fades. `ik.ts`: two-bone inverse kinematics. `secondary.ts`: spring bones and simulated hoses. `tubeMesh.ts`: a ribbed tube whose centre line is rewritten every frame. |
| `src/cast` | `actor.ts`: a character on stage (walk, gaze, expressions, IK, lights). `gait.ts`: the procedural walk. `optic.ts`: the robots' eye, a shader. `tank.ts`: the glass tank with its liquid, a shader. One file per character: `r3mi.ts`, `vtgm.ts`, `ich.ts`, `troll.ts`. |
| `src/set` | `layout.ts`: every measurement. `cabin.ts`: the cabin's contract (named anchors, lighting moods, moving parts) and its assembly from `shell.ts`, `windows.ts`, `seats.ts`, `overhead.ts`, `front.ts`, `rear.ts`, `signs.ts` and `lights.ts`; `kit.ts` and `build.ts` are the set's own modelling helpers. `props.ts`: loose props. |
| `src/play` | `game.ts`: the loop, scenes, hotspots, input. `director.ts`: the camera and the shot list. `state.ts`: saved progress and settings. `boot.ts`: loading, title, start. |
| `src/tale/k0` | `lines.ts`: every line of Chapter 0 and the screenplay order. `chapter.ts`: the scenes. `stage.ts`: where everybody is at the start of each phase. `casefile.ts`: the case file's entries. |
| `src/ui`, `src/audio` | DOM interface (dialogue, HUD, menus) and the synthesiser. |
| `src/dev` | The model viewer, the cabin viewer and the Figurenlabor. |
| `classic/` | The first, 2D version of the game, kept as it was. |

## How a character is made

A character is one file that exports a `CharacterDef`:

1. **Bones**: a list of named rigid parts with a parent and a rest position.
2. **`build(rig)`**: attaches meshes to the bones using the kit in `geo.ts`, and returns the live parts:
   the eye (`Optic`), the tank (`Tank`), LEDs by name, hoses and springs (`Hose`, `Lag`), named anchor
   points, and props that can be shown or hidden.
3. **Limbs** for IK (`legL`, `legR`, `armL`, `armR`), a **gait** (stride, speed, how much the body
   moves), a **look** definition (which bones turn toward what the character looks at).
4. **Clips**: key poses written as `'bone.channel': value`, timed with `blocked()`.

`src/cast/r3mi.ts` is the reference: it is built against R-3MI's canon portrait part by part.

A clip only keys the bones it needs, so a clip is its own mask. Three ways to play one:

- on the **base** layer: loops (`idle`, `sit`, `sleep`) and whole-body actions; a new one cross-fades in,
  and while two overlap they are averaged first, so two seated poses stay seated in between;
- on a named **override** layer (`{ layer: 'arm' }`): replaces only what it keys, on top of the base;
- **additive** (`{ layer: 'accent', additive: true }`): adds its offsets to whatever is playing.

`actor.once(clip)` plays a one-shot and returns to the loop the actor was in. Gestures listed in the
character's `overlays` are offsets from the standing pose; while the character sits or leans on something,
`once()` lays them over that loop instead of replacing it, so nobody stands up inside a seat to shrug.

What an actor does every step, in this order: move, play clips, add the walk cycle, turn toward its gaze
target, pose the rig, solve the legs (planted feet stay planted), solve the arms (a hand goes exactly where
a clip or the story puts it), then let springs, hoses and the liquid follow, then update eye and lights.
Nothing advances outside that step.

Parameters a clip can key besides bones (`@name`): `power`, `eye.dim`, `led.<name>`, `ik.legL/R`,
`footL/R.x/y/z/rx`, `ik.armL/R` with `armL/R.x/y/z/space`, `eye.x/y`, `tank.sparkle`.

Two things about arm goals that matter when writing clips:

- A goal is a point plus the frame it is given in (`armL.space`: the ground under the character, or a
  bone such as the chest). Clips with different frames blend correctly: each frame's goal is kept apart
  and the hand travels in a straight line in the world from one to the other.
- The elbow bends toward a fixed direction (the limb's `pole`). A hand that passes close to its own
  shoulder, or straight along that direction, leaves the elbow no side to be on, and it flips. Lead the
  hand around: `tabletUp` in `r3mi.ts` is the example. `node scripts/clips.mjs` shows whether a clip
  does it (a flip is a turn of forty degrees or more in one step).

## How a scene is made

A scene is an ordinary async function that calls `g.say(line, { shot, mood, to })`, `g.choose(...)`,
`g.wait(s)`, `g.walk(actor, x)`, `g.tween(...)` and plays clips. The player sets the pace of the
dialogue. A scene can be skipped at any moment: the same function then runs through to its end without
waiting, and the world is put into the state the next phase starts from (`arrange` in
`src/tale/k0/stage.ts`), which is also the state a saved game loads into.

Lines live in `src/tale/k0/lines.ts`, never in scene code. `npm run script` writes
`docs/SCRIPT_KAPITEL0.md` from them, and a unit test checks the writing rules (whole sentences, V-TGM
always bilingual, designations only, nobody says where the plane is).

## Looking at things

```bash
npm run dev
# a character: turn it, pick a clip and a time, an expression, walk on the spot
http://localhost:5173/?dev=model&c=r3mi&turn=0,-40,-90,180&clip=idle&t=1
http://localhost:5173/?dev=model&c=vtgm&live=1                # keeps running; drag to orbit
# the cabin in each lighting state
http://localhost:5173/?dev=set&light=night
# one deterministic picture of any of these, as a PNG
node scripts/shot.mjs "?dev=model&c=r3mi&clip=sleep&t=1&turn=-35&seat=1" out.png 900 700
```

A given URL always shows the same picture: every simulation runs from zero with fixed steps and seeded
randomness.

## Quality tiers and phones

`src/three/stage.ts` has three tiers. *Hoch*: full resolution up to 2×, 2048 px shadows, 4× MSAA, depth of
field. *Mittel*: up to 1.5×, 1024 px shadows, 2× MSAA. *Niedrig*: 1×, no shadow maps (characters get a soft
contact shadow), no depth of field, no small coloured lights. *Automatisch* guesses from the device and
steps down by itself when most frames take longer than 30 ms; it never steps up. `?q=low|mid|high` forces
a tier.
