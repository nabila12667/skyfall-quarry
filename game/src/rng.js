// rng.js — seeded randomness for terrain.
//
// One generator (sfc32) drives everything with a random streak: boulders, driftdust pockets and
// the placement jitter. The island silhouettes instead read a smooth value-noise field, so a seed
// always grows the same coastline no matter how many random draws came before it.

const TO_UNIT = 1 / 4294967296;

/** sfc32: four state words, three shifts and an add. Returns floats in [0, 1). */
export function makeRandom(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  let b = (0x243f6a88 ^ a) >>> 0;
  let c = (0xb7e15162 ^ (a << 13)) >>> 0;
  let d = (0xdeadbeef ^ a) >>> 0;

  return function draw() {
    const sum = (a + b + d) >>> 0;
    d = (d + 1) >>> 0;
    a = (b ^ (b >>> 9)) >>> 0;
    b = (c + (c << 3)) >>> 0;
    c = (((c << 21) | (c >>> 11)) + sum) >>> 0;
    return sum * TO_UNIT;
  };
}

/** A stable hash of two lattice coordinates and a salt, in [0, 1). */
function corner(x, y, salt) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) * TO_UNIT;
}

/** Smoothstep, so lattice corners meet without visible creases. */
function ease(t) {
  return t * t * (3 - 2 * t);
}

/** Value noise on the integer lattice, remapped to [-1, 1]. */
export function valueNoise(x, y, salt) {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const fx = ease(x - cellX);
  const fy = ease(y - cellY);

  const southWest = corner(cellX, cellY, salt);
  const southEast = corner(cellX + 1, cellY, salt);
  const northWest = corner(cellX, cellY + 1, salt);
  const northEast = corner(cellX + 1, cellY + 1, salt);

  const south = southWest + (southEast - southWest) * fx;
  const north = northWest + (northEast - northWest) * fx;
  return (south + (north - south) * fy) * 2 - 1;
}

/** Two octaves: broad shapes with a finer grain riding on top. */
export function rollingNoise(x, y, salt) {
  return valueNoise(x, y, salt) * 0.68 + valueNoise(x * 2.13 + 4.5, y * 2.13 + 4.5, salt + 97) * 0.32;
}

/** An integer in [low, high], inclusive. */
export function pickInt(draw, low, high) {
  return low + Math.floor(draw() * (high - low + 1));
}
