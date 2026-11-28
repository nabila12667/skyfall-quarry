// The block grid: one flat array of block ids, chunk bookkeeping so only the meshes near an edit
// are rebuilt, a voxel raycast for the block under the crosshair, and the loose-block rule that
// makes driftdust pour in whichever direction gravity happens to pull.
import { AIR, BLOCKS, CHUNK, WORLD_D, WORLD_H, WORLD_W } from './config.js';

const CHUNKS_X = WORLD_W / CHUNK;
const CHUNKS_Y = WORLD_H / CHUNK;
const CHUNKS_Z = WORLD_D / CHUNK;
const CHUNK_COUNT = CHUNKS_X * CHUNKS_Y * CHUNKS_Z;

export function createWorld() {
  const cells = new Uint8Array(WORLD_W * WORLD_H * WORLD_D);
  const dirty = new Uint8Array(CHUNK_COUNT);

  const index = (x, y, z) => (y * WORLD_D + z) * WORLD_W + x;
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < WORLD_W && y < WORLD_H && z < WORLD_D;

  function get(x, y, z) {
    return inside(x, y, z) ? cells[index(x, y, z)] : AIR;
  }

  function solid(x, y, z) {
    return BLOCKS[get(x, y, z)].solid;
  }

  function markChunk(cx, cy, cz) {
    if (cx < 0 || cy < 0 || cz < 0 || cx >= CHUNKS_X || cy >= CHUNKS_Y || cz >= CHUNKS_Z) return;
    dirty[(cz * CHUNKS_Y + cy) * CHUNKS_X + cx] = 1;
  }

  /**
   * Mark the chunk holding the block, and every chunk around it when the block sits on a chunk
   * face: corner lighting and neighbour tests read one block across the seam.
   */
  function markChunksAround(x, y, z) {
    const cx = (x / CHUNK) | 0;
    const cy = (y / CHUNK) | 0;
    const cz = (z / CHUNK) | 0;
    const onFaceX = x % CHUNK === 0 || x % CHUNK === CHUNK - 1;
    const onFaceY = y % CHUNK === 0 || y % CHUNK === CHUNK - 1;
    const onFaceZ = z % CHUNK === 0 || z % CHUNK === CHUNK - 1;
    if (!onFaceX && !onFaceY && !onFaceZ) {
      markChunk(cx, cy, cz);
      return;
    }
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) markChunk(cx + dx, cy + dy, cz + dz);
      }
    }
  }

  function set(x, y, z, id) {
    if (!inside(x, y, z)) return false;
    cells[index(x, y, z)] = id;
    markChunksAround(x, y, z);
    return true;
  }

  function clear() {
    cells.fill(AIR);
    dirty.fill(1);
  }

  /** Light reaching an open cell: crevices and tunnel walls read darker than open sky. */
  function exposure(x, y, z) {
    let blocked = 0;
    if (solid(x + 1, y, z)) blocked += 1;
    if (solid(x - 1, y, z)) blocked += 1;
    if (solid(x, y + 1, z)) blocked += 1;
    if (solid(x, y - 1, z)) blocked += 1;
    if (solid(x, y, z + 1)) blocked += 1;
    if (solid(x, y, z - 1)) blocked += 1;
    return Math.max(0.5, 1 - blocked * 0.085);
  }

  /** The highest solid block in a column, or -1 for an empty column. */
  function topAt(x, z) {
    for (let y = WORLD_H - 1; y >= 0; y -= 1) if (solid(x, y, z)) return y;
    return -1;
  }

  /** The lowest solid block in a column, or -1 for an empty column. */
  function bottomAt(x, z) {
    for (let y = 0; y < WORLD_H; y += 1) if (solid(x, y, z)) return y;
    return -1;
  }

  /**
   * The first solid block along a ray (Amanatides and Woo's grid walk), together with the face
   * normal it was entered through. Returns null when the ray meets nothing within `maxDist`.
   */
  function raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    let x = Math.floor(ox);
    let y = Math.floor(oy);
    let z = Math.floor(oz);
    if (solid(x, y, z)) return { x, y, z, nx: 0, ny: 0, nz: 0, dist: 0 };

    const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
    const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
    const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
    const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);
    let nextX = stepX === 0 ? Infinity : stepX > 0 ? (x + 1 - ox) / dx : (ox - x) / -dx;
    let nextY = stepY === 0 ? Infinity : stepY > 0 ? (y + 1 - oy) / dy : (oy - y) / -dy;
    let nextZ = stepZ === 0 ? Infinity : stepZ > 0 ? (z + 1 - oz) / dz : (oz - z) / -dz;

    for (let guard = 0; guard < 512; guard += 1) {
      let nx = 0;
      let ny = 0;
      let nz = 0;
      let travelled;
      if (nextX <= nextY && nextX <= nextZ) {
        x += stepX;
        travelled = nextX;
        nextX += deltaX;
        nx = -stepX;
      } else if (nextY <= nextZ) {
        y += stepY;
        travelled = nextY;
        nextY += deltaY;
        ny = -stepY;
      } else {
        z += stepZ;
        travelled = nextZ;
        nextZ += deltaZ;
        nz = -stepZ;
      }
      if (travelled > maxDist) return null;
      if (solid(x, y, z)) return { x, y, z, nx, ny, nz, dist: travelled };
    }
    return null;
  }

  /**
   * Loose blocks pour one cell toward gravity: down (direction 1) or up (direction -1). A block
   * pushed past the edge of the world is gone. Returns how many moved this tick.
   */
  function settle(dt, direction, clock) {
    clock.acc += dt;
    if (clock.acc < 0.1) return 0;
    clock.acc = 0;
    let moved = 0;
    const from = direction > 0 ? WORLD_H - 2 : 1;
    const to = direction > 0 ? -1 : WORLD_H;
    const step = direction > 0 ? -1 : 1;
    for (let y = from; y !== to; y += step) {
      for (let z = 0; z < WORLD_D; z += 1) {
        for (let x = 0; x < WORLD_W; x += 1) {
          const id = cells[index(x, y, z)];
          if (!BLOCKS[id].loose) continue;
          const targetY = y + direction;
          if (targetY < 0 || targetY >= WORLD_H) {
            set(x, y, z, AIR);
            moved += 1;
            continue;
          }
          if (BLOCKS[cells[index(x, targetY, z)]].solid) continue;
          set(x, targetY, z, id);
          set(x, y, z, AIR);
          moved += 1;
        }
      }
    }
    return moved;
  }

  function markAllDirty() {
    dirty.fill(1);
  }

  const chunkDirty = (ci) => dirty[ci] === 1;
  const clearDirty = (ci) => {
    dirty[ci] = 0;
  };

  return {
    cells,
    get,
    set,
    solid,
    clear,
    exposure,
    topAt,
    bottomAt,
    raycast,
    settle,
    markAllDirty,
    chunkDirty,
    clearDirty,
    width: WORLD_W,
    height: WORLD_H,
    depth: WORLD_D,
    chunkCount: CHUNK_COUNT,
    chunkX: CHUNKS_X,
    chunkY: CHUNKS_Y,
    chunkZ: CHUNKS_Z,
  };
}
