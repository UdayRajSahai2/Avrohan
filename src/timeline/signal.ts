// How far word of an event has got on its way to Earth, travelling at the speed of light.
// Relay delays on the way are left out (docs/known-limits.md).

/** 0 when the event has just happened, 1 once its signal has reached Earth; null before it happens. */
export function signalShare(eventTS: number, tS: number, lightTimeS: number): number | null {
  if (tS < eventTS) return null;
  return Math.min((tS - eventTS) / lightTimeS, 1);
}
