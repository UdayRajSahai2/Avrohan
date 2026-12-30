import { describe, expect, it } from "vitest";
import { type EdlMission, parseMission } from "./mission";

// Every mission file in src/data/, bundled the same way the app bundles them.
const files = import.meta.glob<unknown>("../data/*.json", { eager: true, import: "default" });

function validMission(): EdlMission {
  return {
    mission: "Test",
    about: "A test landing.",
    about_source: "Kit p. 3",
    intro: { title: "How?", mission: "To look.", stakes: "A lot.", problem: "It is far.", source: "Kit p. 3" },
    sources: [{ short: "Kit", title: "Test press kit", url: "https://example.org/kit.pdf" }],
    site: { name: "Somewhere", lat_deg: 0, lon_deg_east: 0, verified: false },
    time_reference: "Seconds after entry",
    altitude_reference: "Above the surface",
    entry_interface_utc: null,
    sky_time: { utc: "2021-02-18T20:43:38Z", within_s: 60, source: "Kit p. 1" },
    one_way_light_time_s: 600,
    light_time_source: "Kit p. 1",
    events: [
      { id: "entry", label: "Entry", t_s: 0, altitude_km: 100, speed_km_s: 5, verified: true, source: "Kit p. 2" },
      { id: "touchdown", label: "Touchdown", t_s: 400, altitude_km: 0, speed_km_s: 0, verified: false, source: null },
    ],
  };
}

describe("parseMission", () => {
  it("accepts a valid mission", () => {
    expect(parseMission(validMission()).mission).toBe("Test");
  });

  it.each<[string, (m: EdlMission) => void, RegExp]>([
    ["a verified event without a source", (m) => void (m.events[0]!.source = null), /verified without a source/],
    ["events out of time order", (m) => void (m.events[1]!.t_s = -1), /earlier than the event before it/],
    ["a non-numeric altitude", (m) => void ((m.events[0] as { altitude_km: unknown }).altitude_km = "100"), /numbers or null/],
    ["a negative altitude", (m) => void (m.events[0]!.altitude_km = -1), /cannot be negative/],
    ["an empty event list", (m) => void (m.events = []), /non-empty list/],
    ["a light time without a source", (m) => void (m.light_time_source = null), /light_time_source/],
    ["a sky time that is not a date", (m) => void (m.sky_time.utc = "soon"), /sky_time/],
    ["a sky time from no listed source", (m) => void (m.sky_time.source = "A blog"), /sky_time/],
    ["a citation that names no listed source", (m) => void (m.events[0]!.source = "Some paper p. 2"), /listed source/],
    ["an empty source list", (m) => void (m.sources = []), /sources must be a non-empty list/],
    ["a story without a source", (m) => void (m.events[0]!.story = "It glows."), /needs a story_source/],
    [
      "a story source that names no listed source",
      (m) => Object.assign(m.events[0]!, { story: "It glows.", story_source: "A blog" }),
      /story_source must start with a listed source/,
    ],
    ["a caption without a source", (m) => void (m.events[0]!.caption = "It falls."), /needs a caption_source/],
    [
      "a caption source that names no listed source",
      (m) => Object.assign(m.events[0]!, { caption: "It falls.", caption_source: "A blog" }),
      /caption_source must start with a listed source/,
    ],
    ["an intro without its stakes", (m) => void (m.intro.stakes = ""), /intro needs/],
    ["an intro from no listed source", (m) => void (m.intro.source = "A blog"), /intro needs/],
    ["a missing about note", (m) => void ((m as { about: unknown }).about = ""), /about must be text/],
    ["an about note from no listed source", (m) => void (m.about_source = "A blog"), /about_source/],
    ["a missing altitude reference", (m) => void ((m as { altitude_reference: unknown }).altitude_reference = ""), /altitude_reference/],
  ])("rejects %s", (_name, mutate, message) => {
    const m = validMission();
    mutate(m);
    expect(() => parseMission(m)).toThrow(message);
  });

  it("rejects things that are not a mission at all", () => {
    expect(() => parseMission(null)).toThrow(/not an object/);
    expect(() => parseMission([])).toThrow(/not an object/);
  });
});

describe("mission files in src/data", () => {
  it("has at least one file", () => {
    expect(Object.keys(files).length).toBeGreaterThan(0);
  });

  for (const [path, data] of Object.entries(files)) {
    describe(path, () => {
      const mission = parseMission(data);

      it("passes the guard", () => {
        expect(mission.events.length).toBeGreaterThan(0);
      });
      it("has an entry event at E+0", () => {
        expect(mission.events.some((e) => e.t_s === 0)).toBe(true);
      });
      it("has unique event ids", () => {
        const ids = mission.events.map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
      });
      it("ends with the vehicle on the ground", () => {
        expect(mission.events.at(-1)?.altitude_km).toBe(0);
      });
      it("tells every event's story, with a source", () => {
        for (const e of mission.events) {
          expect(e.story, e.id).toBeTruthy();
          expect(e.story_source, e.id).toBeTruthy();
        }
      });
      it("explains every unchecked event in a note", () => {
        for (const e of mission.events) if (!e.verified) expect(e.note, e.id).toBeTruthy();
      });
      it("has a track (if any) from entry to touchdown, ending on the ground", () => {
        const points = mission.track?.points;
        if (!points) return;
        const last = mission.events.at(-1);
        expect(points[0]?.t_s).toBeLessThan(1);
        expect(points.at(-1)?.t_s).toBe(last?.t_s);
        expect(points.at(-1)?.altitude_km).toBe(0);
      });
    });
  }
});

describe("parseMission track", () => {
  const withTrack = (points: unknown, source = "Kit p. 9") => ({
    ...validMission(),
    track: { source, note: "Reconstructed.", points },
  });
  const pts = [
    { t_s: 0, altitude_km: 100, speed_km_s: 5 },
    { t_s: 10, altitude_km: 90, speed_km_s: 4 },
  ];

  it("accepts a track of increasing points", () => {
    expect(parseMission(withTrack(pts)).track?.points).toHaveLength(2);
  });
  it("rejects points out of order", () => {
    expect(() => parseMission(withTrack([pts[1], pts[0]]))).toThrow(/not later than/);
  });
  it("rejects a point with a missing value", () => {
    expect(() => parseMission(withTrack([pts[0], { t_s: 10, altitude_km: null, speed_km_s: 4 }]))).toThrow(/track.points\[1\]/);
  });
  it("rejects a track point placed off the planet's grid", () => {
    expect(() => parseMission(withTrack([pts[0], { t_s: 10, altitude_km: 1, speed_km_s: 4, lat_deg: 95 }]))).toThrow(/out of range/);
    expect(() => parseMission(withTrack([pts[0], { t_s: 10, altitude_km: 1, speed_km_s: 4, lon_deg_east: 400 }]))).toThrow(/out of range/);
  });
  it("rejects a track whose source names no listed source", () => {
    expect(() => parseMission(withTrack(pts, "Somewhere p. 9"))).toThrow(/track needs a source/);
  });
});
