// Progress and the sound setting, kept in this browser only (nothing is sent anywhere).
import { LEVELS } from "../../flight/pilot";

interface Progress {
  prologueDone: boolean;
  best: Record<string, { points: number; stars: number }>;
}

const PROGRESS_KEY = "avrohan.game.v1";
const MUTE_KEY = "avrohan.sound.muted";

function readStored(key: string): unknown {
  try {
    const text = localStorage.getItem(key);
    return text === null ? null : (JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked or full: the game still works, it just forgets.
  }
}

function loadProgress(): Progress {
  const raw = readStored(PROGRESS_KEY);
  const progress: Progress = { prologueDone: false, best: {} };
  if (typeof raw !== "object" || raw === null) return progress;
  const r = raw as Record<string, unknown>;
  progress.prologueDone = r.prologueDone === true;
  if (typeof r.best === "object" && r.best !== null) {
    for (const [id, v] of Object.entries(r.best as Record<string, unknown>)) {
      const b = v as Record<string, unknown> | null;
      if (!LEVELS.some((l) => l.id === id)) continue;
      if (b && typeof b.points === "number" && typeof b.stars === "number") {
        progress.best[id] = { points: Math.round(b.points), stars: Math.max(0, Math.min(3, Math.round(b.stars))) };
      }
    }
  }
  return progress;
}

export const progress = loadProgress();
export const saveProgress = () => writeStored(PROGRESS_KEY, progress);

export const storedMuted = () => readStored(MUTE_KEY) === true;
export const saveMuted = (muted: boolean) => writeStored(MUTE_KEY, muted);

/** Whether a level may be played: the one it requires has been landed. */
export function levelUnlocked(index: number): boolean {
  const needs = LEVELS[index]?.requires ?? null;
  return needs === null || (progress.best[needs]?.stars ?? 0) > 0;
}
