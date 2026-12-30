# Avrohan

**Avrohan** (अवरोहण) is Hindi for *descent*. It is a browser replay of how a spacecraft lands on Mars: the six to seven minutes of **entry, descent and landing (EDL)**, from hitting the top of the atmosphere at 5.3 to 5.9 km/s to resting on the ground. You can play it, pause it, scrub through it and watch the vehicle come down in 3D.

It replays three real landings:

| Landing | Date | Site | Touchdown | How it landed |
| --- | --- | --- | --- | --- |
| Mars 2020 / **Perseverance** | 18 Feb 2021 | Jezero Crater | E+419 s | Parachute, then a rocket-powered "sky crane" lowered the rover on cords |
| Mars Science Laboratory / **Curiosity** | 6 Aug 2012 | Gale Crater | E+431.6 s | The same sky crane design, the first to fly |
| **InSight** | 26 Nov 2018 | Elysium Planitia | E+348.1 s | Parachute, then the lander fired its own rockets and set down on three legs |

The goal is that a visitor comes away knowing **what really happened, and when**. The order of priorities is **true first, clear second, beautiful third**.

Avrohan is part of a small family of projects: Kaksha (*orbit*, satellites around Earth), Vicharan (*roaming*, the solar system) and Avrohan (*descent*, Mars landings).

---

## What "E+" means

Every time in Avrohan is written as **E+** a number of seconds: the time since **entry interface**, the moment the spacecraft reaches the top of the Martian atmosphere (about 125 to 128 km up, as each mission defines it). E+0 is entry; Perseverance's touchdown at **E+419 s** means 419 seconds, or 6 minutes 59 seconds, after it hit the atmosphere.

Two more things about time:

- **E+ is spacecraft time at Mars.** It is when things actually happened there.
- **Earth found out later.** Radio takes several minutes to cross from Mars, so the readout also shows the time on Earth and what Earth had heard so far ("Earth knows"). By the time the signal for "entry" reached Earth, each lander was already on the ground. The one-way delays, each from a cited source: Perseverance 11 min 22 s, Curiosity 13.8 min, InSight 8 min 7 s.

An occasional **E−** time means *before* entry (for example, the cruise stage separating 10 minutes before).

---

## Using it

- **Play / pause:** the Play button or **Space**.
- **Scrub:** drag the timeline slider; it runs from E+0 to touchdown.
- **Look around:** drag the 3D view (or **Shift** + arrows) to turn, scroll, pinch or **+** / **−** to zoom.
- **Step:** **←** / **→** jump to the previous or next event; you can also click any step in the event list.
- **First visit:** a short window says what the landing was and offers to show it or let you fly it. **What is this?** in the top bar brings it back.
- **Speed:** Guided, 1× (real time), 4× or 10×. Guided tells the landing in sourced captions and sets the speed so each can be read; it says how fast it is playing.
- **Camera:** Chase (behind the vehicle), Side (profile) Ground (looking up from the landing site) or Earth (towards where Earth was). The Sun, Earth and stars are where they really were that day.
- **Landing:** switch between Perseverance, Curiosity and InSight in the top bar. The page doesn't reload, and the address keeps `?mission=perseverance|curiosity|insight` so links and the Back button work.
- **Compare landings:** opens a chart of all three missions' altitude against time, with a table of the moments they share.
- **Land it yourself:** fly Perseverance's last minutes. A short prologue shows why it can't be flown from Earth: everything you see is 11 min 22 s old and every command takes as long again to arrive. Then you fly it on board, over five Perseverance levels and one each for Curiosity and InSight: Space opens the parachute, drops the heat shield and cuts loose; ↑ fires the engines (level 1 brakes for you) and ← → steer onto the spot, on a fuel budget, with gusts on the harder levels. Before each landing a briefing explains the steps, and on the early levels a timing bar counts down to each one and slows time as it nears; every press is graded Perfect, Good, Early or Late against what Perseverance really did. Touch down softly for points and up to three stars, which unlock the next level; R retries at once. The scorecard puts your decisions beside the real ones and their sources. Heights and speeds come from a simple model fitted to the real flight and are marked "(model)"; fuel, safe speeds, gusts and points are game rules (see [`docs/known-limits.md`](docs/known-limits.md)).
- **Cards:** the readout (top left) and the story of the current step (lower right) start folded; click to open them. The readout holds a short note on each mission ("About …"), the live altitude, speed and clocks, and the sources.

### Reading the readout

| Line | Meaning |
| --- | --- |
| Phase | The current step of the landing |
| Altitude, Speed | Values at this moment. Marked **illustrative**: between sourced points they are straight-line interpolations, not the real curve |
| At Mars | Spacecraft time, E+ |
| On Earth | Earth-received time, and how far behind the signal is |
| Earth knows | The latest step Earth had heard about at this moment |
| Event data | **checked** with the source, or **not yet checked** |

---

## How true is it?

Every number comes from a primary source: the NASA/JPL landing press kits and the post-flight EDL reconstruction papers (Way et al. 2022 and Karlgaard et al. 2022 for Perseverance; Way et al. 2013 and Karlgaard et al. 2013 for Curiosity; Maddock et al. 2020, Karlgaard et al. 2020 and Korzun et al. 2020 for InSight). Full citations, page numbers and quotes are in [`docs/data-sources.md`](docs/data-sources.md).

- **Checked vs. not yet checked.** An event shows as *checked* only when its time, altitude and speed are stated in a source. A few times are derived (for example Curiosity's powered-descent steps, worked back from touchdown) and show as *not yet checked*, with a note explaining how they were worked out.
- **Altitude is above the ground** at the landing site, after entry. Each mission file says exactly how its source measures it.
- **Illustrative is labelled.** The path between events, the vehicle's attitude, and the altitude and speed between sourced points are illustrative.
- **The 3D is a likeness, not a copy.** The vehicles are our own simple shapes at the press kits' sizes where they give them. The terrain is real (USGS elevation models of Jezero, Gale and InSight's site); the rocks, the fine ground detail and the dust are generated.

Every simplification is listed in [`docs/known-limits.md`](docs/known-limits.md).

---

## Run it locally

Requirements: **Node.js 24** (see `.nvmrc`) and **pnpm**.

```bash
pnpm install
pnpm dev          # http://localhost:5173
```

Other commands:

```bash
pnpm typecheck    # tsc --noEmit
pnpm test         # Vitest, once
pnpm test:watch   # Vitest, watching
pnpm check        # typecheck + tests + build: run this before calling anything done
pnpm build        # static build into dist/
pnpm preview      # serve dist/
```

There is no backend. Everything the page needs is in `src/data/` (mission JSON) and `public/` (textures and terrain), so `dist/` can go on any static host (Vercel, Netlify, GitHub Pages).

---

## Tech stack

Kept deliberately small:

- **TypeScript** (strict, with `noUncheckedIndexedAccess`)
- **Vite** for the dev server and static build
- **three.js** 0.187, plain (no React, no react-three-fiber); the readout and timeline are plain DOM
- **uPlot** for the comparison chart, loaded only when it opens
- **Vitest** for unit tests

No UI framework, CSS framework, physics engine, post-processing stack or state library. Exact versions are pinned in [`package.json`](package.json); the reasons and docs links are in [`docs/TECH_STACK.md`](docs/TECH_STACK.md).

---

## Project layout

```txt
index.html            page shell: nav, canvas, readout, story card, timeline, footer
src/
  main.ts             page wiring: starts the parts in ui/, the landing switch, the frame loop
  styles/             all styles; change the look in styles/tokens.css (every colour, size and space)
  ui/                 the page (with main.ts, the only code that touches the DOM): replay, game/,
                      compare dialog, stage (the 3D view), landings.ts (the only file that reads mission JSON)
  data/               one JSON file per landing; every event has verified + source
  timeline/           WHAT happened WHEN: event types, current phase, interpolated altitude and speed
                      (pure: no DOM, no three.js, no clock, no network)
  flight/             WHAT IF: the game's descent model and rules (pure, like timeline/)
    descent.ts        point-mass descent fitted to Perseverance's reconstructed flight
    game.ts           the prologue (flown from Earth), the landing-camera rule and the scorecard's numbers
    pilot.ts          the hand-flown landing: controls, fuel, gusts, levels, points and stars (game rules)
  sound.ts            the game's generated sound (Web Audio, no audio files)
  chart/compare.ts    uPlot chart of the three missions' altitude against time
  chart/radar.ts      the game's radar: height against distance to the spot (Canvas 2D)
  scene/              HOW it looks (1 scene unit = 1 km, landing site at the origin, y up)
    scene.ts          renderer, lights, camera; composes the rest
    choreography.ts   pure: event times in, vehicle pose and camera shot out
    vehicle.ts        aeroshell, parachute, descent stage, rover and lander (our own shapes)
    mars.ts           Mars globe, map alignment, generated ground detail
    terrain.ts        each site's elevation (and image) patch, loaded after the first frame
    sky.ts, rocks.ts, dust.ts, maps.ts
public/textures/      regional Mars maps (2k or below)
public/terrain/       site heights and images, made by scripts/prepare-terrain.mjs
scripts/              one-off Node scripts for data prep; never run in the browser
docs/                 roadmap, data sources, known limits, role guides
```

**Dependency rules:** `timeline/` imports nothing that touches the DOM, three.js, the clock or the network. `scene/` imports nothing from `timeline/`; it takes plain numbers. `src/ui/` joins them. Styles use the tokens in `src/styles/tokens.css` only.

### Mission files

Each file in `src/data/` describes one landing: its sources, site, time reference, altitude reference, light time and a list of events. One event looks like this:

```json
{
  "id": "touchdown",
  "label": "Touchdown",
  "t_s": 348.1,
  "altitude_km": 0,
  "speed_km_s": 0.0024,
  "verified": true,
  "source": "Maddock et al. 2020, Table 3, p. 5",
  "note": "How the value was read or worked out.",
  "story": "A short plain-language note shown in the story card.",
  "story_source": "Where the story's facts come from"
}
```

Field names carry their units (`t_s`, `altitude_km`, `speed_km_s`). Every file is checked when it loads (`parseMission`) and by the test suite, so a new mission file is tested as soon as it exists. Perseverance also has a `track` of 31 reconstructed altitude and speed points, which the replay uses between events.

### Terrain

`scripts/prepare-terrain.mjs` turns USGS elevation models (and image mosaics, where there are any) into the small files in `public/terrain/`:

```bash
node scripts/prepare-terrain.mjs jezero <folder with the two Jezero .tif files>
node scripts/prepare-terrain.mjs gale       # reads USGS's files over HTTP
node scripts/prepare-terrain.mjs insight    # reads USGS's file over HTTP
```

Downloads are cached under `.cache/terrain/`. The output is already committed, so you only need this to rebuild the terrain.

---

## Performance

The target is a laptop with a GTX 1050 and 8 GB of RAM: 60 fps while playing and scrubbing, never below 30. The pixel ratio is capped at 1.5, textures stay at 2k or below, there is no post-processing pass, and terrain loads after the first frame.

---

## Roadmap

Milestones are in [`docs/ROADMAP.md`](docs/ROADMAP.md): M0 skeleton → M1 real numbers → M2 looks like Mars → M3 story → M4 compare landings → Later (Chandrayaan-3's lunar landing, a link from Kaksha). Still open: the exact UTC of Perseverance's entry and a frame-rate measurement on the target laptop.

---

## Contributing

Read [`AGENTS.md`](AGENTS.md) first. It applies to people as well as AI coding agents. In short:

1. **No number without a source.** Unsourced values stay `verified: false`.
2. **Say what is illustrative**, and add it to `docs/known-limits.md`.
3. **Keep it small.** No new dependency without discussion; reuse what exists.
4. **`pnpm check` must pass.**

---

## Credits

- **EDL data:** NASA/JPL landing press kits and the NASA Technical Reports Server papers listed in [`docs/data-sources.md`](docs/data-sources.md).
- **Terrain:** USGS Astrogeology: the Mars 2020 CTX DEM and orthoimage mosaics (Jezero), the MSL Gale merged DEM and orthophoto mosaic, and the CTX DTM of the InSight landing ellipse (Fergason et al. 2017). Public domain or "please credit authors", as each product page states.
- **Regional Mars maps:** [Solar System Scope](https://www.solarsystemscope.com/textures/), from NASA data, CC BY 4.0, cropped.

## Originality

Avrohan is an original replay, not a copy of NASA's Eyes or any mission animation: its own code, look, copy and name. It uses no NASA, JPL, ESA or ISRO logos or insignia and does not imply endorsement by any agency.

## Licence

No licence has been chosen yet. Until one is added, all rights are reserved by the author. The data and imagery keep their own terms (see Credits).

---

Made with ♥ by Uday Raj Sahai.
