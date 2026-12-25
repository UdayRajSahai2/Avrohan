// The game's words: labels, grades, tips and the one-line hint. Sourced facts cite their page.
import { type Action } from "../../flight/game";
import {
  GAME_RULES,
  type GameMission,
  type Grade,
  type Level,
  nextStaging,
  type PilotScore,
  type PilotState,
  spotKnown,
  type StagingGrade,
} from "../../flight/pilot";
import { type PilotRun } from "./run";

export const STAGE_LABEL: Record<Action, string> = {
  parachute: "open the parachute",
  "heat-shield": "drop the heat shield",
  "back-shell": "cut loose and fire the engines",
};
export const STEP_NAME: Record<Action, string> = { parachute: "Parachute", "heat-shield": "Heat shield", "back-shell": "Cut loose" };
export const GRADE_WORD: Record<Grade, string> = { perfect: "Perfect!", good: "Good", early: "Early", late: "Late", blind: "Blind" };
export const COACH_NOTE: Record<Level["coach"], string> = {
  full: "Timing bar: on for every step.",
  near: "Timing bar: only in the last seconds.",
  none: "No timing bar: you're on your own.",
};

export const capitalise = (text: string) => text.replace(/^./, (c) => c.toUpperCase());
export const stars = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);
export const metres = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`);

export function spotText(downrangeKm: number, radiusM: number): string {
  const aheadKm = -downrangeKm;
  if (Math.abs(aheadKm) * 1000 <= radiusM) return "on it";
  return aheadKm > 0 ? `${metres(aheadKm)} ahead` : `${metres(-aheadKm)} behind`;
}

/** What a press is compared with: the real flight, or its plan where only that is published. */
export const comparedWith = (m: GameMission, action: Action) => (action === "heat-shield" && m.heatShieldPlanned ? `${m.name}'s plan` : m.name);

/** "Perfect! 0.4 s after Perseverance" and the like: how a press compares with the real flight. */
export function gradeText(g: StagingGrade, name: string): string {
  if (g.grade === "blind") return "Blind: no camera fix yet, so you won't see the spot.";
  const size = Math.abs(g.offset);
  const when =
    g.unit === "s"
      ? `${size < 10 ? size.toFixed(1) : size.toFixed(0)} s ${g.offset < 0 ? "before" : "after"} ${name}`
      : `${Math.round(size)} m ${g.offset < 0 ? "higher than" : "lower than"} ${name}`;
  return `${GRADE_WORD[g.grade]} ${when}`;
}

/** One short line of advice: the first badly timed step, or else what kept the next star away. */
export function tipFor(p: PilotState, level: Level, score: PilotScore): string | null {
  const chute = p.grades.parachute?.grade;
  if (chute === "early") return "Early parachute = landing short. Wait for the green.";
  if (chute === "late") return "Late parachute = landing long. Open on the green.";
  const shield = p.grades["heat-shield"]?.grade;
  if (shield === "early") return "Let the parachute slow you before the heat shield goes.";
  if (shield === "late") return "Drop the heat shield sooner, so the camera finds the spot in time.";
  const cut = p.grades["back-shell"]?.grade;
  if (cut === "blind") return "Wait for the camera fix (a chime, the ring appears) before cutting loose.";
  if (cut === "early") return "Cutting loose high burns more fuel.";
  if (cut === "late") return "Cutting loose low leaves little room to brake.";
  if (score.landed && (score.missM ?? 0) > level.spotRadiusM) return "Hold → (or ←) as soon as the engines fire, and let go over the ring.";
  if (score.stars === 2) return `For ★★★: under ${p.mission.touchdown.threeStarDescentMS} m/s with ${Math.round(GAME_RULES.threeStarFuelShare * 100)} % fuel left. Brake late, don't hover.`;
  return null;
}

/** Why it crashed, in a short line. */
export function crashReason(p: PilotState): string {
  if (p.parachuteS === null) return "No parachute: the thin air alone can't slow you enough.";
  if (p.backShellS === null) return "Never cut loose: the parachute alone lands far too fast.";
  if (p.fuelLeftMS <= 0) return "Out of fuel before the ground.";
  const td = p.touchdown;
  const safe = p.mission.touchdown;
  if ((td?.driftMS ?? 0) > safe.safeDriftMS && (td?.descentMS ?? 0) <= safe.safeDescentMS) {
    return `Sliding sideways at touchdown: let go of ← → before the ground, and the drift stops (safe under ${safe.safeDriftMS} m/s).`;
  }
  return `Too fast at touchdown: hold ↑ when the coach says Brake (safe under ${safe.safeDescentMS} m/s).`;
}

/** What the visitor should do now, in a line (sourced facts cite their page). */
export function pilotHint(r: PilotRun, tooFast: boolean, drifting: boolean): string {
  const p = r.pilot;
  const m = p.mission;
  const next = nextStaging(p);
  if (next === "parachute") return `${r.level.brief} Space opens the parachute: when you open it decides where you land. The green moment is ${m.name}'s own (${m.stagingSource}).`;
  if (next === "heat-shield") {
    return m.camera
      ? "Space drops the heat shield so the landing camera can see. It was built to work from about 4.2 to 2.2 km up and needs 5 s for its first fix (press kit p. 21–22)."
      : `Space drops the heat shield, as long after the parachute as ${m.heatShieldPlanned ? `planned for ${m.name}` : `${m.name}'s`}.`;
  }
  if (next === "back-shell") {
    const real = `${m.name} cut loose about ${(m.cutLooseM / 1000).toFixed(1)} km up (${m.cutLooseSource}).`;
    if (!m.camera) return `Space cuts loose and lights the engines. ${real}`;
    if (p.fixS !== null) return `Camera fix: the spot is marked. Space cuts loose and lights the engines. ${real}`;
    if (p.fixMissed) return "No camera fix: you won't see the spot. Space cuts loose and lights the engines.";
    return "The camera is looking for landmarks. Cut loose (Space) after its fix, or you land blind.";
  }
  if (p.stage === "free-fall") return "Cut loose. Engines starting…";
  if (p.fuelLeftMS <= 0) return "Out of fuel!";
  if (tooFast) return "Too fast for this height: hold ↑ to brake.";
  if (drifting) return "Sliding sideways near the ground: let go of ← and →, and the flight computer stops the drift.";
  if (p.skyCraneS !== null) return "Sky crane: the rover is going down on its cords. Keep it slow and steady.";
  if (p.fuelLeftMS < 0.2 * p.fuelBudgetMS) return "Fuel low: don't hover.";
  const td = m.touchdown;
  const limit = `Touch down under ${td.safeDescentMS} m/s (${td.limitsSource ? `${m.name}'s requirement, ${td.limitsSource}` : "game rule"}).`;
  const brake = r.level.autoBrake ? "The engines brake by themselves." : "Hold ↑ to brake.";
  return spotKnown(p)
    ? `${brake} Hold → or ← to fly towards the ring; let go and the drift stops. ${limit}`
    : `${brake} You don't know where the spot is: just land softly. ${limit}`;
}
