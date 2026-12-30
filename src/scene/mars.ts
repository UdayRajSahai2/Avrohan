import * as THREE from "three";

/** Mars volumetric mean radius, NASA Mars Fact Sheet (nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html). */
export const MARS_RADIUS_KM = 3389.5;

const DEG = Math.PI / 180;

/** An equirectangular map of part (or all) of Mars, north up, east to the right. */
export interface MarsMap {
  url: string;
  lonWestDeg: number;
  lonEastDeg: number;
  latNorthDeg: number;
  latSouthDeg: number;
}

/**
 * Unit vector in the Mars-fixed frame for a planetocentric latitude and east longitude.
 * Frame: +y north pole, +x towards latitude 0° longitude 0°, east longitude towards −z,
 * so that seen from outside with north up, east is on the right.
 */
export function marsFixedDirection(latDeg: number, lonDegEast: number, out = new THREE.Vector3()): THREE.Vector3 {
  const lat = latDeg * DEG;
  const lon = lonDegEast * DEG;
  return out.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon));
}

/** Latitude and east longitude (−180° to 180°) of a Mars-fixed unit direction. */
export function latLonOf(dirMarsFixed: THREE.Vector3): { latDeg: number; lonDegEast: number } {
  return {
    latDeg: Math.asin(THREE.MathUtils.clamp(dirMarsFixed.y, -1, 1)) / DEG,
    lonDegEast: Math.atan2(-dirMarsFixed.z, dirMarsFixed.x) / DEG,
  };
}

/** Texture coordinates of a point in a map's box; outside the box they run past 0 to 1. three.js puts v = 1 at the top row. */
export function mapUv(map: Omit<MarsMap, "url">, latDeg: number, lonDegEast: number): { u: number; v: number } {
  let lon = lonDegEast;
  // Keep longitudes on the map's side of the ±180° seam.
  const mid = (map.lonWestDeg + map.lonEastDeg) / 2;
  while (lon < mid - 180) lon += 360;
  while (lon > mid + 180) lon -= 360;
  return {
    u: (lon - map.lonWestDeg) / (map.lonEastDeg - map.lonWestDeg),
    v: (latDeg - map.latSouthDeg) / (map.latNorthDeg - map.latSouthDeg),
  };
}

/**
 * Rotation from the Mars-fixed frame to the scene frame that puts the landing site
 * straight up (+y), so the scene's ground at the site is the plane y = 0.
 */
export function siteUpRotation(latDeg: number, lonDegEast: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromUnitVectors(marsFixedDirection(latDeg, lonDegEast), new THREE.Vector3(0, 1, 0));
}

export interface LocalAxes {
  up: THREE.Vector3;
  north: THREE.Vector3;
  east: THREE.Vector3;
}

/**
 * Local up, north and east at a point on Mars, as scene-frame unit vectors, given the
 * rotation that puts the landing site at the top (`siteUpRotation`).
 */
export function localAxes(latDeg: number, lonDegEast: number, toScene: THREE.Quaternion, out?: LocalAxes): LocalAxes {
  const lat = latDeg * DEG;
  const lon = lonDegEast * DEG;
  const axes = out ?? { up: new THREE.Vector3(), north: new THREE.Vector3(), east: new THREE.Vector3() };
  marsFixedDirection(latDeg, lonDegEast, axes.up).applyQuaternion(toScene);
  axes.north.set(-Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon)).applyQuaternion(toScene);
  axes.east.set(-Math.sin(lon), 0, -Math.cos(lon)).applyQuaternion(toScene);
  return axes;
}

/** Local north and east at the site, as scene-frame unit vectors on the ground plane. */
export function siteNorthEast(latDeg: number, lonDegEast: number): { north: THREE.Vector3; east: THREE.Vector3 } {
  const { north, east } = localAxes(latDeg, lonDegEast, siteUpRotation(latDeg, lonDegEast));
  return { north, east };
}

// Fine detail near the ground: layered noise that darkens and lightens the colour at
// scales from `largestWavelengthM` down to a few centimetres, fading out with distance.
// It is generated, not real imagery (stylised; see docs/known-limits.md).
const detailVertex = /* glsl */ `
  varying vec3 vSurfacePos;
`;
const detailFragment = /* glsl */ `
  varying vec3 vSurfacePos;
  float detailHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float detailNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(detailHash(i), detailHash(i + vec2(1, 0)), u.x),
               mix(detailHash(i + vec2(0, 1)), detailHash(i + vec2(1, 1)), u.x), u.y);
  }
  float groundDetail(float largestWavelengthM, int octaves) {
    float distM = length(vSurfacePos - cameraPosition) * 1000.0;
    vec2 pM = vSurfacePos.xz * 1000.0;
    float shade = 0.0;
    float wavelengthM = largestWavelengthM;
    for (int i = 0; i < 12; i++) {
      if (i >= octaves) break;
      float fade = 1.0 - smoothstep(wavelengthM * 60.0, wavelengthM * 250.0, distM);
      shade += (detailNoise(pM / wavelengthM) - 0.5) * fade * (i < 3 ? 0.22 : 0.3);
      wavelengthM *= 0.42;
    }
    return clamp(1.0 + shade, 0.55, 1.45);
  }
  // Bumps of the same layered noise, as heights in metres (each layer 7% of its
  // wavelength tall), dropped once a layer is smaller than a few pixels so it never shimmers.
  float groundRelief(float largestWavelengthM, int octaves, float pixelM) {
    float distM = length(vSurfacePos - cameraPosition) * 1000.0;
    vec2 pM = vSurfacePos.xz * 1000.0;
    float h = 0.0;
    float wavelengthM = largestWavelengthM;
    for (int i = 0; i < 12; i++) {
      if (i >= octaves) break;
      float fade = smoothstep(2.0, 6.0, wavelengthM / pixelM) * (1.0 - smoothstep(wavelengthM * 60.0, wavelengthM * 250.0, distM));
      h += (detailNoise(pM / wavelengthM + 17.0) - 0.5) * wavelengthM * 0.07 * fade;
      wavelengthM *= 0.42;
    }
    return h;
  }
`;

/**
 * Tilts the shading normal by the generated relief (bump mapping from screen-space
 * derivatives, after Mikkelsen's "Bump Mapping Unparametrized Surfaces on the GPU",
 * the method three.js's own bump map uses), with positions in metres so the bumps keep
 * their true size. Runs after three.js has set the view-space `normal`.
 */
export const reliefNormal = (largestWavelengthM: number, octaves: number) => /* glsl */ `
  {
    vec3 pM = -vViewPosition * 1000.0;
    vec3 dpx = dFdx(pM);
    vec3 dpy = dFdy(pM);
    float pixelM = max(length(dpx), length(dpy));
    float hM = groundRelief(${largestWavelengthM.toFixed(1)}, ${octaves}, pixelM);
    vec3 r1 = cross(dpy, normal);
    vec3 r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dFdx(hM) * r1 + dFdy(hM) * r2);
    normal = normalize(abs(det) * normal - grad);
  }
`;

/**
 * Adds the generated ground detail to a standard material. `colourCode` runs in place of
 * three.js's map lookup and may change `diffuseColor`; it can use `groundDetail(...)`.
 */
export function withGroundDetail(
  material: THREE.MeshStandardMaterial,
  parts: {
    vertexHead?: string;
    vertexBody?: string;
    fragmentHead?: string;
    fragmentStart?: string;
    colourCode: string;
    /** Runs after the normal is set, to tilt it (see `reliefNormal`). */
    normalCode?: string;
  },
  uniforms: Record<string, THREE.IUniform> = {},
): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      detailVertex +
      (parts.vertexHead ?? "") +
      shader.vertexShader.replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>\n  vSurfacePos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n${parts.vertexBody ?? ""}`,
      );
    shader.fragmentShader =
      detailFragment +
      (parts.fragmentHead ?? "") +
      shader.fragmentShader
        .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${parts.fragmentStart ?? ""}`)
        .replace("#include <map_fragment>", parts.colourCode)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${parts.normalCode ?? ""}`);
  };
  // three.js caches programs by onBeforeCompile's source text, which is the same for every
  // caller here; key on the injected code instead so each variant gets its own program.
  const key = Object.values(parts).join("|");
  material.customProgramCacheKey = () => key;
  return material;
}

/** Loads a colour map (sRGB) with the renderer's best filtering. */
export function loadColourMap(url: string, maxAnisotropy: number): Promise<THREE.Texture> {
  return new THREE.TextureLoader().loadAsync(url).then((texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    return texture;
  });
}

/** How far the globe runs on under the terrain patch (about 0.6 km), so no sky shows through the joint. */
const HOLE_INSET_DEG = 0.01;

export interface MarsGlobe {
  mesh: THREE.Mesh;
  /** Stops drawing the globe inside a lat/lon box (where the terrain patch lies), short of its edges. */
  hide(box: Omit<MarsMap, "url">): void;
}

/**
 * Mars at true size, centred at (0, −R, 0) so the landing site sits at the scene origin.
 * The sphere's pole vertex is the landing site, so the surface there is exact rather
 * than a flat facet; texture coordinates are computed per vertex to match the map's box.
 */
export function createMars(latDeg: number, lonDegEast: number, map: Omit<MarsMap, "url">, texture: Promise<THREE.Texture>): MarsGlobe {
  const geometry = new THREE.SphereGeometry(MARS_RADIUS_KM, 384, 384);
  const toMarsFixed = siteUpRotation(latDeg, lonDegEast).invert();
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  const dir = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    dir.fromBufferAttribute(position, i).normalize().applyQuaternion(toMarsFixed);
    const { latDeg: lat, lonDegEast: lon } = latLonOf(dir);
    const { u, v } = mapUv(map, lat, lon);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;

  // A box in map texture coordinates (u0, v0, u1, v1) where the globe is not drawn; empty at first.
  const hole = { value: new THREE.Vector4(1, 1, 0, 0) };
  // Plain Mars colour until the map loads, and if it fails to.
  const material = withGroundDetail(
    new THREE.MeshStandardMaterial({ color: 0x9c5434, roughness: 1, metalness: 0 }),
    {
      vertexHead: "varying vec2 vGlobeUv;\n",
      vertexBody: "vGlobeUv = uv;",
      fragmentHead: "varying vec2 vGlobeUv;\nuniform vec4 uHole;\n",
      fragmentStart: "if (all(greaterThan(vGlobeUv, uHole.xy)) && all(lessThan(vGlobeUv, uHole.zw))) discard;",
      colourCode: "#include <map_fragment>\n diffuseColor.rgb *= groundDetail(1500.0, 9);",
    },
    { uHole: hole },
  );
  texture.then(
    (t) => {
      material.map = t;
      material.color.set(0xffffff);
      material.needsUpdate = true;
    },
    (err: unknown) => console.warn("Mars map failed to load; showing plain colour.", err),
  );

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, -MARS_RADIUS_KM, 0);
  mesh.receiveShadow = true;
  return {
    mesh,
    hide(box) {
      const a = mapUv(map, box.latSouthDeg + HOLE_INSET_DEG, box.lonWestDeg + HOLE_INSET_DEG);
      const b = mapUv(map, box.latNorthDeg - HOLE_INSET_DEG, box.lonEastDeg - HOLE_INSET_DEG);
      hole.value.set(a.u, a.v, b.u, b.v);
    },
  };
}
