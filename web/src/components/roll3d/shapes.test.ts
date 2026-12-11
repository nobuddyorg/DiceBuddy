import { describe, expect, it } from 'vitest';

import { polyhedron, SHAPES, SLOTS } from './shapes';
import { centroid, dot, length, normalize, sub } from './vec';

const RADIUS = { d4: 1.12, d6: 0.98, d8: 1.02, d10: 1, d12: 1, d20: 1.04 };
const COUNTS = {
  d4: { vertices: 4, faces: 4, corners: 3 },
  d6: { vertices: 8, faces: 6, corners: 4 },
  d8: { vertices: 6, faces: 8, corners: 3 },
  d10: { vertices: 12, faces: 10, corners: 4 },
  d12: { vertices: 20, faces: 12, corners: 5 },
  d20: { vertices: 12, faces: 20, corners: 3 },
};

describe('the solids', () => {
  for (const shape of SHAPES) {
    const poly = polyhedron(shape);

    it(`${shape}: as many corners and faces as the solid has, reaching ${RADIUS[shape]} from the centre`, () => {
      expect(poly.vertices).toHaveLength(COUNTS[shape].vertices);
      expect(poly.faces).toHaveLength(COUNTS[shape].faces);
      for (const face of poly.faces)
        expect(face.vertices).toHaveLength(COUNTS[shape].corners);
      expect(Math.max(...poly.vertices.map(length))).toBeCloseTo(
        RADIUS[shape],
        12,
      );
      expect(poly.inradius).toBeCloseTo(
        dot(poly.faces[0].centre, poly.faces[0].normal),
        12,
      );
    });

    if (shape !== 'd10')
      it(`${shape}: regular, every corner as far out and every edge as long`, () => {
        for (const v of poly.vertices)
          expect(length(v)).toBeCloseTo(RADIUS[shape], 12);
        const edges = poly.faces.flatMap((face) =>
          face.vertices.map((a, i) =>
            length(
              sub(
                poly.vertices[a],
                poly.vertices[face.vertices[(i + 1) % face.vertices.length]],
              ),
            ),
          ),
        );
        for (const edge of edges) expect(edge).toBeCloseTo(edges[0], 12);
      });

    it(`${shape}: each face flat, its normal pointing out, its label upright towards its first corner${shape === 'd6' ? ' edge' : ''}`, () => {
      for (const face of poly.faces) {
        const points = face.vertices.map((i) => poly.vertices[i]);
        expect(dot(face.normal, face.centre)).toBeGreaterThan(0);
        for (const p of points)
          expect(dot(face.normal, sub(p, face.centre))).toBeCloseTo(0, 12);
        const towards =
          shape === 'd6' ? centroid([points[0], points[1]]) : points[0];
        const up = normalize(sub(towards, face.centre));
        for (let i = 0; i < 3; i++) expect(face.up[i]).toBeCloseTo(up[i], 12);
      }
    });

    if (shape === 'd4')
      it('d4: labels on the corners, none on the faces', () => {
        expect(poly.faces.map((face) => face.slot)).toEqual([-1, -1, -1, -1]);
        expect(poly.vertexSlots).toEqual([0, 1, 2, 3]);
      });
    else
      it(`${shape}: a label per face, opposite ones adding up to ${SLOTS[shape] - 1}`, () => {
        expect(poly.vertexSlots).toBeUndefined();
        expect(
          poly.faces.map((face) => face.slot).toSorted((a, b) => a - b),
        ).toEqual(Array.from({ length: SLOTS[shape] }, (_, i) => i));
        for (const face of poly.faces) {
          const opposite = poly.faces.find(
            (other) => dot(other.normal, face.normal) < -0.999,
          )!;
          expect(face.slot + opposite.slot).toBe(SLOTS[shape] - 1);
        }
      });

    it(`${shape}: built once`, () => {
      expect(polyhedron(shape)).toBe(poly);
    });
  }
});
