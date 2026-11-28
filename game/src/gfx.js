// gfx.js — the WebGL side: a sky pass, the voxel pass over cached tile meshes, and a line pass for
// the box around the aimed block.
//
// No textures, files or libraries. Tile meshes are rebuilt lazily, nearest the eye first and only a
// few per frame, so breaking a block never stalls a frame and a fresh world resolves around the
// player before it resolves in the distance.

import { meshTile, STRIDE } from './mesher.js';

const WORLD_VS = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aTint;
attribute float aGlow;
uniform mat4 uProjection;
uniform mat4 uCamera;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vTint;
varying float vGlow;

void main() {
  vWorld = aPosition;
  vNormal = aNormal;
  vTint = aTint;
  vGlow = aGlow;
  gl_Position = uProjection * uCamera * vec4(aPosition, 1.0);
}
`;

const WORLD_FS = `
precision mediump float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vTint;
varying float vGlow;
uniform vec3 uEye;
uniform vec3 uHaze;
uniform vec2 uHazeSpan;
uniform float uTime;

float speck(vec3 cell) {
  vec3 p = fract(cell * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 facing = abs(vNormal);
  vec3 local = abs(fract(vWorld) - 0.5) * 2.0;

  // The block's own bevel: brighten the middle, sink toward the seams.
  float rim = facing.x > 0.5
    ? max(local.y, local.z)
    : facing.y > 0.5 ? max(local.x, local.z) : max(local.x, local.y);
  float seam = smoothstep(0.80, 1.0, rim);

  vec3 color = vTint * (1.0 - 0.20 * seam);
  color *= 0.93 + 0.14 * speck(floor(vWorld));

  float pulse = 0.62 + 0.38 * sin(uTime * 3.1 + dot(vWorld, vec3(0.8, 1.1, 0.6)));
  color += vTint * vGlow * pulse * 1.5;

  float lost = smoothstep(uHazeSpan.x, uHazeSpan.y, distance(vWorld, uEye));
  gl_FragColor = vec4(mix(color, uHaze, lost), 1.0);
}
`;

const SKY_VS = `
attribute vec2 aCorner;
varying vec2 vPlace;
void main() {
  vPlace = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}
`;

const SKY_FS = `
precision mediump float;
varying vec2 vPlace;
uniform float uTime;

float dotNoise(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 zenith = vec3(0.045, 0.065, 0.145);
  vec3 middle = vec3(0.115, 0.195, 0.345);
  vec3 horizon = vec3(0.585, 0.365, 0.365);

  vec3 color = mix(horizon, middle, smoothstep(0.26, 0.62, vPlace.y));
  color = mix(color, zenith, smoothstep(0.60, 1.0, vPlace.y));

  // A low sun, flattened horizontally so it spreads across the dusk rather than sitting in a dot.
  vec2 sun = vec2(0.73, 0.575);
  float miles = distance(vPlace * vec2(1.7, 1.0), sun * vec2(1.7, 1.0));
  color += vec3(1.0, 0.70, 0.41)
    * ((1.0 - smoothstep(0.0, 0.085, miles)) * 0.55
     + (1.0 - smoothstep(0.0, 0.42, miles)) * 0.16);

  // Stars in the upper half, each twinkling on its own phase.
  vec2 grid = floor(vPlace * vec2(280.0, 160.0));
  float star = step(0.9965, dotNoise(grid));
  float twinkle = 0.55 + 0.45 * sin(uTime * 1.6 + dotNoise(grid + 7.0) * 24.0);
  color += vec3(0.82, 0.90, 1.0) * star * twinkle * smoothstep(0.52, 0.88, vPlace.y) * 0.9;

  // A faint ripple of high cloud.
  float band = sin(vPlace.y * 26.0 + sin(vPlace.x * 6.0 + uTime * 0.05) * 2.1);
  color += vec3(0.035, 0.035, 0.06) * band * smoothstep(0.30, 0.85, vPlace.y);

  gl_FragColor = vec4(color, 1.0);
}
`;

const LINE_VS = `
attribute vec3 aPosition;
uniform mat4 uProjection;
uniform mat4 uCamera;
void main() {
  gl_Position = uProjection * uCamera * vec4(aPosition, 1.0);
}
`;

const LINE_FS = `
precision mediump float;
uniform vec4 uTint;
void main() {
  gl_FragColor = uTint;
}
`;

const CORNER_POINTS = [
  [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
  [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1],
];

const CUBE_LINKS = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const FIELD_OF_VIEW = (72 * Math.PI) / 180;
const NEAR_PLANE = 0.06;
const FAR_PLANE = 220;
const DPR_CAP = 1.6;
const HAZE_RGB = [0.36, 0.355, 0.45];
const HAZE_NEAR = 26;
const HAZE_FAR = 96;
const TILE_BYTES = STRIDE * 4;
/** Beyond this, haze has swallowed a tile completely. */
const CULL_RADIUS = 110;
/** Half a tile's diagonal, used as slack so a straddling tile is never culled. */
const TILE_SLACK = Math.SQRT2;

/** Tile (x, y, z) coordinates from a flat tile index. */
function tileCell(volume, index) {
  const x = index % volume.tileX;
  const rest = (index / volume.tileX) | 0;
  return { x, y: rest % volume.tileY, z: (rest / volume.tileY) | 0 };
}

/**
 * Tile centres, cached per volume as a flat run of x, y, z triples. Culling visits every tile on
 * every frame and the dirty queue needs the same points, so deriving them from tile coordinates
 * each time would be pure waste.
 */
const centreCache = new WeakMap();

function tileCentres(volume) {
  const cached = centreCache.get(volume);
  if (cached && cached.length === volume.tileCount * 3) return cached;

  const centres = new Float32Array(volume.tileCount * 3);
  const half = volume.tile / 2;
  for (let index = 0; index < volume.tileCount; index += 1) {
    const x = index % volume.tileX;
    const rest = (index / volume.tileX) | 0;
    const y = rest % volume.tileY;
    const z = (rest / volume.tileY) | 0;
    const at = index * 3;
    centres[at] = x * volume.tile + half;
    centres[at + 1] = y * volume.tile + half;
    centres[at + 2] = z * volume.tile + half;
  }
  centreCache.set(volume, centres);
  return centres;
}

/** Can this tile reach the screen from the eye, looking along `forward`? */
function tileVisible(volume, index, eye, forward, centres) {
  const at = index * 3;
  const dx = centres[at] - eye[0];
  const dy = centres[at + 1] - eye[1];
  const dz = centres[at + 2] - eye[2];
  const half = volume.tile / 2;

  // Haze has swallowed the tile before its nearest corner could show. The test is squared, so no
  // square root is paid per tile per frame.
  const reach = CULL_RADIUS + half * Math.sqrt(3);
  if (dx * dx + dy * dy + dz * dz > reach * reach) return false;

  return dx * forward[0] + dy * forward[1] + dz * forward[2] > -half * TILE_SLACK;
}

/** Dirty tiles ordered nearest the eye first, using the cached centres. */
function dirtyByDistance(volume, eye, centres) {
  const order = [];
  for (let index = 0; index < volume.tileCount; index += 1) {
    if (volume.dirtyAt(index)) order.push(index);
  }
  if (order.length < 2) return order;

  const squareDistance = (index) => {
    const at = index * 3;
    const dx = centres[at] - eye[0];
    const dy = centres[at + 1] - eye[1];
    const dz = centres[at + 2] - eye[2];
    return dx * dx + dy * dy + dz * dz;
  };
  return order.sort((a, b) => squareDistance(a) - squareDistance(b));
}

/** Compile one shader stage, reporting the driver's message on failure. */
function shaderStage(gl, kind, source) {
  const shader = gl.createShader(kind);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || 'a shader would not compile');
  }
  return shader;
}

/** Link a vertex and fragment stage into one program. */
function shaderProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  gl.attachShader(program, shaderStage(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, shaderStage(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || 'a shader program would not link');
  }
  return program;
}

/** Column-major perspective matrix. */
function perspective(fovY, aspect, near, far) {
  const focal = 1 / Math.tan(fovY / 2);
  const depth = 1 / (near - far);
  return new Float32Array([
    focal / aspect, 0, 0, 0,
    0, focal, 0, 0,
    0, 0, (far + near) * depth, -1,
    0, 0, 2 * far * near * depth, 0,
  ]);
}

/** Column-major view matrix for an eye and three orthonormal axes. */
function cameraMatrix(eye, right, up, forward) {
  const along = (v) => v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2];
  return new Float32Array([
    right[0], up[0], -forward[0], 0,
    right[1], up[1], -forward[1], 0,
    right[2], up[2], -forward[2], 0,
    -along(right), -along(up), along(forward), 1,
  ]);
}

export function createStage(canvas) {
  const gl = canvas.getContext('webgl', {
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('This browser could not start WebGL.');

  const worldProgram = shaderProgram(gl, WORLD_VS, WORLD_FS);
  const world = {
    program: worldProgram,
    position: gl.getAttribLocation(worldProgram, 'aPosition'),
    normal: gl.getAttribLocation(worldProgram, 'aNormal'),
    tint: gl.getAttribLocation(worldProgram, 'aTint'),
    glow: gl.getAttribLocation(worldProgram, 'aGlow'),
    projection: gl.getUniformLocation(worldProgram, 'uProjection'),
    camera: gl.getUniformLocation(worldProgram, 'uCamera'),
    eye: gl.getUniformLocation(worldProgram, 'uEye'),
    haze: gl.getUniformLocation(worldProgram, 'uHaze'),
    hazeSpan: gl.getUniformLocation(worldProgram, 'uHazeSpan'),
    time: gl.getUniformLocation(worldProgram, 'uTime'),
  };

  const skyProgram = shaderProgram(gl, SKY_VS, SKY_FS);
  const sky = {
    program: skyProgram,
    corner: gl.getAttribLocation(skyProgram, 'aCorner'),
    time: gl.getUniformLocation(skyProgram, 'uTime'),
    buffer: gl.createBuffer(),
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, sky.buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const lineProgram = shaderProgram(gl, LINE_VS, LINE_FS);
  const outline = {
    program: lineProgram,
    position: gl.getAttribLocation(lineProgram, 'aPosition'),
    projection: gl.getUniformLocation(lineProgram, 'uProjection'),
    camera: gl.getUniformLocation(lineProgram, 'uCamera'),
    tint: gl.getUniformLocation(lineProgram, 'uTint'),
    buffer: gl.createBuffer(),
    data: new Float32Array(CUBE_LINKS.length * 6),
  };

  const meshes = new Map();
  let projection = perspective(FIELD_OF_VIEW, 16 / 9, NEAR_PLANE, FAR_PLANE);
  let camera = cameraMatrix([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);

  /** Point the world program's attributes at the interleaved vertex layout. */
  function bindWorldLayout() {
    gl.enableVertexAttribArray(world.position);
    gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, TILE_BYTES, 0);
    gl.enableVertexAttribArray(world.normal);
    gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, TILE_BYTES, 12);
    gl.enableVertexAttribArray(world.tint);
    gl.vertexAttribPointer(world.tint, 3, gl.FLOAT, false, TILE_BYTES, 24);
    gl.enableVertexAttribArray(world.glow);
    gl.vertexAttribPointer(world.glow, 1, gl.FLOAT, false, TILE_BYTES, 36);
  }

  /** Size the drawing buffer to the window, within a device-pixel-ratio cap. */
  function fitCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    const width = Math.max(1, Math.floor(window.innerWidth * ratio));
    const height = Math.max(1, Math.floor(window.innerHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function rebuild(volume, index) {
    const { x, y, z } = tileCell(volume, index);
    const bytes = meshTile(volume, x, y, z);

    let mesh = meshes.get(index);
    if (!mesh) {
      mesh = { buffer: gl.createBuffer(), vertices: 0 };
      meshes.set(index, mesh);
    }
    mesh.vertices = bytes.length / STRIDE;

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
    volume.clean(index);
  }

  /** Rebuild every dirty tile at once. Used before a screenshot so nothing pops in. */
  function preload(volume) {
    const centres = tileCentres(volume);
    for (const index of dirtyByDistance(volume, [0, 0, 0], centres)) rebuild(volume, index);
  }

  function paintSky(time) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(sky.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, sky.buffer);
    gl.enableVertexAttribArray(sky.corner);
    gl.vertexAttribPointer(sky.corner, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(sky.time, time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  function paintOutline(target) {
    if (!target) return;

    const pad = 0.004;
    const data = outline.data;
    for (let link = 0; link < CUBE_LINKS.length; link += 1) {
      const [from, to] = CUBE_LINKS[link];
      const a = CORNER_POINTS[from];
      const b = CORNER_POINTS[to];
      const at = link * 6;
      data[at] = target.x + (a[0] ? 1 + pad : -pad);
      data[at + 1] = target.y + (a[1] ? 1 + pad : -pad);
      data[at + 2] = target.z + (a[2] ? 1 + pad : -pad);
      data[at + 3] = target.x + (b[0] ? 1 + pad : -pad);
      data[at + 4] = target.y + (b[1] ? 1 + pad : -pad);
      data[at + 5] = target.z + (b[2] ? 1 + pad : -pad);
    }

    gl.useProgram(outline.program);
    gl.uniformMatrix4fv(outline.projection, false, projection);
    gl.uniformMatrix4fv(outline.camera, false, camera);
    gl.uniform4f(outline.tint, 1.0, 0.86, 0.55, 0.95);
    gl.bindBuffer(gl.ARRAY_BUFFER, outline.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(outline.position);
    gl.vertexAttribPointer(outline.position, 3, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, CUBE_LINKS.length * 2);
    gl.disable(gl.BLEND);
  }

  /**
   * Paint one frame: sky, cached tile meshes, then the aimed block's outline. `frame` carries the
   * view, the volume, the aim target, the elapsed time and how many meshes may be rebuilt.
   */
  function paint(frame) {
    fitCanvas();
    const { view, volume, target, time, budget = 10 } = frame;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(HAZE_RGB[0], HAZE_RGB[1], HAZE_RGB[2], 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    paintSky(time);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);

    projection = perspective(FIELD_OF_VIEW, canvas.width / canvas.height, NEAR_PLANE, FAR_PLANE);
    camera = cameraMatrix(view.eye, view.right, view.up, view.forward);
    const centres = tileCentres(volume);

    // Rebuild what the player is looking at first, then whatever else fits in the budget.
    const queue = dirtyByDistance(volume, view.eye, centres);
    const uploads = Math.min(budget, queue.length);
    for (let index = 0; index < uploads; index += 1) rebuild(volume, queue[index]);

    gl.useProgram(world.program);
    gl.uniformMatrix4fv(world.projection, false, projection);
    gl.uniformMatrix4fv(world.camera, false, camera);
    gl.uniform3f(world.eye, view.eye[0], view.eye[1], view.eye[2]);
    gl.uniform3f(world.haze, HAZE_RGB[0], HAZE_RGB[1], HAZE_RGB[2]);
    gl.uniform2f(world.hazeSpan, HAZE_NEAR, HAZE_FAR);
    gl.uniform1f(world.time, time);

    for (const [index, mesh] of meshes) {
      if (!mesh.vertices) continue;
      if (!tileVisible(volume, index, view.eye, view.forward, centres)) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      bindWorldLayout();
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertices);
    }

    paintOutline(target);
  }

  return { paint, preload, gl, canvas };
}
