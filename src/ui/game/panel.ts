// The game panel's parts (level list, briefing, flight, result) and the briefing and result
// views. Each fills its part from plain values; game.ts decides what to show.
import { type Grade } from "../../flight/pilot";
import { announce, byId, listItems } from "../dom";
import { GRADE_WORD, stars } from "./text";

export const gamePanel = byId<HTMLElement>("game");
export const gameTitle = byId<HTMLHeadingElement>("game-title");
export const gameFlight = byId<HTMLDivElement>("game-flight");
export const gameLevels = byId<HTMLButtonElement>("game-levels");
export const gameLevelList = byId<HTMLOListElement>("game-level-list");
export const gameStart = byId<HTMLButtonElement>("game-start");
export const gameRetry = byId<HTMLButtonElement>("game-retry");
const gamePicker = byId<HTMLDivElement>("game-picker");
const gameBriefing = byId<HTMLDivElement>("game-briefing");
const gameResult = byId<HTMLDivElement>("game-result");
export const coachBox = byId<HTMLDivElement>("game-coach");

export function showPanel(part: "picker" | "briefing" | "flight" | "result") {
  gameBriefing.hidden = part !== "briefing";
  if (part !== "flight") coachBox.hidden = true;
  gamePicker.hidden = part !== "picker";
  gameFlight.hidden = part !== "flight";
  gameResult.hidden = part !== "result";
  gameLevels.hidden = part === "picker";
}

type BriefStep = { name: string; keys: "space" | "fly" | null; goal?: string };

const briefLine = byId<HTMLParagraphElement>("game-briefing-level");
const briefSteps = byId<HTMLOListElement>("brief-steps");
const briefTip = byId<HTMLParagraphElement>("brief-tip");
const briefWhy = byId<HTMLUListElement>("brief-why");

function kbd(text: string, label?: string) {
  const k = document.createElement("kbd");
  k.textContent = text;
  if (label) k.setAttribute("aria-label", label);
  return k;
}
function span(className: string, text: string) {
  const s = document.createElement("span");
  s.className = className;
  s.textContent = text;
  return s;
}

function stepTile(step: BriefStep, i: number): HTMLLIElement {
  const li = document.createElement("li");
  const n = span("step-n", String(i + 1));
  n.setAttribute("aria-hidden", "true");
  li.append(n, span("step-name", step.name));
  if (step.keys === "space") li.append(kbd("Space"), span("step-touch", "tap"));
  if (step.keys === "fly") {
    const keys = span("step-keys", "");
    if (step.name.startsWith("Brake")) keys.append(kbd("↑", "Up arrow"));
    keys.append(kbd("←", "Left arrow"), kbd("→", "Right arrow"));
    li.append(keys, span("step-touch", "hold"));
  }
  if (step.goal) li.append(span("step-goal", step.goal));
  return li;
}

/** Fills and shows the briefing: a line, the step tiles, the tip and the folded reasons. */
export function showBriefing(line: string, steps: BriefStep[], tip: string, why: string[]) {
  briefLine.textContent = line;
  briefSteps.replaceChildren(...steps.map(stepTile));
  // "green" in the tip is coloured like the timing bar's green zone.
  briefTip.replaceChildren(...tip.split(/(green)/).map((part) => (part === "green" ? span("tip-green", part) : document.createTextNode(part))));
  briefWhy.replaceChildren(...listItems(why));
  showPanel("briefing");
  gameStart.focus();
}

interface ResultView {
  title: string;
  stars: number | null;
  /** Big numbers: label and value. */
  stats: [string, string][];
  /** One chip per staging step. */
  grades: { step: string; grade: Grade | null }[];
  /** The one line worth reading. */
  tip: string | null;
  /** The full, sourced account: inside "Details and sources". */
  lines: string[];
}

const resultTitle = byId<HTMLHeadingElement>("game-result-title");
const resultStars = byId<HTMLParagraphElement>("game-stars");
const resultLines = byId<HTMLUListElement>("game-result-lines");
const resultStats = byId<HTMLDListElement>("game-stats");
const resultGrades = byId<HTMLUListElement>("game-grades");
const resultTip = byId<HTMLParagraphElement>("game-tip");
const gameNext = byId<HTMLButtonElement>("game-next");

/** Fills and shows the result, with a "next" button when there is somewhere to go. */
export function showResult(view: ResultView, next: (() => void) | null, nextLabel: string) {
  resultTitle.textContent = view.title;
  resultStars.textContent = view.stars === null ? "" : stars(view.stars);
  resultStats.replaceChildren(
    ...view.stats.map(([label, value]) => {
      const div = document.createElement("div");
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      div.append(dt, dd);
      return div;
    }),
  );
  resultGrades.replaceChildren(
    ...view.grades.map(({ step, grade }) => {
      const li = document.createElement("li");
      li.className = `grade grade-${grade ?? "never"}`;
      li.textContent = `${step} · ${grade ? GRADE_WORD[grade].replace("!", "") : "never"}`;
      return li;
    }),
  );
  resultGrades.hidden = view.grades.length === 0;
  resultTip.textContent = view.tip ?? "";
  resultTip.hidden = view.tip === null;
  resultLines.replaceChildren(...listItems(view.lines));
  gameNext.hidden = next === null;
  gameNext.textContent = nextLabel;
  gameNext.onclick = next;
  showPanel("result");
  announce(view.title);
  (next ? gameNext : gameRetry).focus();
}
