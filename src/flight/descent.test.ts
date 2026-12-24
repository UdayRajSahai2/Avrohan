import { describe, expect, it } from "vitest";
import perseverance from "../data/perseverance-edl.json";
import { parseMission } from "../timeline/mission";
import {
  PERSEVERANCE_DESCENT,
  PERSEVERANCE_REAL_DECISIONS,
  PERSEVERANCE_START,
  poweredTargetSpeedMS,
  simulateDescent,
  type DescentResult,
} from "./descent";

const mission = parseMission(perseverance);
const track = mission.track?.points ?? [];
const eventS = (id: string): number => {
  const e = mission.events.find((ev) => ev.id === id);
  if (!e) throw new Error(`no event ${id}`);
  return e.t_s;
};

const REAL = PERSEVERANCE_REAL_DECISIONS;

const sampleAt = (r: DescentResult, tS: number) => {
  const s = r.samples.find((x) => x.tS >= tS - 0.05);
  if (!s) throw new Error(`no sample at ${tS}`);
  return s;
};

describe("simulateDescent with the real decisions", () => {
  const result = simulateDescent(PERSEVERANCE_START, REAL);

  // Fig. 1 gives whole seconds, Table 7 hundredths.
  it("uses the mission file's real decision times", () => {
    expect(Math.abs((REAL.parachuteS ?? NaN) - eventS("chute"))).toBeLessThan(1);
    expect(Math.abs((REAL.heatShieldS ?? NaN) - eventS("heatshield"))).toBeLessThan(1);
    expect(Math.abs((REAL.backShellS ?? NaN) - eventS("backshell"))).toBeLessThan(1);
  });

  // Tolerances are what the fit achieves with a little margin; tighten if the model improves.
  it("follows the reconstructed heights and speeds (Way et al. 2022, Table 7) from the model's start to the engines", () => {
    const fitted = track.filter((p) => p.t_s > PERSEVERANCE_START.tS && p.t_s <= 360);
    expect(fitted.length).toBeGreaterThan(10);
    for (const p of fitted) {
      const s = sampleAt(result, p.t_s);
      expect(Math.abs(s.altitudeKm - (p.altitude_km ?? NaN)), `height at E+${p.t_s}`).toBeLessThan(0.2);
      expect(Math.abs(s.speedMS - (p.speed_km_s ?? NaN) * 1000), `speed at E+${p.t_s}`).toBeLessThan(25);
    }
  });

  it("follows the powered descent's constant-velocity phase", () => {
    for (const p of track.filter((pt) => pt.t_s > 389 && pt.t_s < 394)) {
      const s = sampleAt(result, p.t_s);
      expect(Math.abs(s.altitudeKm - (p.altitude_km ?? NaN))).toBeLessThan(0.03);
      expect(Math.abs(s.speedMS - (p.speed_km_s ?? NaN) * 1000)).toBeLessThan(3);
    }
  });

  it("lands gently near the target, within seconds of the real touchdown", () => {
    const td = result.touchdown;
    expect(td?.stage).toBe("sky-crane");
    expect(Math.abs((td?.tS ?? NaN) - eventS("touchdown"))).toBeLessThan(6);
    expect(Math.abs((td?.verticalSpeedMS ?? NaN) + 0.77)).toBeLessThan(0.05);
    expect(Math.abs(td?.horizontalSpeedMS ?? NaN)).toBeLessThan(0.5);
    expect(Math.abs(td?.downrangeKm ?? NaN)).toBeLessThan(0.02);
  });

  it("opens the parachute at the reconstructed height and speed", () => {
    expect(result.parachute?.altitudeKm).toBeCloseTo(12.24, 1);
    expect(Math.abs((result.parachute?.speedMS ?? NaN) - 433.7)).toBeLessThan(10);
  });

  it("samples every 0.1 s and ends landed", () => {
    expect(result.samples[1]?.tS).toBeCloseTo(PERSEVERANCE_START.tS + 0.1, 6);
    expect(result.samples.at(-1)?.stage).toBe("landed");
  });
});

describe("simulateDescent with other decisions", () => {
  it("hits the ground at hundreds of m/s without a parachute", () => {
    const r = simulateDescent(PERSEVERANCE_START, { parachuteS: null, heatShieldS: null, backShellS: null, targetDownrangeKm: 0 });
    expect(r.touchdown?.stage).toBe("aeroshell");
    expect(Math.abs(r.touchdown?.verticalSpeedMS ?? 0)).toBeGreaterThan(100);
    expect(r.engineDeltaVMS).toBe(0);
  });

  it("opens an earlier parachute faster, and lands short of the target", () => {
    const r = simulateDescent(PERSEVERANCE_START, { ...REAL, parachuteS: 225 });
    expect(r.parachute?.speedMS ?? 0).toBeGreaterThan(470);
    expect(r.touchdown?.stage).toBe("sky-crane");
    expect(r.touchdown?.downrangeKm ?? 0).toBeLessThan(-2);
  });

  it("crashes if the engines start too late to stop", () => {
    const r = simulateDescent(PERSEVERANCE_START, { ...REAL, backShellS: 385 });
    expect(r.touchdown?.stage).toBe("powered");
    expect(Math.abs(r.touchdown?.verticalSpeedMS ?? 0)).toBeGreaterThan(10);
  });

  it("uses more engine (fuel) when the engines start higher up", () => {
    const real = simulateDescent(PERSEVERANCE_START, REAL);
    const early = simulateDescent(PERSEVERANCE_START, { ...REAL, backShellS: 300 });
    expect(early.touchdown?.stage).toBe("sky-crane");
    expect(early.engineDeltaVMS).toBeGreaterThan(real.engineDeltaVMS + 30);
  });

  it("steers towards another target within reach", () => {
    for (const targetDownrangeKm of [-0.3, 0.3]) {
      const r = simulateDescent(PERSEVERANCE_START, { ...REAL, targetDownrangeKm });
      expect(Math.abs((r.touchdown?.downrangeKm ?? NaN) - targetDownrangeKm)).toBeLessThan(0.05);
    }
  });

  it("only stops the drift when it has no target", () => {
    const r = simulateDescent(PERSEVERANCE_START, { ...REAL, targetDownrangeKm: null });
    expect(r.touchdown?.stage).toBe("sky-crane");
    expect(Math.abs(r.touchdown?.horizontalSpeedMS ?? NaN)).toBeLessThan(0.5);
    expect(Math.abs((r.touchdown?.downrangeKm ?? NaN) - (sampleAt(r, REAL.backShellS ?? 0).downrangeKm))).toBeLessThan(0.3);
  });

  it("is deterministic", () => {
    expect(simulateDescent(PERSEVERANCE_START, REAL)).toEqual(simulateDescent(PERSEVERANCE_START, REAL));
  });

  it("refuses decisions out of order", () => {
    expect(() => simulateDescent(PERSEVERANCE_START, { ...REAL, heatShieldS: 230 })).toThrow(RangeError);
    expect(() => simulateDescent(PERSEVERANCE_START, { ...REAL, parachuteS: null })).toThrow(RangeError);
  });
});

describe("poweredTargetSpeedMS", () => {
  const p = PERSEVERANCE_DESCENT.powered;
  it("passes through the reconstructed waypoints without jumps", () => {
    expect(poweredTargetSpeedMS(p, 1.973)).toBeCloseTo(84.8, 0);
    expect(poweredTargetSpeedMS(p, p.constantVelocityAltitudeKm)).toBeCloseTo(p.constantVelocitySpeedMS, 6);
    expect(poweredTargetSpeedMS(p, p.brakingAltitudeKm)).toBeCloseTo(p.constantVelocitySpeedMS, 6);
    expect(poweredTargetSpeedMS(p, p.finalAltitudeKm)).toBeCloseTo(p.finalSpeedMS, 6);
    expect(poweredTargetSpeedMS(p, 0.005)).toBe(p.finalSpeedMS);
  });
});
