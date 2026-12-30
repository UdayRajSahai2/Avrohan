// The 3D view for the landing on show: its options, the WebGL fallback, the terrain credit
// and the loader, and openLanding(), the one place the landing changes.
import { createDescentScene, type DescentScene, type DescentSceneOptions } from "../scene/scene";
import { bearingDeg } from "../timeline/timeline";
import { byId, cssVar, reducedMotion } from "./dom";
import { LANDINGS, type LandingId } from "./landings";
import { resetOrbit } from "./orbit";
import { applyRenderScale } from "./quality";
import { refreshReplayText, setPlaying, showLandingText, syncScrub, updateCaptionLift } from "./replay";
import { app, NO_SCENE, T_START_S } from "./state";

const loader = byId<HTMLDivElement>("loader");
const loaderText = byId<HTMLParagraphElement>("loader-text");
// Terrain credit, as each USGS product page asks.
const terrainCredit = byId<HTMLParagraphElement>("credit-terrain");
const terrainLink = document.createElement("a");
terrainLink.rel = "noopener noreferrer";
terrainLink.textContent = "USGS Astrogeology";
const terrainState = document.createElement("span");

function showTerrainStatus(status: "ready" | "failed") {
  terrainState.textContent = status === "ready" ? "" : " (couldn't load; showing smooth ground)";
  loader.hidden = true;
}

/** The scene's options for the landing on show: its site, map, terrain, vehicle and event times. */
export function sceneOptions(): DescentSceneOptions {
  const { mission, events, landing } = app;
  const timeOf = (id: string) => events.find((e) => e.id === id)?.t_s ?? null;
  // Overall approach direction: from where the track starts to the landing site (north if unknown).
  const start = mission.track?.points[0];
  const approachHeadingDeg =
    start?.lat_deg != null && start.lon_deg_east != null
      ? bearingDeg(start.lat_deg, start.lon_deg_east, mission.site.lat_deg, mission.site.lon_deg_east)
      : 0;
  const chuteS = timeOf("chute");
  const { file: mapFile, ...mapBounds } = landing.map;
  return {
    siteLatDeg: mission.site.lat_deg,
    siteLonDegEast: mission.site.lon_deg_east,
    marsMap: { ...mapBounds, url: `${import.meta.env.BASE_URL}${mapFile}` },
    terrain: { baseUrl: import.meta.env.BASE_URL, manifestFile: landing.terrain.file, onStatus: showTerrainStatus },
    approachHeadingDeg,
    vehicle: landing.vehicle,
    reducedMotion,
    spotColour: cssVar("--accent"),
    skyUtcMs: Date.parse(mission.sky_time.utc),
    starsUrl: `${import.meta.env.BASE_URL}stars.bin`,
    labelColour: cssVar("--ink"),
    labelFont: cssVar("--font-sans"),
    times: {
      peakHeatS: timeOf("peak-heat") ?? landing.peakHeatS,
      chuteS,
      // InSight's sources give no as-flown heat shield time: shown 15 s after the parachute,
      // the planned gap (Korzun et al. 2020 Fig. 1). Scene only; not shown as an event.
      heatShieldSepS: timeOf("heatshield") ?? (landing.vehicle.landing === "lander" && chuteS !== null ? chuteS + 15 : null),
      backshellSepS: timeOf("backshell") ?? timeOf("lander-sep"),
      skycraneS: timeOf("skycrane"),
      touchdownS: timeOf("touchdown"),
    },
  };
}

/**
 * The 3D view, or, where the browser cannot create a WebGL context, a note saying so and a
 * stand-in that draws nothing, so the timeline, readout and stories still work.
 */
function openScene(options: DescentSceneOptions): DescentScene {
  try {
    return createDescentScene(app.canvas, options);
  } catch (err: unknown) {
    console.warn("No 3D view: WebGL could not start; the timeline and readout still work.", err);
    app.canvas.hidden = true;
    terrainState.textContent = "";
    byId<HTMLFieldSetElement>("views").hidden = true;
    byId<HTMLParagraphElement>("no-webgl").hidden = false;
    loader.hidden = true;
    return NO_SCENE;
  }
}

/**
 * Shows a landing: its text, event list and a fresh 3D scene (the old one is shut down and
 * its WebGL context released), from the start and paused. A loader covers the view until
 * the landing's terrain is in. The game stays as it is: close it first to leave it.
 */
export function openLanding(id: LandingId) {
  const landing = LANDINGS[id];
  const { mission } = landing;
  app.landingId = id;
  app.landing = landing;
  app.mission = mission;
  app.events = mission.events;
  app.trackPoints = mission.track?.points ?? mission.events;
  app.lightTimeS = mission.one_way_light_time_s;
  app.tEndS = mission.events[mission.events.length - 1]?.t_s ?? T_START_S;
  showLandingText();
  terrainLink.href = landing.terrain.url;
  terrainState.textContent = " (loading)";
  terrainCredit.replaceChildren(landing.terrain.name, terrainState, ": ", terrainLink, landing.terrain.credit);

  loaderText.textContent = `Loading ${landing.terrain.name}…`;
  loader.hidden = false;
  if (app.scene !== NO_SCENE) {
    app.scene.dispose();
    // A fresh canvas, so the new renderer never inherits the old one's released context.
    const fresh = app.canvas.cloneNode(false) as HTMLCanvasElement;
    app.canvas.replaceWith(fresh);
    app.canvas = fresh;
  }
  app.scene = openScene(sceneOptions());
  // Side on in the game, so → moves the vehicle right.
  app.scene.setView(app.gameOn ? "side" : app.view);
  app.scene.resize();
  applyRenderScale();
  resetOrbit();

  app.tS = T_START_S;
  setPlaying(false);
  syncScrub();
  refreshReplayText();
  updateCaptionLift();
}
