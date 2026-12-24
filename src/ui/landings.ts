// The three landings: their mission files, maps, terrain and vehicle sizes. The only file
// that reads mission JSON. Each one's vehicle sizes come from its own sources; where none
// is given the size is stylised (see docs/known-limits.md). Each landing's colour is the
// token --mission-<id> in src/styles/tokens.css.
import curiosityEdl from "../data/curiosity-edl.json";
import insightEdl from "../data/insight-edl.json";
import perseveranceEdl from "../data/perseverance-edl.json";
import {
  GALE_ELYSIUM_REGION_MAP,
  GALE_ELYSIUM_REGION_MAP_FILE,
  GALE_TERRAIN_FILE,
  INSIGHT_TERRAIN_FILE,
  JEZERO_REGION_MAP,
  JEZERO_REGION_MAP_FILE,
  JEZERO_TERRAIN_FILE,
} from "../scene/maps";
import { type DescentSceneOptions } from "../scene/scene";
import { parseMission } from "../timeline/mission";

export const LANDINGS = {
  curiosity: {
    mission: parseMission(curiosityEdl),
    label: "Curiosity (2012)",
    dash: [8, 4],
    map: { ...GALE_ELYSIUM_REGION_MAP, file: GALE_ELYSIUM_REGION_MAP_FILE },
    terrain: {
      file: GALE_TERRAIN_FILE,
      name: "Gale terrain",
      url: "https://astrogeology.usgs.gov/search/map/mars_msl_gale_merged_dem_1m",
      credit: ", MSL Gale merged elevation and image mosaics from HRSC, CTX and HiRISE data (JPL-Caltech, NASA, USGS, University of Arizona)",
    },
    // MSL press kit: heat shield 4.5 m (p. 36), parachute "almost 16 meters" (p. 28).
    // Sky crane: "Four of the eight engines shut off just before nylon cords begin to spool out" (p. 28).
    vehicle: { landing: "skycrane", aeroshellDiameterM: 4.5, parachuteDiameterM: 16, skycraneEnginesFiring: 4 },
    // MSL press kit p. 28: peak heating "about 75 seconds after atmospheric entry" (planned).
    peakHeatS: 75,
  },
  insight: {
    mission: parseMission(insightEdl),
    label: "InSight (2018)",
    dash: [2, 4],
    map: { ...GALE_ELYSIUM_REGION_MAP, file: GALE_ELYSIUM_REGION_MAP_FILE },
    terrain: {
      file: INSIGHT_TERRAIN_FILE,
      name: "Elysium terrain",
      url: "https://astrogeology.usgs.gov/search/map/ctx_digital_terrain_model_of_mars_insight_landing_site_ellipse_9_center",
      credit: ", CTX elevation model of the InSight landing ellipse (Fergason et al. 2017), public domain",
    },
    // Karlgaard et al. 2020 p. 2: aeroshell 2.65 m. Parachute size not in our sources: stylised.
    vehicle: { landing: "lander", aeroshellDiameterM: 2.65, parachuteDiameterM: 12 },
    peakHeatS: null,
  },
  perseverance: {
    mission: parseMission(perseveranceEdl),
    label: "Perseverance (2021)",
    dash: [],
    map: { ...JEZERO_REGION_MAP, file: JEZERO_REGION_MAP_FILE },
    terrain: {
      file: JEZERO_TERRAIN_FILE,
      name: "Jezero terrain",
      url: "https://astrogeology.usgs.gov/search/map/mars_2020_science_investigation_ctx_dem_mosaic",
      credit: ", from MRO Context Camera data (NASA/JPL-Caltech/MSSS), public domain",
    },
    // Parachute 21.5 m (press kit p. 21). Aeroshell 4.5 m: not in the press kit, stylised.
    vehicle: { landing: "skycrane", aeroshellDiameterM: 4.5, parachuteDiameterM: 21.5 },
    peakHeatS: null, // from the mission file's "peak-heat" event
  },
} satisfies Record<string, { vehicle: DescentSceneOptions["vehicle"]; peakHeatS: number | null } & Record<string, unknown>>;

export type LandingId = keyof typeof LANDINGS;
export type Landing = (typeof LANDINGS)[LandingId];
export type Mission = Landing["mission"];

export const isLandingId = (v: string | null): v is LandingId => v !== null && Object.hasOwn(LANDINGS, v);

/** The landing named in the address (?mission=), Perseverance if none or unknown. */
export function landingInUrl(): LandingId {
  const requested = new URLSearchParams(window.location.search).get("mission");
  return isLandingId(requested) ? requested : "perseverance";
}
