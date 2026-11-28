// scenes.js — the four staged moments behind ?shot=title|play|twist|void.
//
// Each scene grows the same seeded world from scratch and then nudges it into a specific pose:
// the title vista over both islands, a worked quarry face, the overturned island with driftdust
// pouring up, and the end card hanging over the void. The rules are not cheated, only posed —
// state values are set the way a real run would have left them.
import { BODY, KIND } from './palette.js';
import { MODE } from './run.js';

const SHOT_SEED = 20261128;

/** Top of the quarry in a column: scan down from the gap so the upper island is skipped. */
function quarryTop(grid, x, z) {
  for (let y = 30; y >= 0; y -= 1) if (grid.isSolid(x, y, z)) return y;
  return -1;
}

/** Lowest block of the upturned island in a column: scan up through the gap. */
function ceilingFloor(grid, x, z) {
  for (let y = 34; y < grid.spanY; y += 1) if (grid.isSolid(x, y, z)) return y;
  return -1;
}

/**
 * The eye of the camera, at whichever end of the digger's box gravity makes the head. Standing
 * on the upturned island puts it just under the ceiling, exactly as the live lens would.
 */
function eyeOf(run) {
  const body = run.player.body;
  const lift = run.state.gravity > 0 ? BODY.tall - BODY.eyeDrop : BODY.eyeDrop;
  return [
    body.x + BODY.span / 2,
    body.y + lift,
    body.z + BODY.span / 2,
  ];
}

/**
 * Point the camera from `eye` at `focus`. Pitch follows the focus directly — roll, not pitch,
 * is what turns the view over when gravity does, so aiming at a point works either way up.
 */
function aimCamera(run, eye, focus) {
  const dx = focus[0] - eye[0];
  const dy = focus[1] - eye[1];
  const dz = focus[2] - eye[2];
  const length = Math.hypot(dx, dy, dz) || 1;
  run.lens.setPose(
    eye,
    Math.atan2(dx, dz),
    Math.asin(dy / length),
    run.state.gravity > 0 ? 0 : Math.PI,
  );
}

/** Cut a square pit `depth` blocks deep into the quarry's top. */
function carvePit(grid, centreX, centreZ, radius, depth) {
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const top = quarryTop(grid, centreX + dx, centreZ + dz);
      if (top < 0) continue;
      for (let down = 1; down <= depth; down += 1) {
        grid.put(centreX + dx, top - down + 1, centreZ + dz, KIND.air);
      }
    }
  }
}

function stageTitle(run, panel) {
  run.reset(SHOT_SEED);
  run.setMode(MODE.title);

  const body = run.player.body;
  const eye = [body.x - 31, 34.5, body.z + 25];
  aimCamera(run, eye, [body.x + 3, 39, body.z - 8]);

  panel.showScreen('title');
  panel.setHudVisible(false);
}

function stagePlay(run, panel) {
  const grown = run.reset(SHOT_SEED);
  run.setMode(MODE.play);
  run.forceGravity(1);

  const grid = run.grid;
  const spawnX = Math.round(grown.spawn.x);
  const spawnZ = Math.round(grown.spawn.z);
  const pitZ = spawnZ - 6;

  // A worked face: a wide shallow pit, a chalk stair on the lip, a slate pillar beside it.
  carvePit(grid, spawnX, pitZ, 3, 2);

  const rim = quarryTop(grid, spawnX, pitZ - 4);
  if (rim > 0) {
    grid.put(spawnX, rim, pitZ - 4, KIND.skyglass);
    grid.put(spawnX - 1, rim, pitZ - 4, KIND.air);
    grid.put(spawnX + 1, rim, pitZ - 4, KIND.air);
  }

  for (let step = 0; step < 3; step += 1) {
    const top = quarryTop(grid, spawnX + 4 + step, pitZ - 1);
    if (top > 0) grid.put(spawnX + 4 + step, top + 1, pitZ - 1, KIND.chalk);
  }

  const pillar = quarryTop(grid, spawnX - 5, pitZ + 1);
  if (pillar > 0) {
    grid.put(spawnX - 5, pillar + 1, pitZ + 1, KIND.slate);
    grid.put(spawnX - 5, pillar + 2, pitZ + 1, KIND.slate);
    grid.put(spawnX - 6, pillar + 2, pitZ + 1, KIND.chalk);
  }

  // A driftdust spill on the near rim, ready to pour the moment gravity turns.
  for (let step = 0; step < 4; step += 1) {
    const top = quarryTop(grid, spawnX - 2 + step, pitZ + 4);
    if (top > 0) grid.put(spawnX - 2 + step, top, pitZ + 4, KIND.drift);
  }

  Object.assign(run.state, {
    score: 468,
    mined: 37,
    placed: 14,
    crystals: 2,
    health: 88,
    time: 233,
    satchel: { [KIND.ochre]: 7, [KIND.slate]: 11, [KIND.chalk]: 4, [KIND.drift]: 9 },
  });

  const eye = eyeOf(run);
  aimCamera(run, eye, [spawnX, eye[1] - 1.4, pitZ - 8]);
  run.aim();

  panel.setTotal(run.state.total);
  panel.setHudVisible(true);
  panel.showScreen(null);
  panel.update(run.state, 0, true);
}

function stageTwist(run, panel) {
  run.reset(SHOT_SEED);
  run.setMode(MODE.play);
  run.forceGravity(-1);

  const grid = run.grid;
  const standX = 33;
  const standZ = 26;
  const roof = ceilingFloor(grid, standX, standZ);

  // Feet against the nightmoss ceiling, head hanging down into the gap.
  const body = run.player.body;
  if (roof > 0) {
    body.x = standX + 0.5 - BODY.span / 2;
    body.z = standZ + 0.5 - BODY.span / 2;
    body.y = roof - BODY.tall - 0.01;
  }
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;

  // Loose dust in the gap, caught on its way up to the island and framed by the view.
  const dust = [
    [2, -5, 2],
    [3, -7, 4],
    [1, -8, 5],
    [5, -6, 3],
    [6, -9, 5],
  ];
  for (const [dx, drop, dz] of dust) grid.put(standX + dx, roof + drop, standZ + dz, KIND.drift);

  Object.assign(run.state, {
    score: 712,
    mined: 41,
    placed: 12,
    crystals: 6,
    health: 68,
    time: 402,
    flips: 1,
    satchel: { [KIND.ochre]: 5, [KIND.slate]: 3, [KIND.chalk]: 6, [KIND.drift]: 2 },
  });

  // Look down through the gap at the quarry below: with the view rolled a half turn, the
  // upturned island reads as the floor at the bottom of the frame and the dust falls upward.
  const eye = eyeOf(run);
  aimCamera(run, eye, [standX + 2, roof - 10, standZ + 7]);
  run.aim();

  panel.setTotal(run.state.total);
  panel.setHudVisible(true);
  panel.showScreen(null);
  panel.update(run.state, 0, true);
  panel.toast('Gravity inverted — you fall up');
}

function stageVoid(run, panel) {
  run.reset(SHOT_SEED);
  run.setMode(MODE.lost);

  Object.assign(run.state, {
    score: 286,
    mined: 21,
    placed: 6,
    crystals: 3,
    health: 7,
    time: 168,
    gravity: 1,
    inVoid: true,
  });

  aimCamera(run, [60, 24, 35], [30, 27, 35]);
  panel.setHudVisible(false);
  panel.setTotal(run.state.total);
  panel.showEnd('lost', run.state, 1240);
}

/** Pose one of the four scenes. Unknown names fall back to the title vista. */
export function stageShot(name, run, panel) {
  if (name === 'play') stagePlay(run, panel);
  else if (name === 'twist') stageTwist(run, panel);
  else if (name === 'void') stageVoid(run, panel);
  else stageTitle(run, panel);
}
