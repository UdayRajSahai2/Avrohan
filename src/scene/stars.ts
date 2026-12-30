import * as THREE from "three";
import { equatorialDirection } from "./ephemeris";

// The real night sky: the naked-eye stars of the Yale Bright Star Catalogue at their
// catalogued places, brightness and colour. The file is made by scripts/prepare-stars.mjs.
// Stylised: a camera exposed for sunlit Mars would show none of them, and here they fade
// out as the sky brightens (see docs/known-limits.md).

const VALUES_PER_STAR = 4;
const INT16_MAX = 32767;

const vertexShader = /* glsl */ `
  attribute float aMag;
  attribute vec3 aColour;
  uniform float uPixelRatio;
  uniform float uVisible;
  varying vec4 vColour;
  void main() {
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww; // at the far plane, behind everything
    // Brighter stars are both larger and more opaque (each magnitude is 2.5 times fainter;
    // the real range is squeezed so the faint ones still show).
    gl_PointSize = uPixelRatio * (2.1 + 3.4 * pow(10.0, -0.2 * (aMag + 1.5)));
    vColour = vec4(aColour, uVisible * clamp(pow(10.0, -0.17 * (aMag - 1.5)), 0.22, 1.0));
  }
`;
const fragmentShader = /* glsl */ `
  varying vec4 vColour;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vColour.rgb, vColour.a * (1.0 - smoothstep(0.35, 1.0, r)));
  }
`;

/** Star colour from its B-V index: blue-white below 0, white near 0.3, orange past 1.4 (chosen by eye). */
function starColour(bv: number, out: THREE.Color): THREE.Color {
  const t = THREE.MathUtils.clamp((bv + 0.3) / 2, 0, 1);
  return out.setRGB(0.72 + 0.28 * Math.min(1, t * 2.4), 0.82 + 0.14 * Math.sin(Math.PI * Math.min(1, t * 1.3)), 1 - 0.42 * t);
}

export interface Stars {
  points: THREE.Points;
  /** 1 in black space, 0 in a bright sky. */
  setVisible(amount: number): void;
  setPixelRatio(ratio: number): void;
}

/** Empty until the catalogue arrives. `fromEquatorial` turns J2000 directions into scene ones. */
export function createStars(url: string, radiusKm: number, fromEquatorial: THREE.Quaternion, onReady: () => void): Stars {
  const uniforms = { uPixelRatio: { value: 1 }, uVisible: { value: 0 } };
  const geometry = new THREE.BufferGeometry();
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  points.quaternion.copy(fromEquatorial);
  points.frustumCulled = false;
  points.visible = false;

  let loaded = false;
  const load = async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const view = new DataView(await response.arrayBuffer());
    const count = Math.floor(view.byteLength / (VALUES_PER_STAR * 2));
    const position = new Float32Array(count * 3);
    const colour = new Float32Array(count * 3);
    const mag = new Float32Array(count);
    const dir = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const at = (k: number) => view.getInt16((i * VALUES_PER_STAR + k) * 2, true);
      equatorialDirection((at(0) / INT16_MAX) * 360, (at(1) / INT16_MAX) * 90, dir).multiplyScalar(radiusKm).toArray(position, i * 3);
      mag[i] = at(2) / 100;
      starColour(at(3) / 100, c).toArray(colour, i * 3);
    }
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("aColour", new THREE.BufferAttribute(colour, 3));
    geometry.setAttribute("aMag", new THREE.BufferAttribute(mag, 1));
    loaded = true;
    onReady();
  };
  load().catch((err: unknown) => console.warn("Stars failed to load; showing a plain black sky.", err));

  return {
    points,
    setVisible(amount) {
      uniforms.uVisible.value = amount;
      points.visible = loaded && amount > 0.01;
    },
    setPixelRatio(ratio) {
      uniforms.uPixelRatio.value = ratio;
    },
  };
}
