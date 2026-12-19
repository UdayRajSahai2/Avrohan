import { describe, expect, it } from "vitest";
import curiosity from "../data/curiosity-edl.json";
import insight from "../data/insight-edl.json";
import perseverance from "../data/perseverance-edl.json";
import { axisCell, EDGE_FADE_KM, edgeWeight, parseTerrainManifest } from "./terrain";

const box = { lonWestDeg: 77, lonEastDeg: 78, latNorthDeg: 19, latSouthDeg: 18, mean: 0.3 };
const valid = {
  siteLatDeg: 18.4,
  siteLonDegEast: 77.4,
  siteElevationM: -2567,
  heightsFile: "terrain/h.bin",
  heightUnitM: 0.1,
  lonDeg: [77, 77.5, 78],
  latDeg: [18, 18.5, 19],
  nearImage: { file: "terrain/near.jpg", ...box },
  farImage: { file: "terrain/far.jpg", ...box },
};

describe("parseTerrainManifest", () => {
  it("accepts a well-formed manifest", () => {
    expect(parseTerrainManifest(valid).lonDeg).toEqual([77, 77.5, 78]);
  });

  it("rejects axes that are not increasing", () => {
    expect(() => parseTerrainManifest({ ...valid, latDeg: [18, 18, 19] })).toThrow(/latDeg/);
  });

  it("rejects an image box that is empty or a missing mean", () => {
    expect(() => parseTerrainManifest({ ...valid, nearImage: { ...valid.nearImage, lonEastDeg: 76 } })).toThrow(/nearImage/);
    expect(() => parseTerrainManifest({ ...valid, farImage: { ...valid.farImage, mean: 0 } })).toThrow(/farImage/);
  });

  it("accepts a site with no images, but not one image alone", () => {
    expect(parseTerrainManifest({ ...valid, nearImage: null, farImage: null }).farImage).toBeNull();
    expect(() => parseTerrainManifest({ ...valid, nearImage: null })).toThrow(/both images or neither/);
  });

  it("rejects a non-positive height unit", () => {
    expect(() => parseTerrainManifest({ ...valid, heightUnitM: 0 })).toThrow(/heights/);
  });
});

describe("axisCell", () => {
  const axis = [0, 1, 3, 7];
  it("finds the cell and the fraction across it", () => {
    expect(axisCell(axis, 2)).toEqual({ i: 1, t: 0.5 });
    expect(axisCell(axis, 7)).toEqual({ i: 2, t: 1 });
  });
  it("clamps outside the axis", () => {
    expect(axisCell(axis, -5)).toEqual({ i: 0, t: 0 });
    expect(axisCell(axis, 99)).toEqual({ i: 2, t: 1 });
  });
});

describe("edgeWeight", () => {
  it("is 0 at the edge, 1 from the fade distance inwards, and smooth between", () => {
    expect(edgeWeight(0)).toBe(0);
    expect(edgeWeight(EDGE_FADE_KM)).toBe(1);
    expect(edgeWeight(EDGE_FADE_KM * 3)).toBe(1);
    expect(edgeWeight(EDGE_FADE_KM / 2)).toBeCloseTo(0.5, 10);
  });
});

// Every terrain patch in public/terrain/, against the mission file it belongs to.
const manifests = import.meta.glob<unknown>("../../public/terrain/*-terrain.json", { eager: true, import: "default" });
const MISSION_OF: Record<string, { site: { lat_deg: number; lon_deg_east: number } }> = {
  jezero: perseverance,
  gale: curiosity,
  insight,
};

describe.each(Object.entries(manifests))("terrain %s", (path, json) => {
  const manifest = parseTerrainManifest(json);
  const siteName = /([a-z]+)-terrain\.json$/.exec(path)?.[1] ?? "";

  it("belongs to a mission and is centred on its landing site", () => {
    const mission = MISSION_OF[siteName];
    expect(mission).toBeDefined();
    expect(manifest.siteLatDeg).toBe(mission?.site.lat_deg);
    expect(manifest.siteLonDegEast).toBe(mission?.site.lon_deg_east);
  });

  it("has a grid node exactly at the landing site", () => {
    // The prep script makes heights relative to this node, so the vehicle lands at y = 0.
    expect(manifest.lonDeg).toContain(manifest.siteLonDegEast);
    expect(manifest.latDeg).toContain(manifest.siteLatDeg);
  });

  it("puts the near image inside the far one, and both around the site (if it has images)", () => {
    const { nearImage: n, farImage: f } = manifest;
    if (n === null || f === null) return;
    expect(n.lonWestDeg).toBeGreaterThan(f.lonWestDeg);
    expect(n.lonEastDeg).toBeLessThan(f.lonEastDeg);
    expect(n.latSouthDeg).toBeGreaterThan(f.latSouthDeg);
    expect(n.latNorthDeg).toBeLessThan(f.latNorthDeg);
    expect(manifest.siteLonDegEast).toBeGreaterThan(n.lonWestDeg);
    expect(manifest.siteLonDegEast).toBeLessThan(n.lonEastDeg);
    expect(manifest.siteLatDeg).toBeGreaterThan(n.latSouthDeg);
    expect(manifest.siteLatDeg).toBeLessThan(n.latNorthDeg);
  });
});
