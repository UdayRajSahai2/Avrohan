import * as THREE from "three";

// Dust blown off the ground by the descent engines during the sky crane phase: soft
// puffs that spread out from under the vehicle, rise a little and fade. Positions come
// from time alone, so scrubbing shows the same cloud each time. Stylised: the amount,
// colour, spread and timing are chosen by eye (see docs/known-limits.md).

const PUFF_COUNT = 700;
const LIFE_S = 5;
const SEED = 20210218;

const vertexShader = /* glsl */ `
  attribute vec4 aSeed; // angle (rad), speed 0..1, phase 0..1, size 0..1
  uniform float uTimeS;
  uniform float uLifeS;
  uniform float uStrength;
  uniform float uViewportHalfHeightPx;
  varying float vAlpha;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    float age = fract(uTimeS / uLifeS + aSeed.z); // 0 at birth, 1 at the end of a puff's life
    float speed = aSeed.y;
    // Metres: thrown outwards fast, slowing; lifted a little; growing as it spreads.
    float r = (3.0 + 22.0 * speed) * sqrt(age);
    float h = 0.2 + (1.0 + 4.0 * (1.0 - speed)) * pow(age, 0.7);
    vec3 p = vec3(cos(aSeed.x) * r, h, sin(aSeed.x) * r);
    float sizeM = (1.5 + 3.0 * aSeed.w) * (0.4 + 1.6 * age);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    // The group is scaled from metres to km, so size the point in km too.
    float sizeKm = sizeM * length(modelMatrix[0].xyz);
    gl_PointSize = min(sizeKm * projectionMatrix[1][1] * uViewportHalfHeightPx / -mv.z, 256.0);
    vAlpha = uStrength * smoothstep(0.0, 0.08, age) * (1.0 - age);
    #include <logdepthbuf_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColour;
  varying float vAlpha;
  #include <logdepthbuf_pars_fragment>
  void main() {
    #include <logdepthbuf_fragment>
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = vAlpha * 0.2 * (1.0 - smoothstep(0.2, 1.0, d));
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColour, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface Dust {
  /** In metres; the caller scales it to km and places it on the ground under the vehicle. */
  points: THREE.Points;
  update(tS: number, strength: number): void;
  resize(viewportHeightPx: number): void;
}

export function createDust(): Dust {
  // Same small generator as the rocks (mulberry32), for a fixed cloud.
  let a = SEED >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const seeds = new Float32Array(PUFF_COUNT * 4);
  for (let i = 0; i < PUFF_COUNT; i++) seeds.set([rand() * Math.PI * 2, rand(), rand(), rand()], i * 4);
  const geometry = new THREE.BufferGeometry();
  // three.js needs a position attribute to draw; the shader places each puff itself.
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PUFF_COUNT * 3), 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));

  const uniforms = {
    uTimeS: { value: 0 },
    uLifeS: { value: LIFE_S },
    uStrength: { value: 0 },
    uViewportHalfHeightPx: { value: 400 },
    // Lit dust, a little lighter than the ground (linear RGB).
    uColour: { value: new THREE.Color(0.52, 0.36, 0.25) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  return {
    points,
    update(tS, strength) {
      points.visible = strength > 0.005;
      uniforms.uTimeS.value = tS;
      uniforms.uStrength.value = strength;
    },
    resize(viewportHeightPx) {
      uniforms.uViewportHalfHeightPx.value = viewportHeightPx / 2;
    },
  };
}
