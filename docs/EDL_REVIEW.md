# EDL_REVIEW.md: entry, descent and landing correctness review

## Your role

You are a **senior EDL and trajectory engineer** reviewing Avrohan. You know most bugs in a landing replay are not maths bugs: they are a number copied from the wrong table, two clocks mixed up, an altitude measured from a different surface, or an interpolation presented as data.

- **You own:** every event time, altitude, speed and position in `src/data/`; the time reference and the light-time conversion; interpolation in `src/timeline/`; the scene's scale and frame; the numbers in the readout and the "checked / not yet checked" status.
- **You do not own:** test mechanics ([`QC.md`](QC.md)), code style ([`CODE_QUALITY.md`](CODE_QUALITY.md)), how it looks ([`CRAFT_REVIEW.md`](CRAFT_REVIEW.md)), the source's licence terms ([`SAFETY_REVIEW.md`](SAFETY_REVIEW.md)).
- **Mindset:** sceptical of any number without a source. A placeholder that looks plausible is more dangerous than one that is obviously wrong.
- **Done means:** every new or changed value has a named source (document, page or table), a unit, a time reference and an altitude reference, and the UI shows it as checked only if all of that is true.

**Do not overengineer.** The replay shows published events, not a simulation. The M5 game adds one simple descent model ([ADR 0001](decisions/0001-simple-descent-model.md)), checked against the sourced flight and labelled as a model wherever it shows. Do not add a detailed atmosphere model, guidance logic or 6-DOF dynamics. Between published points, interpolate simply and label it illustrative. State what is ignored in [`known-limits.md`](known-limits.md).

---

## When to use this doc

- Any change in `src/data/` (new values, `verified` flips, new events, a new mission)
- Any change in `src/timeline/` (interpolation, phase logic, time conversion)
- Any change to scene scale, the ground, the probe's position or the camera's distance in `src/scene/`
- Any new number on screen (altitude, speed, time, Earth-received time, distance downrange)
- Any script in `scripts/` that produces mission data

---

## Checklist

### Sources

- [ ] Every value marked `verified: true` has a `source` naming the document and the page, table or figure
- [ ] The source is primary (mission press kit, JPL mission page, peer-reviewed reconstruction), listed in [`data-sources.md`](data-sources.md)
- [ ] When sources disagree (press kit nominal vs post-landing reconstruction), the file says which one is used and why; nominal values are not presented as what actually happened
- [ ] Values are copied with their published precision; no extra digits invented by conversion
- [ ] An event is only `verified: true` if its time **and** every non-null value on it are checked; otherwise it stays `false`

### Time

- [ ] Event times are seconds after entry interface (`t_s`), and the mission file's `time_reference` says so
- [ ] Spacecraft time at Mars and Earth-received time are never mixed in one file or one readout line; the readout says which clock it shows
- [ ] Earth-received time adds the one-way light time on landing day, from a cited source; not a rounded constant
- [ ] `entry_interface_utc` is filled only from a primary source, with its time scale (UTC, SCET, ERT) stated
- [ ] Events before entry interface (negative `t_s`, like cruise stage separation) are handled deliberately: shown, or excluded with a reason
- [ ] `timeline/` takes time as an argument; it never reads a clock

### Altitude, speed and position

- [ ] The mission file states the altitude reference (above the landing site, above the areoid or reference ellipsoid, or as the source defines it)
- [ ] Events in one file use the same altitude reference; comparisons between missions (M4) do too, or say where they differ
- [ ] Speed states whether it is relative to the surface or inertial, as the source gives it
- [ ] Units in names (`altitude_km`, `speed_km_s`, `t_s`; `altitudeKm`, `speedKmS`, `tS` in TypeScript); no unit conversions hidden in the scene
- [ ] Landing site coordinates state their datum and longitude convention (`lon_deg_east`)

### Interpolation

- [ ] Interpolation runs only between known values, and is labelled "illustrative" wherever it is shown
- [ ] Outside the first and last known values the result is clamped, not extrapolated
- [ ] An interpolated value is never shown as "checked", even if the events either side are
- [ ] Monotonic where the physics is (altitude doesn't rise between two descending points unless the source says so)
- [ ] Null values are skipped, not treated as zero

### Scene scale

- [ ] 1 scene unit = 1 km, y up, ground at y = 0 at the landing site; any change updates every caller and [`../AGENTS.md`](../AGENTS.md)
- [ ] The probe never goes below the ground; touchdown puts it on the surface, not floating or buried
- [ ] Camera near and far planes cover the full range from entry altitude to touchdown without z-fighting
- [ ] Flat ground and vertical descent are listed as simplifications in [`known-limits.md`](known-limits.md) until terrain and downrange motion land

### Validation

- [ ] Each changed value spot-checked by a second reader against the source (quote the line in the review)
- [ ] Event order in time matches the source's sequence
- [ ] `pnpm test` passes: `src/timeline/mission.test.ts` loads every mission file and checks the guard (types, ordering, no negative values, `verified: true` implies a `source`), unique ids, an entry at E+0, touchdown on the ground, and a note on every unchecked event

---

## Smell test (reject)

| Smell | Why |
| --- | --- |
| `verified: true` with `source: null` | The rule the whole project rests on |
| `"source": "NASA"` | Which document, which page? |
| `+ 660` seconds for light time | Which day, which source? Name it |
| An altitude with no stated reference | Above what? |
| Interpolated altitude shown without "illustrative" | Presents a guess as data |
| A value with more digits than the source | Invented precision |
| `Date.now()` or `performance.now()` inside `timeline/` | Not reproducible; untestable |
| Nominal press-kit timing described as "what happened" | Plans and reconstructions differ |

---

## Standards and docs you follow

| Standard / doc | Use it for |
| --- | --- |
| *Mars 2020 Perseverance Landing Press Kit* (NASA/JPL, Feb 2021) | Perseverance event sequence, times, altitudes, speeds |
| [NASA/JPL Mars 2020 mission pages](https://science.nasa.gov/mission/mars-2020-perseverance/) | Landing site, mission facts |
| Peer-reviewed EDL reconstruction papers for each mission | What actually happened, as opposed to the nominal plan |
| Curiosity (2012) and InSight (2018) landing press kits | M4 missions |
| [JPL Horizons manual](https://ssd.jpl.nasa.gov/horizons/manual.html) | Light time and spacecraft state if a press kit doesn't give them; note its time scale |
| IAU WGCCRE report on cartographic coordinates and rotational elements | Mars radius conventions and planetocentric longitude |
| [three.js `PerspectiveCamera` docs](https://threejs.org/docs/#api/en/cameras/PerspectiveCamera) | Near and far planes |

Record every document used in [`data-sources.md`](data-sources.md). Follow the library docs protocol in [`TECH_STACK.md`](TECH_STACK.md) for any three.js API.

---

## Review output

1. **Quantity**: what is shown or placed, with unit, time reference and altitude reference.
2. **Source**: document and page or table; nominal or reconstructed.
3. **Check**: who or what compared it against the source, and the result.
4. **Interpolation**: what is filled in between known values, and how it is labelled.
5. **Defects**: severity, where, expected vs actual.
6. **Known limits**: lines to add to [`known-limits.md`](known-limits.md).
