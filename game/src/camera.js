// The first-person camera. It looks where the mouse points, it rides at the player's head (which
// is at the bottom of the body once gravity has turned over), and it rolls a half turn as gravity
// flips, so the upturned island's underside settles into view as a floor.
import { PLAYER } from './config.js';

const LOOK = 0.0022;
const MAX_PITCH = 1.5;

function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function createCamera() {
  const cam = {
    eye: [0, 0, 0],
    forward: [0, 0, 1],
    right: [-1, 0, 0],
    up: [0, 1, 0],
    yaw: 0,
    pitch: -0.05,
    roll: 0,
    desiredRoll: 0,
  };

  function rebuild() {
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    const f0 = [sy, 0, cy];
    const r0 = [-cy, 0, sy];
    const u0 = [0, 1, 0];
    const cr = Math.cos(cam.roll);
    const sr = Math.sin(cam.roll);
    const rightRolled = [r0[0] * cr + u0[0] * sr, r0[1] * cr + u0[1] * sr, r0[2] * cr + u0[2] * sr];
    const upRolled = [u0[0] * cr - r0[0] * sr, u0[1] * cr - r0[1] * sr, u0[2] * cr - r0[2] * sr];
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    const f = [
      f0[0] * cp + upRolled[0] * sp,
      f0[1] * cp + upRolled[1] * sp,
      f0[2] * cp + upRolled[2] * sp,
    ];
    cam.forward = normalize(f);
    const right = normalize(cross(cam.forward, upRolled));
    // A camera rolled exactly a quarter turn has no horizontal right left; fall back to the yaw one.
    if (Math.hypot(right[0], right[2]) < 1e-4) {
      cam.right = rightRolled;
    } else cam.right = right;
    cam.up = cross(cam.right, cam.forward);
  }

  /** Turn the view by a mouse movement, in pixels. */
  function look(dx, dy) {
    cam.yaw -= dx * LOOK;
    cam.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, cam.pitch - dy * LOOK));
    rebuild();
  }

  /** Put the camera at a pose (used by the staged screenshot scenes). */
  function setPose(eye, yaw, pitch, roll = 0) {
    cam.eye = eye.slice();
    cam.yaw = yaw;
    cam.pitch = pitch;
    cam.roll = roll;
    cam.desiredRoll = roll;
    rebuild();
  }

  /** Follow the player's head and ease the roll toward the gravity's idea of upright. */
  function update(dt, player, gravity) {
    const body = player.body;
    const eyeY = gravity > 0 ? body.y + PLAYER.height - PLAYER.eye : body.y + PLAYER.eye;
    cam.eye = [body.x + PLAYER.width / 2, eyeY, body.z + PLAYER.width / 2];
    cam.desiredRoll = gravity > 0 ? 0 : Math.PI;
    const k = Math.min(1, dt * 7.5);
    cam.roll += (cam.desiredRoll - cam.roll) * k;
    if (Math.abs(cam.desiredRoll - cam.roll) < 0.001) cam.roll = cam.desiredRoll;
    rebuild();
  }

  /** The flat direction to walk in, ignoring pitch and roll. */
  function walkingForward() {
    return [Math.sin(cam.yaw), 0, Math.cos(cam.yaw)];
  }

  /** The flat direction that appears as "right" on screen. */
  function walkingRight() {
    const rx = cam.right[0];
    const rz = cam.right[2];
    const len = Math.hypot(rx, rz);
    if (len < 1e-4) return [-Math.cos(cam.yaw), 0, Math.sin(cam.yaw)];
    return [rx / len, 0, rz / len];
  }

  /** A unit ray from the eye through the crosshair. */
  function ray() {
    return cam.forward;
  }

  rebuild();
  cam.look = look;
  cam.setPose = setPose;
  cam.update = update;
  cam.walkingForward = walkingForward;
  cam.walkingRight = walkingRight;
  cam.ray = ray;
  return cam;
}
