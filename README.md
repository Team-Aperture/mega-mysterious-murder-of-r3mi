<p align="center"><img src="docs/brand/logo.png" alt="Der außerordentliche rätselhafte Todesfall von R-3MI" width="640"></p>

# Der außerordentliche rätselhafte Todesfall von R-3MI

**Team_Aperture** · an unofficial fourth *Kalibrierungsanlage*: a detective comedy in real-time 3D, in the browser.

On board Flight 303, R-3MI is asleep. V-TGM has reported a death. And ICH, who knows exactly what
happened, has promised not to say.

This repository contains **Kapitel 0 · Boarding abgeschlossen**: eight scenes, four choices and an
investigation, about ten to fifteen minutes. All text is German; V-TGM speaks English with German
subtitles on every line.

> **Status:** a first version. The systems are real; models, animation and sound are made in code and
> are a first pass, not final art. What is real, what was checked and what was not is in
> [docs/STATUS.md](docs/STATUS.md).

| | |
| --- | --- |
| ![The three meet again in row 14](docs/screenshots/reunion.jpg) | ![R-3MI and a seat that is too small](docs/screenshots/seat.jpg) |
| ![The tin that says Pfefferminz](docs/screenshots/tin.jpg) | ![Lights out](docs/screenshots/night.jpg) |
| ![V-TGM reports a death](docs/screenshots/report.jpg) | ![The investigation](docs/screenshots/investigation.jpg) |

*Pictures taken by the game itself (`node scripts/play.mjs`) on the high quality tier, rendered in software.*

## Play

**In the browser:** <https://team-aperture.github.io/mega-mysterious-murder-of-r3mi/> (on a phone, hold it in landscape).

Or from this repository:

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # static site in dist/ (no server code, no accounts, no paid services)
npm run preview      # serve the build on :4173
```

On a phone in the same Wi-Fi: `npm run dev -- --host`, then open the "Network" address it prints.
Landscape shows more of the cabin.

Requirements: Node 20.19+ or 22.12+ and a browser with WebGL 2.

| | Desktop | Touch |
| --- | --- | --- |
| Walk | click the aisle, or <kbd>A</kbd>/<kbd>D</kbd> / arrow keys | tap the aisle |
| Look at something | click its ring, or <kbd>E</kbd> near it (<kbd>H</kbd> shows the names) | tap its ring |
| Dialogue | click, <kbd>Space</kbd> or <kbd>Enter</kbd>; choices with <kbd>1</kbd>–<kbd>3</kbd> | tap |
| Case file / coat pocket / pause | <kbd>F</kbd> / <kbd>M</kbd> / <kbd>Esc</kbd> | buttons at the top |

Every scene can be skipped (*Überspringen*, top right). Progress is saved after every scene.
*Einstellungen* has volumes, text speed, reduced motion and the graphics quality (*Automatisch* steps
down by itself when the frame rate drops).

## Figurenlabor

From the title screen, or at `/?lab`: every character from every side, every clip with pause, scrub,
single frames and speed, every expression, walking on the spot, and the things a character can wear or
hold. The view is kept in the address, e.g. `/?lab&c=vtgm&clip=eyeRoll&speed=0.5`.

## Development

```bash
npm run check                # typecheck + unit tests + build
npm run test:e2e             # Playwright: the whole chapter, watched and skipped, desktop and phone size
npm run script               # regenerate docs/SCRIPT_KAPITEL0.md from the game's lines
node scripts/play.mjs shots  # plays the chapter by itself and saves pictures of chosen moments
MOTION=1 NOSHOTS=1 node scripts/play.mjs out   # the same, measuring every step: lists joints that jump
node scripts/clips.mjs r3mi "sitTin:0.6,tabletUp:1.33:0.25,tablet:2:0.06" 1   # joint speeds, clip by clip
node scripts/strip.mjs r3mi "sitTin:0.4,tabletUp:1.33:0.25" out               # a filmstrip of those clips
node scripts/shot.mjs "?dev=model&c=r3mi&turn=0,-40,-90,180" out.png 1500 800   # one deterministic picture
```

Useful addresses while developing: `/?dev=model&c=<id>` (model viewer), `/?dev=set&light=night` (the
cabin), `/?phase=secret` (start at a phase of the chapter), `/?q=low|mid|high` (force a quality tier).

How the code is organised, how a character and a scene are made: [docs/PIPELINE.md](docs/PIPELINE.md).

| Document | |
| --- | --- |
| [CREATIVE_DIRECTION.md](docs/CREATIVE_DIRECTION.md) | The look, the staging, the eight scenes |
| [CHARACTER_BIBLE.md](docs/CHARACTER_BIBLE.md) | R-3MI, V-TGM, ICH, T-R0LL1 |
| [PIPELINE.md](docs/PIPELINE.md) | How it is built |
| [REFERENCE_GUIDE.md](docs/REFERENCE_GUIDE.md) | What of the earlier games was looked at |
| [STATUS.md](docs/STATUS.md) | What is real, what was checked, what the team has to decide |
| [STORY.md](docs/STORY.md), [SCRIPT_KAPITEL0.md](docs/SCRIPT_KAPITEL0.md) | **Team only, full spoilers** |

## The first version

The game began as a 2D prototype with a different story and a different ICH. It is kept as it was in
[`classic/`](classic/README.md) and stays playable at `/classic/`.

## Credits

Team_Aperture. R-3MI, V-TGM and ICH come from the *Kalibrierungsanlage* games; T-R0LL1 is new. This game is
not part of the official series, and it shares no code with Kalibrierungsanlage III.
Built with [three.js](https://threejs.org) (MIT) and [postprocessing](https://github.com/pmndrs/postprocessing)
(zlib). Fonts via @fontsource: Nunito and Cinzel (SIL Open Font License 1.1), Special Elite (Apache License 2.0).
