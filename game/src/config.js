// Every tuning number of Skyfall Quarry in one place: the voxel world's size, the block palette
// (all original names and colours), the player's body and the gravity that pulls either way.

/** The voxel world, in blocks. */
export const WORLD_W = 64;
export const WORLD_H = 64;
export const WORLD_D = 64;
/** A chunk is a cube of blocks; its mesh is rebuilt on its own when a block near it changes. */
export const CHUNK = 16;

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 60;
/** How far the player can reach to mine or place, in blocks. */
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

/** The kinds of block in the world. Air has no mesh. */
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
 * Each block: its name, its colour (three floats, 0 to 1), whether it stops the player,
 * whether it is loose (falls in the direction gravity pulls), whether it glows, and what
 * it drops into the satchel when mined (0 for none: skyglass only scores).
 */
export const BLOCKS = [
  { name: 'Air', color: [0, 0, 0], solid: false, loose: false, glow: false, drop: AIR },
  { name: 'Mossbed', color: [0.47, 0.68, 0.36], solid: true, loose: false, glow: false, drop: OCHRE },
  { name: 'Ochre Clay', color: [0.71, 0.47, 0.29], solid: true, loose: false, glow: false, drop: OCHRE },
  { name: 'Slate', color: [0.37, 0.42, 0.51], solid: true, loose: false, glow: false, drop: SLATE },
  { name: 'Chalk', color: [0.83, 0.80, 0.71], solid: true, loose: false, glow: false, drop: CHALK },
  { name: 'Driftdust', color: [0.86, 0.77, 0.57], solid: true, loose: true, glow: false, drop: DRIFT },
  { name: 'Skyglass', color: [0.42, 0.93, 1.00], solid: true, loose: false, glow: true, drop: AIR },
  { name: 'Duskrock', color: [0.43, 0.41, 0.61], solid: true, loose: false, glow: false, drop: SLATE },
  { name: 'Nightmoss', color: [0.33, 0.57, 0.60], solid: true, loose: false, glow: false, drop: CHALK },
];

/** The blocks the player carries and places, in hotbar order (keys 1 to 4). */
export const HOTBAR = [OCHRE, SLATE, CHALK, DRIFT];

/** The satchel a fresh run starts with. */
export const START_SATCHEL = { [OCHRE]: 10, [SLATE]: 6, [CHALK]: 8, [DRIFT]: 6 };

/** Points for mining a block, and for bringing back a skyglass shard. */
export const SCORE_BLOCK = 4;
export const SCORE_CRYSTAL = 100;

export const BEST_KEY = 'skyfall-quarry-best';
