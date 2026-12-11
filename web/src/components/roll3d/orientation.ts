// Which way a die lies when it shows a given label. The roll is decided first (engine/random.ts); this only turns the
// die so that the decided label ends up on top, its text upright for the viewer, who looks from +z down onto the table.

import type { Polyhedron } from './shapes';
import {
  conjugate,
  cross,
  dot,
  fromBasis,
  multiply,
  normalize,
  rotate,
  scale,
  sub,
  type Quat,
  type Vec3,
} from './vec';

const UP: Vec3 = [0, 1, 0];

/** The rotation taking the local pair (`a`, `b`) to the world pair (`A`, `B`); both pairs orthonormal. */
function align(a: Vec3, b: Vec3, A: Vec3, B: Vec3): Quat {
  const local = fromBasis(a, b, cross(a, b));
  const world = fromBasis(A, B, cross(A, B));
  return multiply(world, conjugate(local));
}

/**
 * The resting orientation that shows `slot` on top. `yaw` (radians) turns the die about the vertical; at 0 the label's
 * top points away from the viewer, so it reads upright. A d4 is read at its top corner, so that corner points up and
 * one face looks at the viewer.
 */
export function restingQuaternion(
  poly: Polyhedron,
  slot: number,
  yaw = 0,
): Quat {
  if (poly.vertexSlots) {
    const vertex = poly.vertexSlots.indexOf(slot);
    if (vertex < 0)
      throw new RangeError(`no corner ${slot} on a ${poly.shape}`);
    const a = normalize(poly.vertices[vertex]);
    // A face through the top corner: the one opposite the next corner.
    const face = poly.faces.find((f) => !f.vertices.includes((vertex + 1) % 4));
    const n = face!.normal;
    const b = normalize(sub(n, scale(a, dot(n, a))));
    return align(a, b, UP, [Math.sin(yaw), 0, Math.cos(yaw)]);
  }
  const face = poly.faces.find((f) => f.slot === slot);
  if (!face) throw new RangeError(`no face ${slot} on a ${poly.shape}`);
  return align(face.normal, face.up, UP, [-Math.sin(yaw), 0, -Math.cos(yaw)]);
}

/** The label a die turned by `q` shows: the face (on a d4 the corner) that points most nearly up. */
export function topSlot(poly: Polyhedron, q: Quat): number {
  if (poly.vertexSlots) {
    let best = 0;
    poly.vertices.forEach((v, index) => {
      if (rotate(q, v)[1] > rotate(q, poly.vertices[best])[1]) best = index;
    });
    return poly.vertexSlots[best];
  }
  let best = poly.faces[0];
  for (const face of poly.faces)
    if (rotate(q, face.normal)[1] > rotate(q, best.normal)[1]) best = face;
  return best.slot;
}

/** How far below its centre a die turned by `q` reaches: where the table must be for it to touch. */
export function lowestExtent(points: readonly Vec3[], q: Quat): number {
  let lowest = 0;
  for (const point of points) lowest = Math.min(lowest, rotate(q, point)[1]);
  return -lowest;
}
