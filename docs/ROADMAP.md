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
- [ ] Fill in `entry_interface_utc` (no source to the second yet).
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

## Later
- Chandrayaan-3 lunar landing.
- Link from Kaksha's Beyond Earth page.
