// The digger: a small box that walks the grid, jumps away from whatever it is standing on, and is
// stopped by solid blocks one axis at a time. Gravity is just a sign, so the same code holds the
// body to a floor or to a ceiling.
import { PLAYER } from './config.js';

/** The smallest gap kept between the body and a block face, so edges never count as overlaps. */
const SURFACE_EPS = 1e-4;

export function createPlayer(world) {
  const body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: false, walk: 0 };

  function spawn(x, y, z) {
    body.x = x - PLAYER.width / 2;
    body.y = y;
    body.z = z - PLAYER.width / 2;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.onGround = false;
    body.walk = 0;
  }

  function collidesAt(x, y, z) {
    const x0 = Math.floor(x + SURFACE_EPS);
    const x1 = Math.floor(x + PLAYER.width - SURFACE_EPS);
    const y0 = Math.floor(y + SURFACE_EPS);
    const y1 = Math.floor(y + PLAYER.height - SURFACE_EPS);
    const z0 = Math.floor(z + SURFACE_EPS);
    const z1 = Math.floor(z + PLAYER.width - SURFACE_EPS);
    for (let cy = y0; cy <= y1; cy += 1) {
      for (let cz = z0; cz <= z1; cz += 1) {
        for (let cx = x0; cx <= x1; cx += 1) {
          if (world.solid(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  const collides = () => collidesAt(body.x, body.y, body.z);

  /** Move on one axis and undo the move if it lands inside rock; notes landings on gravity's side. */
  function moveAlongAxis(axis, delta, gravitySign) {
    if (delta === 0) return;
    const key = axis === 0 ? 'x' : axis === 1 ? 'y' : 'z';
    const previous = body[key];
    body[key] = previous + delta;
    if (!collides()) return;
    body[key] = previous;
    if (axis === 1) {
      if (delta * gravitySign > 0) body.onGround = true;
      body.vy = 0;
    } else if (axis === 0) {
      body.vx = 0;
    } else {
      body.vz = 0;
    }
  }

  /**
   * One step. `mx` and `mz` are the world-space walk direction (length at most 1), `jump` asks
   * for a hop away from the current floor, and `gravitySign` is 1 for down, -1 for up.
   */
  function update(dt, mx, mz, jump, gravitySign, speed = PLAYER.speed) {
    const inputLength = Math.hypot(mx, mz);
    const moving = inputLength > 1e-4;
    const targetVx = moving ? (mx / inputLength) * speed * Math.min(1, inputLength) : 0;
    const targetVz = moving ? (mz / inputLength) * speed * Math.min(1, inputLength) : 0;
    const grip = body.onGround ? 16 : 5;
    body.vx += (targetVx - body.vx) * Math.min(1, dt * grip);
    body.vz += (targetVz - body.vz) * Math.min(1, dt * grip);

    if (jump && body.onGround) {
      body.vy = -gravitySign * PLAYER.jump;
      body.onGround = false;
    }

    body.vy += gravitySign * PLAYER.gravity * dt;
    body.vy = Math.max(-PLAYER.maxFall, Math.min(PLAYER.maxFall, body.vy));

    // Sweep in small slices so a fast fall cannot tunnel through a block.
    const furthest = Math.max(Math.abs(body.vx * dt), Math.abs(body.vy * dt), Math.abs(body.vz * dt));
    const slices = Math.max(1, Math.min(20, Math.ceil(furthest / 0.09)));
    const dx = (body.vx * dt) / slices;
    const dy = (body.vy * dt) / slices;
    const dz = (body.vz * dt) / slices;
    body.onGround = false;
    for (let i = 0; i < slices; i += 1) {
      moveAlongAxis(0, dx, gravitySign);
      moveAlongAxis(2, dz, gravitySign);
      moveAlongAxis(1, dy, gravitySign);
    }

    // If a block landed on top of us, climb out along the opposite of gravity.
    if (collides()) {
      for (let i = 1; i <= 30; i += 1) {
        const liftedY = body.y - gravitySign * i * 0.08;
        if (!collidesAt(body.x, liftedY, body.z)) {
          body.y = liftedY;
          body.vy = 0;
          break;
        }
      }
    }

    body.walk += (Math.abs(body.vx) + Math.abs(body.vz)) * dt;
    body.y = Math.max(-40, Math.min(120, body.y));
  }

  /** Whether a cell would intersect the body (no placing a block inside yourself). */
  function overlapsCell(cx, cy, cz) {
    return cx + 1 > body.x && cx < body.x + PLAYER.width
      && cy + 1 > body.y && cy < body.y + PLAYER.height
      && cz + 1 > body.z && cz < body.z + PLAYER.width;
  }

  return { body, spawn, update, collidesAt, collides, overlapsCell };
}
