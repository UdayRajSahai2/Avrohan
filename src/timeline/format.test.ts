import { describe, expect, it } from "vitest";
import { formatAltitude, formatDuration, formatElapsed, formatSpeed, formatSpeedKmH, speakElapsed } from "./format";

describe("formatElapsed", () => {
  it("marks time after entry with a plus and before entry with a true minus sign", () => {
    expect(formatElapsed(240)).toBe("E+240 s");
    expect(formatElapsed(0)).toBe("E+0 s");
    expect(formatElapsed(-442)).toBe("E−442 s");
  });
  it("rounds down to whole seconds, so an event's time shows only once it is reached", () => {
    expect(formatElapsed(240.6)).toBe("E+240 s");
    expect(formatElapsed(240.999)).toBe("E+240 s");
    expect(formatElapsed(241)).toBe("E+241 s");
  });
  it("counts the seconds before entry the same way, without a minus zero", () => {
    expect(formatElapsed(-0.2)).toBe("E−1 s");
    expect(formatElapsed(-0)).toBe("E+0 s");
  });
});

describe("speakElapsed", () => {
  it("reads as words with the unit", () => {
    expect(speakElapsed(240)).toBe("E plus 240 seconds");
    expect(speakElapsed(-1)).toBe("E minus 1 second");
  });
});

describe("formatDuration", () => {
  it("splits minutes and seconds", () => {
    expect(formatDuration(682)).toBe("11 min 22 s");
    expect(formatDuration(600)).toBe("10 min");
    expect(formatDuration(45)).toBe("45 s");
  });
});

describe("formatAltitude", () => {
  it("uses km above 1 km and m below, without false precision", () => {
    expect(formatAltitude(125)).toBe("125 km");
    expect(formatAltitude(2.1)).toBe("2.1 km");
    expect(formatAltitude(0.02)).toBe("20 m");
    expect(formatAltitude(0)).toBe("0 m");
  });
});

describe("formatSpeed", () => {
  it("uses km/s above 1 km/s and m/s below", () => {
    expect(formatSpeed(5.42)).toBe("5.42 km/s");
    expect(formatSpeed(0.42)).toBe("420 m/s");
    expect(formatSpeed(0.00075)).toBe("0.8 m/s");
    expect(formatSpeed(0)).toBe("0.0 m/s");
  });
});

describe("formatSpeedKmH", () => {
  it("gives three figures, two below 10 km/h", () => {
    expect(formatSpeedKmH(5.3336)).toBe("19,200 km/h");
    expect(formatSpeedKmH(0.442)).toBe("1,590 km/h");
    expect(formatSpeedKmH(0.00075)).toBe("2.7 km/h");
    expect(formatSpeedKmH(0)).toBe("0 km/h");
  });
});
