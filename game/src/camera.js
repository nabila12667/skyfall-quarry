// The first-person camera. It looks where the mouse points, rides at the digger's head (which is
// at the bottom of the body once gravity has turned over), and rolls a half turn as gravity
// flips, so the upturned island's underside settles into view as a floor.
import { PLAYER } from './config.js';

const LOOK_SENSITIVITY = 0.0022;
const MAX_PITCH = 1.5;
const ROLL_EASE = 7.5;

function normalize(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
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

  /** Recompute forward, right and up from yaw, pitch and roll. */
  function rebuild() {
    const cosYaw = Math.cos(cam.yaw);
    const sinYaw = Math.sin(cam.yaw);
    const flatForward = [sinYaw, 0, cosYaw];
    const flatRight = [-cosYaw, 0, sinYaw];
    const worldUp = [0, 1, 0];

    // Roll the right and up vectors about the view axis first, then pitch the forward vector.
    const cosRoll = Math.cos(cam.roll);
    const sinRoll = Math.sin(cam.roll);
    const rolledRight = [
      flatRight[0] * cosRoll + worldUp[0] * sinRoll,
      flatRight[1] * cosRoll + worldUp[1] * sinRoll,
      flatRight[2] * cosRoll + worldUp[2] * sinRoll,
    ];
    const rolledUp = [
      worldUp[0] * cosRoll - flatRight[0] * sinRoll,
      worldUp[1] * cosRoll - flatRight[1] * sinRoll,
      worldUp[2] * cosRoll - flatRight[2] * sinRoll,
    ];

    const cosPitch = Math.cos(cam.pitch);
    const sinPitch = Math.sin(cam.pitch);
    cam.forward = normalize([
      flatForward[0] * cosPitch + rolledUp[0] * sinPitch,
      flatForward[1] * cosPitch + rolledUp[1] * sinPitch,
      flatForward[2] * cosPitch + rolledUp[2] * sinPitch,
    ]);

    const right = normalize(cross(cam.forward, rolledUp));
    // A camera rolled exactly a half turn has no horizontal right left; fall back to the yaw one.
    cam.right = Math.hypot(right[0], right[2]) < 1e-4 ? rolledRight : right;
    cam.up = cross(cam.right, cam.forward);
  }

  /** Turn the view by a mouse movement, in pixels. */
  function look(dx, dy) {
    cam.yaw -= dx * LOOK_SENSITIVITY;
    cam.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, cam.pitch - dy * LOOK_SENSITIVITY));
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

  /** Follow the digger's head and ease the roll toward the gravity's idea of upright. */
  function update(dt, player, gravity) {
    const body = player.body;
    const eyeY = gravity > 0 ? body.y + PLAYER.height - PLAYER.eye : body.y + PLAYER.eye;
    cam.eye = [body.x + PLAYER.width / 2, eyeY, body.z + PLAYER.width / 2];
    cam.desiredRoll = gravity > 0 ? 0 : Math.PI;
    cam.roll += (cam.desiredRoll - cam.roll) * Math.min(1, dt * ROLL_EASE);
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
    const length = Math.hypot(rx, rz);
    if (length < 1e-4) return [-Math.cos(cam.yaw), 0, Math.sin(cam.yaw)];
    return [rx / length, 0, rz / length];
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
