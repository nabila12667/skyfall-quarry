// Turning blocks into triangles: for each chunk, every block face that meets air becomes a quad.
// Face direction, corner occlusion and how enclosed the neighbouring air is all bake into the
// vertex colour, so one cheap shader draws the whole quarry.
import { AIR, BLOCKS, CHUNK } from './config.js';

const AO = [0.42, 0.62, 0.82, 1.0];
const TRIANGLES = [0, 1, 2, 0, 2, 3];

/** The six faces: outward normal, four corners in the block's own cube, and how lit it reads. */
const FACE_DEFS = [
  { n: [1, 0, 0], shade: 0.86, corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [-1, 0, 0], shade: 0.74, corners: [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 1, 0], shade: 1.0, corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] },
  { n: [0, -1, 0], shade: 0.58, corners: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]] },
  { n: [0, 0, 1], shade: 0.8, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], shade: 0.68, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

/** For every corner of every face, the three neighbouring blocks the occlusion test reads. */
const FACES = FACE_DEFS.map((face) => {
  const tangent = [0, 1, 2].filter((axis) => face.n[axis] === 0);
  const corners = face.corners.map((corner) => {
    const s1 = corner[tangent[0]] === 1 ? 1 : -1;
    const s2 = corner[tangent[1]] === 1 ? 1 : -1;
    const side1 = face.n.slice();
    const side2 = face.n.slice();
    side1[tangent[0]] += s1;
    side2[tangent[1]] += s2;
    const diagonal = [0, 1, 2].map((axis) => (
      face.n[axis] + (axis === tangent[0] ? s1 : 0) + (axis === tangent[1] ? s2 : 0)
    ));
    return { p: corner, side1, side2, diagonal };
  });
  return { ...face, corners };
});

/**
 * Build one chunk's interleaved mesh: position (3), normal (3), colour (3), glow (1).
 * Returns an empty Float32Array when no face is visible.
 */
export function buildChunkMesh(world, cx, cy, cz) {
  const data = [];
  const ox = cx * CHUNK;
  const oy = cy * CHUNK;
  const oz = cz * CHUNK;

  for (let y = oy; y < oy + CHUNK; y += 1) {
    for (let z = oz; z < oz + CHUNK; z += 1) {
      for (let x = ox; x < ox + CHUNK; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        const [cr, cg, cb] = block.color;

        for (let fi = 0; fi < FACES.length; fi += 1) {
          const face = FACES[fi];
          const ax = x + face.n[0];
          const ay = y + face.n[1];
          const az = z + face.n[2];
          if (world.solid(ax, ay, az)) continue;

          const light = world.exposure(ax, ay, az) * face.shade;
          const shade = [0, 0, 0, 0];
          for (let ci = 0; ci < 4; ci += 1) {
            const corner = face.corners[ci];
            const a = world.solid(x + corner.side1[0], y + corner.side1[1], z + corner.side1[2]) ? 1 : 0;
            const b = world.solid(x + corner.side2[0], y + corner.side2[1], z + corner.side2[2]) ? 1 : 0;
            const d = world.solid(x + corner.diagonal[0], y + corner.diagonal[1], z + corner.diagonal[2]) ? 1 : 0;
            shade[ci] = AO[a && b ? 0 : 3 - (a + b + d)];
          }

          // two triangles: corners 0,1,2 and 0,2,3
          for (let k = 0; k < 6; k += 1) {
            const ci = TRIANGLES[k];
            const corner = face.corners[ci];
            const f = light * shade[ci];
            data.push(
              x + corner.p[0], y + corner.p[1], z + corner.p[2],
              face.n[0], face.n[1], face.n[2],
              cr * f, cg * f, cb * f,
              block.glow ? 1 : 0,
            );
          }
        }
      }
    }
  }

  return new Float32Array(data);
}
