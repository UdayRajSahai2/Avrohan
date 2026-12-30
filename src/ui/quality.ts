// Keeps the picture moving on slow graphics: when frames take too long for a while, the 3D
// view is drawn a little smaller and scaled up. The page's text is not affected.
import { app } from "./state";

/** Slower than this on average (about 40 frames a second) is worth a step down. */
const SLOW_FRAME_S = 1 / 40;
const FRAMES_PER_CHECK = 45;
const STEP = 0.85;
const MIN_SCALE = 0.6;
/** Longer gaps are a hidden tab or a page still loading, not slow drawing. */
const PAUSE_S = 0.25;

let scale = 1;
let frames = 0;
let totalS = 0;

/** Counts one drawn frame. Only ever steps down: going back up would make the picture flicker between sizes. */
export function watchFrameTime(dtS: number) {
  if (dtS > PAUSE_S) {
    frames = totalS = 0;
    return;
  }
  frames++;
  totalS += dtS;
  if (frames < FRAMES_PER_CHECK) return;
  if (totalS / frames > SLOW_FRAME_S && scale > MIN_SCALE) {
    scale = Math.max(MIN_SCALE, scale * STEP);
    app.scene.setRenderScale(scale);
  }
  frames = totalS = 0;
}

/** Gives a newly opened scene the size already found to be fast enough. */
export const applyRenderScale = () => app.scene.setRenderScale(scale);
