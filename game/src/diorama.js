// diorama.js — the four staged moments behind ?shot=title|play|twist|void.
//
// Every scene grows the same seeded world and then poses it: the title vista across both islands,
// a worked quarry face, the overturned island with dust climbing, and the final card over the
// void. Nothing about the rules is bypassed, only arranged — the state looks like a run that had
// played out that way.

import { AVATAR, AIR, GLASS, LIME, POWDER, SHALE } from './tuning.js';
import { PHASE } from './session.js';

const SHOT_SEED = 20261128;

/** Top of the quarry in a column: scan down from the gap so the upper island is skipped. */
function quarryTop(volume, x, z) {
  for (let y = 30; y >= 0; y -= 1) if (volume.solid(x, y, z)) return y;
  return -1;
}

/** Lowest block of the upturned island in a column: scan up through the gap. */
function ceilingFloor(volume, x, z) {
  for (let y = 34; y < volume.spanY; y += 1) if (volume.solid(x, y, z)) return y;
  return -1;
}

/**
 * The eye of the camera, at whichever end of the box gravity makes the head. Standing under the
 * upturned island puts it just below the ceiling, exactly as the live view would.
 */
function eyeOf(session) {
  const body = session.avatar.body;
  const head = session.state.gravity > 0
    ? AVATAR.height - AVATAR.eyeDrop
    : AVATAR.eyeDrop;
  return [body.x + AVATAR.width / 2, body.y + head, body.z + AVATAR.width / 2];
}

/**
 * Point the camera from `eye` at `focus`. Pitch follows the focus directly; roll, not pitch, is
 * what turns the view over when gravity does, so aiming at a point works either way up.
 */
function aimAt(session, eye, focus) {
  const dx = focus[0] - eye[0];
  const dy = focus[1] - eye[1];
  const dz = focus[2] - eye[2];
  const length = Math.hypot(dx, dy, dz) || 1;
  session.view.pose(
    eye,
    Math.atan2(dx, dz),
    Math.asin(dy / length),
    session.state.gravity > 0 ? 0 : Math.PI,
  );
}

/** Cut a square pit `depth` blocks deep into the top of the quarry. */
function carvePit(volume, centreX, centreZ, radius, depth) {
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const top = quarryTop(volume, centreX + dx, centreZ + dz);
      if (top < 0) continue;
      for (let down = 1; down <= depth; down += 1) {
        volume.put(centreX + dx, top - down + 1, centreZ + dz, AIR);
      }
    }
  }
}

function stageTitle(session, hud) {
  session.reset(SHOT_SEED);
  session.setPhase(PHASE.title);

  const body = session.avatar.body;
  const eye = [body.x - 31, 34.5, body.z + 25];
  aimAt(session, eye, [body.x + 3, 39, body.z - 8]);

  hud.setScreen('intro');
  hud.setVisible(false);
}

function stagePlay(session, hud) {
  const grown = session.reset(SHOT_SEED);
  session.setPhase(PHASE.play);
  session.forceGravity(1);

  const volume = session.volume;
  const spawnX = Math.round(grown.spawn.x);
  const spawnZ = Math.round(grown.spawn.z);
  const pitZ = spawnZ - 6;

  // A worked face: a wide shallow pit, a chalk stair on the lip, a shale pillar beside it.
  carvePit(volume, spawnX, pitZ, 3, 2);

  const rim = quarryTop(volume, spawnX, pitZ - 4);
  if (rim > 0) {
    volume.put(spawnX, rim, pitZ - 4, GLASS);
    volume.put(spawnX - 1, rim, pitZ - 4, AIR);
    volume.put(spawnX + 1, rim, pitZ - 4, AIR);
  }

  for (let step = 0; step < 3; step += 1) {
    const top = quarryTop(volume, spawnX + 4 + step, pitZ - 1);
    if (top > 0) volume.put(spawnX + 4 + step, top + 1, pitZ - 1, LIME);
  }

  const pillar = quarryTop(volume, spawnX - 5, pitZ + 1);
  if (pillar > 0) {
    volume.put(spawnX - 5, pillar + 1, pitZ + 1, SHALE);
    volume.put(spawnX - 5, pillar + 2, pitZ + 1, SHALE);
    volume.put(spawnX - 6, pillar + 2, pitZ + 1, LIME);
  }

  // A driftdust spill on the near rim, ready to pour the moment gravity turns.
  for (let step = 0; step < 4; step += 1) {
    const top = quarryTop(volume, spawnX - 2 + step, pitZ + 4);
    if (top > 0) volume.put(spawnX - 2 + step, top, pitZ + 4, POWDER);
  }

  Object.assign(session.state, {
    score: 468,
    mined: 37,
    placed: 14,
    crystals: 2,
    health: 88,
    time: 233,
    satchel: { 2: 7, 3: 11, 4: 4, 5: 9 },
  });

  const eye = eyeOf(session);
  aimAt(session, eye, [spawnX, eye[1] - 1.4, pitZ - 8]);
  session.aim();

  hud.setTotal(session.state.total);
  hud.setVisible(true);
  hud.setScreen(null);
  hud.refresh(session.state, 0, true);
}

function stageTwist(session, hud) {
  session.reset(SHOT_SEED);
  session.setPhase(PHASE.play);
  session.forceGravity(-1);

  const volume = session.volume;
  const standX = 33;
  const standZ = 26;
  const roof = ceilingFloor(volume, standX, standZ);

  // Feet against the nightmoss ceiling, head hanging down into the gap.
  const body = session.avatar.body;
  if (roof > 0) {
    body.x = standX + 0.5 - AVATAR.width / 2;
    body.z = standZ + 0.5 - AVATAR.width / 2;
    body.y = roof - AVATAR.height - 0.01;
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
  for (const [dx, drop, dz] of dust) volume.put(standX + dx, roof + drop, standZ + dz, POWDER);

  Object.assign(session.state, {
    score: 712,
    mined: 41,
    placed: 12,
    crystals: 6,
    health: 68,
    time: 402,
    flips: 1,
    satchel: { 2: 5, 3: 3, 4: 6, 5: 2 },
  });

  // Look down through the gap at the quarry below: with the view rolled a half turn, the
  // upturned island reads as the floor at the bottom of the frame and the dust falls upward.
  const eye = eyeOf(session);
  aimAt(session, eye, [standX + 2, roof - 10, standZ + 7]);
  session.aim();

  hud.setTotal(session.state.total);
  hud.setVisible(true);
  hud.setScreen(null);
  hud.refresh(session.state, 0, true);
  hud.flash('Gravity inverted — you fall up');
}

function stageVoid(session, hud) {
  session.reset(SHOT_SEED);
  session.setPhase(PHASE.lost);

  Object.assign(session.state, {
    score: 286,
    mined: 21,
    placed: 6,
    crystals: 3,
    health: 7,
    time: 168,
    gravity: 1,
    inVoid: true,
  });

  aimAt(session, [60, 24, 35], [30, 27, 35]);
  hud.setVisible(false);
  hud.setTotal(session.state.total);
  hud.showFinal('lost', session.state, 1240);
}

/** Pose one of the four scenes. An unknown name falls back to the title vista. */
export function stageScene(name, session, hud) {
  if (name === 'play') stagePlay(session, hud);
  else if (name === 'twist') stageTwist(session, hud);
  else if (name === 'void') stageVoid(session, hud);
  else stageTitle(session, hud);
}
