// quads.js — turn one cubic tile of blocks into a single interleaved vertex buffer.
//
// A face is emitted only where a block touches open air. Each corner carries three extra tests:
// the two cells along the face's edges and the one on the diagonal behind the corner. Whenever
// both edges are filled the corner is dark; otherwise each filled neighbour costs one step of
// brightness. The vertex colour is the block's own colour tinted by face direction, how enclosed
// the neighbouring air is, and that per-corner test, so one flat shader can light the whole world.
import { BLOCKS, KIND } from './palette.js';

/** Corner brightness, indexed by how many of the three neighbour tests came back solid. */
const CORNER_LIGHT = [0.42, 0.62, 0.82, 1.0];
/** Corner order that fills a quad with two triangles. */
const TRIANGLE_ORDER = [0, 1, 2, 0, 2, 3];

/**
 * The six faces of a cube: outward normal, a shade for the direction, and the four unit-cube
 * corners in winding order.
 */
const FACE_TABLE = [
  { normal: [1, 0, 0], shade: 0.86, corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] },
  { normal: [-1, 0, 0], shade: 0.74, corners: [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]] },
  { normal: [0, 1, 0], shade: 1.0, corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] },
  { normal: [0, -1, 0], shade: 0.58, corners: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]] },
  { normal: [0, 0, 1], shade: 0.8, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { normal: [0, 0, -1], shade: 0.68, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

/**
 * For one corner of one face, the three neighbouring cells that decide its light: the cell just
 * outside each of the two edges, and the one diagonally behind the corner.
 */
function cornerNeighbours(normal, corner) {
  const tangents = [0, 1, 2].filter((axis) => normal[axis] === 0);
  const alongA = normal.slice();
  const alongB = normal.slice();
  alongA[tangents[0]] += corner[tangents[0]] === 1 ? 1 : -1;
  alongB[tangents[1]] += corner[tangents[1]] === 1 ? 1 : -1;
  const diagonal = [
    alongA[0] + alongB[0] - normal[0],
    alongA[1] + alongB[1] - normal[1],
    alongA[2] + alongB[2] - normal[2],
  ];
  return { alongA, alongB, diagonal };
}

/** Bake the neighbour offsets once, at load, instead of once per block. */
const FACES = FACE_TABLE.map((face) => ({
  normal: face.normal,
  nx: face.normal[0],
  ny: face.normal[1],
  nz: face.normal[2],
  shade: face.shade,
  corners: face.corners.map((position) => ({
    position,
    neighbours: cornerNeighbours(face.normal, position),
  })),
}));

/** Floats written per vertex: position, normal, colour, glow. */
export const VERTEX_FLOATS = 10;

/**
 * Mesh the tile whose lowest corner is at (tileX, tileY, tileZ) in tile units. The result is
 * ready for gl.bufferData: an empty array when the tile is all air or entirely buried.
 */
export function buildTileMesh(grid, tileX, tileY, tileZ) {
  const size = grid.tile;
  const originX = tileX * size;
  const originY = tileY * size;
  const originZ = tileZ * size;
  const vertices = [];

  for (let y = originY; y < originY + size; y += 1) {
    for (let z = originZ; z < originZ + size; z += 1) {
      for (let x = originX; x < originX + size; x += 1) {
        const id = grid.at(x, y, z);
        if (id === KIND.air) continue;

        const block = BLOCKS[id];
        const [red, green, blue] = block.rgb;
        const glow = block.glows ? 1 : 0;

        for (const face of FACES) {
          const airX = x + face.nx;
          const airY = y + face.ny;
          const airZ = z + face.nz;
          if (grid.isSolid(airX, airY, airZ)) continue;

          const daylight = grid.openness(airX, airY, airZ) * face.shade;

          // One brightness per corner, so a wall meeting a floor darkens into the crease.
          const cornerLight = [0, 0, 0, 0];
          for (let index = 0; index < 4; index += 1) {
            const { alongA, alongB, diagonal } = face.corners[index].neighbours;
            const offA = grid.isSolid(x + alongA[0], y + alongA[1], z + alongA[2]) ? 1 : 0;
            const offB = grid.isSolid(x + alongB[0], y + alongB[1], z + alongB[2]) ? 1 : 0;
            const offD = grid.isSolid(x + diagonal[0], y + diagonal[1], z + diagonal[2]) ? 1 : 0;
            const closed = offA + offB + offD;
            cornerLight[index] = CORNER_LIGHT[offA && offB ? 0 : 3 - closed];
          }

          for (const index of TRIANGLE_ORDER) {
            const { position } = face.corners[index];
            const light = daylight * cornerLight[index];
            vertices.push(
              x + position[0], y + position[1], z + position[2],
              face.nx, face.ny, face.nz,
              red * light, green * light, blue * light,
              glow,
            );
          }
        }
      }
    }
  }

  return new Float32Array(vertices);
}
