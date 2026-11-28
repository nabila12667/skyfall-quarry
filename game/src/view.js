// view.js — the first-person camera.
//
// Yaw and pitch say where the neck points; roll says how the horizon is tipped. The eye rides the
// leading end of the digger's box: the top while gravity pulls down, the bottom while it pulls up.
// Turning gravity over eases roll through a half turn, which is what makes the upturned island
// settle into view as a floor rather than a ceiling.

import { AVATAR } from './tuning.js';

const SENSITIVITY = 0.0022;
const PITCH_LIMIT = 1.5;
/** How quickly the horizon settles after a flip. */
const ROLL_EASE = 7.5;
const ROLL_SETTLED = 0.001;

/** Normalise a 3-vector, with a fallback that never divides by zero. */
function unit(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function createView() {
  const view = {
    eye: [0, 0, 0],
    forward: [0, 0, 1],
    right: [-1, 0, 0],
    up: [0, 1, 0],
    yaw: 0,
    pitch: -0.05,
    roll: 0,
    targetRoll: 0,
  };

  /**
   * Rebuild the three view axes from the angles. Forward comes from yaw and pitch; right and up
   * start level and are then spun about forward by roll, so the world tips while the crosshair —
   * and therefore the aimed block — stays put.
   */
  function orient() {
    const cy = Math.cos(view.yaw);
    const sy = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch);
    const sp = Math.sin(view.pitch);

    const forward = unit([sy * cp, sp, cy * cp]);
    const levelRight = [-cy, 0, sy];
    const levelUp = cross(levelRight, forward);

    const cr = Math.cos(view.roll);
    const sr = Math.sin(view.roll);
    const right = [
      levelRight[0] * cr + levelUp[0] * sr,
      levelRight[1] * cr + levelUp[1] * sr,
      levelRight[2] * cr + levelUp[2] * sr,
    ];

    view.forward = forward;
    view.right = unit(right);
    view.up = cross(view.right, forward);
  }

  /** Turn by a mouse movement in pixels. */
  function turn(dx, dy) {
    view.yaw -= dx * SENSITIVITY;
    view.pitch -= dy * SENSITIVITY;
    view.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, view.pitch));
    orient();
  }

  /** Place the camera exactly, for staged scenes. */
  function pose(eye, yaw, pitch, roll = 0) {
    view.eye = eye.slice();
    view.yaw = yaw;
    view.pitch = pitch;
    view.roll = roll;
    view.targetRoll = roll;
    orient();
  }

  /** Ride the head of the box and ease roll toward gravity's idea of upright. */
  function follow(dt, avatar, pull) {
    const body = avatar.body;
    const head = pull > 0 ? body.y + AVATAR.height - AVATAR.eyeDrop : body.y + AVATAR.eyeDrop;
    view.eye = [body.x + AVATAR.width / 2, head, body.z + AVATAR.width / 2];

    view.targetRoll = pull > 0 ? 0 : Math.PI;
    view.roll += (view.targetRoll - view.roll) * Math.min(1, dt * ROLL_EASE);
    if (Math.abs(view.targetRoll - view.roll) < ROLL_SETTLED) view.roll = view.targetRoll;
    orient();
  }

  /** The level direction "forward" walks toward, ignoring pitch and roll. */
  function flatForward() {
    return [Math.sin(view.yaw), 0, Math.cos(view.yaw)];
  }

  /** The level direction that appears on the right of the screen. */
  function flatRight() {
    const rx = view.right[0];
    const rz = view.right[2];
    const span = Math.hypot(rx, rz);
    if (span < 1e-4) return [-Math.cos(view.yaw), 0, Math.sin(view.yaw)];
    return [rx / span, 0, rz / span];
  }

  orient();
  view.turn = turn;
  view.pose = pose;
  view.follow = follow;
  view.flatForward = flatForward;
  view.flatRight = flatRight;
  view.ray = () => view.forward;
  return view;
}
