import * as THREE from "three";
import { latLonOf, MARS_RADIUS_KM, mapUv, type MarsMap, marsFixedDirection, reliefNormal, siteUpRotation, withGroundDetail } from "./mars";

// Real terrain around the landing site: a USGS elevation model draped, where there is
// one, with a greyscale orbital image mosaic, on the curved surface of Mars. The files in
// public/terrain/ are made by scripts/prepare-terrain.mjs; sources in docs/data-sources.md.
//
// The images are greyscale, so the colour comes from the regional map and the image
// supplies light and dark: its brightness relative to its own average over about 1.5 km,
// the scale the regional map already resolves, so nothing is darkened twice. A site with
// no image (InSight) is coloured by the regional map alone. Towards the edges of the patch
// the heights and the image detail fade out, so the patch meets the smooth globe
// (stylised; see docs/known-limits.md).

type Box = Omit<MarsMap, "url">;

export interface TerrainImage extends Box {
  file: string;
  /** Mean brightness, 0 to 1. */
  mean: number;
}

export interface TerrainManifest {
  siteLatDeg: number;
  siteLonDegEast: number;
  siteElevationM: number;
  heightsFile: string;
  heightUnitM: number;
  /** Grid columns, west to east, and rows, south to north (planetocentric degrees). */
  lonDeg: number[];
  latDeg: number[];
  /** Both images, or neither (null): a site without an image mosaic. */
  nearImage: TerrainImage | null;
  farImage: TerrainImage | null;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const increasing = (a: number[]) => a.every((v, i) => i === 0 || v > (a[i - 1] ?? v));

function parseImage(v: unknown, name: string): TerrainImage {
  if (!isRecord(v) || typeof v.file !== "string") throw new Error(`Invalid terrain manifest: ${name}`);
  const { file, lonWestDeg, lonEastDeg, latNorthDeg, latSouthDeg, mean } = v;
  if (!isNum(lonWestDeg) || !isNum(lonEastDeg) || !isNum(latNorthDeg) || !isNum(latSouthDeg) || !isNum(mean) || mean <= 0) {
    throw new Error(`Invalid terrain manifest: ${name} bounds or mean`);
  }
  if (lonEastDeg <= lonWestDeg || latNorthDeg <= latSouthDeg) throw new Error(`Invalid terrain manifest: ${name} box is empty`);
  return { file, lonWestDeg, lonEastDeg, latNorthDeg, latSouthDeg, mean };
}

/** Checks the terrain manifest at the boundary instead of trusting a cast. */
export function parseTerrainManifest(data: unknown): TerrainManifest {
  if (!isRecord(data)) throw new Error("Invalid terrain manifest: not an object");
  const { siteLatDeg, siteLonDegEast, siteElevationM, heightsFile, heightUnitM, lonDeg, latDeg } = data;
  if (!isNum(siteLatDeg) || !isNum(siteLonDegEast) || !isNum(siteElevationM)) throw new Error("Invalid terrain manifest: site");
  if (typeof heightsFile !== "string" || !isNum(heightUnitM) || heightUnitM <= 0) throw new Error("Invalid terrain manifest: heights");
  const axis = (a: unknown, name: string) => {
    if (!Array.isArray(a) || a.length < 2 || !a.every(isNum) || !increasing(a)) {
      throw new Error(`Invalid terrain manifest: ${name} must be at least two increasing numbers`);
    }
    return a;
  };
  if ((data.nearImage === null) !== (data.farImage === null)) throw new Error("Invalid terrain manifest: give both images or neither");
  return {
    siteLatDeg,
    siteLonDegEast,
    siteElevationM,
    heightsFile,
    heightUnitM,
    lonDeg: axis(lonDeg, "lonDeg"),
    latDeg: axis(latDeg, "latDeg"),
    nearImage: data.nearImage === null ? null : parseImage(data.nearImage, "nearImage"),
    farImage: data.farImage === null ? null : parseImage(data.farImage, "farImage"),
  };
}

/** Index i and fraction t with axis[i] <= v <= axis[i + 1], clamped to the axis ends. */
export function axisCell(axis: number[], v: number): { i: number; t: number } {
  const last = axis.length - 1;
  if (v <= (axis[0] ?? v)) return { i: 0, t: 0 };
  if (v >= (axis[last] ?? v)) return { i: last - 1, t: 1 };
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((axis[mid] ?? 0) <= v) lo = mid;
    else hi = mid;
  }
  const a = axis[lo] ?? 0;
  const b = axis[lo + 1] ?? a;
  return { i: lo, t: b > a ? (v - a) / (b - a) : 0 };
}

/** Distance over which heights and CTX detail fade out towards the patch edge (stylised). */
export const EDGE_FADE_KM = 6;

/** 0 at the patch edge, rising smoothly to 1 at EDGE_FADE_KM inside it. */
export function edgeWeight(distanceToEdgeKm: number): number {
  const x = Math.min(Math.max(distanceToEdgeKm / EDGE_FADE_KM, 0), 1);
  return x * x * (3 - 2 * x);
}

export interface Terrain {
  mesh: THREE.Mesh;
  /** The lat/lon box the patch covers. */
  box: Box;
  /** Ground height (scene km) under a scene point near the site. */
  groundKmAt(xKm: number, zKm: number): number;
  /** Height of the terrain above the smooth globe at a place (km); 0 outside the patch. */
  surfaceKmAt(latDeg: number, lonDegEast: number): number;
}

const KM_PER_DEG_LAT = (MARS_RADIUS_KM * Math.PI) / 180;

/** Stands in for a missing image: brightness 1 everywhere, so the ratio in the shader is 1. */
function flatGreyMap(): THREE.Texture {
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

function loadGreyMap(image: TerrainImage | null, baseUrl: string, maxAnisotropy: number): Promise<THREE.Texture> {
  if (image === null) return Promise.resolve(flatGreyMap());
  return new THREE.TextureLoader().loadAsync(`${baseUrl}${image.file}`).then((texture) => {
    // Brightness data, used as a ratio, so no colour conversion.
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = maxAnisotropy;
    return texture;
  });
}

const terrainVertexHead = /* glsl */ `
  attribute vec2 aNearUv;
  attribute vec2 aFarUv;
  attribute vec2 aRegionUv;
  attribute float aDetail;
  varying vec2 vNearUv;
  varying vec2 vFarUv;
  varying vec2 vRegionUv;
  varying float vDetail;
`;
const terrainVertexBody = /* glsl */ `
  vNearUv = aNearUv;
  vFarUv = aFarUv;
  vRegionUv = aRegionUv;
  vDetail = aDetail;
`;
const terrainFragmentHead = /* glsl */ `
  uniform sampler2D uNear;
  uniform sampler2D uFar;
  uniform sampler2D uRegion;
  uniform float uMean;
  varying vec2 vNearUv;
  varying vec2 vFarUv;
  varying vec2 vRegionUv;
  varying float vDetail;
`;
// Colour from the regional map; light and dark from CTX (5 m near the site, about 50 m
// beyond) as a ratio to its local average (the far image's mip level 5, about 1.5 km a
// texel); then generated detail finer than a CTX pixel.
const terrainColour = /* glsl */ `
  vec2 nearEdge = min(vNearUv, 1.0 - vNearUv);
  float nearW = smoothstep(0.0, 0.06, min(nearEdge.x, nearEdge.y));
  float local = max(textureLod(uFar, vFarUv, 5.0).r, uMean * 0.25);
  float grey = clamp(mix(texture2D(uFar, vFarUv).r, texture2D(uNear, vNearUv).r, nearW) / local, 0.3, 2.2);
  vec3 region = texture2D(uRegion, vRegionUv).rgb;
  diffuseColor.rgb *= region * mix(1.0, grey, vDetail) * groundDetail(4.0, 7);
`;

/**
 * Loads the terrain patch: manifest, heights, both images (if any) and the regional map.
 * Resolves once everything is in, so the patch never shows half-loaded.
 */
export async function loadTerrain(
  baseUrl: string,
  manifestFile: string,
  regionBox: Box,
  regionTexture: Promise<THREE.Texture>,
  maxAnisotropy: number,
): Promise<Terrain> {
  const response = await fetch(`${baseUrl}${manifestFile}`);
  if (!response.ok) throw new Error(`Terrain manifest: HTTP ${response.status}`);
  const manifest = parseTerrainManifest(await response.json());
  const [heightsBuffer, near, far, region] = await Promise.all([
    fetch(`${baseUrl}${manifest.heightsFile}`).then((r) => {
      if (!r.ok) throw new Error(`Terrain heights: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
    loadGreyMap(manifest.nearImage, baseUrl, maxAnisotropy),
    loadGreyMap(manifest.farImage, baseUrl, maxAnisotropy),
    regionTexture,
  ]);
  const { lonDeg, latDeg } = manifest;
  const nx = lonDeg.length;
  const ny = latDeg.length;
  const raw = new Int16Array(heightsBuffer);
  if (raw.length !== nx * ny) throw new Error(`Terrain heights: ${raw.length} values, expected ${nx * ny}`);

  // Heights in km above the landing site, faded to zero towards the edges.
  const west = lonDeg[0] ?? 0;
  const east = lonDeg[nx - 1] ?? 0;
  const south = latDeg[0] ?? 0;
  const north = latDeg[ny - 1] ?? 0;
  const kmPerDegLon = KM_PER_DEG_LAT * Math.cos(THREE.MathUtils.degToRad(manifest.siteLatDeg));
  const heightKm = new Float32Array(nx * ny);
  const detail = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const lat = latDeg[j] ?? 0;
    const dLat = Math.min(lat - south, north - lat) * KM_PER_DEG_LAT;
    for (let i = 0; i < nx; i++) {
      const lon = lonDeg[i] ?? 0;
      const w = edgeWeight(Math.min(dLat, Math.min(lon - west, east - lon) * kmPerDegLon));
      const k = j * nx + i;
      detail[k] = w;
      heightKm[k] = (((raw[k] ?? 0) * manifest.heightUnitM) / 1000) * w;
    }
  }

  const toScene = siteUpRotation(manifest.siteLatDeg, manifest.siteLonDegEast);
  const positions = new Float32Array(nx * ny * 3);
  const nearUv = new Float32Array(nx * ny * 2);
  const farUv = new Float32Array(nx * ny * 2);
  const regionUv = new Float32Array(nx * ny * 2);
  const dir = new THREE.Vector3();
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const lat = latDeg[j] ?? 0;
      const lon = lonDeg[i] ?? 0;
      marsFixedDirection(lat, lon, dir).applyQuaternion(toScene);
      const r = MARS_RADIUS_KM + (heightKm[k] ?? 0);
      positions.set([dir.x * r, dir.y * r - MARS_RADIUS_KM, dir.z * r], k * 3);
      const a = mapUv(manifest.nearImage ?? regionBox, lat, lon);
      const b = mapUv(manifest.farImage ?? regionBox, lat, lon);
      const c = mapUv(regionBox, lat, lon);
      nearUv.set([a.u, a.v], k * 2);
      farUv.set([b.u, b.v], k * 2);
      regionUv.set([c.u, c.v], k * 2);
    }
  }
  const index = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let n = 0;
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      // Columns run west to east and rows south to north; east × north is up, so
      // (a, b, c) is counter-clockwise seen from above.
      index.set([a, b, c, b, d, c], n);
      n += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aNearUv", new THREE.BufferAttribute(nearUv, 2));
  geometry.setAttribute("aFarUv", new THREE.BufferAttribute(farUv, 2));
  geometry.setAttribute("aRegionUv", new THREE.BufferAttribute(regionUv, 2));
  geometry.setAttribute("aDetail", new THREE.BufferAttribute(detail, 1));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const material = withGroundDetail(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }),
    {
      vertexHead: terrainVertexHead,
      vertexBody: terrainVertexBody,
      fragmentHead: terrainFragmentHead,
      colourCode: terrainColour,
      // Bumps from 16 m down to a few centimetres, below what the elevation model shows.
      normalCode: reliefNormal(16, 9),
    },
    { uNear: { value: near }, uFar: { value: far }, uRegion: { value: region }, uMean: { value: manifest.farImage?.mean ?? 1 } },
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;

  const toMarsFixed = toScene.clone().invert();
  const p = new THREE.Vector3();
  const surfaceKmAt = (lat: number, lon: number) => {
    if (lat < south || lat > north || lon < west || lon > east) return 0;
    const ci = axisCell(lonDeg, lon);
    const cj = axisCell(latDeg, lat);
    const at = (i: number, j: number) => heightKm[j * nx + i] ?? 0;
    return (
      (at(ci.i, cj.i) * (1 - ci.t) + at(ci.i + 1, cj.i) * ci.t) * (1 - cj.t) +
      (at(ci.i, cj.i + 1) * (1 - ci.t) + at(ci.i + 1, cj.i + 1) * ci.t) * cj.t
    );
  };
  return {
    surfaceKmAt,
    mesh,
    box: { lonWestDeg: west, lonEastDeg: east, latSouthDeg: south, latNorthDeg: north },
    groundKmAt(xKm, zKm) {
      p.set(xKm, MARS_RADIUS_KM, zKm).normalize();
      const upY = p.y;
      const { latDeg: lat, lonDegEast: lon } = latLonOf(p.applyQuaternion(toMarsFixed));
      return upY * (MARS_RADIUS_KM + surfaceKmAt(lat, lon)) - MARS_RADIUS_KM;
    },
  };
}
