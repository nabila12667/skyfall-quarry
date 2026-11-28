// gl.js — the WebGL renderer.
//
// Three tiny programs share the canvas: a full-screen sky pass, the voxel pass over the cached
// tile meshes, and a line pass for the amber box around the aimed block. No textures, no files,
// no library. Dirty tiles are rebuilt a few per frame so a broken block never stalls a frame.
import { buildTileMesh, VERTEX_FLOATS } from './quads.js';

const WORLD_VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aTint;
attribute float aGlow;
uniform mat4 uProj;
uniform mat4 uView;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vTint;
varying float vGlow;
void main() {
  vPos = aPos;
  vNormal = aNormal;
  vTint = aTint;
  vGlow = aGlow;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}
`;

const WORLD_FRAG = `
precision mediump float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vTint;
varying float vGlow;
uniform vec3 uEye;
uniform vec3 uFogColor;
uniform vec2 uFogSpan;
uniform float uClock;

float grain(vec3 cell) {
  vec3 p = fract(cell * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 facing = abs(vNormal);
  vec3 edgePos = abs(fract(vPos) - 0.5) * 2.0;
  float edge = facing.x > 0.5
    ? max(edgePos.y, edgePos.z)
    : (facing.y > 0.5 ? max(edgePos.x, edgePos.z) : max(edgePos.x, edgePos.y));
  float seam = smoothstep(0.80, 1.0, edge);

  vec3 color = vTint * (1.0 - 0.20 * seam);
  color *= 0.93 + 0.14 * grain(floor(vPos));

  float shimmer = 0.62 + 0.38 * sin(uClock * 3.1 + vPos.x * 0.8 + vPos.y * 1.1 + vPos.z * 0.6);
  color += vTint * vGlow * shimmer * 1.5;

  float far = smoothstep(uFogSpan.x, uFogSpan.y, distance(vPos, uEye));
  gl_FragColor = vec4(mix(color, uFogColor, far), 1.0);
}
`;

const SKY_VERT = `
attribute vec2 aCorner;
varying vec2 vUv;
void main() {
  vUv = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}
`;

const SKY_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform float uClock;

float speckle(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 zenith = vec3(0.045, 0.065, 0.145);
  vec3 middle = vec3(0.115, 0.195, 0.345);
  vec3 horizon = vec3(0.585, 0.365, 0.365);

  vec3 color = mix(horizon, middle, smoothstep(0.26, 0.62, vUv.y));
  color = mix(color, zenith, smoothstep(0.60, 1.0, vUv.y));

  vec2 sun = vec2(0.73, 0.575);
  float sunDist = distance(vUv * vec2(1.7, 1.0), sun * vec2(1.7, 1.0));
  color += vec3(1.0, 0.70, 0.41)
    * ((1.0 - smoothstep(0.0, 0.085, sunDist)) * 0.55
     + (1.0 - smoothstep(0.0, 0.42, sunDist)) * 0.16);

  vec2 cell = floor(vUv * vec2(280.0, 160.0));
  float star = step(0.9965, speckle(cell));
  float twinkle = 0.55 + 0.45 * sin(uClock * 1.6 + speckle(cell + 7.0) * 24.0);
  color += vec3(0.82, 0.90, 1.0) * star * twinkle * smoothstep(0.52, 0.88, vUv.y) * 0.9;

  float band = sin(vUv.y * 26.0 + sin(vUv.x * 6.0 + uClock * 0.05) * 2.1);
  color += vec3(0.035, 0.035, 0.06) * band * smoothstep(0.30, 0.85, vUv.y);

  gl_FragColor = vec4(color, 1.0);
}
`;

const LINE_VERT = `
attribute vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
void main() {
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}
`;

const LINE_FRAG = `
precision mediump float;
uniform vec4 uTint;
void main() {
  gl_FragColor = uTint;
}
`;

/** The twelve edges of a unit cube, as pairs of corner indices. */
const CUBE_CORNERS = [
  [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
  [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1],
];
const CUBE_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const FIELD_OF_VIEW = (72 * Math.PI) / 180;
const NEAR_CLIP = 0.06;
const FAR_CLIP = 220;
const PIXEL_CAP = 1.6;
const FOG_COLOR = [0.36, 0.355, 0.45];
const FOG_NEAR = 26;
const FOG_FAR = 96;
const VERTEX_BYTES = VERTEX_FLOATS * 4;
const LINE_FLOATS = CUBE_EDGES.length * 2 * 3;
/** Past this distance a tile is lost in the fog, so it is not worth a draw call. */
const CULL_RADIUS = 110;
/** Half the diagonal of a tile, used to make the culling tests conservative. */
const TILE_REACH = Math.SQRT2;

/** Turn a flat tile index back into (x, y, z) tile coordinates. */
export function tileCoordinates(grid, index) {
  const x = index % grid.tileX;
  const rest = (index / grid.tileX) | 0;
  return { x, y: rest % grid.tileY, z: (rest / grid.tileY) | 0 };
}

/** Centre of a tile in world units, from its flat index. */
export function tileCentre(grid, index) {
  const { x, y, z } = tileCoordinates(grid, index);
  const half = grid.tile / 2;
  return [x * grid.tile + half, y * grid.tile + half, z * grid.tile + half];
}

/**
 * Whether a tile can put pixels on screen from this eye and view direction. A tile is skipped
 * when it is entirely beyond the fog radius or entirely behind the view plane; both tests keep
 * half the tile's diagonal as slack so a tile straddling the plane is never dropped.
 */
export function tileInView(grid, index, eye, forward) {
  const half = grid.tile / 2;
  const [cx, cy, cz] = tileCentre(grid, index);
  const dx = cx - eye[0];
  const dy = cy - eye[1];
  const dz = cz - eye[2];

  if (Math.hypot(dx, dy, dz) - half * Math.sqrt(3) > CULL_RADIUS) return false;
  const facing = dx * forward[0] + dy * forward[1] + dz * forward[2];
  return facing > -half * TILE_REACH;
}

/**
 * Every dirty tile, nearest to the eye first. A broken block and a fresh world both mark tiles
 * dirty; spending the per-frame rebuild budget on the tiles the player is looking at keeps a
 * large edit (or the first frame) from popping in the distance before it resolves up close.
 */
export function dirtyTilesNearestFirst(grid, eye) {
  const order = [];
  for (let index = 0; index < grid.tileCount; index += 1) {
    if (grid.dirtyAt(index)) order.push(index);
  }

  const squareDistance = (index) => {
    const [cx, cy, cz] = tileCentre(grid, index);
    const dx = cx - eye[0];
    const dy = cy - eye[1];
    const dz = cz - eye[2];
    return dx * dx + dy * dy + dz * dz;
  };
  order.sort((a, b) => squareDistance(a) - squareDistance(b));
  return order;
}

function compile(gl, kind, source) {
  const shader = gl.createShader(kind);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || 'a shader would not compile');
  }
  return shader;
}

function program(gl, vertSource, fragSource) {
  const linked = gl.createProgram();
  gl.attachShader(linked, compile(gl, gl.VERTEX_SHADER, vertSource));
  gl.attachShader(linked, compile(gl, gl.FRAGMENT_SHADER, fragSource));
  gl.linkProgram(linked);
  if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(linked) || 'a shader program would not link');
  }
  return linked;
}

function projection(fovY, aspect, near, far) {
  const focal = 1 / Math.tan(fovY / 2);
  const depth = 1 / (near - far);
  return new Float32Array([
    focal / aspect, 0, 0, 0,
    0, focal, 0, 0,
    0, 0, (far + near) * depth, -1,
    0, 0, 2 * far * near * depth, 0,
  ]);
}

function view(eye, right, up, forward) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return new Float32Array([
    right[0], up[0], -forward[0], 0,
    right[1], up[1], -forward[1], 0,
    right[2], up[2], -forward[2], 0,
    -dot(right, eye), -dot(up, eye), dot(forward, eye), 1,
  ]);
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', {
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('This browser could not start WebGL.');

  const worldProgram = program(gl, WORLD_VERT, WORLD_FRAG);
  const world = {
    program: worldProgram,
    pos: gl.getAttribLocation(worldProgram, 'aPos'),
    normal: gl.getAttribLocation(worldProgram, 'aNormal'),
    tint: gl.getAttribLocation(worldProgram, 'aTint'),
    glow: gl.getAttribLocation(worldProgram, 'aGlow'),
    proj: gl.getUniformLocation(worldProgram, 'uProj'),
    view: gl.getUniformLocation(worldProgram, 'uView'),
    eye: gl.getUniformLocation(worldProgram, 'uEye'),
    fogColor: gl.getUniformLocation(worldProgram, 'uFogColor'),
    fogSpan: gl.getUniformLocation(worldProgram, 'uFogSpan'),
    clock: gl.getUniformLocation(worldProgram, 'uClock'),
  };

  const skyProgram = program(gl, SKY_VERT, SKY_FRAG);
  const sky = {
    program: skyProgram,
    corner: gl.getAttribLocation(skyProgram, 'aCorner'),
    clock: gl.getUniformLocation(skyProgram, 'uClock'),
    buffer: gl.createBuffer(),
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, sky.buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const lineProgram = program(gl, LINE_VERT, LINE_FRAG);
  const line = {
    program: lineProgram,
    pos: gl.getAttribLocation(lineProgram, 'aPos'),
    proj: gl.getUniformLocation(lineProgram, 'uProj'),
    view: gl.getUniformLocation(lineProgram, 'uView'),
    tint: gl.getUniformLocation(lineProgram, 'uTint'),
    buffer: gl.createBuffer(),
    data: new Float32Array(LINE_FLOATS),
  };

  const tiles = new Map();
  let projMatrix = projection(FIELD_OF_VIEW, 16 / 9, NEAR_CLIP, FAR_CLIP);
  let viewMatrix = view([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);

  /** Point the world program's attributes at the interleaved vertex layout. */
  function bindWorldAttributes() {
    gl.enableVertexAttribArray(world.pos);
    gl.vertexAttribPointer(world.pos, 3, gl.FLOAT, false, VERTEX_BYTES, 0);
    gl.enableVertexAttribArray(world.normal);
    gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, VERTEX_BYTES, 12);
    gl.enableVertexAttribArray(world.tint);
    gl.vertexAttribPointer(world.tint, 3, gl.FLOAT, false, VERTEX_BYTES, 24);
    gl.enableVertexAttribArray(world.glow);
    gl.vertexAttribPointer(world.glow, 1, gl.FLOAT, false, VERTEX_BYTES, 36);
  }

  /** Size the drawing buffer to the window, within a pixel-ratio cap. */
  function fitCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, PIXEL_CAP);
    const width = Math.max(1, Math.floor(window.innerWidth * ratio));
    const height = Math.max(1, Math.floor(window.innerHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function rebuildTile(grid, index) {
    const { x, y, z } = tileCoordinates(grid, index);
    const meshBytes = buildTileMesh(grid, x, y, z);

    let mesh = tiles.get(index);
    if (!mesh) {
      mesh = { buffer: gl.createBuffer(), vertices: 0 };
      tiles.set(index, mesh);
    }
    mesh.vertices = meshBytes.length / VERTEX_FLOATS;

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, meshBytes, gl.STATIC_DRAW);
    grid.clean(index);
  }

  /** Rebuild every dirty tile now (used before a screenshot so nothing pops in). */
  function warm(grid) {
    for (const index of dirtyTilesNearestFirst(grid, [0, 0, 0])) rebuildTile(grid, index);
  }

  function paintSky(clock) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(sky.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, sky.buffer);
    gl.enableVertexAttribArray(sky.corner);
    gl.vertexAttribPointer(sky.corner, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(sky.clock, clock);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  function paintHighlight(target) {
    if (!target) return;

    const pad = 0.004;
    const data = line.data;
    for (let edge = 0; edge < CUBE_EDGES.length; edge += 1) {
      const [from, to] = CUBE_EDGES[edge];
      const a = CUBE_CORNERS[from];
      const b = CUBE_CORNERS[to];
      const at = edge * 6;
      data[at] = target.x + (a[0] ? 1 + pad : -pad);
      data[at + 1] = target.y + (a[1] ? 1 + pad : -pad);
      data[at + 2] = target.z + (a[2] ? 1 + pad : -pad);
      data[at + 3] = target.x + (b[0] ? 1 + pad : -pad);
      data[at + 4] = target.y + (b[1] ? 1 + pad : -pad);
      data[at + 5] = target.z + (b[2] ? 1 + pad : -pad);
    }

    gl.useProgram(line.program);
    gl.uniformMatrix4fv(line.proj, false, projMatrix);
    gl.uniformMatrix4fv(line.view, false, viewMatrix);
    gl.uniform4f(line.tint, 1.0, 0.86, 0.55, 0.95);
    gl.bindBuffer(gl.ARRAY_BUFFER, line.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(line.pos);
    gl.vertexAttribPointer(line.pos, 3, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, CUBE_EDGES.length * 2);
    gl.disable(gl.BLEND);
  }

  /**
   * Paint one frame: sky, the cached tile meshes, then the aimed block's outline.
   * `scene` carries the lens, the grid, the aim target and the elapsed clock.
   */
  function draw(scene) {
    fitCanvas();
    const { lens, grid, target, clock, budget = 10 } = scene;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(FOG_COLOR[0], FOG_COLOR[1], FOG_COLOR[2], 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    paintSky(clock);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);

    projMatrix = projection(FIELD_OF_VIEW, canvas.width / canvas.height, NEAR_CLIP, FAR_CLIP);
    viewMatrix = view(lens.eye, lens.right, lens.up, lens.forward);

    // Rebuild what the player is looking at first, then whatever else fits in the budget.
    const queue = dirtyTilesNearestFirst(grid, lens.eye);
    const uploads = Math.min(budget, queue.length);
    for (let index = 0; index < uploads; index += 1) rebuildTile(grid, queue[index]);

    gl.useProgram(world.program);
    gl.uniformMatrix4fv(world.proj, false, projMatrix);
    gl.uniformMatrix4fv(world.view, false, viewMatrix);
    gl.uniform3f(world.eye, lens.eye[0], lens.eye[1], lens.eye[2]);
    gl.uniform3f(world.fogColor, FOG_COLOR[0], FOG_COLOR[1], FOG_COLOR[2]);
    gl.uniform2f(world.fogSpan, FOG_NEAR, FOG_FAR);
    gl.uniform1f(world.clock, clock);

    for (const [index, mesh] of tiles) {
      if (!mesh.vertices) continue;
      if (!tileInView(grid, index, lens.eye, lens.forward)) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      bindWorldAttributes();
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertices);
    }

    paintHighlight(target);
  }

  return { draw, warm, gl, canvas };
}
