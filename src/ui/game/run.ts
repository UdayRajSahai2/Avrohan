// The game's try in progress and the rules shared by its modules.
import { type Action, type Flight, type Plan } from "../../flight/game";
import {
  CURIOSITY_GAME,
  type GameMission,
  INSIGHT_GAME,
  type Level,
  PERSEVERANCE_GAME,
  type PilotState,
  stagingCue,
} from "../../flight/pilot";
import { LANDINGS, type LandingId } from "../landings";

/** The prologue's signal delay: Perseverance's one-way light time on landing day. */
export const GAME_LIGHT_S = LANDINGS.perseverance.mission.one_way_light_time_s ?? 0;

/** The spacecraft each landing flies in the game. */
export const GAME_MISSION: Record<LandingId, GameMission> = {
  perseverance: PERSEVERANCE_GAME,
  curiosity: CURIOSITY_GAME,
  insight: INSIGHT_GAME,
};

export interface PrologueRun {
  kind: "prologue";
  /** The briefing shows and the clock waits until the visitor starts. */
  briefing: boolean;
  plan: Plan;
  flight: Flight;
  tS: number;
  over: boolean;
  /** When the last command reaches Mars, for the coach line. */
  sentArrivalS: number | null;
}

export interface PilotRun {
  kind: "pilot";
  index: number;
  level: Level;
  pilot: PilotState;
  over: boolean;
  /** Event times last given to the scene, so it is told only when one changes. */
  shown: (number | null)[];
  warnUntilS: number;
  fixSeen: boolean;
  craneSeen: boolean;
  /** The briefing shows and the clock waits until the visitor starts. */
  briefing: boolean;
  /** The last staging grade, shown in the coach until this time (ms, page clock). */
  feedback: { text: string; tone: "good" | "bad"; untilMs: number } | null;
  /** The step whose "now" was last announced to screen readers. */
  nowAnnounced: Action | null;
}

/** The slow minutes before the engines run this many times faster than real time (a game choice). */
export const GAME_WARP = 4;

/** Before cutting loose the clock runs fast, except near a staging moment, where it is real time. */
export function warpNow(p: PilotState): number {
  if (p.backShellS !== null) return 1;
  return stagingCue(p)?.near ? 1 : GAME_WARP;
}

/**
 * The fall the engines can still stop in time, at a height: braking at half their net
 * full-thrust deceleration, down to 15 m, plus the safe touchdown speed (a game choice,
 * for the "too fast" warning).
 */
export function safeFallMS(m: GameMission, heightM: number): number {
  const netMS2 = m.vehicle.maxThrustAccelMS2 - m.air.surfaceGravityMS2;
  return Math.sqrt(netMS2 * Math.max(0, heightM - 15)) + m.touchdown.safeDescentMS;
}
