import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { JEZERO_REGION_MAP } from "./maps";
import { latLonOf, mapUv, marsFixedDirection, siteNorthEast, siteUpRotation } from "./mars";

const JEZERO = { latDeg: 18.4447, lonDegEast: 77.4508 };
const WHOLE_PLANET = { lonWestDeg: -180, lonEastDeg: 180, latNorthDeg: 90, latSouthDeg: -90 };

describe("latLonOf", () => {
  it("inverts marsFixedDirection", () => {
    const { latDeg, lonDegEast } = latLonOf(marsFixedDirection(-33.3, 141.7));
    expect(latDeg).toBeCloseTo(-33.3, 10);
    expect(lonDegEast).toBeCloseTo(141.7, 10);
  });
});

describe("mapUv", () => {
  it("on a whole-planet map puts longitude 0° in the centre, east to the right, north at the top", () => {
    expect(mapUv(WHOLE_PLANET, 0, 0)).toEqual({ u: 0.5, v: 0.5 });
    expect(mapUv(WHOLE_PLANET, 0, 90).u).toBeCloseTo(0.75, 12);
    expect(mapUv(WHOLE_PLANET, 90, 0).v).toBeCloseTo(1, 12);
  });
  it("puts Jezero near the centre of the regional crop", () => {
    const { u, v } = mapUv(JEZERO_REGION_MAP, JEZERO.latDeg, JEZERO.lonDegEast);
    expect(u).toBeCloseTo(0.5, 2);
    expect(v).toBeCloseTo(0.5, 2);
  });
  it("keeps longitudes on the map's side of the ±180° seam", () => {
    const map = { lonWestDeg: 170, lonEastDeg: 190, latNorthDeg: 10, latSouthDeg: -10 };
    expect(mapUv(map, 0, -175).u).toBeCloseTo(0.75, 12);
  });
});

describe("site frame", () => {
  it("turns the landing site to straight up", () => {
    const up = marsFixedDirection(JEZERO.latDeg, JEZERO.lonDegEast).applyQuaternion(
      siteUpRotation(JEZERO.latDeg, JEZERO.lonDegEast),
    );
    expect(up.x).toBeCloseTo(0, 12);
    expect(up.y).toBeCloseTo(1, 12);
    expect(up.z).toBeCloseTo(0, 12);
  });

  it("gives level north and east at right angles, with east = north × up", () => {
    const { north, east } = siteNorthEast(JEZERO.latDeg, JEZERO.lonDegEast);
    expect(north.y).toBeCloseTo(0, 12);
    expect(east.y).toBeCloseTo(0, 12);
    expect(north.dot(east)).toBeCloseTo(0, 12);
    const expectedEast = new THREE.Vector3().crossVectors(north, new THREE.Vector3(0, 1, 0));
    expect(east.distanceTo(expectedEast)).toBeCloseTo(0, 12);
  });

  it("points north towards higher latitude", () => {
    const { north } = siteNorthEast(JEZERO.latDeg, JEZERO.lonDegEast);
    const toMarsFixed = siteUpRotation(JEZERO.latDeg, JEZERO.lonDegEast).invert();
    // A point 0.01 rad along "north" from the site, back in the Mars-fixed frame.
    const stepped = new THREE.Vector3(0, 1, 0).addScaledVector(north, 0.01).normalize().applyQuaternion(toMarsFixed);
    const { latDeg, lonDegEast } = latLonOf(stepped);
    expect(latDeg).toBeGreaterThan(JEZERO.latDeg + 0.5);
    expect(lonDegEast).toBeCloseTo(JEZERO.lonDegEast, 6);
  });
});
