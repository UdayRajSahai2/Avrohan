/** A moment with a known altitude and speed (either may be unknown). */
export interface TrackPoint {
  /** Seconds after atmospheric entry, spacecraft event time. */
  t_s: number;
  altitude_km: number | null;
  speed_km_s: number | null;
  /** Position over the ground, planetocentric; only track points have it. */
  lat_deg?: number | null;
  lon_deg_east?: number | null;
}

export interface EdlEvent extends TrackPoint {
  id: string;
  label: string;
  verified: boolean;
  /** Where the checked parts come from, for example "press kit p. 21". */
  source: string | null;
  /** What the source says, and which parts are still placeholders. */
  note?: string;
  /** A short plain-language note for visitors, in our own words. */
  story?: string;
  /** Where the facts in the story come from; starts with a listed source. */
  story_source?: string;
  /** The guided replay's line for this event, and its source. Events without one pass silently. */
  caption?: string;
  caption_source?: string;
}

/** Index of the latest event at or before tS, or -1 if none has happened yet. */
export function currentEventIndex(events: readonly EdlEvent[], tS: number): number {
  let idx = -1;
  events.forEach((e, i) => {
    if (e.t_s <= tS) idx = i;
  });
  return idx;
}

/**
 * Time of the next event after tS (direction 1) or the previous one before it (-1), for
 * stepping between phases. "Before" skips an event within half a second of tS, so a second
 * press goes back past the event just reached. Null at either end.
 */
export function adjacentEventTime(events: readonly EdlEvent[], tS: number, direction: 1 | -1): number | null {
  const EPS_S = 0.5;
  let found: number | null = null;
  for (const e of events) {
    if (direction === 1 && e.t_s > tS + 1e-9 && (found === null || e.t_s < found)) found = e.t_s;
    if (direction === -1 && e.t_s < tS - EPS_S && (found === null || e.t_s > found)) found = e.t_s;
  }
  return found;
}

type NumericField = "altitude_km" | "speed_km_s" | "lat_deg" | "lon_deg_east";

/**
 * Linear interpolation of one field between the points where it is known (events, or a
 * mission's reconstructed track), clamped to the first and last known values. Null
 * values are skipped. Illustrative between points: the real profiles are not linear.
 */
function interpolateAt(points: readonly TrackPoint[], field: NumericField, tS: number): number | null {
  let before: TrackPoint | undefined;
  let after: TrackPoint | undefined;
  for (const e of points) {
    if (e[field] === null || e[field] === undefined) continue;
    if (e.t_s <= tS) before = e;
    else {
      after = e;
      break;
    }
  }
  const a = before?.[field] ?? null;
  const b = after?.[field] ?? null;
  if (a === null) return b;
  if (b === null || !before || !after) return a;
  const f = (tS - before.t_s) / (after.t_s - before.t_s);
  return a + f * (b - a);
}

/** Height above the surface at tS, in km. Illustrative between points. */
export function altitudeKmAt(points: readonly TrackPoint[], tS: number): number | null {
  return interpolateAt(points, "altitude_km", tS);
}

/** Speed at tS, in km/s. Illustrative between points. */
export function speedKmSAt(points: readonly TrackPoint[], tS: number): number | null {
  return interpolateAt(points, "speed_km_s", tS);
}

/** Where the vehicle is and which way it is moving, from a track with positions. */
export interface FlightState {
  latDeg: number;
  lonDegEast: number;
  altitudeKm: number;
  /** Direction of travel over the ground, from north through east. */
  headingDeg: number;
  /** Angle of the velocity below (negative) or above the local horizontal. */
  flightPathDeg: number;
}

/** Initial great-circle bearing from one place to another, from north through east, in degrees. */
export function bearingDeg(fromLatDeg: number, fromLonDegEast: number, toLatDeg: number, toLonDegEast: number): number {
  const p1 = fromLatDeg * DEG;
  const p2 = toLatDeg * DEG;
  const dl = (toLonDegEast - fromLonDegEast) * DEG;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}

/**
 * The place a distance away along a great circle, starting on a bearing (from north
 * through east). `planetRadiusKm` turns the distance into an angle.
 */
export function destinationDeg(
  fromLatDeg: number,
  fromLonDegEast: number,
  bearingFromNorthDeg: number,
  distanceKm: number,
  planetRadiusKm: number,
): { latDeg: number; lonDegEast: number } {
  const d = distanceKm / planetRadiusKm;
  const p1 = fromLatDeg * DEG;
  const b = bearingFromNorthDeg * DEG;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const dl = Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { latDeg: p2 / DEG, lonDegEast: fromLonDegEast + dl / DEG };
}

/** Half-width of the time window used to estimate the direction of travel. */
const DIRECTION_WINDOW_S = 2;
const DEG = Math.PI / 180;

/**
 * Position and direction of travel at tS, from the track's positions and altitudes
 * (straight lines between points, so illustrative between them). The direction comes
 * from the positions a moment either side. Null if the track has no positions.
 * `planetRadiusKm` turns degrees into distances.
 */
export function flightAt(points: readonly TrackPoint[], tS: number, planetRadiusKm: number): FlightState | null {
  const at = (t: number) => {
    const latDeg = interpolateAt(points, "lat_deg", t);
    const lonDegEast = interpolateAt(points, "lon_deg_east", t);
    const altitudeKm = interpolateAt(points, "altitude_km", t);
    return latDeg === null || lonDegEast === null || altitudeKm === null ? null : { latDeg, lonDegEast, altitudeKm };
  };
  const now = at(tS);
  const a = at(tS - DIRECTION_WINDOW_S);
  const b = at(tS + DIRECTION_WINDOW_S);
  if (!now || !a || !b) return null;
  const northKm = (b.latDeg - a.latDeg) * DEG * planetRadiusKm;
  const eastKm = (b.lonDegEast - a.lonDegEast) * DEG * planetRadiusKm * Math.cos(now.latDeg * DEG);
  const upKm = b.altitudeKm - a.altitudeKm;
  const groundKm = Math.hypot(northKm, eastKm);
  // Not moving (before the track or after touchdown): call it straight down, heading north.
  if (groundKm === 0 && upKm === 0) return { ...now, headingDeg: 0, flightPathDeg: -90 };
  return {
    ...now,
    headingDeg: (Math.atan2(eastKm, northKm) / DEG + 360) % 360,
    flightPathDeg: Math.atan2(upKm, groundKm) / DEG,
  };
}

/** One sourced altitude: a moment where the mission file gives a height. */
export interface AltitudePoint {
  tS: number;
  altitudeKm: number;
}

/**
 * The altitudes a mission file states, from entry on, in time order. Only events with a
 * value: nothing interpolated, so a chart of them shows what the sources give and no more.
 */
export function sourcedAltitudes(events: readonly EdlEvent[]): AltitudePoint[] {
  return events.flatMap((e) => (e.t_s >= 0 && e.altitude_km !== null ? [{ tS: e.t_s, altitudeKm: e.altitude_km }] : []));
}

/**
 * Several missions' altitude points on one shared, sorted list of times, as a chart with a
 * single time axis needs them: each mission has its height at its own times and null at
 * the others' times.
 */
export function alignAltitudes(series: readonly (readonly AltitudePoint[])[]): {
  tS: number[];
  altitudeKm: (number | null)[][];
} {
  const tS = [...new Set(series.flatMap((points) => points.map((p) => p.tS)))].sort((a, b) => a - b);
  const altitudeKm = series.map((points) => {
    const byTime = new Map(points.map((p) => [p.tS, p.altitudeKm]));
    return tS.map((t) => byTime.get(t) ?? null);
  });
  return { tS, altitudeKm };
}
