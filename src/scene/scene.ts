import * as THREE from "three";
import { dustAt, type EdlTimes, vehiclePoseAt } from "./choreography";
import { createDust } from "./dust";
import { createEarthMark } from "./earth";
import { marsSkyAt } from "./ephemeris";
import { createMars, type LocalAxes, loadColourMap, localAxes, MARS_RADIUS_KM, type MarsMap, siteUpRotation } from "./mars";
import { createRocks } from "./rocks";
import { createSky, createSkyReflections } from "./sky";
import { createStars } from "./stars";
import { loadTerrain } from "./terrain";
import { createVehicle, type VehicleSpec } from "./vehicle";

/**
 * Where the camera is: following the vehicle, beside it, on the ground watching it come
 * down, or in front of it looking back past it to Earth.
 */
export type CameraView = "chase" | "side" | "ground" | "earth";

/** How far the visitor has turned and zoomed the camera around the vehicle. */
export interface Orbit {
  yawDeg: number;
  pitchDeg: number;
  /** Distance as a multiple of the view's own. */
  zoom: number;
}
export const NO_ORBIT: Orbit = { yawDeg: 0, pitchDeg: 0, zoom: 1 };

/** Where the vehicle is at a moment of the replay. */
export interface VehicleState {
  tS: number;
  /** Rover wheels above the ground. */
  altitudeKm: number;
  /** Over the ground, planetocentric. */
  latDeg: number;
  lonDegEast: number;
  /** Direction of travel: over the ground from north through east, and below the horizontal. */
  headingDeg: number;
  flightPathDeg: number;
}

export interface DescentScene {
  update(state: VehicleState): void;
  /** Changes the camera, easing over from the last one unless the visitor asks for reduced motion. */
  setView(view: CameraView): void;
  /** Turns and zooms around the vehicle (chase and side views; zoom only in the Earth view). */
  setOrbit(orbit: Orbit): void;
  /** Whether Earth was above the horizon, seen from the camera, at the last update. */
  earthIsUp(): boolean;
  /** Whether the picture has changed for a reason other than a new `update` state (terrain arriving, a resize, a camera move). */
  needsDraw(): boolean;
  /** Replaces the event times the vehicle's parts follow (the game decides them as it goes). */
  setTimes(times: EdlTimes): void;
  /** The game's landing spot: a ring on the ground, or null for none. */
  setSpot(spot: { latDeg: number; lonDegEast: number; radiusM: number } | null): void;
  /** Camera shake, in metres (0 for none); ignored for visitors who ask for reduced motion. */
  setShake(amountM: number): void;
  /**
   * Raises the picture by this many CSS pixels (0 for none), so the vehicle stays clear of a
   * panel along the bottom. `freePx` is the height left free for it: where that is short, the
   * view widens so the whole vehicle still fits.
   */
  setFrameLift(liftPx: number, freePx?: number): void;
  /** Draws at this share of full resolution (1 for full), for slow graphics. */
  setRenderScale(scale: number): void;
  render(): void;
  resize(): void;
  /** Frees the GPU (the WebGL context is released) and ignores terrain that arrives later. */
  dispose(): void;
}

export interface DescentSceneOptions {
  /** Landing site, planetocentric. */
  siteLatDeg: number;
  siteLonDegEast: number;
  marsMap: MarsMap;
  /** Real terrain around the site (optional): base URL, manifest path, and a callback told when it is in or has failed. */
  terrain?: { baseUrl: string; manifestFile: string; onStatus?: (status: "ready" | "failed") => void };
  times: EdlTimes;
  /** What to build: sky crane or lander, and its sizes. */
  vehicle: VehicleSpec;
  /** The visitor's reduced-motion setting, read live (a MediaQueryList fits). */
  reducedMotion: { readonly matches: boolean };
  /** Overall direction of the approach (from north through east), for placing the cameras. */
  approachHeadingDeg: number;
  /** The game's landing-spot ring, as a CSS colour (the page's accent token). */
  spotColour: string;
  /** Touchdown at Mars in UTC milliseconds: places the Sun, Earth and stars. */
  skyUtcMs: number;
  starsUrl: string;
  /** Colour and font of Earth's label, from the page's tokens. */
  labelColour: string;
  labelFont: string;
}

const M_TO_KM = 0.001;
/** The game's landing-spot ring sits just above the ground (chosen by eye). */
const SPOT_LIFT_M = 0.5;
/** How strongly the vehicle reflects the sky and ground (chosen by eye). */
const VEHICLE_REFLECTION_STRENGTH = 0.45;
const CAMERA_FAR_KM = 4000;

// Chase camera: behind the vehicle and off to one side, a little above, relative to the
// approach direction, so the vehicle crosses the frame; on the side the Sun lights.
// A viewing choice.
const CAMERA_FROM_APPROACH_DEG = 130;
const CAMERA_ELEVATION_DEG = 12;
const CAMERA_MIN_ABOVE_GROUND_M = 1.6;
const CHASE_FOV_DEG = 45;

// Side view: square on to the approach (its right-hand side, which the afternoon Sun
// lights), nearly level, a little further back so separating parts stay in frame.
const SIDE_FROM_APPROACH_DEG = 90;
const SIDE_ELEVATION_DEG = 4;
const SIDE_DISTANCE_SCALE = 1.4;

// Ground view: an imaginary tracking camera on the crater floor, 4 km south-southwest of
// the landing spot, 3 m up, zooming so the vehicle fills about as much of the frame as in
// the chase view. No such camera existed; the viewpoint is a choice (see known limits).
// Earth view: in front of the vehicle on the side away from Earth, looking straight at
// Earth, with the vehicle to the right of it and a little low. A viewing choice.
const EARTH_ASIDE = 0.3;
const EARTH_BELOW = 0.06;
const EARTH_DISTANCE_SCALE = 1.25;
/** Stars and Earth are drawn this far away: inside the far plane, beyond any horizon seen here. */
const SKY_DISTANCE_KM = CAMERA_FAR_KM * 0.85;

/** How much of the frame's height the tallest stack (the parachute) fills. */
const FRAME_FILLED = 0.78;
const MAX_WIDEN = 2;
/** A field of view that shows `times` as much, on a flat picture. */
const widen = (fovDeg: number, times: number) =>
  times === 1 ? fovDeg : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2) * times));

/** Moving to another camera takes this long. */
const VIEW_BLEND_S = 1.1;
/** The camera never tips closer than this to straight up or down. */
const MAX_PITCH_DEG = 85;

const GROUND_CAMERA_AZIMUTH_DEG = 200;
const GROUND_CAMERA_DISTANCE_KM = 4;
const GROUND_CAMERA_EYE_M = 3;
/** Visible frame height relative to the chase distance (2 tan 22.5° ≈ 0.83). */
const FRAME_PER_CHASE_DISTANCE = 2 * Math.tan(THREE.MathUtils.degToRad(CHASE_FOV_DEG / 2));
const GROUND_MIN_FOV_DEG = 1;
const GROUND_MAX_FOV_DEG = 50;

/** Scene direction for an azimuth (from north, through east) and elevation in a local frame. */
function localDirection(axes: LocalAxes, azimuthDeg: number, elevationDeg: number, out = new THREE.Vector3()) {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  return out
    .set(0, 0, 0)
    .addScaledVector(axes.north, Math.cos(el) * Math.cos(az))
    .addScaledVector(axes.east, Math.cos(el) * Math.sin(az))
    .addScaledVector(axes.up, Math.sin(el))
    .normalize();
}

/** A ring drawn at a fixed size on screen: marks the vehicle when it is too far away to see. */
function createTrackingMark(): THREE.Sprite {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const ring = Math.max(0, 1 - Math.abs(r - 0.82) / 0.07);
      data.set([255, 230, 200, Math.round(255 * ring)], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.needsUpdate = true;
  const mark = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: false, fog: false, transparent: true, opacity: 0.85 }),
  );
  mark.renderOrder = 10;
  mark.visible = false;
  return mark;
}
/** Below this size on screen (pixels), the tracking mark is shown in the ground view. */
const MARK_BELOW_PX = 14;
/** Size of the tracking mark, as a fraction of the view's height. */
const MARK_HEIGHT_FRACTION = 0.05;
/** Rough size of the vehicle for that test (the aeroshell is 4.5 m across). */
const VEHICLE_SIZE_M = 5;

// Scale: 1 scene unit = 1 km, y up, the landing site at the origin on the surface.
export function createDescentScene(canvas: HTMLCanvasElement, options: DescentSceneOptions): DescentScene {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
    // Near plane is decimetres, far plane thousands of km.
    logarithmicDepthBuffer: true,
  });
  let renderScale = 1;
  // Cap pixel ratio so the GTX 1050 stays smooth on high-DPI screens.
  const setPixelRatio = () => renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5) * renderScale);
  setPixelRatio();
  let times = options.times;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  // r187 removed PCFSoftShadowMap; PCFShadowMap is the soft-edged option now.
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const toScene = siteUpRotation(options.siteLatDeg, options.siteLonDegEast);
  const siteAxes = localAxes(options.siteLatDeg, options.siteLonDegEast, toScene);
  // The real sky at touchdown, held still for the few minutes of the descent (Mars turns
  // under 2° in that time).
  const marsSky = marsSkyAt(options.skyUtcMs);
  const sunDir = marsSky.sun.applyQuaternion(toScene);
  const earthDir = marsSky.earth.applyQuaternion(toScene);
  const sunAzimuthDeg = THREE.MathUtils.radToDeg(Math.atan2(sunDir.dot(siteAxes.east), sunDir.dot(siteAxes.north)));
  const sunToRight = Math.sin(THREE.MathUtils.degToRad(sunAzimuthDeg - options.approachHeadingDeg)) >= 0;
  const chaseFromApproachDeg = sunToRight ? CAMERA_FROM_APPROACH_DEG : -CAMERA_FROM_APPROACH_DEG;
  const groundSpot = localDirection(siteAxes, GROUND_CAMERA_AZIMUTH_DEG, 0).multiplyScalar(GROUND_CAMERA_DISTANCE_KM);
  let view: CameraView = "chase";
  let orbit = NO_ORBIT;
  let stale = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CHASE_FOV_DEG, 1, 0.0003, CAMERA_FAR_KM);

  const sky = createSky(CAMERA_FAR_KM * 0.9);
  scene.add(sky.mesh);
  const stars = createStars(options.starsUrl, SKY_DISTANCE_KM, toScene.clone().multiply(marsSky.fromEquatorial), () => {
    stale = true;
  });
  const earth = createEarthMark(options.labelColour, options.labelFont);
  scene.add(stars.points, earth.group);
  const fog = new THREE.Fog(sky.hazeColor, 30, 1500);
  scene.fog = fog;

  const sun = new THREE.DirectionalLight(0xfff1e0, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // A tight shadow box around the vehicle, in km.
  const shadowCam = sun.shadow.camera;
  shadowCam.left = -0.06;
  shadowCam.right = 0.06;
  shadowCam.top = 0.06;
  shadowCam.bottom = -0.06;
  shadowCam.near = 0.001;
  shadowCam.far = 0.4;
  sun.shadow.bias = -0.0004;
  // 6 cm: clears the stripes a low Sun makes along the back shell's cone.
  sun.shadow.normalBias = 0.00006;
  scene.add(sun, sun.target);
  // Fill: dusty sky light from above, warm bounce from the ground.
  scene.add(new THREE.HemisphereLight(0xe0bf9c, 0x6b4030, 0.9));

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const regionTexture = loadColourMap(options.marsMap.url, maxAnisotropy);
  regionTexture.then(
    () => {
      // After the material's own handler has taken the map.
      queueMicrotask(() => (stale = true));
    },
    () => undefined, // reported where the map is used
  );
  const mars = createMars(options.siteLatDeg, options.siteLonDegEast, options.marsMap, regionTexture);
  scene.add(mars.mesh);

  const rocks = createRocks();
  rocks.mesh.scale.setScalar(M_TO_KM);
  scene.add(rocks.mesh);

  // Ground height under a scene point, and terrain height above the globe at a place:
  // the smooth globe until the terrain arrives.
  let disposed = false;
  let groundKmAt = (xKm: number, zKm: number) => Math.sqrt(MARS_RADIUS_KM ** 2 - xKm ** 2 - zKm ** 2) - MARS_RADIUS_KM;
  let surfaceKmAt = (_latDeg: number, _lonDegEast: number) => 0;
  if (options.terrain) {
    loadTerrain(options.terrain.baseUrl, options.terrain.manifestFile, options.marsMap, regionTexture, maxAnisotropy).then(
      (terrain) => {
        if (disposed) return;
        scene.add(terrain.mesh);
        mars.hide(terrain.box);
        groundKmAt = terrain.groundKmAt;
        surfaceKmAt = terrain.surfaceKmAt;
        stale = true;
        rocks.settle((xM, zM) => terrain.groundKmAt(xM * M_TO_KM, zM * M_TO_KM) / M_TO_KM);
        options.terrain?.onStatus?.("ready");
      },
      (err: unknown) => {
        if (disposed) return;
        console.warn("Terrain failed to load; showing the smooth globe.", err);
        options.terrain?.onStatus?.("failed");
      },
    );
  }

  const dust = createDust();
  dust.points.scale.setScalar(M_TO_KM);
  scene.add(dust.points);

  const vehicle = createVehicle(options.vehicle);
  const landing = options.vehicle.landing;
  vehicle.group.scale.setScalar(M_TO_KM);
  // Sky and ground reflected in the vehicle's paint, foil and metal (the hemisphere light
  // still supplies most of the soft fill).
  const reflections = createSkyReflections(renderer, sunDir);
  vehicle.group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
      o.material.envMap = reflections;
      o.material.envMapIntensity = VEHICLE_REFLECTION_STRENGTH;
    }
  });
  scene.add(vehicle.group);

  // The game's landing spot: a flat ring, unit radius, scaled to the level's spot. Lit by
  // nothing and kept out of the fog, so it reads as a marker, not as part of the ground.
  const spotRing = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1, 96),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(options.spotColour), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false }),
  );
  spotRing.visible = false;
  scene.add(spotRing);
  let spot: { latDeg: number; lonDegEast: number; radiusM: number } | null = null;
  const spotAxes: LocalAxes = { up: new THREE.Vector3(), north: new THREE.Vector3(), east: new THREE.Vector3() };
  const RING_NORMAL = new THREE.Vector3(0, 0, 1);
  let shakeM = 0;
  const shake = new THREE.Vector3();
  // Shifting the view window down by the lift draws everything that much higher on screen.
  // https://threejs.org/docs/#PerspectiveCamera.setViewOffset
  let frameLiftPx = 0;
  let frameFreePx = Number.POSITIVE_INFINITY;
  const applyFrameLift = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (frameLiftPx > 0 && w > 0 && h > 0) camera.setViewOffset(w, h, 0, frameLiftPx, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };

  const mark = createTrackingMark();
  scene.add(mark);

  // Moving between cameras: where the last picture was taken from, relative to the vehicle.
  const from = { offset: new THREE.Vector3(), turn: new THREE.Quaternion(), fovDeg: CHASE_FOV_DEG };
  let blendStartMs: number | null = null;
  let drawnOnce = false;
  const blendDir = new THREE.Vector3();
  const blendTurn = new THREE.Quaternion();
  const lookAt = new THREE.Vector3();
  let earthUp = true;
  const onContextRestored = () => {
    stale = true;
  };
  canvas.addEventListener("webglcontextrestored", onContextRestored);

  const aim = new THREE.Vector3();
  const axes: LocalAxes = { up: new THREE.Vector3(), north: new THREE.Vector3(), east: new THREE.Vector3() };
  const travel = new THREE.Vector3();
  const vehicleDown = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const cameraUp = new THREE.Vector3();
  const skyTurn = new THREE.Quaternion();
  const sunInSky = new THREE.Vector3();
  const centre = new THREE.Vector3(0, -MARS_RADIUS_KM, 0);
  const DOWN = new THREE.Vector3(0, -1, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  return {
    update({ tS, altitudeKm, latDeg, lonDegEast, headingDeg, flightPathDeg }) {
      const altKm = Math.max(altitudeKm, 0);
      const pose = vehiclePoseAt(times, tS, landing);
      // Deterministic flicker from time, so scrubbing shows the same frame each time; held
      // steady for visitors who ask for reduced motion (it pulses about 6 times a second).
      const flicker = options.reducedMotion.matches ? 0.5 : 0.5 + 0.5 * Math.sin(tS * 37) * Math.sin(tS * 23.3);

      // Place the vehicle over its point on the curved surface, at its height above the ground.
      localAxes(latDeg, lonDegEast, toScene, axes);
      const radiusKm = MARS_RADIUS_KM + surfaceKmAt(latDeg, lonDegEast) + altKm;
      vehicle.group.position.copy(centre).addScaledVector(axes.up, radiusKm);
      // Point it: heat shield into the direction of travel (the parachute trails behind),
      // turning upright for powered descent. Roll is not modelled.
      localDirection(axes, headingDeg, flightPathDeg, travel);
      vehicleDown.copy(travel).lerp(offset.copy(axes.up).negate(), pose.upright).normalize();
      vehicle.group.quaternion.setFromUnitVectors(DOWN, vehicleDown);
      vehicle.apply(pose, flicker, options.reducedMotion.matches ? 0 : tS);
      dust.update(tS, dustAt(pose, altKm / M_TO_KM, landing));

      aim.copy(vehicle.group.position).addScaledVector(axes.up, pose.cameraAimM * M_TO_KM);
      lookAt.copy(aim);
      let fovDeg = CHASE_FOV_DEG;
      if (view === "ground") {
        camera.position.set(groundSpot.x, groundKmAt(groundSpot.x, groundSpot.z) + GROUND_CAMERA_EYE_M * M_TO_KM, groundSpot.z);
        // Zoom so the frame is as tall as the chase view's, at whatever distance the vehicle is.
        const frameKm = pose.cameraDistanceM * FRAME_PER_CHASE_DISTANCE * M_TO_KM;
        const fov = THREE.MathUtils.radToDeg(2 * Math.atan(frameKm / 2 / camera.position.distanceTo(aim)));
        fovDeg = THREE.MathUtils.clamp(fov, GROUND_MIN_FOV_DEG, GROUND_MAX_FOV_DEG);
      } else {
        if (view === "earth") {
          const distanceKm = pose.cameraDistanceM * M_TO_KM * EARTH_DISTANCE_SCALE * orbit.zoom;
          offset.crossVectors(earthDir, axes.up).normalize(); // to the right of Earth
          camera.position
            .copy(aim)
            .addScaledVector(earthDir, -distanceKm)
            .addScaledVector(offset, -EARTH_ASIDE * distanceKm)
            .addScaledVector(axes.up, EARTH_BELOW * distanceKm);
        } else {
          const side = view === "side";
          const distanceKm = pose.cameraDistanceM * M_TO_KM * (side ? SIDE_DISTANCE_SCALE : 1) * orbit.zoom;
          const azimuthDeg = options.approachHeadingDeg + (side ? SIDE_FROM_APPROACH_DEG : chaseFromApproachDeg) + orbit.yawDeg;
          const elevationDeg = (side ? SIDE_ELEVATION_DEG : CAMERA_ELEVATION_DEG) + orbit.pitchDeg;
          localDirection(axes, azimuthDeg, THREE.MathUtils.clamp(elevationDeg, -MAX_PITCH_DEG, MAX_PITCH_DEG), offset);
          camera.position.copy(aim).addScaledVector(offset, distanceKm);
        }
        camera.position.y = Math.max(
          camera.position.y,
          groundKmAt(camera.position.x, camera.position.z) + CAMERA_MIN_ABOVE_GROUND_M * M_TO_KM,
        );
        if (view === "earth") lookAt.copy(camera.position).add(earthDir);
      }
      // On a portrait screen, widen the view so the frame is at least as wide as it is tall
      // would be on a square one: the parachute and the sky crane stay in frame on a phone.
      if (camera.aspect < 1) {
        fovDeg = widen(fovDeg, 1 / camera.aspect);
      }
      const framePx = Math.min(canvas.clientWidth, canvas.clientHeight);
      fovDeg = widen(fovDeg, THREE.MathUtils.clamp((FRAME_FILLED * framePx) / frameFreePx, 1, MAX_WIDEN));
      // Keep the camera's "up" the local vertical, so the horizon stays level anywhere on Mars.
      camera.up.copy(cameraUp.copy(camera.position).sub(centre).normalize());
      camera.lookAt(lookAt);
      if (blendStartMs !== null) {
        const t = (performance.now() - blendStartMs) / 1000 / VIEW_BLEND_S;
        if (t >= 1) blendStartMs = null;
        else {
          const f = t * t * (3 - 2 * t);
          // Swing round the vehicle rather than cutting through it: turn the direction, ease the distance.
          offset.copy(camera.position).sub(aim);
          const distance = THREE.MathUtils.lerp(from.offset.length(), offset.length(), f);
          blendDir.copy(from.offset).normalize();
          blendTurn.setFromUnitVectors(blendDir, offset.normalize());
          skyTurn.identity().slerp(blendTurn, f);
          camera.position.copy(aim).addScaledVector(blendDir.applyQuaternion(skyTurn), distance);
          camera.position.y = Math.max(
            camera.position.y,
            groundKmAt(camera.position.x, camera.position.z) + CAMERA_MIN_ABOVE_GROUND_M * M_TO_KM,
          );
          blendTurn.copy(camera.quaternion);
          camera.quaternion.copy(from.turn).slerp(blendTurn, f);
          fovDeg = THREE.MathUtils.lerp(from.fovDeg, fovDeg, f);
          cameraUp.copy(camera.position).sub(centre).normalize();
        }
      }
      if (camera.fov !== fovDeg) {
        camera.fov = fovDeg;
        camera.updateProjectionMatrix();
      }
      // Engine shake: a small, fast, deterministic wobble of the whole view.
      if (shakeM > 0 && !options.reducedMotion.matches) {
        shake.set(Math.sin(tS * 91.7), Math.sin(tS * 73.1 + 1.3), Math.sin(tS * 57.9 + 2.1)).multiplyScalar(shakeM * M_TO_KM);
        camera.position.add(shake);
      }
      if (spot) {
        // Placed every frame: the terrain (and with it the ground height) may arrive late.
        localAxes(spot.latDeg, spot.lonDegEast, toScene, spotAxes);
        const groundKm = MARS_RADIUS_KM + surfaceKmAt(spot.latDeg, spot.lonDegEast) + SPOT_LIFT_M * M_TO_KM;
        spotRing.position.copy(centre).addScaledVector(spotAxes.up, groundKm);
        spotRing.quaternion.setFromUnitVectors(RING_NORMAL, spotAxes.up);
        spotRing.scale.setScalar(spot.radiusM * M_TO_KM);
      }

      // In the ground view, ring the vehicle when it is only a few pixels across.
      const distanceKm = camera.position.distanceTo(aim);
      const vehiclePx = ((VEHICLE_SIZE_M * M_TO_KM) / distanceKm / THREE.MathUtils.degToRad(camera.fov)) * canvas.clientHeight;
      mark.visible = view === "ground" && vehiclePx < MARK_BELOW_PX;
      mark.position.copy(aim);
      // With sizeAttenuation off, a sprite's screen size still scales with 1 / tan(fov / 2),
      // so undo the zoom to keep the ring the same size on screen.
      mark.scale.setScalar(2 * MARK_HEIGHT_FRACTION * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));

      sun.target.position.copy(aim);
      sun.position.copy(aim).addScaledVector(sunDir, 0.2);

      // Sky: turned so its "up" is the local vertical at the camera, with the camera's altitude.
      const cameraAltKm = camera.position.distanceTo(centre) - MARS_RADIUS_KM;
      sky.mesh.position.copy(camera.position);
      sky.mesh.quaternion.copy(skyTurn.setFromUnitVectors(Y, cameraUp));
      sky.update(cameraAltKm, sunInSky.copy(sunDir).applyQuaternion(skyTurn.invert()), MARS_RADIUS_KM);
      fog.color.copy(sky.hazeColor);
      // The stars go as the sky brightens, well before it looks like day; Earth, brighter, a little later.
      const dark = 1 - sky.airAmount();
      stars.points.position.copy(camera.position);
      stars.setVisible(THREE.MathUtils.smoothstep(dark, 0.8, 0.98)); // gone below about 18 km
      earth.group.position.copy(camera.position).addScaledVector(earthDir, SKY_DISTANCE_KM);
      earth.update(view === "earth", 1 - dark ** 3, camera.fov);
      const horizonDip = Math.acos(Math.min(1, MARS_RADIUS_KM / (MARS_RADIUS_KM + Math.max(cameraAltKm, 0))));
      earthUp = Math.asin(THREE.MathUtils.clamp(earthDir.dot(cameraUp), -1, 1)) > -horizonDip;
      // Dust haze scaled to the distance of the horizon, sqrt(2 R h): the horizon always
      // softens into the sky, from orbit-like heights down to the rover's mast (stylised).
      const horizonKm = Math.sqrt(2 * MARS_RADIUS_KM * Math.max(cameraAltKm, 0.001));
      fog.near = Math.max(0.3, 0.05 * horizonKm);
      fog.far = Math.max(4, 1.6 * horizonKm);
      if (view === "ground") {
        // Looking up through ever thinner air: keep the vehicle out of the low-level haze.
        fog.near = Math.max(fog.near, 0.8 * distanceKm);
        fog.far = Math.max(fog.far, 3 * distanceKm);
      }
    },
    setView(next) {
      if (next === view) return;
      // The ground camera can be hundreds of kilometres off, so to and from it is a cut.
      const cut = !drawnOnce || options.reducedMotion.matches || next === "ground" || view === "ground";
      if (!cut) {
        from.offset.copy(camera.position).sub(aim);
        from.turn.copy(camera.quaternion);
        from.fovDeg = camera.fov;
      }
      blendStartMs = cut ? null : performance.now();
      view = next;
      stale = true;
    },
    setOrbit(next) {
      orbit = next;
      stale = true;
    },
    earthIsUp: () => earthUp,
    needsDraw: () => stale || blendStartMs !== null,
    setSpot(next) {
      spot = next;
      spotRing.visible = next !== null;
      stale = true;
    },
    setFrameLift(liftPx, freePx = Number.POSITIVE_INFINITY) {
      if (liftPx === frameLiftPx && freePx === frameFreePx) return;
      frameLiftPx = liftPx;
      frameFreePx = freePx;
      applyFrameLift();
      stale = true;
    },
    setShake(amountM) {
      shakeM = amountM;
    },
    setTimes(next) {
      times = next;
      stale = true;
    },
    render() {
      renderer.render(scene, camera);
      stale = false;
      drawnOnce = true;
    },
    dispose() {
      disposed = true;
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      renderer.dispose();
      // Let the browser free the context now rather than at garbage collection: it keeps
      // only a few live contexts per page, and each landing opens a new one.
      renderer.forceContextLoss();
    },
    setRenderScale(next) {
      if (next === renderScale) return;
      renderScale = next;
      this.resize();
    },
    resize() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      setPixelRatio();
      stars.setPixelRatio(renderer.getPixelRatio());
      renderer.setSize(w, h, false);
      dust.resize(h * renderer.getPixelRatio());
      camera.aspect = w / h;
      applyFrameLift();
      stale = true;
    },
  };
}
