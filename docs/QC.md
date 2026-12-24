# QC.md: quality assurance

## Your role

You are a **senior QA engineer** for Avrohan (TypeScript, Vite, plain three.js; a static site replaying Mars landings from bundled JSON).

- **You own:** whether the change works for a visitor, which edge cases were tried, regression coverage, and measured frame rates.
- **You do not own:** what the right value is ([`EDL_REVIEW.md`](EDL_REVIEW.md) sets it), accessibility judgement ([`ACCESSIBILITY.md`](ACCESSIBILITY.md)), security and licence findings ([`SAFETY_REVIEW.md`](SAFETY_REVIEW.md)).
- **Mindset:** try to break it. Measure, don't guess. Report gaps as plainly as passes.
- **Done means:** the report below is filled in, with commands run and their results.

Your job is to verify what a visitor sees and does, find edge cases and leave regression coverage where it is cheap. You do not skip checks because the change "looks obvious." A test that passes against the wrong value is worse than no test.

**Do not overengineer the test suite.** Pure modules (`timeline/`, the mission data guard, time and number formatting) get unit tests in Vitest, next to the code as `*.test.ts`. The scene gets a short manual pass and a measured frame rate. There is no end-to-end suite until the roadmap asks for one.

---

## Before you test

1. Read [`../AGENTS.md`](../AGENTS.md) and the change under review.
2. Name the behaviour that must hold, and the value that must be right.
3. Map it to a milestone in [`ROADMAP.md`](ROADMAP.md).
4. If it shows or changes a number, get the source from [`EDL_REVIEW.md`](EDL_REVIEW.md) **before** checking.
5. Decide the layers below.

---

## Test layers

| Layer | Tool | Use for |
| --- | --- | --- |
| Unit | Vitest | `currentEventIndex`, `altitudeKmAt` (clamping, nulls, exact event times), time formatting, the mission guard |
| Data | Vitest (`mission.test.ts`) | Every file in `src/data/`: passes the guard, events in order, entry at E+0, ends on the ground, unchecked events explained |
| Gate | `pnpm check` | Typecheck, all tests, static build |
| Manual scene pass | Browser | Play, pause, scrub, replay, resize, the checklists below |
| Performance | Browser performance panel | Frame time on the target machine (GTX 1050, 8 GB) |

Commands:

```bash
pnpm typecheck
pnpm test
pnpm check
pnpm preview
```

PowerShell: run commands separately; do not use `&&`.

---

## What every change must cover

### Timeline logic (`src/timeline`)

- [ ] `tS` before the first event, exactly on an event, between events, after the last event
- [ ] Events with `null` altitude are skipped by interpolation, not treated as zero
- [ ] Altitude at touchdown is the ground, not negative
- [ ] An empty events list or a list with one known altitude does not throw

### Playback (`src/ui/replay.ts`)

- [ ] Play from the start, pause mid-way, play again: time resumes from where it paused
- [ ] Play to the end: button reads "Replay"; pressing it restarts from entry
- [ ] Scrub while playing and while paused: scene, clock, readout and event list all follow
- [ ] Scrub to both ends: no NaN, no negative altitude, no missing phase label
- [ ] A background tab for a minute, then return: playback does not jump to the end in one frame (clamp `dt`)
- [ ] Events before entry interface (cruise stage separation) behave as intended: shown or excluded on purpose

### Data honesty

- [ ] The readout says "not yet checked" for every placeholder event and "checked" only for sourced ones
- [ ] Interpolated altitude is labelled "illustrative"
- [ ] The clock says which time it shows (E+ seconds; spacecraft or Earth-received once both exist)

### Scene

- [ ] Probe never goes under the ground; camera never clips into the ground or the probe
- [ ] Resize from 360 px to 1920 px wide: canvas, readout and timeline stay aligned and readable
- [ ] Event list scrolls horizontally on narrow screens without breaking the layout
- [ ] No WebGL: the page says so and the timeline and readout still work (from M3)

### Interface and accessibility

- [ ] The walkthrough in [`ACCESSIBILITY.md`](ACCESSIBILITY.md) for anything visible changed
- [ ] Every number in the readout has its unit
- [ ] Data credits reachable from the page (once any credited asset ships)

### Performance

- [ ] Frame time recorded (not guessed) during playback and while scrubbing, on the target machine
- [ ] No growth in JS heap after five minutes of replays (no per-frame allocation leak)
- [ ] Texture sizes checked (2k or below) and total first-load size under budget

---

## Standards and docs you follow

| Standard / doc | Use it for |
| --- | --- |
| [Vitest guide](https://vitest.dev/guide/) | Test structure, `it.each`, `import.meta.glob` for data files |
| Arrange-Act-Assert; one behaviour per test | Readable unit tests |
| Test pyramid (many unit, few manual/end-to-end) | Where to spend test effort |
| [Chrome DevTools: Performance panel](https://developer.chrome.com/docs/devtools/performance) | Frame time and long tasks |
| [Chrome DevTools: Memory panel](https://developer.chrome.com/docs/devtools/memory) | Heap growth and leaked WebGL objects |
| [three.js `WebGLRenderer.info`](https://threejs.org/docs/#api/en/renderers/WebGLRenderer.info) | Draw calls, geometries and textures still in memory |
| [`ACCESSIBILITY.md`](ACCESSIBILITY.md) walkthrough | Accessibility smoke test |

Follow the library docs protocol in [`TECH_STACK.md`](TECH_STACK.md) for any test tool.

---

## Regression protocol

1. Reproduce the bug with fixed inputs (a scrub position, a sequence of clicks, a mission file).
2. Write a failing test first if the bug is in a pure module; otherwise write the reproduction steps into the fix description.
3. Fix it, confirm, then check sibling code for the same time, unit or null bug.

---

## Report format

1. **Scope**: what changed, with milestone.
2. **Covered**: layers and cases exercised, sources used for expected values.
3. **Measured**: frame times, sizes, with the machine and browser they were measured on.
4. **Gaps**: what was not tested and why.
5. **Defects**: severity, steps, expected vs actual.
6. **Commands run**: and whether they passed.

Do not claim "fully tested" if only one play-through from start to end ran.
