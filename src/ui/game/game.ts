// Land it yourself (M5). A prologue shows why the landing can't be flown from Earth (the
// descent model with commands delayed by the light time, Perseverance); then levels where
// the visitor stages the vehicle and hand-flies the powered descent (src/flight/pilot.ts),
// as Perseverance, Curiosity or InSight. Model numbers and game rules are labelled; real
// values carry their source.
import { type DescentState } from "../../flight/descent";
import {
  commandArrivalS,
  type Flight,
  flightEndS,
  flightStateAt,
  flyRound,
  NO_ACTIONS,
  nextAction,
  realFlight,
  scoreFlight,
  withAction,
} from "../../flight/game";
import {
  GAME_RULES,
  isOver,
  LEVELS,
  newPilot,
  nextStaging,
  type PilotInput,
  type PilotState,
  PERSEVERANCE_GAME,
  scorePilot,
  spotKnown,
  stagePilot,
  stagingCue,
  stepPilot,
  wheelsM,
} from "../../flight/pilot";
import { type EdlTimes } from "../../scene/choreography";
import { MARS_RADIUS_KM } from "../../scene/mars";
import { createSound } from "../../sound";
import { formatDuration, formatElapsed, formatSpeed } from "../../timeline/format";
import { bearingDeg, destinationDeg } from "../../timeline/timeline";
import { announce, byId, setText, touchScreen } from "../dom";
import { type LandingId } from "../landings";
import { resetOrbit } from "../orbit";
import { pause, refreshReplayText, updateCaptionLift } from "../replay";
import { openLanding, sceneOptions } from "../stage";
import { app } from "../state";
import { coachLine, hideCoach, updateCoach } from "./coach";
import { radar, updateGauges } from "./hud";
import {
  coachBox,
  gameFlight,
  gameLevelList,
  gameLevels,
  gamePanel,
  gameRetry,
  gameStart,
  gameTitle,
  showBriefing,
  showPanel,
  showResult,
} from "./panel";
import { levelUnlocked, progress, saveMuted, saveProgress, storedMuted } from "./progress";
import { GAME_LIGHT_S, GAME_MISSION, GAME_WARP, type PilotRun, type PrologueRun, safeFallMS, warpNow } from "./run";
import { capitalise, COACH_NOTE, comparedWith, crashReason, gradeText, metres, pilotHint, spotText, STAGE_LABEL, STEP_NAME, stars, tipFor } from "./text";

const hud = byId<HTMLElement>("hud");
const mainNav = byId<HTMLElement>("main-nav");
const gameOpen = byId<HTMLButtonElement>("game-open");
const gameHint = byId<HTMLParagraphElement>("game-hint");
const gameStageKey = byId<HTMLSpanElement>("game-stage-key");
const gameMute = byId<HTMLButtonElement>("game-mute");
const touchStage = byId<HTMLButtonElement>("t-stage");
const timelinePanel = byId<HTMLElement>("timeline");
const storyPanel = byId<HTMLDetailsElement>("story");
const infoCard = byId<HTMLDetailsElement>("info");
const keysHint = byId<HTMLParagraphElement>("keys");

const sound = createSound();
let muted = storedMuted();

/** The try in progress; null while the level list shows. */
let run: PrologueRun | PilotRun | null = null;
const held = { up: false, left: false, right: false };
const input: PilotInput = { thrust: false, side: 0 };
let crashShakeM = 0;
// A second Space within this time is ignored, so a double tap can't skip a stage.
const STAGE_LOCKOUT_MS = 700;
let lastStageMs = Number.NEGATIVE_INFINITY;
const FEEDBACK_MS = 2500;

/** Space between the coach and the panel under it. */
const COACH_GAP_PX = 12;
let coachTallestPx = 0;

/**
 * While the game is open, the picture is raised so the vehicle sits in the middle of the
 * gap between the top bar and the game panel (by at most 30 % of the window). In flight the
 * gap ends above the coach, at its tallest so far, so the picture doesn't jump as it changes.
 */
export function updateFrameLift() {
  if (!app.gameOn) return;
  const h = window.innerHeight;
  const panelTopPx = Math.min(h, gamePanel.getBoundingClientRect().top);
  coachTallestPx = Math.max(coachTallestPx, coachBox.offsetHeight);
  const topPx = mainNav.getBoundingClientRect().bottom;
  const bottomPx = panelTopPx - (gameFlight.hidden ? 0 : coachTallestPx + COACH_GAP_PX);
  const liftPx = Math.max(0, Math.min(h / 2 - (topPx + bottomPx) / 2, h * 0.3));
  app.scene.setFrameLift(Math.round(liftPx), Math.max(1, Math.round(bottomPx - topPx)));
  // The coach sits just above the panel, under the vehicle.
  gamePanel.style.setProperty("--coach-bottom", `${Math.round(h - panelTopPx + COACH_GAP_PX)}px`);
}

/**
 * The model's approach line on the map. Perseverance: from where Table 7 puts the vehicle
 * at the model's start, to the site. The others have no track, so north, as the replay draws them.
 */
const gameHeadings = new Map<LandingId, number>();
function gameHeadingDeg(): number {
  let heading = gameHeadings.get(app.landingId);
  if (heading === undefined) {
    const { mission } = app;
    const startS = GAME_MISSION[app.landingId].start.tS;
    const p = mission.track?.points.find((pt) => Math.abs(pt.t_s - startS) < 0.01);
    heading =
      p?.lat_deg != null && p.lon_deg_east != null ? bearingDeg(p.lat_deg, p.lon_deg_east, mission.site.lat_deg, mission.site.lon_deg_east) : 0;
    gameHeadings.set(app.landingId, heading);
  }
  return heading;
}
/** Peak heating for the scene's glow: the mission file's event, or the landing's planned time. */
const gamePeakHeatS = () => app.mission.events.find((e) => e.id === "peak-heat")?.t_s ?? app.landing.peakHeatS;

function placeOnApproach(downrangeKm: number) {
  return destinationDeg(app.mission.site.lat_deg, app.mission.site.lon_deg_east, gameHeadingDeg(), downrangeKm, MARS_RADIUS_KM);
}

function showScene(tS: number, s: DescentState, wheelsKm: number) {
  const place = placeOnApproach(s.downrangeKm);
  app.scene.update({
    tS,
    altitudeKm: Math.max(wheelsKm, 0),
    latDeg: place.latDeg,
    lonDegEast: place.lonDegEast,
    headingDeg: s.horizontalSpeedMS >= 0 ? gameHeadingDeg() : (gameHeadingDeg() + 180) % 360,
    flightPathDeg: (Math.atan2(s.verticalSpeedMS, Math.abs(s.horizontalSpeedMS)) * 180) / Math.PI,
  });
  app.scene.render();
}

function gameFlightTimes(flight: Flight): EdlTimes {
  const td = flight.result.touchdown;
  return {
    peakHeatS: gamePeakHeatS(),
    chuteS: flight.decisions.parachuteS,
    heatShieldSepS: flight.decisions.heatShieldS,
    backshellSepS: flight.decisions.backShellS,
    skycraneS: flight.skyCraneS,
    // A crash has no touchdown for the scene: the descent stage must not fly away.
    touchdownS: td?.stage === "sky-crane" ? td.tS : null,
  };
}

function pilotTimes(p: PilotState): EdlTimes {
  return {
    peakHeatS: gamePeakHeatS(),
    chuteS: p.parachuteS,
    heatShieldSepS: p.heatShieldS,
    backshellSepS: p.backShellS,
    skycraneS: p.skyCraneS,
    touchdownS: p.stage === "landed" ? (p.touchdown?.tS ?? null) : null,
  };
}

/** Puts the scene back as the replay draws it: no spot, no shake, the real event times, quiet. */
function resetScene() {
  sound.engine(0);
  sound.wind(0);
  app.scene.setSpot(null);
  app.scene.setShake(0);
  app.scene.setTimes(sceneOptions().times);
}

const levelName = (id: string | null) => {
  const i = LEVELS.findIndex((l) => l.id === id);
  return i < 0 ? "" : `${i + 1}. ${LEVELS[i]?.name ?? ""}`;
};

function levelCard(label: string, detail: string, onPick: (() => void) | null): HTMLLIElement {
  const li = document.createElement("li");
  const b = document.createElement("button");
  b.type = "button";
  b.className = "level";
  const name = document.createElement("span");
  name.className = "level-name";
  name.textContent = label;
  const info = document.createElement("span");
  info.className = "level-info";
  info.textContent = detail;
  b.append(name, info);
  if (onPick) b.addEventListener("click", onPick);
  else b.disabled = true;
  li.append(b);
  return li;
}

function showPicker() {
  run = null;
  resetScene();
  gameTitle.textContent = "Land it yourself";
  const items = [
    levelCard("Prologue · Why Earth can't fly it", progress.prologueDone ? "Done" : "Start here", () => startPrologue()),
    ...LEVELS.map((level, i) => {
      const best = progress.best[level.id];
      const open = levelUnlocked(i);
      const detail = !open ? `Locked: land ${levelName(level.requires)} first` : best ? `${stars(best.stars)} · best ${best.points}` : level.brief;
      return levelCard(`${i + 1}. ${level.name}`, detail, open ? () => startLevel(i) : null);
    }),
  ];
  gameLevelList.replaceChildren(...items);
  showPanel("picker");
  const firstNew = LEVELS.findIndex((l, i) => levelUnlocked(i) && !progress.best[l.id]);
  const focusIndex = !progress.prologueDone ? 0 : firstNew >= 0 ? firstNew + 1 : 1;
  items[focusIndex]?.querySelector("button")?.focus();
}

function beginRun() {
  held.up = held.left = held.right = false;
  crashShakeM = 0;
  lastStageMs = Number.NEGATIVE_INFINITY;
  radar.reset();
  showPanel("flight");
  gameFlight.focus();
}

/** Switches the landing on show while the game stays open (scene, terrain, address). */
function useLanding(id: LandingId) {
  if (id === app.landingId) return;
  history.pushState(null, "", `?mission=${id}`);
  openLanding(id);
  updateFrameLift();
}

function startPrologue(brief = true) {
  useLanding("perseverance");
  const flight = flyRound("from-earth", NO_ACTIONS, GAME_LIGHT_S);
  run = { kind: "prologue", briefing: brief, plan: NO_ACTIONS, flight, tS: PERSEVERANCE_GAME.start.tS, over: false, sentArrivalS: null };
  app.scene.setTimes(gameFlightTimes(flight));
  app.scene.setSpot(null);
  gameTitle.textContent = "Prologue · Why Earth can't fly it";
  gameHint.textContent =
    `You are at mission control. What you see left Mars ${formatDuration(GAME_LIGHT_S)} ago (press kit p. 14), and every command takes as long again to arrive. ` +
    "Press Space to open the parachute, drop the heat shield and fire the engines.";
  if (!brief) {
    beginRun();
    return;
  }
  const light = formatDuration(GAME_LIGHT_S);
  showBriefing(
    "You're at mission control on Earth. Try to land Perseverance from here. You can't win this one: watch why.",
    [
      { name: "Signal to Mars", keys: null, goal: light },
      { name: "Signal back", keys: null, goal: light },
      { name: "Whole landing", keys: null, goal: "about 7 min" },
      { name: "Send commands", keys: "space" },
    ],
    "Every command arrives after the landing is over.",
    [
      `The one-way light time on landing day was ${light} (press kit p. 14). What you see has already happened, and your command takes as long again to get there.`,
      "The whole landing takes about seven minutes (press kit p. 18), so it has to be automatic: the spacecraft does it all by itself.",
      "After this, you fly it on board, with no delay, as the spacecraft's own computer did.",
    ],
  );
}

/** Starts a level: with its briefing first (from the list or after a landing), or straight away (a retry). */
function startLevel(index: number, brief = true) {
  const level = LEVELS[index];
  if (!level) return;
  useLanding(level.mission.id);
  run = {
    kind: "pilot",
    index,
    level,
    pilot: newPilot(level),
    over: false,
    shown: [],
    warnUntilS: 0,
    fixSeen: false,
    craneSeen: false,
    briefing: brief,
    feedback: null,
    nowAnnounced: null,
  };
  app.scene.setTimes(pilotTimes(run.pilot));
  app.scene.setSpot({ ...placeOnApproach(0), radiusM: level.spotRadiusM });
  gameTitle.textContent = `${index + 1}. ${level.name}`;
  if (!brief) {
    beginRun();
    return;
  }
  const m = level.mission;
  const td = m.touchdown;
  const limits = td.limitsSource ? `${m.name}'s own requirement (${td.limitsSource})` : "a game rule";
  const heatShieldAfterS = Math.round((m.real.heatShieldS ?? 0) - (m.real.parachuteS ?? 0));
  showBriefing(
    `${level.brief} ${COACH_NOTE[level.coach]}`,
    [
      { name: "Parachute", keys: "space" },
      { name: "Heat shield", keys: "space" },
      { name: "Cut loose", keys: "space" },
      { name: level.autoBrake ? "Steer" : "Brake, steer", keys: "fly" },
      { name: "Touch down", keys: null, goal: `under ${td.safeDescentMS} m/s` },
    ],
    "Press when the bar's marker hits green.",
    [
      `Parachute: when you open it decides where you come down. The green moment is ${m.name}'s own (${m.stagingSource}).`,
      m.camera
        ? `Heat shield: drop it about ${heatShieldAfterS} s after the parachute, as ${m.name} did, so the landing camera can see. The camera was built to work from about 4.2 to 2.2 km up and needs 5 s to find the spot (press kit p. 21–22).`
        : `Heat shield: drop it about ${heatShieldAfterS} s after the parachute, as ${m.heatShieldPlanned ? `planned for ${m.name}` : `${m.name} did`}. ${m.name} had no camera to guide it to a spot, so in the game the spot shows from the start.`,
      `Cut loose: near ${(m.cutLooseM / 1000).toFixed(1)} km up, as ${m.name} did (${m.cutLooseSource})${m.camera ? ", after the camera's fix" : ""}.`,
      level.autoBrake
        ? "Then the engines brake by themselves (auto-brake, a game rule). Hold → or ← to fly towards the ring; let go and the flight computer stops the drift."
        : "Then hold ↑ to brake. Hold → or ← to fly towards the ring; let go and the flight computer stops the drift.",
      `Touch down under ${td.safeDescentMS} m/s down and ${td.safeDriftMS} m/s sideways: ${limits}.`,
      `Each press is graded against ${m.name}'s own timing. Perfect presses score extra points.`,
      "On a touch screen, the buttons under the view do the same as the keys.",
    ],
  );
}

/** Leaves the briefing and starts the clock. */
function launch() {
  if (!run || !run.briefing) return;
  run.briefing = false;
  sound.unlock();
  beginRun();
  // The Space that started the landing must not also open the parachute.
  lastStageMs = performance.now();
}

function retry() {
  if (!run) return;
  if (run.kind === "prologue") startPrologue(false);
  else startLevel(run.index, false);
}

function stageNow() {
  if (!run || run.over) return;
  if (run.briefing) {
    launch();
    return;
  }
  const nowMs = performance.now();
  if (nowMs - lastStageMs < STAGE_LOCKOUT_MS) return;
  lastStageMs = nowMs;
  sound.unlock();
  if (run.kind === "prologue") {
    const next = nextAction(run.plan);
    if (next === null) return;
    run.plan = withAction(run.plan, run.tS);
    run.flight = flyRound("from-earth", run.plan, GAME_LIGHT_S);
    app.scene.setTimes(gameFlightTimes(run.flight));
    sound.cue("stage");
    run.sentArrivalS = commandArrivalS(run.tS, GAME_LIGHT_S);
    const text = `Sent: ${STAGE_LABEL[next]}. It reaches Mars at ${formatElapsed(run.sentArrivalS)}.`;
    gameHint.textContent = text;
    announce(text);
    return;
  }
  const did = stagePilot(run.pilot);
  if (did === null) return;
  const grade = run.pilot.grades[did];
  const text = grade ? gradeText(grade, comparedWith(run.pilot.mission, did)) : "";
  const good = grade?.grade === "perfect" || grade?.grade === "good";
  sound.cue(grade?.grade === "perfect" ? "star" : good ? "stage" : "warn");
  run.feedback = { text, tone: good ? "good" : "bad", untilMs: nowMs + FEEDBACK_MS };
  announce(`${STAGE_LABEL[did]}, ${formatElapsed(run.pilot.tS)}. ${text}`);
}

function prologueFrame(r: PrologueRun, dtS: number) {
  if (r.briefing) {
    const s0 = flightStateAt(r.flight, r.tS);
    showScene(r.tS, s0, s0.altitudeKm);
    return;
  }
  if (!r.over) {
    r.tS = Math.min(r.tS + dtS * GAME_WARP, flightEndS(r.flight));
    if (r.tS >= flightEndS(r.flight)) finishPrologue(r);
  }
  const s = flightStateAt(r.flight, r.tS);
  sound.wind(Math.min(1, s.dynamicPressurePa / 400));
  showScene(r.tS, s, s.altitudeKm);
  updateGauges({
    heightKm: s.altitudeKm,
    state: s,
    spot: spotText(s.downrangeKm, 0),
    fuelShare: null,
    tooFast: false,
    drifting: false,
    clock: `Mars ${formatElapsed(r.tS)} · seen on Earth ${formatElapsed(r.tS + GAME_LIGHT_S)}`,
  });
  radar.draw({ downrangeKm: s.downrangeKm, altitudeKm: s.altitudeKm, horizontalSpeedMS: s.horizontalSpeedMS, verticalSpeedMS: s.verticalSpeedMS, spotRadiusM: null, warning: false });
  const next = nextAction(r.plan);
  setText(gameStageKey, next ? `send: ${STAGE_LABEL[next]}` : "all sent");
  setText(touchStage, next ? "Send command" : "All sent");
  if (r.over) hideCoach();
  else if (r.sentArrivalS === null) coachLine("Mission control, Earth", touchScreen.matches ? "· tap Send command" : "· Space sends a command", "");
  else {
    const endS = flightEndS(r.flight);
    const arrives = r.sentArrivalS > endS ? "after the landing is over" : `in ${formatDuration(r.sentArrivalS - r.tS)}`;
    coachLine(`Sent · arrives ${arrives}`, `· ground in ${formatDuration(Math.max(0, endS - r.tS))}`, "late");
  }
}

function pilotFrame(r: PilotRun, dtS: number) {
  const p = r.pilot;
  if (r.briefing) {
    showScene(p.tS, p, wheelsM(p) / 1000);
    return;
  }
  if (!r.over) {
    input.thrust = held.up;
    input.side = held.left === held.right ? 0 : held.left ? -1 : 1;
    stepPilot(p, input, r.level, dtS * warpNow(p));
    if (!r.fixSeen && p.fixS !== null) {
      r.fixSeen = true;
      sound.cue("fix");
      announce("Landing camera fix: the spot is marked.");
    }
    if (!r.craneSeen && p.skyCraneS !== null) {
      r.craneSeen = true;
      announce("Sky crane: lowering the rover.");
    }
    if (isOver(p)) finishPilot(r);
  }
  const times = [p.parachuteS, p.heatShieldS, p.backShellS, p.skyCraneS, p.stage === "landed" ? (p.touchdown?.tS ?? null) : null];
  if (times.some((t, i) => t !== r.shown[i])) {
    r.shown = times;
    app.scene.setTimes(pilotTimes(p));
  }
  // The spot shows while the vehicle knows it (with a camera: before cutting loose, and after it with a fix).
  const known = spotKnown(p);
  app.scene.setSpot(known ? { ...placeOnApproach(0), radiusM: r.level.spotRadiusM } : null);

  const heightM = wheelsM(p);
  const fall = -p.verticalSpeedMS;
  const powered = p.backShellS !== null && p.stage !== "free-fall" && !r.over;
  const tooFast = powered && fall > safeFallMS(p.mission, heightM);
  // Below 150 m (chosen by eye) a sideways speed the touchdown wouldn't survive is flagged.
  const drifting = powered && heightM < 150 && Math.abs(p.horizontalSpeedMS) > p.mission.touchdown.safeDriftMS;
  if (tooFast && p.tS > r.warnUntilS) {
    sound.cue("warn");
    r.warnUntilS = p.tS + 0.6;
  }
  sound.engine(r.over ? 0 : p.throttle);
  sound.wind(r.over ? 0 : Math.min(1, p.dynamicPressurePa / 400));
  crashShakeM *= Math.max(0, 1 - dtS * 3);
  app.scene.setShake(p.throttle * 0.15 + crashShakeM);
  showScene(p.tS, p, heightM / 1000);

  const speedUp = r.over ? 1 : warpNow(p);
  const warp = speedUp > 1 ? ` · ${speedUp}× fast` : p.backShellS === null && !r.over ? " · real time" : "";
  updateGauges({
    heightKm: heightM / 1000,
    state: p,
    spot: known ? spotText(p.downrangeKm, r.level.spotRadiusM) : "unknown: no fix",
    fuelShare: p.fuelLeftMS / p.fuelBudgetMS,
    tooFast,
    drifting,
    clock: `${formatElapsed(p.tS)}${warp}`,
  });
  radar.draw({
    downrangeKm: p.downrangeKm,
    altitudeKm: heightM / 1000,
    horizontalSpeedMS: p.horizontalSpeedMS,
    verticalSpeedMS: p.verticalSpeedMS,
    spotRadiusM: known ? r.level.spotRadiusM : null,
    warning: tooFast,
  });
  if (!r.over) setText(gameHint, pilotHint(r, tooFast, drifting));
  const next = nextStaging(p);
  setText(gameStageKey, next ? STAGE_LABEL[next] : "nothing left to stage");
  setText(touchStage, next ? capitalise(STAGE_LABEL[next]) : "—");
  touchStage.disabled = next === null;
  updateCoach(r, stagingCue(p), input, performance.now(), tooFast, drifting);
}

function finishPrologue(r: PrologueRun) {
  r.over = true;
  sound.cue("crash");
  crashShakeM = 1.5;
  progress.prologueDone = true;
  saveProgress();
  const score = scoreFlight(r.flight, realFlight(GAME_LIGHT_S));
  const impact = score.impactSpeedMS === null ? "" : ` at ${formatSpeed(score.impactSpeedMS / 1000)}`;
  const firstS = r.plan.parachuteS;
  const arrivalS = firstS === null ? null : commandArrivalS(firstS, GAME_LIGHT_S);
  showResult(
    {
      title: "Crashed: from Earth, it always does",
      stars: null,
      stats: [
        ["Hit the ground (model)", score.impactSpeedMS === null ? "—" : formatSpeed(score.impactSpeedMS / 1000)],
        ["Signal delay", `${formatDuration(GAME_LIGHT_S)} each way`],
        ["First command arrives", arrivalS === null ? "never sent" : formatElapsed(arrivalS)],
      ],
      grades: [],
      tip: "The landing is over before your first command arrives. That's why it flies itself. Now fly it on board.",
      lines: [
        `No command arrived in time, so in our model Perseverance falls in its capsule and hits the ground at ${formatElapsed(score.touchdownS ?? 0)}${impact}. The real one landed itself.`,
        arrivalS === null
          ? `None could have helped: the round trip is ${formatDuration(2 * GAME_LIGHT_S)}, and the whole landing takes about seven minutes (press kit p. 18).`
          : `Your first command reaches Mars at ${formatElapsed(arrivalS)}, ${formatDuration(arrivalS - (score.touchdownS ?? 0))} after the crash.`,
        `The one-way light time on landing day was ${formatDuration(GAME_LIGHT_S)} (press kit p. 14). A Mars landing is automatic: the spacecraft has to do it all by itself (press kit p. 18).`,
      ],
    },
    () => startLevel(0),
    `Start: 1. ${LEVELS[0]?.name ?? ""}`,
  );
}

function finishPilot(r: PilotRun) {
  r.over = true;
  const p = r.pilot;
  const score = scorePilot(p, r.level);
  const prev = progress.best[r.level.id];
  const newBest = score.landed && (!prev || score.points > prev.points);
  if (score.landed) {
    progress.best[r.level.id] = { points: Math.max(score.points, prev?.points ?? 0), stars: Math.max(score.stars, prev?.stars ?? 0) };
    saveProgress();
    sound.cue("land");
    for (let i = 0; i < score.stars; i++) window.setTimeout(() => sound.cue("star"), 700 + i * 220);
  } else {
    sound.cue("crash");
    crashShakeM = 1.5;
  }
  const m = p.mission;
  const safe = m.touchdown;
  const real = (t: number | null) => `E+${(t ?? 0).toFixed(1)} s`;
  const order = ["parachute", "heat-shield", "back-shell"] as const;
  const grades = order.map((a) => ({ step: STEP_NAME[a], grade: p.grades[a]?.grade ?? null }));
  const steps = order.map((a) => {
    const g = p.grades[a];
    return `${STEP_NAME[a]}: ${g ? gradeText(g, comparedWith(m, a)) : "never"}`;
  });
  const staging = `Timing. ${steps.join(". ")}. ${m.name}: ${real(m.real.parachuteS)}, ${real(m.real.heatShieldS)} and ${real(m.real.backShellS)} (${m.stagingSource}), cutting loose about ${(m.cutLooseM / 1000).toFixed(1)} km up (${m.cutLooseSource}).`;
  const limits = `Safe touchdown here: under ${safe.safeDescentMS} m/s down and ${safe.safeDriftMS} m/s sideways (${safe.limitsSource ? `${m.name}'s requirement, ${safe.limitsSource}` : "game rules"}).`;
  const nextIndex = r.index + 1;
  const nextLevel = LEVELS[nextIndex];
  const goNext = score.landed && nextLevel && levelUnlocked(nextIndex) ? () => startLevel(nextIndex) : null;
  const td = p.touchdown;
  const speedText = (ms: number) => `${ms.toFixed(ms < 10 ? 1 : 0)} m/s`;
  if (!score.landed) {
    showResult(
      {
        title: "Crashed",
        stars: 0,
        stats: [
          ["Down", td ? speedText(td.descentMS) : "—"],
          ["Sideways", td ? speedText(td.driftMS) : "—"],
          ["Fuel left", `${Math.round(score.fuelShareLeft * 100)} %`],
        ],
        grades,
        tip: crashReason(p),
        lines: [staging, `${limits} Heights and speeds are from the model.`],
      },
      goNext,
      "",
    );
    return;
  }
  showResult(
    {
      title: `Landed · ${score.points} points${newBest ? " · new best!" : ""}`,
      stars: score.stars,
      stats: [
        ["Touchdown", `${(td?.descentMS ?? 0).toFixed(2)} m/s`],
        ["From the spot", metres((score.missM ?? 0) / 1000)],
        ["Fuel left", `${Math.round(score.fuelShareLeft * 100)} %`],
      ],
      grades,
      tip: tipFor(p, r.level, score),
      lines: [
        `${m.name} touched down at ${m.realTouchdownMS} m/s (${m.realTouchdownSource}). Your touchdown, distance and fuel are from the model. ${limits}`,
        `Points: landing ${score.parts.landing} + accuracy ${score.parts.accuracy} + softness ${score.parts.softness} + fuel ${score.parts.fuel} + timing ${score.parts.timing} = ${score.points}. Your best: ${Math.max(prev?.points ?? 0, score.points)}.`,
        `Stars: ★ for landing, ★★ within ${r.level.spotRadiusM} m of the spot, ★★★ also under ${safe.threeStarDescentMS} m/s with ${Math.round(GAME_RULES.threeStarFuelShare * 100)} % fuel left (game rules).`,
        staging,
      ],
    },
    goNext,
    nextLevel ? `Next: ${nextIndex + 1}. ${nextLevel.name}` : "",
  );
}

/** One game frame: the try in progress, or the vehicle waiting at the start while the list shows. */
export function gameFrame(dtS: number) {
  if (run === null) {
    const start = GAME_MISSION[app.landingId].start;
    showScene(start.tS, start, start.altitudeKm);
    return;
  }
  if (run.kind === "prologue") prologueFrame(run, dtS);
  else pilotFrame(run, dtS);
}

export function openGame() {
  pause();
  app.gameOn = true;
  // Side on, the direction of travel is to the right of the screen, so → moves the vehicle right.
  resetOrbit();
  app.scene.setView("side");
  hud.classList.add("game-on");
  timelinePanel.hidden = true;
  storyPanel.hidden = true;
  gamePanel.hidden = false;
  gameOpen.hidden = true;
  keysHint.hidden = true;
  infoCard.open = false;
  updateFrameLift();
  if (progress.prologueDone) showPicker();
  else startPrologue();
}

/** Leaves the game for the replay of the landing on show. */
export function closeGame() {
  if (!app.gameOn) return;
  app.gameOn = false;
  app.scene.setView(app.view);
  hud.classList.remove("game-on");
  run = null;
  resetScene();
  gamePanel.hidden = true;
  timelinePanel.hidden = false;
  storyPanel.hidden = false;
  gameOpen.hidden = false;
  keysHint.hidden = false;
  refreshReplayText();
  updateCaptionLift();
  gameOpen.focus();
}

function setMuted(next: boolean) {
  muted = next;
  sound.setMuted(muted);
  gameMute.setAttribute("aria-pressed", String(muted));
  saveMuted(muted);
}

// Touch: hold the arrows and Thrust like keys.
function holdButton(id: string, key: keyof typeof held) {
  const b = byId<HTMLButtonElement>(id);
  const release = () => {
    held[key] = false;
  };
  b.addEventListener("pointerdown", (ev) => {
    sound.unlock();
    held[key] = true;
    b.setPointerCapture(ev.pointerId);
  });
  b.addEventListener("pointerup", release);
  b.addEventListener("pointercancel", release);
  b.addEventListener("lostpointercapture", release);
}

const HOLD_KEYS: Record<string, keyof typeof held> = { ArrowUp: "up", KeyW: "up", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };

/** Wires the game's buttons and keys. `isBusy` says when a dialog has the keys. */
export function initGame(isBusy: () => boolean) {
  setMuted(muted);
  const panels = new ResizeObserver(updateFrameLift);
  panels.observe(gamePanel);
  panels.observe(coachBox);
  gameOpen.addEventListener("click", openGame);
  byId<HTMLButtonElement>("game-exit").addEventListener("click", closeGame);
  gameLevels.addEventListener("click", showPicker);
  gameMute.addEventListener("click", () => {
    sound.unlock();
    setMuted(!muted);
  });
  gameRetry.addEventListener("click", retry);
  gameStart.addEventListener("click", launch);
  touchStage.addEventListener("click", stageNow);
  holdButton("t-thrust", "up");
  holdButton("t-left", "left");
  holdButton("t-right", "right");

  // Keyboard while the game is open: arrows or W A D fly, Space stages, R retries, M mutes,
  // Escape goes back to the levels. Captured first, so a focused switch doesn't take the arrows.
  document.addEventListener(
    "keydown",
    (ev) => {
      if (!app.gameOn || ev.altKey || ev.ctrlKey || ev.metaKey || isBusy()) return;
      const flying = run !== null && !run.over;
      const hold = HOLD_KEYS[ev.code];
      if (hold && flying) {
        ev.preventDefault();
        sound.unlock();
        held[hold] = true;
      } else if (ev.code === "Space" && flying) {
        ev.preventDefault();
        if (!ev.repeat) stageNow();
      } else if (ev.code === "KeyR" && run) {
        ev.preventDefault();
        retry();
      } else if (ev.code === "KeyM") {
        sound.unlock();
        setMuted(!muted);
      } else if (ev.code === "Escape" && run) {
        showPicker();
      }
    },
    true,
  );
  document.addEventListener("keyup", (ev) => {
    const hold = HOLD_KEYS[ev.code];
    if (hold) held[hold] = false;
  });
  window.addEventListener("blur", () => {
    held.up = held.left = held.right = false;
  });
}
