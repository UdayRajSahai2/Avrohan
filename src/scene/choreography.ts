// What the hardware is doing at a moment of the replay: which parts are attached,
// separating or gone, how far the sky crane cords have paid out, and where the
// camera sits. Pure: time in, pose out.
//
// Sourced: the event times (mission file), the 21.5 m parachute and the 7.6 m cords
// (press kit p. 21 and p. 23). Stylised: how fast separated parts drift away, how
// long inflation and lowering take, and the camera. See docs/known-limits.md.

/**
 * How the last stage lands: a descent stage lowering a rover on cords and flying off
 * (Curiosity, Perseverance), or a lander touching down on its own legs (InSight).
 */
export type LandingKind = "skycrane" | "lander";

/** Event times in seconds after entry; null if the mission has no such event. */
export interface EdlTimes {
  peakHeatS: number | null;
  chuteS: number | null;
  heatShieldSepS: number | null;
  backshellSepS: number | null;
  skycraneS: number | null;
  touchdownS: number | null;
}

export interface VehiclePose {
  /** 0 to 1: heating glow on the heat shield. */
  heatGlow: number;
  /** Heat shield: still shown, and how far it has fallen below its attached place. */
  heatShieldShown: boolean;
  heatShieldDropM: number;
  /** 0 = stowed, 1 = fully inflated. */
  chuteOpen: number;
  /** Back shell (with the parachute): shown, and its drift from the powered descent vehicle. */
  backshellShown: boolean;
  backshellRiseM: number;
  backshellSideM: number;
  /** Rover and descent stage shown: once out of the back shell (inside it before). */
  poweredShown: boolean;
  /** 0 to 1: descent engine plumes. */
  engines: number;
  /**
   * 0: the stack points along its direction of travel (heat shield first, parachute
   * trailing); 1: upright, as in powered descent. Turns upright after back shell separation.
   */
  upright: number;
  /** How far the rover hangs below the descent stage. */
  cordM: number;
  cordsShown: boolean;
  /** Descent stage after the cords are cut: flying away. */
  stageRiseM: number;
  stageSideM: number;
  /** Chase camera: distance from the vehicle and the height it aims at, above the rover's wheels. */
  cameraDistanceM: number;
  cameraAimM: number;
}

/** Press kit p. 23: "lower the rover 25 feet (7.6 meters) below the descent stage". */
export const SKY_CRANE_CORD_M = 7.6;
/** Press kit p. 13: the rover is "about ... 2.2 meters tall". */
export const ROVER_HEIGHT_M = 2.2;
/** Gap between the rover's top and the descent stage when stowed together (stylised). */
export const STAGE_GAP_M = 0.1;

/** Height of a lander's engines above its footpads (stylised). */
export const LANDER_ENGINE_HEIGHT_M = 0.9;

// Engine dust: full below DUST_FULL_M of engine height, none above DUST_NONE_M (stylised).
const DUST_FULL_M = 12;
const DUST_NONE_M = 35;

// Stylised timings and drifts (not from a source).
const CHUTE_INFLATE_S = 2;
const HEAT_SHIELD_FALL_M_S2 = 3;
const HEAT_SHIELD_SHOWN_S = 14;
const BACKSHELL_RISE_M_S2 = 3;
const BACKSHELL_SIDE_M_S = 4;
const BACKSHELL_SHOWN_S = 18;
const ENGINE_START_DELAY_S = 1;
const LOWERING_S = 6;
const STAGE_FLYAWAY_SHOWN_S = 30;
const CAMERA_BLEND_S = 3;
const PEAK_HEAT_GLOW_WIDTH_S = 45;
const TURN_UPRIGHT_S = 4;

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** Seconds since an event, or null if it hasn't happened (or doesn't exist). */
const since = (tS: number, eventS: number | null) => (eventS !== null && tS >= eventS ? tS - eventS : null);

interface Shot {
  distanceM: number;
  aimM: number;
}
const SHOT_AEROSHELL: Shot = { distanceM: 24, aimM: 0.5 };
const SHOT_PARACHUTE: Shot = { distanceM: 95, aimM: 26 };
const SHOT_POWERED: Shot = { distanceM: 18, aimM: 2.5 };
const SHOT_SKYCRANE: Shot = { distanceM: 26, aimM: 6 };
const SHOT_LANDED: Shot = { distanceM: 20, aimM: 1.5 };
// A lander is smaller and has no cords to frame.
const SHOT_LANDER_POWERED: Shot = { distanceM: 12, aimM: 1 };
const SHOT_LANDER_LANDED: Shot = { distanceM: 11, aimM: 0.8 };

function cameraShot(times: EdlTimes, tS: number, kind: LandingKind): Shot {
  const lander = kind === "lander";
  const cuts: [number | null, Shot][] = [
    [times.chuteS, SHOT_PARACHUTE],
    [times.backshellSepS, lander ? SHOT_LANDER_POWERED : SHOT_POWERED],
    [lander ? null : times.skycraneS, SHOT_SKYCRANE],
    [times.touchdownS, lander ? SHOT_LANDER_LANDED : SHOT_LANDED],
  ];
  let shot = SHOT_AEROSHELL;
  for (const [eventS, next] of cuts) {
    const dt = since(tS, eventS);
    if (dt === null) continue;
    const f = smooth(dt / CAMERA_BLEND_S);
    shot = {
      distanceM: shot.distanceM + (next.distanceM - shot.distanceM) * f,
      aimM: shot.aimM + (next.aimM - shot.aimM) * f,
    };
  }
  return shot;
}

/**
 * 0 to 1: how much dust the engines raise, from their height above the ground: the wheels
 * or footpads at `altitudeM`, plus the rover, the cords and any climb for a sky crane.
 */
export function dustAt(pose: VehiclePose, altitudeM: number, kind: LandingKind = "skycrane"): number {
  const enginesAboveGroundM =
    kind === "lander" ? altitudeM + LANDER_ENGINE_HEIGHT_M : altitudeM + ROVER_HEIGHT_M + STAGE_GAP_M + pose.cordM + pose.stageRiseM;
  return pose.engines * (1 - smooth((enginesAboveGroundM - DUST_FULL_M) / (DUST_NONE_M - DUST_FULL_M)));
}

export function vehiclePoseAt(times: EdlTimes, tS: number, kind: LandingKind = "skycrane"): VehiclePose {
  const lander = kind === "lander";
  const afterChute = since(tS, times.chuteS);
  const afterHeatShield = since(tS, times.heatShieldSepS);
  const afterBackshell = since(tS, times.backshellSepS);
  const afterSkycrane = since(tS, times.skycraneS);
  const afterTouchdown = since(tS, times.touchdownS);

  const heatGlow =
    times.peakHeatS === null || afterHeatShield !== null || afterChute !== null
      ? 0
      : Math.exp(-(((tS - times.peakHeatS) / PEAK_HEAT_GLOW_WIDTH_S) ** 2));

  // A sky crane's engines keep firing as it flies away; a lander shuts its engines off on touchdown.
  const enginesOffAfterTouchdown =
    afterTouchdown === null ? 1 : lander ? 1 - smooth(afterTouchdown / 0.5) : 1 - smooth((afterTouchdown - STAGE_FLYAWAY_SHOWN_S + 5) / 5);
  const engines = afterBackshell === null ? 0 : smooth((afterBackshell - ENGINE_START_DELAY_S) / 1) * enginesOffAfterTouchdown;

  const cordM =
    lander || afterSkycrane === null ? 0 : afterTouchdown !== null ? SKY_CRANE_CORD_M : SKY_CRANE_CORD_M * smooth(afterSkycrane / LOWERING_S);

  const shot = cameraShot(times, tS, kind);
  return {
    heatGlow,
    heatShieldShown: afterHeatShield === null || afterHeatShield < HEAT_SHIELD_SHOWN_S,
    heatShieldDropM: afterHeatShield === null ? 0 : 0.5 * HEAT_SHIELD_FALL_M_S2 * afterHeatShield ** 2,
    chuteOpen: afterChute === null ? 0 : smooth(afterChute / CHUTE_INFLATE_S),
    backshellShown: afterBackshell === null || afterBackshell < BACKSHELL_SHOWN_S,
    backshellRiseM: afterBackshell === null ? 0 : 0.5 * BACKSHELL_RISE_M_S2 * afterBackshell ** 2,
    backshellSideM: afterBackshell === null ? 0 : BACKSHELL_SIDE_M_S * afterBackshell,
    poweredShown: afterBackshell !== null || times.backshellSepS === null,
    engines,
    upright: afterBackshell === null ? 0 : smooth(afterBackshell / TURN_UPRIGHT_S),
    cordM,
    cordsShown: !lander && afterSkycrane !== null && afterTouchdown === null,
    stageRiseM: lander || afterTouchdown === null ? 0 : 2 * afterTouchdown + 0.5 * afterTouchdown ** 2,
    stageSideM: lander || afterTouchdown === null ? 0 : 0.8 * afterTouchdown ** 2,
    cameraDistanceM: shot.distanceM,
    cameraAimM: shot.aimM,
  };
}
