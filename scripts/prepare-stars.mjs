// Makes public/stars.bin from the Yale Bright Star Catalogue: the stars Avrohan draws.
// Run by hand, once:  node scripts/prepare-stars.mjs path/to/bsc5.dat
// Get the file (590 kB) from http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz and unzip it.
//
// Output: four little-endian int16 per star, brightest first:
//   right ascension (J2000) x 32767 / 360°, declination (J2000) x 32767 / 90°,
//   visual magnitude x 100, B-V colour x 100.
// Column positions are from the catalogue's own byte-by-byte description (bsc5.readme).
import { readFileSync, writeFileSync } from "node:fs";

/** Faintest star kept: about what a good dark site on Earth shows at a glance. */
const FAINTEST_MAG = 5.5;
/** Colour for the few stars with no B-V: white. */
const NO_COLOUR_BV = 0.3;

const input = process.argv[2];
if (!input) throw new Error("Usage: node scripts/prepare-stars.mjs path/to/bsc5.dat");

const stars = [];
for (const line of readFileSync(input, "latin1").split("\n")) {
  /** Columns as the readme counts them: from 1, last one included. */
  const col = (from, to = from) => line.slice(from - 1, to).trim();
  // Entries with no position are novae and other objects removed from the catalogue.
  if (!col(76, 77) || !col(103, 107)) continue;
  const mag = Number(col(103, 107));
  if (mag > FAINTEST_MAG) continue;
  const raDeg = 15 * (Number(col(76, 77)) + Number(col(78, 79)) / 60 + Number(col(80, 83)) / 3600);
  const decDeg = (col(84) === "-" ? -1 : 1) * (Number(col(85, 86)) + Number(col(87, 88)) / 60 + Number(col(89, 90)) / 3600);
  stars.push({ raDeg, decDeg, mag, bv: col(110, 114) ? Number(col(110, 114)) : NO_COLOUR_BV });
}
stars.sort((a, b) => a.mag - b.mag);

const out = Buffer.alloc(stars.length * 8);
stars.forEach((s, i) => {
  out.writeInt16LE(Math.round((s.raDeg / 360) * 32767), i * 8);
  out.writeInt16LE(Math.round((s.decDeg / 90) * 32767), i * 8 + 2);
  out.writeInt16LE(Math.round(s.mag * 100), i * 8 + 4);
  out.writeInt16LE(Math.round(s.bv * 100), i * 8 + 6);
});
writeFileSync(new URL("../public/stars.bin", import.meta.url), out);
console.log(`${stars.length} stars, ${out.length} bytes; brightest:`, stars.slice(0, 3));
