// Where the Sun, Earth and the stars were in the Martian sky at a moment. Pure: a UTC time
// in, directions in the Mars-fixed frame out (the frame of `marsFixedDirection`).
//
// Planets: JPL's "Keplerian elements for approximate positions of the major planets",
// Table 1, valid 1800 to 2050 (ssd.jpl.nasa.gov/planets/approx_pos.html). The table gives
// the Earth-Moon barycentre, used here as Earth. Mars's pole and rotation: the IAU 2009
// values in NAIF's pck00010.tpc (BODY499_POLE_RA, _POLE_DEC, _PM). Together good to a few
// hundredths of a degree, far finer than the scene shows. Checked in ephemeris.test.ts
// against the light times the missions published.
import * as THREE from "three";

const DEG = Math.PI / 180;
const DAY_MS = 86_400_000;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const DAYS_PER_CENTURY = 36_525;
/** Terrestrial time minus UTC for 2012 to 2021, to a couple of seconds (32.184 s plus 35 to 37 leap seconds). */
const TT_MINUS_UTC_S = 68;
/** Tilt of Earth's equator to the ecliptic at J2000 (same JPL page). */
const OBLIQUITY = 23.43928 * DEG;
/** Light travel time over one astronomical unit (IAU: 149,597,870.7 km at 299,792.458 km/s). */
const LIGHT_S_PER_AU = 499.0048;

/** a (au), e, I, L, longitude of perihelion, longitude of the node (degrees); then each one's change per century. */
type Elements = readonly [readonly number[], readonly number[]];
const MARS: Elements = [
  [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
  [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
];
const EARTH: Elements = [
  [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
  [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
];

/** Position from the Sun in astronomical units, on the J2000 equator axes (x to the equinox, z to the north pole). */
function heliocentricAu([at, rate]: Elements, centuries: number): THREE.Vector3 {
  const el = (i: number) => (at[i] ?? 0) + (rate[i] ?? 0) * centuries;
  const e = el(1);
  const node = el(5) * DEG;
  const perihelion = el(4) * DEG - node;
  const meanAnomaly = (el(3) - el(4)) * DEG;
  // Kepler's equation by Newton's method; these orbits are nearly round, so it settles at once.
  let E = meanAnomaly;
  for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - meanAnomaly) / (1 - e * Math.cos(E));
  return new THREE.Vector3(el(0) * (Math.cos(E) - e), el(0) * Math.sqrt(1 - e * e) * Math.sin(E), 0)
    .applyAxisAngle(new THREE.Vector3(0, 0, 1), perihelion)
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), el(2) * DEG)
    .applyAxisAngle(new THREE.Vector3(0, 0, 1), node)
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), OBLIQUITY);
}

/** Unit vector on the J2000 equator axes for a right ascension and declination. */
export function equatorialDirection(raDeg: number, decDeg: number, out = new THREE.Vector3()): THREE.Vector3 {
  const ra = raDeg * DEG;
  const dec = decDeg * DEG;
  return out.set(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec));
}

export interface MarsSky {
  /** Directions seen from Mars, unit vectors in the Mars-fixed frame. */
  sun: THREE.Vector3;
  earth: THREE.Vector3;
  /** Turns J2000 equatorial directions (the star catalogue's) into the Mars-fixed frame. */
  fromEquatorial: THREE.Quaternion;
  /** Time light takes from Mars to Earth. */
  lightTimeS: number;
}

/** The sky over Mars at a moment, given in UTC as `Date.parse` returns it. */
export function marsSkyAt(utcMs: number): MarsSky {
  const days = (utcMs - J2000_MS) / DAY_MS + TT_MINUS_UTC_S / 86_400;
  const centuries = days / DAYS_PER_CENTURY;
  const mars = heliocentricAu(MARS, centuries);
  const toEarth = heliocentricAu(EARTH, centuries).sub(mars);

  const poleRaDeg = 317.68143 - 0.1061 * centuries;
  const pole = equatorialDirection(poleRaDeg, 52.8865 - 0.0609 * centuries);
  // The prime meridian's angle W is counted from where Mars's equator climbs through J2000's.
  const node = equatorialDirection(poleRaDeg + 90, 0);
  const primeMeridian = node.applyAxisAngle(pole, (176.63 + 350.89198226 * days) * DEG);
  // Rows of the turn into the Mars-fixed frame: x to longitude 0, y to the pole, z to 90° west.
  const west = primeMeridian.clone().cross(pole);
  const fromEquatorial = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(primeMeridian, pole, west)).invert();

  return {
    sun: mars.clone().negate().normalize().applyQuaternion(fromEquatorial),
    earth: toEarth.clone().normalize().applyQuaternion(fromEquatorial),
    fromEquatorial,
    lightTimeS: toEarth.length() * LIGHT_S_PER_AU,
  };
}
