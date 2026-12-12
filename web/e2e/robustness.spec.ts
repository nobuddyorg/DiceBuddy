import { enableFeature, expect, FEATURES, ROUTES, test } from './fixture';

/**
 * Every query parameter a page reads, each with something it cannot use: numbers out of range or out of form, broken
 * escapes, a pool far past the limits, markup, prototype keys and a long shared text; and a hash that is no valid
 * escape. Links come from anywhere, so none of it may break a page.
 */
const HOSTILE_QUERY = [
  `dice=${'9'.repeat(300)}d${'9'.repeat(300)}`,
  'roll=1',
  'vs=%3A%3A%5B%5B%5B',
  'tries=d0',
  'n=-1',
  'k=1e999',
  'goal=%00',
  'reach=%7D%7B',
  'chance=1e400',
  'atLeast=99999999999999999999',
  'count=-5',
  'showing=equals%3A%F0%9F',
  'theme=%3Cscript%3Ealert(1)%3C%2Fscript%3E',
  'palette=__proto__',
  'accent=constructor',
  'layout=%27%22',
  'hidden=%E2%80%AE',
  `text=${encodeURIComponent('d6 '.repeat(2_000))}`,
  'title=%ED%A0%80',
].join('&');
const HOSTILE_HASH = '#%E0%A4%A';

test.describe('a link with nothing a page can use', () => {
  for (const route of ROUTES)
    test(`leaves /${route} working`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await enableFeature(page, FEATURES);
      await page.goto(`${route}?${HOSTILE_QUERY}${HOSTILE_HASH}`);
      await expect(page.locator('main')).toBeVisible();
      await expect(page.locator('body')).not.toContainText(
        /Application error|client-side exception/,
      );
      // Anything the page does with the link, it does once the app is ready: give it that moment.
      await page.waitForLoadState('networkidle');
      expect(errors).toEqual([]);
    });
});

/** A name without a place to break, a family emoji, and Arabic, which runs right to left. */
const LONG = `${'W'.repeat(120)} 👨‍👩‍👧‍👦 ${'ق'.repeat(60)}`;

test('long names, emoji and right-to-left text keep every page within the screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await enableFeature(page, FEATURES);
  const data = {
    app: 'DiceBuddy',
    schemaVersion: 3,
    exportedAt: Date.UTC(2026, 10, 2),
    settings: { currentSessionId: 'long', lastPool: '2d6' },
    pools: [{ id: 'pool', name: LONG, notation: '2d6', createdAt: 1 }],
    sessions: [
      {
        id: 'long',
        name: LONG,
        createdAt: Date.UTC(2026, 10, 1),
        kind: 'play',
        passAndPlay: true,
      },
    ],
    rolls: [
      {
        id: 'r1',
        sessionId: 'long',
        time: Date.UTC(2026, 10, 1, 18),
        pool: {
          entries: [{ die: { id: 'd6', faces: [1, 2, 3, 4, 5, 6] }, count: 2 }],
        },
        dice: [
          { dieId: 'd6', faceIndex: 2, face: 3 },
          { dieId: 'd6', faceIndex: 4, face: 5 },
        ],
        total: 8,
        source: 'digital',
        hidden: false,
        playerId: 'p1',
      },
    ],
    dice: [
      {
        id: 'named:long',
        name: LONG,
        colour: '#0072b2',
        faces: [1, 2, 3, 4, 5, 6],
        createdAt: 1,
        jailed: false,
        material: LONG,
        origin: LONG,
      },
    ],
    players: [
      {
        id: 'p1',
        sessionId: 'long',
        name: LONG,
        colour: '#d55e00',
        order: 0,
      },
    ],
    skins: [],
    sets: [],
  };
  await page.goto('settings/');
  await page.getByTestId('import-file').setInputFiles({
    name: 'long.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(page.getByTestId('data-status')).toContainText('1 roll');

  const wider: string[] = [];
  for (const route of [
    '',
    'session/',
    'dice/',
    'calculator/',
    'stats/',
    'trophies/',
    'table/',
  ]) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    const excess = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    if (excess > 0)
      wider.push(`/${route} is ${excess}px wider than the screen`);
  }
  expect(wider).toEqual([]);
  // The name is there, not dropped to make it fit.
  await page.goto('session/');
  await expect(page.getByTestId('session-name')).toHaveValue(LONG);
});

test('a long history of many sessions and thousands of rolls keeps every page working', async ({
  page,
}) => {
  test.slow();
  await enableFeature(page, FEATURES);
  const d6 = { id: 'd6', faces: [1, 2, 3, 4, 5, 6] };
  const sessions = Array.from({ length: 60 }, (_, index) => ({
    id: `s${index}`,
    name: `Evening ${index + 1}`,
    createdAt: Date.UTC(2026, 0, 1) + index * 86_400_000,
    kind: 'play',
    passAndPlay: false,
  }));
  // 6,000 rolls of 3d6: 100 in each session, the last session current.
  const rolls = Array.from({ length: 6_000 }, (_, index) => {
    const faces = [1, 2, 3].map((die) => ((index * 7 + die * 3) % 6) + 1);
    return {
      id: `r${index}`,
      sessionId: `s${index % 60}`,
      time: Date.UTC(2026, 0, 1) + index * 60_000,
      pool: { entries: [{ die: d6, count: 3 }] },
      dice: faces.map((face) => ({ dieId: 'd6', faceIndex: face - 1, face })),
      total: faces.reduce((sum, face) => sum + face, 0),
      source: 'digital',
      hidden: false,
    };
  });
  const data = {
    app: 'DiceBuddy',
    schemaVersion: 3,
    exportedAt: Date.UTC(2026, 10, 2),
    settings: { currentSessionId: 's59' },
    pools: [],
    sessions,
    rolls,
    dice: [],
    players: [],
    skins: [],
    sets: [],
  };
  await page.goto('settings/');
  await page.getByTestId('import-file').setInputFiles({
    name: 'history.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(page.getByTestId('data-status')).toContainText('6,000 rolls', {
    timeout: 20_000,
  });
  // Each page must get ready within the test's time: work that grows with the square of the history would not.
  for (const route of ['', 'session/', 'stats/', 'trophies/', 'calculator/'])
    await page.goto(route);
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
  await page.goto('session/');
  // The current session's hundred, and the one just rolled.
  await expect(page.getByTestId('log-entry')).toHaveCount(101);
});
