// The coach: a line and a bar above the vehicle saying what to do now. Its text is also
// announced to screen readers when a step's moment comes.
import { poweredTargetSpeedMS } from "../../flight/descent";
import { type PilotInput, spotKnown, type StagingCue, wheelsM } from "../../flight/pilot";
import { announce, byId, setStyle, setText } from "../dom";
import { type PilotRun, warpNow } from "./run";
import { capitalise, STAGE_LABEL } from "./text";

const coach = {
  box: byId<HTMLDivElement>("game-coach"),
  action: byId<HTMLSpanElement>("coach-action"),
  status: byId<HTMLSpanElement>("coach-status"),
  bar: byId<HTMLDivElement>("coach-bar"),
  good: byId<HTMLSpanElement>("coach-good"),
  perfect: byId<HTMLSpanElement>("coach-perfect"),
  marker: byId<HTMLSpanElement>("coach-marker"),
};

/** Half the width of the steering bar, in metres along the approach (chosen to fit the ~600 m left after cutting loose). */
const STEER_BAR_HALF_M = 800;

const pct = (v: number) => `${Math.max(0, Math.min(100, v)).toFixed(1)}%`;

export function hideCoach() {
  coach.box.hidden = true;
}

/** Shows the coach with one line and no bar. */
export function coachLine(action: string, status: string, tone: string) {
  coach.box.hidden = false;
  coach.bar.hidden = true;
  coach.box.dataset.tone = tone;
  setText(coach.action, action);
  setText(coach.status, status);
}

/**
 * The coach above the vehicle. In order: a warning (too fast, sliding, no fuel); the grade
 * of the last press; the next step with its timing bar; after cutting loose, a steering bar
 * with the spot in the middle and the vehicle as the marker, so → visibly moves it right.
 */
export function updateCoach(r: PilotRun, cue: StagingCue | null, input: PilotInput, nowMs: number, tooFast: boolean, drifting: boolean) {
  const p = r.pilot;
  if (r.over) return hideCoach();
  const powered = p.backShellS !== null;
  if (powered && p.fuelLeftMS <= 0) return coachLine("Out of fuel!", "", "late");
  const fb = r.feedback && nowMs < r.feedback.untilMs ? r.feedback : null;
  if (fb && !tooFast && !drifting) return coachLine(fb.text, "", fb.tone);
  if (powered) return steeringBar(r, input, tooFast, drifting);

  const showCue = cue !== null && (r.level.coach === "full" || (r.level.coach === "near" && cue.near));
  coach.box.hidden = !showCue;
  if (!showCue || !cue) return;
  coach.bar.hidden = false;
  coach.bar.dataset.mode = "timing";
  const label = STAGE_LABEL[cue.action];
  setText(coach.action, capitalise(label));
  // Cutting loose before the camera's fix lands blind, so the coach waits for it.
  const waitingForFix = cue.action === "back-shell" && p.mission.camera && p.fixS === null && !p.fixMissed;
  // "NOW" from the perfect zone on (and while a late press still counts as good), so a
  // press on the word is a perfect one; "almost" while the marker crosses the good zone.
  const inWindow = Math.abs(cue.remaining) <= cue.perfect || (cue.remaining < 0 && cue.remaining >= -cue.good);
  let status: string;
  let tone = "";
  if (waitingForFix) status = "· wait for the camera fix";
  else if (inWindow) {
    status = "· NOW";
    tone = "now";
  } else if (cue.remaining > 0 && cue.remaining <= cue.good) status = "· almost…";
  else if (cue.remaining < 0) {
    status = "· late: now!";
    tone = "late";
  } else if (cue.unit === "s") status = `· in ${Math.ceil(cue.remaining / warpNow(p))} s`;
  else status = `· in ${Math.round(cue.remaining)} m`;
  setText(coach.status, status);
  coach.box.dataset.tone = tone;
  // The bar spans 2.5 good windows either side; the marker slides in from the left.
  const spanHalf = cue.good * 2.5;
  const goodW = (cue.good / spanHalf) * 50;
  const perfectW = (cue.perfect / spanHalf) * 50;
  setStyle(coach.good, "left", pct(50 - goodW));
  setStyle(coach.good, "width", pct(2 * goodW));
  setStyle(coach.perfect, "left", pct(50 - perfectW));
  setStyle(coach.perfect, "width", pct(2 * perfectW));
  setStyle(coach.marker, "left", pct(50 - (cue.remaining / spanHalf) * 50));
  if (inWindow && !waitingForFix && r.nowAnnounced !== cue.action) {
    r.nowAnnounced = cue.action;
    announce(`Now: ${label}.`);
  }
}

/**
 * After cutting loose: where the vehicle is against the spot, along the approach, with
 * the most urgent thing to do (brake, let go of the steering) written above the bar.
 */
function steeringBar(r: PilotRun, input: PilotInput, tooFast: boolean, drifting: boolean) {
  const p = r.pilot;
  if (p.stage === "free-fall") return coachLine("Engines starting…", "", "");
  const fall = -p.verticalSpeedMS;
  if (!spotKnown(p)) {
    if (tooFast) return coachLine("Brake! hold ↑", `· falling ${fall.toFixed(0)} m/s`, "late");
    return coachLine(r.level.autoBrake ? "No fix" : "Brake with ↑", "· no fix: land anywhere softly", "");
  }
  const offM = p.downrangeKm * 1000;
  const radiusM = r.level.spotRadiusM;
  const over = Math.abs(offM) <= radiusM;
  const steering = input.side !== 0;
  // Braking advice against the real descent's speed for this height (descent.ts): a guide, not a rule.
  const guideMS = poweredTargetSpeedMS(p.mission.vehicle.powered, p.altitudeKm);
  const brakeHint = r.level.autoBrake
    ? "· auto-brake on"
    : fall > guideMS * 1.15 + 0.5
      ? "· brake ↑"
      : input.thrust && fall < guideMS * 0.6 && wheelsM(p) > 30
        ? "· ease off ↑"
        : "· speed OK";
  coach.box.hidden = false;
  coach.bar.hidden = false;
  coach.bar.dataset.mode = "steer";
  let action: string;
  let status: string;
  let tone = "";
  if (tooFast) {
    action = "Brake! hold ↑";
    status = `· falling ${fall.toFixed(0)} m/s`;
    tone = "late";
  } else if (drifting) {
    action = steering ? "Let go of ← →" : "Sliding sideways!";
    status = "· the computer stops the drift";
    tone = "late";
  } else if (p.skyCraneS !== null) {
    action = "Sky crane: steady";
    status = brakeHint;
  } else if (over) {
    action = "Over the spot";
    status = steering ? "· let go of ← →" : brakeHint;
    tone = "now";
  } else {
    action = `Hold ${offM < 0 ? "→" : "←"} ${Math.round(Math.abs(offM))} m`;
    status = brakeHint;
  }
  coach.box.dataset.tone = tone;
  setText(coach.action, action);
  setText(coach.status, status);
  const zoneW = (radiusM / STEER_BAR_HALF_M) * 50;
  setStyle(coach.good, "left", pct(50 - zoneW));
  setStyle(coach.good, "width", pct(2 * zoneW));
  setStyle(coach.perfect, "width", "0%");
  setStyle(coach.marker, "left", pct(50 + (offM / STEER_BAR_HALF_M) * 50));
}
