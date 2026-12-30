// The replay: play, pause and scrub the real landing; the readout, camera switch, story
// card and event list. Owns the replay clock in `app`.
import { MARS_RADIUS_KM } from "../scene/mars";
import { type CameraView } from "../scene/scene";
import { guideBeats, guidedRate } from "../timeline/guide";
import { formatAltitude, formatDuration, formatElapsed, formatSpeed, formatSpeedKmH, speakElapsed } from "../timeline/format";
import { signalShare } from "../timeline/signal";
import { adjacentEventTime, altitudeKmAt, currentEventIndex, flightAt, speedKmSAt } from "../timeline/timeline";
import { announce, byId, narrow, setStyle, setText, sourceLink } from "./dom";
import { orbitKey, resetOrbit } from "./orbit";
import { app, T_START_S } from "./state";

/** The scrubber's own keys: seconds per arrow press and per Page Up or Down. */
const SCRUB_KEY_S = 1;
const SCRUB_PAGE_S = 10;

const scrub = byId<HTMLInputElement>("scrub");
const play = byId<HTMLButtonElement>("play");
const ticks = byId<HTMLDivElement>("ticks");
const clock = byId<HTMLElement>("clock");
const altitudeGauge = byId<HTMLElement>("t-altitude");
const speedGauge = byId<HTMLSpanElement>("t-speed");
const speedKmHGauge = byId<HTMLSpanElement>("t-speed-kmh");
const signalBox = byId<HTMLDivElement>("signal");
const signalText = byId<HTMLParagraphElement>("signal-text");
const signalPath = byId<HTMLSpanElement>("signal-path");
const readout = byId<HTMLPreElement>("readout-text");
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
const hud = byId<HTMLElement>("hud");
const mainNav = byId<HTMLElement>("main-nav");
const timelinePanel = byId<HTMLElement>("timeline");
const storyPanel = byId<HTMLDetailsElement>("story");
const viewsPanel = byId<HTMLFieldSetElement>("views");
const captionPanel = byId<HTMLElement>("caption");
const captionTitle = byId<HTMLParagraphElement>("caption-title");
const captionText = byId<HTMLParagraphElement>("caption-text");
const captionSource = byId<HTMLParagraphElement>("caption-source");
const captionRate = byId<HTMLParagraphElement>("caption-rate");
const captionGame = byId<HTMLButtonElement>("caption-game");
const viewNote = byId<HTMLParagraphElement>("view-note");
export const missionLinks = [...document.querySelectorAll<HTMLAnchorElement>("#missions a")];

// Events before entry (cruise stage separation) are outside the replay but still
// used for what Earth has heard so far.
let shown = app.events.filter((e) => e.t_s >= T_START_S);
let items: HTMLLIElement[] = [];
/** One travelling dot per step: its signal on the way to Earth. */
let signalDots: HTMLElement[] = [];
let beats = guideBeats(app.events);

// What was last written, so the frame loop writes only on change.
let shownText = "";
let textTS = Number.NaN;
let shownSecond = Number.NaN;
let shownPhase = -2;
let shownBeat = -2;
/** The time last drawn, so a paused replay leaves the graphics card alone. */
let drawnTS = Number.NaN;

/** Makes the next frame rewrite the readout, clock and story (after a layout or landing change). */
export function refreshReplayText() {
  textTS = Number.NaN;
  shownSecond = Number.NaN;
  shownPhase = -2;
  shownBeat = -2;
  drawnTS = Number.NaN;
}

/** Credits, title, mission switch and event list for the landing on show. */
export function showLandingText() {
  const { mission, landing } = app;
  missionLinks.forEach((a) => {
    if (new URL(a.href).searchParams.get("mission") === app.landingId) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.title = `Avrohan · ${mission.mission} landing replay`;
  infoTitle.textContent = mission.mission;
  infoSite.textContent = mission.site.name;
  aboutTitle.textContent = `About ${landing.label}`;
  aboutText.textContent = mission.about;
  aboutSource.textContent = `Source: ${mission.about_source}`;

  dataCredit.replaceChildren("Data:");
  mission.sources.forEach((s, i) => dataCredit.append(i === 0 ? " " : "; ", sourceLink(s)));

  shown = app.events.filter((e) => e.t_s >= T_START_S);
  beats = guideBeats(app.events);
  items = shown.map((e) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const name = document.createElement("span");
    name.className = "step-label";
    name.textContent = e.label;
    const time = document.createElement("span");
    time.className = "step-time";
    time.textContent = formatElapsed(e.t_s);
    button.append(name, " ", time);
    button.title = e.verified ? `Checked: ${e.source}` : "Not yet checked";
    button.addEventListener("click", (ev) => {
      seek(e.t_s);
      // After a mouse click, let go of the button, so the space bar plays instead of pressing it again.
      if (ev.detail > 0) button.blur();
    });
    li.append(button);
    return li;
  });
  list.replaceChildren(...items);

  scrub.max = String(app.tEndS);
  ticks.replaceChildren(
    ...shown.map((e) => {
      const tick = document.createElement("span");
      tick.style.left = `${(100 * (e.t_s - T_START_S)) / (app.tEndS - T_START_S)}%`;
      return tick;
    }),
  );
  signalBox.hidden = app.lightTimeS === null;
  signalDots = shown.map(() => document.createElement("i"));
  signalPath.replaceChildren(...signalDots);
}

export function setPlaying(next: boolean, label = next ? "Pause" : "Play") {
  app.playing = next;
  play.textContent = label;
}
/** Pauses, with the button saying what a press would do next. */
export function pause() {
  setPlaying(false, app.tS >= app.tEndS ? "Replay" : "Play");
}
export function syncScrub() {
  scrub.value = String(app.tS);
  showScrubFill();
}
/** The played part of the track, drawn by the stylesheet. */
function showScrubFill() {
  scrub.style.setProperty("--played", `${(100 * (app.tS - T_START_S)) / (app.tEndS - T_START_S)}%`);
}
function seek(t: number) {
  app.tS = Math.min(Math.max(t, T_START_S), app.tEndS);
  syncScrub();
  if (!app.playing) pause();
}
function togglePlay() {
  if (app.tS >= app.tEndS) app.tS = T_START_S;
  setPlaying(!app.playing);
}

/**
 * Raises the picture so the vehicle sits in the middle of the free space: under the top bar
 * (on phones the camera switch), above the timeline (or the caption, or on phones the story).
 */
export function updateCaptionLift() {
  if (app.gameOn) return;
  const h = window.innerHeight;
  const views = viewsPanel.getBoundingClientRect();
  const oneColumn = views.width > window.innerWidth / 2;
  const topPx = oneColumn ? views.bottom : mainNav.getBoundingClientRect().bottom;
  const below = app.guided ? captionPanel : oneColumn ? storyPanel : timelinePanel;
  const bottomPx = Math.min(h, below.getBoundingClientRect().top);
  const liftPx = Math.max(0, Math.min(h / 2 - (topPx + bottomPx) / 2, h * 0.3));
  app.scene.setFrameLift(Math.round(liftPx), Math.max(1, Math.round(bottomPx - topPx)));
}

/** Turns the guided replay (captions, speed set by reading time) on or off. */
function setGuided(on: boolean) {
  app.guided = on;
  hud.classList.toggle("guided", on);
  updateCaptionLift();
  shownBeat = -2;
}
/** Checks a choice in the speed switch, as if the visitor had pressed it. */
function pickSpeed(value: "guided" | "1") {
  document.querySelector<HTMLInputElement>(`input[name="speed"][value="${value}"]`)?.click();
}
/** Plays the landing on show from entry, guided. */
export function playGuided() {
  pickSpeed("guided");
  seek(T_START_S);
  setPlaying(true);
  play.focus();
}

// Camera views. Each note says what the viewpoint is, so an invented one is never mistaken for footage.
const VIEW_NOTES: Record<CameraView, string> = {
  chase: "Following just behind the vehicle.",
  side: "Level with the vehicle, side on.",
  earth: "", // see earthNote()
  ground: "An imaginary tracking camera on the ground, 4 km from the landing spot, zooming to follow. The ring marks the vehicle while it is too far to see.",
};
/** Earth's distance, and whether it has set: it did, as both rovers were landing. */
function earthNote(): string {
  if (!app.scene.earthIsUp()) return "Earth is that way, but it has set: it is below the horizon here.";
  const away = app.lightTimeS === null ? "" : ` ${formatDuration(app.lightTimeS)} away at the speed of light,`;
  return `Looking past the spacecraft to Earth:${away} where it really was. Drawn larger than it would look.`;
}
const isView = (v: string): v is CameraView => v in VIEW_NOTES;
function showView(next: CameraView) {
  app.view = next;
  resetOrbit();
  app.scene.setView(next);
  viewsPanel.dataset.view = next;
  setText(viewNote, next === "earth" ? earthNote() : VIEW_NOTES[next]);
}

/** Wires the replay's controls and keys. `isBusy` says when another part (a dialog, the game) has the keys; `openGame` starts Land it yourself. */
export function initReplay(isBusy: () => boolean, openGame: () => void) {
  document.querySelectorAll<HTMLInputElement>('input[name="view"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked && isView(input.value)) showView(input.value);
    });
  });
  showView("chase");
  play.addEventListener("click", togglePlay);
  captionGame.addEventListener("click", openGame);
  // Closing the story leaves the landing where it is, at real speed; "Guided" brings it back.
  byId<HTMLButtonElement>("caption-close").addEventListener("click", () => {
    pickSpeed("1");
    play.focus();
  });
  scrub.addEventListener("input", () => {
    app.tS = Number(scrub.value);
    showScrubFill();
    if (!app.playing) pause();
  });
  // Whole seconds per press: the slider's own step is a tenth, fine enough to reach every moment.
  scrub.addEventListener("keydown", (ev) => {
    const deltaS = { ArrowRight: SCRUB_KEY_S, ArrowUp: SCRUB_KEY_S, ArrowLeft: -SCRUB_KEY_S, ArrowDown: -SCRUB_KEY_S, PageUp: SCRUB_PAGE_S, PageDown: -SCRUB_PAGE_S }[ev.key];
    if (deltaS === undefined || ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    ev.preventDefault();
    seek(app.tS + deltaS);
  });
  // The panels change height as cards open and text wraps: keep the vehicle in the free space.
  const panels = new ResizeObserver(updateCaptionLift);
  for (const panel of [timelinePanel, storyPanel, viewsPanel, captionPanel]) panels.observe(panel);
  document.querySelectorAll<HTMLInputElement>('input[name="speed"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      setGuided(input.value === "guided");
      if (!app.guided) app.rate = Number(input.value);
    });
  });
  // Switch readout form when the layout does (rotating a phone, resizing a window).
  narrow.addEventListener("change", refreshReplayText);

  // Keyboard: Space plays or pauses, arrow keys step between landing steps. Keys a focused
  // control already uses (Space on a button, arrows in the scrubber or a switch) are left alone.
  document.addEventListener("keydown", (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || isBusy()) return;
    const el = ev.target instanceof Element ? ev.target : null;
    const field = el?.closest("input, select, textarea") ?? null;
    if (orbitKey(ev)) {
      ev.preventDefault();
      return;
    }
    if (ev.shiftKey) return;
    if (ev.key === " ") {
      // Space does nothing on a radio that is already chosen, so there it plays too: after a
      // click on a speed or a camera, the space bar still works.
      const isChosen = field instanceof HTMLInputElement && field.type === "radio" && field.checked;
      if (el?.closest("button, a, summary") || (field && field !== scrub && !isChosen)) return;
      ev.preventDefault();
      togglePlay();
    } else if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
      if (field) return;
      const next = adjacentEventTime(shown, app.tS, ev.key === "ArrowRight" ? 1 : -1);
      if (next === null) return;
      ev.preventDefault();
      seek(next);
    }
  });
}

type MissionEvent = (typeof app.events)[number];

function readoutText(): string {
  const { events, trackPoints, tS, lightTimeS } = app;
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

function compactReadoutText(current: MissionEvent | undefined, alt: number | null, speed: number | null): string {
  const { events, tS, lightTimeS } = app;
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

/** The guided replay's caption: rewritten only when the story moves on. */
function showCaption(tS: number) {
  const beat = currentEventIndex(beats, tS);
  if (beat === shownBeat) return;
  const b = beats[beat];
  if (!b) return;
  const when = b.t_s === 0 ? "the landing begins" : `${b.verified ? "" : "about "}${formatDuration(b.t_s)} after entry`;
  captionTitle.textContent = `${b.label} · ${when}`;
  captionText.textContent = b.caption;
  captionSource.textContent = `Source: ${b.caption_source}`;
  const last = beat === beats.length - 1;
  const rate = guidedRate(beats, tS);
  captionRate.textContent = rate === 1 ? "Playing at real speed" : `Playing ${rate}× faster than it happened`;
  captionRate.hidden = last;
  captionGame.hidden = !last;
  updateCaptionLift();
  announce(`${b.label}. ${b.caption}`);
  shownBeat = beat;
}

/** The big numbers and the signal's way to Earth. */
function showTelemetry() {
  const { trackPoints, tS, lightTimeS } = app;
  const alt = altitudeKmAt(trackPoints, tS);
  const speed = speedKmSAt(trackPoints, tS);
  setText(altitudeGauge, alt === null ? "unknown" : formatAltitude(alt));
  setText(speedGauge, speed === null ? "unknown" : formatSpeed(speed));
  setText(speedKmHGauge, speed === null ? "" : formatSpeedKmH(speed));
  if (lightTimeS === null) return;
  const leftS = lightTimeS - Math.floor(tS);
  const news = leftS <= 0 ? "Earth knows the landing has begun." : `Earth hears that it has begun in ${formatDuration(leftS)}.`;
  setText(signalText, tS >= app.tEndS ? `It is down. ${news}` : news);
  signalDots.forEach((dot, i) => {
    const share = signalShare(shown[i]?.t_s ?? 0, tS, lightTimeS);
    dot.hidden = share === null;
    if (share !== null) setStyle(dot, "left", `${(share * 100).toFixed(1)}%`);
  });
}

/** One replay frame: advance the clock, draw the scene, and update the text that changed. */
export function replayFrame(dtS: number) {
  if (app.playing) {
    app.tS = Math.min(app.tS + dtS * (app.guided ? guidedRate(beats, app.tS) : app.rate), app.tEndS);
    if (app.tS >= app.tEndS) setPlaying(false, "Replay");
    syncScrub();
  }
  const { tS, trackPoints, mission, scene } = app;

  if (tS !== drawnTS || scene.needsDraw()) {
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
    drawnTS = tS;
  }

  const phase = currentEventIndex(shown, tS);
  if (phase !== shownPhase) {
    items.forEach((li, i) => {
      li.dataset.past = String(i < phase);
      if (i === phase) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
    const event = shown[phase];
    if (event && shownPhase !== -2 && !app.guided) announce(`${event.label}, ${speakElapsed(event.t_s)}`);
    storyTitle.textContent = event ? `${event.label} · ${formatElapsed(event.t_s)}` : "";
    storyText.textContent = event?.story ?? "";
    storySource.textContent = event?.story_source ? `Source: ${event.story_source}` : "";
    // Where the list scrolls sideways, keep the current step in view (without moving the page).
    const item = items[phase];
    if (item && list.scrollWidth > list.clientWidth) list.scrollLeft = item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
    shownPhase = phase;
  }

  if (app.guided) showCaption(tS);

  const second = Math.floor(tS);
  if (second !== shownSecond) {
    clock.textContent = formatElapsed(tS);
    scrub.setAttribute("aria-valuetext", `${speakElapsed(tS)}, ${shown[phase]?.label ?? "before entry"}`);
    if (app.view === "earth") setText(viewNote, earthNote());
    shownSecond = second;
  }

  if (tS !== textTS) {
    const text = readoutText();
    if (text !== shownText) readout.textContent = text;
    shownText = text;
    showTelemetry();
    textTS = tS;
  }
}
