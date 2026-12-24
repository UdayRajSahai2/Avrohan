// A simple descent model for the M5 game: what would happen if the parachute opened,
// the heat shield dropped or the engines started at other times than they really did.
// Pure: decisions in, a descent out. No DOM, no three.js, no clock.
//
// A point mass in one vertical plane over flat ground, from the end of guided entry
// to touchdown: gravity, drag through an exponential atmosphere, and engine thrust.
// No lift, no wind, no attitude, no 6-DOF dynamics (ADR 0001). Its drag numbers are
// fitted so that the real decision times reproduce the reconstructed flight; they are
// not the vehicle's real aerodynamic properties. Everything it produces is a model,
// and the page must say so. See docs/known-limits.md.

/** Position and velocity in the plane of the approach. */
export interface DescentState {
  /** Seconds after entry interface (E+), spacecraft time. */
  tS: number;
  /** Ground distance along the approach, measured from the landing target: negative before it. */
  downrangeKm: number;
  /** Height of the descent vehicle above the ground (flat ground at the target's height). */
  altitudeKm: number;
  /** Along the approach, positive towards and past the target. */
  horizontalSpeedMS: number;
  /** Positive up. */
  verticalSpeedMS: number;
}

/** Which hardware is flying, which sets the drag. */
export type DescentStage = "aeroshell" | "parachute" | "parachute-no-heat-shield" | "free-fall" | "powered" | "sky-crane" | "landed";

/**
 * When the visitor acts, in seconds after entry; null for never. They must come in this
 * order: parachute, then heat shield, then back shell (which also starts the engines).
 */
export interface DescentDecisions {
  parachuteS: number | null;
  heatShieldS: number | null;
  backShellS: number | null;
  /**
   * Where to land, as a ground distance along the approach from the landing target; null
   * when the vehicle doesn't know where it is, so the engines only stop the drift.
   */
  targetDownrangeKm: number | null;
}

/**
 * Perseverance's real decisions: Table 7 "Parachute deploy" E+240.73 s, "Heatshield sep."
 * E+263.61 s and "Free fall" (back shell separation) E+357.66 s (Way et al. 2022, seconds
 * after TZERO minus 540 s), aiming for the landing site.
 */
export const PERSEVERANCE_REAL_DECISIONS: DescentDecisions = {
  parachuteS: 240.73,
  heatShieldS: 263.61,
  backShellS: 357.66,
  targetDownrangeKm: 0,
};

/**
 * Speeds and heights the powered descent aims for, from the reconstructed waypoints
 * (constant-velocity phase, constant deceleration, rover deploy). The guidance flies a
 * speed that falls with height, with even deceleration between waypoints.
 */
export interface PoweredProfile {
  /** Even deceleration from engine start down to the constant-velocity phase. */
  approachDecelMS2: number;
  constantVelocityAltitudeKm: number;
  constantVelocitySpeedMS: number;
  brakingAltitudeKm: number;
  /** Height and speed at which the sky crane (or a lander's last phase) holds a steady descent. */
  finalAltitudeKm: number;
  finalSpeedMS: number;
}

export interface DescentVehicle {
  /** Mass over drag area (m / (Cd × A)), in kg/m², per stage. Fitted, not measured. */
  ballisticKgM2: Record<"aeroshell" | "parachute" | "parachuteNoHeatShield" | "freeFall", number>;
  /** How long the parachute takes from deploy to full drag. */
  parachuteInflationS: number;
  /** From back shell separation to the engines' powered approach. */
  engineDelayS: number;
  /** Most the engines can accelerate the vehicle; not from a source (see the constant). */
  maxThrustAccelMS2: number;
  /** Fastest sideways flight towards the target under power; chosen, not from a source. */
  maxDivertSpeedMS: number;
  powered: PoweredProfile;
  /** Sky crane cord length: touchdown when the descent stage is this high. 0 for a lander. */
  touchdownAltitudeKm: number;
}

export interface Atmosphere {
  surfaceGravityMS2: number;
  surfaceDensityKgM3: number;
  scaleHeightKm: number;
  /** Steady wind along the approach, positive towards the target, at every height. */
  windMS: number;
}

/**
 * NASA Mars Fact Sheet (NSSDCA, D. R. Williams, last updated 19 May 2025):
 * "Surface gravity (mean)" 3.73 m/s², "Surface density: ~0.016 +/- 0.006 kg/m3",
 * "Scale height: 11.0 km". The density at Jezero on landing day differs; the fitted
 * ballistic coefficients absorb that.
 */
export const MARS_ATMOSPHERE: Atmosphere = {
  surfaceGravityMS2: 3.73,
  surfaceDensityKgM3: 0.016,
  scaleHeightKm: 11.0,
  windMS: 0,
};

/**
 * Mars on Perseverance's landing day, as far as the model knows it: the fact sheet's
 * atmosphere and one steady 15 m/s tailwind, fitted to the drift under the parachute in
 * Table 7 (about 12 m/s over the ground near back shell separation). Not a measured wind.
 */
export const PERSEVERANCE_AIR: Atmosphere = { ...MARS_ATMOSPHERE, windMS: 15 };

/**
 * Perseverance. Sourced: inflation time (Table 7 "Parachute deploy" E+240.73 s to "Peak
 * inflation" E+242.40 s), engine delay ("Free fall" E+357.66 s to "Powered approach"
 * E+359.92 s), the powered waypoints (Table 7 "Constant velocity" 254 m at 32.4 m/s,
 * "Constant decel." 118.6 m, "Deploy rover" 19.8 m; touchdown −0.77 m/s, Fig. 1), all
 * Way et al. 2022, and the 7.6 m cords (press kit p. 23).
 * Derived from Table 7: the approach deceleration (84.8 m/s at 1,973 m to 32.4 m/s at
 * 254 m) and the free-fall drag (81.1 to 84.8 m/s over those 2.26 s, about 81° below
 * level). Fitted to Table 7 with a grid search over heights, speeds and ground distances
 * from E+223.73 s to E+357.66 s: the aeroshell's and parachute's drag, the wind and the
 * start angle. Not sourced: maxThrustAccelMS2 and maxDivertSpeedMS, set so the real flight
 * is inside them (its engines peak at about 12.7 m/s², briefly, as braking ends).
 */
export const PERSEVERANCE_DESCENT: DescentVehicle = {
  ballisticKgM2: { aeroshell: 130, parachute: 10.5, parachuteNoHeatShield: 9.5, freeFall: 22 },
  parachuteInflationS: 1.67,
  engineDelayS: 2.26,
  maxThrustAccelMS2: 16,
  maxDivertSpeedMS: 30,
  powered: {
    approachDecelMS2: 1.79,
    constantVelocityAltitudeKm: 0.254,
    constantVelocitySpeedMS: 32,
    brakingAltitudeKm: 0.1186,
    finalAltitudeKm: 0.0198,
    finalSpeedMS: 0.77,
  },
  touchdownAltitudeKm: 0.0076,
};

/**
 * Perseverance at the start of the model: Table 7 "SUFR" (E+223.73 s, 13.797 km AGL,
 * 488.0 m/s planet-relative), 17.36 km before the landing site along the ground (from the
 * table's latitude and longitude). The flight path angle there is not in the table; it is
 * fitted with the drag (-7.75°).
 */
export const PERSEVERANCE_START: DescentState = startState(223.73, -17.36, 13.79643, 488.0, -7.75);

/**
 * Curiosity (Way et al. 2013, times after TZERO minus 540 s). Real decisions: parachute
 * deploy E+259.125 s (p. 8), heat shield jettison E+278.875 s (p. 9 and Table 1, p. 16),
 * back shell separation E+375.92 s (p. 11).
 */
export const CURIOSITY_REAL_DECISIONS: DescentDecisions = {
  parachuteS: 259.125,
  heatShieldS: 278.875,
  backShellS: 375.92,
  targetDownrangeKm: 0,
};

/**
 * Curiosity, fitted the same way as Perseverance, with no wind, to Way et al. 2013: at
 * parachute deploy 406.349 m/s (p. 8), flight path angle −22.47° and 493.67 Pa (Table 1),
 * 4.964 km before the target (p. 8); 74.97 Pa at heat shield jettison (Table 1); 8.355 km
 * above the ground 0.741 km past the target at E+297.125 s (p. 10); 1,674 m (Table 1) and
 * 78.886 m/s (p. 8) at back shell separation, 2.089 km past the target (p. 11). The model is
 * about 10 % low on the parachute's dynamic pressure and within a few per cent elsewhere.
 * Sourced powered waypoints (Table 1, p. 16): constant velocity from 248 m at 32 m/s (p. 11),
 * constant deceleration from 142.7 m, rover separation at 21.5 m and 0.77 m/s. The approach
 * deceleration is derived from them (78.886 m/s at 1,674 m to 32 m/s at 248 m). Taken from
 * Perseverance, whose descent stage, back shell and heat shield "build upon" Curiosity's
 * (Mars 2020 press kit p. 29): the parachute's inflation time, the engine delay, the cord
 * length and the engine limits.
 */
export const CURIOSITY_DESCENT: DescentVehicle = {
  ...PERSEVERANCE_DESCENT,
  ballisticKgM2: { aeroshell: 136.7, parachute: 10.95, parachuteNoHeatShield: 9.91, freeFall: 22 },
  powered: {
    approachDecelMS2: 1.82,
    constantVelocityAltitudeKm: 0.248,
    constantVelocitySpeedMS: 32,
    brakingAltitudeKm: 0.1427,
    finalAltitudeKm: 0.0215,
    finalSpeedMS: 0.77,
  },
};

/**
 * Curiosity at the start of the model: SUFR start, E+239.875 s, 12.817 km before the
 * target (Way et al. 2013, p. 7). Height, speed and angle there are not in the paper: they
 * are fitted (14.78 km, 450.1 m/s, −12.88°). Ground distances count from the landing site,
 * which the model's drift with the real decisions reaches 2.01 km past the target (the
 * real site was 2.385 km from it, p. 12).
 */
export const CURIOSITY_START: DescentState = startState(239.875, -14.829, 14.78, 450.1, -12.88);

/**
 * InSight (Maddock et al. 2020, Table 3, p. 5, reconstructed): parachute E+208.4 s, lander
 * separation E+303.9 s. Its heat shield time is published only as planned, 15 s after the
 * parachute (Korzun et al. 2020, Fig. 1), so E+223.4 s.
 */
export const INSIGHT_REAL_DECISIONS: DescentDecisions = {
  parachuteS: 208.4,
  heatShieldS: 223.4,
  backShellS: 303.9,
  targetDownrangeKm: 0,
};

/**
 * InSight, a lander on legs (touchdown at the ground). Fitted, with no wind, to three
 * values only: 8.5 km up at parachute deploy (Maddock et al. 2020, Table 3) at 511.3 Pa
 * (Karlgaard et al. 2020, p. 14), and 1,257 m at lander separation (Table 3), so other
 * drag numbers would fit as well. Planned, not reconstructed: the engines fire 0.5 s after
 * separation, and the last stretch is a constant 8 kph, 2.2 m/s (JPL milestones), from
 * 42 m (illustrative, as in the mission file). The approach deceleration is fitted so that
 * touchdown comes 44.2 s after separation (Table 3). Not sourced: the engine limits, and
 * the parachute's inflation time (Perseverance's).
 */
export const INSIGHT_DESCENT: DescentVehicle = {
  ballisticKgM2: { aeroshell: 71.1, parachute: 9.11, parachuteNoHeatShield: 8.25, freeFall: 22 },
  parachuteInflationS: 1.67,
  engineDelayS: 0.5,
  maxThrustAccelMS2: 10,
  maxDivertSpeedMS: 20,
  powered: {
    approachDecelMS2: 3.5,
    constantVelocityAltitudeKm: 0.042,
    constantVelocitySpeedMS: 2.2,
    brakingAltitudeKm: 0.042,
    finalAltitudeKm: 0.001,
    finalSpeedMS: 2.2,
  },
  touchdownAltitudeKm: 0,
};

/**
 * InSight at the start of the model: 20 s before the real parachute, a moment chosen for
 * the game. Height, speed and angle are fitted (11 km, 532.5 m/s, −12.25°). Our sources give
 * no ground distances, so the start is placed where the real decisions land on the site.
 */
export const INSIGHT_START: DescentState = startState(188.4, -13.199, 11, 532.47, -12.249);

/** A state from speed and flight path angle (negative = descending). */
export function startState(tS: number, downrangeKm: number, altitudeKm: number, speedMS: number, flightPathDeg: number): DescentState {
  const a = (flightPathDeg * Math.PI) / 180;
  return { tS, downrangeKm, altitudeKm, horizontalSpeedMS: speedMS * Math.cos(a), verticalSpeedMS: speedMS * Math.sin(a) };
}

export interface DescentSample extends DescentState {
  stage: DescentStage;
  speedMS: number;
  /** ½ρv²: what loads the parachute. */
  dynamicPressurePa: number;
}

/** The moment the parachute opened, for judging whether it would have survived. */
export interface ParachuteDeploy {
  tS: number;
  altitudeKm: number;
  speedMS: number;
  dynamicPressurePa: number;
}

export interface DescentResult {
  /** Every 0.1 s from the start, then the moment of touchdown (or the time limit). */
  samples: DescentSample[];
  parachute: ParachuteDeploy | null;
  /** When the vehicle reached the ground, and how hard; null if it never did. */
  touchdown: { tS: number; downrangeKm: number; verticalSpeedMS: number; horizontalSpeedMS: number; stage: DescentStage } | null;
  /** Speed change the engines delivered: a stand-in for the fuel used. */
  engineDeltaVMS: number;
}

export const DESCENT_STEP_S = 0.02;
const STEP_S = DESCENT_STEP_S;
const SAMPLE_EVERY_S = 0.1;
const MAX_DURATION_S = 900;
/** How quickly the engines correct the speed towards the profile. */
const SPEED_RESPONSE_S = 0.3;
/** How quickly the sideways speed aims at the target. */
const DIVERT_RESPONSE_S = 4;
/** The sky crane starts only once the descent has slowed to within this factor of its final speed. */
const CRANE_SPEED_FACTOR = 2;

/** Acceleration from gravity and drag, and the air's dynamic pressure (½ρv² of the air speed). */
export interface PassiveAcceleration {
  horizontalMS2: number;
  verticalMS2: number;
  dynamicPressurePa: number;
}

/** Gravity and drag on a state, written into `out` so a stepping loop allocates nothing. */
export function passiveAcceleration(s: DescentState, ballisticKgM2: number, atmosphere: Atmosphere, out: PassiveAcceleration): PassiveAcceleration {
  const airX = s.horizontalSpeedMS - atmosphere.windMS;
  const airSpeedMS = Math.hypot(airX, s.verticalSpeedMS);
  out.dynamicPressurePa = 0.5 * densityKgM3(atmosphere, s.altitudeKm) * airSpeedMS ** 2;
  const dragPerSpeed = out.dynamicPressurePa / ballisticKgM2 / Math.max(airSpeedMS, 1e-9);
  out.horizontalMS2 = -dragPerSpeed * airX;
  out.verticalMS2 = -atmosphere.surfaceGravityMS2 - dragPerSpeed * s.verticalSpeedMS;
  return out;
}

/** Air density at a height, from the exponential atmosphere. */
export function densityKgM3(atmosphere: Atmosphere, altitudeKm: number): number {
  return atmosphere.surfaceDensityKgM3 * Math.exp(-altitudeKm / atmosphere.scaleHeightKm);
}

/** The descent speed the powered guidance aims for at a height (positive = down). */
export function poweredTargetSpeedMS(profile: PoweredProfile, altitudeKm: number): number {
  const h = altitudeKm * 1000;
  const cvH = profile.constantVelocityAltitudeKm * 1000;
  const brakeH = profile.brakingAltitudeKm * 1000;
  const finalH = profile.finalAltitudeKm * 1000;
  if (h > cvH) return Math.sqrt(profile.constantVelocitySpeedMS ** 2 + 2 * profile.approachDecelMS2 * (h - cvH));
  if (h > brakeH) return profile.constantVelocitySpeedMS;
  if (h > finalH) {
    const brakeDecel = (profile.constantVelocitySpeedMS ** 2 - profile.finalSpeedMS ** 2) / (2 * (brakeH - finalH));
    return Math.sqrt(profile.finalSpeedMS ** 2 + 2 * brakeDecel * (h - finalH));
  }
  return profile.finalSpeedMS;
}

function checkOrder(d: DescentDecisions): void {
  const times = [d.parachuteS, d.heatShieldS, d.backShellS];
  times.forEach((t, i) => {
    const prev = times[i - 1];
    if (t === null || prev === undefined) return;
    if (prev === null || t < prev) throw new RangeError("Decisions must come in order: parachute, heat shield, back shell");
  });
}

function stageAt(d: DescentDecisions, v: DescentVehicle, tS: number, craneStarted: boolean): DescentStage {
  if (d.backShellS !== null && tS >= d.backShellS) {
    if (tS < d.backShellS + v.engineDelayS) return "free-fall";
    return craneStarted ? "sky-crane" : "powered";
  }
  if (d.heatShieldS !== null && tS >= d.heatShieldS) return "parachute-no-heat-shield";
  if (d.parachuteS !== null && tS >= d.parachuteS) return "parachute";
  return "aeroshell";
}

/** Mass over drag area at a moment; during inflation it eases from the aeroshell's to the parachute's. */
export function ballisticAt(stage: DescentStage, v: DescentVehicle, d: Pick<DescentDecisions, "parachuteS">, tS: number): number {
  const b = v.ballisticKgM2;
  if (stage === "parachute" && d.parachuteS !== null) {
    const f = Math.min(1, (tS - d.parachuteS) / v.parachuteInflationS);
    // Drag areas add, so ease 1/β, not β.
    return 1 / (1 / b.aeroshell + f * (1 / b.parachute - 1 / b.aeroshell));
  }
  if (stage === "aeroshell") return b.aeroshell;
  if (stage === "parachute") return b.parachute;
  if (stage === "parachute-no-heat-shield") return b.parachuteNoHeatShield;
  return b.freeFall;
}

/** Engine acceleration (horizontal, vertical) the guidance asks for, before the limit. */
function thrustDemand(s: DescentState, v: DescentVehicle, gMS2: number, targetDownrangeKm: number | null): [number, number] {
  const wantDown = poweredTargetSpeedMS(v.powered, s.altitudeKm);
  const vertical = gMS2 + (-wantDown - s.verticalSpeedMS) / SPEED_RESPONSE_S;
  // Steer towards the target until the constant-velocity phase, then come straight down,
  // as the real flight did: a vehicle that can't reach the target lands short of it.
  const offM = targetDownrangeKm === null ? 0 : (targetDownrangeKm - s.downrangeKm) * 1000;
  const steering = targetDownrangeKm !== null && s.altitudeKm > v.powered.constantVelocityAltitudeKm;
  const wantSide = steering ? Math.max(-v.maxDivertSpeedMS, Math.min(v.maxDivertSpeedMS, offM / DIVERT_RESPONSE_S)) : 0;
  const horizontal = (wantSide - s.horizontalSpeedMS) / SPEED_RESPONSE_S;
  return [horizontal, vertical];
}

/** Engines push only up, and no harder than their limit; height control comes first. */
function limitThrust([horizontal, vertical]: [number, number], maxMS2: number): [number, number] {
  const up = Math.max(0, Math.min(maxMS2, vertical));
  const sideMax = Math.sqrt(Math.max(0, maxMS2 ** 2 - up ** 2));
  return [Math.max(-sideMax, Math.min(sideMax, horizontal)), up];
}

/**
 * Flies the descent from `start` with the visitor's decisions, until touchdown or
 * `MAX_DURATION_S`. Deterministic: the same inputs give the same descent.
 */
export function simulateDescent(
  start: DescentState,
  decisions: DescentDecisions,
  vehicle: DescentVehicle = PERSEVERANCE_DESCENT,
  atmosphere: Atmosphere = PERSEVERANCE_AIR,
): DescentResult {
  checkOrder(decisions);
  const g = atmosphere.surfaceGravityMS2;
  const s: DescentState = { ...start };
  const samples: DescentSample[] = [];
  let parachute: ParachuteDeploy | null = null;
  let engineDeltaVMS = 0;
  let craneStarted = false;
  let sampleCount = 0;
  const endS = start.tS + MAX_DURATION_S;
  const passive: PassiveAcceleration = { horizontalMS2: 0, verticalMS2: 0, dynamicPressurePa: 0 };

  for (let step = 0; s.tS <= endS; step++) {
    const stage = stageAt(decisions, vehicle, s.tS, craneStarted);
    const speedMS = Math.hypot(s.horizontalSpeedMS, s.verticalSpeedMS);
    const { dynamicPressurePa } = passiveAcceleration(s, ballisticAt(stage, vehicle, decisions, s.tS), atmosphere, passive);
    if (parachute === null && stage === "parachute") {
      parachute = { tS: s.tS, altitudeKm: s.altitudeKm, speedMS, dynamicPressurePa };
    }
    if (s.tS >= start.tS + sampleCount * SAMPLE_EVERY_S - 1e-9) {
      samples.push({ ...s, stage, speedMS, dynamicPressurePa });
      sampleCount++;
    }
    // A sky crane sets the rover down while the stage is still a cord's length up.
    if (s.altitudeKm <= (craneStarted ? vehicle.touchdownAltitudeKm : 0)) {
      const touchdown = { tS: s.tS, downrangeKm: s.downrangeKm, verticalSpeedMS: s.verticalSpeedMS, horizontalSpeedMS: s.horizontalSpeedMS, stage };
      samples.push({ ...s, stage: "landed", speedMS, dynamicPressurePa });
      return { samples, parachute, touchdown, engineDeltaVMS };
    }

    let ax = passive.horizontalMS2;
    let az = passive.verticalMS2;
    if (stage === "powered" || stage === "sky-crane") {
      const [tx, tz] = limitThrust(thrustDemand(s, vehicle, g, decisions.targetDownrangeKm), vehicle.maxThrustAccelMS2);
      ax += tx;
      az += tz;
      engineDeltaVMS += Math.hypot(tx, tz) * STEP_S;
      const slowEnough = -s.verticalSpeedMS <= CRANE_SPEED_FACTOR * vehicle.powered.finalSpeedMS;
      if (s.altitudeKm <= vehicle.powered.finalAltitudeKm && slowEnough) craneStarted = true;
    }
    // Semi-implicit Euler: speed first, then position with the new speed.
    s.horizontalSpeedMS += ax * STEP_S;
    s.verticalSpeedMS += az * STEP_S;
    s.downrangeKm += (s.horizontalSpeedMS * STEP_S) / 1000;
    s.altitudeKm += (s.verticalSpeedMS * STEP_S) / 1000;
    s.tS = start.tS + (step + 1) * STEP_S;
  }
  return { samples, parachute, touchdown: null, engineDeltaVMS };
}
