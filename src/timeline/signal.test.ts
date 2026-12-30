import { describe, expect, it } from "vitest";
import { signalShare } from "./signal";

describe("signalShare", () => {
  it("has no signal before the event", () => {
    expect(signalShare(68, 67.9, 682)).toBeNull();
  });
  it("leaves Mars as the event happens", () => {
    expect(signalShare(68, 68, 682)).toBe(0);
  });
  it("is part of the way there at touchdown", () => {
    expect(signalShare(0, 419, 682)).toBeCloseTo(0.614, 3);
  });
  it("stops at Earth", () => {
    expect(signalShare(0, 682, 682)).toBe(1);
    expect(signalShare(-600, 419, 682)).toBe(1);
  });
});
