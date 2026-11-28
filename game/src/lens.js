// lens.js — the first-person view.
//
// Yaw and pitch say where the neck points; roll says how the horizon is tipped. The eye sits at
// the top of the digger's box when gravity is down, and at the bottom of it when gravity has
// turned over, so the camera always rides the end of the body that leads. Flipping gravity eases
// roll a half turn, and the upturned island settles into view as a floor.
import { BODY } from './palette.js';

const TURN_RATE = 0.0022;
const PITCH_LIMIT = 1.5;
const ROLL_EASE = 7.5;

const unit = (v) => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};

const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function createLens() {
  const lens = {
    eye: [0, 0, 0],
    forward: [0, 0, 1],
    right: [-1, 0, 0],
    up: [0, 1, 0],
    yaw: 0,
    pitch: -0.05,
    roll: 0,
    desiredRoll: 0,
  };

  /**
   * Derive the three view axes. The forward vector comes from yaw and pitch; right and up start
   * level, then spin about forward by roll so the world tips while the crosshair stays put.
   */
  function reorient() {
    const cosYaw = Math.cos(lens.yaw);
    const sinYaw = Math.sin(lens.yaw);
    const cosPitch = Math.cos(lens.pitch);
    const sinPitch = Math.sin(lens.pitch);

    const forward = unit([sinYaw * cosPitch, sinPitch, cosYaw * cosPitch]);
    const levelRight = [-cosYaw, 0, sinYaw];
    const levelUp = cross(levelRight, forward);

    const cosRoll = Math.cos(lens.roll);
    const sinRoll = Math.sin(lens.roll);
    const right = [
      levelRight[0] * cosRoll + levelUp[0] * sinRoll,
      levelRight[1] * cosRoll + levelUp[1] * sinRoll,
      levelRight[2] * cosRoll + levelUp[2] * sinRoll,
    ];
    const up = [
      levelUp[0] * cosRoll - levelRight[0] * sinRoll,
      levelUp[1] * cosRoll - levelRight[1] * sinRoll,
      levelUp[2] * cosRoll - levelRight[2] * sinRoll,
    ];

    lens.forward = forward;
    lens.right = unit(right);
    lens.up = cross(lens.right, forward);
  }

  /** Turn by a mouse movement in pixels. */
  function look(dx, dy) {
    lens.yaw -= dx * TURN_RATE;
    lens.pitch -= dy * TURN_RATE;
    if (lens.pitch > PITCH_LIMIT) lens.pitch = PITCH_LIMIT;
    if (lens.pitch < -PITCH_LIMIT) lens.pitch = -PITCH_LIMIT;
    reorient();
  }

  /** Place the camera exactly, for the staged screenshot scenes. */
  function setPose(eye, yaw, pitch, roll = 0) {
    lens.eye = eye.slice();
    lens.yaw = yaw;
    lens.pitch = pitch;
    lens.roll = roll;
    lens.desiredRoll = roll;
    reorient();
  }

  /** Ride the head of the body and ease roll toward gravity's idea of upright. */
  function follow(dt, player, gravity) {
    const body = player.body;
    const eyeHeight = gravity > 0
      ? body.y + BODY.tall - BODY.eyeDrop
      : body.y + BODY.eyeDrop;
    lens.eye = [body.x + BODY.span / 2, eyeHeight, body.z + BODY.span / 2];

    lens.desiredRoll = gravity > 0 ? 0 : Math.PI;
    lens.roll += (lens.desiredRoll - lens.roll) * Math.min(1, dt * ROLL_EASE);
    if (Math.abs(lens.desiredRoll - lens.roll) < 0.001) lens.roll = lens.desiredRoll;
    reorient();
  }

  /** The flat direction the digger walks toward, whatever the pitch or roll. */
  function walkAhead() {
    return [Math.sin(lens.yaw), 0, Math.cos(lens.yaw)];
  }

  /** The flat direction that appears on the right of the screen. */
  function walkAside() {
    const rx = lens.right[0];
    const rz = lens.right[2];
    const flat = Math.hypot(rx, rz);
    if (flat < 1e-4) return [-Math.cos(lens.yaw), 0, Math.sin(lens.yaw)];
    return [rx / flat, 0, rz / flat];
  }

  reorient();
  lens.look = look;
  lens.setPose = setPose;
  lens.follow = follow;
  lens.walkAhead = walkAhead;
  lens.walkAside = walkAside;
  lens.ray = () => lens.forward;
  return lens;
}
