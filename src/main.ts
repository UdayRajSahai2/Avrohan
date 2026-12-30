// Page wiring: the styles, the landing switch, and the frame loop. The parts live in src/ui/:
// replay.ts (the real landing), intro.ts (the first-visit window), game/ (Land it yourself), compare-dialog.ts, stage.ts (the
// 3D view and openLanding), landings.ts (the mission files). The look is in src/styles/,
// with every colour, size and space in src/styles/tokens.css.
import "./styles/index.css";
import { compareOpen, initCompare } from "./ui/compare-dialog";
import { closeGame, gameFrame, initGame, openGame, updateFrameLift } from "./ui/game/game";
import { initIntro, introOpen } from "./ui/intro";
import { isLandingId, landingInUrl } from "./ui/landings";
import { initOrbit } from "./ui/orbit";
import { watchFrameTime } from "./ui/quality";
import { initReplay, missionLinks, replayFrame, updateCaptionLift } from "./ui/replay";
import { openLanding } from "./ui/stage";
import { app } from "./ui/state";

/** Longest step one frame may take, so a background tab doesn't jump to the end. */
const MAX_FRAME_S = 0.1;

const dialogOpen = () => compareOpen() || introOpen();
initReplay(() => dialogOpen() || app.gameOn, openGame);
initOrbit();
initCompare();
initGame(dialogOpen);

/** Leaves the game if it is open, then shows the landing. */
function switchLanding(id: Parameters<typeof openLanding>[0]) {
  closeGame();
  openLanding(id);
}

// Landing switch: ordinary links (they work in a new tab, and the address names the landing),
// but a plain click swaps the landing in place instead of reloading the page.
missionLinks.forEach((a) => {
  a.addEventListener("click", (ev) => {
    if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
    const id = new URL(a.href).searchParams.get("mission");
    if (!isLandingId(id)) return;
    ev.preventDefault();
    if (id === app.landingId) return;
    history.pushState(null, "", a.href);
    switchLanding(id);
  });
});
window.addEventListener("popstate", () => {
  const id = landingInUrl();
  if (id !== app.landingId) switchLanding(id);
});
window.addEventListener("resize", () => {
  app.scene.resize();
  updateFrameLift();
  updateCaptionLift();
});

openLanding(app.landingId);
initIntro();

let last = performance.now();
function frame(now: number) {
  if (app.playing || app.gameOn) watchFrameTime((now - last) / 1000);
  const dtS = Math.min((now - last) / 1000, MAX_FRAME_S);
  last = now;
  if (app.gameOn) gameFrame(dtS);
  else replayFrame(dtS);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
