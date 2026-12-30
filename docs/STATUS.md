# Status

What is real, what is a first version, what has been checked and how, and what the team has to decide.
Written for the 3D relaunch of Kapitel 0.

## 1. What is there

**Kapitel 0 · Boarding abgeschlossen**, complete from the title screen to the end screen, in real-time 3D:
eight scenes (see [CREATIVE_DIRECTION.md](CREATIVE_DIRECTION.md)), four choices, a free walk down the
aisle with four things to look at, and an investigation with seven things to examine, two characters to
ask, and the coat pocket.
Progress is saved after every scene. Every scene can be skipped.

| Part | State |
| --- | --- |
| Story, chapter outline, clue ledger | Written ([STORY.md](STORY.md)). Chapters 1 to 4 are a proposal. |
| Script of Kapitel 0 | Written and in the game; `docs/SCRIPT_KAPITEL0.md` is generated from the game's own line data. |
| Renderer | Real: physically based materials, image-based light, shadows, bloom, depth of field, three quality tiers with automatic step-down. |
| Characters | First versions, built in code: R-3MI and V-TGM against their portraits, ICH from KA-III's description of the player, T-R0LL1 new. See section 3. |
| Animation | Real systems (clips, layers, IK, walk without foot sliding, springs, hoses, liquid). The motion itself is key poses typed in code: a first pass, not the work of an animator. |
| Cabin and props | First version, built in code: 27 seats, nine windows with rain, bins, galley, lavatory, three lighting moods, moving parts. |
| Camera | Real: a shot list (wide, group, two-shot, close-up, insert), cuts and eased moves, reduced-motion mode. |
| Dialogue, HUD, case file, menus, saving | Real. |
| Sound | Placeholder: everything is synthesised at run time (hum, rain, chimes, effects, character "voices", two short pieces of music). No recorded audio. |
| Figurenlabor | Real: every character, clip and expression, with pause, scrub and speed. |
| 2D prototype | Frozen, still playable at `classic/`. |

## 2. What has been checked, and how

- **Type check and unit tests** (`npm run check`): 44 tests. 25 for this game: the rig and clips,
  cross-fades, two-bone IK, spring bones and hoses, saved state, and the rules of the script (every line in
  the screenplay exactly once, V-TGM always bilingual, whole sentences, designations only, nobody says
  where the plane is). 19 belong to the 2D prototype.
- **End-to-end tests** (`npm run test:e2e`, Playwright, against the production build, headless Chromium
  with software rendering): the whole chapter from the title to the end screen, once clicking through
  every line and answering every choice, once skipping every scene; both must arrive at the same case
  file. Run at desktop size (1280 × 720, mouse and keyboard) and at phone size (Pixel 7 in landscape,
  touch). Also: the Figurenlabor with every character, both developer viewers, and the start page.
  All pass.
- **The 2D prototype** at its new address: its own seven end-to-end tests pass (desktop).
- **By eye**, from pictures taken by the game itself: every character from all sides and in its clips, the
  cabin in its three lighting moods, and at least one frame of every line of the chapter. The staging was
  corrected from those pictures (who stands where, which side the camera is on).
- **Size of a frame** during the investigation, measured: about 360 draw calls and 270,000 triangles on
  the low tier (no shadows), about 630 draw calls and 480,000 triangles on the other two.

**Not checked:**

- **Real devices.** Everything above ran in headless Chromium on a server with software rendering. No
  real phone, no Safari, no Firefox. The frame rate on real phones is unknown; the quality tiers and the
  automatic step-down exist for that, but nobody has measured them on hardware.
- **Sound by ear.** The synthesiser's output has not been listened to in this build.
- **Motion in motion.** The animation was judged from still frames and measurements, not from watching it
  play at speed.
- **Reading time.** Nobody has timed a real play-through. The automated one clicks through the chapter in
  about four minutes; with reading, expect ten to fifteen.
- **The published page.** The deployment workflow is in the repository, but its first run had not finished
  when this was written (see section 6).

## 3. Honest notes on the look

- **Everything is procedural.** Models are assembled from simple solids in code. That suits robots well
  and gives a consistent, toy-like style; it is not hand-sculpted and has no hand-painted textures.
- **R-3MI** follows his portrait in build, colours and every asymmetric detail (ringed left shoulder and
  elbow, tank, three hoses). His proportions are close, not measured to the pixel; the portrait's
  painterly shading and fine mechanical detail are not reproduced.
- **V-TGM** follows her portrait in the same way. Her reds come out a little salmon after tone mapping,
  her wear marks are faint at game distance, and her sphere is wider than an airline seat, so it overlaps
  the armrests when she sits.
- **ICH** had no reference art beyond the sprite code in KA-III. The 3D figure is an interpretation of that
  description (hood, ochre coat, strap with lamp, pack). The lower coat is ten rigid panels, so its creases
  are straight and it looks boxy when ICH crouches or sits. The team should say whether the figure is right.
- **T-R0LL1** is new and has no reference.
- **Animation** is functional and timed for comedy, but stiff compared with hand animation, and some
  contact is approximate (hands near things rather than gripping them; V-TGM's palm covers only part of
  her eye when she hides it).
- **Rain on the windows** is easy to see in close shots and subtle from the normal camera distance.

## 4. Decisions for the team

1. **The logo's grammar.** The logo reads „Der außerordentlicher rätselhafter Todesfall". With „Der" the
   adjectives end in -e: „Der außerordentliche rätselhafte Todesfall" (or „Ein außerordentlicher
   rätselhafter Todesfall"). The game uses the logo as supplied and writes the title correctly everywhere
   else. The smallest fix in the image is to remove the last R of each of the two words.
2. **ICH.** Is the hooded figure from KA-III, with the too-small detective hat on top, what you meant by
   "the person ICH"? The detective robot of the first prototype is retired (still in `classic/`).
3. **T-R0LL1.** A new character, the service trolley that is the cabin crew. Keep, rename or replace?
4. **The story.** [STORY.md](STORY.md) extends "he took sleeping tablets, V-TGM does not know, the plane never
   leaves" with a promise, an empty tin in ICH's pocket and a reason why the plane stays. Chapters 1 to 4
   are a proposal.
5. **The guests.** Needed for Chapter 1: the list of passengers, each real person's permission, a picture
   or drawing and colours, a few lines on personality.
6. **The 2D prototype.** It stays in `classic/` until the team says it can go.

## 5. Known limits

- One chapter. The secret ending needs the later chapters.
- No recorded voices, no composed music.
- Portrait orientation on phones works but shows little of the cabin; a hint asks for landscape.
- German only (with V-TGM's English).
- While a scene runs, the pause menu opens with Esc only (there is no button for it on touch screens);
  scenes can be skipped.
- Characters are drawn part by part (R-3MI alone is about 150 parts). Merging the parts of each bone would
  cut the number of draw calls a good deal; it has not been done.

## 6. Publishing (GitHub Pages)

`.github/workflows/deploy.yml` builds the game on every push to `main` (type check, unit tests, build) and
publishes `dist/` to GitHub Pages. Two things are open:

- **One setting, once:** in the repository on GitHub, *Settings → Pages → Build and deployment → Source*
  must be **GitHub Actions**. While it says "Deploy from a branch", GitHub publishes the source files
  instead of the built game, and the page stays blank.
- **The first run.** When this was written, GitHub reported delays in starting Actions runs, and the
  workflow's runs were still waiting in the queue. Nobody has yet seen it finish.

The address will be <https://team-aperture.github.io/mega-mysterious-murder-of-r3mi/>, with the 2D
prototype at `…/classic/`.
