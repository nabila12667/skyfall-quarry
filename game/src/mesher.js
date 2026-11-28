// Turning blocks into triangles: inside each chunk, every block face that meets air becomes a
// quad. Face direction, corner occlusion and how enclosed the neighbouring air is all bake into
// the vertex colour, so one cheap shader can draw the whole quarry.
import { AIR, BLOCKS, CHUNK } from './config.js';

/** Light kept by a corner, from fully enclosed to fully open. */
const OCCLUSION = [0.42, 0.62, 0.82, 1.0];
/** The six corner indices of the two triangles that fill a quad. */
const QUAD_TRIANGLES = [0, 1, 2, 0, 2, 3];

/** The six faces: outward normal, how lit the face reads, and its corners on a unit cube. */
const FACE_SHAPES = [
  { n: [1, 0, 0], shade: 0.86, corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [-1, 0, 0], shade: 0.74, corners: [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 1, 0], shade: 1.0, corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] },
  { n: [0, -1, 0], shade: 0.58, corners: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]] },
  { n: [0, 0, 1], shade: 0.8, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], shade: 0.68, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

/**
 * Work out, for each corner of a face, the three neighbouring cells the occlusion test reads:
 * the two edge neighbours and the diagonal one behind the corner.
 */
function prepareFace(face) {
  const tangentAxes = [0, 1, 2].filter((axis) => face.n[axis] === 0);
  const corners = face.corners.map((corner) => {
    const signA = corner[tangentAxes[0]] === 1 ? 1 : -1;
    const signB = corner[tangentAxes[1]] === 1 ? 1 : -1;
    const sideA = face.n.slice();
    const sideB = face.n.slice();
    sideA[tangentAxes[0]] += signA;
    sideB[tangentAxes[1]] += signB;
    const diagonal = [0, 1, 2].map((axis) => (
      face.n[axis] + (axis === tangentAxes[0] ? signA : 0) + (axis === tangentAxes[1] ? signB : 0)
    ));
    return { p: corner, sideA, sideB, diagonal };
  });
  return { normal: face.n, shade: face.shade, corners };
}

const FACES = FACE_SHAPES.map(prepareFace);

/**
 * Build one chunk's interleaved mesh: position (3), normal (3), colour (3), glow (1).
 * Returns an empty Float32Array when no face is visible.
 */
export function buildChunkMesh(world, cx, cy, cz) {
  const vertices = [];
  const originX = cx * CHUNK;
  const originY = cy * CHUNK;
  const originZ = cz * CHUNK;

  for (let y = originY; y < originY + CHUNK; y += 1) {
    for (let z = originZ; z < originZ + CHUNK; z += 1) {
      for (let x = originX; x < originX + CHUNK; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        const [cr, cg, cb] = block.color;
        const glow = block.glow ? 1 : 0;

        for (const face of FACES) {
          const [nx, ny, nz] = face.normal;
          const ax = x + nx;
          const ay = y + ny;
          const az = z + nz;
          // A face only exists where it touches open air.
          if (world.solid(ax, ay, az)) continue;

          const light = world.exposure(ax, ay, az) * face.shade;
          const cornerShade = [0, 0, 0, 0];
          for (let ci = 0; ci < 4; ci += 1) {
            const corner = face.corners[ci];
            const solidA = world.solid(x + corner.sideA[0], y + corner.sideA[1], z + corner.sideA[2]) ? 1 : 0;
            const solidB = world.solid(x + corner.sideB[0], y + corner.sideB[1], z + corner.sideB[2]) ? 1 : 0;
            const solidD = world.solid(x + corner.diagonal[0], y + corner.diagonal[1], z + corner.diagonal[2]) ? 1 : 0;
            // Two closed edges trap the corner outright; otherwise every closed cell costs a step.
            const closed = solidA + solidB + solidD;
            cornerShade[ci] = OCCLUSION[solidA && solidB ? 0 : 3 - closed];
          }

          for (const ci of QUAD_TRIANGLES) {
            const corner = face.corners[ci];
            const shadeFactor = light * cornerShade[ci];
            vertices.push(
              x + corner.p[0], y + corner.p[1], z + corner.p[2],
              nx, ny, nz,
              cr * shadeFactor, cg * shadeFactor, cb * shadeFactor,
              glow,
            );
          }
        }
      }
    }
  }

  return new Float32Array(vertices);
}
