import * as THREE from "three";

// Sky dome around the camera. Near the ground: a butterscotch sky, darker overhead and
// brighter at the horizon, with a pale glow around the Sun (dust scatters light forwards).
// High up: black space with a thin band of lit atmosphere along the planet's edge.
// Colours, the 11 km fade height and the band width are stylised, chosen by eye.

const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww; // always at the far plane
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uAirAmount;   // 1 at the ground, towards 0 in space
  uniform float uLimbWidth;   // sine of the angle the air's fade height spans at the horizon
  uniform float uHorizonElev; // sin of the horizon's elevation (negative from altitude)
  varying vec3 vDir;

  // Written as sRGB and converted to linear, the same way the haze colour is.
  vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
  vec3 SPACE() { return lin(vec3(0.02, 0.02, 0.03)); }
  vec3 ZENITH() { return lin(vec3(0.55, 0.42, 0.32)); }
  vec3 HORIZON() { return lin(vec3(0.86, 0.72, 0.58)); }
  vec3 SUN_HALO() { return lin(vec3(0.90, 0.91, 0.93)); }
  vec3 HIGH_HAZE() { return lin(vec3(0.80, 0.80, 0.88)); }
  vec3 LIMB() { return lin(vec3(0.98, 0.72, 0.50)); }

  void main() {
    vec3 dir = normalize(vDir);
    float e = dir.y;
    float aboveHorizon = max(e - uHorizonElev, 0.0);
    vec3 day = mix(HORIZON(), ZENITH(), pow(clamp(aboveHorizon * 1.6, 0.0, 1.0), 0.6));
    float sunCos = max(dot(dir, uSunDir), 0.0);
    day = mix(day, SUN_HALO(), pow(sunCos, 24.0) * 0.55);
    vec3 col = mix(SPACE(), day, uAirAmount);
    // Lit atmosphere hugging the planet's edge, seen edge-on from high up: densest at the
    // surface and thinning upwards, with a fainter, paler haze above it, brighter sunwards.
    float height = aboveHorizon / uLimbWidth;
    float sunward = 0.7 + 0.6 * pow(sunCos, 3.0);
    vec3 band = LIMB() * exp(-height * 1.6) + HIGH_HAZE() * 0.22 * exp(-height * 0.45);
    col += band * sunward * (1.0 - uAirAmount);
    // The Sun itself, 0.35 degrees across from Mars, in a glow that is mostly the eye's own.
    float sunAngle = length(dir - uSunDir);
    col += vec3(1.0, 0.97, 0.92) * (8.0 * (1.0 - smoothstep(0.0028, 0.0034, sunAngle)) + 0.9 * exp(-sunAngle * 45.0) + 0.12 * exp(-sunAngle * 9.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Height over which the sky fades to space (stylised; near Mars's atmospheric scale height). */
const AIR_FADE_KM = 11;

export interface Sky {
  mesh: THREE.Mesh;
  /** Colour the haze should take at this altitude, so distant ground fades into the sky. */
  hazeColor: THREE.Color;
  /** 0 in space to 1 at the ground, as of the last update. */
  airAmount(): number;
  update(cameraAltitudeKm: number, sunDirScene: THREE.Vector3, marsRadiusKm: number): void;
}

const HAZE_LOW = new THREE.Color().setRGB(0.86, 0.72, 0.58, THREE.SRGBColorSpace);
const HAZE_HIGH = new THREE.Color().setRGB(0.98, 0.72, 0.5, THREE.SRGBColorSpace);

// Reflections for the vehicle: the low-altitude sky above (darker overhead, bright at the
// horizon, paler towards the Sun) and dusty ground below, blurred into a PMREM map.
// The same sky at every height (stylised): from high up, the planet fills the lower half
// and space the upper, so the low sky is close enough for reflections.
const reflectionFragment = /* glsl */ `
  uniform vec3 uSunDir;
  varying vec3 vDir;
  vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
  void main() {
    vec3 dir = normalize(vDir);
    float e = dir.y;
    vec3 sky = mix(lin(vec3(0.86, 0.72, 0.58)), lin(vec3(0.55, 0.42, 0.32)), pow(clamp(e * 1.6, 0.0, 1.0), 0.6));
    sky = mix(sky, lin(vec3(0.90, 0.91, 0.93)), pow(max(dot(dir, uSunDir), 0.0), 24.0) * 0.55);
    vec3 ground = mix(lin(vec3(0.62, 0.42, 0.30)), lin(vec3(0.42, 0.26, 0.17)), clamp(-e * 2.0, 0.0, 1.0));
    gl_FragColor = vec4(mix(ground, sky, smoothstep(-0.02, 0.02, e)), 1.0);
  }
`;

/** A blurred reflection map of the Martian sky and ground, made once. */
export function createSkyReflections(renderer: THREE.WebGLRenderer, sunDirScene: THREE.Vector3): THREE.Texture {
  const scene = new THREE.Scene();
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: { uSunDir: { value: sunDirScene.clone().normalize() } },
        vertexShader: "varying vec3 vDir;\nvoid main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: reflectionFragment,
        side: THREE.BackSide,
      }),
    ),
  );
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.04, 0.1, 100);
  pmrem.dispose();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return target.texture;
}

export function createSky(radiusKm: number): Sky {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uAirAmount: { value: 1 },
    uHorizonElev: { value: 0 },
    uLimbWidth: { value: 0.012 },
  };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radiusKm, 48, 24),
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  const hazeColor = HAZE_LOW.clone();

  return {
    mesh,
    hazeColor,
    airAmount: () => uniforms.uAirAmount.value,
    update(cameraAltitudeKm, sunDirScene, marsRadiusKm) {
      const h = Math.max(cameraAltitudeKm, 0);
      const air = Math.exp(-h / AIR_FADE_KM);
      uniforms.uAirAmount.value = air;
      uniforms.uSunDir.value.copy(sunDirScene);
      // The horizon dips below level by acos(R / (R + h)).
      uniforms.uHorizonElev.value = -Math.sin(Math.acos(marsRadiusKm / (marsRadiusKm + h)));
      // The band is as thick as the air really is at that distance, so it widens on the way down.
      uniforms.uLimbWidth.value = AIR_FADE_KM / Math.sqrt(2 * marsRadiusKm * Math.max(h, 5));
      hazeColor.lerpColors(HAZE_HIGH, HAZE_LOW, air);
    },
  };
}
