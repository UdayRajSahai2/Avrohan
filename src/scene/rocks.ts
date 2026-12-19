import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

// A scatter of rocks around the landing spot, in metres (the caller scales to km), so the
// ground reads at the rover's scale. Generated with a fixed seed: the same rocks every
// visit, but not the real rocks at Jezero (stylised; see docs/known-limits.md).

const ROCK_COUNT = 3000;
const FIELD_RADIUS_M = 220;
const KEEP_CLEAR_M = 4; // nothing under the rover's wheels
const SEED = 20210218;

/** Small deterministic generator (mulberry32), so scrubbing and reloads match. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Rocks {
  mesh: THREE.InstancedMesh;
  /** Sets each rock on the ground: `groundMAt` gives the ground height (m) at x, z (m). */
  settle(groundMAt: (xM: number, zM: number) => number): void;
}

export function createRocks(): Rocks {
  const rand = random(SEED);
  // One lumpy base shape: a sphere pushed in and out by a few broad waves (smooth bumps,
  // not spikes), with a flatter underside so it sits on the ground. Its faces don't share
  // corners, so weld them first (keeping only positions), or each face moves on its own and
  // the rock falls apart into shards.
  const base = new THREE.IcosahedronGeometry(1, 2);
  base.deleteAttribute("normal");
  base.deleteAttribute("uv");
  const geometry = mergeVertices(base);
  base.dispose();
  const pos = geometry.getAttribute("position");
  const v = new THREE.Vector3();
  const waves = Array.from({ length: 5 }, () => ({
    k: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().multiplyScalar(2 + rand() * 3),
    phase: rand() * Math.PI * 2,
  }));
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    let r = 1;
    for (const w of waves) r += 0.13 * Math.sin(v.dot(w.k) + w.phase);
    v.multiplyScalar(r);
    v.y *= v.y < 0 ? 0.3 : 0.65;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();

  // White, so each rock's colour below is its own (instance colours multiply this).
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  const rocks = new THREE.InstancedMesh(geometry, material, ROCK_COUNT);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const tint = new THREE.Color();
  const sunk = new Float32Array(ROCK_COUNT); // each rock's height relative to the ground
  for (let i = 0; i < ROCK_COUNT; i++) {
    // Denser near the landing spot, where the camera looks (r grows as rand^0.7, not
    // the uniform rand^0.5), skipping the spot where the rover lands.
    const r = Math.max(Math.pow(rand(), 0.7) * FIELD_RADIUS_M, KEEP_CLEAR_M + rand() * 3);
    const a = rand() * Math.PI * 2;
    // Many pebbles, few boulders: size falls off steeply.
    const sizeM = 0.05 + 0.7 * Math.pow(rand(), 4);
    p.set(Math.cos(a) * r, -0.15 * sizeM, Math.sin(a) * r);
    q.setFromEuler(e.set(rand() * 0.25, rand() * Math.PI * 2, rand() * 0.25));
    s.set(sizeM * (0.8 + rand() * 0.6), sizeM, sizeM * (0.8 + rand() * 0.6));
    rocks.setMatrixAt(i, m.compose(p, q, s));
    sunk[i] = p.y;
    // Grey-brown, a little darker than the soil, like the rocks in the rovers' first images;
    // dust-coated ones warmer and lighter.
    rocks.setColorAt(i, tint.setHSL(0.03 + rand() * 0.03, 0.3 + rand() * 0.15, 0.09 + rand() * 0.07));
  }
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  return {
    mesh: rocks,
    settle(groundMAt) {
      for (let i = 0; i < ROCK_COUNT; i++) {
        rocks.getMatrixAt(i, m);
        m.decompose(p, q, s);
        p.y = groundMAt(p.x, p.z) + (sunk[i] ?? 0);
        rocks.setMatrixAt(i, m.compose(p, q, s));
      }
      rocks.instanceMatrix.needsUpdate = true;
      rocks.computeBoundingSphere();
    },
  };
}
