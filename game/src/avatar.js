// avatar.js — the digger's box, and the walk / hop / fall loop around it.
//
// Gravity is a single sign: +1 pulls toward lower y, -1 toward higher y. Each axis is moved
// separately and a move that would end inside rock is rewound, so the body slides along walls
// instead of sticking to them. A downward move that gets stopped means the body is standing on a
// floor; an upward one means it is hanging from a roof. Same landing rule either way up.

import { AVATAR } from './tuning.js';

/** A sliver kept between the box and any block face, so resting never counts as overlap. */
const GAP = 1e-4;
/** Longest distance the body may travel along one axis per substep. */
const SLICE = 0.09;
/** How many small lifts may be tried to free a body a block was placed on top of. */
const LIFTS = 30;

export function createAvatar(volume) {
  const body = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: false,
    /** Distance walked, for a future head bob. */
    travelled: 0,
  };

  /** Put the box's feet at (x, y, z), centred on the horizontal cell. */
  function place(x, y, z) {
    body.x = x - AVATAR.width / 2;
    body.z = z - AVATAR.width / 2;
    body.y = y;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.grounded = false;
    body.travelled = 0;
  }

  /** Does the box centred at this position overlap a solid block? */
  function hitsAt(x, y, z) {
    const left = Math.floor(x + GAP);
    const right = Math.floor(x + AVATAR.width - GAP);
    const bottom = Math.floor(y + GAP);
    const top = Math.floor(y + AVATAR.height - GAP);
    const near = Math.floor(z + GAP);
    const far = Math.floor(z + AVATAR.width - GAP);

    for (let cy = bottom; cy <= top; cy += 1) {
      for (let cz = near; cz <= far; cz += 1) {
        for (let cx = left; cx <= right; cx += 1) {
          if (volume.solid(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  const hits = () => hitsAt(body.x, body.y, body.z);

  /**
   * Try to move on one axis. `pull` is gravity's sign, used only to notice a landing on the side
   * gravity holds the body against.
   */
  function nudge(axis, delta, pull) {
    if (delta === 0) return;

    const key = axis === 0 ? 'x' : axis === 1 ? 'y' : 'z';
    const was = body[key];
    body[key] = was + delta;
    if (!hits()) return;

    body[key] = was;
    if (axis === 1) {
      if (delta * pull > 0) body.grounded = true;
      body.vy = 0;
    } else if (axis === 0) {
      body.vx = 0;
    } else {
      body.vz = 0;
    }
  }

  /**
   * One simulation step. `mx` and `mz` are the flat walk direction (length at most 1), `jump` asks
   * for a hop away from the current footing, `pull` is gravity's sign and `speed` the walk pace.
   */
  function step(dt, mx, mz, jump, pull, speed) {
    const wanted = Math.hypot(mx, mz);
    const pace = speed * Math.min(1, wanted);
    const aimX = wanted > 1e-4 ? (mx / wanted) * pace : 0;
    const aimZ = wanted > 1e-4 ? (mz / wanted) * pace : 0;

    // Feet on rock turn quickly; in the air the body keeps most of its momentum.
    const grip = Math.min(1, dt * (body.grounded ? 16 : 5));
    body.vx += (aimX - body.vx) * grip;
    body.vz += (aimZ - body.vz) * grip;

    if (jump && body.grounded) {
      body.vy = -pull * AVATAR.bounce;
      body.grounded = false;
    }

    body.vy += pull * AVATAR.pull * dt;
    if (body.vy > AVATAR.speedCap) body.vy = AVATAR.speedCap;
    if (body.vy < -AVATAR.speedCap) body.vy = -AVATAR.speedCap;

    // Slice a fast move finely enough that the box cannot tunnel through a block.
    const furthest = Math.max(
      Math.abs(body.vx * dt),
      Math.abs(body.vy * dt),
      Math.abs(body.vz * dt),
    );
    const slices = Math.max(1, Math.min(20, Math.ceil(furthest / SLICE)));
    const stepX = (body.vx * dt) / slices;
    const stepY = (body.vy * dt) / slices;
    const stepZ = (body.vz * dt) / slices;

    body.grounded = false;
    for (let slice = 0; slice < slices; slice += 1) {
      nudge(0, stepX, pull);
      nudge(2, stepZ, pull);
      nudge(1, stepY, pull);
    }

    // A block may have been placed on top of us: climb out against gravity, a little at a time.
    if (hits()) {
      for (let lift = 1; lift <= LIFTS; lift += 1) {
        const lifted = body.y - pull * lift * 0.08;
        if (!hitsAt(body.x, lifted, body.z)) {
          body.y = lifted;
          body.vy = 0;
          break;
        }
      }
    }

    body.travelled += (Math.abs(body.vx) + Math.abs(body.vz)) * dt;
    if (body.y > 120) body.y = 120;
    if (body.y < -40) body.y = -40;
  }

  /** Would a block at this cell overlap the box? Used to refuse placing into yourself. */
  function collidesCell(cx, cy, cz) {
    return cx + 1 > body.x && cx < body.x + AVATAR.width
      && cy + 1 > body.y && cy < body.y + AVATAR.height
      && cz + 1 > body.z && cz < body.z + AVATAR.width;
  }

  return { body, place, step, hitsAt, touching: hits, collidesCell };
}
