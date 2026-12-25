// The guided replay: which caption is on show, and how fast to play so it can be read.
// The clock runs through every second of the landing; only its speed changes.
import { currentEventIndex, type EdlEvent } from "./timeline";

/** An event the guided replay tells the visitor about. */
export type Beat = EdlEvent & { caption: string; caption_source: string };

/** The events with a caption, from entry on. */
export function guideBeats(events: readonly EdlEvent[]): Beat[] {
  return events.filter((e): e is Beat => e.t_s >= 0 && e.caption !== undefined && e.caption_source !== undefined);
}

const WORDS_PER_S = 2.8;
const LOOK_S = 3;
/** Time to read a caption and look at the picture, in real seconds. */
export function readingS(caption: string): number {
  return LOOK_S + caption.split(/\s+/).length / WORDS_PER_S;
}

/** Fastest guided playback, as a multiple of real time. */
const MAX_RATE = 30;

/**
 * Playback speed at tS, as a multiple of real time, in tenths: each caption stays up at least
 * as long as it takes to read. Never slower than real time.
 */
export function guidedRate(beats: readonly Beat[], tS: number): number {
  const i = currentEventIndex(beats, tS);
  const beat = beats[i];
  const next = beats[i + 1];
  if (!beat || !next) return 1;
  return Math.min(MAX_RATE, Math.max(1, Math.floor((10 * (next.t_s - beat.t_s)) / readingS(beat.caption)) / 10));
}
