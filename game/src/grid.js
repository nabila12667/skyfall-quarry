// grid.js — the block grid and the handful of queries the rest of the game makes of it.
//
// Blocks live in one flat Uint8Array in x-major order. Edits mark the cubic tile (and any tile
// across a seam) dirty so the renderer rebuilds only the meshes that can have changed. The same
// object also owns the voxel ray used for aiming and the pour rule that moves loose driftdust one
// cell per beat toward whichever way gravity currently points.
import { BLOCKS, KIND, WORLD } from './palette.js';

/** How often the loose-block rule runs, in seconds. */
const POUR_BEAT = 0.1;

export function createGrid() {
  const { sx, sy, sz, tile } = WORLD;
  const cells = new Uint8Array(sx * sy * sz);

  const tilesX = sx / tile;
  const tilesY = sy / tile;
  const tilesZ = sz / tile;
  const tileCount = tilesX * tilesY * tilesZ;
  const dirty = new Uint8Array(tileCount);

  /** Flat array offset for a cell, x-major inside each z row. */
  const slot = (x, y, z) => x + sx * (z + sz * y);

  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;

  function at(x, y, z) {
    return inside(x, y, z) ? cells[slot(x, y, z)] : KIND.air;
  }

  function isSolid(x, y, z) {
    return BLOCKS[at(x, y, z)].solid;
  }

  function touchTile(tx, ty, tz) {
    if (tx < 0 || ty < 0 || tz < 0 || tx >= tilesX || ty >= tilesY || tz >= tilesZ) return;
    dirty[(tz * tilesY + ty) * tilesX + tx] = 1;
  }

  /**
   * Every tile that can see this cell: just its own, unless the cell sits on a tile boundary,
   * where the neighbour test and the corner shading read one block across the seam.
   */
  function touchNeighbourhood(x, y, z) {
    const tx = (x / tile) | 0;
    const ty = (y / tile) | 0;
    const tz = (z / tile) | 0;
    const edgeX = x % tile === 0 || x % tile === tile - 1;
    const edgeY = y % tile === 0 || y % tile === tile - 1;
    const edgeZ = z % tile === 0 || z % tile === tile - 1;
    if (!edgeX && !edgeY && !edgeZ) {
      touchTile(tx, ty, tz);
      return;
    }
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) touchTile(tx + dx, ty + dy, tz + dz);
      }
    }
  }

  /** Write one block. Out-of-bounds writes are ignored so callers need not clamp. */
  function put(x, y, z, id) {
    if (!inside(x, y, z)) return false;
    cells[slot(x, y, z)] = id;
    touchNeighbourhood(x, y, z);
    return true;
  }

  function scrub() {
    cells.fill(KIND.air);
    dirty.fill(1);
  }

  /**
   * How much light an open cell keeps, from 1 in the open air down to 0.5 in a tight pocket.
   * The mesher bakes this into vertex colour so tunnels read darker than cliff faces.
   */
  function openness(x, y, z) {
    let walls = 0;
    if (isSolid(x + 1, y, z)) walls += 1;
    if (isSolid(x - 1, y, z)) walls += 1;
    if (isSolid(x, y + 1, z)) walls += 1;
    if (isSolid(x, y - 1, z)) walls += 1;
    if (isSolid(x, y, z + 1)) walls += 1;
    if (isSolid(x, y, z - 1)) walls += 1;
    return Math.max(0.5, 1 - walls * 0.085);
  }

  /** The highest solid block in a column, or -1 when the column is empty. */
  function highest(x, z) {
    for (let y = sy - 1; y >= 0; y -= 1) if (isSolid(x, y, z)) return y;
    return -1;
  }

  /** The lowest solid block in a column, or -1 when the column is empty. */
  function lowest(x, z) {
    for (let y = 0; y < sy; y += 1) if (isSolid(x, y, z)) return y;
    return -1;
  }

  /**
   * Walk a ray through the grid one cell boundary at a time and report the first solid block it
   * enters, with the face it came through. Null when nothing solid is within `range`.
   */
  function trace(originX, originY, originZ, dirX, dirY, dirZ, range) {
    let x = Math.floor(originX);
    let y = Math.floor(originY);
    let z = Math.floor(originZ);

    if (isSolid(x, y, z)) return { x, y, z, nx: 0, ny: 0, nz: 0, distance: 0 };

    const towardX = dirX > 0 ? 1 : dirX < 0 ? -1 : 0;
    const towardY = dirY > 0 ? 1 : dirY < 0 ? -1 : 0;
    const towardZ = dirZ > 0 ? 1 : dirZ < 0 ? -1 : 0;

    const strideX = towardX === 0 ? Infinity : Math.abs(1 / dirX);
    const strideY = towardY === 0 ? Infinity : Math.abs(1 / dirY);
    const strideZ = towardZ === 0 ? Infinity : Math.abs(1 / dirZ);

    // Distance along the ray to the next boundary on each axis.
    let reachX = towardX === 0 ? Infinity
      : towardX > 0 ? (x + 1 - originX) / dirX : (originX - x) / -dirX;
    let reachY = towardY === 0 ? Infinity
      : towardY > 0 ? (y + 1 - originY) / dirY : (originY - y) / -dirY;
    let reachZ = towardZ === 0 ? Infinity
      : towardZ > 0 ? (z + 1 - originZ) / dirZ : (originZ - z) / -dirZ;

    for (let step = 0; step < 512; step += 1) {
      let nx = 0;
      let ny = 0;
      let nz = 0;
      let travelled;

      if (reachX <= reachY && reachX <= reachZ) {
        x += towardX;
        travelled = reachX;
        reachX += strideX;
        nx = -towardX;
      } else if (reachY <= reachZ) {
        y += towardY;
        travelled = reachY;
        reachY += strideY;
        ny = -towardY;
      } else {
        z += towardZ;
        travelled = reachZ;
        reachZ += strideZ;
        nz = -towardZ;
      }

      if (travelled > range) return null;
      if (isSolid(x, y, z)) return { x, y, z, nx, ny, nz, distance: travelled };
    }
    return null;
  }

  /**
   * Move every loose block one cell the way gravity pulls: `sign` of 1 is down, -1 is up. A
   * block pushed past the edge of the grid is destroyed. Returns how many moved this beat.
   */
  function pour(dt, sign, clock) {
    clock.acc += dt;
    if (clock.acc < POUR_BEAT) return 0;
    clock.acc = 0;

    const downwards = sign > 0;
    const startY = downwards ? sy - 2 : 1;
    const nextY = downwards ? -1 : 1;
    let moved = 0;

    // Scan from the far side so blocks shifted this beat do not move twice in one pass.
    for (let y = startY; y >= 0 && y < sy; y += nextY) {
      const aheadY = y + sign;
      const leavesGrid = aheadY < 0 || aheadY >= sy;
      for (let z = 0; z < sz; z += 1) {
        for (let x = 0; x < sx; x += 1) {
          const id = cells[slot(x, y, z)];
          if (!BLOCKS[id].settles) continue;
          if (leavesGrid) {
            put(x, y, z, KIND.air);
            moved += 1;
            continue;
          }
          if (BLOCKS[cells[slot(x, aheadY, z)]].solid) continue;
          put(x, aheadY, z, id);
          put(x, y, z, KIND.air);
          moved += 1;
        }
      }
    }
    return moved;
  }

  function markAll() {
    dirty.fill(1);
  }

  return {
    cells,
    inBounds: inside,
    spanX: sx,
    spanY: sy,
    spanZ: sz,
    tile,
    tileX: tilesX,
    tileY: tilesY,
    tileZ: tilesZ,
    tileCount,
    at,
    put,
    isSolid,
    scrub,
    openness,
    highest,
    lowest,
    trace,
    pour,
    markAll,
    dirtyAt(tileIndex) {
      return dirty[tileIndex] === 1;
    },
    clean(tileIndex) {
      dirty[tileIndex] = 0;
    },
  };
}
