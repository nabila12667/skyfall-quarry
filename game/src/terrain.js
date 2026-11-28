// terrain.js — grow the pair of islands a run happens on.
//
// The lower island is a warm quarry: moss and clay over slate and chalk, with a ragged underside.
// The upper island is its upturned twin: a nightmoss floor with duskrock above it, hung with
// stalactites that point into the gap. Ten skyglass shards are then planted, some as open beacons
// and the rest buried a few cells down. Everything is a pure function of the seed.
import {
  KIND, WORLD,
} from './palette.js';
import { makeRandom, rollingNoise } from './rng.js';

const { sx, sy, sz } = WORLD;

const QUARRY = { cx: 29, cz: 35, radius: 20.5 };
const CEILING = { cx: 37, cz: 27, radius: 15.5 };

const col = (x, z) => z * sx + x;

/** The band of rock a column shows, top downward: moss, clay, slate, then chalk. */
function quarryStrata(depth) {
  if (depth === 0) return KIND.mossbed;
  if (depth < 3) return KIND.ochre;
  if (depth < 6) return KIND.slate;
  return KIND.chalk;
}

/** The lower island: a soft dome of rock with dangling tips beneath it. */
function growQuarry(grid, seed, tops) {
  for (let z = 0; z < sz; z += 1) {
    for (let x = 0; x < sx; x += 1) {
      const reach = Math.hypot(x - QUARRY.cx, z - QUARRY.cz);
      const lip = QUARRY.radius + rollingNoise(x * 0.09, z * 0.09, seed + 11) * 3.4;
      if (reach > lip) continue;

      const inward = 1 - reach / lip;
      const crest = 23
        + Math.round(rollingNoise(x * 0.14, z * 0.14, seed + 3) * 2.2)
        + Math.round(inward * 1.6);
      const thickness = 3 + Math.pow(inward, 0.75) * 12.5
        + rollingNoise(x * 0.2, z * 0.2, seed + 5) * 1.8;
      const base = Math.round(crest - thickness);

      tops[col(x, z)] = crest;
      for (let y = Math.max(0, base); y <= crest; y += 1) {
        grid.put(x, y, z, quarryStrata(crest - y));
      }

      // Tips of chalk under the dome, so the silhouette is not a clean disc.
      const tips = Math.round(rollingNoise(x * 0.34, z * 0.34, seed + 17) * 3 + inward * 1.6);
      for (let step = 1; step <= tips; step += 1) grid.put(x, base - step, z, KIND.chalk);
    }
  }
}

/** The upturned island: nightmoss as its floor, duskrock behind it, stalactites below. */
function growCeiling(grid, seed, unders) {
  for (let z = 0; z < sz; z += 1) {
    for (let x = 0; x < sx; x += 1) {
      const reach = Math.hypot(x - CEILING.cx, z - CEILING.cz);
      const lip = CEILING.radius + rollingNoise(x * 0.11 + 9, z * 0.11 + 9, seed + 31) * 3.1;
      if (reach > lip) continue;

      const inward = 1 - reach / lip;
      const floor = 44
        - Math.round(rollingNoise(x * 0.16, z * 0.16, seed + 7) * 2.4)
        - Math.round(inward * 1.4);
      const thickness = 4 + Math.pow(inward, 0.8) * 10
        + rollingNoise(x * 0.22, z * 0.22, seed + 13) * 1.8;
      const cap = Math.round(floor + thickness);

      unders[col(x, z)] = floor;
      const topmost = Math.min(sy - 2, cap);
      for (let y = floor; y <= topmost; y += 1) {
        grid.put(x, y, z, y - floor < 2 ? KIND.nightmoss : KIND.duskrock);
      }

      const tips = Math.round(rollingNoise(x * 0.4 + 5, z * 0.4 + 5, seed + 23) * 3 + inward * 2);
      for (let step = 1; step <= tips; step += 1) grid.put(x, floor - step, z, KIND.nightmoss);
    }
  }
}

/**
 * Replace patches of a column's rock with one block id. `tops` maps a column to its surface
 * height (or -1 when the column has no ground), so the patch sits just under that surface.
 */
function seedPockets(grid, draw, tops, count, id, depth) {
  for (let pocket = 0; pocket < count; pocket += 1) {
    const x = 2 + Math.floor(draw() * (sx - 4));
    const z = 2 + Math.floor(draw() * (sz - 4));
    const surface = tops[col(x, z)];
    if (surface < 0) continue;
    const y = surface - 1 - Math.floor(draw() * depth);
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (grid.at(x + dx, y, z + dz) === KIND.air) continue;
        grid.put(x + dx, y, z + dz, id);
      }
    }
  }
}

/** Loose boulders drifting in the gap: somewhere to stand, and a sense of scale. */
function growBoulders(grid, draw) {
  for (let boulder = 0; boulder < 7; boulder += 1) {
    const angle = draw() * Math.PI * 2;
    const away = 23 + draw() * 9;
    const bx = QUARRY.cx + Math.cos(angle) * away;
    const bz = QUARRY.cz + Math.sin(angle) * away;
    const by = 30 + Math.floor(draw() * 9);
    const size = 1.2 + draw() * 1.5;

    for (let y = Math.floor(by - size); y <= Math.ceil(by + size); y += 1) {
      for (let z = Math.floor(bz - size); z <= Math.ceil(bz + size); z += 1) {
        for (let x = Math.floor(bx - size); x <= Math.ceil(bx + size); x += 1) {
          if (Math.hypot(x - bx, (y - by) * 1.15, z - bz) > size) continue;
          const skin = y > by ? KIND.chalk : draw() < 0.25 ? KIND.slate : KIND.duskrock;
          grid.put(x, y, z, skin);
        }
      }
    }
  }
}

// Ten shards. Four on the quarry (two sitting open, two buried), six on the upturned island
// (three open, three buried), so the twist is required for the majority of the set.
const SHARD_SPOTS = Object.freeze([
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

/** Where a buried shard is allowed to sit, as an offset from its column's surface. */
function burialOffsets(overhead) {
  return overhead ? [3, 4, 2, 5, 1] : [-6, -5, -7, -4, -8, -3];
}

/** Plant every shard at its surface, or a few cells inside the rock when it should be hidden. */
function plantShards(grid, tops, unders) {
  const shards = [];
  for (const spot of SHARD_SPOTS) {
    const surfaces = spot.overhead ? unders : tops;
    const anchor = surfaces[col(spot.x, spot.z)];
    if (anchor < 0) continue;

    const offsets = spot.open ? [0] : burialOffsets(spot.overhead);
    let plantedAt = -1;
    for (const offset of offsets) {
      const candidate = anchor + offset;
      if (candidate < 1 || candidate > sy - 2) continue;
      if (!grid.isSolid(spot.x, candidate, spot.z)) continue;
      plantedAt = candidate;
      break;
    }
    if (plantedAt < 0) continue;

    grid.put(spot.x, plantedAt, spot.z, KIND.skyglass);
    shards.push({
      x: spot.x,
      y: plantedAt,
      z: spot.z,
      open: spot.open,
      overhead: Boolean(spot.overhead),
    });
  }
  return shards;
}

/** Open the four cells beside an exposed quarry shard so it reads as a find, not a wall tile. */
function hollowOut(grid, shards) {
  for (const shard of shards) {
    if (!shard.open || shard.overhead) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const neighbour = grid.at(shard.x + dx, shard.y, shard.z + dz);
      if (neighbour === KIND.mossbed || neighbour === KIND.ochre) {
        grid.put(shard.x + dx, shard.y, shard.z + dz, KIND.air);
      }
    }
  }
}

/**
 * Wipe the grid and grow a fresh world. Returns the planted shards, the spawn point and the two
 * per-column surface maps (height above the quarry's ground, and the ceiling island's floor).
 */
export function generate(grid, seed) {
  grid.scrub();
  const draw = makeRandom(seed ^ 0x51ed270b);
  const tops = new Int16Array(sx * sz).fill(-1);
  const unders = new Int16Array(sx * sz).fill(-1);

  growQuarry(grid, seed, tops);
  growCeiling(grid, seed, unders);

  seedPockets(grid, draw, tops, 9, KIND.drift, 2);
  seedPockets(grid, draw, unders, 7, KIND.drift, 2);

  growBoulders(grid, draw);

  const shards = plantShards(grid, tops, unders);
  hollowOut(grid, shards);

  const ground = tops[col(QUARRY.cx, QUARRY.cz)];
  return {
    shards,
    spawn: {
      x: QUARRY.cx + 0.5,
      y: (ground >= 0 ? ground : 24) + 1,
      z: QUARRY.cz + 0.5,
    },
    tops,
    unders,
  };
}
