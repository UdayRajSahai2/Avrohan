import { describe, expect, it } from "vitest";
import { guideBeats, guidedRate, readingS } from "./guide";
import { parseMission } from "./mission";
import type { EdlEvent } from "./timeline";

const files = import.meta.glob<unknown>("../data/*.json", { eager: true, import: "default" });

const ev = (id: string, tS: number, caption?: string): EdlEvent => ({
  id, label: id, t_s: tS, altitude_km: null, speed_km_s: null, verified: false, source: null,
  ...(caption === undefined ? {} : { caption, caption_source: "Kit p. 1" }),
});
// 14 words: 3 s to look + 5 s to read.
const WORDS = Array(14).fill("word").join(" ");
const beats = guideBeats([ev("before", -10, WORDS), ev("a", 0, WORDS), ev("silent", 5), ev("b", 72, WORDS), ev("c", 76, WORDS), ev("d", 1000, WORDS)]);

describe("guideBeats", () => {
  it("keeps captioned events from entry on", () => {
    expect(beats.map((b) => b.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("guidedRate", () => {
  it("fits the wait for the next caption to the reading time, in tenths", () => {
    expect(readingS(WORDS)).toBeCloseTo(8);
    expect(guidedRate(beats, 0)).toBe(9); // 72 s / 8 s
    expect(guidedRate(beats, 71.9)).toBe(9);
  });
  it("is never slower than real time, nor faster than 30 times", () => {
    expect(guidedRate(beats, 72)).toBe(1);
    expect(guidedRate(beats, 76)).toBe(30);
  });
  it("is real time after the last caption, before the first and with none", () => {
    expect(guidedRate(beats, 1000)).toBe(1);
    expect(guidedRate(beats, -5)).toBe(1);
    expect(guidedRate([], 0)).toBe(1);
  });
});

for (const [path, data] of Object.entries(files)) {
  describe(`guided replay of ${path}`, () => {
    const mission = parseMission(data);
    const told = guideBeats(mission.events);
    const touchdown = mission.events.at(-1);

    it("tells the landing from entry to touchdown", () => {
      expect(told[0]?.id).toBe("entry");
      expect(told.at(-1)?.id).toBe("touchdown");
    });
    it("leaves every caption up long enough to read", () => {
      told.slice(0, -1).forEach((b, i) => {
        const upS = ((told[i + 1]?.t_s ?? 0) - b.t_s) / guidedRate(told, b.t_s);
        expect(upS, b.id).toBeGreaterThanOrEqual(readingS(b.caption));
      });
    });
    it("takes between half a minute and two minutes", () => {
      const totalS = told.slice(0, -1).reduce((sum, b, i) => sum + ((told[i + 1]?.t_s ?? 0) - b.t_s) / guidedRate(told, b.t_s), 0);
      expect(totalS).toBeGreaterThan(30);
      expect(totalS).toBeLessThan(120);
    });
    // The intro and the touchdown caption rest on this.
    it("states truly how far behind Earth is at touchdown", () => {
      const stated = Number(/more than (\d+) minutes away/.exec(touchdown?.caption ?? "")?.[1]);
      const leftMin = ((mission.one_way_light_time_s ?? 0) - (touchdown?.t_s ?? 0)) / 60;
      expect(leftMin).toBeGreaterThan(stated);
      expect(leftMin).toBeLessThan(stated + 1);
    });
  });
}
