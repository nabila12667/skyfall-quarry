// noise.js — randomness for growing terrain.
//
// Two separate sources: a fast integer stream (mulberry32) for scattered decisions such as
// boulders and dust pockets, and a lattice value-noise field for the coastline itself, so the
// island silhouettes depend only on the seed rather than on how many stream draws happened first.

const SCALE = 1 / 4294967296;

/** A seeded float stream in [0, 1). Four shifts on one 32-bit word. */
export function streamFrom(seed) {
  let word = (seed >>> 0) || 0x6d2b79f5;
  return function next() {
    word = (word + 0x6d2b79f5) | 0;
    let mixed = word;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) * SCALE;
  };
}

/** Hash a lattice corner to [0, 1). FNV-flavoured mixing, salted per field. */
function lattice(x, y, salt) {
  let h = 0x811c9dc5;
  h = Math.imul(h ^ (x | 0), 0x01000193);
  h = Math.imul(h ^ (y | 0), 0x85ebca6b);
  h = Math.imul(h ^ (salt | 0), 0x9e3779b1);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return (h >>> 0) * SCALE;
}

/** Hermite ease, so neighbouring lattice cells meet without a crease. */
const smooth = (t) => t * t * (3 - 2 * t);

/** Smooth value noise over the integer lattice, remapped to [-1, 1]. */
export function latticeNoise(x, y, salt) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);

  const a = lattice(ix, iy, salt);
  const b = lattice(ix + 1, iy, salt);
  const c = lattice(ix, iy + 1, salt);
  const d = lattice(ix + 1, iy + 1, salt);

  const lower = a + (b - a) * fx;
  const upper = c + (d - c) * fx;
  return (lower + (upper - lower) * fy) * 2 - 1;
}

/** Broad coastlines with a finer grain on top: two octaves, the second offset and skewed. */
export function duneNoise(x, y, salt) {
  const broad = latticeNoise(x, y, salt);
  const grain = latticeNoise(x * 2.13 + 4.5, y * 2.13 + 4.5, salt + 97);
  return broad * 0.68 + grain * 0.32;
}

/** An integer between low and high, both included. */
export function between(next, low, high) {
  return low + Math.floor(next() * (high - low + 1));
}
