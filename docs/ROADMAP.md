# Roadmap

This is sized as a 4 to 6 week side project, worked on alongside Kaksha.

## M0: Skeleton (done)
- Vite + TypeScript + three.js; static, no backend.
- Placeholder probe descends over a ground plane.
- Play, pause and scrub timeline with phase labels.

## M1: Real numbers (week 1, done except entry UTC)
- [x] Fill `src/data/perseverance-edl.json` from the Mars 2020 Landing Press Kit.
- [x] Set `verified` and `source` on each event the press kit covers; record what is still a placeholder.
- [x] Replace the press kit's planned values with as-flown ones: Way et al. 2022 (Fig. 1, Tables 1 and 7) and Karlgaard et al. 2022. Every event is now checked, and the landing site comes from HiRISE.
- [ ] Fill in `entry_interface_utc`: done for Curiosity (JPL timeline); no source to the second yet for Perseverance and InSight.
- [x] Add speed to the readout. Show both the spacecraft time at Mars and the Earth-received time (11 min 22 s light delay, press kit p. 14).
- [x] Check the mission file at load (`parseMission`).
- [x] Unit tests for `src/timeline/` and every mission file (Vitest 5.1.1; `pnpm check` is the gate).

## M2: Looks like Mars (weeks 2 to 3, started)
- [x] Mars at true size with a real map, Jezero under the vehicle; sky, limb glow, haze, tone mapping, shadows.
- [x] A regional map around Jezero at about 2.6 km per pixel (cropped from the 8k Solar System Scope map, within the 2k texture budget).
- [x] A terrain tile of Jezero itself: USGS CTX elevation (20 m) and image (5 m near the site, two 2k textures), public domain, made by `scripts/prepare-terrain.mjs`.
- [x] Engine dust during the sky crane phase, and more detailed rover and descent stage shapes.
- [x] Simple models: aeroshell, parachute, descent stage and rover, our own shapes, at the press kit's sizes where it gives them; separations and the sky crane follow the event times.
- [x] A plasma glow during peak heating (a cheap shader, no post-processing).
- [x] Camera presets: chase, side profile and ground view, chosen from a switch at the top right; the vehicle flies the reconstructed path over the ground, pointing along its direction of travel.
- [ ] Measure the frame rate on the GTX 1050 laptop.

## M3: Story (week 4)
- [x] A short plain-language note for each phase ("why a parachute isn't enough"): the `story` and `story_source` of each event, shown in a card at the lower right, folded to the step's name and time until clicked.
- [x] Keyboard controls: space to play, arrow keys to step between phases. Steps in the event list can be clicked to jump.
- [x] Playback speed: 1× (real time), 4×, 10×.
- [x] Avrohan's own logo (a dashed descent path above a planet's edge) in the main nav and as the favicon.
- [x] The readout is a card, folded when the page opens to one line naming the landing; inside it, a short sourced note on what each mission is ("About …") and the sources, each folded too.
- [x] A main nav bar (logo and the landing switch) across the top, and a footer (keyboard hint, "Made with love by Uday Raj Sahai").
- [x] Switching landing without reloading the page: the address still names the landing (`?mission=`, Back works), and a loader dims the view while that landing's terrain loads.
- [x] The timeline always fits: the story sits beside the readout, and on desktop-sized windows the timeline is pinned to the bottom edge.
- [x] Mobile layout: one column on phones (readout, camera, the 3D view, story, timeline), a shorter readout, folded credits, a sideways-scrolling event list, and a wider camera view on portrait screens. The 3D view itself is not simplified yet; measure on a phone first.
- [x] Fits every screen without scrolling, checked from 320 × 568 to 2560 × 1300: a compact layout for short screens (phones on their side), card headers and steps sized for touch (the step list scrolls sideways), open cards that scroll inside themselves on phones, and slightly larger text on big screens.

## M4: Compare landings (weeks 5 to 6)
- [x] Add Curiosity and InSight JSON files, as flown, from the post-flight papers (Way et al. 2013, Maddock et al. 2020 and their companions).
- [x] Overlay altitude against time for all three missions (uPlot 1.6.32, as in Kaksha): "Compare landings" opens a dialog with the chart, a table of key moments and each mission's height definition and sources.
- [x] Replay Curiosity and InSight in 3D: a Perseverance / Curiosity / InSight switch (`?mission=`), Curiosity's sky crane at its own sizes, and a lander of our own shapes for InSight. On the regional map only; no real terrain at Gale or Elysium yet.
- [x] Real terrain at Gale and Elysium Planitia: USGS elevation models (Gale at 16 m with a 4 m and 16 m image; InSight's site at 20 m, no image), made by `scripts/prepare-terrain.mjs`.

## M5: You can't land it from Earth (proposed)
Turns the replay into something a video can't be: the visitor makes the landing's decisions and sees what happens. See [ADR 0001](decisions/0001-simple-descent-model.md).
- [x] A simple, labelled descent model (point mass, flat ground, drag from a fixed coefficient, parachute and engine thrust), tuned so that the real decision times reproduce the sourced flight within a stated tolerance. A pure module with unit tests: `src/flight/descent.ts`, Perseverance only, from the end of guided entry (E+223.73 s).
- [x] Game rules from the press kit (`src/flight/game.ts`): the parachute's moment sets where you land (Range Trigger, p. 21); dropping the heat shield lets the radar and landing camera see (p. 21); the camera works from 4.2 to 2.2 km up, needs 5 s for a first fix, and the spot is picked around back shell separation (p. 22); with a fix the rover can steer up to 600 m (p. 22). In the model the real timing gives a fix 3 s or less from Table 7's "LVS valid".
- [x] Prologue, "Fly it from Earth": the visitor sees the descent one light time late and each command arrives one light time after it is sent. The vehicle hits the ground before the first command arrives. Played once, then kept in the level list.
- [x] Hand-flown landings (`src/flight/pilot.ts`): Space stages the vehicle (parachute, heat shield, cut loose); then ↑ holds the engines and ← → steer, with a fuel gauge. Touch screens get hold buttons. Before cutting loose the clock runs 4× fast.
- [x] Game rules, labelled as such on the page (approved 2026-12-22): fuel as a share of the model's engine work with the real timing, a safe touchdown under 2 m/s down and 1 m/s sideways, sideways thrust, gusts, the spot's radius, and points and stars. The sources still give no limit for a parachute opened too fast, so the game doesn't judge that.
- [x] Five Perseverance levels that get harder (less fuel, gusts, a smaller spot), each unlocked by landing the one before; best score and stars kept in the browser (`localStorage`).
- [x] Feel: generated engine and wind sound with cues (Web Audio, no files; mute with M), a light camera shake under thrust (none under reduced motion), a radar of height against distance, R to retry at once.
- [x] Coaching (2026-12-24): a briefing before each level (the three steps and the keys); a timing bar above the vehicle that counts down to each step's ideal moment, with the clock slowed to real time near it; a grade for every press (perfect, good, early, late, blind) against Perseverance's own timing, worth up to 300 points; a tip on the result for the worst-timed step. The bar shows for every step on levels 1–2, only near each step on 3–4, and not at all on 5.
- [x] Glanceable play (2026-12-24): the briefing is a strip of five numbered steps; warnings and a steering bar (spot in the middle, vehicle as a dot) sit in the coach above the vehicle; results are stars, three numbers, a chip per step and one tip. Every longer explanation and its sources fold into "Why?", "Details and sources" and "About these numbers". The game uses the side camera, so → moves the vehicle right on screen. Checked at 320×568, 390×844, 844×390, 768×1024, 1366×768 and 1920×1080.
- [ ] Pick the touchdown spot on a hazard map (real slopes from the Jezero elevation model) instead of always aiming for the real site.
- [x] A scorecard: each of the visitor's decisions beside the real one with its source, the touchdown speed beside the real 0.77 m/s, distance from the spot, and the points.
- [x] Curiosity and InSight levels with their own vehicles and limits (2026-12-24): the model refitted to each one's papers, Curiosity's sky crane without a landing camera, InSight on legs with its real touchdown requirement (under 3.4 m/s, Maddock et al. 2020 Table 1). Both unlock after level 1.
- [x] Flyable without reading (2026-12-24): level 1 has an auto-brake; steering holds a sideways speed and stops the drift when let go; the coach adds braking advice beside the steering distance. The prologue has its own briefing that says it can't be won, and a countdown to when the command would arrive.
- [x] Everything that comes from the model, not a source, is labelled "(model)"; the replay of the real flight stays as it is.
- [ ] Measure the game's frame rate on the GTX 1050 laptop (it draws the same scene as the replay).

## M6: First-visit clarity (approved 2026-12-25)
First visitors said they couldn't tell what the site is. See the facts' sources in [data-sources.md](data-sources.md).
- [x] An intro window on the first visit: the mission, the stakes and the problem in plain words, with "Watch how it landed" and "Try landing it yourself". "What is this?" in the top bar brings it back.
- [x] A guided replay ("Guided" in the speed switch): a sourced caption per key moment, in plain words, with the speed set so each can be read. The × in its corner leaves it at any time.
- [ ] Show it to two or three people for ten seconds and ask what the site does.
- [ ] Optional narration of the captions, off until asked for.

## M7: The real sky (requested 2026-12-30)
An open request for a more beautiful, polished page that stays true.
- [x] The Sun, Earth and stars where they really were at each landing, computed from published elements and a star catalogue; an Earth camera view.
- [x] A live strip of each step's signal on its way to Earth.
- [x] Large altitude, speed and clock readouts; event marks on the scrubber; a step rail; a new type and corner scale in `tokens.css`.
- [x] Look around by dragging, scrolling, pinching or with the keyboard; eased camera changes.
- [x] Draw only when something changes, and a coarser picture when the computer can't keep up.
- [ ] Confirm the terms of the Bright Star Catalogue.
- [ ] Remake `public/og-image.png`, which still shows the old look.

## Later
- Chandrayaan-3 lunar landing.
- Link from Kaksha's Beyond Earth page.
