# THE MEGA MYSTERIOUS MURDER OF R-3MI (the 2D prototype)

*A Completely Non-Canon Team_Aperture Mystery*

> **This is the first version of the game, kept as it was.** The game has since been relaunched in
> real-time 3D with a new story, new dialogue and a different ICH: see the [main README](../README.md).
> Nothing in this folder is developed further; it stays playable at `classic/` for comparison.

A humorous, animated 2D detective adventure aboard Flight 303, with German dialogue.
R-3MI hates flying and falls into a very deep sleep. A brand-new detective robot named **ICH**
is convinced that this is a case. V-TGM has seen enough.

This folder contains its **Chapter 0** as a vertical slice: title sequence, opening, ICH's
entrance, the meeting, R-3MI's fight with his seat, an investigation, a slapstick trip and the
teaser ending. It also contains an **Animation Lab** for inspecting and replaying every animation.
It is a separate project from Kalibrierungsanlage III and shares no code with it.

> **Status:** prototype. The systems are real; the character art and motion are procedural
> placeholders, not final hand-drawn quality. See [docs/STATUS.md](docs/STATUS.md).

| | |
| --- | --- |
| ![Title](docs/screenshots/01-title.jpg) | ![Opening](docs/screenshots/02-opening.jpg) |
| Title: the departure board never says "departed" | Opening: Flight 303 at night |
| ![ICH's entrance](docs/screenshots/03-entrance.jpg) | ![Seat struggle](docs/screenshots/04-seat-struggle.jpg) |
| ICH's entrance from the lavatory | R-3MI against seat 14C |
| ![Asleep](docs/screenshots/05-asleep.jpg) | ![Trip](docs/screenshots/07-trip.jpg) |
| "Good night, R-3MI." | ICH meets R-3MI's legs in the aisle |
| ![Investigation](docs/screenshots/08-investigation.jpg) | ![Avalanche](docs/screenshots/06-avalanche.jpg) |
| Investigating with the magnifier | The overhead bin: a find |
| ![Animation Lab](docs/screenshots/09-lab-clips.jpg) | ![Lineup](docs/screenshots/10-lab-lineup.jpg) |
| Animation Lab: skeleton, pivots and onion skin on the walk | Lineup with the three ICH design directions |

*Screenshots are re-simulated game frames (software-rendered), placeholder art.*

## Run it

```bash
npm install          # in the repository root
npm run dev          # http://localhost:5173/classic/
npm run build        # static site in dist/ (the prototype ends up in dist/classic/)
npm run preview      # serve the build on :4173, the prototype at /classic/
```

Requirements: Node 20.19+ or 22.12+ (Vite 7) and a browser with WebGL. Tested so far in Chromium (desktop and emulated phones,
including touch); Firefox, Safari and real phones are still to be tested. Landscape is recommended on phones.

## Play

| | Desktop | Touch |
| --- | --- | --- |
| Walk | click the floor, or <kbd>A</kbd>/<kbd>D</kbd> / arrow keys | tap the floor |
| Examine | click a thing, or <kbd>E</kbd> near it; <kbd>Tab</kbd> shows everything examinable | tap a magnifier marker |
| Dialogue | click, <kbd>Space</kbd> or <kbd>Enter</kbd>; choices with <kbd>1</kbd>–<kbd>3</kbd> | tap |
| Case file / sound / menu | <kbd>F</kbd> / <kbd>M</kbd> / <kbd>Esc</kbd> | buttons at the top |

*Einstellungen* has volumes, text speed, reduced motion and the ICH design direction (A, the chosen one, or the
alternatives B and C). V-TGM always speaks English with German subtitles.

## Animation Lab

Open it from the title menu (*Animationslabor*) or at `/classic/?lab`.

- **Clips:** any character and clip, including the IK walk. Play, pause, scrub, 0.1×–2× speed and single
  frame steps. Overlays for the skeleton and pivots, onion skin and silhouette. Expressions and eye
  direction. You can also download the rig sheet as SVG for an artist.
- **Szenen:** the seven cutscene sequences of Chapter 0 (opening to ending) on a timeline with clickable
  event markers. Rewinding re-simulates the scene from its own start state, so a frame is reproducible.
  The two gags (trip, avalanche) start in the game from wherever ICH happens to be, with the follow
  camera, so their framing in the game can differ a little from the Lab. The title sequence and the
  interactive meeting run only in the game.
- **Aufstellung:** all characters, including the three ICH directions, side by side with a height chart.

The view (character, clip, time, overlays, expression, eye direction, facing, speed, scene) lives in the
URL, so it can be shared, e.g. `/classic/?lab&mode=clips&c=r3mi&clip=clap&t=0.6&skel=1`.

## Development

```bash
npm run check                # typecheck + unit tests + build (whole repository)
npm run test:e2e:classic     # Playwright: boot, full chapter (desktop + phone), Lab, determinism, ICH designs
ICH_DESIGN=b npx playwright test -c classic/playwright.config.ts chapter --project=desktop   # the chapter as ICH design B (or c)
node classic/scripts/shot.mjs "?dev=pose&c=r3mi&clip=walk&n=6&step=0.15&face=-1" out.png 1400 600
node classic/scripts/play.mjs out-dir [width] [height] [touch]   # scripted playthrough with screenshots
```

Developer routes: `?dev=sheet&c=<id>` (raw rig sheet), `?dev=pose&c=<id>&clip=<clip>&t=<s>&face=-1`
(one deterministic frame, or `n`/`step` for a filmstrip), `?dev=cabin`, `?dev=seq&id=<scene>&t=<s>`
(one cutscene frame, re-simulated from zero).

| Folder | Contents |
| --- | --- |
| `src/anim` | Skeleton, clips, animator, IK, gait, rope, atlas |
| `src/characters` | R-3MI, V-TGM, ICH (directions A/B/C): geometry, rig sheets, rigs, clips, live features |
| `src/world` | Cabin, layout, camera |
| `src/story` | Chapter flow, cutscenes (deterministic sequences), clues, title |
| `src/game`, `src/ui`, `src/audio` | Game loop and input, DOM UI, synthesised audio |
| `src/lab` | The Animation Lab |
| `docs` | The prototype's own documents: ICH design directions, animation pipeline and risks, status, screenshots |

## Credits

Team_Aperture. Characters R-3MI and V-TGM © Team_Aperture (from *Kalibrierungsanlage II*); ICH is
new for this game. Fonts via @fontsource: Bungee and Nunito (SIL Open Font License 1.1), Special Elite and
Luckiest Guy (Apache License 2.0).
