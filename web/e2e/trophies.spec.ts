import { enableFeature, expect, test } from './fixture';

const d = (sides: number) => ({
  id: `d${sides}`,
  faces: Array.from({ length: sides }, (_, index) => index + 1),
});

let counter = 0;
/** A stored roll as an export holds it: the pool with its dice, each die's face, and the total. */
function roll(
  sessionId: string,
  sides: number,
  faces: number[],
  options: { hidden?: boolean; playerId?: string; id?: string } = {},
) {
  counter++;
  return {
    id: options.id ?? `roll-${counter}`,
    sessionId,
    time: Date.UTC(2026, 10, 1, 18, 0, counter),
    pool: { entries: [{ die: d(sides), count: faces.length }] },
    dice: faces.map((face) => ({
      dieId: `d${sides}`,
      faceIndex: face - 1,
      face,
    })),
    total: faces.reduce((sum, face) => sum + face, 0),
    source: 'digital',
    hidden: options.hidden ?? false,
    ...(options.playerId ? { playerId: options.playerId } : {}),
  };
}

const session = (id: string, name: string, kind = 'play') => ({
  id,
  name,
  createdAt: Date.UTC(2026, 10, 1),
  kind,
  passAndPlay: false,
  ...(kind === 'bench' ? { benchDieId: 'd100' } : {}),
});

/**
 * Three sixes on 3d6 for Al (1 in 216), the same rolled hidden (a secret, so no moment), eight rolls in a row above
 * the average on 1d20 (a run that long among nine rolls: 3 in 512, 1 in 171), and double hundreds on the test bench
 * (about the die, not luck).
 */
function cabinetExport() {
  return {
    app: 'DiceBuddy',
    schemaVersion: 1,
    exportedAt: Date.UTC(2026, 10, 2),
    settings: {},
    pools: [],
    sessions: [
      session('game', 'Game night'),
      session('streaky', 'Streaky'),
      session('bench', 'Bench', 'bench'),
    ],
    rolls: [
      roll('game', 6, [6, 6, 6], { playerId: 'al', id: 'sixes' }),
      roll('game', 6, [6, 6, 6], { hidden: true }),
      roll('game', 6, [3, 4, 2]),
      roll('streaky', 20, [10]),
      ...[12, 15, 11, 18, 13, 12, 14, 16].map((face) =>
        roll('streaky', 20, [face]),
      ),
      roll('bench', 100, [100, 100]),
    ],
    dice: [],
    players: [
      { id: 'al', sessionId: 'game', name: 'Al', colour: '#0072b2', order: 0 },
    ],
  };
}

async function importCabinet(page: import('@playwright/test').Page) {
  await page.goto('settings/');
  await page.getByTestId('import-file').setInputFiles({
    name: 'cabinet.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(cabinetExport())),
  });
  await expect(page.getByTestId('data-status')).toContainText('13 rolls');
}

test.describe('trophy cabinet', () => {
  test('is off until switched on, then linked from the Session page', async ({
    page,
  }) => {
    await page.goto('session/');
    await expect(page.getByTestId('trophies-link')).toHaveCount(0);
    await page.goto('trophies/');
    await expect(page.getByTestId('feature-off')).toBeVisible();

    await enableFeature(page, 'trophies');
    await page.goto('session/');
    await page.getByTestId('trophies-link').click();
    await expect(page).toHaveURL(/\/trophies\/$/);
    await expect(page.getByTestId('trophies-empty')).toBeVisible();
    await expect(page.getByTestId('trophy-milestones')).toHaveCount(0);
  });

  test('finds the rare moments in the stored rolls, with their exact odds, and shares a card', async ({
    page,
  }) => {
    await enableFeature(page, 'trophies');
    await importCabinet(page);
    await page.goto('trophies/');

    const moments = page.getByTestId('trophy-moment');
    // Neither the hidden roll nor the bench's double hundreds.
    await expect(moments).toHaveCount(2);
    const sixes = moments.nth(0);
    await expect(sixes).toHaveAttribute('data-kind', 'allMax');
    await expect(sixes.getByTestId('trophy-odds')).toHaveText('1 in 216');
    await expect(sixes.getByTestId('trophy-tier')).toHaveText('1 in 100+');
    await expect(sixes).toContainText(
      '18 on 3d6: all 3 dice on their highest face',
    );
    await expect(sixes).toContainText('Al');
    await expect(sixes).toContainText('Game night');

    const streak = moments.nth(1);
    await expect(streak).toHaveAttribute('data-kind', 'streak');
    await expect(streak.getByTestId('trophy-odds')).toHaveText('1 in 171');
    await expect(streak).toContainText(
      '8 rolls in a row above their average, among 9',
    );
    // The chance of a run that long anywhere among the rolls, explained one tap away.
    await streak.locator('[data-info]').click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toContainText('P(run ≥ 8 in 9 rolls)');
    await page.keyboard.press('Escape');

    // Quiet: thirteen rolls are no milestone, and nothing says how far the next one is.
    await expect(page.getByTestId('trophy-milestones')).toHaveCount(0);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      sixes.getByTestId('trophy-share').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^dicebuddy-All-maximums-2026-11-01\.png$/,
    );
    await expect(page.getByTestId('trophy-moments')).toContainText(
      'Saved as image.',
    );
  });

  test('worked out from the rolls: a link points at a moment, and deleting the rolls empties the cabinet', async ({
    page,
  }) => {
    await enableFeature(page, ['trophies', 'stats']);
    await importCabinet(page);
    await page.goto('stats/');
    await page.getByTestId('stats-trophies-link').click();
    await expect(page).toHaveURL(/\/trophies\/#roll-sixes$/);
    const sixes = page.locator('#roll-sixes');
    await expect(sixes).toBeInViewport();
    await expect(sixes).toHaveAttribute('data-kind', 'allMax');

    await page.goto('settings/');
    await page.getByTestId('delete-all').click();
    await page.getByTestId('delete-all-confirm').click();
    await expect(page.getByTestId('data-status')).toContainText('deleted');
    // Deleting everything resets the switches too.
    await enableFeature(page, 'trophies');
    await page.goto('trophies/');
    await expect(page.getByTestId('trophies-empty')).toBeVisible();
    await expect(page.getByTestId('trophy-moment')).toHaveCount(0);
  });

  test("a rare roll's callout links into the cabinet only with the cabinet on", async ({
    page,
  }) => {
    await enableFeature(page, 'manualEntry');
    const enterSixes = async () => {
      await page.goto('./');
      await page.getByTestId('pool-builder-input').fill('3d6');
      await page.getByTestId('manual-switch').check();
      for (const position of [0, 1, 2])
        await page.getByTestId(`manual-face-${position}-6`).click();
      await page.getByTestId('manual-save').click();
      await expect(page.getByTestId('rare-callout')).toBeVisible();
    };
    await enterSixes();
    await expect(page.getByTestId('rare-trophy-link')).toHaveCount(0);

    await enableFeature(page, 'trophies');
    await enterSixes();
    await page.getByTestId('rare-trophy-link').click();
    await expect(page).toHaveURL(/\/trophies\/#roll-/);
    await expect(page.getByTestId('trophy-moment')).toHaveCount(2);
  });
});
