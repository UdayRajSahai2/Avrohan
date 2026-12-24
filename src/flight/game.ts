// The M5 game's rules: the two rounds, the order of the visitor's actions, when the
// landing camera can fix the vehicle's position, and the scorecard's numbers.
// Pure: decisions in, a flown descent out. No DOM, no three.js, no clock.
//
// Sourced rules (Mars 2020 landing press kit): dropping the heat shield reveals the radar
// and cameras (p. 21); the Lander Vision System works "between about ... 4.2 to 2.2
// kilometers, above the ground" and "uses an initial 5 seconds" for its first position;
// the landing spot is picked "around the same time the rover separates from the back
// shell"; Terrain-Relative Navigation "can change the rover's touchdown point by up to
// 2,000 feet (600 meters)" (all p. 22). Everything else is the descent model's.

import {
  PERSEVERANCE_REAL_DECISIONS,
  PERSEVERANCE_START,
  simulateDescent,
  type DescentDecisions,
  type DescentResult,
  type DescentSample,
  type DescentStage,
} from "./descent";

/** Round 1: commands sent from Earth. Round 2: decisions made on board, as the spacecraft did. */
export type Round = "from-earth" | "on-board";
export type Action = "parachute" | "heat-shield" | "back-shell";

/** The visitor's actions so far, in seconds after entry at Mars (as the visitor saw it). */
export interface Plan {
  parachuteS: number | null;
  heatShieldS: number | null;
  backShellS: number | null;
}

export const NO_ACTIONS: Plan = { parachuteS: null, heatShieldS: null, backShellS: null };

/** The press kit's Lander Vision System numbers (p. 22). */
export const LANDING_CAMERA = { topKm: 4.2, bottomKm: 2.2, firstFixS: 5, divertKm: 0.6 } as const;

/** What can be done next, in the order the hardware allows; null when all is done. */
export function nextAction(plan: Plan): Action | null {
  if (plan.parachuteS === null) return "parachute";
  if (plan.heatShieldS === null) return "heat-shield";
  if (plan.backShellS === null) return "back-shell";
  return null;
}

/** The plan with the next action taken at tS. */
export function withAction(plan: Plan, tS: number): Plan {
  const next = nextAction(plan);
  if (next === "parachute") return { ...plan, parachuteS: tS };
  if (next === "heat-shield") return { ...plan, heatShieldS: tS };
  if (next === "back-shell") return { ...plan, backShellS: tS };
  return plan;
}

/**
 * When a command seen and sent at Mars time `seenS` reaches the spacecraft: the picture
 * on Earth is one light time old, and the command takes another to travel back.
 */
export const commandArrivalS = (seenS: number, lightTimeS: number) => seenS + 2 * lightTimeS;

export interface Flight {
  round: Round;
  /** The actions as they took effect on the spacecraft. */
  decisions: DescentDecisions;
  result: DescentResult;
  /** When the landing camera had its first position, or null if it never did. */
  fixS: number | null;
  /** When the sky crane started lowering the rover, or null. */
  skyCraneS: number | null;
}

/** The time a descent first passes below a height, or null. */
function timeBelow(samples: readonly DescentSample[], altitudeKm: number): number | null {
  return samples.find((s) => s.altitudeKm <= altitudeKm)?.tS ?? null;
}

/**
 * When the landing camera gets its first position: once the heat shield is gone and the
 * vehicle is below the camera's top height, plus 5 s, while still above its bottom height
 * and before the back shell separates (when the landing spot is picked). Null if never.
 */
export function landingFixS(samples: readonly DescentSample[], heatShieldS: number | null, backShellS: number | null): number | null {
  if (heatShieldS === null) return null;
  const inRangeS = timeBelow(samples, LANDING_CAMERA.topKm);
  if (inRangeS === null) return null;
  const fixS = Math.max(heatShieldS, inRangeS) + LANDING_CAMERA.firstFixS;
  const bottomS = timeBelow(samples, LANDING_CAMERA.bottomKm);
  if (bottomS !== null && fixS > bottomS) return null;
  if (backShellS !== null && fixS > backShellS) return null;
  return fixS;
}

/**
 * Flies a round. From Earth, every command reaches the spacecraft two light times after
 * the moment the visitor saw. On board, the actions take effect at once; with a position
 * fix the engines steer to the landing site, as far as 600 m from where the vehicle would
 * otherwise come down, and without one they only stop the drift.
 */
export function flyRound(round: Round, plan: Plan, lightTimeS: number): Flight {
  const delayS = round === "from-earth" ? 2 * lightTimeS : 0;
  const at = (t: number | null) => (t === null ? null : t + delayS);
  const drifting: DescentDecisions = {
    parachuteS: at(plan.parachuteS),
    heatShieldS: at(plan.heatShieldS),
    backShellS: at(plan.backShellS),
    targetDownrangeKm: null,
  };
  const drift = simulateDescent(PERSEVERANCE_START, drifting);
  const fixS = landingFixS(drift.samples, drifting.heatShieldS, drifting.backShellS);
  const driftLandingKm = drift.touchdown?.downrangeKm ?? null;
  let decisions = drifting;
  let result = drift;
  if (fixS !== null && drifting.backShellS !== null && driftLandingKm !== null) {
    const reach = LANDING_CAMERA.divertKm;
    const targetDownrangeKm = Math.max(driftLandingKm - reach, Math.min(driftLandingKm + reach, 0));
    decisions = { ...drifting, targetDownrangeKm };
    result = simulateDescent(PERSEVERANCE_START, decisions);
  }
  const skyCraneS = result.samples.find((s) => s.stage === "sky-crane")?.tS ?? null;
  return { round, decisions, result, fixS, skyCraneS };
}

/** The model flown with Perseverance's real decisions, for the scorecard's comparison. */
export function realFlight(lightTimeS: number): Flight {
  const { parachuteS, heatShieldS, backShellS } = PERSEVERANCE_REAL_DECISIONS;
  return flyRound("on-board", { parachuteS, heatShieldS, backShellS }, lightTimeS);
}

/** The flight's state at tS, straight lines between samples (0.1 s apart); held at the ends. */
export function flightStateAt(flight: Flight, tS: number): DescentSample {
  const samples = flight.result.samples;
  const first = samples[0];
  if (!first) throw new Error("A flight has at least one sample");
  const i = Math.floor((tS - first.tS) / 0.1);
  const a = samples[Math.max(0, Math.min(i, samples.length - 1))] ?? first;
  const b = samples[Math.max(0, Math.min(i + 1, samples.length - 1))] ?? a;
  if (b === a || b.tS <= a.tS) return a;
  const f = Math.max(0, Math.min(1, (tS - a.tS) / (b.tS - a.tS)));
  const mix = (x: number, y: number) => x + (y - x) * f;
  return {
    tS,
    downrangeKm: mix(a.downrangeKm, b.downrangeKm),
    altitudeKm: mix(a.altitudeKm, b.altitudeKm),
    horizontalSpeedMS: mix(a.horizontalSpeedMS, b.horizontalSpeedMS),
    verticalSpeedMS: mix(a.verticalSpeedMS, b.verticalSpeedMS),
    speedMS: mix(a.speedMS, b.speedMS),
    dynamicPressurePa: mix(a.dynamicPressurePa, b.dynamicPressurePa),
    stage: a.stage,
  };
}

/** When the flight is over on screen: touchdown, or its last sample. */
export function flightEndS(flight: Flight): number {
  return flight.result.touchdown?.tS ?? flight.result.samples.at(-1)?.tS ?? PERSEVERANCE_START.tS;
}

export interface Score {
  /** True when the sky crane set the rover down; false when the vehicle hit the ground. */
  landed: boolean;
  touchdownS: number | null;
  /** Speed into the ground, m/s. */
  impactSpeedMS: number | null;
  /** What was flying when it reached the ground. */
  stageAtGround: DescentStage | null;
  /** Ground distance from the real landing site. */
  missKm: number | null;
  /** Engine speed change as a share of the model's real flight (1 = the same). */
  engineShare: number | null;
}

export function scoreFlight(flight: Flight, real: Flight): Score {
  const td = flight.result.touchdown;
  const realDv = real.result.engineDeltaVMS;
  return {
    landed: td?.stage === "sky-crane",
    touchdownS: td?.tS ?? null,
    impactSpeedMS: td ? Math.hypot(td.horizontalSpeedMS, td.verticalSpeedMS) : null,
    stageAtGround: td?.stage ?? null,
    missKm: td ? Math.abs(td.downrangeKm) : null,
    engineShare: realDv > 0 && flight.result.engineDeltaVMS > 0 ? flight.result.engineDeltaVMS / realDv : null,
  };
}
