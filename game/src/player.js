// The digger: a small box that walks the grid, jumps away from whatever it is standing on, and is
// stopped by solid blocks on each axis in turn. Gravity is a sign, so the same code holds it to a
// floor or to a ceiling.
import { PLAYER } from './config.js';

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
    const x0 = Math.floor(x + 1e-4);
    const x1 = Math.floor(x + PLAYER.width - 1e-4);
    const y0 = Math.floor(y + 1e-4);
    const y1 = Math.floor(y + PLAYER.height - 1e-4);
    const z0 = Math.floor(z + 1e-4);
    const z1 = Math.floor(z + PLAYER.width - 1e-4);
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

  function moveAxis(axis, delta, gravitySign) {
    if (delta === 0) return;
    const key = axis === 0 ? 'x' : axis === 1 ? 'y' : 'z';
    const before = body[key];
    body[key] = before + delta;
    if (!collides()) return;
    body[key] = before;
    if (axis === 1) {
      if (delta * gravitySign > 0) body.onGround = true;
      body.vy = 0;
    } else if (axis === 0) body.vx = 0;
    else body.vz = 0;
  }

  /**
   * One step: `mx` and `mz` are the world-space walk direction (length at most 1), `jump` asks for
   * a hop away from the current floor, and `gravitySign` is 1 for down, -1 for up.
   */
  function update(dt, mx, mz, jump, gravitySign, speed = PLAYER.speed) {
    const walk = Math.hypot(mx, mz);
    const targetX = walk > 1e-4 ? (mx / walk) * speed * Math.min(1, walk) : 0;
    const targetZ = walk > 1e-4 ? (mz / walk) * speed * Math.min(1, walk) : 0;
    const grip = body.onGround ? 16 : 5;
    body.vx += (targetX - body.vx) * Math.min(1, dt * grip);
    body.vz += (targetZ - body.vz) * Math.min(1, dt * grip);

    if (jump && body.onGround) {
      body.vy = -gravitySign * PLAYER.jump;
      body.onGround = false;
    }

    body.vy += gravitySign * PLAYER.gravity * dt;
    body.vy = Math.max(-PLAYER.maxFall, Math.min(PLAYER.maxFall, body.vy));

    const stepDistance = Math.max(Math.abs(body.vx * dt), Math.abs(body.vy * dt), Math.abs(body.vz * dt));
    const steps = Math.max(1, Math.min(20, Math.ceil(stepDistance / 0.09)));
    const dx = (body.vx * dt) / steps;
    const dy = (body.vy * dt) / steps;
    const dz = (body.vz * dt) / steps;
    body.onGround = false;
    for (let i = 0; i < steps; i += 1) {
      moveAxis(0, dx, gravitySign);
      moveAxis(2, dz, gravitySign);
      moveAxis(1, dy, gravitySign);
    }

    // If a block landed on top of us, climb out along the opposite of gravity.
    if (collides()) {
      for (let i = 1; i <= 30; i += 1) {
        const y = body.y - gravitySign * i * 0.08;
        if (!collidesAt(body.x, y, body.z)) {
          body.y = y;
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
