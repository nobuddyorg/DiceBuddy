import { readFile } from 'node:fs/promises';

import type { Browser, Page } from '@playwright/test';

import {
  enableFeature,
  expect,
  storedRecords,
  test,
  whenReady,
} from './fixture';

interface StoredRoll {
  readonly time: number;
  readonly dice: { readonly face: number | string }[];
  readonly total?: number;
  readonly hidden: boolean;
  readonly cheat?: string;
  readonly fudgedFrom?: { readonly face: number | string }[];
}

/** The stored rolls, oldest first (the store keys them by id). */
const rolls = async (page: Page) =>
  (await storedRecords<StoredRoll>(page, 'rolls')).sort(
    (a, b) => a.time - b.time,
  );

/** The game master's set-up as the app's database holds it now. */
async function storedSetup(page: Page) {
  const [record] = await storedRecords<{
    value?: { gameMaster?: { pools: Record<string, { next: number[][] }> } };
  }>(page, 'settings');
  return record?.value?.gameMaster;
}

/** Rolls once and waits until the roll is stored, so the next click is a roll of its own. */
async function rollAndWait(page: Page) {
  const before = (await rolls(page)).length;
  await page.getByTestId('roll-button').click();
  await expect.poll(async () => (await rolls(page)).length).toBe(before + 1);
}

async function openPanel(page: Page) {
  await page.getByTestId('gm-open').click();
  await expect(page.getByTestId('gm-panel')).toBeVisible();
}

/** Sets the next result of the pool on the Roll page, face by face (indices), through the panel. */
async function setNext(page: Page, faceIndices: number[]) {
  await openPanel(page);
  for (const [die, faceIndex] of faceIndices.entries())
    await page
      .getByTestId(`gm-next-die-${die}`)
      .selectOption({ value: String(faceIndex) });
  await page.getByTestId('gm-next-add').click();
  // Closed again at once: nothing stays on screen for the table to see.
  await expect(page.getByTestId('gm-panel')).not.toBeVisible();
}

test.describe('game master', () => {
  test('is off until switched on, and then only a quiet button shows', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('gm-open')).toHaveCount(0);
    await enableFeature(page, 'gameMaster');
    await page.goto('./');
    await expect(page.getByTestId('gm-open')).toHaveAccessibleName(
      'Game master tools',
    );
    await expect(page.getByTestId('gm-panel')).not.toBeVisible();
    // Keyboard: the button opens the panel, Escape closes it and focus goes back.
    await page.getByTestId('gm-open').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('gm-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('gm-panel')).not.toBeVisible();
    await expect(page.getByTestId('gm-open')).toBeFocused();
  });

  test('set the next results: the rolls show them, use them up and the own log marks them quietly', async ({
    page,
  }) => {
    await enableFeature(page, 'gameMaster');
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2d6');
    await setNext(page, [5, 5]);
    await setNext(page, [0, 1]);
    await openPanel(page);
    await expect(page.getByTestId('gm-queue').locator('li')).toHaveText([
      '6 6',
      '1 2',
    ]);
    await page.keyboard.press('Escape');

    await rollAndWait(page);
    await expect(page.getByTestId('roll-total')).toHaveText('12');
    // The table sees a normal result with its fair odds: 12 on 2d6 is 1 in 36.
    await expect(page.getByTestId('odds-exactly')).toContainText('2.8');
    await expect(page.getByTestId('cheat-marker')).toHaveCount(0);
    await rollAndWait(page);
    await expect(page.getByTestId('roll-total')).toHaveText('3');
    await rollAndWait(page);
    expect((await rolls(page)).map((roll) => roll.cheat)).toEqual([
      'forced',
      'forced',
      undefined,
    ]);
    await expect.poll(async () => (await storedSetup(page))?.pools).toEqual({});

    await page.goto('session/');
    await expect(page.getByTestId('log-entry')).toHaveCount(3);
    await expect(page.getByTestId('cheat-marker')).toHaveCount(2);
    await expect(page.getByTestId('cheat-marker').first()).toContainText(
      'Steered by the game master: set',
    );

    // With the extra off, the log shows them like any other roll.
    await page.goto('settings/');
    await page.getByTestId('feature-gameMaster').uncheck();
    await page.goto('session/');
    await expect(page.getByTestId('log-entry')).toHaveCount(3);
    await expect(page.getByTestId('cheat-marker')).toHaveCount(0);
  });

  test('fudge a hidden roll, then reveal it as a normal result', async ({
    page,
  }) => {
    await enableFeature(page, ['gameMaster', 'hiddenRolls']);
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('3d6');
    await page.getByTestId('hidden-switch').check();
    await rollAndWait(page);
    await expect(page.getByTestId('hidden-result')).toBeVisible();

    await openPanel(page);
    await expect(page.getByTestId('gm-fudge')).toBeVisible();
    // A total out of reach is refused; one in reach gets faces that make it.
    await page.getByTestId('gm-fudge-total').fill('19');
    await page.getByTestId('gm-fudge-pick').click();
    await expect(page.getByTestId('gm-fudge').getByRole('alert')).toHaveText(
      'No faces of these dice make 19.',
    );
    await page.getByTestId('gm-fudge-total').fill('17');
    await page.getByTestId('gm-fudge-pick').click();
    const faces = await Promise.all(
      [0, 1, 2].map((die) =>
        page.getByTestId(`gm-fudge-die-${die}`).inputValue(),
      ),
    );
    expect(faces.map(Number).reduce((a, b) => a + b + 1, 0)).toBe(17);
    await page.getByTestId('gm-fudge-save').click();
    await expect(page.getByTestId('gm-panel')).not.toBeVisible();

    // Still covered until the game master reveals it.
    await expect(page.getByTestId('hidden-result')).toBeVisible();
    await page.getByTestId('hidden-result').click();
    await expect(page.getByTestId('roll-total')).toHaveText('17');
    await expect(page.getByTestId('rare-callout')).toBeVisible();

    await expect.poll(async () => (await rolls(page))[0]?.cheat).toBe('fudge');
    const [stored] = await rolls(page);
    expect(stored.total).toBe(17);
    expect(stored.fudgedFrom).toHaveLength(3);

    // Revealed, there is nothing left to fudge.
    await openPanel(page);
    await expect(page.getByTestId('gm-fudge')).toHaveCount(0);
  });

  test('a range limit never yields an excluded face or total, and one that allows nothing is refused', async ({
    page,
  }) => {
    await enableFeature(page, 'gameMaster');
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('1d6');
    await openPanel(page);
    for (const faceIndex of [0, 1, 2, 3])
      await page.getByTestId(`gm-limit-face-d6-${faceIndex}`).uncheck();
    await page.getByTestId('gm-limit-apply').click();
    await expect(page.getByTestId('gm-panel')).not.toBeVisible();
    for (let i = 0; i < 30; i++) await rollAndWait(page);
    const limited = await rolls(page);
    expect(new Set(limited.map((roll) => roll.dice[0].face))).toEqual(
      new Set([5, 6]),
    );
    expect(limited.every((roll) => roll.cheat === 'limited')).toBe(true);

    await page.getByTestId('pool-builder-input').fill('3d6');
    await openPanel(page);
    await page.getByTestId('gm-limit-min').fill('19');
    await page.getByTestId('gm-limit-apply').click();
    await expect(page.getByTestId('gm-limit-problem')).toHaveText(
      'Nothing can be rolled within this limit.',
    );
    await page.getByTestId('gm-limit-min').fill('15');
    await page.getByTestId('gm-limit-apply').click();
    await expect(page.getByTestId('gm-panel')).not.toBeVisible();
    for (let i = 0; i < 20; i++) await rollAndWait(page);
    const totals = (await rolls(page))
      .filter((roll) => roll.dice.length === 3)
      .map((roll) => roll.total as number);
    expect(totals).toHaveLength(20);
    expect(totals.every((total) => total >= 15)).toBe(true);

    // Removed, the dice roll freely again.
    await openPanel(page);
    await expect(page.getByTestId('gm-limit-active')).toBeVisible();
    await page.getByTestId('gm-limit-remove').click();
    await rollAndWait(page);
    expect((await rolls(page)).at(-1)?.cheat).toBeUndefined();
  });

  test('with a flat modifier, limits and fudged totals are the totals the table sees', async ({
    page,
  }) => {
    await enableFeature(page, ['gameMaster', 'hiddenRolls']);
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('1d6+10');
    await openPanel(page);
    await page.getByTestId('gm-limit-min').fill('17');
    await page.getByTestId('gm-limit-apply').click();
    await expect(page.getByTestId('gm-limit-problem')).toHaveText(
      'Nothing can be rolled within this limit.',
    );
    await page.getByTestId('gm-limit-min').fill('15');
    await page.getByTestId('gm-limit-apply').click();
    await expect(page.getByTestId('gm-panel')).not.toBeVisible();
    for (let i = 0; i < 20; i++) await rollAndWait(page);
    const limited = await rolls(page);
    expect(new Set(limited.map((roll) => roll.total))).toEqual(
      new Set([15, 16]),
    );
    expect(
      limited.every(
        (roll) => roll.total === (roll.dice[0].face as number) + 10,
      ),
    ).toBe(true);
    await expect(page.getByTestId('roll-total')).toHaveText(/^1[56]$/);

    // Fudged to 13 on 2d6+1, the faces make 12 and the total shows 13.
    await page.getByTestId('pool-builder-input').fill('2d6+1');
    await page.getByTestId('hidden-switch').check();
    // A roll that already makes 13 (two sixes) leaves nothing to fudge, so roll again until it does not.
    do {
      await page.getByTestId('hidden-switch').check();
      await rollAndWait(page);
    } while ((await rolls(page)).at(-1)?.total === 13);
    await openPanel(page);
    await page.getByTestId('gm-fudge-total').fill('14');
    await page.getByTestId('gm-fudge-pick').click();
    await expect(page.getByTestId('gm-fudge').getByRole('alert')).toHaveText(
      'No faces of these dice make 14.',
    );
    await page.getByTestId('gm-fudge-total').fill('13');
    await page.getByTestId('gm-fudge-pick').click();
    await expect(page.getByTestId('gm-fudge-die-0')).toHaveValue('5');
    await expect(page.getByTestId('gm-fudge-die-1')).toHaveValue('5');
    await page.getByTestId('gm-fudge-save').click();
    await page.getByTestId('hidden-result').click();
    await expect(page.getByTestId('roll-total')).toHaveText('13');
    await expect
      .poll(async () => (await rolls(page)).at(-1)?.cheat)
      .toBe('fudge');
    const fudged = (await rolls(page)).at(-1);
    expect(fudged?.total).toBe(13);
    expect(fudged?.dice.map((die) => die.face)).toEqual([6, 6]);
  });

  test('a loaded die shows its true odds in the workshop and rolls by them', async ({
    page,
  }) => {
    await enableFeature(page, ['gameMaster', 'diceWorkshop']);
    await page.goto('dice/');
    await page.getByTestId('die-new').click();
    await page.getByTestId('die-name').fill('Lucky');
    await page
      .getByTestId('die-editor')
      .getByRole('button', { name: 'd6', exact: true })
      .click();
    await page.getByTestId('die-weights').fill('1, 2');
    await expect(page.getByTestId('die-save')).toBeDisabled();
    await page.getByTestId('die-weights').fill('0, 0, 0, 0, 1, 3');
    await page.getByTestId('die-save').click();

    const odds = page.getByTestId('loaded-odds');
    await expect(odds).toBeVisible();
    // 5 × ¼ + 6 × ¾ = 5.75 against 3.5 for a fair d6.
    await expect(page.getByTestId('loaded-mean')).toContainText(
      '5.75 (fair 3.5)',
    );
    await page.getByTestId('loaded-chart').getByText('Show as table').click();
    await expect(
      page.getByTestId('loaded-chart').locator('table'),
    ).toContainText('75.0%');
    await expect
      .poll(async () => (await storedRecords(page, 'dice'))[0]?.weights)
      .toEqual([0, 0, 0, 0, 1, 3]);

    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2{Lucky}');
    for (let i = 0; i < 10; i++) await rollAndWait(page);
    const loaded = await rolls(page);
    expect(
      loaded.every((roll) =>
        roll.dice.every((die) => die.face === 5 || die.face === 6),
      ),
    ).toBe(true);
    expect(loaded.every((roll) => roll.cheat === 'loaded')).toBe(true);
    // The table sees the odds of a fair die.
    await expect(page.getByTestId('odds-atLeast')).not.toContainText('100');

    // Without the extra the die rolls fair, and its true odds are out of sight.
    await page.goto('settings/');
    await page.getByTestId('feature-gameMaster').uncheck();
    await page.goto('dice/');
    await expect(page.getByTestId('named-die')).toBeVisible();
    await expect(page.getByTestId('loaded-odds')).toHaveCount(0);
  });

  test('statistics leave steered rolls out', async ({ page }) => {
    await enableFeature(page, ['gameMaster', 'stats']);
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('1d20');
    await setNext(page, [19]);
    await rollAndWait(page);
    await expect(page.getByTestId('roll-total')).toHaveText('20');

    await page.goto('session/');
    await expect(page.getByTestId('log-entry')).toHaveCount(1);
    await expect(page.getByTestId('evaluation-empty')).toBeVisible();
    await page.goto('stats/');
    await expect(page.getByTestId('stats-empty')).toBeVisible();

    await page.goto('./');
    await rollAndWait(page);
    await page.goto('session/');
    await expect(page.getByTestId('evaluation')).toBeVisible();
    await page.goto('stats/');
    await expect(
      page.getByTestId('stats-rolls').locator('[data-figure-value]'),
    ).toHaveText('1');
    await expect(page.getByTestId('stats-empty')).toHaveCount(0);
  });

  test('export and CSV keep the flag', async ({ page }) => {
    await enableFeature(page, 'gameMaster');
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('1d4');
    await setNext(page, [3]);
    await rollAndWait(page);
    await page.goto('settings/');
    const [csv] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-csv').click(),
    ]);
    const text = await readFile((await csv.path()) as string, 'utf8');
    expect(text.split('\r\n')[0]).toContain(',cheat,original_face');
    expect(text.split('\r\n')[1]).toMatch(/,4,0,4,digital,false,forced,$/);
  });
});

// Two devices are two browser contexts, set up as in share.spec.ts; both have the game master extra on.
async function device(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await expect(async () => {
    await page.goto('settings/');
    await whenReady(page);
    await page.getByTestId('feature-share').check();
    await page.getByTestId('feature-gameMaster').check();
    await page.getByTestId('setting-stun').uncheck();
    await page.reload();
    await whenReady(page);
    await expect(page.getByTestId('feature-gameMaster')).toBeChecked({
      timeout: 1000,
    });
    await expect(page.getByTestId('setting-stun')).not.toBeChecked({
      timeout: 1000,
    });
  }).toPass();
  return page;
}

async function readCode(page: Page, testId: string): Promise<string> {
  await page.getByTestId(testId).locator('summary').click();
  return page.getByTestId(`${testId}-text`).inputValue();
}

test.describe('game master, 3D dice', () => {
  // The rest of the suite rolls under reduced motion (playwright.config.ts); here the dice fly.
  test.use({ reducedMotion: 'no-preference' });

  test('the thrown dice land on the set result', async ({ page }) => {
    test.slow();
    await enableFeature(page, 'gameMaster');
    // The page's clock held still a moment after the throw starts, so the dice wait mid-air for the test (roll3d.spec.ts).
    await page.clock.install({ time: new Date('2026-06-01T12:00:00') });
    await page.goto('./');
    test.skip(
      !(await page.evaluate(
        () => document.createElement('canvas').getContext('webgl2') !== null,
      )),
      'This browser has no WebGL 2.',
    );
    await page.getByTestId('pool-builder-input').fill('2d20');
    await setNext(page, [19, 0]);
    await expect(async () => {
      const now = await page.evaluate(() => Date.now());
      await page.clock.pauseAt(now + 1_000);
    }).toPass();
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice.locator('canvas')).toHaveCount(1, { timeout: 15_000 });
    await expect(dice).toHaveAttribute('data-showing', '20 1');
    await page.mouse.click(10, 300);
    await expect(dice).toHaveCount(0);
    await expect(page.getByTestId('roll-total')).toHaveText('21');
  });
});

test('a shared session stays provably fair and shows no marker, whatever the game master set up', async ({
  browser,
  baseURL,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Two contexts over loopback WebRTC are reliable in Chromium only.',
  );
  test.setTimeout(60_000);
  const host = await device(browser, baseURL);
  const guest = await device(browser, baseURL);

  // The host has a result waiting for 1d6 on the Roll page.
  // Pages of these contexts load without the fixture's wait: every navigation waits here.
  await host.goto('./');
  await whenReady(host);
  await host.getByTestId('pool-builder-input').fill('1d6');
  await setNext(host, [5]);
  // These contexts' pages navigate without the fixture's wait for background saves: leaving the page while the
  // settings are still being saved would cut the save short and lose the result. Wait until it is stored.
  await expect
    .poll(async () => (await storedSetup(host))?.pools)
    .toEqual({ '1×d6': { next: [[5]] } });

  await host.goto('share/');
  await whenReady(host);
  await guest.goto('share/');
  await whenReady(guest);
  await host.getByTestId('share-name').fill('Ana');
  await host.getByTestId('share-session-name').fill('Friday');
  await host.getByTestId('share-host').click();
  await host.getByTestId('share-invite').click();
  const offer = await readCode(host, 'host-offer');
  await guest.getByTestId('share-name').fill('Ben');
  await guest.getByTestId('join-offer-input').fill(offer);
  await guest.getByTestId('join-offer-submit').click();
  const answer = await readCode(guest, 'guest-answer');
  await host.getByTestId('host-answer-input').fill(answer);
  await host.getByTestId('host-answer-submit').click();
  await expect(guest.getByTestId('guest-status')).toHaveText('Connected', {
    timeout: 20_000,
  });

  await host.getByTestId('share-builder-input').fill('1d6');
  await host.getByTestId('share-roll').click();
  await host.getByTestId('share-roll').click();
  await expect(guest.getByTestId('shared-roll')).toHaveCount(2);
  await host.getByTestId('share-reveal').click();
  // Every roll checks out against the seeds: nothing was steered.
  await expect(guest.getByTestId('verification')).toContainText(
    'Verified: all 2 rolls',
  );

  // Neither device's records nor logs carry a marker, and the host's set result still waits for the Roll page.
  for (const page of [host, guest]) {
    // Stored before leaving the page, for the same reason.
    await expect.poll(async () => (await rolls(page)).length).toBe(2);
    expect((await rolls(page)).every((roll) => roll.cheat === undefined)).toBe(
      true,
    );
    await page.goto('session/');
    await whenReady(page);
    await expect(page.getByTestId('log-entry')).toHaveCount(2);
    await expect(page.getByTestId('cheat-marker')).toHaveCount(0);
  }
  expect(
    Object.values((await storedSetup(host))?.pools ?? {}).map((p) => p.next),
  ).toEqual([[[5]]]);

  await host.context().close();
  await guest.context().close();
});
