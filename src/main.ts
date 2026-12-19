import curiosityEdl from "./data/curiosity-edl.json";
import insightEdl from "./data/insight-edl.json";
import edl from "./data/perseverance-edl.json";
import {
  GALE_ELYSIUM_REGION_MAP,
  GALE_ELYSIUM_REGION_MAP_FILE,
  GALE_TERRAIN_FILE,
  INSIGHT_TERRAIN_FILE,
  JEZERO_REGION_MAP,
  JEZERO_REGION_MAP_FILE,
  JEZERO_TERRAIN_FILE,
} from "./scene/maps";
import { MARS_RADIUS_KM } from "./scene/mars";
import { type CameraView, createDescentScene, type DescentScene, type DescentSceneOptions } from "./scene/scene";
import {
  formatAltitude,
  formatDuration,
  formatElapsed,
  formatSpeed,
  speakElapsed,
} from "./timeline/format";
import { parseMission } from "./timeline/mission";
import {
  adjacentEventTime,
  alignAltitudes,
  altitudeKmAt,
  bearingDeg,
  currentEventIndex,
  flightAt,
  sourcedAltitudes,
  speedKmSAt,
} from "./timeline/timeline";
import "./style.css";

// The three landings. Each one's vehicle sizes come from its own sources; where none
// is given the size is stylised (see docs/known-limits.md).
const LANDINGS = {
  curiosity: {
    mission: parseMission(curiosityEdl),
    label: "Curiosity (2012)",
    colour: "#7fb6e0",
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
    colour: "#b9d37a",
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
    mission: parseMission(edl),
    label: "Perseverance (2021)",
    colour: "#d9774b",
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
type LandingId = keyof typeof LANDINGS;
const isLandingId = (v: string | null): v is LandingId => v !== null && Object.hasOwn(LANDINGS, v);
/** The landing named in the address (?mission=), Perseverance if none or unknown. */
function landingInUrl(): LandingId {
  const requested = new URLSearchParams(window.location.search).get("mission");
  return isLandingId(requested) ? requested : "perseverance";
}

// The landing on show. Everything that depends on it is set by openLanding().
let landingId: LandingId = landingInUrl();
let landing: (typeof LANDINGS)[LandingId] = LANDINGS[landingId];
let mission = landing.mission;
let events = mission.events;
// Altitude and speed between events: the reconstructed track if the mission has one.
let trackPoints = mission.track?.points ?? events;
let lightTimeS = mission.one_way_light_time_s;
const tStart = 0; // atmospheric entry
let tEnd = events[events.length - 1]?.t_s ?? tStart;
const SCRUB_STEPS = 1000;
/** Longest step one frame may take, so a background tab doesn't jump to the end. */
const MAX_FRAME_S = 0.1;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}
let canvas = byId<HTMLCanvasElement>("scene");
const scrub = byId<HTMLInputElement>("scrub");
const play = byId<HTMLButtonElement>("play");
const clock = byId<HTMLSpanElement>("clock");
const readout = byId<HTMLPreElement>("readout-text");
const announce = byId<HTMLParagraphElement>("announce");
const list = byId<HTMLOListElement>("events");
const dataCredit = byId<HTMLParagraphElement>("credit-data");
const storyTitle = byId<HTMLHeadingElement>("story-title");
const storyText = byId<HTMLParagraphElement>("story-text");
const storySource = byId<HTMLParagraphElement>("story-source");
const infoTitle = byId<HTMLSpanElement>("info-title");
const infoSite = byId<HTMLSpanElement>("info-site");
const aboutTitle = byId<HTMLElement>("about-title");
const aboutText = byId<HTMLParagraphElement>("about-text");
const aboutSource = byId<HTMLParagraphElement>("about-source");
const loader = byId<HTMLDivElement>("loader");
const loaderText = byId<HTMLParagraphElement>("loader-text");
const missionLinks = [...document.querySelectorAll<HTMLAnchorElement>("#missions a")];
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

// Phones (upright or on their side) get a shorter readout, so the 3D view keeps some room.
// Matches the phone and short-screen layouts in style.css.
const narrow = window.matchMedia("(max-width: 40rem), (max-height: 32rem)");

// Events before entry (cruise stage separation) are outside the replay but still
// used for what Earth has heard so far.
let shown = events.filter((e) => e.t_s >= tStart);
let items: HTMLLIElement[] = [];

/** Credits, title, mission switch and event list for the landing on show. */
function showLandingText() {
  missionLinks.forEach((a) => {
    if (new URL(a.href).searchParams.get("mission") === landingId) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.title = `Avrohan · ${mission.mission} landing replay`;
  infoTitle.textContent = mission.mission;
  infoSite.textContent = mission.site.name;
  aboutTitle.textContent = `About ${landing.label}`;
  aboutText.textContent = mission.about;
  aboutSource.textContent = `Source: ${mission.about_source}`;

  dataCredit.replaceChildren("Data:");
  mission.sources.forEach((s, i) => {
    const a = document.createElement("a");
    a.href = s.url;
    a.rel = "noopener noreferrer";
    a.textContent = s.short;
    a.title = s.title;
    dataCredit.append(i === 0 ? " " : "; ", a);
  });
  terrainLink.href = landing.terrain.url;
  terrainState.textContent = " (loading)";
  terrainCredit.replaceChildren(`${landing.terrain.name}`, terrainState, ": ", terrainLink, landing.terrain.credit);

  shown = events.filter((e) => e.t_s >= tStart);
  items = shown.map((e) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${e.label} ${formatElapsed(e.t_s)}`;
    button.title = e.verified ? `Checked: ${e.source}` : "Not yet checked";
    button.addEventListener("click", () => seek(e.t_s));
    li.append(button);
    return li;
  });
  list.replaceChildren(...items);
}

/** The scene's options for the landing on show: its site, map, terrain, vehicle and event times. */
function sceneOptions(): DescentSceneOptions {
  const timeOf = (id: string) => events.find((e) => e.id === id)?.t_s ?? null;
  // Overall approach direction: from where the track starts to the landing site (north if unknown).
  const start = mission.track?.points[0];
  const approachHeadingDeg =
    start?.lat_deg != null && start.lon_deg_east != null
      ? bearingDeg(start.lat_deg, start.lon_deg_east, mission.site.lat_deg, mission.site.lon_deg_east)
      : 0;
  const touchdownS = timeOf("touchdown");
  const chuteS = timeOf("chute");
  const { file: mapFile, ...mapBounds } = landing.map;
  return {
    siteLatDeg: mission.site.lat_deg,
    siteLonDegEast: mission.site.lon_deg_east,
    marsMap: { ...mapBounds, url: `${import.meta.env.BASE_URL}${mapFile}` },
    terrain: { baseUrl: import.meta.env.BASE_URL, manifestFile: landing.terrain.file, onStatus: showTerrainStatus },
    approachHeadingDeg,
    vehicle: landing.vehicle,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)"),
    times: {
      peakHeatS: timeOf("peak-heat") ?? landing.peakHeatS,
      chuteS,
      // InSight's sources give no as-flown heat shield time: shown 15 s after the parachute,
      // the planned gap (Korzun et al. 2020 Fig. 1). Scene only; not shown as an event.
      heatShieldSepS: timeOf("heatshield") ?? (landing.vehicle.landing === "lander" && chuteS !== null ? chuteS + 15 : null),
      backshellSepS: timeOf("backshell") ?? timeOf("lander-sep"),
      skycraneS: timeOf("skycrane"),
      touchdownS,
    },
  };
}

/** A stand-in that draws nothing: before the first landing opens, and where WebGL can't start. */
const NO_SCENE: DescentScene = { update() {}, setView() {}, render() {}, resize() {}, dispose() {} };
let scene = NO_SCENE;

/**
 * The 3D view, or, where the browser cannot create a WebGL context, a note saying so and a
 * stand-in that draws nothing, so the timeline, readout and stories still work.
 */
function openScene(options: DescentSceneOptions): DescentScene {
  try {
    return createDescentScene(canvas, options);
  } catch (err: unknown) {
    console.warn("No 3D view: WebGL could not start; the timeline and readout still work.", err);
    canvas.hidden = true;
    terrainState.textContent = "";
    byId<HTMLFieldSetElement>("views").hidden = true;
    byId<HTMLParagraphElement>("no-webgl").hidden = false;
    loader.hidden = true;
    return NO_SCENE;
  }
}
window.addEventListener("resize", () => scene.resize());
// Switch readout form when the layout does (rotating a phone, resizing a window).
narrow.addEventListener("change", () => {
  textTS = Number.NaN;
});

// Camera views. Each note says what the viewpoint is, so an invented one is never mistaken for footage.
const VIEW_NOTES: Record<CameraView, string> = {
  chase: "Following just behind the vehicle.",
  side: "Level with the vehicle, side on.",
  ground: "An imaginary tracking camera on the ground, 4 km from the landing spot, zooming to follow. The ring marks the vehicle while it is too far to see.",
};
const viewNote = byId<HTMLParagraphElement>("view-note");
const isView = (v: string): v is CameraView => v in VIEW_NOTES;
let view: CameraView = "chase";
function showView(next: CameraView) {
  view = next;
  scene.setView(view);
  viewNote.textContent = VIEW_NOTES[view];
}
document.querySelectorAll<HTMLInputElement>('input[name="view"]').forEach((input) => {
  input.addEventListener("change", () => {
    if (input.checked && isView(input.value)) showView(input.value);
  });
});
showView("chase");

let tS = tStart;
let playing = false;
/** Replay seconds per real second. 1 is real time. */
let rate = 1;
let last = performance.now();

function setPlaying(next: boolean, label = next ? "Pause" : "Play") {
  playing = next;
  play.textContent = label;
}
function syncScrub() {
  scrub.value = String(Math.round(((tS - tStart) / (tEnd - tStart)) * SCRUB_STEPS));
}
function seek(t: number) {
  tS = Math.min(Math.max(t, tStart), tEnd);
  syncScrub();
  if (!playing) setPlaying(false, tS >= tEnd ? "Replay" : "Play");
}
function togglePlay() {
  if (tS >= tEnd) tS = tStart;
  setPlaying(!playing);
}

play.addEventListener("click", togglePlay);
scrub.addEventListener("input", () => {
  tS = tStart + (Number(scrub.value) / SCRUB_STEPS) * (tEnd - tStart);
});
document.querySelectorAll<HTMLInputElement>('input[name="speed"]').forEach((input) => {
  input.addEventListener("change", () => {
    if (input.checked) rate = Number(input.value);
  });
});

// Compare landings (M4): the three missions' sourced altitudes on one chart, plus a table of
// key moments as its text alternative. The chart code (uPlot) loads on first open.
const COMPARED = [LANDINGS.curiosity, LANDINGS.insight, LANDINGS.perseverance];
const compareDialog = byId<HTMLDialogElement>("compare");
const compareChartBox = byId<HTMLDivElement>("compare-chart");
const compareBody = compareDialog.querySelector("tbody");
const compareRefs = byId<HTMLDListElement>("compare-refs");

function momentText(m: (typeof COMPARED)[number]["mission"], id: string): string {
  const e = m.events.find((x) => x.id === id);
  if (!e) return "not in the sources used";
  const alt = id === "touchdown" || e.altitude_km === null ? "" : `, ${formatAltitude(e.altitude_km)} up`;
  return `${formatElapsed(e.t_s)}${alt}${e.verified ? "" : " (not yet checked)"}`;
}
for (const c of COMPARED) {
  const row = document.createElement("tr");
  const entrySpeed = c.mission.events.find((e) => e.id === "entry")?.speed_km_s ?? null;
  const cells = [c.label, entrySpeed === null ? "unknown" : formatSpeed(entrySpeed), momentText(c.mission, "chute"), momentText(c.mission, "touchdown")];
  cells.forEach((text, i) => {
    const cell = document.createElement(i === 0 ? "th" : "td");
    if (i === 0) cell.scope = "row";
    cell.textContent = text;
    row.append(cell);
  });
  compareBody?.append(row);

  const term = document.createElement("dt");
  term.textContent = c.label;
  const height = document.createElement("dd");
  height.textContent = c.mission.altitude_reference;
  const sources = document.createElement("dd");
  sources.append("Sources: ");
  c.mission.sources.forEach((s, i) => {
    const a = document.createElement("a");
    a.href = s.url;
    a.rel = "noopener noreferrer";
    a.textContent = s.short;
    a.title = s.title;
    sources.append(i === 0 ? "" : "; ", a);
  });
  compareRefs.append(term, height, sources);
}

const COMPARE_HEIGHT_PX = 260;
let compareChart: { resize(widthPx: number, heightPx: number): void } | null = null;
async function openCompare() {
  setPlaying(false, tS >= tEnd ? "Replay" : "Play");
  compareDialog.showModal();
  if (compareChart) return;
  const { createCompareChart } = await import("./chart/compare");
  const aligned = alignAltitudes(COMPARED.map((c) => sourcedAltitudes(c.mission.events)));
  const css = getComputedStyle(document.documentElement);
  compareChart = createCompareChart(
    compareChartBox,
    {
      ...aligned,
      lines: COMPARED.map(({ label, colour, dash }) => ({ label, colour, dash })),
      ink: css.getPropertyValue("--ink").trim(),
      grid: "rgb(154 143 132 / 0.25)",
      formatTime: (t) => `${Math.round(t)} s`,
      formatAltitude,
    },
    compareChartBox.clientWidth,
    COMPARE_HEIGHT_PX,
  );
  new ResizeObserver(() => compareChart?.resize(compareChartBox.clientWidth, COMPARE_HEIGHT_PX)).observe(compareChartBox);
}
byId<HTMLButtonElement>("compare-open").addEventListener("click", () => void openCompare());
byId<HTMLButtonElement>("compare-close").addEventListener("click", () => compareDialog.close());

// Keyboard: Space plays or pauses, arrow keys step between landing steps. Keys a focused
// control already uses (Space on a button, arrows in the scrubber or a switch) are left alone.
document.addEventListener("keydown", (ev) => {
  if (ev.altKey || ev.ctrlKey || ev.metaKey || compareDialog.open) return;
  const el = ev.target instanceof Element ? ev.target : null;
  const field = el?.closest("input, select, textarea") ?? null;
  if (ev.key === " ") {
    const isScrub = field === scrub;
    if (el?.closest("button, a, summary") || (field && !isScrub)) return;
    ev.preventDefault();
    togglePlay();
  } else if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
    if (field) return;
    const next = adjacentEventTime(shown, tS, ev.key === "ArrowRight" ? 1 : -1);
    if (next === null) return;
    ev.preventDefault();
    seek(next);
  }
});

function readoutText(): string {
  const current = events[currentEventIndex(events, tS)];
  const alt = altitudeKmAt(trackPoints, tS);
  const speed = speedKmSAt(trackPoints, tS);
  if (narrow.matches) return compactReadoutText(current, alt, speed);
  // The mission and site are in the card's header line, so the readout starts at the phase.
  const lines = [
    `Phase       ${current?.label ?? "Approach"}`,
    `Altitude    ${alt === null ? "unknown" : formatAltitude(alt)}  (illustrative)`,
    `Speed       ${speed === null ? "unknown" : formatSpeed(speed)}  (illustrative)`,
    "",
    `At Mars     ${formatElapsed(tS)}`,
  ];
  if (lightTimeS !== null) {
    const earthTS = tS - lightTimeS;
    const heard = events[currentEventIndex(events, earthTS)];
    lines.push(
      `On Earth    ${formatElapsed(earthTS)}  (signal ${formatDuration(lightTimeS)} behind)`,
      `Earth knows ${heard?.label ?? "Still before entry"}`,
    );
  }
  lines.push("", `Event data  ${current?.verified ? `checked, ${current.source}` : "not yet checked"}`);
  return lines.join("\n");
}

function compactReadoutText(current: (typeof events)[number] | undefined, alt: number | null, speed: number | null): string {
  const lines = [
    `${current?.label ?? "Approach"}`,
    `Alt ${alt === null ? "unknown" : formatAltitude(alt)} · Speed ${speed === null ? "unknown" : formatSpeed(speed)} (illustrative)`,
    lightTimeS === null ? `At Mars ${formatElapsed(tS)}` : `At Mars ${formatElapsed(tS)} · Earth ${formatDuration(lightTimeS)} behind`,
  ];
  if (lightTimeS !== null) {
    const heard = events[currentEventIndex(events, tS - lightTimeS)];
    lines.push(`Earth knows: ${heard?.label ?? "Still before entry"}`);
  }
  lines.push(`Data: ${current?.verified ? `checked, ${current.source}` : "not yet checked"}`);
  return lines.join("\n");
}

let shownText = "";
let textTS = Number.NaN;
let shownSecond = Number.NaN;
let shownPhase = -2;

/**
 * Shows a landing: its text, event list and a fresh 3D scene (the old one is shut down and
 * its WebGL context released), from the start and paused. A loader covers the view until
 * the landing's terrain is in.
 */
function openLanding(id: LandingId) {
  landingId = id;
  landing = LANDINGS[id];
  mission = landing.mission;
  events = mission.events;
  trackPoints = mission.track?.points ?? events;
  lightTimeS = mission.one_way_light_time_s;
  tEnd = events[events.length - 1]?.t_s ?? tStart;
  showLandingText();

  loaderText.textContent = `Loading ${landing.terrain.name}…`;
  loader.hidden = false;
  if (scene !== NO_SCENE) {
    scene.dispose();
    // A fresh canvas, so the new renderer never inherits the old one's released context.
    const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    canvas = fresh;
  }
  scene = openScene(sceneOptions());
  scene.setView(view);
  scene.resize();

  tS = tStart;
  setPlaying(false);
  syncScrub();
  shownPhase = -2;
  shownSecond = Number.NaN;
  textTS = Number.NaN;
}

// Landing switch: ordinary links (they work in a new tab, and the address names the landing),
// but a plain click swaps the landing in place instead of reloading the page.
missionLinks.forEach((a) => {
  a.addEventListener("click", (ev) => {
    if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
    const id = new URL(a.href).searchParams.get("mission");
    if (!isLandingId(id)) return;
    ev.preventDefault();
    if (id === landingId) return;
    history.pushState(null, "", a.href);
    openLanding(id);
  });
});
window.addEventListener("popstate", () => {
  const id = landingInUrl();
  if (id !== landingId) openLanding(id);
});
openLanding(landingId);

function frame(now: number) {
  const dt = Math.min((now - last) / 1000, MAX_FRAME_S);
  last = now;
  if (playing) {
    tS = Math.min(tS + dt * rate, tEnd);
    if (tS >= tEnd) setPlaying(false, "Replay");
    syncScrub();
  }

  // Along the reconstructed path if the track has positions; otherwise straight down over the site.
  const flight = flightAt(trackPoints, tS, MARS_RADIUS_KM);
  scene.update({
    tS,
    altitudeKm: altitudeKmAt(trackPoints, tS) ?? 0,
    latDeg: flight?.latDeg ?? mission.site.lat_deg,
    lonDegEast: flight?.lonDegEast ?? mission.site.lon_deg_east,
    headingDeg: flight?.headingDeg ?? 0,
    flightPathDeg: flight?.flightPathDeg ?? -90,
  });
  scene.render();

  const phase = currentEventIndex(shown, tS);
  if (phase !== shownPhase) {
    items.forEach((li, i) => {
      li.dataset.past = String(i < phase);
      if (i === phase) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
    const event = shown[phase];
    if (event && shownPhase !== -2) announce.textContent = `${event.label}, ${speakElapsed(event.t_s)}`;
    storyTitle.textContent = event ? `${event.label} · ${formatElapsed(event.t_s)}` : "";
    storyText.textContent = event?.story ?? "";
    storySource.textContent = event?.story_source ? `Source: ${event.story_source}` : "";
    // On phones the list scrolls sideways: keep the current step in view.
    if (list.scrollWidth > list.clientWidth) items[phase]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    shownPhase = phase;
  }

  const second = Math.floor(tS);
  if (second !== shownSecond) {
    clock.textContent = formatElapsed(tS);
    scrub.setAttribute("aria-valuetext", `${speakElapsed(tS)}, ${shown[phase]?.label ?? "before entry"}`);
    shownSecond = second;
  }

  if (tS !== textTS) {
    const text = readoutText();
    if (text !== shownText) readout.textContent = text;
    shownText = text;
    textTS = tS;
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
