import type { EdlEvent, TrackPoint } from "./timeline";

export interface EdlSite {
  name: string;
  lat_deg: number;
  lon_deg_east: number;
  verified: boolean;
  note?: string;
}

/** A document the mission file cites. Event `source` fields start with its `short` name. */
export interface EdlSource {
  short: string;
  title: string;
  url: string;
}

/** One landing, as stored in src/data/<mission>.json. */
export interface EdlMission {
  mission: string;
  /** A short plain-language note on what the mission is, in our own words, and its source. */
  about: string;
  about_source: string;
  /** The intro window's story: what the mission was for, what was at stake, why landing was hard; and its source. */
  intro: { title: string; mission: string; stakes: string; problem: string; source: string };
  sources: EdlSource[];
  site: EdlSite;
  time_reference: string;
  altitude_reference: string;
  entry_interface_utc: string | null;
  /** The moment of touchdown at Mars in UTC, good to `within_s`: places the Sun, Earth and stars, nothing else. */
  sky_time: { utc: string; within_s: number; source: string };
  /** Mars to Earth on landing day, in seconds; null if not sourced. */
  one_way_light_time_s: number | null;
  light_time_source: string | null;
  /** In time order. */
  events: EdlEvent[];
  /** Optional reconstructed altitude and speed, denser than the events; used between them. */
  track?: { source: string; note: string; points: TrackPoint[] };
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isNumOrNull = (v: unknown) => v === null || isNum(v);
const isStrOrNull = (v: unknown) => v === null || isStr(v);
const isOptStr = (v: unknown) => v === undefined || isStr(v);
const isOptCoord = (v: unknown, limit: number) => v === undefined || v === null || (isNum(v) && Math.abs(v) <= limit);

function eventProblem(e: unknown, i: number): string | null {
  if (!isObj(e)) return `events[${i}] is not an object`;
  const where = `events[${i}] (${String(e.id)})`;
  if (!isStr(e.id) || !isStr(e.label)) return `${where}: id and label must be text`;
  if (!isNum(e.t_s)) return `${where}: t_s must be a number`;
  if (!isNumOrNull(e.altitude_km) || !isNumOrNull(e.speed_km_s)) {
    return `${where}: altitude_km and speed_km_s must be numbers or null`;
  }
  if ((isNum(e.altitude_km) && e.altitude_km < 0) || (isNum(e.speed_km_s) && e.speed_km_s < 0)) {
    return `${where}: altitude and speed cannot be negative`;
  }
  if (typeof e.verified !== "boolean" || !isStrOrNull(e.source) || !isOptStr(e.note)) {
    return `${where}: verified, source or note has the wrong type`;
  }
  if (e.verified && e.source === null) return `${where}: verified without a source`;
  if (!isOptStr(e.story) || !isOptStr(e.story_source)) return `${where}: story and story_source must be text`;
  if (e.story !== undefined && e.story_source === undefined) return `${where}: a story needs a story_source`;
  if (!isOptStr(e.caption) || !isOptStr(e.caption_source)) return `${where}: caption and caption_source must be text`;
  if (e.caption !== undefined && e.caption_source === undefined) return `${where}: a caption needs a caption_source`;
  return null;
}

/**
 * Checks a mission file at the boundary and returns it typed.
 * Throws with the first problem found, so bad data fails loudly instead of rendering nonsense.
 */
export function parseMission(data: unknown): EdlMission {
  const fail = (why: string): never => {
    throw new Error(`Invalid mission file: ${why}`);
  };
  if (!isObj(data)) return fail("not an object");
  const { site, events, sources, intro, sky_time: skyTime } = data;
  if (!isStr(data.mission)) fail("mission must be text");
  if (!isStr(data.about)) fail("about must be text");
  if (!Array.isArray(sources) || sources.length === 0) return fail("sources must be a non-empty list");
  const shorts = sources.map((s: unknown, i) => {
    if (!isObj(s) || !isStr(s.short) || !isStr(s.title) || !isStr(s.url)) return fail(`sources[${i}] needs short, title and url`);
    return s.short;
  });
  /** A citation must name one of the listed sources first, so every number traces to a document. */
  const cites = (text: unknown) => isStr(text) && shorts.some((s) => text.startsWith(s));
  if (!cites(data.about_source)) fail("about needs an about_source that starts with a listed source");
  if (!isObj(intro) || ![intro.title, intro.mission, intro.stakes, intro.problem].every(isStr) || !cites(intro.source)) {
    fail("intro needs title, mission, stakes, problem and a source that starts with a listed source");
  }
  if (!isStr(data.time_reference) || !isStr(data.altitude_reference)) {
    fail("time_reference and altitude_reference must be text");
  }
  if (!isStrOrNull(data.entry_interface_utc) || !isStrOrNull(data.light_time_source)) {
    fail("entry_interface_utc and light_time_source must be text or null");
  }
  if (!isObj(skyTime) || !isStr(skyTime.utc) || !Number.isFinite(Date.parse(skyTime.utc)) || !isNum(skyTime.within_s) || !cites(skyTime.source)) {
    fail("sky_time needs a utc date, within_s and a source that starts with a listed source");
  }
  if (!isNumOrNull(data.one_way_light_time_s)) fail("one_way_light_time_s must be a number or null");
  if (data.one_way_light_time_s !== null && !cites(data.light_time_source)) {
    fail("one_way_light_time_s needs a light_time_source that starts with a listed source");
  }
  if (!isObj(site) || !isStr(site.name) || !isNum(site.lat_deg) || !isNum(site.lon_deg_east)) {
    fail("site needs name, lat_deg and lon_deg_east");
  }
  if (!Array.isArray(events) || events.length === 0) return fail("events must be a non-empty list");
  events.forEach((e: unknown, i) => {
    const problem = eventProblem(e, i);
    if (problem) fail(problem);
    if (isObj(e) && e.verified && !cites(e.source)) fail(`events[${i}] (${String(e.id)}): source must start with a listed source`);
    if (isObj(e) && e.story_source !== undefined && !cites(e.story_source)) {
      fail(`events[${i}] (${String(e.id)}): story_source must start with a listed source`);
    }
    if (isObj(e) && e.caption_source !== undefined && !cites(e.caption_source)) {
      fail(`events[${i}] (${String(e.id)}): caption_source must start with a listed source`);
    }
  });
  const { track } = data;
  if (track !== undefined) {
    if (!isObj(track) || !cites(track.source) || !isStr(track.note)) fail("track needs a source that starts with a listed source, and a note");
    const points = isObj(track) ? track.points : undefined;
    if (!Array.isArray(points) || points.length < 2) return fail("track needs at least two points");
    points.forEach((pt: unknown, i) => {
      if (!isObj(pt) || !isNum(pt.t_s) || !isNum(pt.altitude_km) || !isNum(pt.speed_km_s) || pt.altitude_km < 0 || pt.speed_km_s < 0) {
        fail(`track.points[${i}] needs t_s, and altitude_km and speed_km_s of 0 or more`);
      }
      if (isObj(pt) && (!isOptCoord(pt.lat_deg, 90) || !isOptCoord(pt.lon_deg_east, 360))) {
        fail(`track.points[${i}] has a latitude or longitude out of range`);
      }
      const prev: unknown = points[i - 1];
      if (isObj(pt) && isObj(prev) && isNum(pt.t_s) && isNum(prev.t_s) && pt.t_s <= prev.t_s) {
        fail(`track.points[${i}] is not later than the point before it`);
      }
    });
  }
  const typed = events as EdlEvent[];
  typed.forEach((e, i) => {
    const prev = typed[i - 1];
    if (prev && e.t_s < prev.t_s) fail(`events[${i}] (${e.id}) is earlier than the event before it`);
  });
  return data as unknown as EdlMission;
}
