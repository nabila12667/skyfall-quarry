// The WebGL renderer: a dusk sky drawn behind everything, the chunk meshes of the quarry, and a
// thin amber box around the block under the crosshair. Small on purpose: no library, no textures,
// no network, just two programs and one buffer per chunk.
import { buildChunkMesh } from './mesher.js';

const WORLD_VS = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
attribute float aGlow;
uniform mat4 uProj;
uniform mat4 uView;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying float vGlow;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  vColor = aColor;
  vGlow = aGlow;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}
`;

const WORLD_FS = `
precision mediump float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying float vGlow;
uniform vec3 uCam;
uniform vec3 uFog;
uniform vec2 uFogRange;
uniform float uTime;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.23, 0.37));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec3 n = abs(vNormal);
  vec3 f = abs(fract(vWorld) - 0.5) * 2.0;
  float edge = n.x > 0.5 ? max(f.y, f.z) : (n.y > 0.5 ? max(f.x, f.z) : max(f.x, f.y));
  float seam = smoothstep(0.82, 1.0, edge);
  vec3 col = vColor * (1.0 - 0.22 * seam);
  col *= 0.93 + 0.14 * hash(floor(vWorld));
  float pulse = 0.62 + 0.38 * sin(uTime * 3.1 + vWorld.x * 0.8 + vWorld.z * 0.6 + vWorld.y * 1.1);
  col += vColor * vGlow * pulse * 1.5;
  float d = length(vWorld - uCam);
  float fog = smoothstep(uFogRange.x, uFogRange.y, d);
  col = mix(col, uFog, fog);
  gl_FragColor = vec4(col, 1.0);
}
`;

const SKY_VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const SKY_FS = `
precision mediump float;
varying vec2 vUv;
uniform float uTime;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 topCol = vec3(0.045, 0.065, 0.145);
  vec3 midCol = vec3(0.115, 0.195, 0.345);
  vec3 lowCol = vec3(0.585, 0.365, 0.365);
  vec3 col = mix(lowCol, midCol, smoothstep(0.26, 0.62, vUv.y));
  col = mix(col, topCol, smoothstep(0.60, 1.0, vUv.y));

  vec2 sun = vec2(0.73, 0.575);
  float sd = distance(vUv * vec2(1.7, 1.0), sun * vec2(1.7, 1.0));
  col += vec3(1.0, 0.70, 0.41) * ((1.0 - smoothstep(0.0, 0.085, sd)) * 0.55
    + (1.0 - smoothstep(0.0, 0.42, sd)) * 0.16);

  vec2 grid = floor(vUv * vec2(280.0, 160.0));
  float star = step(0.9965, hash(grid));
  float twinkle = 0.55 + 0.45 * sin(uTime * 1.6 + hash(grid + 7.0) * 24.0);
  col += vec3(0.82, 0.90, 1.0) * star * twinkle * smoothstep(0.52, 0.88, vUv.y) * 0.9;

  float band = sin(vUv.y * 26.0 + sin(vUv.x * 6.0 + uTime * 0.05) * 2.1);
  col += vec3(0.035, 0.035, 0.06) * band * smoothstep(0.30, 0.85, vUv.y);

  gl_FragColor = vec4(col, 1.0);
}
`;

const LINE_VS = `
attribute vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
void main() {
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}
`;

const LINE_FS = `
precision mediump float;
uniform vec4 uColor;
void main() {
  gl_FragColor = uColor;
}
`;

const BOX_EDGES = [
  [0, 0, 0, 1, 0, 0], [1, 0, 0, 1, 0, 1], [1, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0, 0],
  [0, 1, 0, 1, 1, 0], [1, 1, 0, 1, 1, 1], [1, 1, 1, 0, 1, 1], [0, 1, 1, 0, 1, 0],
  [0, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0], [1, 0, 1, 1, 1, 1], [0, 0, 1, 0, 1, 1],
];

/** Field of view, clip planes and the render-target pixel cap. */
const FOV_Y = (72 * Math.PI) / 180;
const NEAR_PLANE = 0.06;
const FAR_PLANE = 220;
const MAX_PIXEL_RATIO = 1.6;
/** The colour the world fades into at distance, and the clear colour behind the sky. */
const FOG_COLOR = [0.36, 0.355, 0.45];
const FOG_NEAR = 26;
const FOG_FAR = 96;
/** Floats per vertex: position, normal, colour, glow. */
const VERTEX_FLOATS = 10;
const VERTEX_BYTES = VERTEX_FLOATS * 4;

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || 'shader failed to compile');
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const p = gl.createProgram();
  gl.attachShader(p, createShader(gl, gl.VERTEX_SHADER, vsSource));
  gl.attachShader(p, createShader(gl, gl.FRAGMENT_SHADER, fsSource));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program failed to link');
  return p;
}

function createPerspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function createView(eye, forward, right, up) {
  return new Float32Array([
    right[0], up[0], -forward[0], 0,
    right[1], up[1], -forward[1], 0,
    right[2], up[2], -forward[2], 0,
    -(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]),
    -(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]),
    forward[0] * eye[0] + forward[1] * eye[1] + forward[2] * eye[2],
    1,
  ]);
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser could not start WebGL.');

  const worldProg = createProgram(gl, WORLD_VS, WORLD_FS);
  const world = {
    prog: worldProg,
    aPos: gl.getAttribLocation(worldProg, 'aPos'),
    aNormal: gl.getAttribLocation(worldProg, 'aNormal'),
    aColor: gl.getAttribLocation(worldProg, 'aColor'),
    aGlow: gl.getAttribLocation(worldProg, 'aGlow'),
    uProj: gl.getUniformLocation(worldProg, 'uProj'),
    uView: gl.getUniformLocation(worldProg, 'uView'),
    uCam: gl.getUniformLocation(worldProg, 'uCam'),
    uFog: gl.getUniformLocation(worldProg, 'uFog'),
    uFogRange: gl.getUniformLocation(worldProg, 'uFogRange'),
    uTime: gl.getUniformLocation(worldProg, 'uTime'),
  };

  const skyProg = createProgram(gl, SKY_VS, SKY_FS);
  const sky = {
    prog: skyProg,
    aPos: gl.getAttribLocation(skyProg, 'aPos'),
    uTime: gl.getUniformLocation(skyProg, 'uTime'),
    buffer: gl.createBuffer(),
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, sky.buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const lineProg = createProgram(gl, LINE_VS, LINE_FS);
  const line = {
    prog: lineProg,
    aPos: gl.getAttribLocation(lineProg, 'aPos'),
    uProj: gl.getUniformLocation(lineProg, 'uProj'),
    uView: gl.getUniformLocation(lineProg, 'uView'),
    uColor: gl.getUniformLocation(lineProg, 'uColor'),
    buffer: gl.createBuffer(),
    data: new Float32Array(BOX_EDGES.length * 6),
  };

  const meshes = new Map();
  let proj = createPerspective(FOV_Y, 16 / 9, NEAR_PLANE, FAR_PLANE);
  let view = createView([0, 0, 0], [0, 0, 1], [1, 0, 0], [0, 1, 0]);

  /** Point the world program's attributes at the interleaved vertex layout. */
  function bindWorldVertices() {
    gl.enableVertexAttribArray(world.aPos);
    gl.vertexAttribPointer(world.aPos, 3, gl.FLOAT, false, VERTEX_BYTES, 0);
    gl.enableVertexAttribArray(world.aNormal);
    gl.vertexAttribPointer(world.aNormal, 3, gl.FLOAT, false, VERTEX_BYTES, 12);
    gl.enableVertexAttribArray(world.aColor);
    gl.vertexAttribPointer(world.aColor, 3, gl.FLOAT, false, VERTEX_BYTES, 24);
    gl.enableVertexAttribArray(world.aGlow);
    gl.vertexAttribPointer(world.aGlow, 1, gl.FLOAT, false, VERTEX_BYTES, 36);
  }

  /** Match the drawing buffer to the window size, within a sane pixel-ratio cap. */
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function rebuildChunk(worldData, ci) {
    const nx = worldData.chunkX;
    const ny = worldData.chunkY;
    const cx = ci % nx;
    const rest = (ci / nx) | 0;
    const cy = rest % ny;
    const cz = (rest / ny) | 0;
    const data = buildChunkMesh(worldData, cx, cy, cz);
    let mesh = meshes.get(ci);
    if (!mesh) {
      mesh = { buffer: gl.createBuffer(), count: 0 };
      meshes.set(ci, mesh);
    }
    mesh.count = data.length / VERTEX_FLOATS;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    worldData.clearDirty(ci);
  }

  /** Rebuild every dirty chunk (used before a screenshot so nothing pops in). */
  function warm(worldData) {
    for (let ci = 0; ci < worldData.chunkCount; ci += 1) {
      if (worldData.chunkDirty(ci)) rebuildChunk(worldData, ci);
    }
  }

  function drawSky(time) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(sky.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, sky.buffer);
    gl.enableVertexAttribArray(sky.aPos);
    gl.vertexAttribPointer(sky.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(sky.uTime, time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  function drawHighlight(target) {
    if (!target) return;
    const pad = 0.004;
    const d = line.data;
    for (let i = 0; i < BOX_EDGES.length; i += 1) {
      const e = BOX_EDGES[i];
      d[i * 6 + 0] = target.x + (e[0] ? 1 + pad : -pad);
      d[i * 6 + 1] = target.y + (e[1] ? 1 + pad : -pad);
      d[i * 6 + 2] = target.z + (e[2] ? 1 + pad : -pad);
      d[i * 6 + 3] = target.x + (e[3] ? 1 + pad : -pad);
      d[i * 6 + 4] = target.y + (e[4] ? 1 + pad : -pad);
      d[i * 6 + 5] = target.z + (e[5] ? 1 + pad : -pad);
    }
    gl.useProgram(line.prog);
    gl.uniformMatrix4fv(line.uProj, false, proj);
    gl.uniformMatrix4fv(line.uView, false, view);
    gl.uniform4f(line.uColor, 1.0, 0.86, 0.55, 0.95);
    gl.bindBuffer(gl.ARRAY_BUFFER, line.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(line.aPos);
    gl.vertexAttribPointer(line.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, BOX_EDGES.length * 2);
    gl.disable(gl.BLEND);
  }

  /**
   * Paint one frame: sky, then every chunk mesh, then the aimed block's outline.
   * `scene` carries the camera, the world, the aimed block and the elapsed time.
   */
  function draw(scene) {
    resize();
    const { camera, worldData, target, time, budget = 10 } = scene;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(FOG_COLOR[0], FOG_COLOR[1], FOG_COLOR[2], 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    drawSky(time);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);

    proj = createPerspective(FOV_Y, canvas.width / canvas.height, NEAR_PLANE, FAR_PLANE);
    view = createView(camera.eye, camera.forward, camera.right, camera.up);

    let rebuilt = 0;
    for (let ci = 0; ci < worldData.chunkCount && rebuilt < budget; ci += 1) {
      if (worldData.chunkDirty(ci)) {
        rebuildChunk(worldData, ci);
        rebuilt += 1;
      }
    }

    gl.useProgram(world.prog);
    gl.uniformMatrix4fv(world.uProj, false, proj);
    gl.uniformMatrix4fv(world.uView, false, view);
    gl.uniform3f(world.uCam, camera.eye[0], camera.eye[1], camera.eye[2]);
    gl.uniform3f(world.uFog, FOG_COLOR[0], FOG_COLOR[1], FOG_COLOR[2]);
    gl.uniform2f(world.uFogRange, FOG_NEAR, FOG_FAR);
    gl.uniform1f(world.uTime, time);

    for (const mesh of meshes.values()) {
      if (!mesh.count) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      bindWorldVertices();
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }

    drawHighlight(target);
  }

  return { draw, warm, gl, canvas };
}
