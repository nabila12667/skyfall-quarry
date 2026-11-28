// session.js — the rules of one run.
//
// A run is: break the quarry, build from what breaks, turn gravity over to reach the upturned
// island, and come home with all ten skyglass shards. The void outside the islands eats hull, and
// at zero hull the run ends. One step is split into body, tools, hull and outcome, and everything
// worth announcing leaves through a small event queue that the HUD and audio drain.

import {
  AVATAR, BELT, MATERIALS, HULL_MAX, HULL_REGEN, PACK, PACK_CAP, PICK_INTERVAL, POINTS,
  REACH, VOID_DRAIN, AIR, GLASS,
} from './tuning.js';
import { createVolume } from './voxels.js';
import { growIslands } from './islands.js';
import { createAvatar } from './avatar.js';
import { createView } from './view.js';

export const PHASE = Object.freeze({
  title: 'title',
  play: 'play',
  paused: 'paused',
  won: 'won',
  lost: 'lost',
});

/** The body counts as lost in the void outside this band of heights. */
const VOID_LOW = 0.6;
const VOID_HIGH = 67;
/** Fraction of vertical speed kept when gravity is turned over. */
const FLIP_KEEP = 0.3;

export function createSession() {
  const volume = createVolume();
  const avatar = createAvatar(volume);
  const view = createView();
  const events = [];
  let target = null;

  const state = {
    phase: PHASE.title,
    seed: 0,
    score: 0,
    mined: 0,
    placed: 0,
    crystals: 0,
    total: 0,
    health: HULL_MAX,
    time: 0,
    gravity: 1,
    flips: 0,
    slot: 0,
    satchel: { ...PACK },
    pickLeft: 0,
    inVoid: false,
    wasInVoid: false,
  };

  const announce = (type, text) => events.push({ type, text });
  const carried = (materialId) => state.satchel[materialId] || 0;

  /** Stow one mined block, capped so a stack cannot run away. */
  function stow(materialId) {
    if (materialId === AIR) return;
    state.satchel[materialId] = Math.min(PACK_CAP, carried(materialId) + 1);
  }

  /** Grow a new world and return every run value to its starting point. */
  function reset(seed) {
    state.seed = seed >>> 0;
    const grown = growIslands(volume, state.seed);
    state.total = grown.shards.length;

    state.score = 0;
    state.mined = 0;
    state.placed = 0;
    state.crystals = 0;
    state.health = HULL_MAX;
    state.time = 0;
    state.gravity = 1;
    state.flips = 0;
    state.slot = 0;
    state.satchel = { ...PACK };
    state.pickLeft = 0;
    state.inVoid = false;
    state.wasInVoid = false;

    avatar.place(grown.spawn.x, grown.spawn.y + 0.05, grown.spawn.z);

    // Face the first overhead shard, so the upturned island is in frame from the first step.
    const overhead = grown.shards.find((shard) => shard.overhead);
    if (overhead) {
      view.yaw = Math.atan2(overhead.x - grown.spawn.x, overhead.z - grown.spawn.z);
    }
    view.pitch = 0.24;
    view.roll = 0;
    view.targetRoll = 0;
    view.follow(1 / 60, avatar, 1);

    target = null;
    volume.resetDrift();
    volume.markAll();
    return grown;
  }

  function start(seed) {
    reset(seed);
    state.phase = PHASE.play;
  }

  /** Turn gravity over. Most vertical speed is shed, so the fall begins cleanly. */
  function flip() {
    if (state.phase !== PHASE.play) return;
    state.gravity = -state.gravity;
    state.flips += 1;
    avatar.body.grounded = false;
    avatar.body.vy *= FLIP_KEEP;
    announce('flip', state.gravity < 0
      ? 'Gravity inverted — you fall up'
      : 'Gravity restored — you fall down');
  }

  function choose(index) {
    state.slot = Math.max(0, Math.min(BELT.length - 1, index));
  }

  function scroll(delta) {
    const slots = BELT.length;
    state.slot = (((state.slot + delta) % slots) + slots) % slots;
  }

  /** Cast the crosshair ray and remember the block under it. */
  function aim() {
    const [eyeX, eyeY, eyeZ] = view.eye;
    const [dirX, dirY, dirZ] = view.forward;
    target = volume.castRay(eyeX, eyeY, eyeZ, dirX, dirY, dirZ, REACH);
    return target;
  }

  /** Break the aimed block. Returns whether anything broke, so the pick can be paced. */
  function breakTarget() {
    if (!target) return false;
    const materialId = volume.at(target.x, target.y, target.z);
    if (materialId === AIR) return false;

    volume.put(target.x, target.y, target.z, AIR);
    state.mined += 1;

    if (materialId === GLASS) {
      state.crystals += 1;
      state.score += POINTS.shard;
      announce('crystal', `Skyglass recovered — ${state.crystals} of ${state.total}`);
    } else {
      stow(MATERIALS[materialId].gives);
      state.score += POINTS.block;
      announce('mine');
    }
    return true;
  }

  /**
   * The cell a placement would fill, or null when the aimed face cannot take a block: no aim, no
   * face (the ray began inside rock), an occupied or out-of-bounds cell, or the digger's own box.
   */
  function freeCell() {
    if (!target) return null;
    if (target.nx === 0 && target.ny === 0 && target.nz === 0) return null;

    const cell = { x: target.x + target.nx, y: target.y + target.ny, z: target.z + target.nz };
    if (!volume.inside(cell.x, cell.y, cell.z)) return null;
    if (volume.at(cell.x, cell.y, cell.z) !== AIR) return null;
    if (avatar.collidesCell(cell.x, cell.y, cell.z)) return null;
    return cell;
  }

  /** Spend one block from the chosen belt slot into the free cell. */
  function placeFromBelt() {
    const materialId = BELT[state.slot];
    if (carried(materialId) <= 0) {
      announce('empty');
      return false;
    }

    const cell = freeCell();
    if (!cell) return false;

    volume.put(cell.x, cell.y, cell.z, materialId);
    state.satchel[materialId] = carried(materialId) - 1;
    state.placed += 1;
    announce('place');
    return true;
  }

  /** Walk, look, and let the loose blocks pour. */
  function moveBody(dt, controls) {
    view.turn(controls.look.dx, controls.look.dy);

    const ahead = view.flatForward();
    const aside = view.flatRight();
    const mx = ahead[0] * controls.forward + aside[0] * controls.strafe;
    const mz = ahead[2] * controls.forward + aside[2] * controls.strafe;
    const speed = controls.sprint ? AVATAR.dash : AVATAR.stride;

    avatar.step(dt, mx, mz, controls.jump, state.gravity, speed);
    view.follow(dt, avatar, state.gravity);
    volume.drift(dt, state.gravity);
    aim();
  }

  /** A held pick is paced; a placement fires once per press. */
  function useTools(controls) {
    if (controls.mine && state.pickLeft <= 0 && breakTarget()) state.pickLeft = PICK_INTERVAL;
    if (controls.place) placeFromBelt();
  }

  /**
   * Hull bookkeeping. Outside the islands the void bites; standing on rock away from it mends.
   * `wasInVoid` keeps the warning to one announcement per fall rather than one per frame.
   */
  function tendHull(dt) {
    const height = avatar.body.y;
    state.inVoid = height < VOID_LOW || height > VOID_HIGH;

    if (state.inVoid) {
      state.health -= VOID_DRAIN * dt;
      if (!state.wasInVoid) announce('void', 'The void is eating your hull — flip gravity!');
    } else if (avatar.body.grounded) {
      state.health = Math.min(HULL_MAX, state.health + HULL_REGEN * dt);
    }
    state.wasInVoid = state.inVoid;
  }

  function finish(won) {
    if (state.phase !== PHASE.play) return;
    state.phase = won ? PHASE.won : PHASE.lost;
    announce(won ? 'win' : 'lose');
  }

  /** Advance play by one step. `controls` holds the look delta, walk axes and buttons. */
  function update(dt, controls) {
    if (state.phase !== PHASE.play) return;

    state.time += dt;
    state.pickLeft = Math.max(0, state.pickLeft - dt);

    moveBody(dt, controls);
    useTools(controls);
    tendHull(dt);

    if (state.health <= 0) {
      state.health = 0;
      finish(false);
    } else if (state.total > 0 && state.crystals >= state.total) {
      finish(true);
    }
  }

  return {
    volume,
    avatar,
    view,
    state,
    events,
    reset,
    start,
    update,
    flip,
    choose,
    scroll,
    aim,
    drainEvents: () => events.splice(0, events.length),
    get target() {
      return target;
    },
    setTarget(value) {
      target = value;
    },
    setPhase(phase) {
      state.phase = phase;
    },
    /** Force a gravity direction and snap the roll, for staged scenes. */
    forceGravity(sign) {
      state.gravity = sign;
      view.targetRoll = sign > 0 ? 0 : Math.PI;
      view.roll = view.targetRoll;
    },
    hurt(amount) {
      state.health = Math.max(0, state.health - amount);
    },
  };
}
