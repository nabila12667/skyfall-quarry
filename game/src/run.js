// run.js — the rules of a run.
//
// A run is: break the quarry, build with what you break, turn gravity over to reach the upturned
// island, and come back with all ten skyglass shards. The void outside the islands eats hull, and
// at zero hull the run ends. One step is split into four small moves — body, tool, hull, outcome —
// and everything the HUD may want to announce leaves through a small event queue.
import {
  BLOCKS, BODY, DIG_PACE, HOTBAR, HULL_MAX, HULL_MEND, KIND, REACH, SCORE, STACK_MAX,
  STARTER_SATCHEL, VOID_BITE,
} from './palette.js';
import { createGrid } from './grid.js';
import { generate } from './terrain.js';
import { createBody } from './body.js';
import { createLens } from './lens.js';

export const MODE = Object.freeze({
  title: 'title',
  play: 'play',
  pause: 'pause',
  won: 'won',
  lost: 'lost',
});

/** The body counts as lost in the void outside this band of heights. */
const VOID_LOW = 0.6;
const VOID_HIGH = 67;
/** Fraction of vertical speed kept when gravity is turned over. */
const FLIP_KEEP = 0.3;
/** A ray that begins inside a block has this face normal: nowhere to build. */
const NO_FACE = 0;

export function createRun() {
  const grid = createGrid();
  const player = createBody(grid);
  const lens = createLens();
  const events = [];
  const dustClock = { acc: 0 };
  let target = null;

  const state = {
    mode: MODE.title,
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
    satchel: { ...STARTER_SATCHEL },
    mineClock: 0,
    inVoid: false,
    wasInVoid: false,
  };

  function announce(type, text) {
    events.push({ type, text });
  }

  /** How many of a block the digger is carrying. */
  function carried(id) {
    return state.satchel[id] || 0;
  }

  /** Add one mined block to the satchel, capped so a stack cannot run away. */
  function stow(id) {
    if (id === KIND.air) return;
    state.satchel[id] = Math.min(STACK_MAX, carried(id) + 1);
  }

  /** Grow a new world and put every run value back to where it starts. */
  function reset(seed) {
    state.seed = seed >>> 0;
    const grown = generate(grid, state.seed);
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
    state.satchel = { ...STARTER_SATCHEL };
    state.mineClock = 0;
    state.inVoid = false;
    state.wasInVoid = false;

    player.place(grown.spawn.x, grown.spawn.y + 0.05, grown.spawn.z);

    // Turn toward the highest shard so the upturned island is in frame from the first step.
    const overhead = grown.shards.find((shard) => shard.overhead);
    if (overhead) {
      lens.yaw = Math.atan2(overhead.x - grown.spawn.x, overhead.z - grown.spawn.z);
    }
    lens.pitch = 0.24;
    lens.roll = 0;
    lens.desiredRoll = 0;
    lens.follow(1 / 60, player, 1);

    target = null;
    dustClock.acc = 0;
    grid.markAll();
    return grown;
  }

  function start(seed) {
    reset(seed);
    state.mode = MODE.play;
  }

  /** Turn gravity over. Vertical speed is mostly shed so the fall starts cleanly. */
  function flip() {
    if (state.mode !== MODE.play) return;
    state.gravity = -state.gravity;
    state.flips += 1;
    player.body.onGround = false;
    player.body.vy *= FLIP_KEEP;
    announce('flip', state.gravity < 0
      ? 'Gravity inverted — you fall up'
      : 'Gravity restored — you fall down');
  }

  function choose(index) {
    state.slot = Math.max(0, Math.min(HOTBAR.length - 1, index));
  }

  function scroll(delta) {
    const slots = HOTBAR.length;
    state.slot = (((state.slot + delta) % slots) + slots) % slots;
  }

  /** Cast the crosshair ray and remember the block under it. */
  function aim() {
    const [eyeX, eyeY, eyeZ] = lens.eye;
    const [dirX, dirY, dirZ] = lens.forward;
    target = grid.trace(eyeX, eyeY, eyeZ, dirX, dirY, dirZ, REACH);
    return target;
  }

  /** Break the aimed block. Returns whether anything broke, so the pick can be paced. */
  function digTarget() {
    if (!target) return false;
    const id = grid.at(target.x, target.y, target.z);
    if (id === KIND.air) return false;

    grid.put(target.x, target.y, target.z, KIND.air);
    state.mined += 1;

    if (id === KIND.skyglass) {
      state.crystals += 1;
      state.score += SCORE.shard;
      announce('crystal', `Skyglass recovered — ${state.crystals} of ${state.total}`);
    } else {
      stow(BLOCKS[id].yields);
      state.score += SCORE.block;
      announce('mine');
    }
    return true;
  }

  /**
   * The cell a placement would fill, or null when the aimed face cannot take a block: no aim,
   * no face (the ray started inside rock), the wrong height, occupied space, or the digger's own
   * box. Also refuses to spend a block outside the grid, which a face at the world edge would.
   */
  function freeCell() {
    if (!target) return null;
    if (target.nx === NO_FACE && target.ny === NO_FACE && target.nz === NO_FACE) return null;

    const cell = {
      x: target.x + target.nx,
      y: target.y + target.ny,
      z: target.z + target.nz,
    };
    if (!grid.inBounds(cell.x, cell.y, cell.z)) return null;
    if (grid.at(cell.x, cell.y, cell.z) !== KIND.air) return null;
    if (player.overlapsCell(cell.x, cell.y, cell.z)) return null;
    return cell;
  }

  /** Spend one block from the selected hotbar slot and put it in the free cell. */
  function buildTarget() {
    const id = HOTBAR[state.slot];
    if (carried(id) <= 0) {
      announce('empty');
      return false;
    }

    const cell = freeCell();
    if (!cell) return false;

    grid.put(cell.x, cell.y, cell.z, id);
    state.satchel[id] = carried(id) - 1;
    state.placed += 1;
    announce('place');
    return true;
  }

  /** Walk, look and let the loose blocks pour. */
  function moveBody(dt, controls) {
    lens.look(controls.look.dx, controls.look.dy);

    const ahead = lens.walkAhead();
    const aside = lens.walkAside();
    const mx = ahead[0] * controls.forward + aside[0] * controls.strafe;
    const mz = ahead[2] * controls.forward + aside[2] * controls.strafe;
    const speed = controls.sprint ? BODY.sprint : BODY.walk;

    player.advance(dt, mx, mz, controls.jump, state.gravity, speed);
    lens.follow(dt, player, state.gravity);
    grid.pour(dt, state.gravity, dustClock);
    aim();
  }

  /** Pick and place for this step; a held pick is paced, a placement fires once per press. */
  function useTools(controls) {
    if (controls.mine && state.mineClock <= 0 && digTarget()) state.mineClock = DIG_PACE;
    if (controls.place) buildTarget();
  }

  /**
   * Hull bookkeeping. Outside the islands the void bites; standing on rock away from the void
   * mends. `wasInVoid` makes the warning announce once per fall rather than every frame.
   */
  function tendHull(dt) {
    const height = player.body.y;
    state.inVoid = height < VOID_LOW || height > VOID_HIGH;

    if (state.inVoid) {
      state.health -= VOID_BITE * dt;
      if (!state.wasInVoid) announce('void', 'The void is eating your hull — flip gravity!');
    } else if (player.body.onGround) {
      state.health = Math.min(HULL_MAX, state.health + HULL_MEND * dt);
    }
    state.wasInVoid = state.inVoid;
  }

  function finish(won) {
    if (state.mode !== MODE.play) return;
    state.mode = won ? MODE.won : MODE.lost;
    announce(won ? 'win' : 'lose');
  }

  /** One step of play. `controls` carries the look delta, walk axes and buttons. */
  function update(dt, controls) {
    if (state.mode !== MODE.play) return;

    state.time += dt;
    state.mineClock = Math.max(0, state.mineClock - dt);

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
    grid,
    player,
    lens,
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
    setMode(mode) {
      state.mode = mode;
    },
    /** Force a gravity direction and snap the roll, for staged scenes. */
    forceGravity(sign) {
      state.gravity = sign;
      lens.desiredRoll = sign > 0 ? 0 : Math.PI;
      lens.roll = lens.desiredRoll;
    },
    hurt(amount) {
      state.health = Math.max(0, state.health - amount);
    },
  };
}
