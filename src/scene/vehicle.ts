import * as THREE from "three";
import { LANDER_ENGINE_HEIGHT_M, type LandingKind, ROVER_HEIGHT_M, STAGE_GAP_M, type VehiclePose } from "./choreography";

// The entry vehicle, built from simple shapes of our own, in metres; the caller scales
// the group to scene kilometres. Origin: the bottom of the rover's wheels (or the
// lander's footpads), y up.
//
// Each mission passes its own sizes (aeroshell and parachute diameters, from its sources;
// see the mission table in main.ts). Perseverance's rover is about 3 m long, 2.7 m wide,
// 2.2 m tall (press kit p. 13); Curiosity's rover reuses that shape. Stylised: the
// aeroshell's shape, the descent stage, the lander, and the parachute's riser length.

/** The aeroshell is modelled at this diameter and scaled to each mission's. */
const MODEL_AEROSHELL_DIAMETER_M = 4.5;
const AEROSHELL_RADIUS_M = MODEL_AEROSHELL_DIAMETER_M / 2;
const ROVER_WIDTH_M = 2.7;
/** Riser length as a multiple of the canopy's diameter (stylised; 42 m for a 21.5 m canopy). */
const RISER_PER_DIAMETER = 1.95;
const ENGINE_COUNT = 8; // Perseverance press kit p. 22: "eight throttleable retrorockets"

/** What to build for one mission. */
export interface VehicleSpec {
  landing: LandingKind;
  aeroshellDiameterM: number;
  parachuteDiameterM: number;
  /** Engines still firing once the sky crane starts lowering the rover; all of them if unset. */
  skycraneEnginesFiring?: number;
}

// Hot gas around the heat shield: brightest where it is seen edge-on, an additive glow.
// It also fades out towards the open edge of its dome (vCap, 0 at the edge), so it never
// shows an outline, and a faint glowing wake trails behind the vehicle.
// Stylised: real entry plasma is mostly seen from the onboard cameras as a glow, not a shape.
const plasmaUniforms = { uStrength: { value: 0 }, uTime: { value: 0 } };
/** How much the hot gas around it warms the look of the back shell, at the peak (chosen by eye; a real light would cost every ground pixel). */
const BACKSHELL_WARMTH = 0.16;
const glowVertex = /* glsl */ `
  varying float vRim;
  varying float vCap;
  varying float vAlong;
  varying float vAround;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    vAround = uv.x;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vRim = 1.0 - abs(dot(n, normalize(-mv.xyz)));
    vCap = clamp(-position.y / length(position), 0.0, 1.0);
    vAlong = uv.y;
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }
`;
const plasmaMaterial = new THREE.ShaderMaterial({
  uniforms: plasmaUniforms,
  vertexShader: glowVertex,
  fragmentShader: /* glsl */ `
    uniform float uStrength;
    varying float vRim;
    varying float vCap;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      // Strongest a little inside the outline, fading to nothing at it and at the dome's
      // open edge, so the glow has no hard edge; whiter where it is thickest.
      float a = uStrength * (0.12 + 0.88 * smoothstep(0.0, 0.7, vRim)) * (1.0 - smoothstep(0.75, 1.0, vRim));
      a *= smoothstep(0.0, 0.6, vCap);
      vec3 col = mix(vec3(1.0, 0.42, 0.16), vec3(1.0, 0.78, 0.5), smoothstep(0.35, 0.75, vRim) * vCap);
      gl_FragColor = vec4(col * a * 1.1, a * 0.8);
    }
  `,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const wakeMaterial = new THREE.ShaderMaterial({
  uniforms: plasmaUniforms,
  vertexShader: glowVertex,
  fragmentShader: /* glsl */ `
    uniform float uStrength;
    uniform float uTime;
    varying float vRim;
    varying float vAlong;
    varying float vAround;
    #include <logdepthbuf_pars_fragment>
    float streakHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    // Smooth noise that repeats around the cylinder, so there is no seam.
    float streaks(float around, float along, float count) {
      vec2 p = vec2(around * count, along);
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float next = mod(i.x + 1.0, count);
      return mix(mix(streakHash(i), streakHash(vec2(next, i.y)), u.x),
                 mix(streakHash(i + vec2(0.0, 1.0)), streakHash(vec2(next, i.y + 1.0)), u.x), u.y);
    }
    void main() {
      #include <logdepthbuf_fragment>
      // back: 0 at the vehicle, 1 at the far end. Streaks flow backwards and thin out along the length.
      float back = vAlong;
      float flow = 0.35 + 1.3 * streaks(vAround, back * 3.0 - uTime * 1.4, 26.0) * streaks(vAround, back * 7.0 - uTime * 2.3, 61.0);
      float a = uStrength * flow * pow(1.0 - back, 2.2) * smoothstep(0.0, 0.03, back);
      a *= (0.25 + 0.75 * smoothstep(0.1, 0.8, vRim)) * (1.0 - smoothstep(0.86, 1.0, vRim));
      vec3 col = mix(vec3(1.0, 0.36, 0.13), vec3(1.0, 0.8, 0.52), pow(1.0 - back, 5.0));
      gl_FragColor = vec4(col * a * 0.75, a * 0.6);
    }
  `,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});

/**
 * Back shell paint: off-white thermal protection in panels (seams around and along the
 * cone), a little mottled, with a grey parachute canister on top. Stylised; a texture
 * along the lathe's profile (v = one step per profile point).
 */
function backshellTexture(profilePoints: number): THREE.DataTexture {
  const w = 256;
  const h = 128;
  const data = new Uint8Array(w * h * 4);
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // Panel brightness varies a little from panel to panel.
  const panels = 16;
  const rings = 4;
  const panelShade = Array.from({ length: panels * rings }, () => 0.94 + rand() * 0.08);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const segment = v * (profilePoints - 1);
    // Segments 0-2: the lip and the cone (panelled); from 3: the canister and its lid.
    const onCone = segment < 2.6;
    const coneV = Math.min(Math.max((segment - 0.6) / 2, 0), 0.999);
    const ring = Math.floor(coneV * rings);
    const ringSeam = onCone && Math.abs(coneV * rings - Math.round(coneV * rings)) < 0.02 && coneV > 0.02;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const panel = Math.floor(u * panels);
      const seam = onCone && Math.abs(u * panels - Math.round(u * panels)) < 0.03;
      let shade = onCone ? (panelShade[ring * panels + panel] ?? 1) : 0.62;
      if (seam || ringSeam) shade *= 0.72;
      shade *= 0.97 + rand() * 0.05;
      const c = Math.round(Math.min(shade, 1) * 255);
      data.set([c, c, c, 255], (y * w + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, w, h);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Heat shield face: rows of tiles with darker gaps, each a slightly different shade. Stylised; the real tile layout is not reproduced. */
function heatShieldTexture(): THREE.DataTexture {
  const size = 256;
  const tiles = 13;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = Math.floor((y / size) * tiles);
      // Every other row is shifted by half a tile.
      const across = (x / size) * tiles + (row % 2) / 2;
      const down = (y / size) * tiles;
      const edge = Math.min(across % 1, 1 - (across % 1), down % 1, 1 - (down % 1));
      const tileNoise = Math.abs(Math.sin(Math.floor(across) * 127.1 + row * 311.7) * 43758.5453) % 1;
      const r = Math.hypot(x / size - 0.5, y / size - 0.5) * 2;
      const shade = (edge < 0.045 ? 0.42 : 0.74 + 0.2 * tileNoise) * (1 - 0.35 * r * r);
      const c = Math.round(255 * shade);
      data.set([c, c, c, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// Engine exhaust: the landing engines' exhaust is nearly invisible in thin Martian air,
// so the plume is a faint, warm shimmer that fades along its length and towards its
// outline (no hard cone edge). Stylised.
function createPlumeMaterial(): { material: THREE.ShaderMaterial; strength: THREE.IUniform<number> } {
  const strength = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uStrength: strength },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying float vFacing;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vFacing = abs(dot(n, normalize(-mv.xyz)));
        vAlong = uv.y; // 1 at the nozzle, 0 at the tail
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uStrength;
      varying float vAlong;
      varying float vFacing;
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        float a = uStrength * pow(vAlong, 2.0) * pow(vFacing, 1.5);
        vec3 col = mix(vec3(1.0, 0.62, 0.38), vec3(1.0, 0.93, 0.82), vAlong);
        gl_FragColor = vec4(col * a, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return { material, strength };
}

/** An open tube from the nozzle exit (top) widening downwards, for a plume. */
function plumeGeometry(exitRadiusM: number, tailRadiusM: number, lengthM: number): THREE.CylinderGeometry {
  const geometry = new THREE.CylinderGeometry(exitRadiusM, tailRadiusM, lengthM, 20, 1, true);
  geometry.translate(0, -lengthM / 2, 0);
  return geometry;
}

export interface Vehicle {
  group: THREE.Group;
  /** `flowTimeS` moves the streaks in the hot wake; hold it still for reduced motion. */
  apply(pose: VehiclePose, flicker: number, flowTimeS: number): void;
}

function std(color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function shadowed<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return o;
}

/** Profile points (radius, height) turned into a solid of revolution. */
function lathe(points: [number, number][], material: THREE.Material, segments = 48): THREE.Mesh {
  material.side = THREE.DoubleSide; // profiles run both ways, so draw both faces
  return new THREE.Mesh(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments), material);
}

/** A thin box from a to b (a strut, beam or arm segment). */
function strut(a: THREE.Vector3, b: THREE.Vector3, thicknessM: number, material: THREE.Material): THREE.Mesh {
  const length = a.distanceTo(b);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thicknessM, length, thicknessM), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return mesh;
}

// Rover: x forward, z to the side. Overall size from the press kit; the parts and their
// proportions are our own simplification of a six-wheeled rover with a mast and an arm.
function buildRover(): THREE.Group {
  const rover = new THREE.Group();
  const white = std(0xd8d4cb, 0.65);
  const deck = std(0xb9b3a8, 0.7, 0.1);
  const grey = std(0x8c8c8a, 0.5, 0.6);
  const dark = std(0x2b2b2b, 0.6, 0.3);
  const black = std(0x111111, 0.3, 0.2);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const halfTrack = ROVER_WIDTH_M / 2 - 0.14;
  const wheelR = 0.26;
  const wheelXs = [1.05, 0, -1.05];

  // Body and top deck.
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.6, 1.45), white);
  body.position.y = 0.95;
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.06, 1.6), deck);
  top.position.y = 1.28;
  rover.add(body, top);

  // Wheels: a tyre and a darker hub, with a few grousers (cleats).
  const tyre = new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 24);
  const hub = new THREE.CylinderGeometry(0.1, 0.1, 0.26, 12);
  const cleat = new THREE.BoxGeometry(0.03, 0.245, 0.05);
  for (const x of wheelXs) {
    for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.add(new THREE.Mesh(tyre, grey), new THREE.Mesh(hub, dark));
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const c = new THREE.Mesh(cleat, grey);
        c.position.set(Math.cos(a) * wheelR, 0, Math.sin(a) * wheelR);
        c.rotation.y = -a;
        wheel.add(c);
      }
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, wheelR, side * halfTrack);
      rover.add(wheel);
    }
  }

  // Rocker-bogie suspension on each side: the rocker from the body pivot to the front
  // wheel and back to the bogie pivot; the bogie between the middle and rear wheels.
  for (const side of [-1, 1]) {
    const z = side * (halfTrack - 0.2);
    const pivot = v(0.25, 0.78, z);
    const bogiePivot = v(-0.55, 0.58, z);
    rover.add(
      strut(pivot, v(wheelXs[0] ?? 0, wheelR, z), 0.07, grey),
      strut(pivot, bogiePivot, 0.07, grey),
      strut(bogiePivot, v(wheelXs[1] ?? 0, wheelR, z), 0.07, grey),
      strut(bogiePivot, v(wheelXs[2] ?? 0, wheelR, z), 0.07, grey),
      strut(pivot, v(0.25, 0.95, side * 0.72), 0.06, grey),
    );
  }

  // Mast at the front right, with a camera head.
  const mastBase = v(0.8, 1.3, 0.5);
  const mastTop = v(0.8, ROVER_HEIGHT_M - 0.2, 0.5);
  rover.add(strut(mastBase, mastTop, 0.09, white));
  const head = new THREE.Group();
  head.position.set(0.82, ROVER_HEIGHT_M - 0.12, 0.5);
  const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.55), white);
  head.add(headBox);
  for (const zz of [-0.13, 0.13]) {
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 12), black);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(0.11, 0.02, zz);
    head.add(lens);
  }
  rover.add(head);

  // Robotic arm folded across the front, ending in the turret.
  const shoulder = v(1.0, 1.0, -0.55);
  const elbow = v(1.12, 0.85, 0.1);
  const wrist = v(1.08, 1.05, 0.5);
  rover.add(strut(shoulder, elbow, 0.08, white), strut(elbow, wrist, 0.07, white));
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 16), dark);
  turret.position.copy(wrist).add(v(0.05, 0, 0));
  rover.add(turret);

  // Power source at the back, tilted, with cooling fins.
  const power = new THREE.Group();
  power.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.65, 16), dark));
  for (let k = 0; k < 8; k++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.6, 0.18), dark);
    const a = (k / 8) * Math.PI * 2;
    fin.position.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
    fin.rotation.y = -a;
    power.add(fin);
  }
  power.rotation.z = -Math.PI / 3.2;
  power.position.set(-1.22, 1.28, 0);
  rover.add(power);

  // High-gain antenna: a small flat hexagon on a post.
  const hga = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 6), grey);
  hga.position.set(-0.35, 1.5, -0.5);
  hga.rotation.z = 0.5;
  rover.add(hga, strut(v(-0.35, 1.31, -0.5), v(-0.35, 1.47, -0.5), 0.05, grey));
  return shadowed(rover);
}

// Descent stage: a low frame with four propellant tanks and four outriggers, each
// carrying two canted engines. Our own simplification; only the count of eight engines
// is sourced (press kit p. 22).
function buildDescentStage(plumeMaterial: THREE.Material): { stage: THREE.Group; plumes: THREE.Mesh[] } {
  const stage = new THREE.Group();
  // Crinkled foil scatters light, so it is rough rather than mirror-like (stylised).
  const foil = std(0xa47a34, 0.55, 0.7);
  const frameMat = std(0x6f6a62, 0.6, 0.5);
  // Bare metal propellant tanks (titanium-grey, brushed; stylised).
  const tankMat = std(0x8e8a83, 0.5, 0.6);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.22, 8), frameMat);
  deck.position.y = 0.11;
  stage.add(deck);
  // Tanks sit low in the frame, each held by a strap ring, so they read as part of the
  // structure rather than as balls on a plate.
  const tank = new THREE.SphereGeometry(0.31, 24, 16);
  const strap = new THREE.TorusGeometry(0.315, 0.025, 6, 32);
  for (let k = 0; k < 4; k++) {
    const a = ((k + 0.5) / 4) * Math.PI * 2;
    const t = new THREE.Mesh(tank, tankMat);
    t.position.set(Math.cos(a) * 0.7, 0.3, Math.sin(a) * 0.7);
    const ring = new THREE.Mesh(strap, frameMat);
    ring.position.copy(t.position);
    ring.rotation.x = Math.PI / 2;
    stage.add(t, ring);
  }
  const avionics = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.7), foil);
  avionics.position.y = 0.42;
  stage.add(avionics);
  // A cross of beams over the deck, between the tanks.
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    stage.add(strut(v(0, 0.3, 0), v(Math.cos(a) * 1.15, 0.24, Math.sin(a) * 1.15), 0.12, frameMat));
  }

  const nozzleMaterial = std(0x3a3a3a, 0.5, 0.6);
  const nozzleGeometry = new THREE.CylinderGeometry(0.07, 0.15, 0.35, 12);
  const plumeShape = plumeGeometry(0.13, 0.45, 3.2);
  const plumes: THREE.Mesh[] = [];
  for (let arm = 0; arm < 4; arm++) {
    const a = (arm / 4) * Math.PI * 2;
    const dir = v(Math.cos(a), 0, Math.sin(a));
    const side = v(-Math.sin(a), 0, Math.cos(a));
    const tip = dir.clone().multiplyScalar(1.9).setY(0.05);
    stage.add(strut(dir.clone().multiplyScalar(1.1).setY(0.15), tip, 0.1, frameMat));
    for (const s of [-1, 1]) {
      const at = tip.clone().addScaledVector(side, s * 0.28);
      const pod = new THREE.Group();
      pod.position.copy(at);
      // Canted outwards, away from the rover hanging below.
      pod.quaternion.setFromUnitVectors(v(0, -1, 0), dir.clone().multiplyScalar(0.34).add(v(0, -1, 0)).normalize());
      const nozzle = new THREE.Mesh(nozzleGeometry, nozzleMaterial);
      nozzle.position.y = -0.15;
      pod.add(nozzle);
      const plume = new THREE.Mesh(plumeShape, plumeMaterial);
      plume.position.y = -0.33;
      pod.add(plume);
      plumes.push(plume);
      stage.add(pod);
    }
  }
  if (plumes.length !== ENGINE_COUNT) throw new Error("descent stage must have eight engines");
  shadowed(stage);
  for (const p of plumes) p.castShadow = false;
  return { stage, plumes };
}

// Lander: a round deck on three legs with footpads, two round solar arrays folded on top,
// a folded arm, and clusters of small descent engines underneath. Our own simplification
// of a legged lander; sizes and the engine count are stylised.
function buildLander(plumeMaterial: THREE.Material): { lander: THREE.Group; plumes: THREE.Mesh[] } {
  const lander = new THREE.Group();
  const foil = std(0xb8913a, 0.35, 0.8);
  const white = std(0xe9e6df, 0.55);
  const grey = std(0x9a9a9a, 0.4, 0.7);
  const array = std(0x1d2433, 0.35, 0.4);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const deckY = LANDER_ENGINE_HEIGHT_M + 0.15;
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.74, 0.2, 24), foil);
  deck.position.y = deckY;
  lander.add(deck);
  // Instruments and a box on the deck.
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.35), white);
  box.position.set(-0.2, deckY + 0.2, -0.15);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), white);
  dome.position.set(0.25, deckY + 0.1, 0.2);
  lander.add(box, dome);
  // Two folded solar arrays, round, standing a little proud of the deck's sides.
  for (const s of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 10), array);
    panel.position.set(s * 0.95, deckY + 0.05, 0);
    panel.rotation.z = s * 0.25;
    lander.add(panel);
  }
  // Folded arm.
  lander.add(strut(v(0.3, deckY + 0.12, -0.4), v(-0.35, deckY + 0.3, -0.5), 0.06, white));
  // Three legs, each a strut to a round footpad.
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
    const top = v(Math.cos(a) * 0.62, deckY - 0.08, Math.sin(a) * 0.62);
    const foot = v(Math.cos(a) * 1.05, 0.04, Math.sin(a) * 1.05);
    lander.add(strut(top, foot, 0.07, grey), strut(top.clone().setY(deckY - 0.35), foot, 0.05, grey));
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 14), grey);
    pad.position.copy(foot).setY(0.03);
    lander.add(pad);
  }
  // Engine clusters under the deck.
  const nozzleMaterial = std(0x3a3a3a, 0.5, 0.6);
  const nozzleGeometry = new THREE.CylinderGeometry(0.035, 0.07, 0.16, 10);
  const plumeShape = plumeGeometry(0.06, 0.2, 1.6);
  const plumes: THREE.Mesh[] = [];
  for (let k = 0; k < 4; k++) {
    const a = ((k + 0.5) / 4) * Math.PI * 2;
    for (const off of [-0.1, 0, 0.1]) {
      const pod = new THREE.Group();
      pod.position.set(Math.cos(a) * 0.45 - Math.sin(a) * off, LANDER_ENGINE_HEIGHT_M, Math.sin(a) * 0.45 + Math.cos(a) * off);
      const nozzle = new THREE.Mesh(nozzleGeometry, nozzleMaterial);
      nozzle.position.y = -0.08;
      const plume = new THREE.Mesh(plumeShape, plumeMaterial);
      plume.position.y = -0.16;
      pod.add(nozzle, plume);
      plumes.push(plume);
      lander.add(pod);
    }
  }
  shadowed(lander);
  for (const p of plumes) p.castShadow = false;
  return { lander, plumes };
}

/** Number of gores (panels) drawn in the canopy and the band; stylised, not the real count. */
const GORES = 40;
const SEGMENTS_PER_GORE = 4;

/**
 * A gored shell of revolution: `profile` (radius, height) runs from the top edge down to
 * the bottom edge; each gore billows outwards between its seams, and its colour comes
 * from `goreColour`, darkened along the seams.
 */
function goredShell(profile: [number, number][], billowM: number, goreColour: (gore: number) => THREE.Color): THREE.BufferGeometry {
  const columns = GORES * SEGMENTS_PER_GORE;
  const rows = profile.length;
  const positions = new Float32Array(rows * columns * 3);
  const colours = new Float32Array(rows * columns * 3);
  const colour = new THREE.Color();
  for (let i = 0; i < rows; i++) {
    const [r, h] = profile[i] ?? [0, 0];
    // Outward normal of the profile in the (radius, height) plane.
    const [ra, ha] = profile[Math.max(i - 1, 0)] ?? [r, h];
    const [rb, hb] = profile[Math.min(i + 1, rows - 1)] ?? [r, h];
    const len = Math.hypot(rb - ra, hb - ha) || 1;
    const nr = -(hb - ha) / len;
    const nh = (rb - ra) / len;
    // The cloth billows least at the edges of the panel, most in the middle.
    const envelope = 0.5 + 0.5 * Math.sin((Math.PI * i) / Math.max(rows - 1, 1));
    for (let c = 0; c < columns; c++) {
      const a = (c / columns) * Math.PI * 2;
      const within = (c % SEGMENTS_PER_GORE) / SEGMENTS_PER_GORE;
      const bulge = billowM * envelope * Math.sin(Math.PI * within);
      const radius = r + nr * bulge;
      const k = (i * columns + c) * 3;
      positions.set([Math.cos(a) * radius, h + nh * bulge, Math.sin(a) * radius], k);
      colour.copy(goreColour(Math.floor(c / SEGMENTS_PER_GORE))).multiplyScalar(within === 0 ? 0.72 : 1);
      colours.set([colour.r, colour.g, colour.b], k);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    for (let c = 0; c < columns; c++) {
      const a = i * columns + c;
      const b = i * columns + ((c + 1) % columns);
      index.push(a, a + columns, b, b, a + columns, b + columns);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// Disk-gap-band parachute: a rounded disk, an open gap, then a band, hung on lines that
// meet above the back shell. Gore count, colours and the billow are stylised.
function buildParachute(diameterM: number): { chute: THREE.Group; lines: THREE.LineSegments } {
  const chute = new THREE.Group();
  const r = diameterM / 2;
  const riserM = RISER_PER_DIAMETER * diameterM;
  const goreWidthM = (Math.PI * diameterM) / GORES;
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  const white = new THREE.Color(0xf1ece2);
  const offWhite = new THREE.Color(0xe2dace);
  const orange = new THREE.Color(0xc8562a);

  // Disk: an elliptical dome from the vent (0.6 m across) down to its skirt.
  const diskR = r * 0.95;
  const ventAngle = Math.asin(Math.min(0.6 / diskR, 1));
  const diskProfile: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const phi = ventAngle + ((Math.PI / 2 - ventAngle) * i) / 12;
    diskProfile.push([diskR * Math.sin(phi), r * 0.08 + r * 0.36 * Math.cos(phi)]);
  }
  const disk = new THREE.Mesh(goredShell(diskProfile, goreWidthM * 0.16, (g) => (g % 2 ? offWhite : white)), cloth);
  const band = new THREE.Mesh(
    goredShell([[r * 0.98, -r * 0.02], [r * 0.99, -r * 0.12], [r, -r * 0.22]], goreWidthM * 0.1, (g) => (g % 2 ? white : orange)),
    cloth,
  );
  chute.add(disk, band);

  // One line from each seam at the band's lower edge to the confluence above the back shell.
  const points: number[] = [];
  for (let i = 0; i < GORES; i++) {
    const a = (i / GORES) * Math.PI * 2;
    points.push(Math.cos(a) * r, -r * 0.22, Math.sin(a) * r, 0, -riserM + 3.4, 0);
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  const lines = new THREE.LineSegments(
    lineGeometry,
    new THREE.LineBasicMaterial({ color: 0xd8d2c8, transparent: true, opacity: 0.35 }),
  );
  chute.add(lines);
  shadowed(chute);
  return { chute, lines };
}

export function createVehicle(spec: VehicleSpec): Vehicle {
  const group = new THREE.Group();
  const isLander = spec.landing === "lander";
  const aeroshellScale = spec.aeroshellDiameterM / MODEL_AEROSHELL_DIAMETER_M;
  const canopyAboveM = RISER_PER_DIAMETER * spec.parachuteDiameterM;

  // Heat shield: a shallow, blunt cone under the stack (a 70° sphere-cone look).
  const heatShieldMaterial = std(0x6b4a36, 0.85);
  heatShieldMaterial.map = heatShieldMaterial.emissiveMap = heatShieldTexture();
  heatShieldMaterial.emissive.set(0xff6a1f);
  const heatShield = shadowed(
    lathe([[0, -1.25], [0.6, -1.12], [AEROSHELL_RADIUS_M - 0.1, -0.42], [AEROSHELL_RADIUS_M, -0.3], [0, -0.3]], heatShieldMaterial),
  );
  // Lay the tiles flat across the face, seen from the front, instead of around the axis.
  const facePosition = heatShield.geometry.getAttribute("position");
  const faceUv = heatShield.geometry.getAttribute("uv");
  for (let i = 0; i < facePosition.count; i++) {
    faceUv.setXY(i, 0.5 + facePosition.getX(i) / (2 * AEROSHELL_RADIUS_M), 0.5 + facePosition.getZ(i) / (2 * AEROSHELL_RADIUS_M));
  }
  const plasma = new THREE.Mesh(
    new THREE.SphereGeometry(AEROSHELL_RADIUS_M * 1.13, 64, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    plasmaMaterial,
  );
  plasma.scale.y = 0.55;
  plasma.position.y = -0.2;
  // Wake: a long, faint cone of glowing gas behind the vehicle (stylised length).
  const wakeLengthM = 9 * AEROSHELL_RADIUS_M;
  const wakeGeometry = new THREE.CylinderGeometry(AEROSHELL_RADIUS_M * 0.8, AEROSHELL_RADIUS_M * 1.1, wakeLengthM, 64, 1, true);
  wakeGeometry.translate(0, wakeLengthM / 2 - 0.35, 0);
  const wake = new THREE.Mesh(wakeGeometry, wakeMaterial);
  heatShield.add(plasma, wake);
  heatShield.scale.setScalar(aeroshellScale);

  // Back shell: the bell above the heat shield.
  const backshellProfile: [number, number][] = [
    [AEROSHELL_RADIUS_M, -0.3],
    [AEROSHELL_RADIUS_M - 0.15, -0.15],
    [1.45, 2.3],
    [0.95, 2.75],
    [0.95, 3.2],
    [0.55, 3.4],
    [0, 3.4],
  ];
  const backshellMaterial = std(0xd2ccc1, 0.75);
  backshellMaterial.emissive.set(0xff7a33);
  backshellMaterial.map = backshellTexture(backshellProfile.length);
  const backshell = new THREE.Group();
  backshell.add(shadowed(lathe(backshellProfile, backshellMaterial, 64)));
  const backshellBody = backshell.children[0];
  backshellBody?.scale.setScalar(aeroshellScale);
  const { chute, lines } = buildParachute(spec.parachuteDiameterM);
  chute.position.y = canopyAboveM;
  backshell.add(chute);

  // Rover and descent stage (sky crane), or a lander.
  const rover = buildRover();
  const plume = createPlumeMaterial();
  const { stage, plumes: stagePlumes } = buildDescentStage(plume.material);
  const { lander, plumes: landerPlumes } = buildLander(plume.material);
  const plumes = isLander ? landerPlumes : stagePlumes;

  const cordGeometry = new THREE.BufferGeometry();
  cordGeometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(18), 3));
  const cords = new THREE.LineSegments(cordGeometry, new THREE.LineBasicMaterial({ color: 0xe8e4dc }));
  cords.frustumCulled = false;
  const cordAnchors = [
    [0.8, 0.6],
    [-0.8, 0.6],
    [0, -0.7],
  ] as const;

  group.add(heatShield, backshell, cords);
  if (isLander) group.add(lander);
  else group.add(rover, stage);

  return {
    group,
    apply(pose, flicker, flowTimeS) {
      heatShield.visible = pose.heatShieldShown;
      heatShield.position.y = -pose.heatShieldDropM;
      // Hot surfaces brighten steeply, so well before the peak the shield is still dark.
      heatShieldMaterial.emissiveIntensity = pose.heatGlow ** 2 * 1.5;
      plasmaUniforms.uStrength.value = pose.heatGlow;
      plasmaUniforms.uTime.value = flowTimeS;
      backshellMaterial.emissiveIntensity = pose.heatGlow * BACKSHELL_WARMTH;
      plasma.visible = pose.heatGlow > 0.01;
      wake.visible = plasma.visible;

      backshell.visible = pose.backshellShown;
      backshell.position.set(pose.backshellSideM, pose.backshellRiseM, 0);
      chute.visible = pose.chuteOpen > 0;
      lines.visible = pose.chuteOpen > 0.95;
      const open = Math.max(pose.chuteOpen, 0.05);
      chute.scale.set(open, 0.4 + 0.6 * open, open);
      chute.position.y = 4 + (canopyAboveM - 4) * pose.chuteOpen;

      lander.visible = pose.poweredShown;
      rover.visible = pose.poweredShown;
      stage.visible = pose.poweredShown;
      const stageY = ROVER_HEIGHT_M + STAGE_GAP_M + pose.cordM;
      stage.position.set(pose.stageSideM, stageY + pose.stageRiseM, 0);
      plume.strength.value = pose.engines * (0.22 + 0.06 * flicker);
      const loweringStarted = pose.cordsShown || pose.stageRiseM > 0;
      const firing = loweringStarted ? (spec.skycraneEnginesFiring ?? plumes.length) : plumes.length;
      // Which engines stop is not in our sources: one of each pair, stylised.
      plumes.forEach((p, i) => {
        p.visible = pose.engines > 0.01 && (firing >= plumes.length || (i % 2 === 0 && i / 2 < firing));
        p.scale.y = 0.9 + 0.2 * flicker;
      });

      cords.visible = pose.cordsShown;
      if (pose.cordsShown) {
        const attr = cordGeometry.getAttribute("position") as THREE.BufferAttribute;
        cordAnchors.forEach(([x, z], i) => {
          attr.setXYZ(i * 2, x, ROVER_HEIGHT_M - 0.4, z);
          attr.setXYZ(i * 2 + 1, x * 1.2, stageY, z * 1.2);
        });
        attr.needsUpdate = true;
      }
    },
  };
}
