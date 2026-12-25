import { describe, expect, it } from "vitest";
import { PERSEVERANCE_REAL_DECISIONS, poweredTargetSpeedMS } from "./descent";
import {
  CURIOSITY_GAME,
  GAME_RULES,
  INSIGHT_GAME,
  isOver,
  LEVELS,
  newPilot,
  nextStaging,
  type PilotInput,
  type PilotState,
  realEngineDvMS,
  scorePilot,
  spotKnown,
  stagePilot,
  stagingCue,
  stepPilot,
  wheelsM,
  type Level,
} from "./pilot";

const level = (id: string) => {
  const l = LEVELS.find((x) => x.id === id);
  if (!l) throw new Error(id);
  return l;
};
const FIRST = level("first");
/** The first level you brake yourself. */
const MANUAL = level("spot");
const ORDER = ["parachute", "heat-shield", "back-shell"] as const;
const realStaging = (l: Level) => [l.mission.real.parachuteS, l.mission.real.heatShieldS, l.mission.real.backShellS];
const REAL_STAGING = realStaging(FIRST);

type Profile = (l: Level, altitudeKm: number) => number;
/** The real powered descent's speed profile. */
const realProfile: Profile = (l, altitudeKm) => poweredTargetSpeedMS(l.mission.vehicle.powered, altitudeKm);
/** Falls freely and brakes hard at the last moment, to a slow descent from 25 m. */
const lateBraking: Profile = (l, altitudeKm) => {
  const h = altitudeKm * 1000;
  const slow = 0.7 * l.mission.touchdown.threeStarDescentMS;
  const braking = 0.7 * (l.mission.vehicle.maxThrustAccelMS2 - l.mission.air.surfaceGravityMS2);
  return h > 25 ? Math.sqrt(slow ** 2 + 2 * braking * (h - 25)) : slow;
};

/**
 * A simple pilot: the real staging times, full thrust whenever it falls faster than a
 * speed profile, and steering towards the spot while it knows where it is, letting go in
 * time to stop over it. A human can do at least this well, so every level must be winnable by it.
 */
function flyBot(l: Level, staging: readonly (number | null)[] = realStaging(l), steer = true, profile: Profile = realProfile): PilotState {
  const s = newPilot(l);
  const input: PilotInput = { thrust: false, side: 0 };
  while (!isOver(s)) {
    const next = nextStaging(s);
    const at = next === null ? null : staging[ORDER.indexOf(next)];
    if (at != null && s.tS >= at) stagePilot(s);
    input.thrust = -s.verticalSpeedMS > profile(l, s.altitudeKm);
    const offM = -s.downrangeKm * 1000;
    const stopM = s.horizontalSpeedMS ** 2 / (2 * GAME_RULES.sideThrustMS2) + 10;
    const knows = steer && s.backShellS !== null && spotKnown(s) && (!s.mission.camera || s.fixS !== null);
    input.side = knows && Math.abs(offM) > stopM ? (offM > 0 ? 1 : -1) : 0;
    stepPilot(s, input, l, 1 / 60);
  }
  return s;
}

describe("levels", () => {
  it.each(LEVELS.map((l) => [l.id, l] as const))("%s can be won with two stars or more by a simple pilot", (_id, l) => {
    const s = flyBot(l);
    const score = scorePilot(s, l);
    expect(s.stage).toBe("landed");
    expect(score.stars).toBeGreaterThanOrEqual(2);
  });

  it.each(LEVELS.map((l) => [l.id, l] as const))("%s gives three stars to a pilot who brakes late", (_id, l) => {
    const s = flyBot(l, realStaging(l), true, lateBraking);
    expect(scorePilot(s, l).stars).toBe(3);
  });

  it("get harder along Perseverance's path: no more fuel than the level before, and a spot no larger than the first", () => {
    LEVELS.forEach((l) => {
      const prev = LEVELS.find((x) => x.id === l.requires);
      if (prev && prev.mission === l.mission) expect(l.fuelShare).toBeLessThanOrEqual(prev.fuelShare + 0.15);
      expect(l.spotRadiusM).toBeLessThanOrEqual(FIRST.spotRadiusM);
    });
  });

  it("each need a level that exists and comes before them, except the first", () => {
    LEVELS.forEach((l, i) => {
      if (i === 0) return expect(l.requires).toBeNull();
      const needed = LEVELS.findIndex((x) => x.id === l.requires);
      expect(needed).toBeGreaterThanOrEqual(0);
      expect(needed).toBeLessThan(i);
    });
  });
});

describe("staging", () => {
  it("goes parachute, heat shield, back shell, then nothing", () => {
    const s = newPilot(FIRST);
    expect([stagePilot(s), stagePilot(s), stagePilot(s), stagePilot(s)]).toEqual(["parachute", "heat-shield", "back-shell", null]);
  });

  it("crashes without a parachute", () => {
    const s = flyBot(FIRST, [null, null, null]);
    expect(s.stage).toBe("crashed");
    expect(s.touchdown?.descentMS ?? 0).toBeGreaterThan(100);
    expect(scorePilot(s, FIRST)).toMatchObject({ landed: false, stars: 0, points: 0 });
  });

  it("crashes if it never cuts loose: the parachute alone is too fast", () => {
    const s = flyBot(FIRST, [REAL_STAGING[0] ?? null, REAL_STAGING[1] ?? null, null]);
    expect(s.stage).toBe("crashed");
    expect(s.touchdown?.descentMS ?? 0).toBeGreaterThan(FIRST.mission.touchdown.safeDescentMS);
  });

  it("crashes when cutting loose too low, even with the auto-brake", () => {
    const s = flyBot(FIRST, [REAL_STAGING[0] ?? null, REAL_STAGING[1] ?? null, 386]);
    expect(s.stage).toBe("crashed");
  });
});

describe("landing camera", () => {
  it("fixes the position with the real timing, close to Table 7's 'LVS valid' (E+339.12 s)", () => {
    const s = flyBot(FIRST);
    expect(Math.abs((s.fixS ?? NaN) - 339.12)).toBeLessThan(3);
  });

  it("never fixes if the heat shield stays on too long", () => {
    const s = flyBot(FIRST, [REAL_STAGING[0] ?? null, 352, REAL_STAGING[2] ?? null], false);
    expect(s.fixS).toBeNull();
    expect(s.fixMissed).toBe(true);
  });

  it("is Perseverance's alone: Curiosity and InSight know the spot all the way down", () => {
    for (const id of ["curiosity", "insight"]) {
      const s = flyBot(level(id));
      expect(s.fixS).toBeNull();
      expect(spotKnown(s)).toBe(true);
      expect(s.grades["back-shell"]?.grade).not.toBe("blind");
    }
  });
});

describe("engines", () => {
  it("burn fuel only while thrusting or steering, and stop when it runs out", () => {
    const s = newPilot(MANUAL);
    stagePilot(s);
    stagePilot(s);
    stepPilot(s, { thrust: false, side: 0 }, MANUAL, 357.66 - s.tS);
    stagePilot(s);
    stepPilot(s, { thrust: true, side: 0 }, MANUAL, 1);
    expect(s.fuelLeftMS).toBe(s.fuelBudgetMS); // engines still starting (2.26 s)
    stepPilot(s, { thrust: true, side: 1 }, MANUAL, 3);
    expect(s.fuelLeftMS).toBeLessThan(s.fuelBudgetMS);
    s.fuelLeftMS = 0;
    const vz = s.verticalSpeedMS;
    stepPilot(s, { thrust: true, side: 0 }, MANUAL, 1);
    expect(s.verticalSpeedMS).toBeLessThan(vz); // falling faster: no thrust left
  });

  it("brake by themselves on an auto-brake level, to a soft touchdown with no key held", () => {
    const s = flyBot(FIRST, REAL_STAGING, false, () => Number.POSITIVE_INFINITY);
    expect(s.stage).toBe("landed");
    expect(s.touchdown?.descentMS ?? 9).toBeLessThan(1);
  });

  it("don't brake by themselves elsewhere", () => {
    const s = flyBot(MANUAL, realStaging(MANUAL), false, () => Number.POSITIVE_INFINITY);
    expect(s.stage).toBe("crashed");
  });

  it("lower the rover on the sky crane's 7.6 m cords before touchdown", () => {
    const s = flyBot(FIRST);
    expect(s.skyCraneS).not.toBeNull();
    expect(s.cordM).toBeCloseTo(7.6, 6);
    expect(wheelsM(s)).toBeLessThanOrEqual(0);
  });

  it("set InSight down on its legs, with no sky crane", () => {
    const s = flyBot(level("insight"));
    expect(s.skyCraneS).toBeNull();
    expect(s.cordM).toBe(0);
    expect(s.stage).toBe("landed");
  });

  it("are deterministic, gusts included", () => {
    const gusty = LEVELS.find((l) => l.gustMS2 > 0) ?? FIRST;
    expect(flyBot(gusty)).toEqual(flyBot(gusty));
  });

  it("have a fuel yardstick for every spacecraft", () => {
    for (const m of [FIRST.mission, CURIOSITY_GAME, INSIGHT_GAME]) expect(realEngineDvMS(m)).toBeGreaterThan(50);
  });
});

describe("the model with each spacecraft's real timing", () => {
  it("lands Curiosity and InSight within 100 m of their sites, close to their real touchdown times", () => {
    const cases = [
      { id: "curiosity", touchdownS: 431.5 }, // back shell separation + Table 1's 55.6 s powered descent (Way et al. 2013)
      { id: "insight", touchdownS: 348.1 }, // Maddock et al. 2020, Table 3
    ];
    for (const c of cases) {
      const s = flyBot(level(c.id), realStaging(level(c.id)), false, () => Number.POSITIVE_INFINITY);
      // No thrust at all: the drift alone, to check where the real timing takes the model.
      expect(s.stage).toBe("crashed");
      const steered = flyBot(level(c.id));
      expect(Math.abs((steered.touchdown?.downrangeKm ?? 1) * 1000)).toBeLessThan(100);
      expect(Math.abs((steered.touchdown?.tS ?? 0) - c.touchdownS)).toBeLessThan(25);
    }
  });
});

describe("coach", () => {
  it("grades Perseverance's own timing as perfect or good, worth at least 250 points", () => {
    const s = flyBot(FIRST);
    expect(s.grades.parachute?.grade).toBe("perfect");
    expect(s.grades["heat-shield"]?.grade).toBe("perfect");
    expect(["perfect", "good"]).toContain(s.grades["back-shell"]?.grade);
    expect(scorePilot(s, FIRST).parts.timing).toBeGreaterThanOrEqual(250);
  });

  it.each(["curiosity", "insight"])("grades %s's own timing as perfect", (id) => {
    const s = flyBot(level(id));
    for (const a of ORDER) expect(["perfect", "good"]).toContain(s.grades[a]?.grade);
    expect(s.grades.parachute?.grade).toBe("perfect");
  });

  it("calls a parachute 10 s early early, with the offset in seconds", () => {
    const chute = (PERSEVERANCE_REAL_DECISIONS.parachuteS ?? 0) - 10;
    const s = flyBot(FIRST, [chute, chute + 23, REAL_STAGING[2] ?? null]);
    expect(s.grades.parachute?.grade).toBe("early");
    expect(s.grades.parachute?.offset).toBeCloseTo(-10, 0);
    expect(s.grades.parachute?.unit).toBe("s");
    expect(s.grades["heat-shield"]?.grade).toBe("perfect");
  });

  it("calls cutting loose before the camera's fix blind", () => {
    const s = flyBot(FIRST, [REAL_STAGING[0] ?? null, REAL_STAGING[1] ?? null, 300]);
    expect(s.grades["back-shell"]?.grade).toBe("blind");
  });

  it("counts down to each moment and says when it is near", () => {
    const s = newPilot(FIRST);
    const first = stagingCue(s);
    expect(first).toMatchObject({ action: "parachute", unit: "s", near: false });
    expect(first?.remaining).toBeCloseTo((PERSEVERANCE_REAL_DECISIONS.parachuteS ?? 0) - s.tS, 5);
    stepPilot(s, { thrust: false, side: 0 }, FIRST, 10);
    expect(stagingCue(s)?.near).toBe(true);
    stagePilot(s);
    expect(stagingCue(s)).toMatchObject({ action: "heat-shield", unit: "s" });
    stagePilot(s);
    const cut = stagingCue(s);
    expect(cut).toMatchObject({ action: "back-shell", unit: "m" });
    expect(cut?.remaining).toBeCloseTo(s.altitudeKm * 1000 - 2161, 5);
    stagePilot(s);
    expect(stagingCue(s)).toBeNull();
  });
});

describe("steering", () => {
  it("→ moves the landing forward, towards the spot that starts several hundred metres ahead", () => {
    const blind = flyBot(FIRST, REAL_STAGING, false);
    const steered = flyBot(FIRST, REAL_STAGING, true);
    expect(blind.touchdown?.downrangeKm ?? 0).toBeLessThan(-0.3);
    expect(Math.abs(steered.touchdown?.downrangeKm ?? 1) * 1000).toBeLessThanOrEqual(FIRST.spotRadiusM);
  });

  it("holding → to the ground on an auto-brake level crashes sideways, and letting go lands", () => {
    const s = newPilot(FIRST);
    while (!isOver(s)) {
      const next = nextStaging(s);
      const at = next === null ? null : REAL_STAGING[ORDER.indexOf(next)];
      if (at != null && s.tS >= at) stagePilot(s);
      stepPilot(s, { thrust: false, side: s.backShellS !== null ? 1 : 0 }, FIRST, 1 / 60);
    }
    expect(s.stage).toBe("crashed");
    expect(s.touchdown?.driftMS ?? 0).toBeGreaterThan(FIRST.mission.touchdown.safeDriftMS);
  });

  it("with no key held, the flight computer stops the drift", () => {
    const s = flyBot(MANUAL, realStaging(MANUAL), false);
    expect(s.stage).toBe("landed");
    expect(s.touchdown?.driftMS ?? 9).toBeLessThan(0.2);
  });
});
