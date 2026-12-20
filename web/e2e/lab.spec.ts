import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import { enableFeature, expect, storedRecords, test } from './fixture';
import { expectNoViolations } from './axe';

const verdict = (page: Page) =>
  page.getByTestId('lab-verdict').locator('[data-verdict]').first();

/** A plain list of faces: `rounds` times every face of a d6 once, in a scrambled but even order. */
const evenList = (rounds: number) =>
  Array.from({ length: rounds * 6 }, (_, i) => ((i * 5) % 6) + 1).join(' ');

async function importList(page: Page, list: string) {
  await page.getByTestId('lab-import-text').fill(list);
  await page.getByTestId('lab-import-add').click();
  await expect(page.getByTestId('lab-report-status')).toContainText(/\d/);
}

async function nameDie(page: Page, name: string) {
  await page.goto('dice/');
  await page.getByTestId('die-new').click();
  await page.getByTestId('die-name').fill(name);
  await page.getByTestId('die-faces').fill('1, 2, 3, 4, 5, 6');
  await page.getByTestId('die-save').click();
  await expect(
    page.getByTestId('named-die').filter({ hasText: name }),
  ).toBeVisible();
  // The die shows before it is saved: wait for the database, or the next page load can cut the save short.
  await expect
    .poll(async () =>
      (await storedRecords<{ name: string }>(page, 'dice')).some(
        (die) => die.name === name,
      ),
    )
    .toBe(true);
}

test('the bench counts one roll, then two, in the right form', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#bench');
  await page.getByTestId('bench-face-6').click();
  await expect(page.getByTestId('lab-verdict')).toContainText('1 roll');
  await expect(page.getByTestId('lab-verdict')).not.toContainText('1 rolls');
  await expect(page.getByTestId('bench-face-6')).toHaveAccessibleName(
    '6, entered 1 time',
  );
  await page.getByTestId('bench-face-6').click();
  await expect(page.getByTestId('lab-verdict')).toContainText('2 rolls');
  await expect(page.getByTestId('bench-face-6')).toHaveAccessibleName(
    '6, entered 2 times',
  );
});

test('rapid entry of a loaded die reaches “likely biased”, and undo takes entries back', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#bench');
  await expect(verdict(page)).toHaveAttribute('data-verdict', 'keepRolling');
  await page.getByTestId('lab-rapid').check();
  await expect(page.getByTestId('lab-dock')).toBeVisible();
  // The docked pad keeps the keyboard: a die that keeps showing 6, typed and tapped.
  await expect(page.getByTestId('lab-pad')).toBeFocused();
  for (let i = 0; i < 12; i++) await page.keyboard.press('6');
  for (let i = 0; i < 12; i++) await page.getByTestId('bench-face-6').click();
  await page.getByTestId('bench-face-2').click();
  await expect(page.getByTestId('lab-count-5')).toHaveText('24');
  await expect(verdict(page)).toHaveAttribute('data-verdict', 'biased');
  await expect(page.getByTestId('lab-verdict-text')).toHaveText(
    'Likely biased',
  );
  await expect(page.getByTestId('lab-verdict-sentence')).toContainText(
    'Comes up too often: 6',
  );
  await expect(page.getByTestId('lab-verdict-compact')).toHaveAttribute(
    'data-verdict',
    'biased',
  );
  // Undo, by button and by key, takes back the newest entries.
  await page.getByTestId('lab-undo').click();
  await expect(page.getByTestId('lab-count-1')).toHaveText('0');
  await page.getByTestId('bench-face-6').focus();
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('lab-count-5')).toHaveText('23');
  // Stored: after a reload the record is the same. The undo is saved in the background, so wait for the database
  // first, or the reload can cut the save short.
  await expect
    .poll(async () => (await storedRecords(page, 'rolls')).length)
    .toBe(23);
  await page.reload();
  await page.getByTestId('lab-count-5').waitFor();
  await expect(page.getByTestId('lab-count-5')).toHaveText('23');
  await expect(verdict(page)).toHaveAttribute('data-verdict', 'biased');
});

test('an even record says keep rolling at first, then “looks fair” – never more', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#bench');
  for (let round = 0; round < 5; round++)
    for (let face = 1; face <= 6; face++)
      await page.getByTestId(`bench-face-${face}`).click();
  await expect(page.getByTestId('lab-count-0')).toHaveText('5');
  await expect(verdict(page)).toHaveAttribute('data-verdict', 'keepRolling');
  await expect(page.getByTestId('lab-verdict-sentence')).toContainText(
    'No verdict yet',
  );
  await expect(page.getByTestId('lab-outlook')).toContainText(/≈ \d/);
  await importList(page, evenList(80));
  await expect(verdict(page)).toHaveAttribute('data-verdict', 'looksFair');
  await expect(page.getByTestId('lab-verdict-sentence')).toContainText(
    'No evidence of bias',
  );
  // A stricter tolerance needs more rolls: the claim is withdrawn, not stretched.
  await page.getByTestId('lab-tolerance').getByText('±10%').click();
  await expect(verdict(page)).toHaveAttribute('data-verdict', 'keepRolling');
  // Every view of the faces renders, each with a table.
  await page.getByTestId('lab-intervals-table-toggle').click();
  await expect(
    page.getByTestId('lab-intervals').locator('table'),
  ).toContainText('Face');
  await page.getByTestId('lab-view').getByText('Die net').click();
  await expect(page.getByTestId('lab-net')).toBeVisible();
  await page.getByTestId('lab-view').getByText('Over time').click();
  await expect(page.getByTestId('lab-funnel')).toBeVisible();
  await expect(page.getByTestId('lab-drift-summary')).toContainText('windows');
  await expect(page.getByTestId('lab-split')).toBeVisible();
  // Every face equally often, but in a fixed cycle that never shows a face twice running: the counts look fair, the
  // order does not.
  await expect(page.getByTestId('lab-repeats-summary')).toHaveAttribute(
    'data-verdict',
    'rarely',
  );
  await expect(page.getByTestId('lab-pairs-summary')).toHaveAttribute(
    'data-verdict',
    'suspicious',
  );
});

test('a die that slides shows the same face again too often', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#bench');
  await page.getByTestId('lab-view').getByText('Over time').click();
  await expect(page.getByTestId('lab-repeats-not-yet')).toContainText('31');
  // Each face three times in a row, ten rounds: 180 rolls, one short of the face-after-face test's 181.
  const sliding = Array.from({ length: 180 }, (_, i) =>
    String((Math.floor(i / 3) % 6) + 1),
  ).join(' ');
  await importList(page, sliding);
  await expect(page.getByTestId('lab-repeats-summary')).toHaveAttribute(
    'data-verdict',
    'often',
  );
  await expect(page.getByTestId('lab-repeats-summary')).toContainText(
    'slide instead of tumbling',
  );
  await expect(page.getByTestId('lab-pairs-not-yet')).toContainText('181');
  await page.getByTestId('lab-repeats').locator('[data-info]').click();
  await expect(
    page.getByTestId('lab-repeats').getByTestId('info-dialog'),
  ).toContainText('Σ cᵢ(cᵢ − 1) / n');
  await expectNoViolations(page);
});

test('the report card is drawn on the device', async ({ page }) => {
  await enableFeature(page, 'diceWorkshop');
  await page.goto('dice/#bench');
  await importList(page, evenList(10));
  await page.getByTestId('lab-card-create').click();
  const preview = page.getByTestId('lab-card-preview');
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1080);
  await expect(preview).toHaveAttribute('alt', /Keep rolling/);
});

test('dice compare side by side, and a leader is named only when the data say so', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await nameDie(page, 'Red');
  await nameDie(page, 'Blue');
  await nameDie(page, 'Green');
  await page.goto('dice/#bench');
  await page.getByTestId('bench-die').selectOption({ label: 'Red' });
  await importList(page, `${'6 '.repeat(120)}${evenList(20)}`);
  await page.getByTestId('bench-die').selectOption({ label: 'Blue' });
  await importList(page, evenList(100));
  await page.getByTestId('bench-die').selectOption({ label: 'Green' });
  await importList(page, evenList(2));

  await page.goto('dice/#compare');
  await expect(page.getByTestId('bench-compare')).toBeVisible();
  // Green has 12 rolls: it could be anything, so nobody is clearly the fairest.
  await expect(page.getByTestId('compare-fairest-verdict')).toContainText(
    "Can't tell yet",
  );
  await page.getByTestId('compare-pick-Green').uncheck({ force: true });
  await expect(page.getByTestId('compare-fairest-verdict')).toHaveText(
    'Blue is the fairest of these, with 95 % confidence.',
  );
  await expect(page.getByTestId('compare-luckiest')).toBeVisible();
  await page.getByTestId('compare-fairest-chart-table-toggle').click();
  await expect(
    page.getByTestId('compare-fairest-chart').locator('table'),
  ).toContainText('Red');
});

test('raw entries round-trip through CSV and through the JSON export and import', async ({
  page,
}) => {
  await enableFeature(page, 'diceWorkshop');
  await nameDie(page, 'Lucky');
  await page.goto('dice/#bench');
  await page.getByTestId('bench-die').selectOption({ label: 'Lucky' });
  await importList(page, '1 2 3 4 5 6 6 6 2 2 5');
  await expect(page.getByTestId('lab-count-5')).toHaveText('3');

  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('lab-export-csv').click(),
  ]);
  const csvText = await readFile((await csv.path()) as string, 'utf8');
  expect(csvText.split('\r\n')[0]).toBe(
    'entry,time,die,die_id,face,face_index,session,session_id',
  );
  expect(csvText.trimEnd().split('\r\n')).toHaveLength(12);

  const [json] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('lab-export-json').click(),
  ]);
  const jsonPath = (await json.path()) as string;
  const exported = JSON.parse(await readFile(jsonPath, 'utf8')) as {
    app: string;
    dice: { name: string }[];
    rolls: unknown[];
  };
  expect(exported.app).toBe('DiceBuddy');
  expect(exported.dice.map((d) => d.name)).toEqual(['Lucky']);
  expect(exported.rolls).toHaveLength(11);

  // Everything gone, then the JSON brought back through Settings → Import.
  await page.goto('settings/');
  await page.getByTestId('delete-all').click();
  await page.getByTestId('delete-all-confirm').click();
  await expect(page.getByTestId('data-status')).toContainText('deleted');
  await page.getByTestId('import-file').setInputFiles(jsonPath);
  await expect(page.getByTestId('data-status')).toContainText('11 rolls');
  await page.goto('dice/#bench');
  await page.getByTestId('bench-die').selectOption({ label: 'Lucky' });
  await expect(page.getByTestId('lab-count-5')).toHaveText('3');
  await expect(page.getByTestId('lab-count-1')).toHaveText('3');

  // The CSV reads back into a standard d6's bench run as the same faces.
  await page.getByTestId('bench-die').selectOption('d6');
  await page.getByTestId('lab-import-file').setInputFiles({
    name: 'entries.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csvText),
  });
  await expect(page.getByTestId('lab-report-status')).toContainText(
    'Added 11 results',
  );
  await expect(page.getByTestId('lab-count-5')).toHaveText('3');
  await expect(page.getByTestId('lab-count-0')).toHaveText('1');
});

// One test per view: setting up two dice and analysing four views in a single test outgrew the 30 s test timeout.
for (const theme of ['light', 'dark'] as const)
  test.describe(`${theme} theme`, () => {
    test.use({ colorScheme: theme, reducedMotion: 'reduce' });
    test.beforeEach(async ({ page }) => {
      await enableFeature(page, 'diceWorkshop');
      await nameDie(page, 'Red');
      await nameDie(page, 'Blue');
      await page.goto('dice/#bench');
      await page.getByTestId('bench-die').selectOption({ label: 'Red' });
      await importList(page, `${'6 '.repeat(30)}${evenList(10)}`);
      await page.getByTestId('bench-die').selectOption({ label: 'Blue' });
      await importList(page, evenList(20));
    });

    for (const view of ['Intervals', 'Die net', 'Over time'])
      test(`the fairness lab's ${view} view has no WCAG violations`, async ({
        page,
      }) => {
        await page.getByTestId('lab-view').getByText(view).click();
        await expectNoViolationsFromTop(page);
      });

    test('comparing dice has no WCAG violations', async ({ page }) => {
      await page.goto('dice/#compare');
      await expect(page.getByTestId('compare-fairest')).toBeVisible();
      await expectNoViolationsFromTop(page);
    });
  });

/**
 * Analysed from the top, as a visitor arrives: half-way down, the sticky header covers whatever scrolled under it,
 * which axe counts as a too-small target although scrolling reveals it.
 */
async function expectNoViolationsFromTop(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await expectNoViolations(page);
}
