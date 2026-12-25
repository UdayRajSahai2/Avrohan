// Hand-flown descent for the M5 game: the visitor stages the vehicle (parachute, heat
// shield, cut loose) and then flies the powered descent with thrust and sideways steering,
// as Perseverance, Curiosity or InSight.
// Pure: state, input and time step in; the state is updated in place, so the frame loop
// allocates nothing. No DOM, no three.js, no clock.
//
// The air, drag, gravity, engine limit and engine delay are the descent model's
// (descent.ts). The landing camera follows the press kit (game.ts), and only Perseverance
// has one. The fuel budget, the steering, the auto-brake, the gusts, the rovers' safe
// touchdown speeds and the scoring are GAME RULES, not sourced values; the page says so.
// InSight's safe touchdown speeds are its real requirements. The real descents were flown
// by the spacecraft themselves.

import {
  type Atmosphere,
  ballisticAt,
  CURIOSITY_DESCENT,
  CURIOSITY_REAL_DECISIONS,
  CURIOSITY_START,
  DESCENT_STEP_S,
  type DescentDecisions,
  type DescentStage,
  type DescentState,
  type DescentVehicle,
  INSIGHT_DESCENT,
  INSIGHT_REAL_DECISIONS,
  INSIGHT_START,
  MARS_ATMOSPHERE,
  passiveAcceleration,
  type PassiveAcceleration,
  PERSEVERANCE_AIR,
  PERSEVERANCE_DESCENT,
  PERSEVERANCE_REAL_DECISIONS,
  PERSEVERANCE_START,
  poweredTargetSpeedMS,
  simulateDescent,
} from "./descent";
import { type Action, LANDING_CAMERA } from "./game";

/** Game rules: chosen to make a fair game, not taken from a source. */
export const GAME_RULES = {
  /**
   * Steering: ← and → ask for this sideways speed, and with neither held the flight
   * computer brings the drift back to zero, as the real ones did ("nulled the horizontal
   * velocity", Way et al. 2013, p. 11). It pushes sideways by at most sideThrustMS2.
   */
  steerSpeedMS: 25,
  sideThrustMS2: 3,
  steerResponseS: 0.5,
  /** How long the throttle takes to follow the key, roughly. */
  throttleResponseS: 0.25,
  /** Three stars also need this share of fuel left. */
  threeStarFuelShare: 0.2,
} as const;

/** How the vehicle touches down, and what it may survive. */
export interface Touchdown {
  /** Fastest touchdown that survives, straight down and sideways. */
  safeDescentMS: number;
  safeDriftMS: number;
  /** Where those limits come from when they are the mission's own requirement; null when they are game rules. */
  limitsSource: string | null;
  /** Three stars need a touchdown this soft (game rule). */
  threeStarDescentMS: number;
  /** The rover is lowered on cords from this height above the ground; null for a lander on legs. */
  skyCrane: { startM: number; cordM: number } | null;
}

/** One spacecraft to fly: its model, its real decisions and how it lands. */
export interface GameMission {
  id: "perseverance" | "curiosity" | "insight";
  /** The name the coach compares with: "2 s before Curiosity". */
  name: string;
  start: DescentState;
  air: Atmosphere;
  vehicle: DescentVehicle;
  real: DescentDecisions;
  /** The real height of the third step (cutting loose), in metres, and its source. */
  cutLooseM: number;
  cutLooseSource: string;
  /** Where the real staging times come from (heat shield included). */
  stagingSource: string;
  /** True when only the planned heat shield time is published, so the page never says it happened then. */
  heatShieldPlanned: boolean;
  /** Perseverance's landing camera (press kit p. 21–22); without one the spot is known from the start. */
  camera: boolean;
  touchdown: Touchdown;
  /** The real touchdown speed and its source. */
  realTouchdownMS: number;
  realTouchdownSource: string;
}

/** How long the cords take to pay out (stylised, as in the replay's choreography). */
const SKY_CRANE_LOWERING_S = 6;
const MAX_FLIGHT_S = 900;

/** The rovers' touchdown limits are game rules; the real requirements were far stricter. */
const ROVER_TOUCHDOWN = { safeDescentMS: 2, safeDriftMS: 1, limitsSource: null, threeStarDescentMS: 1 } as const;

export const PERSEVERANCE_GAME: GameMission = {
  id: "perseverance",
  name: "Perseverance",
  start: PERSEVERANCE_START,
  air: PERSEVERANCE_AIR,
  vehicle: PERSEVERANCE_DESCENT,
  real: PERSEVERANCE_REAL_DECISIONS,
  cutLooseM: 2161,
  cutLooseSource: "Way et al. 2022, Table 7",
  stagingSource: "Way et al. 2022, Table 7",
  heatShieldPlanned: false,
  camera: true,
  // Press kit p. 23: the sky crane starts "65 feet (20 meters)" up and lowers the rover "25 feet (7.6 meters)".
  touchdown: { ...ROVER_TOUCHDOWN, skyCrane: { startM: 20, cordM: 7.6 } },
  realTouchdownMS: 0.77,
  realTouchdownSource: "Way et al. 2022, Fig. 1",
};

export const CURIOSITY_GAME: GameMission = {
  id: "curiosity",
  name: "Curiosity",
  start: CURIOSITY_START,
  air: MARS_ATMOSPHERE,
  vehicle: CURIOSITY_DESCENT,
  real: CURIOSITY_REAL_DECISIONS,
  cutLooseM: 1674,
  cutLooseSource: "Way et al. 2013, Table 1",
  stagingSource: "Way et al. 2013, p. 8–11",
  heatShieldPlanned: false,
  camera: false,
  // Way et al. 2013 Table 1: rover separation 21.5 m up. The cords are Perseverance's 7.6 m (same design).
  touchdown: { ...ROVER_TOUCHDOWN, skyCrane: { startM: 21.5, cordM: 7.6 } },
  realTouchdownMS: 0.6,
  realTouchdownSource: "Way et al. 2013, Table 1",
};

export const INSIGHT_GAME: GameMission = {
  id: "insight",
  name: "InSight",
  start: INSIGHT_START,
  air: MARS_ATMOSPHERE,
  vehicle: INSIGHT_DESCENT,
  real: INSIGHT_REAL_DECISIONS,
  cutLooseM: 1257,
  cutLooseSource: "Maddock et al. 2020, Table 3",
  stagingSource: "Maddock et al. 2020, Table 3; heat shield planned, Korzun et al. 2020, Fig. 1",
  heatShieldPlanned: true,
  camera: false,
  // Maddock et al. 2020, Table 1 (p. 2), touchdown requirements: vertical "< 3.4" m/s, horizontal "< 1.4" m/s.
  touchdown: { safeDescentMS: 3.4, safeDriftMS: 1.4, limitsSource: "Maddock et al. 2020, Table 1", threeStarDescentMS: 2.5, skyCrane: null },
  realTouchdownMS: 2.4,
  realTouchdownSource: "Maddock et al. 2020, Table 3",
};

export type Coach = "full" | "near" | "none";

export interface Level {
  id: string;
  name: string;
  /** What is new in this level, in a line. */
  brief: string;
  /** Fuel, as a share of the engine work the model needs with the real timing (game rule). */
  fuelShare: number;
  /** Peak sideways gust during powered flight (game rule); 0 is calm. */
  gustMS2: number;
  /** How much the coach helps: a timing bar for every step, only near the moment, or none (a grade still follows each press). */
  coach: Coach;
  /** Within this distance of the landing spot counts as on the spot (game rule). */
  spotRadiusM: number;
  /** The flight computer brakes on its own when ↑ isn't held, so the level teaches the rest (game rule). */
  autoBrake: boolean;
  mission: GameMission;
  /** The level that must be landed first; null for the first. */
  requires: string | null;
}

export const LEVELS: readonly Level[] = [
  { id: "first", name: "First landing", brief: "Auto-brake is on: you time the steps and steer.", fuelShare: 1.6, gustMS2: 0, coach: "full", spotRadiusM: 150, autoBrake: true, mission: PERSEVERANCE_GAME, requires: null },
  { id: "spot", name: "On the spot", brief: "Now you brake: hold ↑. Two stars need you within 60 m of the spot.", fuelShare: 1.4, gustMS2: 0, coach: "full", spotRadiusM: 60, autoBrake: false, mission: PERSEVERANCE_GAME, requires: "first" },
  { id: "gusty", name: "Gusty Jezero", brief: "Gusts push you sideways near the ground. The timing bar shows only near each moment.", fuelShare: 1.35, gustMS2: 0.9, coach: "near", spotRadiusM: 80, autoBrake: false, mission: PERSEVERANCE_GAME, requires: "spot" },
  { id: "thin", name: "Thin margins", brief: "Little fuel to spare. Hovering empties the tanks.", fuelShare: 1.3, gustMS2: 0.4, coach: "near", spotRadiusM: 80, autoBrake: false, mission: PERSEVERANCE_GAME, requires: "gusty" },
  { id: "expert", name: "Delta edge", brief: "Strong gusts, little fuel, a 40 m spot, and no timing bar.", fuelShare: 1.38, gustMS2: 1.4, coach: "none", spotRadiusM: 40, autoBrake: false, mission: PERSEVERANCE_GAME, requires: "thin" },
  { id: "curiosity", name: "Curiosity · Gale Crater", brief: "Curiosity, 2012: also lowered by a sky crane, but with no camera to guide it. The spot shows from the start. You brake.", fuelShare: 1.4, gustMS2: 0.4, coach: "full", spotRadiusM: 80, autoBrake: false, mission: CURIOSITY_GAME, requires: "first" },
  { id: "insight", name: "InSight · Elysium Planitia", brief: "InSight, 2018: a lander on three legs. It must touch down under 3.4 m/s. In the game its engines are weaker. You brake.", fuelShare: 1.5, gustMS2: 0.3, coach: "full", spotRadiusM: 100, autoBrake: false, mission: INSIGHT_GAME, requires: "first" },
];

/** The model's engine work with the real timing: the yardstick for each level's fuel. */
const realEngineDeltaVMS = new Map<GameMission, number>();
export function realEngineDvMS(m: GameMission): number {
  let dv = realEngineDeltaVMS.get(m);
  if (dv === undefined) {
    dv = simulateDescent(m.start, m.real, m.vehicle, m.air).engineDeltaVMS;
    realEngineDeltaVMS.set(m, dv);
  }
  return dv;
}

export type PilotStage = Exclude<DescentStage, "sky-crane"> | "crashed";

export interface PilotState extends DescentState {
  mission: GameMission;
  stage: PilotStage;
  parachuteS: number | null;
  heatShieldS: number | null;
  backShellS: number | null;
  /** 0 to 1: engine thrust, following the key. */
  throttle: number;
  fuelBudgetMS: number;
  /** Engine speed change left: the stand-in for fuel. */
  fuelLeftMS: number;
  /** When the landing camera had its first fix; null until then (and for good, once it can't). */
  fixS: number | null;
  /** When the camera could first see (heat shield gone and below its top height). */
  cameraOnS: number | null;
  /** The camera's window has passed without a fix. */
  fixMissed: boolean;
  /** When the sky crane began to lower the rover, and how far it hangs below the stage. */
  skyCraneS: number | null;
  cordM: number;
  dynamicPressurePa: number;
  touchdown: { tS: number; downrangeKm: number; descentMS: number; driftMS: number } | null;
  /** How well each staging step was timed, once taken. */
  grades: Record<Action, StagingGrade | null>;
}

export interface PilotInput {
  thrust: boolean;
  /** −1 steers back along the approach, 1 forward, 0 neither. */
  side: -1 | 0 | 1;
}

export function newPilot(level: Level): PilotState {
  const m = level.mission;
  const fuelBudgetMS = level.fuelShare * realEngineDvMS(m);
  return {
    ...m.start,
    mission: m,
    stage: "aeroshell",
    parachuteS: null,
    heatShieldS: null,
    backShellS: null,
    throttle: 0,
    fuelBudgetMS,
    fuelLeftMS: fuelBudgetMS,
    fixS: null,
    cameraOnS: null,
    fixMissed: false,
    skyCraneS: null,
    cordM: 0,
    dynamicPressurePa: 0,
    touchdown: null,
    grades: { parachute: null, "heat-shield": null, "back-shell": null },
  };
}

/** What the stage key does next, or null once the engines are lit (or it's over). */
export function nextStaging(s: PilotState): Action | null {
  if (s.stage === "landed" || s.stage === "crashed") return null;
  if (s.parachuteS === null) return "parachute";
  if (s.heatShieldS === null) return "heat-shield";
  if (s.backShellS === null) return "back-shell";
  return null;
}

// The coach: each staging step has an ideal moment, taken from what the spacecraft did
// (GameMission.real, with its sources in descent.ts).
// - Parachute: the real deploy time. Before it the descent is the same every try, so the
//   same time gives the same place.
// - Heat shield: as long after the parachute as the real one.
// - Cut loose: at the real height (Perseverance: 2,161 m, Way et al. 2022 Table 7), and with
//   Perseverance only after the landing camera's fix.
// How far off still counts as perfect or good is a game rule.

export type Grade = "perfect" | "good" | "early" | "late" | "blind";

export interface StagingGrade {
  grade: Grade;
  /** Signed distance from the ideal: seconds (parachute, heat shield) or metres of height (cut loose); positive is late. */
  offset: number;
  unit: "s" | "m";
}

export interface StagingCue {
  action: Action;
  /** Signed distance to the ideal moment, in the grade's unit: positive is still to come. */
  remaining: number;
  unit: "s" | "m";
  /** How far either side of the ideal still counts as perfect, and as good (game rules). */
  perfect: number;
  good: number;
  /** Close enough that the game slows to real time, so the moment can be hit. */
  near: boolean;
}

/** Game rules: the timing windows, and how close the game slows down. */
const WINDOW = {
  parachute: { perfect: 1, good: 2.5, near: 10 },
  "heat-shield": { perfect: 2, good: 5, near: 10 },
  "back-shell": { perfect: 100, good: 250, near: 600 },
} as const;
/** Points for a perfect and a good step (game rule). */
const TIMING_POINTS = { perfect: 100, good: 50 } as const;

/** The next staging step and how far away its ideal moment is; null once nothing is left to stage. */
export function stagingCue(s: PilotState): StagingCue | null {
  const action = nextStaging(s);
  if (action === null) return null;
  const w = WINDOW[action];
  let remaining: number;
  const real = s.mission.real;
  const chuteS = real.parachuteS ?? 0;
  if (action === "parachute") remaining = chuteS - s.tS;
  else if (action === "heat-shield") remaining = (s.parachuteS ?? s.tS) + ((real.heatShieldS ?? chuteS) - chuteS) - s.tS;
  else remaining = s.altitudeKm * 1000 - s.mission.cutLooseM;
  return { action, remaining, unit: action === "back-shell" ? "m" : "s", perfect: w.perfect, good: w.good, near: Math.abs(remaining) <= w.near };
}

function gradeStaging(action: Action, s: PilotState): StagingGrade {
  const cue = stagingCue(s);
  const offset = cue ? -cue.remaining : 0;
  const unit = action === "back-shell" ? "m" : "s";
  // Cutting loose before the camera's fix lands blind, however good the height.
  if (action === "back-shell" && s.mission.camera && s.fixS === null) return { grade: "blind", offset, unit };
  const w = WINDOW[action];
  const size = Math.abs(offset);
  const grade: Grade = size <= w.perfect ? "perfect" : size <= w.good ? "good" : offset < 0 ? "early" : "late";
  return { grade, offset, unit };
}

/** Takes the next staging step now; returns what it did. */
export function stagePilot(s: PilotState): Action | null {
  const next = nextStaging(s);
  if (next !== null) s.grades[next] = gradeStaging(next, s);
  if (next === "parachute") s.parachuteS = s.tS;
  if (next === "heat-shield") s.heatShieldS = s.tS;
  if (next === "back-shell") s.backShellS = s.tS;
  return next;
}

/** Whether the vehicle knows where the spot is: always without a camera; with one, before cutting loose and after a fix. */
export const spotKnown = (s: PilotState) => !s.mission.camera || s.backShellS === null || s.fixS !== null;

/** Height of the rover's wheels (or the lander's feet) above the ground, in metres. */
export const wheelsM = (s: PilotState) => s.altitudeKm * 1000 - s.cordM;

export const isOver = (s: PilotState) => s.stage === "landed" || s.stage === "crashed";

/** Sideways gust at a moment: two slow waves, the same every try (game rule). */
const gustMS2 = (level: Level, tS: number) => level.gustMS2 * Math.sin(0.41 * tS + 1.3) * (0.6 + 0.4 * Math.sin(0.13 * tS));

type FlyingStage = "aeroshell" | "parachute" | "parachute-no-heat-shield" | "free-fall" | "powered";

function stageNow(s: PilotState): FlyingStage {
  if (s.backShellS !== null) return s.tS < s.backShellS + s.mission.vehicle.engineDelayS ? "free-fall" : "powered";
  if (s.heatShieldS !== null) return "parachute-no-heat-shield";
  if (s.parachuteS !== null) return "parachute";
  return "aeroshell";
}

/** The landing camera (press kit p. 21–22): heat shield gone, 4.2 km to 2.2 km up, 5 s to a first fix, before cutting loose. */
function updateCamera(s: PilotState) {
  if (!s.mission.camera || s.fixS !== null || s.fixMissed) return;
  if (s.backShellS !== null || s.altitudeKm < LANDING_CAMERA.bottomKm) {
    s.fixMissed = true;
    return;
  }
  if (s.cameraOnS === null && s.heatShieldS !== null && s.altitudeKm <= LANDING_CAMERA.topKm) s.cameraOnS = s.tS;
  if (s.cameraOnS !== null && s.tS >= s.cameraOnS + LANDING_CAMERA.firstFixS) s.fixS = s.tS;
}

const passive: PassiveAcceleration = { horizontalMS2: 0, verticalMS2: 0, dynamicPressurePa: 0 };
/** How quickly the auto-brake corrects the fall towards the profile (as the descent model's guidance). */
const AUTO_BRAKE_RESPONSE_S = 0.3;

function step(s: PilotState, input: PilotInput, level: Level, dtS: number) {
  const m = s.mission;
  const v = m.vehicle;
  const flying = stageNow(s);
  s.stage = flying;
  passiveAcceleration(s, ballisticAt(flying, v, s, s.tS), m.air, passive);
  s.dynamicPressurePa = passive.dynamicPressurePa;
  let ax = passive.horizontalMS2;
  let az = passive.verticalMS2;

  if (s.backShellS !== null) ax += gustMS2(level, s.tS);
  const engines = flying === "powered" && s.fuelLeftMS > 0;
  let want = engines && input.thrust ? 1 : 0;
  // Auto-brake: the throttle the real descent's speed profile needs, unless ↑ asks for more.
  if (engines && level.autoBrake) {
    const upMS2 = -passive.verticalMS2 + (-poweredTargetSpeedMS(v.powered, s.altitudeKm) - s.verticalSpeedMS) / AUTO_BRAKE_RESPONSE_S;
    want = Math.max(want, Math.min(1, Math.max(0, upMS2 / v.maxThrustAccelMS2)));
  }
  s.throttle += (want - s.throttle) * Math.min(1, dtS / GAME_RULES.throttleResponseS);
  if (engines) {
    const up = s.throttle * v.maxThrustAccelMS2;
    const wantSideMS = input.side * GAME_RULES.steerSpeedMS;
    const sideMax = GAME_RULES.sideThrustMS2;
    const side = Math.max(-sideMax, Math.min(sideMax, (wantSideMS - s.horizontalSpeedMS) / GAME_RULES.steerResponseS));
    az += up;
    ax += side;
    s.fuelLeftMS = Math.max(0, s.fuelLeftMS - (up + Math.abs(side)) * dtS);
  }

  s.horizontalSpeedMS += ax * dtS;
  s.verticalSpeedMS += az * dtS;
  s.downrangeKm += (s.horizontalSpeedMS * dtS) / 1000;
  s.altitudeKm += (s.verticalSpeedMS * dtS) / 1000;
  s.tS += dtS;

  updateCamera(s);
  const crane = m.touchdown.skyCrane;
  let paying = false;
  if (crane) {
    if (flying === "powered" && s.skyCraneS === null && s.altitudeKm * 1000 <= crane.startM) s.skyCraneS = s.tS;
    paying = s.skyCraneS !== null && s.cordM < crane.cordM;
    if (s.skyCraneS !== null) s.cordM = Math.min(crane.cordM, ((s.tS - s.skyCraneS) / SKY_CRANE_LOWERING_S) * crane.cordM);
  }

  if (wheelsM(s) <= 0) {
    const descentMS = -s.verticalSpeedMS + (paying && crane ? crane.cordM / SKY_CRANE_LOWERING_S : 0);
    const driftMS = Math.abs(s.horizontalSpeedMS);
    s.touchdown = { tS: s.tS, downrangeKm: s.downrangeKm, descentMS, driftMS };
    const soft = s.backShellS !== null && descentMS <= m.touchdown.safeDescentMS && driftMS <= m.touchdown.safeDriftMS;
    s.stage = soft ? "landed" : "crashed";
    s.throttle = 0;
    return;
  }
  if (s.tS > m.start.tS + MAX_FLIGHT_S) s.stage = "crashed";
}

/** Advances the descent by dtS (any size; it steps the model in its own 0.02 s steps). */
export function stepPilot(s: PilotState, input: PilotInput, level: Level, dtS: number): void {
  let left = dtS;
  while (left > 1e-9 && !isOver(s)) {
    const dt = Math.min(DESCENT_STEP_S, left);
    step(s, input, level, dt);
    left -= dt;
  }
}

export interface PilotScore {
  landed: boolean;
  stars: 0 | 1 | 2 | 3;
  points: number;
  /** Ground distance from the landing spot. */
  missM: number | null;
  fuelShareLeft: number;
  parts: { landing: number; accuracy: number; softness: number; fuel: number; timing: number };
}

/** Points and stars for a finished descent (game rules). */
export function scorePilot(s: PilotState, level: Level): PilotScore {
  const td = s.touchdown;
  const fuelShareLeft = s.fuelBudgetMS > 0 ? s.fuelLeftMS / s.fuelBudgetMS : 0;
  const missM = td ? Math.abs(td.downrangeKm) * 1000 : null;
  if (s.stage !== "landed" || !td || missM === null) {
    return { landed: false, stars: 0, points: 0, missM, fuelShareLeft, parts: { landing: 0, accuracy: 0, softness: 0, fuel: 0, timing: 0 } };
  }
  const parts = {
    landing: 500,
    accuracy: Math.round(400 * Math.max(0, 1 - missM / 1000)),
    softness: Math.round(200 * Math.max(0, 1 - td.descentMS / s.mission.touchdown.safeDescentMS)),
    fuel: Math.round(300 * fuelShareLeft),
    timing: timingPoints(s),
  };
  const onSpot = missM <= level.spotRadiusM;
  const clean = td.descentMS <= s.mission.touchdown.threeStarDescentMS && fuelShareLeft >= GAME_RULES.threeStarFuelShare;
  return {
    landed: true,
    stars: onSpot && clean ? 3 : onSpot ? 2 : 1,
    points: parts.landing + parts.accuracy + parts.softness + parts.fuel + parts.timing,
    missM,
    fuelShareLeft,
    parts,
  };
}

/** Points for timing the three staging steps (game rule): 100 each when perfect, 50 when good. */
function timingPoints(s: PilotState): number {
  let points = 0;
  for (const g of Object.values(s.grades)) {
    if (g?.grade === "perfect") points += TIMING_POINTS.perfect;
    else if (g?.grade === "good") points += TIMING_POINTS.good;
  }
  return points;
}
