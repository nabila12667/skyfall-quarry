// A seeded random generator and a touch of value noise. The same seed always grows the same pair
// of islands, which is what keeps the screenshot scenes and a shared seed repeatable.

/** One over 2^32, turning the generator's unsigned integers into floats below 1. */
const INV_UINT32 = 1 / 4294967296;

/** Mulberry32: a compact 32-bit generator returning floats in [0, 1). */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) * INV_UINT32;
  };
}

/** A deterministic hash of two integers and a seed, in [0, 1). */
export function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) * INV_UINT32;
}

/** Smooth value noise in [-1, 1], blended from a lattice of hashed corners. */
export function noise2(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  // Smoothstep the fractional part so the lattice does not show as creases.
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const c00 = hash2(ix, iy, seed);
  const c10 = hash2(ix + 1, iy, seed);
  const c01 = hash2(ix, iy + 1, seed);
  const c11 = hash2(ix + 1, iy + 1, seed);
  const top = c00 + (c10 - c00) * sx;
  const bottom = c01 + (c11 - c01) * sx;
  return (top + (bottom - top) * sy) * 2 - 1;
}

/** Two octaves of value noise in [-1, 1], for a more natural island edge. */
export function fbm2(x, y, seed) {
  return noise2(x, y, seed) * 0.68 + noise2(x * 2.13, y * 2.13, seed + 97) * 0.32;
}
