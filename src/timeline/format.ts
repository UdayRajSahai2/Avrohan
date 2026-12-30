// Readout formatting. Precision is kept coarse on purpose: between events every
// value is interpolated, so more digits would claim accuracy the data doesn't have.

const MINUS = "−";

/**
 * "E+240 s" or "E−442 s": seconds relative to atmospheric entry. Rounds down, like a
 * mission clock, so the clock never reads an event's time before the event has happened.
 */
export function formatElapsed(tS: number): string {
  const s = Math.floor(tS);
  return s < 0 ? `E${MINUS}${-s} s` : `E+${s} s`;
}

/** Spoken form for screen readers: "E plus 240 seconds". */
export function speakElapsed(tS: number): string {
  const s = Math.floor(tS);
  const unit = Math.abs(s) === 1 ? "second" : "seconds";
  return s < 0 ? `E minus ${-s} ${unit}` : `E plus ${s} ${unit}`;
}

/** "11 min 22 s". */
export function formatDuration(durationS: number): string {
  const s = Math.round(durationS);
  const min = Math.floor(s / 60);
  const rest = s % 60;
  if (min === 0) return `${rest} s`;
  return rest === 0 ? `${min} min` : `${min} min ${rest} s`;
}

/** Kilometres above 1 km, metres below. */
export function formatAltitude(altitudeKm: number): string {
  if (altitudeKm >= 10) return `${altitudeKm.toFixed(0)} km`;
  if (altitudeKm >= 1) return `${altitudeKm.toFixed(1)} km`;
  return `${(altitudeKm * 1000).toFixed(0)} m`;
}

/** "19,200 km/h", to three figures: the same speed in an everyday unit. */
export function formatSpeedKmH(speedKmS: number): string {
  return `${Number((speedKmS * 3600).toPrecision(speedKmS * 3600 < 10 ? 2 : 3)).toLocaleString("en-US")} km/h`;
}

/** km/s above 1 km/s, m/s below. */
export function formatSpeed(speedKmS: number): string {
  if (speedKmS >= 1) return `${speedKmS.toFixed(2)} km/s`;
  const speedMS = speedKmS * 1000;
  return speedMS >= 10 ? `${speedMS.toFixed(0)} m/s` : `${speedMS.toFixed(1)} m/s`;
}
