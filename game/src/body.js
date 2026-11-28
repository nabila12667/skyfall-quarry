// body.js — the digger's collision box and the walk/jump/fall loop.
//
// Gravity is one number, +1 or -1, and every rule below is written once against it: the body is
// pushed along an axis, and if the new position would sit inside rock the move is undone. Landing
// means hitting rock on gravity's side, whether that rock is a floor or a ceiling.
import { BODY } from './palette.js';

/** Kept between the box and a block face so a resting body never counts as an overlap. */
const SKIN = 1e-4;
/** The largest distance the body is allowed to slip along one axis per substep. */
const SLICE = 0.09;

export function createBody(grid) {
  const body = {
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    onGround: false,
    /** Metres walked, for whoever wants a walking bob later. */
    walk: 0,
  };

  function place(x, y, z) {
    body.x = x - BODY.span / 2;
    body.z = z - BODY.span / 2;
    body.y = y;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.onGround = false;
    body.walk = 0;
  }

  /** Does the box at this position overlap any solid block? */
  function hitsAt(x, y, z) {
    const firstX = Math.floor(x + SKIN);
    const lastX = Math.floor(x + BODY.span - SKIN);
    const firstY = Math.floor(y + SKIN);
    const lastY = Math.floor(y + BODY.tall - SKIN);
    const firstZ = Math.floor(z + SKIN);
    const lastZ = Math.floor(z + BODY.span - SKIN);

    for (let cy = firstY; cy <= lastY; cy += 1) {
      for (let cz = firstZ; cz <= lastZ; cz += 1) {
        for (let cx = firstX; cx <= lastX; cx += 1) {
          if (grid.isSolid(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  const hits = () => hitsAt(body.x, body.y, body.z);

  /**
   * Nudge the body along one axis. `sign` is gravity's direction, used to notice a landing: a
   * downward move that gets stopped is standing on a floor, an upward one is hanging from a roof.
   */
  function shift(axis, delta, sign) {
    if (delta === 0) return;
    const key = axis === 1 ? 'y' : axis === 2 ? 'z' : 'x';
    const before = body[key];
    body[key] = before + delta;
    if (!hits()) return;

    // Blocked: go back and kill the velocity that caused it.
    body[key] = before;
    if (axis === 1) {
      if (delta * sign > 0) body.onGround = true;
      body.vy = 0;
    } else if (axis === 0) {
      body.vx = 0;
    } else {
      body.vz = 0;
    }
  }

  /**
   * One simulation step. `mx`/`mz` are the flat walk direction (length at most one), `jump` asks
   * for a hop away from the current footing, `sign` is gravity (+1 down, -1 up).
   */
  function advance(dt, mx, mz, jump, sign, speed) {
    const wanted = Math.hypot(mx, mz);
    const moving = wanted > 1e-4;
    const pace = speed * Math.min(1, wanted);
    const wantVx = moving ? (mx / wanted) * pace : 0;
    const wantVz = moving ? (mz / wanted) * pace : 0;

    // Feet on rock grip hard; in the air the body keeps most of its momentum.
    const grip = Math.min(1, dt * (body.onGround ? 16 : 5));
    body.vx += (wantVx - body.vx) * grip;
    body.vz += (wantVz - body.vz) * grip;

    if (jump && body.onGround) {
      body.vy = -sign * BODY.hop;
      body.onGround = false;
    }

    body.vy += sign * BODY.pull * dt;
    if (body.vy > BODY.terminal) body.vy = BODY.terminal;
    if (body.vy < -BODY.terminal) body.vy = -BODY.terminal;

    // Split a fast move into slices short enough that no block can be skipped over.
    const furthest = Math.max(
      Math.abs(body.vx * dt),
      Math.abs(body.vy * dt),
      Math.abs(body.vz * dt),
    );
    const slices = Math.max(1, Math.min(20, Math.ceil(furthest / SLICE)));
    const stepX = (body.vx * dt) / slices;
    const stepY = (body.vy * dt) / slices;
    const stepZ = (body.vz * dt) / slices;

    body.onGround = false;
    for (let slice = 0; slice < slices; slice += 1) {
      shift(0, stepX, sign);
      shift(2, stepZ, sign);
      shift(1, stepY, sign);
    }

    // A block may have been placed on top of us: climb out against gravity, in small lifts.
    if (hits()) {
      for (let lift = 1; lift <= 30; lift += 1) {
        const lifted = body.y - sign * lift * 0.08;
        if (!hitsAt(body.x, lifted, body.z)) {
          body.y = lifted;
          body.vy = 0;
          break;
        }
      }
    }

    body.walk += (Math.abs(body.vx) + Math.abs(body.vz)) * dt;
    if (body.y > 120) body.y = 120;
    if (body.y < -40) body.y = -40;
  }

  /** Would a block at this cell overlap the box? Used to refuse placing into yourself. */
  function overlapsCell(cx, cy, cz) {
    return cx + 1 > body.x && cx < body.x + BODY.span
      && cy + 1 > body.y && cy < body.y + BODY.tall
      && cz + 1 > body.z && cz < body.z + BODY.span;
  }

  return { body, place, advance, hitsAt, hits, overlapsCell };
}
