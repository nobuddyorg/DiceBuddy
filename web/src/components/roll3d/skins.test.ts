import { describe, expect, it } from 'vitest';

import { DICE_SKINS, DICE_TABLES } from '@/storage/schema';

import { atlasLayout, cellUv, roundedMesh } from './mesh';
import { polyhedron, SHAPES } from './shapes';
import {
  contrast,
  prepareLook,
  registerDiceSkin,
  registerSurface,
  skinLook,
  skinMaterial,
  surfaceFactory,
  tableLook,
  tensLook,
  tinted,
} from './skins';
import { dot, normalize } from './vec';

const THEMES = ['light', 'dark'] as const;

describe('the skins', () => {
  it('keep every label legible: ink against body at least 4.5 : 1 (glass on its page)', () => {
    for (const theme of THEMES)
      for (const skin of DICE_SKINS) {
        for (const look of [skinLook(skin, theme), tensLook(skin, theme)]) {
          // Clear glass shows what is behind it: the ink is set against the page, not the tint.
          const behind =
            look.transmission > 0
              ? theme === 'light'
                ? '#fafafa'
                : '#09090b'
              : look.body;
          expect({
            skin,
            theme,
            ok: contrast(look.ink, behind) >= 4.5,
          }).toEqual({
            skin,
            theme,
            ok: true,
          });
        }
      }
  });

  it('auto follows the theme', () => {
    expect(skinLook('auto', 'light').finish).toBe('ivory');
    expect(skinLook('auto', 'dark').finish).toBe('graphite');
  });

  it('give the tens die a look of its own', () => {
    for (const theme of THEMES)
      for (const skin of DICE_SKINS)
        expect(tensLook(skin, theme).body).not.toBe(skinLook(skin, theme).body);
  });

  it('dress a named die in its colour, with ink to match', () => {
    const red = tinted(skinLook('ivory', 'light'), '#b91c1c');
    expect(red.body).toBe('#b91c1c');
    expect(red.ink).toBe('#ffffff');
    const yellow = tinted(skinLook('graphite', 'dark'), '#facc15');
    expect(yellow.ink).toBe('#141417');
    expect(tinted(skinLook('glass', 'dark'), '#22c55e').ink).toBe(
      skinLook('glass', 'dark').ink,
    );
    expect(tinted(skinLook('ivory', 'light'), 'red')).toEqual(
      skinLook('ivory', 'light'),
    );
  });

  it('have a surface for every table choice; bare means shadows only', () => {
    for (const theme of THEMES)
      for (const table of DICE_TABLES)
        expect(tableLook(table, theme).surface).toBe(table);
    expect(tableLook('none', 'dark').colour).toBeUndefined();
    expect(tableLook('mat', 'light').colour).toBeDefined();
  });
});

describe('the registry', () => {
  it('takes new skins and surfaces, also ones that load in their own chunk', async () => {
    const material = () => ({}) as never;
    registerDiceSkin('test-forge', async () => ({
      id: 'test-forge',
      look: (theme) => ({ ...skinLook('metal', theme), finish: 'test-forge' }),
      material,
    }));
    const create = () => ({}) as never;
    registerSurface('test-stone', {
      id: 'test-stone',
      look: (theme) => ({
        ...tableLook('slate', theme),
        surface: 'test-stone',
      }),
      create,
    });
    // Until it has loaded, a lazy skin falls back to auto.
    expect(skinLook('test-forge', 'dark').finish).toBe('graphite');
    await prepareLook('test-forge', 'test-stone');
    expect(skinLook('test-forge', 'dark').finish).toBe('test-forge');
    expect(skinMaterial('test-forge')).toBe(material);
    expect(surfaceFactory('test-stone')).toBe(create);
    expect(tableLook('test-stone', 'light').surface).toBe('test-stone');
    expect(skinMaterial('ivory')).toBeUndefined();
    expect(tableLook('unknown', 'light').surface).toBe('none');
  });
});

describe('the rounded meshes', () => {
  for (const shape of SHAPES) {
    it(`${shape}: closed triangles facing out, UVs inside the atlas`, () => {
      const poly = polyhedron(shape);
      const mesh = roundedMesh(poly);
      expect(mesh.positions.length % 9).toBe(0);
      expect(mesh.normals.length).toBe(mesh.positions.length);
      expect(mesh.uvs.length / 2).toBe(mesh.positions.length / 3);
      for (const uv of mesh.uvs) {
        expect(uv).toBeGreaterThanOrEqual(0);
        expect(uv).toBeLessThanOrEqual(1);
      }
      for (let i = 0; i < mesh.positions.length; i += 9) {
        const a = [
          mesh.positions[i],
          mesh.positions[i + 1],
          mesh.positions[i + 2],
        ] as const;
        const n = [
          mesh.normals[i],
          mesh.normals[i + 1],
          mesh.normals[i + 2],
        ] as const;
        // Each vertex normal leans outwards.
        expect(dot(normalize(a), n)).toBeGreaterThan(0);
      }
      // The rounding never reaches below the face a die rests on.
      for (const point of mesh.hull)
        for (const face of poly.faces)
          expect(dot(point, face.normal)).toBeLessThanOrEqual(
            poly.inradius + 1e-9,
          );
    });
  }

  it('lay the atlas out with a spare cell', () => {
    expect(atlasLayout(20)).toEqual({ columns: 5, rows: 5, cells: 21 });
    expect(atlasLayout(6)).toEqual({ columns: 3, rows: 3, cells: 7 });
    expect(cellUv(atlasLayout(6), 0, 0, 0)).toEqual([1 / 6, 1 - 1 / 6]);
  });
});
