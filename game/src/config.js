// Every tuning number for Skyfall Quarry lives here: the size of the voxel world, the block
// palette (all original names and colours), the digger's body, and the gravity that can pull
// either way.

/** The voxel world, in blocks. */
export const WORLD_W = 64;
export const WORLD_H = 64;
export const WORLD_D = 64;

/** A chunk is a cube of blocks; its mesh is rebuilt alone when a block nearby changes. */
export const CHUNK = 16;

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 60;

/** How far, in blocks, the digger can reach to mine or to place. */
export const REACH = 5.6;

export const PLAYER = {
  width: 0.62,
  height: 1.72,
  speed: 5.4,
  sprint: 8.2,
  jump: 7.6,
  gravity: 26,
  maxFall: 32,
  /** The eye sits this far below the top of the body. */
  eye: 0.2,
};

export const MAX_HEALTH = 100;
/** Hull lost per second while outside the islands, falling through the void. */
export const VOID_DAMAGE = 17;
/** Hull regained per second while standing on solid rock. */
export const REGEN = 2.4;
/** Blocks mined per second while the mine button is held. */
export const MINE_INTERVAL = 0.17;

/** Block ids. Air is empty space and has no mesh; the ids themselves are never renumbered. */
export const AIR = 0;
export const MOSSBED = 1;
export const OCHRE = 2;
export const SLATE = 3;
export const CHALK = 4;
export const DRIFT = 5;
export const SKYGLASS = 6;
export const DUSKROCK = 7;
export const NIGHTMOSS = 8;

/**
 * Build one palette entry. A block carries its name, its colour (three floats, 0 to 1), whether
 * it stops the digger, whether it is loose (pouring the way gravity pulls), whether it glows, and
 * what it drops into the satchel when mined (AIR for nothing: skyglass only scores).
 */
function defineBlock(name, color, solid, loose = false, glow = false, drop = AIR) {
  return { name, color, solid, loose, glow, drop };
}

export const BLOCKS = [
  defineBlock('Air', [0, 0, 0], false),
  defineBlock('Mossbed', [0.47, 0.68, 0.36], true, false, false, OCHRE),
  defineBlock('Ochre Clay', [0.71, 0.47, 0.29], true, false, false, OCHRE),
  defineBlock('Slate', [0.37, 0.42, 0.51], true, false, false, SLATE),
  defineBlock('Chalk', [0.83, 0.80, 0.71], true, false, false, CHALK),
  defineBlock('Driftdust', [0.86, 0.77, 0.57], true, true, false, DRIFT),
  defineBlock('Skyglass', [0.42, 0.93, 1.00], true, false, true, AIR),
  defineBlock('Duskrock', [0.43, 0.41, 0.61], true, false, false, SLATE),
  defineBlock('Nightmoss', [0.33, 0.57, 0.60], true, false, false, CHALK),
];

/** The blocks the digger carries and places, in hotbar order (keys 1 to 4). */
export const HOTBAR = [OCHRE, SLATE, CHALK, DRIFT];

/** The satchel a fresh run starts with. */
export const START_SATCHEL = { [OCHRE]: 10, [SLATE]: 6, [CHALK]: 8, [DRIFT]: 6 };

/** Points for mining an ordinary block, and for bringing back a skyglass shard. */
export const SCORE_BLOCK = 4;
export const SCORE_CRYSTAL = 100;

export const BEST_KEY = 'skyfall-quarry-best';
