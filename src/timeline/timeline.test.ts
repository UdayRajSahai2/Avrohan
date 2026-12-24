import { describe, expect, it } from "vitest";
import { adjacentEventTime, alignAltitudes, altitudeKmAt, bearingDeg, currentEventIndex, destinationDeg, type EdlEvent, flightAt, sourcedAltitudes, speedKmSAt, type TrackPoint } from "./timeline";

// Made-up events: round numbers so expected values are easy to check by hand.
function ev(id: string, tS: number, altitudeKm: number | null, speedKmS: number | null): EdlEvent {
  return { id, label: id, t_s: tS, altitude_km: altitudeKm, speed_km_s: speedKmS, verified: false, source: null };
}
const events: EdlEvent[] = [
  ev("before", -100, null, null),
  ev("a", 0, 100, 5),
  ev("gap", 50, null, null),
  ev("b", 100, 10, 1),
  ev("c", 200, 0, 0),
];

describe("currentEventIndex", () => {
  it("is -1 before the first event", () => {
    expect(currentEventIndex(events, -101)).toBe(-1);
  });
  it("counts an event as current from its exact time", () => {
    expect(currentEventIndex(events, 0)).toBe(1);
    expect(currentEventIndex(events, 100)).toBe(3);
  });
  it("stays on the previous event between events", () => {
    expect(currentEventIndex(events, 99.9)).toBe(2);
  });
  it("is the last event after the end", () => {
    expect(currentEventIndex(events, 1e6)).toBe(4);
  });
  it("is -1 for no events", () => {
    expect(currentEventIndex([], 0)).toBe(-1);
  });
});

describe("altitudeKmAt", () => {
  it("returns the event value at an event time", () => {
    expect(altitudeKmAt(events, 0)).toBe(100);
    expect(altitudeKmAt(events, 100)).toBe(10);
  });
  it("interpolates linearly and skips events with a null value", () => {
    expect(altitudeKmAt(events, 50)).toBeCloseTo(55, 10);
    expect(altitudeKmAt(events, 150)).toBeCloseTo(5, 10);
  });
  it("clamps before the first and after the last known value", () => {
    expect(altitudeKmAt(events, -100)).toBe(100);
    expect(altitudeKmAt(events, 500)).toBe(0);
  });
  it("never goes below the ground at touchdown", () => {
    for (let t = 100; t <= 300; t += 7) expect(altitudeKmAt(events, t)).toBeGreaterThanOrEqual(0);
  });
  it("is null with no known values, and constant with one", () => {
    expect(altitudeKmAt([], 10)).toBeNull();
    expect(altitudeKmAt([ev("x", 0, null, null)], 10)).toBeNull();
    expect(altitudeKmAt([ev("x", 0, 42, null)], -10)).toBe(42);
    expect(altitudeKmAt([ev("x", 0, 42, null)], 10)).toBe(42);
  });
});

describe("speedKmSAt", () => {
  it("interpolates speed independently of altitude", () => {
    expect(speedKmSAt(events, 50)).toBeCloseTo(3, 10);
    expect(speedKmSAt(events, 200)).toBe(0);
  });
});

describe("destinationDeg", () => {
  it("goes the given distance on the given bearing", () => {
    const R = 3389.5;
    const east = destinationDeg(0, 0, 90, (Math.PI / 180) * R, R);
    expect(east.latDeg).toBeCloseTo(0, 9);
    expect(east.lonDegEast).toBeCloseTo(1, 9);
    const there = destinationDeg(18.44, 77.45, 100, 17.36, R);
    expect(bearingDeg(18.44, 77.45, there.latDeg, there.lonDegEast)).toBeCloseTo(100, 6);
  });
});

describe("bearingDeg", () => {
  it("gives the compass direction from one place to another", () => {
    expect(bearingDeg(0, 0, 1, 0)).toBeCloseTo(0, 6); // north
    expect(bearingDeg(0, 0, 0, 1)).toBeCloseTo(90, 6); // east
    expect(bearingDeg(1, 0, 0, 0)).toBeCloseTo(180, 6); // south
    expect(bearingDeg(0, 1, 0, 0)).toBeCloseTo(270, 6); // west
  });
  it("points Perseverance's approach east-southeast, as the reconstructed track runs", () => {
    // Track start (Way et al. 2022, Table 7) to the landing site.
    const b = bearingDeg(20.8299, 66.80017, 18.44463, 77.45088);
    expect(b).toBeGreaterThan(95);
    expect(b).toBeLessThan(115);
  });
});

describe("flightAt", () => {
  const R = 3389.5;
  // A level eastward leg along the equator, then a straight drop: easy to reason about.
  const track: TrackPoint[] = [
    { t_s: 0, altitude_km: 10, speed_km_s: 1, lat_deg: 0, lon_deg_east: 0 },
    { t_s: 100, altitude_km: 10, speed_km_s: 1, lat_deg: 0, lon_deg_east: 1 },
    { t_s: 200, altitude_km: 0, speed_km_s: 0.1, lat_deg: 0, lon_deg_east: 1 },
  ];
  it("heads east and flies level on the level leg", () => {
    const f = flightAt(track, 50, R);
    expect(f?.headingDeg).toBeCloseTo(90, 6);
    expect(f?.flightPathDeg).toBeCloseTo(0, 6);
    expect(f?.lonDegEast).toBeCloseTo(0.5, 6);
    expect(f?.altitudeKm).toBeCloseTo(10, 6);
  });
  it("points straight down on the drop", () => {
    expect(flightAt(track, 150, R)?.flightPathDeg).toBeCloseTo(-90, 6);
  });
  it("calls a vehicle that is not moving straight down (after the end of the track)", () => {
    const f = flightAt(track, 500, R);
    expect(f?.flightPathDeg).toBe(-90);
    expect(f?.altitudeKm).toBe(0);
  });
  it("is null when the points carry no position", () => {
    expect(flightAt([{ t_s: 0, altitude_km: 1, speed_km_s: 1 }], 0, R)).toBeNull();
  });
});

describe("adjacentEventTime", () => {
  // events: before -100, a 0, gap 50, b 100, ... (see the top of this file)
  it("steps forward to the next event, even from exactly on one", () => {
    expect(adjacentEventTime(events, 0, 1)).toBe(50);
    expect(adjacentEventTime(events, 20, 1)).toBe(50);
  });
  it("steps back to the event before, skipping one just reached", () => {
    expect(adjacentEventTime(events, 60, -1)).toBe(50);
    expect(adjacentEventTime(events, 50.2, -1)).toBe(0);
  });
  it("is null past either end", () => {
    expect(adjacentEventTime(events, 1e6, 1)).toBeNull();
    expect(adjacentEventTime(events, -100, -1)).toBeNull();
  });
});

describe("sourcedAltitudes", () => {
  it("keeps only stated altitudes from entry on, in order", () => {
    // events: before -100 (no altitude), a 0 (100), gap 50 (none), b 100 (10), c 200 (0)
    expect(sourcedAltitudes(events)).toEqual([
      { tS: 0, altitudeKm: 100 },
      { tS: 100, altitudeKm: 10 },
      { tS: 200, altitudeKm: 0 },
    ]);
  });
});

describe("alignAltitudes", () => {
  it("puts every series on the shared, sorted times, with null where a series has no value", () => {
    const a = [
      { tS: 0, altitudeKm: 100 },
      { tS: 300, altitudeKm: 0 },
    ];
    const b = [
      { tS: 0, altitudeKm: 125 },
      { tS: 150, altitudeKm: 8 },
      { tS: 250, altitudeKm: 0 },
    ];
    expect(alignAltitudes([a, b])).toEqual({
      tS: [0, 150, 250, 300],
      altitudeKm: [
        [100, null, null, 0],
        [125, 8, 0, null],
      ],
    });
  });
  it("handles no series at all", () => {
    expect(alignAltitudes([])).toEqual({ tS: [], altitudeKm: [] });
  });
});
