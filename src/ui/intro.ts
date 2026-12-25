// The intro window: what this site is, told for the landing on show. Opens by itself on
// the first visit only; "What is this?" in the top bar brings it back.
import { byId } from "./dom";
import { openGame } from "./game/game";
import { pause, playGuided } from "./replay";
import { app } from "./state";
import { readStored, writeStored } from "./storage";

const SEEN_KEY = "avrohan.intro.v2";
const dialog = byId<HTMLDialogElement>("intro");

/** Whether the window is open (it has the keys then). */
export const introOpen = () => dialog.open;

function openIntro() {
  const { intro } = app.mission;
  pause();
  byId<HTMLHeadingElement>("intro-title").textContent = intro.title;
  byId<HTMLParagraphElement>("intro-mission").textContent = intro.mission;
  byId<HTMLParagraphElement>("intro-stakes").textContent = intro.stakes;
  byId<HTMLParagraphElement>("intro-problem").textContent = intro.problem;
  byId<HTMLParagraphElement>("intro-source").textContent = `Source: ${intro.source}`;
  dialog.showModal();
}

/** Wires the window, and opens it if this browser hasn't seen it. Call once a landing is on show. */
export function initIntro() {
  byId<HTMLButtonElement>("intro-open").addEventListener("click", openIntro);
  byId<HTMLButtonElement>("intro-close").addEventListener("click", () => dialog.close());
  byId<HTMLButtonElement>("intro-watch").addEventListener("click", () => {
    dialog.close();
    playGuided();
  });
  byId<HTMLButtonElement>("intro-game").addEventListener("click", () => {
    dialog.close();
    openGame();
  });
  dialog.addEventListener("close", () => writeStored(SEEN_KEY, true));
  if (readStored(SEEN_KEY) !== true) openIntro();
}
