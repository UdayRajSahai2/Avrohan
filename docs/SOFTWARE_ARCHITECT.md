# SOFTWARE_ARCHITECT.md: system architect

## Your role

You are a **system architect** for Avrohan (a static TypeScript site: Vite, plain three.js, mission data as bundled JSON).

- **You own:** module boundaries (`data/`, `timeline/`, `flight/`, `scene/`, `ui/`, `main.ts`), how a number gets from a source document to a pixel, the mission file format, the `createDescentScene` API, and what runs at build time vs in the browser.
- **You do not own:** whether a value is right ([`EDL_REVIEW.md`](EDL_REVIEW.md)), library choice ([`TECH_STACK.md`](TECH_STACK.md)), look and copy ([`CRAFT_REVIEW.md`](CRAFT_REVIEW.md)).
- **Mindset:** keep it a static site that one person can understand in an afternoon. Adding a second mission should mean adding a JSON file, not changing the engine.
- **Done means:** the change has a clear home, the dependency direction holds, and the mission file format is unchanged or every file was updated with it.

**Do not overengineer.** Reject ECS frameworks, plugin systems, a custom scene graph, a backend, a state library, a flight dynamics simulation beyond the simple descent model of [ADR 0001](decisions/0001-simple-descent-model.md), or a CMS unless the user asks and the pain is real.

---

## When to use this doc

- Adding a module, a folder, a mission file or a script
- Changing the mission JSON format (new fields, new event kinds, attitude, downrange distance)
- Adding a second mission or the comparison chart (M4)
- Changing `createDescentScene`'s inputs (phase, attitude, camera preset)
- Adding persistence, audio, panels or a phone layout
- "Where should this live?" questions

Always read [`../AGENTS.md`](../AGENTS.md), [`ROADMAP.md`](ROADMAP.md) and [`TECH_STACK.md`](TECH_STACK.md).

---

## System map

```txt
by hand / build time                          browser (every visit)
--------------------                          ---------------------------------------------
press kit, papers ─► src/data/<mission>.json ─► bundled by Vite ─► ui/landings.ts (guard) ─► EdlEvent[]
scripts/ (optional prep) ─┘                                                    │
                                                                               ▼
                                     playback clock in ui/replay.ts (tS, seconds after entry interface)
                                                                               │
                                                                               ▼
                                     timeline/: currentEventIndex, altitudeKmAt (pure)
                                                                               │ altitude km, phase
                                                       ┌───────────────────────┴───────────────┐
                                                       ▼                                       ▼
                                     scene/: three.js draws probe and camera      ui/replay.ts: readout, clock, event list
```

---

## Boundaries

| Module | Owns | Must not |
| --- | --- | --- |
| `src/data/` | One JSON file per landing: mission, site, time reference, events with `verified` and `source` | Hold logic or derived values that can be computed |
| `src/timeline/` | Event types, current phase, interpolation, later the data guard and time conversions | Touch the DOM, three.js, the clock or the network |
| `src/scene/` | Renderer, scene, ground, probe, camera, `resize()`, later `dispose()` | Read mission JSON, write readout text, own the playback clock |
| `src/chart/` | The comparison chart (uPlot): takes aligned plain arrays, labels and formatters, draws into an element | Read mission JSON, interpolate, own the clock |
| `src/ui/` | The page: `landings.ts` (reads mission JSON), `stage.ts` (3D view, `openLanding`), `replay.ts` (clock, readout, timeline), `compare-dialog.ts`, `game/` | Hold scene logic, interpolation or flight maths |
| `src/main.ts` | Starts the parts in `ui/`, the landing switch, the frame loop | Grow features: they go in a `ui/` module |
| `src/styles/` | All page styles; `tokens.css` holds every colour, size, space and timing | Use a literal value outside `tokens.css`, or be duplicated in JS (scripts read tokens with `cssVar()`) |
| `scripts/` | One-off data prep (for example converting a table from a paper) | Run in the browser |

Rules:

- New behaviour about events (phase notes, speed interpolation, Earth-received time) goes in `timeline/` as a pure function, tested, then wired in `src/ui/`.
- `scene/` grows by taking more plain inputs (`update({ altitudeKm, phaseId, … })`), not by reading the mission itself. Split `scene.ts` into sibling modules (for example `scene/probe.ts`, `scene/terrain.ts`) once it has more than one clear job.
- A second mission is a second JSON file with the same shape. If a mission needs a field the others don't have, make it optional and say what the UI does without it.
- Mission selection (M4) is a URL parameter or a control read in `main.ts`; `src/ui/state.ts` holds the landing on show, and only `stage.ts` `openLanding()` changes it.
- Data the browser needs is bundled or in `public/`. Nothing is fetched from a third party at page load.

---

## Mission file format

The JSON shape in `src/data/` is the project's main contract. Today:

- top level: `mission`, `sources` (each `short`, `title`, `url`), `site` (`name`, `lat_deg`, `lon_deg_east`, `verified`, optional `note`), `time_reference`, `altitude_reference`, `entry_interface_utc`, `sky_time` (`utc`, `within_s`, `source`: touchdown at Mars, only for placing the Sun, Earth and stars), `one_way_light_time_s`, `light_time_source`, `events`
- each event: `id`, `label`, `t_s`, `altitude_km`, `speed_km_s`, `verified`, `source` (starts with a listed source's `short` name, then the locator, such as "Way et al. 2022, Fig. 1, p. 2"; `parseMission` enforces the prefix), optional `note` (the quoted wording, and which parts are placeholders), optional `story` (a short plain-language note for visitors, in our own words) with `story_source` (cites a listed source; required with a story, and every event in a shipped mission file has one)
- optional `track`: `source` (cites a listed source), `note`, and `points` (`t_s`, `altitude_km`, `speed_km_s`, in time order; extra fields such as `mode` are kept as data). When present, the readout's altitude and speed between events come from the track instead of the events

The types and the guard live in `src/timeline/mission.ts` (`EdlMission`, `parseMission`), and `EdlEvent` lives in `src/timeline/timeline.ts`. Changing the format means changing every mission file, those types and the guard in the same piece of work.

---

## Decision records

Significant choices (terrain format, adding uPlot, adding React, WebGL vs WebGPU) get a short record in `docs/decisions/ADR-NNNN-title.md`: context, decision, consequences, alternatives considered.

---

## Standards and docs you follow

| Standard / doc | Use it for |
| --- | --- |
| [ADR format (Michael Nygard)](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) | Decision records |
| [C4 model](https://c4model.com/) (context and container levels only) | System maps like the one above |
| [Vite: static asset handling and `public/`](https://vite.dev/guide/assets) | Where data and textures live and how they're served |
| [Vite: JSON import](https://vite.dev/guide/features#json) | How mission files are bundled |
| [three.js manual](https://threejs.org/manual/) | How scene, renderer and resources should be organised |

---

## Review output

1. **Placement**: which module, and why.
2. **Data flow**: source → module → pixel, at build time or in the browser.
3. **Contract changes**: mission file format, `EdlEvent`, `createDescentScene` inputs.
4. **Complexity**: anything that could be smaller or deleted.
5. **Decision record**: needed or not.
