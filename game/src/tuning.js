// tuning.js — the constants every other module shares.
//
// The two islands are carved out of one cubic volume of blocks. A block's id indexes MATERIALS:
// colour for the mesher, a solid flag for collisions and light, a loose flag for the drift rule,
// a luminous flag for skyglass, and `gives` naming what the satchel receives when it is mined.

export const WORLD = Object.freeze({ sx: 64, sy: 64, sz: 64, tile: 16 });

export const AIR = 0;
export const LOAM = 1;
export const CLAY = 2;
export const SHALE = 3;
export const LIME = 4;
export const POWDER = 5;
export const GLASS = 6;
export const DUSK = 7;
export const MOSS = 8;

/** One material row. `gives` is an id, and AIR means the block only pays points. */
function material(id, name, rgb, flags = {}) {
  return {
    id,
    name,
    rgb,
    solid: flags.solid ?? true,
    loose: flags.loose ?? false,
    luminous: flags.luminous ?? false,
    gives: flags.gives ?? AIR,
  };
}

export const MATERIALS = Object.freeze([
  material(AIR, 'Air', [0, 0, 0], { solid: false }),
  material(LOAM, 'Loam', [0.47, 0.68, 0.36], { gives: CLAY }),
  material(CLAY, 'Ochre Clay', [0.71, 0.47, 0.29], { gives: CLAY }),
  material(SHALE, 'Shale', [0.37, 0.42, 0.51], { gives: SHALE }),
  material(LIME, 'Chalk', [0.83, 0.80, 0.71], { gives: LIME }),
  material(POWDER, 'Driftdust', [0.86, 0.77, 0.57], { loose: true, gives: POWDER }),
  material(GLASS, 'Skyglass', [0.42, 0.93, 1.00], { luminous: true }),
  material(DUSK, 'Duskrock', [0.43, 0.41, 0.61], { gives: SHALE }),
  material(MOSS, 'Nightmoss', [0.33, 0.57, 0.60], { gives: LIME }),
]);

/** The placeable materials, in belt order. Number keys 1 through 4 choose among them. */
export const BELT = Object.freeze([CLAY, SHALE, LIME, POWDER]);

/** What the satchel starts with before the first block is broken. */
export const PACK = Object.freeze({
  [CLAY]: 10,
  [SHALE]: 6,
  [LIME]: 8,
  [POWDER]: 6,
});

/** How far a pick or a placement reaches from the eye, in blocks. */
export const REACH = 5.6;

/** The digger's box and how it moves. `eyeDrop` is measured from the head end of the box. */
export const AVATAR = Object.freeze({
  width: 0.62,
  height: 1.72,
  stride: 5.4,
  dash: 8.2,
  bounce: 7.6,
  pull: 26,
  speedCap: 32,
  eyeDrop: 0.2,
});

export const HULL_MAX = 100;
/** Hull lost per second while hanging in the void. */
export const VOID_DRAIN = 17;
/** Hull regained per second while standing on rock. */
export const HULL_REGEN = 2.4;
/** Seconds a held pick waits between two broken blocks. */
export const PICK_INTERVAL = 0.17;
/** A satchel stack stops growing here. */
export const PACK_CAP = 99;

export const POINTS = Object.freeze({ block: 4, shard: 100 });

/** Where the best score is kept between visits. */
export const SAVE_KEY = 'skyfall-quarry-best';
