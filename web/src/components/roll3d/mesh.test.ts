import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { atlasLayout, CELL_FILL, cellUv, roundedMesh } from './mesh';
import { faceOutline, polyhedron, SHAPES } from './shapes';
import { centroid, cross, dot, sub, type Vec3 } from './vec';

/** The mesh's triangles as corner triples. */
function triangles(values: Float32Array, size: number): number[][][] {
  const corners: number[][] = [];
  for (let i = 0; i < values.length; i += size)
    corners.push(Array.from(values.slice(i, i + size)));
  const result: number[][][] = [];
  for (let i = 0; i < corners.length; i += 3)
    result.push(corners.slice(i, i + 3));
  return result;
}

const key = (p: readonly number[]) => p.map((x) => x.toFixed(4)).join(',');

/** Everything the mesh holds, rounded so the digest does not hang on the last bit. */
const digest = (values: Iterable<number>) =>
  createHash('sha256')
    .update(Array.from(values, (x) => x.toPrecision(6)).join(' '))
    .digest('hex')
    .slice(0, 16);

// The meshes as built today: positions, normals and UVs in buffer order, and the hull.
const GOLDEN = {
  d4: 'ca7519d9a937969c',
  d6: 'd517039cf3637bdb',
  d8: 'f0b5f17b32985550',
  d10: '7d9dcfa78f69070e',
  d12: '2b115eca33b202d0',
  d20: '87baef2730c482c1',
};

describe('the atlas cells', () => {
  it('map a cell’s corners: x to the right, y up, rows from the top', () => {
    const layout = atlasLayout(6);
    // Cell 4 is the middle of a 3 × 3 grid.
    const near = (uv: [number, number], expected: [number, number]) => {
      expect(uv[0]).toBeCloseTo(expected[0], 12);
      expect(uv[1]).toBeCloseTo(expected[1], 12);
    };
    near(cellUv(layout, 4, 1, -1), [2 / 3, 1 / 3]);
    near(cellUv(layout, 4, -1, 1), [1 / 3, 2 / 3]);
    near(cellUv(layout, 5, 1, 1), [1, 2 / 3]);
  });
});

describe('the rounded meshes', () => {
  for (const shape of SHAPES) {
    const poly = polyhedron(shape);
    const mesh = roundedMesh(poly);
    const positions = triangles(mesh.positions, 3);
    const normals = triangles(mesh.normals, 3);
    const uvs = triangles(mesh.uvs, 2);

    it(`${shape}: a face fan per face, two triangles per edge and a fan per corner`, () => {
      const edges =
        poly.faces.reduce((sum, face) => sum + face.vertices.length, 0) / 2;
      const fans = poly.faces.reduce(
        (sum, face) => sum + face.vertices.length - 2,
        0,
      );
      const corners = poly.vertices.reduce(
        (sum, _, index) =>
          sum +
          poly.faces.filter((face) => face.vertices.includes(index)).length -
          2,
        0,
      );
      expect(positions).toHaveLength(fans + 2 * edges + corners);
      expect(mesh.hull).toHaveLength(2 * edges);
    });

    it(`${shape}: closed, every triangle wound counter-clockwise from outside`, () => {
      const directed = new Map<string, number>();
      for (const triangle of positions) {
        const [a, b, c] = triangle.map((p): Vec3 => [p[0], p[1], p[2]]);
        const facing = dot(cross(sub(b, a), sub(c, a)), centroid([a, b, c]));
        expect(facing).toBeGreaterThan(0);
        for (const [p, q] of [
          [a, b],
          [b, c],
          [c, a],
        ]) {
          const edge = `${key(p)}>${key(q)}`;
          directed.set(edge, (directed.get(edge) ?? 0) + 1);
        }
      }
      // Each edge is walked once each way: no holes, no overlaps.
      for (const [edge, count] of directed) {
        const [p, q] = edge.split('>');
        expect({ edge, count, back: directed.get(`${q}>${p}`) }).toEqual({
          edge,
          count: 1,
          back: 1,
        });
      }
    });

    it(`${shape}: the faces keep their normals and lie on their own cells, as their outlines do`, () => {
      const layout = atlasLayout(poly.faces.length);
      const blank = cellUv(layout, layout.cells - 1, 0, 0);
      let fan = 0;
      poly.faces.forEach((face, faceIndex) => {
        const outline = faceOutline(poly, face);
        const count = face.vertices.length - 2;
        const cornerUvs = uvs.slice(fan, fan + count).flat();
        const cornerNormals = normals.slice(fan, fan + count).flat();
        fan += count;
        for (const n of cornerNormals)
          for (let i = 0; i < 3; i++)
            expect(n[i]).toBeCloseTo(face.normal[i], 6);
        // The inset outline sits inside the outline, which spans CELL_FILL of the cell.
        const extent = Math.max(
          ...outline.map(([x, y]) => Math.hypot(x, y) * CELL_FILL),
        );
        const centre = cellUv(layout, faceIndex, 0, 0);
        const reach = Math.max(
          ...cornerUvs.map(([u, v]) =>
            Math.hypot(
              (u - centre[0]) * layout.columns * 2,
              (v - centre[1]) * layout.rows * 2,
            ),
          ),
        );
        expect(reach).toBeLessThan(extent);
        expect(reach).toBeGreaterThan(extent * 0.75);
      });
      // Bevels and corners take the blank cell.
      for (const triangle of uvs.slice(fan))
        for (const uv of triangle) {
          expect(uv[0]).toBeCloseTo(blank[0], 6);
          expect(uv[1]).toBeCloseTo(blank[1], 6);
        }
    });

    it(`${shape}: the same mesh as before`, () => {
      expect(
        digest([
          ...mesh.positions,
          ...mesh.normals,
          ...mesh.uvs,
          ...mesh.hull.flat(),
        ]),
      ).toBe(GOLDEN[shape]);
    });
  }
});
