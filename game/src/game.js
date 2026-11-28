// The rules of a run: mine the quarry, build with what you mine, flip gravity to reach the
// upturned island, and bring back all ten skyglass shards. The void outside the islands eats
// hull; at zero the run is over. One step advances the loose blocks, the body, the crosshair
// target and the score.
import {
  AIR, BLOCKS, HOTBAR, MAX_HEALTH, MINE_INTERVAL, PLAYER, REACH, REGEN, SCORE_BLOCK,
  SCORE_CRYSTAL, SKYGLASS, START_SATCHEL, VOID_DAMAGE,
} from './config.js';
import { createWorld } from './world.js';
import { generateWorld } from './worldgen.js';
import { createPlayer } from './player.js';
import { createCamera } from './camera.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_PAUSE = 'pause';
export const MODE_WON = 'won';
export const MODE_LOST = 'lost';

/** The body counts as lost in the void outside this band of heights. */
const VOID_LOW = 0.6;
const VOID_HIGH = 67;
/** A satchel stack never grows past this. */
const STACK_LIMIT = 99;

export function createGame() {
  const world = createWorld();
  const player = createPlayer(world);
  const camera = createCamera();
  const events = [];
  const dustClock = { acc: 0 };
  let target = null;

  const state = {
    mode: MODE_TITLE,
    seed: 0,
    score: 0,
    mined: 0,
    placed: 0,
    crystals: 0,
    total: 0,
    health: MAX_HEALTH,
    time: 0,
    gravity: 1,
    flips: 0,
    slot: 0,
    satchel: { ...START_SATCHEL },
    mineClock: 0,
    inVoid: false,
    wasInVoid: false,
  };

  function emit(type, text) {
    events.push({ type, text });
  }

  /** Grow a fresh world and put every run value back to its starting state. */
  function reset(seed) {
    state.seed = seed >>> 0;
    const generated = generateWorld(world, state.seed);
    state.total = generated.shards.length;
    Object.assign(state, {
      score: 0,
      mined: 0,
      placed: 0,
      crystals: 0,
      health: MAX_HEALTH,
      time: 0,
      gravity: 1,
      flips: 0,
      slot: 0,
      satchel: { ...START_SATCHEL },
      mineClock: 0,
      inVoid: false,
      wasInVoid: false,
    });
    player.spawn(generated.spawn.x, generated.spawn.y + 0.05, generated.spawn.z);

    // Face the nearest exposed shard on the upturned island, so the twist is in view at the start.
    const high = generated.shards.find((shard) => shard.upper);
    if (high) camera.yaw = Math.atan2(high.x - generated.spawn.x, high.z - generated.spawn.z);
    camera.pitch = 0.24;
    camera.roll = 0;
    camera.desiredRoll = 0;
    camera.update(1 / 60, player, 1);
    target = null;
    dustClock.acc = 0;
    world.markAllDirty();
    return generated;
  }

  function startRun(seed) {
    reset(seed);
    state.mode = MODE_PLAY;
  }

  function flipGravity() {
    if (state.mode !== MODE_PLAY) return;
    state.gravity = -state.gravity;
    state.flips += 1;
    player.body.onGround = false;
    player.body.vy *= 0.3;
    emit('flip', state.gravity < 0 ? 'Gravity inverted — you fall up' : 'Gravity restored — you fall down');
  }

  function selectSlot(index) {
    state.slot = Math.max(0, Math.min(HOTBAR.length - 1, index));
  }

  function cycleSlot(delta) {
    state.slot = (state.slot + delta + HOTBAR.length) % HOTBAR.length;
  }

  function aim() {
    const [ex, ey, ez] = camera.eye;
    const [dx, dy, dz] = camera.forward;
    target = world.raycast(ex, ey, ez, dx, dy, dz, REACH);
    return target;
  }

  /** Break the aimed block: score it, bank its drop, and count shards toward the run's goal. */
  function mineTarget() {
    if (!target) return false;
    const id = world.get(target.x, target.y, target.z);
    if (id === AIR) return false;
    world.set(target.x, target.y, target.z, AIR);
    state.mined += 1;
    if (id === SKYGLASS) {
      state.crystals += 1;
      state.score += SCORE_CRYSTAL;
      emit('crystal', `Skyglass recovered — ${state.crystals} of ${state.total}`);
    } else {
      const drop = BLOCKS[id].drop;
      if (drop !== AIR) state.satchel[drop] = Math.min(STACK_LIMIT, (state.satchel[drop] || 0) + 1);
      state.score += SCORE_BLOCK;
      emit('mine');
    }
    return true;
  }

  /** Put the selected block against the aimed face, if there is one and the cell is free. */
  function placeTarget() {
    if (!target) return false;
    const id = HOTBAR[state.slot];
    if ((state.satchel[id] || 0) <= 0) {
      emit('empty');
      return false;
    }
    // A zero normal means the ray began inside a block; there is no face to build against.
    if (target.nx === 0 && target.ny === 0 && target.nz === 0) return false;
    const x = target.x + target.nx;
    const y = target.y + target.ny;
    const z = target.z + target.nz;
    if (y < 0 || y >= world.height) return false;
    if (world.get(x, y, z) !== AIR) return false;
    if (player.overlapsCell(x, y, z)) return false;
    world.set(x, y, z, id);
    state.satchel[id] -= 1;
    state.placed += 1;
    emit('place');
    return true;
  }

  function finish(won) {
    if (state.mode !== MODE_PLAY) return;
    state.mode = won ? MODE_WON : MODE_LOST;
    emit(won ? 'win' : 'lose');
  }

  /** One step of play. `controls` carries the mouse look, the walk axes and the buttons. */
  function update(dt, controls) {
    if (state.mode !== MODE_PLAY) return;
    state.time += dt;
    state.mineClock = Math.max(0, state.mineClock - dt);

    camera.look(controls.look.dx, controls.look.dy);

    const forward = camera.walkingForward();
    const right = camera.walkingRight();
    const moveX = forward[0] * controls.forward + right[0] * controls.strafe;
    const moveZ = forward[2] * controls.forward + right[2] * controls.strafe;
    const speed = controls.sprint ? PLAYER.sprint : PLAYER.speed;
    player.update(dt, moveX, moveZ, controls.jump, state.gravity, speed);
    camera.update(dt, player, state.gravity);

    world.settle(dt, state.gravity, dustClock);
    aim();

    if (controls.mine && state.mineClock <= 0) {
      if (mineTarget()) state.mineClock = MINE_INTERVAL;
    }
    if (controls.place) placeTarget();

    const bodyY = player.body.y;
    state.inVoid = bodyY < VOID_LOW || bodyY > VOID_HIGH;
    if (state.inVoid) {
      state.health -= VOID_DAMAGE * dt;
      if (!state.wasInVoid) emit('void', 'The void is eating your hull — flip gravity!');
    } else if (player.body.onGround) {
      state.health = Math.min(MAX_HEALTH, state.health + REGEN * dt);
    }
    state.wasInVoid = state.inVoid;

    if (state.health <= 0) {
      state.health = 0;
      finish(false);
      return;
    }
    if (state.total > 0 && state.crystals >= state.total) finish(true);
  }

  function drainEvents() {
    return events.splice(0, events.length);
  }

  return {
    world,
    player,
    camera,
    state,
    events,
    reset,
    startRun,
    update,
    flipGravity,
    selectSlot,
    cycleSlot,
    aim,
    drainEvents,
    get target() {
      return target;
    },
    setTarget(value) {
      target = value;
    },
    setMode(mode) {
      state.mode = mode;
    },
    forceGravity(sign) {
      state.gravity = sign;
      camera.desiredRoll = sign > 0 ? 0 : Math.PI;
      camera.roll = camera.desiredRoll;
    },
    worldHurt(amount) {
      state.health = Math.max(0, state.health - amount);
    },
  };
}
