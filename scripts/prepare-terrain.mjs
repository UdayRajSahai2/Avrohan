// One-off: turns a USGS elevation model (and, where there is one, an image mosaic) of a
// landing site into the small files the scene loads from public/terrain/.
//
//   node scripts/prepare-terrain.mjs jezero <folder with the two Jezero .tif files>
//   node scripts/prepare-terrain.mjs gale       (reads USGS's files over HTTP)
//   node scripts/prepare-terrain.mjs insight    (reads USGS's file over HTTP)
//
// Inputs (USGS Astrogeology; licences and credits in docs/data-sources.md):
//   jezero   Mars 2020 Science Investigation CTX DEM (20 m) and CTX orthoimage (5 m),
//            uncompressed GeoTIFFs downloaded beforehand.
//   gale     MSL Gale Merged DEM (1 m) and Orthophoto (25 cm), read from the GDAL overview
//            files (.ovr) USGS publishes next to them: the DEM at 16 m, the image at 4 m near
//            the site and 16 m for the whole patch. Only the tiles needed are downloaded.
//   insight  CTX DTM of InSight landing ellipse 9 (20 m). No image: the scene colours this
//            patch from the regional map alone.
// Layouts (size, data offset or tiles, projection) come from each product's label or
// .vrt and are checked against the bytes received.
//
// Outputs, for <site>:
//   public/terrain/<site>-terrain.json   grid axes (degrees), image bounds (or null), metadata
//   public/terrain/<site>-heights.bin    Int16 heights above the landing site, in heightUnitM
//   public/terrain/<site>-near.jpg, <site>-far.jpg  greyscale images, where there is an image
//     (made as PNG, converted with Windows' System.Drawing when it is available)
//
// Downloads are polite: one request at a time, each response cached under .cache/terrain/
// (gitignored) so a rerun fetches nothing, and a User-Agent naming the project. Set
// AVROHAN_CONTACT (an email or URL) to add a contact to it; none is hard-coded.
//
// Requires Node 22 or later (zlib.crc32, global fetch).

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";

const R_M = 3396190; // sphere radius of all three products' projections (labels)
const DEG = Math.PI / 180;
const S3 = "https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic";

// Gale overview levels: same extent as the full-resolution file, so the pixel size is the
// full extent over the level's size (DEM 32,980 × 57,440 m; orthophoto 45,000 × 70,000 m).
const GALE_DEM_EXTENT = { ulX: 8127993.4927860238, ulY: -244781.07518943801, widthM: 32980, heightM: 57440 };
const GALE_ORTHO_EXTENT = { ulX: 8126248, ulY: -241164, widthM: 45000, heightM: 70000 };

const SITES = {
  jezero: {
    missionFile: "perseverance-edl.json",
    source:
      "USGS Astrogeology, Mars 2020 Science Investigation CTX DEM Mosaic (20 m) and CTX Orthoimage Mosaic (5 m) of Jezero crater; public domain",
    // Equirectangular, standard parallel 18.4663°, centre longitude 0° (PDS4 labels).
    projection: { centreLonDeg: 0, stdParallelDeg: 18.4663 },
    heightUnitM: 0.1,
    maxHalfM: Infinity,
    dem: {
      kind: "raw",
      file: "M20_JezeroCrater_CTXDEM_20m.tif",
      type: "f32",
      width: 4456,
      height: 5067,
      offset: 31092,
      pixelX: 20,
      pixelY: 20,
      ulX: 4328999.99999999814,
      ulY: 1143420.00000000279,
      valid: (v) => v > -1e30, // label: -3.4028234663852886e+38
    },
    nearImage: "ortho",
    farImage: "ortho",
    images: {
      ortho: {
        kind: "raw",
        file: "M20_JezeroCrater_CTXortho_mosaic_5m.tif",
        type: "u8",
        width: 17766,
        height: 20234,
        offset: 122036,
        pixelX: 5.00206468110262659,
        pixelY: 5.00226297161329292,
        ulX: 4329192.10812596045,
        ulY: 1143347.42417499796,
        valid: (v) => v > 0,
      },
    },
  },
  gale: {
    missionFile: "curiosity-edl.json",
    source:
      "USGS Astrogeology, MSL Gale Merged DEM Mosaic (1 m, read at 16 m) and Orthophoto Mosaic (25 cm, read at 4 m and 16 m), from HRSC, CTX and HiRISE data; credit JPL-Caltech, NASA, USGS Astrogeology, University of Arizona",
    // Equirectangular, centre longitude 0°, standard parallel 0° (.vrt).
    projection: { centreLonDeg: 0, stdParallelDeg: 0 },
    heightUnitM: 0.2, // Mount Sharp's slopes rise more than 3.3 km above the site: 0.1 m steps overflow Int16
    maxHalfM: Infinity,
    dem: {
      kind: "tiff",
      url: `${S3}/Mars/MSL/MSL_Gale_DEM_Mosaic_1m_v3.tif.ovr`,
      level: 2, // 2062 × 3590
      extent: GALE_DEM_EXTENT,
      valid: (v) => v > -32000, // .vrt: NoDataValue -32767
    },
    nearImage: "ortho4m",
    farImage: "ortho16m",
    images: {
      ortho4m: { kind: "tiff", url: `${S3}/Mars/MSL/MSL_Gale_Orthophoto_Mosaic_25cm_v3.tif.ovr`, level: 2, extent: GALE_ORTHO_EXTENT, valid: (v) => v > 0 },
      ortho16m: { kind: "tiff", url: `${S3}/Mars/MSL/MSL_Gale_Orthophoto_Mosaic_25cm_v3.tif.ovr`, level: 4, extent: GALE_ORTHO_EXTENT, valid: (v) => v > 0 },
    },
  },
  insight: {
    missionFile: "insight-edl.json",
    source:
      "USGS Astrogeology, CTX Digital Terrain Model of Mars InSight Landing Site Ellipse 9 Center (20 m; Fergason et al. 2017); public domain",
    // Equirectangular, centre longitude 180°, standard parallel 0° (ISIS label).
    projection: { centreLonDeg: 180, stdParallelDeg: 0 },
    heightUnitM: 0.1,
    // The DTM runs 160 km north to south; keep about 100 km of it, like Jezero's patch.
    maxHalfM: 50000,
    dem: {
      kind: "raw",
      url: `${S3}/insight_landing_site_dtm/F02_036761_1828_F04_037262_1841_20m_DTM_destripe.tif`,
      type: "f32",
      width: 2276,
      height: 7892,
      offset: 63807, // ISIS label StartByte 63808 counts from 1; offset + data = file size exactly
      pixelX: 20.2358017077410004,
      pixelY: 20.2358017077410004,
      ulX: -2650606.72249019984,
      ulY: 319584.016370359983,
      valid: (v) => v > -1e30, // ISIS special pixels are below -3.4e38
    },
    nearImage: null,
    farImage: null,
    images: {},
  },
};

const siteName = process.argv[2];
const site = SITES[siteName];
if (!site) throw new Error(`Usage: node scripts/prepare-terrain.mjs <${Object.keys(SITES).join("|")}> [input folder]`);
const inputDir = process.argv[3];
const outDir = resolve("public/terrain");

// Landing site: read from the mission file, so the terrain is centred where the vehicle lands.
const mission = JSON.parse(readFileSync(resolve("src/data", site.missionFile), "utf8"));
const SITE_LAT_DEG = mission.site.lat_deg;
const SITE_LON_DEG = mission.site.lon_deg_east;

const { centreLonDeg, stdParallelDeg } = site.projection;
const xScale = R_M * Math.cos(stdParallelDeg * DEG);
const xToLon = (x) => x / xScale / DEG + centreLonDeg;
const yToLat = (y) => y / R_M / DEG;
const lonToX = (lon) => (lon - centreLonDeg) * DEG * xScale;
const latToY = (lat) => lat * DEG * R_M;

// --- Reading rasters ---------------------------------------------------------------
// A raster here: { data (typed array), width, height, pixelX, pixelY, ulX, ulY, valid }.

const cacheDir = resolve(".cache/terrain");
const userAgent = `Avrohan-terrain-prep/1.0${process.env.AVROHAN_CONTACT ? ` (${process.env.AVROHAN_CONTACT})` : ""}`;

async function httpRange(url, start, length) {
  const cached = join(cacheDir, `${createHash("sha256").update(`${url} ${start} ${length}`).digest("hex")}.bin`);
  if (existsSync(cached)) return readFileSync(cached);
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { headers: { Range: `bytes=${start}-${start + length - 1}`, "User-Agent": userAgent } });
      if (r.status !== 206) throw new Error(`${url}: HTTP ${r.status}`);
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length !== length) throw new Error(`${url}: ${b.length} bytes, expected ${length}`);
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(cached, b);
      return b;
    } catch (err) {
      if (attempt >= 4) throw err;
      await new Promise((ok) => setTimeout(ok, 1000 * attempt));
    }
  }
}

const typed = (buf, type) =>
  type === "f32"
    ? new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length))
    : new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));

async function loadRaw(p) {
  const bpp = p.type === "f32" ? 4 : 1;
  const length = p.width * p.height * bpp;
  let bytes;
  if (p.url) {
    bytes = await httpRange(p.url, p.offset, length);
  } else {
    if (!inputDir) throw new Error(`${p.file}: give the input folder`);
    const path = join(inputDir, p.file);
    const size = statSync(path).size;
    if (size !== p.offset + length) throw new Error(`${p.file}: ${size} bytes, label implies ${p.offset + length}`);
    bytes = readFileSync(path).subarray(p.offset);
  }
  return { data: typed(bytes, p.type), ...pick(p, ["width", "height", "pixelX", "pixelY", "ulX", "ulY", "valid"]) };
}
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

/** Reads one IFD (image level) of a tiled, uncompressed (Big)TIFF over HTTP. */
async function tiffLevel(url, level) {
  const head = await httpRange(url, 0, 16);
  const le = head.toString("ascii", 0, 2) === "II";
  const u16 = (b, o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
  const u32 = (b, o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  const u64 = (b, o) => Number(le ? b.readBigUInt64LE(o) : b.readBigUInt64BE(o));
  const big = u16(head, 2) === 43;
  const entrySize = big ? 20 : 12;
  let ifd = big ? u64(head, 8) : u32(head, 4);
  for (let n = 0; ifd; n++) {
    const count = big ? u64(await httpRange(url, ifd, 8), 0) : u16(await httpRange(url, ifd, 2), 0);
    const body = await httpRange(url, ifd + (big ? 8 : 2), count * entrySize + (big ? 8 : 4));
    if (n === level) {
      const tags = new Map();
      for (let i = 0; i < count; i++) {
        const e = i * entrySize;
        const tag = u16(body, e);
        const type = u16(body, e + 2);
        const cnt = big ? u64(body, e + 4) : u32(body, e + 4);
        const at = e + (big ? 12 : 8);
        const size = { 3: 2, 4: 4, 16: 8 }[type] ?? 1;
        const read = (b, o) => (type === 3 ? u16(b, o) : type === 16 ? u64(b, o) : type === 4 ? u32(b, o) : b[o]);
        let values;
        if (size * cnt <= (big ? 8 : 4)) values = Array.from({ length: cnt }, (_, k) => read(body, at + k * size));
        else {
          const off = big ? u64(body, at) : u32(body, at);
          const b = await httpRange(url, off, size * cnt);
          values = Array.from({ length: cnt }, (_, k) => read(b, k * size));
        }
        tags.set(tag, values);
      }
      const one = (t) => tags.get(t)?.[0];
      if (one(259) !== 1) throw new Error(`${url} level ${level}: compressed (${one(259)}); expected none`);
      if (!tags.has(322)) throw new Error(`${url} level ${level}: not tiled`);
      return {
        width: one(256),
        height: one(257),
        bits: one(258),
        sampleFormat: one(339) ?? 1,
        tileW: one(322),
        tileH: one(323),
        offsets: tags.get(324),
        bytes: tags.get(325),
      };
    }
    ifd = big ? u64(body, count * entrySize) : u32(body, count * entrySize);
  }
  throw new Error(`${url}: no level ${level}`);
}

/** A window (in level pixels) of a tiled TIFF level, as a raster. */
async function loadTiffWindow(p, c0, r0, c1, r1) {
  const t = await tiffLevel(p.url, p.level);
  const type = t.bits === 32 && t.sampleFormat === 3 ? "f32" : t.bits === 8 ? "u8" : null;
  if (!type) throw new Error(`${p.url}: unsupported ${t.bits}-bit format ${t.sampleFormat}`);
  const bpp = t.bits / 8;
  c0 = Math.max(0, c0);
  r0 = Math.max(0, r0);
  c1 = Math.min(t.width, c1);
  r1 = Math.min(t.height, r1);
  const w = c1 - c0;
  const h = r1 - r0;
  const data = type === "f32" ? new Float32Array(w * h) : new Uint8Array(w * h);
  const across = Math.ceil(t.width / t.tileW);
  const tileBytes = t.tileW * t.tileH * bpp;
  // Needed tiles, merged into runs that sit next to each other in the file.
  const tiles = [];
  for (let tr = Math.floor(r0 / t.tileH); tr <= Math.floor((r1 - 1) / t.tileH); tr++) {
    for (let tc = Math.floor(c0 / t.tileW); tc <= Math.floor((c1 - 1) / t.tileW); tc++) {
      const k = tr * across + tc;
      if (t.bytes[k] !== tileBytes) throw new Error(`${p.url}: tile ${k} is ${t.bytes[k]} bytes, expected ${tileBytes}`);
      tiles.push({ tr, tc, offset: t.offsets[k] });
    }
  }
  tiles.sort((a, b) => a.offset - b.offset);
  const runs = [];
  for (const tile of tiles) {
    const last = runs[runs.length - 1];
    if (last && last.offset + last.tiles.length * tileBytes === tile.offset && last.tiles.length < 64) last.tiles.push(tile);
    else runs.push({ offset: tile.offset, tiles: [tile] });
  }
  let next = 0;
  const worker = async () => {
    while (next < runs.length) {
      const run = runs[next++];
      const buf = await httpRange(p.url, run.offset, run.tiles.length * tileBytes);
      run.tiles.forEach((tile, i) => {
        const px = typed(buf.subarray(i * tileBytes, (i + 1) * tileBytes), type);
        for (let y = 0; y < t.tileH; y++) {
          const r = tile.tr * t.tileH + y;
          if (r < r0 || r >= r1) continue;
          for (let x = 0; x < t.tileW; x++) {
            const c = tile.tc * t.tileW + x;
            if (c < c0 || c >= c1) continue;
            data[(r - r0) * w + (c - c0)] = px[y * t.tileW + x];
          }
        }
      });
    }
  };
  await worker(); // one request at a time
  const pixelX = p.extent.widthM / t.width;
  const pixelY = p.extent.heightM / t.height;
  return { data, width: w, height: h, pixelX, pixelY, ulX: p.extent.ulX + c0 * pixelX, ulY: p.extent.ulY - r0 * pixelY, valid: p.valid };
}

/** Loads the raster, or for a tiled TIFF only the part covering a projection box. */
async function loadRaster(p, box) {
  if (p.kind === "raw") return loadRaw(p);
  const t = await tiffLevel(p.url, p.level);
  const pixelX = p.extent.widthM / t.width;
  const pixelY = p.extent.heightM / t.height;
  if (!box) return loadTiffWindow(p, 0, 0, t.width, t.height);
  const c0 = Math.floor((box.x0 - p.extent.ulX) / pixelX) - 2;
  const c1 = Math.ceil((box.x1 - p.extent.ulX) / pixelX) + 2;
  const r0 = Math.floor((p.extent.ulY - box.y1) / pixelY) - 2;
  const r1 = Math.ceil((p.extent.ulY - box.y0) / pixelY) + 2;
  return loadTiffWindow(p, c0, r0, c1, r1);
}

const rasterBox = (r) => ({ x0: r.ulX, x1: r.ulX + r.width * r.pixelX, y0: r.ulY - r.height * r.pixelY, y1: r.ulY });
/** A product's footprint in projection metres, from its label or .vrt, without loading it. */
const specBox = (p) =>
  p.kind === "raw" ? rasterBox(p) : { x0: p.extent.ulX, x1: p.extent.ulX + p.extent.widthM, y0: p.extent.ulY - p.extent.heightM, y1: p.extent.ulY };

// --- Elevation -------------------------------------------------------------------

const DEM = await loadRaster(site.dem);
const dem = DEM.data;

// Summed-area tables of valid heights and of the valid count, for box averages.
const W1 = DEM.width + 1;
const sum = new Float64Array(W1 * (DEM.height + 1));
const cnt = new Float64Array(W1 * (DEM.height + 1));
for (let r = 0; r < DEM.height; r++) {
  let rowSum = 0;
  let rowCnt = 0;
  for (let c = 0; c < DEM.width; c++) {
    const h = dem[r * DEM.width + c];
    if (DEM.valid(h)) {
      rowSum += h;
      rowCnt += 1;
    }
    sum[(r + 1) * W1 + c + 1] = sum[r * W1 + c + 1] + rowSum;
    cnt[(r + 1) * W1 + c + 1] = cnt[r * W1 + c + 1] + rowCnt;
  }
}
function boxMean(c0, r0, c1, r1) {
  c0 = Math.max(0, Math.min(DEM.width, c0));
  c1 = Math.max(0, Math.min(DEM.width, c1));
  r0 = Math.max(0, Math.min(DEM.height, r0));
  r1 = Math.max(0, Math.min(DEM.height, r1));
  const at = (t, r, c) => t[r * W1 + c];
  const n = at(cnt, r1, c1) - at(cnt, r0, c1) - at(cnt, r1, c0) + at(cnt, r0, c0);
  if (n < 1) return null;
  return (at(sum, r1, c1) - at(sum, r0, c1) - at(sum, r1, c0) + at(sum, r0, c0)) / n;
}
/** Height at projection coordinates, bilinear between pixel centres; null where there is no data. */
function demBilinear(x, y) {
  const fc = (x - DEM.ulX) / DEM.pixelX - 0.5;
  const fr = (DEM.ulY - y) / DEM.pixelY - 0.5;
  const c = Math.floor(fc);
  const r = Math.floor(fr);
  const tx = fc - c;
  const ty = fr - r;
  let acc = 0;
  let wsum = 0;
  for (const [dc, dr, w] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
    const cc = c + dc;
    const rr = r + dr;
    if (cc < 0 || rr < 0 || cc >= DEM.width || rr >= DEM.height) continue;
    const h = dem[rr * DEM.width + cc];
    if (DEM.valid(h)) {
      acc += h * w;
      wsum += w;
    }
  }
  return wsum > 0.5 ? acc / wsum : null;
}

const siteX = lonToX(SITE_LON_DEG);
const siteY = latToY(SITE_LAT_DEG);
const siteElevationM = demBilinear(siteX, siteY);
if (siteElevationM === null) throw new Error("No elevation at the landing site");

// Grid: 20 m spacing within NEAR_M of the site, then each step 6 % longer than the last
// up to MAX_STEP_M, out to the edge of the data.
const NEAR_M = 3000;
const BASE_STEP_M = 20;
const GROWTH = 1.06;
const MAX_STEP_M = 400;
function axis(limitNeg, limitPos) {
  const side = (limit) => {
    const out = [];
    let s = 0;
    let step = BASE_STEP_M;
    while (s < limit) {
      s = Math.min(s + step, limit);
      out.push(s);
      if (s >= NEAR_M) step = Math.min(step * GROWTH, MAX_STEP_M);
    }
    return out;
  };
  return [...side(limitNeg).reverse().map((s) => -s), 0, ...side(limitPos)];
}

// Keep a margin inside the elevation model and the far image, so every grid cell has data;
// and at most maxHalfM from the site.
const MARGIN_M = 1500;
const farSpec = site.farImage ? site.images[site.farImage] : null;
const demBox = rasterBox(DEM);
const farFull = farSpec ? specBox(farSpec) : demBox;
const westX = Math.max(demBox.x0, farFull.x0, siteX - site.maxHalfM) + MARGIN_M;
const eastX = Math.min(demBox.x1, farFull.x1, siteX + site.maxHalfM) - MARGIN_M;
const northY = Math.min(demBox.y1, farFull.y1, siteY + site.maxHalfM) - MARGIN_M;
const southY = Math.max(demBox.y0, farFull.y0, siteY - site.maxHalfM) + MARGIN_M;

const ex = axis(siteX - westX, eastX - siteX); // metres east of the site, along the projection's x
const ny = axis(siteY - southY, northY - siteY); // metres north, south to north
const steps = (a, i) => Math.max(a[Math.min(i + 1, a.length - 1)] - a[i], a[i] - a[Math.max(i - 1, 0)]);

const heightLimit = 32767;
const heights = new Int16Array(ex.length * ny.length);
let missing = 0;
let minUnits = Infinity;
let maxUnits = -Infinity;
for (let j = 0; j < ny.length; j++) {
  for (let i = 0; i < ex.length; i++) {
    const x = siteX + ex[i];
    const y = siteY + ny[j];
    const stepPx = Math.max(steps(ex, i), steps(ny, j)) / DEM.pixelX;
    let h;
    if (stepPx <= 1.5) {
      h = demBilinear(x, y);
    } else {
      // Coarse cell: average the DEM over the cell so small features don't alias.
      const fc = (x - DEM.ulX) / DEM.pixelX;
      const fr = (DEM.ulY - y) / DEM.pixelY;
      const half = stepPx / 2;
      h = boxMean(Math.round(fc - half), Math.round(fr - half), Math.round(fc + half), Math.round(fr + half));
    }
    if (h === null) {
      // No data here (outside the stereo strip): the mean of the data around, searching
      // wider until some is found, so gaps join smoothly instead of forming flat shelves.
      missing += 1;
      const fc = (x - DEM.ulX) / DEM.pixelX;
      const fr = (DEM.ulY - y) / DEM.pixelY;
      for (let half = Math.max(stepPx, 4); h === null && half < 4 * Math.max(DEM.width, DEM.height); half *= 2) {
        h = boxMean(Math.round(fc - half), Math.round(fr - half), Math.round(fc + half), Math.round(fr + half));
      }
      if (h === null) h = siteElevationM;
    }
    const units = Math.round((h - siteElevationM) / site.heightUnitM);
    if (units < -heightLimit - 1 || units > heightLimit) throw new Error(`Height ${units} × ${site.heightUnitM} m does not fit Int16`);
    heights[j * ex.length + i] = units;
    minUnits = Math.min(minUnits, units);
    maxUnits = Math.max(maxUnits, units);
  }
}

// --- Images ----------------------------------------------------------------------

/** Box-averaged greyscale image of a projection box, ignoring no-data pixels. */
function greyImage(src, x0, y1, x1, y0, outW, outH) {
  const img = new Uint8Array(outW * outH);
  let total = 0;
  let n = 0;
  for (let r = 0; r < outH; r++) {
    const ya = y1 - ((y1 - y0) * r) / outH;
    const yb = y1 - ((y1 - y0) * (r + 1)) / outH;
    const r0 = Math.floor((src.ulY - ya) / src.pixelY);
    const r1 = Math.max(r0 + 1, Math.floor((src.ulY - yb) / src.pixelY));
    for (let c = 0; c < outW; c++) {
      const xa = x0 + ((x1 - x0) * c) / outW;
      const xb = x0 + ((x1 - x0) * (c + 1)) / outW;
      const c0 = Math.floor((xa - src.ulX) / src.pixelX);
      const c1 = Math.max(c0 + 1, Math.floor((xb - src.ulX) / src.pixelX));
      let acc = 0;
      let k = 0;
      for (let rr = Math.max(r0, 0); rr < Math.min(r1, src.height); rr++) {
        for (let cc = Math.max(c0, 0); cc < Math.min(c1, src.width); cc++) {
          const v = src.data[rr * src.width + cc];
          if (src.valid(v)) {
            acc += v;
            k += 1;
          }
        }
      }
      const v = k ? Math.round(acc / k) : 0;
      img[r * outW + c] = v;
      if (k) {
        total += v;
        n += 1;
      }
    }
  }
  return { img, mean: n ? total / n / 255 : 0, emptyFraction: 1 - n / (outW * outH) };
}

function writeGreyPng(path, img, w, h) {
  const raw = Buffer.alloc((w + 1) * h);
  for (let r = 0; r < h; r++) {
    raw[r * (w + 1)] = 0;
    Buffer.from(img.buffer, img.byteOffset + r * w, w).copy(raw, r * (w + 1) + 1);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // greyscale
  writeFileSync(
    path,
    Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]),
  );
}

const box = (b) => ({
  lonWestDeg: +xToLon(b.x0).toFixed(7),
  lonEastDeg: +xToLon(b.x1).toFixed(7),
  latNorthDeg: +yToLat(b.y1).toFixed(7),
  latSouthDeg: +yToLat(b.y0).toFixed(7),
});

mkdirSync(outDir, { recursive: true });
const TEX = 2048;
const NEAR_PX_M = 5; // near image: 2048 px at 5 m (about 10 km), centred on the site
let nearImage = null;
let farImage = null;
const report = {};
if (site.nearImage && site.farImage) {
  const nearHalfM = (TEX * NEAR_PX_M) / 2;
  // Jezero's near image keeps the orthoimage's own pixel size (5.002 m), as before.
  const nearSrcSpec = site.images[site.nearImage];
  const nearHalf = nearSrcSpec.kind === "raw" ? (TEX * nearSrcSpec.pixelX) / 2 : nearHalfM;
  const near = { x0: siteX - nearHalf, x1: siteX + nearHalf, y0: siteY - nearHalf, y1: siteY + nearHalf };
  // Far: the whole grid, at most 2048 px on its long side.
  const far = { x0: siteX + ex[0], x1: siteX + ex[ex.length - 1], y0: siteY + ny[0], y1: siteY + ny[ny.length - 1] };
  const farAspect = (far.x1 - far.x0) / (far.y1 - far.y0);
  const farW = farAspect >= 1 ? TEX : Math.round(TEX * farAspect);
  const farH = farAspect >= 1 ? Math.round(TEX / farAspect) : TEX;

  const nearSrc = await loadRaster(nearSrcSpec, near);
  const farSrc = site.farImage === site.nearImage && nearSrcSpec.kind === "raw" ? nearSrc : await loadRaster(site.images[site.farImage], far);
  const nearImg = greyImage(nearSrc, near.x0, near.y1, near.x1, near.y0, TEX, TEX);
  const farImg = greyImage(farSrc, far.x0, far.y1, far.x1, far.y0, farW, farH);
  writeGreyPng(join(outDir, `${siteName}-near.png`), nearImg.img, TEX, TEX);
  writeGreyPng(join(outDir, `${siteName}-far.png`), farImg.img, farW, farH);
  nearImage = { file: `terrain/${siteName}-near.jpg`, ...box(near), mean: +nearImg.mean.toFixed(4) };
  farImage = { file: `terrain/${siteName}-far.jpg`, ...box(far), mean: +farImg.mean.toFixed(4) };
  report.near = { ...nearImage, emptyFraction: nearImg.emptyFraction };
  report.far = { ...farImage, size: `${farW} x ${farH}`, emptyFraction: farImg.emptyFraction };
}

writeFileSync(join(outDir, `${siteName}-heights.bin`), Buffer.from(heights.buffer));
const manifest = {
  source: site.source,
  siteLatDeg: SITE_LAT_DEG,
  siteLonDegEast: SITE_LON_DEG,
  siteElevationM: +siteElevationM.toFixed(1),
  heightsFile: `terrain/${siteName}-heights.bin`,
  heightUnitM: site.heightUnitM,
  lonDeg: ex.map((e) => +xToLon(siteX + e).toFixed(7)),
  latDeg: ny.map((n) => +yToLat(siteY + n).toFixed(7)),
  nearImage,
  farImage,
};
writeFileSync(join(outDir, `${siteName}-terrain.json`), JSON.stringify(manifest));

// JPEG: Windows' System.Drawing, quality 82. Elsewhere, convert the PNGs by hand.
if (nearImage && process.platform === "win32") {
  for (const name of [`${siteName}-near`, `${siteName}-far`]) {
    const png = join(outDir, `${name}.png`);
    const jpg = join(outDir, `${name}.jpg`);
    execFileSync("powershell", [
      "-NoProfile",
      "-Command",
      `Add-Type -AssemblyName System.Drawing; $img = [System.Drawing.Image]::FromFile('${png}'); ` +
        `$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }; ` +
        `$p = New-Object System.Drawing.Imaging.EncoderParameters(1); ` +
        `$p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]82); ` +
        `$img.Save('${jpg}', $codec, $p); $img.Dispose()`,
    ]);
    rmSync(png);
  }
}

console.log({
  site: siteName,
  grid: `${ex.length} x ${ny.length}`,
  extentKm: [+((ex[ex.length - 1] - ex[0]) / 1000).toFixed(1), +((ny[ny.length - 1] - ny[0]) / 1000).toFixed(1)],
  siteElevationM: manifest.siteElevationM,
  heightRangeM: [+(minUnits * site.heightUnitM).toFixed(1), +(maxUnits * site.heightUnitM).toFixed(1)],
  missingSamples: missing,
  ...report,
});
