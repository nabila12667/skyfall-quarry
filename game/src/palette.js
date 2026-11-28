// palette.js — the numbers every other module agrees on.
//
// The quarry is built from block ids; the ids below are the published order and are never
// reshuffled, because a saved screenshot's staged scene writes raw ids into the grid. Each entry
// of BLOCKS describes how the block looks (rgb, 0..1), how it behaves (solid, loose, glowing) and
// what it pays out when a pick breaks it.

/** World shape: a cube of blocks, cut into cubic tiles for mesh bookkeeping. */
export const WORLD = { sx: 64, sy: 64, sz: 64, tile: 16 };

/** Block ids, in their fixed order. */
export const KIND = Object.freeze({
  air: 0,
  mossbed: 1,
  ochre: 2,
  slate: 3,
  chalk: 4,
  drift: 5,
  skyglass: 6,
  duskrock: 7,
  nightmoss: 8,
});

/**
 * Build one palette row. `settles` marks a loose block; `glows` marks a light source; `yields`
 * is the id that lands in the satchel when the block is mined (air means it only pays score).
 */
function row(id, label, rgb, { solid = true, settles = false, glows = false, yields = KIND.air } = {}) {
  return { id, label, rgb, solid, settles, glows, yields };
}

export const BLOCKS = Object.freeze([
  row(KIND.air, 'Air', [0, 0, 0], { solid: false }),
  row(KIND.mossbed, 'Mossbed', [0.47, 0.68, 0.36], { yields: KIND.ochre }),
  row(KIND.ochre, 'Ochre Clay', [0.71, 0.47, 0.29], { yields: KIND.ochre }),
  row(KIND.slate, 'Slate', [0.37, 0.42, 0.51], { yields: KIND.slate }),
  row(KIND.chalk, 'Chalk', [0.83, 0.80, 0.71], { yields: KIND.chalk }),
  row(KIND.drift, 'Driftdust', [0.86, 0.77, 0.57], { settles: true, yields: KIND.drift }),
  row(KIND.skyglass, 'Skyglass', [0.42, 0.93, 1.00], { glows: true }),
  row(KIND.duskrock, 'Duskrock', [0.43, 0.41, 0.61], { yields: KIND.slate }),
  row(KIND.nightmoss, 'Nightmoss', [0.33, 0.57, 0.60], { yields: KIND.chalk }),
]);

/** The four blocks a digger can put back, in hotbar order. Keys 1 to 4 pick them. */
export const HOTBAR = Object.freeze([KIND.ochre, KIND.slate, KIND.chalk, KIND.drift]);

/** What a fresh run carries before the first block is broken. */
export const STARTER_SATCHEL = Object.freeze({
  [KIND.ochre]: 10,
  [KIND.slate]: 6,
  [KIND.chalk]: 8,
  [KIND.drift]: 6,
});

/** How far, in blocks, a pick or a placement reaches from the eye. */
export const REACH = 5.6;

/** The digger's box, plus how it walks, hops and is pulled. */
export const BODY = Object.freeze({
  span: 0.62,
  tall: 1.72,
  walk: 5.4,
  sprint: 8.2,
  hop: 7.6,
  pull: 26,
  terminal: 32,
  /** Distance from the top of the box down to the eye. */
  eyeDrop: 0.2,
});

export const HULL_MAX = 100;
/** Hull lost per second while the body hangs in the void. */
export const VOID_BITE = 17;
/** Hull regained per second while the body stands on rock. */
export const HULL_MEND = 2.4;
/** Seconds between two blocks broken by a held pick. */
export const DIG_PACE = 0.17;
/** A satchel stack never grows past this. */
export const STACK_MAX = 99;

export const SCORE = Object.freeze({ block: 4, shard: 100 });

/** Where the best score is remembered between visits. */
export const BEST_KEY = 'skyfall-quarry-best';
