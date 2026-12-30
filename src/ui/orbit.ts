// Looking around: drag, wheel, pinch or keys turn and zoom the camera about the vehicle.
// The replay only: in the game the side-on view is part of the controls.
import { NO_ORBIT, type Orbit } from "../scene/scene";
import { byId } from "./dom";
import { app } from "./state";

const TURN_DEG_PER_PX = 0.3;
const KEY_TURN_DEG = 10;
const KEY_ZOOM = 1.2;
const ZOOM_MIN = 0.45;
const ZOOM_MAX = 5;
const PITCH_MIN_DEG = -80;
const PITCH_MAX_DEG = 75;
const WHEEL_ZOOM_PER_PX = 0.0012;

const resetButton = byId<HTMLButtonElement>("view-reset");
let orbit: Orbit = NO_ORBIT;

const canTurn = () => !app.gameOn && (app.view === "chase" || app.view === "side");
const canZoom = () => !app.gameOn && app.view !== "ground";
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

function setOrbit(next: Orbit) {
  orbit = {
    yawDeg: next.yawDeg % 360,
    pitchDeg: clamp(next.pitchDeg, PITCH_MIN_DEG, PITCH_MAX_DEG),
    zoom: clamp(next.zoom, ZOOM_MIN, ZOOM_MAX),
  };
  app.scene.setOrbit(orbit);
  resetButton.hidden = orbit.yawDeg === 0 && orbit.pitchDeg === 0 && orbit.zoom === 1;
}
const turn = (yawDeg: number, pitchDeg: number) => setOrbit({ ...orbit, yawDeg: orbit.yawDeg + yawDeg, pitchDeg: orbit.pitchDeg + pitchDeg });
const zoomBy = (factor: number) => setOrbit({ ...orbit, zoom: orbit.zoom * factor });

/** Back to the view's own angle and distance, also for a scene that has just been made. */
export function resetOrbit() {
  setOrbit(NO_ORBIT);
}

/** Shift and an arrow turns; + and − zoom. True if the key was used. */
export function orbitKey(ev: KeyboardEvent): boolean {
  if (ev.shiftKey && canTurn()) {
    if (ev.key === "ArrowLeft") turn(-KEY_TURN_DEG, 0);
    else if (ev.key === "ArrowRight") turn(KEY_TURN_DEG, 0);
    else if (ev.key === "ArrowUp") turn(0, KEY_TURN_DEG);
    else if (ev.key === "ArrowDown") turn(0, -KEY_TURN_DEG);
    else return zoomKey(ev.key);
    return true;
  }
  return zoomKey(ev.key);
}
function zoomKey(key: string): boolean {
  if (!canZoom()) return false;
  if (key === "+" || key === "=") zoomBy(1 / KEY_ZOOM);
  else if (key === "-" || key === "_") zoomBy(KEY_ZOOM);
  else return false;
  return true;
}

/** Wires the pointer. The canvas is replaced with each landing, so the listeners sit on the page. */
export function initOrbit() {
  /** Fingers (or the mouse) now on the 3D view, by pointer id. */
  const down = new Map<number, { x: number; y: number }>();
  const spread = () => {
    const [a, b] = [...down.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const release = (ev: PointerEvent) => {
    down.delete(ev.pointerId);
    if (down.size === 0) document.body.classList.remove("looking");
  };

  document.addEventListener("pointerdown", (ev) => {
    if (ev.target !== app.canvas || ev.button !== 0 || !canZoom()) return;
    app.canvas.setPointerCapture(ev.pointerId);
    down.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (canTurn()) document.body.classList.add("looking");
  });
  document.addEventListener("pointermove", (ev) => {
    const last = down.get(ev.pointerId);
    if (!last) return;
    const before = spread();
    down.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (down.size === 1) {
      if (canTurn()) turn(-(ev.clientX - last.x) * TURN_DEG_PER_PX, (ev.clientY - last.y) * TURN_DEG_PER_PX);
    } else if (down.size === 2 && canZoom() && before > 0) {
      zoomBy(before / Math.max(spread(), 1));
    }
  });
  document.addEventListener("pointerup", release);
  document.addEventListener("pointercancel", release);
  document.addEventListener(
    "wheel",
    (ev) => {
      if (ev.target !== app.canvas || ev.ctrlKey || !canZoom()) return;
      // When the page itself has to scroll (zoomed in, or a tiny window), the wheel scrolls it.
      if (document.documentElement.scrollHeight > window.innerHeight + 1) return;
      ev.preventDefault();
      const px = ev.deltaMode === WheelEvent.DOM_DELTA_LINE ? ev.deltaY * 16 : ev.deltaY;
      zoomBy(Math.exp(px * WHEEL_ZOOM_PER_PX));
    },
    { passive: false },
  );
  resetButton.addEventListener("click", () => {
    resetOrbit();
    // The button is gone now: leave focus beside it.
    document.querySelector<HTMLInputElement>('input[name="view"]:checked')?.focus();
  });
}
