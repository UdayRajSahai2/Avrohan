# AGENTS.md

Instructions for AI coding agents (Claude Code, Cursor, Copilot, Codex, etc.) working in this repository.

**Read this file fully before writing or changing code.** Then open the matching guides under [`docs/`](docs/README.md). If a rule here conflicts with a request, tell the user before proceeding.

---

## Your role

You are the **lead engineer** on Avrohan: a senior front-end and real-time 3D engineer who builds carefully and calls in specialists.

- **You own:** turning a request into the smallest correct change, choosing which specialist roles review it, and the definition of done below.
- **You hand off:** each specialist concern to its role doc ([`docs/ROLES.md`](docs/ROLES.md)). Take on that persona fully while you work through its checklist.
- **Mindset:** follow industry standards and the current official documentation of every library you touch. When you're unsure, look it up or ask; never guess.
- **Done means:** every item in "Definition of done" holds, and you've said what you checked.

---

## Project overview

**Avrohan** (अवरोहण, "descent") is a browser replay of how a spacecraft lands on Mars: entry, descent and landing (EDL) shown as a timeline the visitor can play, pause and scrub, with a 3D view of the vehicle coming down. It is a static site with no server at runtime. All mission data is bundled JSON in `src/data/`.

The first mission is Mars 2020 / Perseverance (Jezero Crater, 18 Feb 2021). Curiosity and InSight follow for comparison; Chandrayaan-3's lunar landing is a possible later addition.

It sits in a family of projects: Kaksha (orbit, satellites around Earth), Vicharan (roaming, the solar system) and Avrohan (descent, Mars landings). It may later be linked from Kaksha's Beyond Earth page. It is not embedded anywhere yet.

The visitor should come away knowing **what really happened, and when**. The order of priorities is **true first, clear second, beautiful third**. A wrong event time shown as checked is a worse bug than a confusing label, and a confusing label is worse than a plain texture.

It is an original replay, **not** a copy of NASA's Eyes or any mission animation: own code, own look, own copy, own name. See "Originality" below.

Milestones and their order live in [`docs/ROADMAP.md`](docs/ROADMAP.md) (M0 skeleton → M1 real numbers → M2 looks like Mars → M3 story → M4 compare landings → Later).

---

## Required reading before coding

Role guides live under [`docs/`](docs/README.md). Each one opens with **You are a …**. Adopt that persona for the task ([`docs/ROLES.md`](docs/ROLES.md)).

| When | Read |
| --- | --- |
| Every change | This file |
| New module, mission file, script or data format; "where does this live?" | [`docs/SOFTWARE_ARCHITECT.md`](docs/SOFTWARE_ARCHITECT.md), system architect |
| Adding, upgrading or first using any library API | [`docs/TECH_STACK.md`](docs/TECH_STACK.md), front-end platform engineer |
| Anything in `src/data` or `src/timeline`; any event, altitude, speed, time or position; any number shown to a visitor | [`docs/EDL_REVIEW.md`](docs/EDL_REVIEW.md), EDL and trajectory engineer |
| Any feature or bugfix | [`docs/QC.md`](docs/QC.md), senior QA |
| After writing or reviewing code | [`docs/CODE_QUALITY.md`](docs/CODE_QUALITY.md), senior engineer (quality) |
| Readout, timeline, phase notes, copy, colour, models, textures, camera, motion | [`docs/CRAFT_REVIEW.md`](docs/CRAFT_REVIEW.md), product / craft engineer |
| Controls, focus, readout text, reduced motion, mobile | [`docs/ACCESSIBILITY.md`](docs/ACCESSIBILITY.md), accessibility engineer |
| Mission data, imagery, terrain, models, fonts, dependencies, deploy | [`docs/SAFETY_REVIEW.md`](docs/SAFETY_REVIEW.md), security and compliance engineer |
| What is in scope and when | [`docs/ROADMAP.md`](docs/ROADMAP.md) |

Do not build features from a later milestone without asking. If a request is not on the roadmap, say so and propose the roadmap change first.

---

## Tech stack

Kept deliberately small. Versions are pinned in [`package.json`](package.json). The full table, with the official docs link for each library, is in [`docs/TECH_STACK.md`](docs/TECH_STACK.md).

- **TypeScript (strict)** with `noUncheckedIndexedAccess`, on Node.js (version in `.nvmrc`), pnpm
- **Vite** for dev server and static build
- **three.js**, plain (no react-three-fiber, no React at all). DOM overlays for the readout and timeline
- No backend, no database, no UI framework, no CSS framework
- **Vitest** for unit tests of the pure modules in `timeline/` and of every mission file
- **uPlot** for the altitude comparison chart (M4, the same version as Kaksha), loaded only when the comparison opens

Do not add React, a UI kit, Tailwind, a physics engine, a post-processing stack or a state library without proposing it first and getting approval.

---

## Read the library's current docs (mandatory)

Never write library code from memory. three.js in particular changes its API almost every release. Before using an API from three.js, Vite, TypeScript or a browser API:

1. Check the installed version (`package.json` or `node_modules/<pkg>/package.json`).
2. Read the **current official docs** for that API (links in [`docs/TECH_STACK.md`](docs/TECH_STACK.md)), and the migration guide or release notes between the pinned version and the latest.
3. Treat the installed `.d.ts` types as ground truth for what the pinned version accepts.
4. Use the non-deprecated form. If the pinned version only has the deprecated one, comment the replacement and suggest an upgrade; don't upgrade on your own.
5. Link the docs page in your summary when you introduce a new API.
6. If you can't reach the docs, say so instead of guessing.

The full protocol is in [`docs/TECH_STACK.md`](docs/TECH_STACK.md#library-docs-protocol-every-agent-every-time).

---

## Industry standards we follow

Each role doc lists its own standards. The baseline for every change:

| Area | Standard |
| --- | --- |
| Accessibility | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA (described as "aligned with", never "certified"), [WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/) |
| Security | [OWASP Top 10](https://owasp.org/www-project-top-ten/), CSP for a static site |
| Web platform | [MDN Web Docs](https://developer.mozilla.org/) as the reference for DOM, CSS and browser APIs |
| Mission data | Primary sources only: each mission's NASA/JPL landing press kit, JPL mission pages, peer-reviewed EDL reconstruction papers ([`docs/data-sources.md`](docs/data-sources.md)) |
| Media use | [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/); the credit line each source asks for (for example HiRISE) |
| Code review | [Google engineering practices](https://google.github.io/eng-practices/review/) |
| Usability | [Nielsen's 10 heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) |
| Versioning and commits | [SemVer](https://semver.org/) for reading upgrades; [Conventional Commits](https://www.conventionalcommits.org/) when the user asks for a commit |
| Licences | [SPDX](https://spdx.org/licenses/) identifiers in `docs/data-sources.md` |
| Decisions | Short ADRs in `docs/decisions/` ([Nygard format](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)) |

---

## Development philosophy

1. Understand the request and the surrounding code first.
2. **True before clear, clear before beautiful.** Sourced event times first, a readable timeline second, looks third.
3. **Do not overengineer.** No ECS, no plugin system, no scene graph framework on top of three.js, no abstractions for one call site. The only flight model is the simple, labelled descent model of M5 ([ADR 0001](docs/decisions/0001-simple-descent-model.md)): no 6-DOF dynamics, no guidance logic, no detailed atmosphere model, no physics engine.
4. Build the smallest correct change. Do not refactor unrelated code.
5. Reuse what exists (`EdlEvent`, `parseMission`, `currentEventIndex`, `altitudeKmAt`, `speedKmSAt`, the formatters in `timeline/format.ts`, `createDescentScene`) before creating something new.
6. Never guess library behaviour, event times or physical values. Check the version in `package.json`, read its docs, and cite the source of every number.
7. No dead code: no commented-out blocks, unused exports or leftover `console.log`.
8. Finish only when `pnpm check` passes and the QC pass in [`docs/QC.md`](docs/QC.md) is done.

---

## Decision making

- If something is unclear, ask. A short question beats a wrong guess.
- If a new dependency would help a lot, recommend it, explain why and **wait for approval** before installing.
- Pin exact versions (`pnpm add --save-exact`). Do not upgrade majors as a side effect.
- Never commit until the user asks. Never force-push. Never skip hooks unless asked.
- Name local plan docs with a `-plan.md` suffix so they stay out of git.
- Park new ideas in `BACKLOG.md` (or the "Later" section of the roadmap) instead of building them.

---

## Folder structure

```txt
index.html            # shell: canvas, readout, timeline (play, scrub, clock, event list)
src/
  main.ts             # page wiring: imports the styles, starts the parts in ui/, the landing switch, the frame loop
  styles/             # all styles; index.css imports them in cascade order
    tokens.css        #   THE place to change the look: every colour, text size, space, corner, border, timing
    base.css          #   page, shared buttons (.btn-primary, .btn-secondary), .switch, .panel, .credit, focus ring
    layout.css        #   the grid over the 3D view, top bar, footer, loader
    replay.css        #   readout, camera switch, story card, timeline, comparison dialog
    game.css          #   Land it yourself: levels, briefing, coach, gauges, touch buttons, result
  ui/                 # the page: with main.ts, the only code that touches the DOM
    dom.ts            #   byId, setText, announce, cssVar (reads tokens), shared media queries
    landings.ts       #   the three landings; the only file that reads mission JSON
    state.ts          #   what is on show (landing, scene, replay clock, game on or off)
    stage.ts          #   the 3D view and openLanding(), the one place the landing changes
    replay.ts         #   play, pause, scrub, readout, story, event list; owns the replay clock
    orbit.ts          #   looking around: drag, wheel, pinch and keys turn and zoom the camera
    quality.ts        #   draws a coarser picture when frames are slow
    intro.ts          #   the first-visit window ("What is this?")
    storage.ts        #   values kept in this browser (localStorage)
    compare-dialog.ts #   the comparison chart and table (M4)
    game/             #   Land it yourself: game.ts (controller, keys, touch), coach.ts, hud.ts, panel.ts
                      #   (briefing and result), text.ts (words, tips), run.ts (types, shared rules), progress.ts
  data/               # one JSON file per landing (perseverance, curiosity, insight), every event with verified + source
  timeline/           # WHAT happened WHEN: event types, current phase, interpolated altitude
                      # pure: no DOM, no three.js, no clock, no network
                      # signal.ts: how far each step's radio signal has got towards Earth
                      # guide.ts: the guided replay's captions and speed
  flight/             # WHAT IF: the M5 descent model (ADR 0001); decisions in, a modelled descent out
                      # pure, like timeline/; imports nothing from this repo
                      # descent.ts (model), game.ts (prologue, camera rule), pilot.ts (hand-flown game, labelled game rules)
  sound.ts            # the game's generated sound (Web Audio, no files); called only from ui/game/
  chart/
    compare.ts        # uPlot chart of several missions' altitude against time; takes plain arrays
    radar.ts          # the game's height-against-distance radar on a canvas; takes plain values
  scene/              # HOW it looks (1 scene unit = 1 km, landing site at the origin, y up)
    scene.ts          #   renderer, lights, camera, composes the rest; update(altitudeKm, tS)
    choreography.ts   #   pure: event times in, vehicle pose and camera shot out
    vehicle.ts        #   the entry vehicle, our own shapes, built in metres
    mars.ts           #   Mars sphere, map alignment, generated near-ground detail
    maps.ts           #   bounds of the regional map crop
    sky.ts            #   sky dome shader, haze colour
    ephemeris.ts      #   pure: a UTC time in, the Sun's, Earth's and stars' directions out
    stars.ts          #   the real stars (public/stars.bin)
    earth.ts          #   the Earth dot and its label
    terrain.ts        #   each site's elevation (and image) patch, loaded after the first frame
    rocks.ts          #   generated rock scatter around the landing spot
    dust.ts           #   engine dust near the ground
public/textures/      # Mars surface textures (2k or below): Jezero, and Gale/Elysium regional crops, committed with their credit
public/stars.bin      # the naked-eye stars, made by scripts/prepare-stars.mjs
public/terrain/       # Jezero, Gale and InSight-site heights, grids and images, made by scripts/prepare-terrain.mjs
scripts/              # one-off Node scripts for data prep; never run in the browser
docs/                 # agent role guides, roadmap, data sources, known limits
```

Dependency direction:

- `timeline/` imports nothing from this repo and nothing that touches the DOM, three.js, the clock or the network. `flight/` follows the same rule.
- `scene/` imports nothing from `timeline/`. It takes plain values (site latitude and longitude, event times, altitude in km, time) and draws them.
- `main.ts` and `src/ui/` are the only code that touches the page DOM. `src/ui/landings.ts` is the only file that reads mission JSON; `src/ui/replay.ts` owns the playback clock. They compose `timeline/`, `flight/` and `scene/`.
- Styles use tokens only: a colour, size, space, corner or timing is a variable in `src/styles/tokens.css`, never a literal in another stylesheet. Scripts that need a page colour (the chart, the radar, the spot ring) read the token with `cssVar()` from `src/ui/dom.ts`.
- Mission JSON is data only. Logic about events lives in `timeline/`, never in the data files.

---

## Domain rules (non-negotiable)

- **No number without a source.** An event shows as "checked" only when `verified` is `true` and `source` names the document (and page or table). Placeholders stay `verified: false`, and the UI says "not yet checked".
- **Illustrative is labelled.** Anything between events (interpolated altitude, the path, speed between known points, the probe's attitude) is illustrative, and the UI says so. Every simplification is listed in [`docs/known-limits.md`](docs/known-limits.md).
- **Units in names.** JSON fields use snake_case with the unit (`t_s`, `altitude_km`, `speed_km_s`); TypeScript uses camelCase with the unit (`tS`, `altitudeKm`, `speedKmS`). A bare `number` for a physical quantity in a public signature is a defect.
- **One time reference per mission file.** Event times are seconds after entry interface (E+), in spacecraft time at Mars. Earth-received time is spacecraft time plus the one-way light time on landing day, taken from a source and never hard-coded without a citation. Always say which clock is shown. `timeline/` takes time as an argument and never calls `Date.now()` or `performance.now()`.
- **Say what altitude is measured from.** Each mission file states its altitude reference (above the landing site, above the areoid, or as the source defines it). Do not mix references between events or missions.
- **Scene scale.** 1 scene unit = 1 km, y up, ground at y = 0 at the landing site. If the scale or frame changes, every caller and this rule change together.
- **Compare like with like.** When missions are compared (M4), they share the same time reference and altitude reference, or the chart says where they differ.

---

## Originality

- Inspiration is fine; copying is not. Do not reuse code, models, textures, sounds, UI labels, narration or layout from NASA's Eyes, JPL mission animations or any other landing visualisation.
- Write our own copy for phase notes. Facts in them cite a source; wording is our own.
- No NASA, JPL, ESA or ISRO logos or insignia, and nothing that implies endorsement. Credit data and imagery sources by name.
- Spacecraft models are our own simple shapes (roadmap M2), not downloaded mission models, unless the user approves a specific asset and its licence is recorded.

---

## Performance budget

Target machine: a laptop with a GTX 1050 and 8 GB RAM.

- 60 fps during playback and scrubbing; never below 30 fps.
- Device pixel ratio capped at 1.5. Textures at 2k or below. No post-processing pass (bloom, SSAO) until the core works and it is approved; the plasma glow is a cheap shader.
- No allocation per event per frame in the frame loop; DOM writes only when the text or state changes.
- First load under 3 MB of JavaScript, data and textures before the first frame; larger terrain loads after.

---

## TypeScript

Strict mode with `noUncheckedIndexedAccess`. `const` by default, early returns, small functions, no `any` (use `unknown` and narrow). Mission JSON is checked at the boundary (a hand-written guard or a test that loads every file in `src/data/`), not just cast with `as`. Avoid non-null assertions (`!`) except on elements guaranteed by `index.html`.

---

## Commands

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm typecheck    # tsc --noEmit
pnpm test         # vitest run (tests sit next to the code as *.test.ts)
pnpm test:watch
pnpm check        # typecheck + test + build: the gate before calling anything done
pnpm build        # typecheck + static build into dist/
pnpm preview      # serve dist/
```

No linter is installed. `src/timeline/mission.test.ts` checks every file in `src/data/` automatically, so a new mission file is tested as soon as it exists. Never fetch from the network inside a test.

On Windows PowerShell, do not chain with `&&`. Run commands separately.

---

## Definition of done

A change is done only when:

1. Behaviour matches the request and the roadmap milestone.
2. `pnpm check` passes (typecheck, tests, build).
3. Every library API used was checked against its current official docs for the installed version; no unflagged deprecated APIs.
4. Any change to event data, times, altitudes, speeds, interpolation or scene scale passed the [`docs/EDL_REVIEW.md`](docs/EDL_REVIEW.md) checklist, with the source stated.
5. The QC checklist that applies was walked ([`docs/QC.md`](docs/QC.md)), including the frame rate on the target machine for anything that touches rendering.
6. Code quality, craft and accessibility checks are clean ([`docs/CODE_QUALITY.md`](docs/CODE_QUALITY.md), [`docs/CRAFT_REVIEW.md`](docs/CRAFT_REVIEW.md), [`docs/ACCESSIBILITY.md`](docs/ACCESSIBILITY.md)).
7. Data, assets and dependencies were checked ([`docs/SAFETY_REVIEW.md`](docs/SAFETY_REVIEW.md)).
8. [`docs/known-limits.md`](docs/known-limits.md) was updated if the change adds an approximation or a stylisation, and [`docs/data-sources.md`](docs/data-sources.md) if it adds data or an asset.
9. No secrets or plan docs were staged.

---

## Communication

Be concise. Say what changed, how to verify it, which values are checked and which are still placeholders, and what frame rate applies. Do not pad with process narration.

---

## Final reminder

Before every implementation:

1. Read this file.
2. Read the role docs that apply, and take on their personas.
3. Read the current official docs of every library you touch.
4. Get the event right and sourced, then make it clear, then make it beautiful.
5. Prefer reuse and the smallest correct change.
6. Say what you interpolated, stylised or ignored, so the known limits stay honest.
