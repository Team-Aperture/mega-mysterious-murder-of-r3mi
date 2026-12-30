# Creative direction

**Der außerordentliche rätselhafte Todesfall von R-3MI** · an unofficial fourth *Kalibrierungsanlage*

> Flight 303, night. R-3MI is asleep. V-TGM has reported a death. The plane is not going anywhere until
> somebody proves which of the two it is.

This is to the *Kalibrierungsanlage* games what a good fan-made campaign is to the game it loves: the same
characters, the same heart, a new place, and not official. The story is in [STORY.md](STORY.md) (spoilers).

## Pillars

1. **Character first.** Every scene exists so that R-3MI, V-TGM and ICH can act. Puzzles and rooms serve the acting.
2. **Nobody is stupid.** Everybody draws correct conclusions from what they know; they just know different
   things. The comedy comes from that, never from somebody being dim.
3. **Say it plainly.** Every line can be understood the first time. No riddles in the dialogue; the riddle is
   in the situation.
4. **Timing over volume.** Fewer gags, timed properly: anticipation, the hold, the payoff, the reaction.
5. **Fair play.** The mystery cheats nobody. Every twist is planted on screen and in the sound mix, and
   nothing contradicts it.
6. **A loving side story.** The characters stay themselves (see [CHARACTER_BIBLE.md](CHARACTER_BIBLE.md)); only
   the situation is absurd. References to the earlier games are rare and never needed to follow the plot.

## Look: a miniature of a night flight

The earlier games are pixel art. This one is **real-time 3D**, and it should look like a lovingly built
scale model that somebody is filming: the cabin of Flight 303 cut open along its length, standing in a
dark studio.

- **Everything is built in code.** No model files, no image files apart from the logo: characters, cabin
  and props are assembled from simple solids, and every texture is drawn on a canvas at start-up. That
  keeps the download small and the style consistent, and it means the two robots can be built to match
  their portraits part by part.
- **Materials are physical.** The robots' shells are bone-white lacquer under a clear coat, their limbs
  dark anodised metal, their tanks glass with a glowing liquid inside. ICH is cloth and leather. The cabin
  is airline plastic, woven fabric and brushed aluminium. One procedural studio lights everything through
  reflections.
- **Light tells the story.** Boarding: cool white from the ceiling, warm pools under the reading lights.
  Night: deep blue, floor path lights, signs, and the characters' own lights (green eye, red eye, amber
  lamp, the pale blue of the trolley). Alarm: everything on. Everything that glows really glows (bloom).
- **A shallow depth of field** keeps the subject sharp and lets the rest of the cabin fall away, which is
  what makes it read as a miniature.
- **Shape language.** V-TGM is a sphere, R-3MI a tall line with an egg on top, ICH a cone under a hood,
  T-R0LL1 a box. The cabin is rows of soft rectangles, so the characters always stand out against it.
- **Colour.** Red, amber, green: the three friends in a row are a traffic light. Only the cabin's signs
  share those colours; everything else in the cabin is cool and quiet.

## Staging and camera

- The aisle is the stage. Seats and windows are the back wall, the near side of the cabin is cut away.
  While the player has control, the camera rides along the aisle from the side.
- In scenes the camera is directed like film: a wide shot to place everybody, two-shots for exchanges,
  close-ups for reactions, inserts for objects. It cuts on lines and moves on action.
- The camera has weight: it eases, breathes very slightly, and gets a small honest jolt only when
  something heavy really lands. With *Bewegung reduzieren* it stops breathing, moves become short, and
  there are no jolts.

## Acting

- The robots have one eye each, ICH has no visible face. All of them act with posture, hands, timing
  and light: the eye's lids and ring, the lamp on V-TGM's head, ICH's hood and hands.
- Feet stay where they are planted. Walks are driven by the distance covered; a hand that rests on
  something is put there by inverse kinematics.
- Hoses, the liquid in the tanks, ICH's coat and hat all move a beat late.

## Sound

- A soft, constant cabin hum, a chime that means "announcement", rain on the fuselage. Nothing in the
  mix ever changes pitch or suggests movement.
- Each character has a synthesised "voice" that follows the text as it appears (no recorded speech):
  R-3MI bright and quick, V-TGM low and exact, ICH a calm murmur, T-R0LL1 a polite chirp.
- A small noir motif (walking bass, brushes, vibraphone) for the investigation.

## Language

- All interface text and narration in German. The title is German.
- R-3MI, ICH and T-R0LL1 speak German. V-TGM speaks English with a German subtitle, always.
- The writing rules are in [STORY.md](STORY.md), section 8.

## Kapitel 0 · Boarding abgeschlossen

| # | Scene | What happens |
| --- | --- | --- |
| 1 | Der letzte Passagier | ICH boards last and is checked in by T-R0LL1. The player walks down the aisle while the captain explains that there is no take-off clearance yet. |
| 2 | Wiedersehen in Reihe 14 | The three friends meet again. A first choice of what to say. |
| 3 | R-3MI gegen den Sitz | Three attempts to sit in a seat that is too small, an overhead bin, a recline button. He ends up sideways with his legs in the aisle. |
| 4 | Das Geheimnis | V-TGM goes to count the exits. R-3MI confesses, takes his tablets, hands over the tin and asks for a promise. One light after the other goes out. |
| 5 | Licht aus | V-TGM comes back and lets him sleep. The cabin lights go down. Three hours pass. |
| 6 | Die Meldung | T-R0LL1 cannot get past his legs. V-TGM runs her tests and reports a death. Lights on, title. |
| 7 | Die Bordermittlung | ICH is appointed, falls over the legs, gets the Junior-Detektiv-Set, and examines row 14: four findings and four things that do not fit. |
| 8 | Ein Fall | V-TGM sums up. It is now a case. The tin is in ICH's pocket. |
