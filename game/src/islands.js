// islands.js — grow the two islands a run is played on.
//
// The lower island is a warm quarry dome with a ragged underside; the upper one is the same idea
// turned over, a nightmoss floor with duskrock above it and stalactites hanging into the gap.
// Ten skyglass shards are planted afterwards, some left open as beacons and the rest set a few
// cells deep. Every choice is a pure function of the seed.

import { CLAY, DUSK, GLASS, LIME, LOAM, MOSS, POWDER, SHALE, AIR, WORLD } from './tuning.js';
import { duneNoise, streamFrom } from './noise.js';

const { sx, sy, sz } = WORLD;

const QUARRY = Object.freeze({ x: 29, z: 35, reach: 20.5 });
const CEILING = Object.freeze({ x: 37, z: 27, reach: 15.5 });

const column = (x, z) => z * sx + x;

/** The quarry's exposed band, top downward: loam, clay, shale, then chalk. */
function quarryLayer(depth) {
  if (depth === 0) return LOAM;
  if (depth < 3) return CLAY;
  if (depth < 6) return SHALE;
  return LIME;
}

/** The lower dome: a shallow crest with a thick body and chalk tips beneath it. */
function growQuarry(volume, seed, tops) {
  for (let z = 0; z < sz; z += 1) {
    for (let x = 0; x < sx; x += 1) {
      const away = Math.hypot(x - QUARRY.x, z - QUARRY.z);
      const lip = QUARRY.reach + duneNoise(x * 0.09, z * 0.09, seed + 11) * 3.4;
      if (away > lip) continue;

      const inward = 1 - away / lip;
      const crest = 23
        + Math.round(duneNoise(x * 0.14, z * 0.14, seed + 3) * 2.2)
        + Math.round(inward * 1.6);
      const depth = 3 + Math.pow(inward, 0.75) * 12.5
        + duneNoise(x * 0.2, z * 0.2, seed + 5) * 1.8;
      const base = Math.round(crest - depth);

      tops[column(x, z)] = crest;
      for (let y = Math.max(0, base); y <= crest; y += 1) {
        volume.put(x, y, z, quarryLayer(crest - y));
      }

      const tips = Math.round(duneNoise(x * 0.34, z * 0.34, seed + 17) * 3 + inward * 1.6);
      for (let step = 1; step <= tips; step += 1) volume.put(x, base - step, z, LIME);
    }
  }
}

/** The upper island: nightmoss skin on its underside, duskrock behind, stalactites below. */
function growCeiling(volume, seed, unders) {
  for (let z = 0; z < sz; z += 1) {
    for (let x = 0; x < sx; x += 1) {
      const away = Math.hypot(x - CEILING.x, z - CEILING.z);
      const lip = CEILING.reach + duneNoise(x * 0.11 + 9, z * 0.11 + 9, seed + 31) * 3.1;
      if (away > lip) continue;

      const inward = 1 - away / lip;
      const floor = 44
        - Math.round(duneNoise(x * 0.16, z * 0.16, seed + 7) * 2.4)
        - Math.round(inward * 1.4);
      const thickness = 4 + Math.pow(inward, 0.8) * 10
        + duneNoise(x * 0.22, z * 0.22, seed + 13) * 1.8;
      const ceiling = Math.round(floor + thickness);

      unders[column(x, z)] = floor;
      const last = Math.min(sy - 2, ceiling);
      for (let y = floor; y <= last; y += 1) {
        volume.put(x, y, z, y - floor < 2 ? MOSS : DUSK);
      }

      const tips = Math.round(duneNoise(x * 0.4 + 5, z * 0.4 + 5, seed + 23) * 3 + inward * 2);
      for (let step = 1; step <= tips; step += 1) volume.put(x, floor - step, z, MOSS);
    }
  }
}

/** Replace a patch of rock just under a surface with one material, to seed pockets of it. */
function sprinkle(volume, next, surfaces, tries, id, depth) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const x = 2 + Math.floor(next() * (sx - 4));
    const z = 2 + Math.floor(next() * (sz - 4));
    const surface = surfaces[column(x, z)];
    if (surface < 0) continue;

    const y = surface - 1 - Math.floor(next() * depth);
    for (let oz = -1; oz <= 1; oz += 1) {
      for (let ox = -1; ox <= 1; ox += 1) {
        if (volume.at(x + ox, y, z + oz) === AIR) continue;
        volume.put(x + ox, y, z + oz, id);
      }
    }
  }
}

/** A handful of boulders hanging in the gap: somewhere to land, and a sense of scale. */
function hangBoulders(volume, next) {
  for (let n = 0; n < 7; n += 1) {
    const angle = next() * Math.PI * 2;
    const away = 23 + next() * 9;
    const cx = QUARRY.x + Math.cos(angle) * away;
    const cz = QUARRY.z + Math.sin(angle) * away;
    const cy = 30 + Math.floor(next() * 9);
    const radius = 1.2 + next() * 1.5;

    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y += 1) {
      for (let z = Math.floor(cz - radius); z <= Math.ceil(cz + radius); z += 1) {
        for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x += 1) {
          if (Math.hypot(x - cx, (y - cy) * 1.15, z - cz) > radius) continue;
          const skin = y > cy ? LIME : next() < 0.25 ? SHALE : DUSK;
          volume.put(x, y, z, skin);
        }
      }
    }
  }
}

// Ten shard sites: four on the quarry (two open, two buried) and six overhead (three open, three
// buried), so the majority of the set needs gravity turned over.
const SITES = Object.freeze([
  { x: 20, z: 35, open: true },
  { x: 38, z: 40, open: true },
  { x: 25, z: 42, open: false },
  { x: 34, z: 30, open: false },
  { x: 30, z: 27, open: true, overhead: true },
  { x: 40, z: 33, open: true, overhead: true },
  { x: 43, z: 24, open: true, overhead: true },
  { x: 34, z: 23, open: false, overhead: true },
  { x: 31, z: 32, open: false, overhead: true },
  { x: 45, z: 29, open: false, overhead: true },
]);

/** Depth candidates for a buried shard, measured from its island's surface. */
function burial(overhead) {
  return overhead ? [3, 4, 2, 5, 1] : [-6, -5, -7, -4, -8, -3];
}

/** Plant all ten shards, on the surface or a few cells inside the rock. */
function plantShards(volume, tops, unders) {
  const shards = [];

  for (const site of SITES) {
    const surfaceMap = site.overhead ? unders : tops;
    const anchor = surfaceMap[column(site.x, site.z)];
    if (anchor < 0) continue;

    const candidates = site.open ? [0] : burial(site.overhead);
    let resting = -1;
    for (const offset of candidates) {
      const y = anchor + offset;
      if (y < 1 || y > sy - 2) continue;
      if (!volume.solid(site.x, y, site.z)) continue;
      resting = y;
      break;
    }
    if (resting < 0) continue;

    volume.put(site.x, resting, site.z, GLASS);
    shards.push({
      x: site.x,
      y: resting,
      z: site.z,
      open: site.open,
      overhead: Boolean(site.overhead),
    });
  }
  return shards;
}

/** Open the four cells beside an exposed quarry shard so it reads as a find, not a wall tile. */
function openShardPockets(volume, shards) {
  for (const shard of shards) {
    if (!shard.open || shard.overhead) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const beside = volume.at(shard.x + dx, shard.y, shard.z + dz);
      if (beside === LOAM || beside === CLAY) {
        volume.put(shard.x + dx, shard.y, shard.z + dz, AIR);
      }
    }
  }
}

/**
 * Wipe the volume and grow a fresh pair of islands. Returns the planted shards, a spawn point
 * standing on the quarry's crest, and the two per-column surface maps.
 */
export function growIslands(volume, seed) {
  volume.clear();
  const next = streamFrom(seed ^ 0x51ed270b);
  const tops = new Int16Array(sx * sz).fill(-1);
  const unders = new Int16Array(sx * sz).fill(-1);

  growQuarry(volume, seed, tops);
  growCeiling(volume, seed, unders);

  sprinkle(volume, next, tops, 9, POWDER, 2);
  sprinkle(volume, next, unders, 7, POWDER, 2);

  hangBoulders(volume, next);

  const shards = plantShards(volume, tops, unders);
  openShardPockets(volume, shards);

  const ground = tops[column(QUARRY.x, QUARRY.z)];
  return {
    shards,
    spawn: {
      x: QUARRY.x + 0.5,
      y: (ground >= 0 ? ground : 24) + 1,
      z: QUARRY.z + 0.5,
    },
    tops,
    unders,
  };
}

// Kept for callers that want the island centres without re-deriving them.
export const ISLAND_CENTRES = Object.freeze({ quarry: QUARRY, ceiling: CEILING });
