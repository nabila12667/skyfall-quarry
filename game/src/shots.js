// The four staged scenes behind ?shot=title|play|twist|void. Each builds the same seeded world
// and plays the real rules forward a little, then frames a camera: the title vista, a worked
// quarry face, the overturned island with driftdust pouring upward, and the end card over the void.
import { AIR, CHALK, DRIFT, OCHRE, PLAYER, SLATE, SKYGLASS } from './config.js';
import { MODE_LOST, MODE_PLAY, MODE_TITLE } from './game.js';

const SHOT_SEED = 20261128;

/** The top of the lower island at a column: scan down from the gap so the upper island is skipped. */
function lowerSurface(world, x, z) {
  for (let y = 30; y >= 0; y -= 1) if (world.solid(x, y, z)) return y;
  return -1;
}

/** The lowest block of the upturned island: scan up through the gap. */
function upperUnderside(world, x, z) {
  for (let y = 34; y < world.height; y += 1) if (world.solid(x, y, z)) return y;
  return -1;
}

function eyeOf(game) {
  const body = game.player.body;
  return [body.x + PLAYER.width / 2, body.y + PLAYER.height - PLAYER.eye, body.z + PLAYER.width / 2];
}

/** Point the camera from `eye` at `target`, staying upright for whichever way gravity pulls. */
function aimCamera(game, eye, target) {
  const dx = target[0] - eye[0];
  const dy = target[1] - eye[1];
  const dz = target[2] - eye[2];
  const length = Math.hypot(dx, dy, dz) || 1;
  const upright = game.state.gravity > 0 ? 1 : -1;
  game.camera.setPose(eye, Math.atan2(dx, dz), Math.asin(dy / length) * upright, upright > 0 ? 0 : Math.PI);
}

/** Carve a square pit `depth` blocks into the top of the lower island. */
function carvePit(world, x, z, radius, depth) {
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const top = lowerSurface(world, x + dx, z + dz);
      if (top < 0) continue;
      for (let d = 1; d <= depth; d += 1) world.set(x + dx, top - d + 1, z + dz, AIR);
    }
  }
}

function stageTitle(game, hud) {
  game.reset(SHOT_SEED);
  game.setMode(MODE_TITLE);
  const spawn = game.player.body;
  const eye = [spawn.x - 31, 34.5, spawn.z + 25];
  aimCamera(game, eye, [spawn.x + 3, 39, spawn.z - 8]);
  hud.showScreen('title');
  hud.setHudVisible(false);
}

function stagePlay(game, hud) {
  const generated = game.reset(SHOT_SEED);
  game.setMode(MODE_PLAY);
  game.forceGravity(1);
  const world = game.world;
  const spawn = generated.spawn;
  const sx = Math.round(spawn.x);
  const sz = Math.round(spawn.z);
  const pitZ = sz - 6;

  // A worked quarry face: a wide shallow pit, a chalk stair on the far lip, a slate pillar.
  carvePit(world, sx, pitZ, 3, 2);
  const rim = lowerSurface(world, sx, pitZ - 4);
  if (rim > 0) {
    world.set(sx, rim, pitZ - 4, SKYGLASS);
    world.set(sx - 1, rim, pitZ - 4, AIR);
    world.set(sx + 1, rim, pitZ - 4, AIR);
  }
  for (let i = 0; i < 3; i += 1) {
    const top = lowerSurface(world, sx + 4 + i, pitZ - 1);
    if (top > 0) world.set(sx + 4 + i, top + 1, pitZ - 1, CHALK);
  }
  const pillar = lowerSurface(world, sx - 5, pitZ + 1);
  if (pillar > 0) {
    world.set(sx - 5, pillar + 1, pitZ + 1, SLATE);
    world.set(sx - 5, pillar + 2, pitZ + 1, SLATE);
    world.set(sx - 6, pillar + 2, pitZ + 1, CHALK);
  }
  // A driftdust spill at the near rim, ready to pour if gravity turns.
  for (let i = 0; i < 4; i += 1) {
    const top = lowerSurface(world, sx - 2 + i, pitZ + 4);
    if (top > 0) world.set(sx - 2 + i, top, pitZ + 4, DRIFT);
  }

  Object.assign(game.state, {
    score: 468,
    mined: 37,
    placed: 14,
    crystals: 2,
    health: 88,
    time: 233,
    satchel: { [OCHRE]: 7, [SLATE]: 11, [CHALK]: 4, [DRIFT]: 9 },
  });

  const eye = eyeOf(game);
  aimCamera(game, eye, [sx, eye[1] - 1.4, pitZ - 8]);
  game.aim();

  hud.setTotal(game.state.total);
  hud.setHudVisible(true);
  hud.showScreen(null);
  hud.update(game.state, 0, true);
}

function stageTwist(game, hud) {
  game.reset(SHOT_SEED);
  game.setMode(MODE_PLAY);
  game.forceGravity(-1);
  const world = game.world;

  // Stand on the nightmoss underside, feet up, head down, looking out across the gap.
  const px = 33;
  const pz = 26;
  const under = upperUnderside(world, px, pz);
  const body = game.player.body;
  body.x = px + 0.5 - PLAYER.width / 2;
  body.z = pz + 0.5 - PLAYER.width / 2;
  body.y = under - PLAYER.height - 0.01;
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;

  // Loose dust in the gap, caught falling up toward the island.
  const dustCells = [
    [px + 2, under - 4, pz + 2], [px + 3, under - 6, pz + 1], [px + 1, under - 9, pz + 3],
    [px + 5, under - 5, pz - 1], [px + 6, under - 8, pz - 2],
  ];
  for (const [x, y, z] of dustCells) world.set(x, y, z, DRIFT);

  Object.assign(game.state, {
    score: 712,
    mined: 41,
    placed: 12,
    crystals: 6,
    health: 68,
    time: 402,
    flips: 1,
    satchel: { [OCHRE]: 5, [SLATE]: 3, [CHALK]: 6, [DRIFT]: 2 },
  });

  const eye = eyeOf(game);
  aimCamera(game, eye, [px + 6, under - 3, pz - 6]);
  game.aim();

  hud.setTotal(game.state.total);
  hud.setHudVisible(true);
  hud.showScreen(null);
  hud.update(game.state, 0, true);
  hud.toast('Gravity inverted — you fall up');
}

function stageVoid(game, hud) {
  game.reset(SHOT_SEED);
  game.setMode(MODE_LOST);
  Object.assign(game.state, {
    score: 286,
    mined: 21,
    placed: 6,
    crystals: 3,
    health: 7,
    time: 168,
    gravity: 1,
    inVoid: true,
  });
  const eye = [60, 24, 35];
  aimCamera(game, eye, [30, 27, 35]);
  hud.setHudVisible(false);
  hud.setTotal(game.state.total);
  hud.showEnd('lost', game.state, 1240);
}

export function stageShot(name, game, hud) {
  if (name === 'play') stagePlay(game, hud);
  else if (name === 'twist') stageTwist(game, hud);
  else if (name === 'void') stageVoid(game, hud);
  else stageTitle(game, hud);
}
