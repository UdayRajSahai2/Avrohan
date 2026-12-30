// What the page is showing, shared by the modules in src/ui/. Only stage.ts openLanding()
// changes the landing; replay.ts owns the clock fields; game/ sets gameOn.
import { type CameraView, type DescentScene } from "../scene/scene";
import { byId } from "./dom";
import { LANDINGS, type Landing, type LandingId, landingInUrl, type Mission } from "./landings";

/** Atmospheric entry: where the replay starts. */
export const T_START_S = 0;

/** A stand-in that draws nothing: before the first landing opens, and where WebGL can't start. */
export const NO_SCENE: DescentScene = {
  update() {},
  setView() {},
  setOrbit() {},
  earthIsUp: () => true,
  needsDraw: () => false,
  setTimes() {},
  setSpot() {},
  setShake() {},
  setFrameLift() {},
  setRenderScale() {},
  render() {},
  resize() {},
  dispose() {},
};

const firstId = landingInUrl();
const first = LANDINGS[firstId];

export const app: {
  landingId: LandingId;
  landing: Landing;
  mission: Mission;
  events: Mission["events"];
  /** Altitude and speed between events: the reconstructed track if the mission has one. */
  trackPoints: NonNullable<Mission["track"]>["points"] | Mission["events"];
  lightTimeS: number | null;
  tEndS: number;
  /** The replay clock, seconds after entry. */
  tS: number;
  playing: boolean;
  /** Replay seconds per real second. 1 is real time. */
  rate: number;
  /** The guided replay: captions on, and the speed set by their reading time instead of `rate`. */
  guided: boolean;
  /** The replay's camera; the game always uses the side view. */
  view: CameraView;
  scene: DescentScene;
  canvas: HTMLCanvasElement;
  gameOn: boolean;
} = {
  landingId: firstId,
  landing: first,
  mission: first.mission,
  events: first.mission.events,
  trackPoints: first.mission.track?.points ?? first.mission.events,
  lightTimeS: first.mission.one_way_light_time_s,
  tEndS: T_START_S,
  tS: T_START_S,
  playing: false,
  rate: 1,
  guided: false,
  view: "chase",
  scene: NO_SCENE,
  canvas: byId<HTMLCanvasElement>("scene"),
  gameOn: false,
};
