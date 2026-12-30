import { describe, expect, it } from "vitest";
import { dustAt, type EdlTimes, SKY_CRANE_CORD_M, vehiclePoseAt } from "./choreography";

const times: EdlTimes = {
  peakHeatS: 75,
  chuteS: 240,
  heatShieldSepS: 260,
  backshellSepS: 350,
  skycraneS: 400,
  touchdownS: 420,
};

describe("vehiclePoseAt", () => {
  it("is a closed aeroshell at entry: heat shield on, nothing deployed", () => {
    const p = vehiclePoseAt(times, 0);
    expect(p.heatShieldShown).toBe(true);
    expect(p.heatShieldDropM).toBe(0);
    expect(p.chuteOpen).toBe(0);
    expect(p.poweredShown).toBe(false);
    expect(p.engines).toBe(0);
  });

  it("glows hardest at peak heating and not at all once the parachute is out", () => {
    expect(vehiclePoseAt(times, 75).heatGlow).toBeCloseTo(1, 10);
    expect(vehiclePoseAt(times, 30).heatGlow).toBeLessThan(vehiclePoseAt(times, 60).heatGlow);
    expect(vehiclePoseAt(times, 241).heatGlow).toBe(0);
  });

  it("opens the parachute after deployment and drops the heat shield after separation", () => {
    expect(vehiclePoseAt(times, 239).chuteOpen).toBe(0);
    expect(vehiclePoseAt(times, 250).chuteOpen).toBe(1);
    expect(vehiclePoseAt(times, 259).heatShieldDropM).toBe(0);
    expect(vehiclePoseAt(times, 265).heatShieldDropM).toBeGreaterThan(0);
    expect(vehiclePoseAt(times, 300).heatShieldShown).toBe(false);
  });

  it("shows the rover and fires the engines after back shell separation", () => {
    expect(vehiclePoseAt(times, 349).poweredShown).toBe(false);
    const p = vehiclePoseAt(times, 360);
    expect(p.poweredShown).toBe(true);
    expect(p.engines).toBe(1);
    expect(p.backshellRiseM).toBeGreaterThan(0);
  });

  it("lowers the rover on the sky crane cords to the sourced length, then cuts them", () => {
    expect(vehiclePoseAt(times, 400).cordM).toBe(0);
    expect(vehiclePoseAt(times, 410).cordM).toBe(SKY_CRANE_CORD_M);
    expect(vehiclePoseAt(times, 410).cordsShown).toBe(true);
    expect(vehiclePoseAt(times, 421).cordsShown).toBe(false);
    expect(vehiclePoseAt(times, 430).stageRiseM).toBeGreaterThan(0);
  });

  it("moves the camera smoothly between shots, never jumping at an event", () => {
    for (const eventS of [240, 350, 400, 420]) {
      const before = vehiclePoseAt(times, eventS - 0.001).cameraDistanceM;
      const after = vehiclePoseAt(times, eventS + 0.001).cameraDistanceM;
      expect(Math.abs(after - before)).toBeLessThan(0.01);
    }
  });

  it("copes with a mission that has no sky crane or parachute", () => {
    const p = vehiclePoseAt({ ...times, chuteS: null, skycraneS: null }, 410);
    expect(p.chuteOpen).toBe(0);
    expect(p.cordM).toBe(0);
  });

  it("keeps the rover and descent stage hidden while the back shell has not separated (the game before staging)", () => {
    const p = vehiclePoseAt({ ...times, backshellSepS: null, skycraneS: null, touchdownS: null }, 300);
    expect(p.backshellShown).toBe(true);
    expect(p.poweredShown).toBe(false);
  });
});

describe("dustAt", () => {
  it("raises no dust before the engines start or high above the ground", () => {
    expect(dustAt(vehiclePoseAt(times, 300), 6000)).toBe(0);
    expect(dustAt(vehiclePoseAt(times, 360), 1500)).toBe(0);
  });

  it("raises full dust with the descent stage low over the ground", () => {
    expect(dustAt(vehiclePoseAt(times, 419), 0.5)).toBeCloseTo(1, 10);
  });

  it("grows as the stage comes down", () => {
    const pose = vehiclePoseAt(times, 405);
    expect(dustAt(pose, 15)).toBeGreaterThan(dustAt(pose, 25));
  });
});

describe("vehiclePoseAt: attitude", () => {
  it("flies heat shield first until back shell separation, then turns upright within seconds", () => {
    expect(vehiclePoseAt(times, 100).upright).toBe(0);
    expect(vehiclePoseAt(times, 349).upright).toBe(0);
    const mid = vehiclePoseAt(times, 352).upright;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(vehiclePoseAt(times, 360).upright).toBe(1);
  });
});

describe("vehiclePoseAt: lander", () => {
  const lander: EdlTimes = { ...times, skycraneS: null };

  it("never pays out cords or flies a stage away", () => {
    for (const t of [380, 410, 425, 440]) {
      const p = vehiclePoseAt(lander, t, "lander");
      expect(p.cordM).toBe(0);
      expect(p.cordsShown).toBe(false);
      expect(p.stageRiseM).toBe(0);
      expect(p.stageSideM).toBe(0);
    }
  });

  it("fires its engines until touchdown, then shuts them off", () => {
    expect(vehiclePoseAt(lander, 419, "lander").engines).toBe(1);
    expect(vehiclePoseAt(lander, 421, "lander").engines).toBe(0);
  });

  it("raises dust with its engines just above the ground", () => {
    expect(dustAt(vehiclePoseAt(lander, 419, "lander"), 0.5, "lander")).toBeCloseTo(1, 10);
    expect(dustAt(vehiclePoseAt(lander, 360, "lander"), 1500, "lander")).toBe(0);
  });
});
