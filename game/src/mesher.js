// mesher.js — bake one cubic tile of blocks into an interleaved vertex buffer.
//
// A face exists only where a block has open air beside it. Its four corners each carry a small
// ambient test: the two cells beyond the face's edges and the cell diagonally behind the corner.
// Two filled edges make a crease and go dark; otherwise every filled neighbour costs a step of
// brightness. Colour, face shade and pocket light are multiplied into the vertex, so the world
// shader needs no lights at all.

import { AIR, MATERIALS } from './tuning.js';

/** Brightness for a corner, indexed by how enclosed it is (0 = most enclosed). */
const CORNER_LEVELS = [0.42, 0.62, 0.82, 1.0];
/** Two triangles over a quad's four corners. */
const WINDING = [0, 1, 2, 0, 2, 3];

/**
 * The six cube faces: outward normal, a directional shade, and the four corners in the order the
 * winding above expects.
 */
const FACE_TEMPLATE = [
  { normal: [1, 0, 0], shade: 0.86, corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] },
  { normal: [-1, 0, 0], shade: 0.74, corners: [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]] },
  { normal: [0, 1, 0], shade: 1.0, corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] },
  { normal: [0, -1, 0], shade: 0.58, corners: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]] },
  { normal: [0, 0, 1], shade: 0.8, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { normal: [0, 0, -1], shade: 0.68, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

/**
 * For a corner of a face, the three cells whose solidity decides its shade: just outside each of
 * the face's two in-plane edges, and the diagonal cell behind the corner. The diagonal is the sum
 * of the two edge offsets minus the face normal.
 */
function cornerTests(normal, corner) {
  const tangents = [0, 1, 2].filter((axis) => normal[axis] === 0);
  const edgeA = normal.slice();
  const edgeB = normal.slice();
  edgeA[tangents[0]] += corner[tangents[0]] === 1 ? 1 : -1;
  edgeB[tangents[1]] += corner[tangents[1]] === 1 ? 1 : -1;
  return {
    edgeA,
    edgeB,
    diagonal: [
      edgeA[0] + edgeB[0] - normal[0],
      edgeA[1] + edgeB[1] - normal[1],
      edgeA[2] + edgeB[2] - normal[2],
    ],
  };
}

/** Bake the whole face table once, at load, instead of deriving offsets per block. */
const FACES = FACE_TEMPLATE.map((face) => ({
  nx: face.normal[0],
  ny: face.normal[1],
  nz: face.normal[2],
  shade: face.shade,
  corners: face.corners.map((position) => ({
    position,
    tests: cornerTests(face.normal, position),
  })),
}));

/** Floats per vertex: position, normal, tint and the glow flag. */
export const STRIDE = 10;

/**
 * Mesh the tile whose lowest corner is at (tileX, tileY, tileZ) in tile units. The result is
 * ready for gl.bufferData: empty when the tile is all air or entirely buried.
 */
export function meshTile(volume, tileX, tileY, tileZ) {
  const size = volume.tile;
  const startX = tileX * size;
  const startY = tileY * size;
  const startZ = tileZ * size;
  const data = [];

  for (let y = startY; y < startY + size; y += 1) {
    for (let z = startZ; z < startZ + size; z += 1) {
      for (let x = startX; x < startX + size; x += 1) {
        const id = volume.at(x, y, z);
        if (id === AIR) continue;

        const material = MATERIALS[id];
        const [red, green, blue] = material.rgb;
        const glow = material.luminous ? 1 : 0;

        for (const face of FACES) {
          const openX = x + face.nx;
          const openY = y + face.ny;
          const openZ = z + face.nz;
          if (volume.solid(openX, openY, openZ)) continue;

          const exposure = volume.light(openX, openY, openZ) * face.shade;

          const cornerShade = [0, 0, 0, 0];
          for (let index = 0; index < 4; index += 1) {
            const { edgeA, edgeB, diagonal } = face.corners[index].tests;
            const sideA = volume.solid(x + edgeA[0], y + edgeA[1], z + edgeA[2]) ? 1 : 0;
            const sideB = volume.solid(x + edgeB[0], y + edgeB[1], z + edgeB[2]) ? 1 : 0;
            const behind = volume.solid(x + diagonal[0], y + diagonal[1], z + diagonal[2]) ? 1 : 0;
            const enclosed = sideA + sideB + behind;
            cornerShade[index] = CORNER_LEVELS[sideA && sideB ? 0 : 3 - enclosed];
          }

          for (const index of WINDING) {
            const { position } = face.corners[index];
            const lit = exposure * cornerShade[index];
            data.push(
              x + position[0], y + position[1], z + position[2],
              face.nx, face.ny, face.nz,
              red * lit, green * lit, blue * lit,
              glow,
            );
          }
        }
      }
    }
  }

  return new Float32Array(data);
}
