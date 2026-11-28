// voxels.js — the block volume and the queries the rest of the game makes of it.
//
// One flat Uint8Array holds the world in x-major rows. The same module owns the aiming ray, the
// light estimate baked into meshes, and the drift rule that walks loose blocks one cell at a time
// toward whichever end of the y axis gravity currently points at. Edits mark the cubic tile meshes
// that can have changed, so the renderer only rebuilds those.

import { AIR, MATERIALS, WORLD } from './tuning.js';

/** Seconds between two beats of the drift rule. */
const DRIFT_BEAT = 0.1;
/** The drift scan is refused if a beat arrives later than this; keeps a stalled tab sane. */
const MAX_RAY_STEPS = 512;

export function createVolume() {
  const { sx, sy, sz, tile } = WORLD;
  const cells = new Uint8Array(sx * sy * sz);

  const tilesX = sx / tile;
  const tilesY = sy / tile;
  const tilesZ = sz / tile;
  const tileCount = tilesX * tilesY * tilesZ;
  const dirty = new Uint8Array(tileCount);
  const beat = { left: 0 };

  const index = (x, y, z) => x + sx * (z + sz * y);
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;

  function at(x, y, z) {
    return inside(x, y, z) ? cells[index(x, y, z)] : AIR;
  }

  function solid(x, y, z) {
    return MATERIALS[at(x, y, z)].solid;
  }

  function markTile(tx, ty, tz) {
    if (tx < 0 || ty < 0 || tz < 0 || tx >= tilesX || ty >= tilesY || tz >= tilesZ) return;
    dirty[(tz * tilesY + ty) * tilesX + tx] = 1;
  }

  /**
   * Mark every tile that could have seen this cell change. A cell in the middle of a tile touches
   * only that tile; one sitting on a seam is also read by the mesh across it, for face culling and
   * for the corner shadow test.
   */
  function markAround(x, y, z) {
    const tx = (x / tile) | 0;
    const ty = (y / tile) | 0;
    const tz = (z / tile) | 0;
    const seam =
      x % tile === 0 || x % tile === tile - 1 ||
      y % tile === 0 || y % tile === tile - 1 ||
      z % tile === 0 || z % tile === tile - 1;

    if (!seam) {
      markTile(tx, ty, tz);
      return;
    }
    for (let oz = -1; oz <= 1; oz += 1) {
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) markTile(tx + ox, ty + oy, tz + oz);
      }
    }
  }

  /** Write a block; a write outside the volume is dropped so callers need not clamp. */
  function put(x, y, z, id) {
    if (!inside(x, y, z)) return false;
    cells[index(x, y, z)] = id;
    markAround(x, y, z);
    return true;
  }

  /** Wipe the whole volume to air and request every mesh. */
  function clear() {
    cells.fill(AIR);
    dirty.fill(1);
  }

  /**
   * How bright the open cell (x, y, z) is, from 1 in the open air down to 0.5 in a snug pocket.
   * The mesher bakes it into vertex colour so tunnels sit darker than cliff faces.
   */
  function light(x, y, z) {
    let walls = 0;
    if (solid(x + 1, y, z)) walls += 1;
    if (solid(x - 1, y, z)) walls += 1;
    if (solid(x, y + 1, z)) walls += 1;
    if (solid(x, y - 1, z)) walls += 1;
    if (solid(x, y, z + 1)) walls += 1;
    if (solid(x, y, z - 1)) walls += 1;
    return Math.max(0.5, 1 - walls * 0.085);
  }

  /** Highest solid block in a column, or -1 when the column is empty. */
  function topOf(x, z) {
    for (let y = sy - 1; y >= 0; y -= 1) if (MATERIALS[cells[index(x, y, z)]].solid) return y;
    return -1;
  }

  /** Lowest solid block in a column, or -1 when the column is empty. */
  function bottomOf(x, z) {
    for (let y = 0; y < sy; y += 1) if (MATERIALS[cells[index(x, y, z)]].solid) return y;
    return -1;
  }

  /**
   * March a ray through the volume, one cell boundary per step, and report the first solid cell it
   * enters together with the face it crossed. The normal is zero when the ray begins inside rock:
   * there is no face to build against there. Null when nothing solid lies within `range`.
   */
  function castRay(originX, originY, originZ, dirX, dirY, dirZ, range) {
    let x = Math.floor(originX);
    let y = Math.floor(originY);
    let z = Math.floor(originZ);

    if (solid(x, y, z)) return { x, y, z, nx: 0, ny: 0, nz: 0, distance: 0 };

    const stepX = dirX > 0 ? 1 : dirX < 0 ? -1 : 0;
    const stepY = dirY > 0 ? 1 : dirY < 0 ? -1 : 0;
    const stepZ = dirZ > 0 ? 1 : dirZ < 0 ? -1 : 0;

    const spanX = stepX === 0 ? Infinity : Math.abs(1 / dirX);
    const spanY = stepY === 0 ? Infinity : Math.abs(1 / dirY);
    const spanZ = stepZ === 0 ? Infinity : Math.abs(1 / dirZ);

    let edgeX = stepX === 0 ? Infinity : stepX > 0 ? (x + 1 - originX) / dirX : (originX - x) / -dirX;
    let edgeY = stepY === 0 ? Infinity : stepY > 0 ? (y + 1 - originY) / dirY : (originY - y) / -dirY;
    let edgeZ = stepZ === 0 ? Infinity : stepZ > 0 ? (z + 1 - originZ) / dirZ : (originZ - z) / -dirZ;

    for (let hop = 0; hop < MAX_RAY_STEPS; hop += 1) {
      let nx = 0;
      let ny = 0;
      let nz = 0;
      let travelled;

      if (edgeX <= edgeY && edgeX <= edgeZ) {
        x += stepX;
        travelled = edgeX;
        edgeX += spanX;
        nx = -stepX;
      } else if (edgeY <= edgeZ) {
        y += stepY;
        travelled = edgeY;
        edgeY += spanY;
        ny = -stepY;
      } else {
        z += stepZ;
        travelled = edgeZ;
        edgeZ += spanZ;
        nz = -stepZ;
      }

      if (travelled > range) return null;
      if (solid(x, y, z)) return { x, y, z, nx, ny, nz, distance: travelled };
    }
    return null;
  }

  /**
   * Drift: every loose block falls one cell toward `pull` (+1 is down, -1 is up) once per beat,
   * into air only, and is lost off the edge of the volume. The scan runs from the far side so a
   * block moved this beat is never moved twice. Returns how many blocks shifted.
   */
  function drift(dt, pull) {
    beat.left += dt;
    if (beat.left < DRIFT_BEAT) return 0;
    beat.left = 0;

    const down = pull > 0;
    const from = down ? sy - 2 : 1;
    const toward = down ? -1 : 1;
    let shifted = 0;

    for (let y = from; y >= 0 && y < sy; y += toward) {
      const ahead = y + pull;
      const spills = ahead < 0 || ahead >= sy;
      for (let z = 0; z < sz; z += 1) {
        for (let x = 0; x < sx; x += 1) {
          const id = cells[index(x, y, z)];
          if (!MATERIALS[id].loose) continue;

          if (spills) {
            put(x, y, z, AIR);
            shifted += 1;
            continue;
          }
          if (MATERIALS[cells[index(x, ahead, z)]].solid) continue;
          put(x, ahead, z, id);
          put(x, y, z, AIR);
          shifted += 1;
        }
      }
    }
    return shifted;
  }

  function markAll() {
    dirty.fill(1);
  }

  return {
    cells,
    inside,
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
    solid,
    clear,
    light,
    topOf,
    bottomOf,
    castRay,
    drift,
    markAll,
    resetDrift: () => {
      beat.left = 0;
    },
    dirtyAt: (tileIndex) => dirty[tileIndex] === 1,
    clean: (tileIndex) => {
      dirty[tileIndex] = 0;
    },
  };
}
