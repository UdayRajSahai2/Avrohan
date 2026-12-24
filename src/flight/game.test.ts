import { describe, expect, it } from "vitest";
import perseverance from "../data/perseverance-edl.json";
import { parseMission } from "../timeline/mission";
import { PERSEVERANCE_REAL_DECISIONS, PERSEVERANCE_START, simulateDescent } from "./descent";
import {
  commandArrivalS,
  flightEndS,
  flightStateAt,
  flyRound,
  NO_ACTIONS,
  nextAction,
  realFlight,
  scoreFlight,
  withAction,
  type Plan,
} from "./game";

const mission = parseMission(perseverance);
const LIGHT_S = mission.one_way_light_time_s ?? 0;
const { parachuteS, heatShieldS, backShellS } = PERSEVERANCE_REAL_DECISIONS;
const REAL_PLAN: Plan = { parachuteS, heatShieldS, backShellS };
const real = realFlight(LIGHT_S);

describe("actions", () => {
  it("come in the hardware's order and then stop", () => {
    let plan = NO_ACTIONS;
    const seen = [];
    for (let t = 230; nextAction(plan) !== null; t += 10) {
      seen.push(nextAction(plan));
      plan = withAction(plan, t);
    }
    expect(seen).toEqual(["parachute", "heat-shield", "back-shell"]);
    expect(plan).toEqual({ parachuteS: 230, heatShieldS: 240, backShellS: 250 });
    expect(withAction(plan, 300)).toEqual(plan);
  });

  it("from Earth arrive two light times after the moment seen", () => {
    expect(commandArrivalS(240, LIGHT_S)).toBe(240 + 2 * 682);
  });
});

describe("the model's real flight", () => {
  it("gets its landing-camera fix close to Table 7's 'LVS valid' (E+339.12 s)", () => {
    expect(Math.abs((real.fixS ?? NaN) - 339.12)).toBeLessThan(3);
  });

  it("lands on the site with the sky crane", () => {
    const score = scoreFlight(real, real);
    expect(score.landed).toBe(true);
    expect(score.missKm ?? NaN).toBeLessThan(0.02);
    expect(score.engineShare).toBeCloseTo(1, 6);
    expect(real.skyCraneS).not.toBeNull();
  });
});

describe("round 1, from Earth", () => {
  it("crashes whatever the visitor does: the commands arrive too late", () => {
    const flight = flyRound("from-earth", REAL_PLAN, LIGHT_S);
    const score = scoreFlight(flight, real);
    expect(score.landed).toBe(false);
    expect(score.stageAtGround).toBe("aeroshell");
    expect(score.touchdownS ?? Infinity).toBeLessThan(commandArrivalS(REAL_PLAN.parachuteS ?? 0, LIGHT_S));
    expect(score.impactSpeedMS ?? 0).toBeGreaterThan(100);
  });
});

describe("round 2, on board", () => {
  it("with the real timing, matches the model's real flight", () => {
    expect(scoreFlight(flyRound("on-board", REAL_PLAN, LIGHT_S), real)).toEqual(scoreFlight(real, real));
  });

  it("without a camera fix (heat shield kept too long), can't steer and lands off the site", () => {
    const late = { ...REAL_PLAN, heatShieldS: 352, backShellS: 357.66 };
    const flight = flyRound("on-board", late, LIGHT_S);
    expect(flight.fixS).toBeNull();
    expect(flight.decisions.targetDownrangeKm).toBeNull();
    expect(scoreFlight(flight, real).missKm ?? 0).toBeGreaterThan(0.3);
  });

  it("steers at most 600 m towards the site", () => {
    const early = { ...REAL_PLAN, parachuteS: 225, heatShieldS: 250, backShellS: 357 };
    const flight = flyRound("on-board", early, LIGHT_S);
    const drift = simulateDescent(PERSEVERANCE_START, { ...flight.decisions, targetDownrangeKm: null });
    expect(flight.fixS).not.toBeNull();
    expect(flight.result.touchdown?.downrangeKm ?? 0).toBeLessThan(-1);
    expect((flight.decisions.targetDownrangeKm ?? NaN) - (drift.touchdown?.downrangeKm ?? NaN)).toBeCloseTo(0.6, 6);
  });

  it("crashes when the engines start too low", () => {
    const flight = flyRound("on-board", { ...REAL_PLAN, backShellS: 385 }, LIGHT_S);
    const score = scoreFlight(flight, real);
    expect(score.landed).toBe(false);
    expect(score.stageAtGround).toBe("powered");
  });

  it("with nothing done yet, flies on under the aeroshell", () => {
    const flight = flyRound("on-board", NO_ACTIONS, LIGHT_S);
    expect(flightStateAt(flight, 230).stage).toBe("aeroshell");
    expect(flight.fixS).toBeNull();
  });
});

describe("flightStateAt", () => {
  it("blends between samples and holds at the ends", () => {
    const a = flightStateAt(real, 300);
    const b = flightStateAt(real, 300.05);
    const c = flightStateAt(real, 300.1);
    expect(b.altitudeKm).toBeLessThan(a.altitudeKm);
    expect(b.altitudeKm).toBeGreaterThan(c.altitudeKm);
    expect(flightStateAt(real, 0).tS).toBe(real.result.samples[0]?.tS);
    expect(flightStateAt(real, 9999).stage).toBe("landed");
    expect(flightEndS(real)).toBe(real.result.touchdown?.tS);
  });
});
