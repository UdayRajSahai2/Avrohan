import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LANDINGS } from "../ui/landings";
import { equatorialDirection, marsSkyAt } from "./ephemeris";
import { marsFixedDirection } from "./mars";

const DEG = Math.PI / 180;
/** Height above the horizon of a Mars-fixed direction, at a place. */
const elevationDeg = (dir: THREE.Vector3, latDeg: number, lonDegEast: number) =>
  Math.asin(dir.dot(marsFixedDirection(latDeg, lonDegEast))) / DEG;

describe("marsSkyAt", () => {
  // The published light times are independent of these orbits: agreeing means Earth and Mars
  // are in the right places on each landing day.
  it.each(Object.values(LANDINGS).map((l) => [l.label, l.mission] as const))("matches the published light time for %s", (_label, m) => {
    const { lightTimeS } = marsSkyAt(Date.parse(m.sky_time.utc));
    expect(Math.abs(lightTimeS - (m.one_way_light_time_s ?? 0))).toBeLessThan(1);
  });

  it("puts Earth on the horizon as Perseverance lands", () => {
    // Press kit p. 23: line of sight to Earth was expected to end a little after back shell separation.
    const { mission } = LANDINGS.perseverance;
    const { earth } = marsSkyAt(Date.parse(mission.sky_time.utc));
    expect(Math.abs(elevationDeg(earth, mission.site.lat_deg, mission.site.lon_deg_east))).toBeLessThan(3);
  });

  it("has Earth set before Curiosity lands", () => {
    const { mission } = LANDINGS.curiosity;
    const { earth } = marsSkyAt(Date.parse(mission.sky_time.utc));
    expect(elevationDeg(earth, mission.site.lat_deg, mission.site.lon_deg_east)).toBeLessThan(0);
  });

  it("puts the Sun in the afternoon sky, west of overhead, at every site", () => {
    for (const { mission, label } of Object.values(LANDINGS)) {
      const { sun } = marsSkyAt(Date.parse(mission.sky_time.utc));
      const up = marsFixedDirection(mission.site.lat_deg, mission.site.lon_deg_east);
      const east = new THREE.Vector3(0, 1, 0).cross(up).normalize();
      expect(elevationDeg(sun, mission.site.lat_deg, mission.site.lon_deg_east), label).toBeGreaterThan(25);
      expect(sun.dot(east), label).toBeLessThan(0);
    }
  });

  it("keeps Mars's pole overhead at latitude 90", () => {
    const { fromEquatorial } = marsSkyAt(Date.UTC(2021, 1, 18, 20, 43, 38));
    const pole = equatorialDirection(317.68143, 52.8865).applyQuaternion(fromEquatorial);
    expect(elevationDeg(pole, 90, 0)).toBeGreaterThan(89.9);
  });
});
