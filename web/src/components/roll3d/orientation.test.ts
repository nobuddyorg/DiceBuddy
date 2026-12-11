import { describe, expect, it } from 'vitest';

import { standardDie } from '@/engine/dice';

import { lowestExtent, restingQuaternion, topSlot } from './orientation';
import { planThrow, percentileValue, TENS_LABELS, UNITS_LABELS } from './plan';
import { faceOutline, labelRoom, polyhedron, SHAPES, SLOTS } from './shapes';
import { dot, rotate } from './vec';

const YAWS = [0, 0.3, -0.45, Math.PI / 2, 2.5];

describe('the resting orientation', () => {
  for (const shape of SHAPES) {
    const poly = polyhedron(shape);

    it(`turns every ${shape} label to the top, at every yaw`, () => {
      for (let slot = 0; slot < SLOTS[shape]; slot++) {
        for (const yaw of YAWS) {
          const q = restingQuaternion(poly, slot, yaw);
          expect({ slot, yaw, top: topSlot(poly, q) }).toEqual({
            slot,
            yaw,
            top: slot,
          });
          // Lying flat on a face: the lowest point is exactly the face's distance from the centre.
          expect(lowestExtent(poly.vertices, q)).toBeCloseTo(poly.inradius, 9);
        }
      }
    });

    if (shape === 'd4') {
      it('points the d4 corner that is read straight up, a face towards the viewer', () => {
        for (let slot = 0; slot < 4; slot++) {
          const q = restingQuaternion(poly, slot, 0);
          const corner = rotate(
            q,
            poly.vertices[poly.vertexSlots!.indexOf(slot)],
          );
          expect(corner[0]).toBeCloseTo(0, 9);
          expect(corner[2]).toBeCloseTo(0, 9);
          expect(corner[1]).toBeGreaterThan(0);
          const facing = poly.faces.map((face) => rotate(q, face.normal)[2]);
          expect(Math.max(...facing)).toBeGreaterThan(0.9);
        }
      });
    } else {
      it(`lays the ${shape} label flat on top and upright for the viewer`, () => {
        for (const face of poly.faces) {
          const q = restingQuaternion(poly, face.slot, 0);
          const normal = rotate(q, face.normal);
          expect(normal[1]).toBeCloseTo(1, 9);
          // The label's top points away from the viewer (−z), so it reads upright from the front.
          const up = rotate(q, face.up);
          expect(up[2]).toBeCloseTo(-1, 9);
        }
      });
    }
  }

  it('rejects a slot the shape does not have', () => {
    expect(() => restingQuaternion(polyhedron('d6'), 6)).toThrow(RangeError);
    expect(() => restingQuaternion(polyhedron('d4'), 4)).toThrow(RangeError);
    expect(() => restingQuaternion(polyhedron('d6'), 6)).toThrow(
      'no face 6 on a d6',
    );
    expect(() => restingQuaternion(polyhedron('d4'), 4)).toThrow(
      'no corner 4 on a d4',
    );
  });

  it('turns the label’s top to the left as the yaw grows', () => {
    const poly = polyhedron('d12');
    const face = poly.faces[3];
    for (const yaw of YAWS) {
      const up = rotate(restingQuaternion(poly, face.slot, yaw), face.up);
      expect(up[0]).toBeCloseTo(-Math.sin(yaw), 9);
      expect(up[1]).toBeCloseTo(0, 9);
      expect(up[2]).toBeCloseTo(-Math.cos(yaw), 9);
    }
  });

  it('reads the first of two faces or corners that are exactly level', () => {
    const identity = [0, 0, 0, 1] as const;
    // Unturned, corners 0 and 2 of the d4 are equally high, as are the d8's faces 0, 1, 2 and 5.
    expect(topSlot(polyhedron('d4'), identity)).toBe(0);
    expect(topSlot(polyhedron('d8'), identity)).toBe(0);
  });
});

describe('every value of every standard die lands showing that value', () => {
  for (const sides of [4, 6, 8, 10, 12, 20, 100]) {
    it(`d${sides}`, () => {
      const die = standardDie(sides);
      for (let value = 1; value <= sides; value++) {
        const plan = planThrow({ entries: [{ die, count: 1 }] }, [
          { dieId: die.id, faceIndex: value - 1, face: value },
        ])!;
        const shown = plan.bodies.map((body) => {
          const poly = polyhedron(body.shape);
          for (const yaw of YAWS) {
            const q = restingQuaternion(poly, body.slot!, yaw);
            expect(topSlot(poly, q)).toBe(body.slot);
          }
          return body.labels[
            topSlot(poly, restingQuaternion(poly, body.slot!, 0.2))
          ];
        });
        if (sides === 100) {
          expect(
            percentileValue(
              TENS_LABELS.indexOf(shown[0]),
              UNITS_LABELS.indexOf(shown[1]),
            ),
          ).toBe(value);
        } else {
          expect(shown).toEqual([String(value)]);
        }
      }
    });
  }

  it('custom dice show the face rolled, on whichever copy of it', () => {
    const faces = [1, 1, 2, 3];
    const die = { id: 'custom:[1,1,2,3]', faces };
    const three = { id: 'custom:[★,☐,☐]', faces: ['★', '☐', '☐'] };
    for (let faceIndex = 0; faceIndex < faces.length; faceIndex++) {
      for (const r of [0, 0.5, 0.99]) {
        const plan = planThrow(
          {
            entries: [
              { die, count: 1 },
              { die: three, count: 1 },
            ],
          },
          [
            { dieId: die.id, faceIndex, face: faces[faceIndex] },
            {
              dieId: three.id,
              faceIndex: faceIndex % 3,
              face: three.faces[faceIndex % 3],
            },
          ],
          { random: () => r },
        )!;
        const [first, second] = plan.bodies.map((body) => {
          const poly = polyhedron(body.shape);
          return body.labels[
            topSlot(poly, restingQuaternion(poly, body.slot!))
          ];
        });
        expect(first).toBe(String(faces[faceIndex]));
        expect(second).toBe(three.faces[faceIndex % 3]);
      }
    }
  });
});

describe('the shapes', () => {
  for (const shape of SHAPES) {
    const poly = polyhedron(shape);
    it(`${shape} is a closed convex solid with flat faces wound outwards`, () => {
      for (const face of poly.faces) {
        expect(dot(face.normal, face.centre)).toBeGreaterThan(0);
        for (const index of face.vertices)
          expect(dot(poly.vertices[index], face.normal)).toBeCloseTo(
            poly.inradius,
            9,
          );
        expect(dot(face.up, face.normal)).toBeCloseTo(0, 9);
      }
      // Euler: V − E + F = 2.
      const edges =
        poly.faces.reduce((sum, face) => sum + face.vertices.length, 0) / 2;
      expect(poly.vertices.length - edges + poly.faces.length).toBe(2);
    });

    if (shape !== 'd4') {
      it(`${shape} carries each label once, opposite faces adding up as on real dice`, () => {
        const slots = poly.faces.map((face) => face.slot).sort((a, b) => a - b);
        expect(slots).toEqual(
          Array.from({ length: SLOTS[shape] }, (_, i) => i),
        );
        for (const face of poly.faces) {
          const opposite = poly.faces.find(
            (other) => dot(other.normal, face.normal) < -0.999,
          )!;
          expect(face.slot + opposite.slot).toBe(SLOTS[shape] - 1);
        }
      });
    }
  }
});

describe('the face outlines the labels are painted into', () => {
  it('fit the unit circle, with room for a label around the centre', () => {
    for (const shape of SHAPES) {
      const poly = polyhedron(shape);
      for (const face of poly.faces) {
        const outline = faceOutline(poly, face);
        expect(
          Math.max(...outline.map(([x, y]) => Math.hypot(x, y))),
        ).toBeCloseTo(1, 9);
        const room = labelRoom(outline);
        expect(room).toBeGreaterThan(0.3);
        expect(room).toBeLessThanOrEqual(1);
      }
    }
    // A square's inscribed circle is 1/√2 of its circumscribed one; a triangle's, a half.
    const cube = polyhedron('d6');
    expect(labelRoom(faceOutline(cube, cube.faces[0]))).toBeCloseTo(
      Math.SQRT1_2,
      9,
    );
    const d20 = polyhedron('d20');
    expect(labelRoom(faceOutline(d20, d20.faces[0]))).toBeCloseTo(0.5, 9);
  });

  it('point the label top where the face says up', () => {
    const cube = polyhedron('d6');
    const outline = faceOutline(cube, cube.faces[0]);
    // The first edge is the top one: both its corners above the centre, symmetric about it.
    expect(outline[0][1]).toBeCloseTo(outline[1][1], 9);
    expect(outline[0][1]).toBeGreaterThan(0);
    expect(outline[0][0]).toBeCloseTo(-outline[1][0], 9);
  });
});
