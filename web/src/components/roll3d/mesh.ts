// A polyhedron as triangles with softly rounded edges: each face shrinks a little towards its centre and the gaps become
// bevels whose normals blend from one face to the next, so light rolls over the edges as over a real die's. Each face
// maps onto its own cell of a texture atlas; the bevels onto the one spare cell, which holds only the body colour.

import type { Polyhedron } from './shapes';
import {
  add,
  centroid,
  cross,
  dot,
  normalize,
  scale,
  sub,
  type Vec3,
} from './vec';

/** How much of its cell a face's outline spans, so filtering never bleeds a neighbour's label in. */
export const CELL_FILL = 0.98;

export interface AtlasLayout {
  readonly columns: number;
  readonly rows: number;
  /** Cells: one per face, then the blank one. */
  readonly cells: number;
}

/** A near-square grid with a cell per face and one to spare. */
export function atlasLayout(faces: number): AtlasLayout {
  const cells = faces + 1;
  const columns = Math.ceil(Math.sqrt(cells));
  return { columns, rows: Math.ceil(cells / columns), cells };
}

/** Where `(x, y)` of a cell (both in -1..1, y up) lies on the atlas as UV (v up, row 0 at the top). */
export function cellUv(
  layout: AtlasLayout,
  cell: number,
  x: number,
  y: number,
): [number, number] {
  const column = cell % layout.columns;
  const row = Math.floor(cell / layout.columns);
  return [
    (column + 0.5 + x * 0.5) / layout.columns,
    1 - (row + 0.5 - y * 0.5) / layout.rows,
  ];
}

export interface MeshData {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  /** Every distinct corner of the rounded solid, for finding its lowest point. */
  readonly hull: readonly Vec3[];
}

/** The rounded solid; `bevel` is how far each face corner moves in, in the die's units. */
export function roundedMesh(poly: Polyhedron, bevel = 0.11): MeshData {
  const layout = atlasLayout(poly.faces.length);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const blank = cellUv(layout, layout.cells - 1, 0, 0);

  // The inset corner of each face at each of its vertices.
  const inset = poly.faces.map((face) =>
    face.vertices.map((index) => {
      const v = poly.vertices[index];
      return add(v, scale(normalize(sub(face.centre, v)), bevel));
    }),
  );
  const hull = inset.flat();

  const push = (
    points: readonly Vec3[],
    pointNormals: readonly Vec3[],
    pointUvs: readonly (readonly [number, number])[],
  ) => {
    // Every triangle faces out: the solid is convex and centred on the origin.
    const facing = dot(
      cross(sub(points[1], points[0]), sub(points[2], points[0])),
      centroid(points),
    );
    // Stryker disable next-line EqualityOperator: facing is never 0 on a convex solid centred on the origin (> 0 is the same); < 0 turns every triangle inward, which the winding test checks
    const order = facing >= 0 ? [0, 1, 2] : [0, 2, 1];
    for (const i of order) {
      positions.push(...points[i]);
      normals.push(...pointNormals[i]);
      uvs.push(...pointUvs[i]);
    }
  };

  // The faces, fanned from their first corner, each on its cell.
  poly.faces.forEach((face, faceIndex) => {
    const corners = inset[faceIndex];
    // The inset corners keep the face's plane mapping (faceOutline), measured from the face's centre.
    const right = cross(face.up, face.normal);
    const radius = Math.max(
      ...face.vertices.map((index) => {
        const p = sub(poly.vertices[index], face.centre);
        return Math.hypot(dot(p, right), dot(p, face.up));
      }),
    );
    const uv = corners.map((corner) => {
      const p = sub(corner, face.centre);
      return cellUv(
        layout,
        faceIndex,
        (dot(p, right) / radius) * CELL_FILL,
        (dot(p, face.up) / radius) * CELL_FILL,
      );
    });
    for (let k = 1; k < corners.length - 1; k++)
      push(
        [corners[0], corners[k], corners[k + 1]],
        [face.normal, face.normal, face.normal],
        [uv[0], uv[k], uv[k + 1]],
      );
  });

  // The edge bevels: a strip between the two faces' inset edges.
  poly.faces.forEach((face, f) => {
    face.vertices.forEach((a, i) => {
      const b = face.vertices[(i + 1) % face.vertices.length];
      const g = poly.faces.findIndex(
        (other, j) =>
          j !== f && other.vertices.includes(a) && other.vertices.includes(b),
      );
      // Each edge once.
      // Stryker disable next-line EqualityOperator: g is never f, the search skips the face itself (<= is the same); >= draws each strip from the other face, the same triangles
      if (g < f) return;
      const other = poly.faces[g];
      const fa = inset[f][i];
      const fb = inset[f][(i + 1) % face.vertices.length];
      const ga = inset[g][other.vertices.indexOf(a)];
      const gb = inset[g][other.vertices.indexOf(b)];
      const uv4 = [blank, blank, blank];
      push([fa, fb, gb], [face.normal, face.normal, other.normal], uv4);
      push([fa, gb, ga], [face.normal, other.normal, other.normal], uv4);
    });
  });

  // The corners: a small polygon where the faces around a vertex meet.
  poly.vertices.forEach((v, index) => {
    const around = poly.faces
      .map((face, f) => ({ face, f }))
      .filter(({ face }) => face.vertices.includes(index));
    const axis = normalize(v);
    const points = around.map(({ face, f }) => ({
      point: inset[f][face.vertices.indexOf(index)],
      normal: face.normal,
    }));
    const e1 = normalize(
      sub(points[0].point, scale(axis, dot(points[0].point, axis))),
    );
    const e2 = cross(axis, e1);
    const angle = (p: Vec3) => Math.atan2(dot(p, e2), dot(p, e1));
    points.sort((p, q) => angle(p.point) - angle(q.point));
    for (let k = 1; k < points.length - 1; k++)
      push(
        [points[0].point, points[k].point, points[k + 1].point],
        [points[0].normal, points[k].normal, points[k + 1].normal],
        [blank, blank, blank],
      );
  });

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    hull,
  };
}
