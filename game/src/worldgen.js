// Growing the world: a warm quarry island with moss on top, and an upturned island hanging above
// it, cool and violet, with its nightmoss underside facing down into the gap. Ten skyglass shards
// are planted between the two; some sit exposed as beacons, the rest are buried in the rock.
import {
  AIR, CHALK, DRIFT, DUSKROCK, MOSSBED, NIGHTMOSS, OCHRE, SKYGLASS, SLATE,
  WORLD_D, WORLD_H, WORLD_W,
} from './config.js';
import { createRandom, fbm2 } from './random.js';

const LOWER = { cx: 29, cz: 35, radius: 20.5 };
const UPPER = { cx: 37, cz: 27, radius: 15.5 };

export function generateWorld(world, seed) {
  world.clear();
  const random = createRandom(seed ^ 0x51ed270b);
  const surface = new Int16Array(WORLD_W * WORLD_D).fill(-1);
  const underside = new Int16Array(WORLD_W * WORLD_D).fill(-1);
  const shards = [];

  const column = (x, z) => z * WORLD_W + x;

  // --- the lower quarry: loose slate and chalk under moss and ochre clay ---
  for (let z = 0; z < WORLD_D; z += 1) {
    for (let x = 0; x < WORLD_W; x += 1) {
      const dx = x - LOWER.cx;
      const dz = z - LOWER.cz;
      const d = Math.hypot(dx, dz);
      const rim = LOWER.radius + fbm2(x * 0.09, z * 0.09, seed + 11) * 3.4;
      if (d > rim) continue;
      const radial = 1 - d / rim;
      const top = 23
        + Math.round(fbm2(x * 0.14, z * 0.14, seed + 3) * 2.2)
        + Math.round(radial * 1.6);
      const thickness = 3 + Math.pow(radial, 0.75) * 12.5 + fbm2(x * 0.2, z * 0.2, seed + 5) * 1.8;
      const bottom = Math.round(top - thickness);
      surface[column(x, z)] = top;
      for (let y = Math.max(0, bottom); y <= top; y += 1) {
        const depth = top - y;
        let id = CHALK;
        if (depth === 0) id = MOSSBED;
        else if (depth < 3) id = OCHRE;
        else if (depth < 6) id = SLATE;
        world.set(x, y, z, id);
      }
      // ragged rock hanging under the island, so its silhouette is not a clean disc
      const drip = Math.round(fbm2(x * 0.34, z * 0.34, seed + 17) * 3 + radial * 1.6);
      for (let i = 1; i <= drip; i += 1) world.set(x, bottom - i, z, CHALK);
    }
  }

  // --- the upturned island: its nightmoss underside is the floor once gravity flips ---
  for (let z = 0; z < WORLD_D; z += 1) {
    for (let x = 0; x < WORLD_W; x += 1) {
      const dx = x - UPPER.cx;
      const dz = z - UPPER.cz;
      const d = Math.hypot(dx, dz);
      const rim = UPPER.radius + fbm2(x * 0.11 + 9, z * 0.11 + 9, seed + 31) * 3.1;
      if (d > rim) continue;
      const radial = 1 - d / rim;
      const floor = 44
        - Math.round(fbm2(x * 0.16, z * 0.16, seed + 7) * 2.4)
        - Math.round(radial * 1.4);
      const thickness = 4 + Math.pow(radial, 0.8) * 10 + fbm2(x * 0.22, z * 0.22, seed + 13) * 1.8;
      const ceiling = Math.round(floor + thickness);
      underside[column(x, z)] = floor;
      for (let y = floor; y <= Math.min(WORLD_H - 2, ceiling); y += 1) {
        world.set(x, y, z, y - floor < 2 ? NIGHTMOSS : DUSKROCK);
      }
      // stalactites of nightmoss hanging into the gap
      const drip = Math.round(fbm2(x * 0.4 + 5, z * 0.4 + 5, seed + 23) * 3 + radial * 2);
      for (let i = 1; i <= drip; i += 1) world.set(x, floor - i, z, NIGHTMOSS);
    }
  }

  // --- pockets of driftdust: loose, and the first thing to pour when gravity turns over ---
  scatterPockets(world, random, surface, 9, DRIFT, 2);
  scatterPockets(world, random, underside, 7, DRIFT, 2);

  // --- floating boulders in the gap, for scale and a place to land ---
  for (let b = 0; b < 7; b += 1) {
    const angle = random() * Math.PI * 2;
    const dist = 23 + random() * 9;
    const bx = LOWER.cx + Math.cos(angle) * dist;
    const bz = LOWER.cz + Math.sin(angle) * dist;
    const by = 30 + Math.floor(random() * 9);
    const radius = 1.2 + random() * 1.5;
    for (let y = Math.floor(by - radius); y <= Math.ceil(by + radius); y += 1) {
      for (let z = Math.floor(bz - radius); z <= Math.ceil(bz + radius); z += 1) {
        for (let x = Math.floor(bx - radius); x <= Math.ceil(bx + radius); x += 1) {
          const dd = Math.hypot(x - bx, (y - by) * 1.15, z - bz);
          if (dd > radius) continue;
          world.set(x, y, z, y > by ? CHALK : random() < 0.25 ? SLATE : DUSKROCK);
        }
      }
    }
  }

  // --- ten skyglass shards: two exposed on the quarry, two buried, three exposed above, three buried ---
  const shardSpots = [
    { x: 20, z: 35, exposed: true },
    { x: 38, z: 40, exposed: true },
    { x: 25, z: 42, exposed: false },
    { x: 34, z: 30, exposed: false },
    { x: 30, z: 27, exposed: true, upper: true },
    { x: 40, z: 33, exposed: true, upper: true },
    { x: 43, z: 24, exposed: true, upper: true },
    { x: 34, z: 23, exposed: false, upper: true },
    { x: 31, z: 32, exposed: false, upper: true },
    { x: 45, z: 29, exposed: false, upper: true },
  ];

  for (const spot of shardSpots) {
    const map = spot.upper ? underside : surface;
    const base = map[column(spot.x, spot.z)];
    if (base < 0) continue;
    const offsets = spot.exposed
      ? [0]
      : spot.upper
        ? [3, 4, 2, 5, 1]
        : [-6, -5, -7, -4, -8, -3];
    let y = -1;
    for (const offset of offsets) {
      const candidate = base + offset;
      if (candidate < 1 || candidate > WORLD_H - 2) continue;
      if (!world.solid(spot.x, candidate, spot.z)) continue;
      y = candidate;
      break;
    }
    if (y < 0) continue;
    world.set(spot.x, y, spot.z, SKYGLASS);
    shards.push({ x: spot.x, y, z: spot.z, exposed: spot.exposed, upper: Boolean(spot.upper) });
  }

  // Sculpt a shallow hollow around each exposed quarry shard so it reads as a find, not a tile.
  for (const shard of shards) {
    if (!shard.exposed || shard.upper) continue;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (Math.abs(dx) + Math.abs(dz) !== 1) continue;
        const id = world.get(shard.x + dx, shard.y, shard.z + dz);
        if (id === MOSSBED || id === OCHRE) world.set(shard.x + dx, shard.y, shard.z + dz, AIR);
      }
    }
  }

  const spawnX = LOWER.cx;
  const spawnZ = LOWER.cz;
  const spawnTop = surface[column(spawnX, spawnZ)];
  const spawnY = (spawnTop >= 0 ? spawnTop : 24) + 1;
  return { shards, spawn: { x: spawnX + 0.5, y: spawnY, z: spawnZ + 0.5 }, surface, underside };
}

function scatterPockets(world, random, map, count, id, depthSpan) {
  for (let i = 0; i < count; i += 1) {
    const x = 2 + Math.floor(random() * (WORLD_W - 4));
    const z = 2 + Math.floor(random() * (WORLD_D - 4));
    const top = map[z * WORLD_W + x];
    if (top < 0) continue;
    const y = top - 1 - Math.floor(random() * depthSpan);
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (world.get(x + dx, y, z + dz) === AIR) continue;
        world.set(x + dx, y, z + dz, id);
      }
    }
  }
}
