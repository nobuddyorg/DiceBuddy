// The polyhedra the 3D roll draws, as plain data: vertices, faces wound counter-clockwise from outside, which label each
// face carries (its slot) and which way that label is upright. Pure, so the orientation that shows a face is testable.

import {
  centroid,
  cross,
  dot,
  length,
  normalize,
  scale,
  sub,
  type Vec3,
} from './vec';

export const SHAPES = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'] as const;
export type Shape = (typeof SHAPES)[number];

/** How many labels each shape carries: one per face, for the d4 one per vertex (it is read at the top corner). */
export const SLOTS: Readonly<Record<Shape, number>> = {
  d4: 4,
  d6: 6,
  d8: 8,
  d10: 10,
  d12: 12,
  d20: 20,
};

export interface PolyFace {
  /** Vertex indices, counter-clockwise seen from outside. */
  readonly vertices: readonly number[];
  readonly normal: Vec3;
  readonly centre: Vec3;
  /** In the face's plane: the direction the label's top points to. */
  readonly up: Vec3;
  /** The label this face carries; -1 on a d4, whose labels sit at the corners. */
  readonly slot: number;
}

export interface Polyhedron {
  readonly shape: Shape;
  readonly vertices: readonly Vec3[];
  readonly faces: readonly PolyFace[];
  /** d4 only: the label each vertex carries, read when that vertex points up. */
  readonly vertexSlots?: readonly number[];
  /** Distance from the centre to a face: the height of the centre when resting on one. */
  readonly inradius: number;
}

const PHI = (1 + Math.sqrt(5)) / 2;

/** `x` and `-x`, or just 0 (a set holds 0 and -0 once). */
const signs = (x: number) => [...new Set([x, -x])];

/** Every sign combination of `[a, b, c]`, then its two cyclic shifts: the coordinates of the Platonic solids. */
function cyclic(a: number, b: number, c: number): Vec3[] {
  const points: Vec3[] = [];
  for (const x of signs(a))
    for (const y of signs(b))
      for (const z of signs(c)) points.push([x, y, z], [z, x, y], [y, z, x]);
  return points;
}

function unique(points: Vec3[]): Vec3[] {
  const seen = new Set<string>();
  return points.filter((p) => {
    const key = String(p.map((x) => x.toFixed(6)));
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const CUBE = unique(cyclic(1, 1, 1));
const OCTAHEDRON = unique(cyclic(1, 0, 0));
// Oriented as the dual of the dodecahedron below: each one's vertices are the other's face directions.
const ICOSAHEDRON = unique(cyclic(0, PHI, 1));
const DODECAHEDRON = unique(cyclic(1, 1, 1).concat(cyclic(0, 1 / PHI, PHI)));
const TETRAHEDRON: Vec3[] = [
  [1, 1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
];

/** `indices` sorted counter-clockwise around `normal`, seen from outside. */
function wind(
  vertices: readonly Vec3[],
  indices: number[],
  normal: Vec3,
): number[] {
  const centre = centroid(indices.map((index) => vertices[index]));
  const e1 = normalize(sub(vertices[indices[0]], centre));
  const e2 = cross(normal, e1);
  const angle = (index: number) => {
    const d = sub(vertices[index], centre);
    return Math.atan2(dot(d, e2), dot(d, e1));
  };
  return [...indices].sort((a, b) => angle(a) - angle(b));
}

/** The faces of a convex solid given one outward direction per face: the vertices furthest along it. */
function facesAlong(
  vertices: readonly Vec3[],
  normals: readonly Vec3[],
): number[][] {
  return normals.map((n) => {
    const unit = normalize(n);
    const furthest = Math.max(...vertices.map((v) => dot(v, unit)));
    const indices = vertices
      .map((v, index) => [dot(v, unit), index] as const)
      .filter(
        ([distance]) =>
          // Stryker disable next-line EqualityOperator: a tolerance; nothing lies exactly 1e-6 short of the furthest
          distance > furthest - 1e-6,
      )
      .map(([, index]) => index);
    return wind(vertices, indices, unit);
  });
}

/** The pentagonal trapezohedron: two poles and a zig-zag ring of ten; each kite starts at its pole. */
function d10Faces(): { vertices: Vec3[]; faces: number[][] } {
  const ring = 0.12;
  const cos36 = Math.cos(Math.PI / 5);
  // The height that keeps every kite flat: pole, upper vertex, lower vertex and upper vertex in one plane.
  const pole = (ring * (1 + cos36)) / (1 - cos36);
  const vertices: Vec3[] = [
    [0, pole, 0],
    [0, -pole, 0],
  ];
  for (let k = 0; k < 10; k++) {
    const angle = (k * Math.PI) / 5;
    vertices.push([
      Math.cos(angle),
      k % 2 === 0 ? ring : -ring,
      Math.sin(angle),
    ]);
  }
  const r = (k: number) => 2 + (((k % 10) + 10) % 10);
  const faces: number[][] = [];
  for (let j = 0; j < 5; j++) {
    faces.push([0, r(2 * j), r(2 * j + 1), r(2 * j + 2)]);
    faces.push([1, r(2 * j + 1), r(2 * j + 2), r(2 * j + 3)]);
  }
  // Wound counter-clockwise from outside, the pole kept first: the label's top points to it.
  return {
    vertices,
    faces: faces.map((face) => {
      const [a, b, c] = face.map((index) => vertices[index]);
      const outward =
        // Stryker disable next-line EqualityOperator: no kite is edge-on to the centre
        dot(
          cross(sub(b, a), sub(c, a)),
          centroid(face.map((i) => vertices[i])),
        ) > 0;
      return outward ? face : [face[0], ...face.slice(1).reverse()];
    }),
  };
}

/** Labels on opposite faces add up as on real dice: slot i faces slot n-1-i. */
function opposedSlots(normals: readonly Vec3[]): number[] {
  const slots: number[] = normals.map(() => -1);
  let next = 0;
  const n = normals.length;
  normals.forEach((normal, index) => {
    if (slots[index] !== -1) return;
    // Stryker disable next-line EqualityOperator: a tolerance; opposite normals are -1 apart, never exactly -0.999
    const opposite = normals.findIndex((other) => dot(other, normal) < -0.999);
    slots[index] = next;
    slots[opposite] = n - 1 - next;
    next++;
  });
  return slots;
}

function build(
  shape: Shape,
  rawVertices: readonly Vec3[],
  faceIndices: number[][],
  radius: number,
): Polyhedron {
  const furthest = Math.max(...rawVertices.map(length));
  const vertices = rawVertices.map((v) => scale(v, radius / furthest));
  const normals = faceIndices.map((face) => {
    const [a, b, c] = face.map((index) => vertices[index]);
    return normalize(cross(sub(b, a), sub(c, a)));
  });
  const slots = shape === 'd4' ? normals.map(() => -1) : opposedSlots(normals);
  const faces = faceIndices.map((face, index): PolyFace => {
    const points = face.map((i) => vertices[i]);
    const centre = centroid(points);
    // Squares read along an edge; every other face points its label at its first corner (the pole of a d10 kite).
    const towards =
      shape === 'd6' ? centroid([points[0], points[1]]) : points[0];
    return {
      vertices: face,
      normal: normals[index],
      centre,
      up: normalize(sub(towards, centre)),
      slot: slots[index],
    };
  });
  return {
    shape,
    vertices,
    faces,
    vertexSlots: shape === 'd4' ? vertices.map((_, index) => index) : undefined,
    inradius: dot(faces[0].centre, faces[0].normal),
  };
}

function make(shape: Shape): Polyhedron {
  switch (shape) {
    case 'd4':
      return build(
        shape,
        TETRAHEDRON,
        facesAlong(
          TETRAHEDRON,
          TETRAHEDRON.map((v) => scale(v, -1)),
        ),
        1.12,
      );
    case 'd6':
      return build(shape, CUBE, facesAlong(CUBE, OCTAHEDRON), 0.98);
    case 'd8':
      return build(shape, OCTAHEDRON, facesAlong(OCTAHEDRON, CUBE), 1.02);
    case 'd10': {
      const { vertices, faces } = d10Faces();
      return build(shape, vertices, faces, 1.0);
    }
    case 'd12':
      return build(
        shape,
        DODECAHEDRON,
        facesAlong(DODECAHEDRON, ICOSAHEDRON),
        1.0,
      );
    case 'd20':
      return build(
        shape,
        ICOSAHEDRON,
        facesAlong(ICOSAHEDRON, DODECAHEDRON),
        1.04,
      );
  }
}

const cache = new Map<Shape, Polyhedron>();

/** The shape's polyhedron, built once. */
export function polyhedron(shape: Shape): Polyhedron {
  let poly = cache.get(shape);
  if (!poly) {
    poly = make(shape);
    cache.set(shape, poly);
  }
  return poly;
}

/** A face's corners in its own plane, label-up along +y, scaled to fit the unit circle: how it maps onto its texture cell. */
export function faceOutline(
  poly: Polyhedron,
  face: PolyFace,
): [number, number][] {
  const right = cross(face.up, face.normal);
  const points = face.vertices.map((index) =>
    sub(poly.vertices[index], face.centre),
  );
  const radius = Math.max(...points.map(length));
  return points.map((p) => [dot(p, right) / radius, dot(p, face.up) / radius]);
}

/** The largest circle around the label's centre inside the outline, as a share of the unit circle: how big a label fits. */
export function labelRoom(outline: readonly [number, number][]): number {
  let room = 1;
  outline.forEach(([x1, y1], index) => {
    const [x2, y2] = outline[(index + 1) % outline.length];
    const edge = Math.hypot(x2 - x1, y2 - y1);
    // Distance from the origin to the edge's line.
    room = Math.min(room, Math.abs(x1 * y2 - x2 * y1) / edge);
  });
  return room;
}
