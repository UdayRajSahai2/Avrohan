import type { MarsMap } from "./mars";

/**
 * Solar System Scope "Mars" 8k map (8192 × 4096, equirectangular, longitude 0° in the
 * centre; CC BY 4.0, from NASA data), cropped to pixels x 4834 to 6882 and y 946 to 2311:
 * a 2048 × 1365 window centred on Jezero at about 2.6 km per pixel. Bounds follow from
 * 8192 px = 360° and 4096 px = 180°. Recorded in docs/data-sources.md.
 */
export const JEZERO_REGION_MAP: Omit<MarsMap, "url"> = {
  lonWestDeg: (4834 / 8192) * 360 - 180,
  lonEastDeg: (6882 / 8192) * 360 - 180,
  latNorthDeg: 90 - (946 / 4096) * 180,
  latSouthDeg: 90 - (2311 / 4096) * 180,
};
export const JEZERO_REGION_MAP_FILE = "textures/mars-jezero-region.jpg";

/**
 * The same 8k map cropped to pixels x 6144 to 8192 and y 1365 to 2730: a 2048 × 1365
 * window from 90°E to 180°E and about 30°N to 30°S, which holds both Gale Crater
 * (Curiosity) and InSight's site in Elysium Planitia. Recorded in docs/data-sources.md.
 */
export const GALE_ELYSIUM_REGION_MAP: Omit<MarsMap, "url"> = {
  lonWestDeg: (6144 / 8192) * 360 - 180,
  lonEastDeg: (8192 / 8192) * 360 - 180,
  latNorthDeg: 90 - (1365 / 4096) * 180,
  latSouthDeg: 90 - (2730 / 4096) * 180,
};
export const GALE_ELYSIUM_REGION_MAP_FILE = "textures/mars-gale-elysium-region.jpg";

// Terrain patches, made by scripts/prepare-terrain.mjs (sources in docs/data-sources.md).
/** Jezero: USGS CTX DEM (20 m) and CTX image mosaic (5 m). */
export const JEZERO_TERRAIN_FILE = "terrain/jezero-terrain.json";
/** Gale: USGS MSL merged DEM (read at 16 m) and orthophoto mosaic (read at 4 m and 16 m). */
export const GALE_TERRAIN_FILE = "terrain/gale-terrain.json";
/** InSight's site: USGS CTX DTM of landing ellipse 9 (20 m); no image. */
export const INSIGHT_TERRAIN_FILE = "terrain/insight-terrain.json";
