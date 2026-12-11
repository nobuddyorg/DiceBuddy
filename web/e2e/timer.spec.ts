import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { enableFeature, expect, test } from './fixture';

/** WCAG 2.2 AA, as the shared accessibility suite checks every route. */
async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
    ),
  ).toEqual([]);
}

/** Counts what the page asks of the device: vibrations and screen wake locks. */
async function watchDevice(page: Page) {
  await page.addInitScript(() => {
    const calls = { vibrate: [] as number[][], wakeLock: 0, released: 0 };
    (window as unknown as { deviceCalls: typeof calls }).deviceCalls = calls;
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern: number[]) => {
        calls.vibrate.push([...pattern]);
        return true;
      },
    });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: () => {
          calls.wakeLock++;
          return Promise.resolve({
            release: () => {
              calls.released++;
              return Promise.resolve();
            },
          });
        },
      },
    });
  });
}

function deviceCalls(page: Page) {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          deviceCalls: { vibrate: number[][]; wakeLock: number };
        }
      ).deviceCalls,
  );
}

/**
 * When the clock-controlled tests start their games; the fake clock is installed an hour before and let run till then.
 * Long past, so a page whose clock reads earlier has the fake one.
 */
const T0 = new Date('2020-02-02T20:00:00Z');

async function fakeTime(page: Page) {
  await page.clock.install({ time: new Date(T0.getTime() - 3_600_000) });
}

/**
 * A game of `players` numbered players, set up and started. With the fake clock installed, time stands still at T0 from
 * the start on, and moves only as the test moves it.
 */
async function startGame(
  page: Page,
  players: number,
  { limit, signal = true }: { limit?: string; signal?: boolean } = {},
) {
  await page.goto('timer/');
  await page.getByTestId('timer-count').fill(String(players));
  if (limit) await page.getByTestId('timer-limit').getByText(limit).click();
  if (!signal) await page.getByTestId('timer-signal').uncheck();
  if (await isFake(page)) await page.clock.pauseAt(T0);
  await page.getByTestId('timer-start').click();
  await expect(page.getByTestId('timer-pass')).toBeVisible();
}

async function isFake(page: Page): Promise<boolean> {
  return page.evaluate((start) => Date.now() < start, T0.getTime());
}

const current = (page: Page) => page.getByTestId('timer-current');
const turn = (page: Page) => page.getByTestId('timer-turn');
const round = (page: Page) => page.getByTestId('timer-round');

test.describe('turn timer', () => {
  test('passes the turn with one big tap, counts rounds and takes a tap back', async ({
    page,
  }) => {
    await enableFeature(page, 'turnTimer');
    await page.goto('session/');
    await page.getByTestId('timer-link').click();
    // A page of its own, without the app's bars, like table mode.
    await expect(page.getByTestId('timer-setup')).toBeVisible();
    await expect(page.getByTestId('nav-roll')).toHaveCount(0);

    await page.getByTestId('timer-count').fill('3');
    await page.getByTestId('timer-start').click();
    await expect(current(page)).toHaveText('Player 1');
    await expect(round(page)).toHaveText('Round 1');
    await expect(page.getByTestId('timer-said')).toHaveText(
      "Player 1's turn, round 1.",
    );
    await expect(page.getByTestId('timer-undo')).toBeDisabled();

    await page.getByTestId('timer-pass').click();
    await expect(current(page)).toHaveText('Player 2');
    await expect(page.getByTestId('timer-pass')).toContainText(
      'Tap to pass to Player 3',
    );
    await page.getByTestId('timer-pass').click();
    await page.getByTestId('timer-pass').click();
    await expect(current(page)).toHaveText('Player 1');
    await expect(round(page)).toHaveText('Round 2');
    await expect(page.getByTestId('timer-said')).toHaveText(
      "Player 1's turn, round 2.",
    );

    // A mistaken tap is taken back: the round too.
    await page.getByTestId('timer-undo').click();
    await expect(current(page)).toHaveText('Player 3');
    await expect(round(page)).toHaveText('Round 1');

    // The round can also be moved on by hand, and back.
    await page.getByTestId('timer-next-round').click();
    await expect(round(page)).toHaveText('Round 2');
    await expect(current(page)).toHaveText('Player 3');
    await page.getByTestId('timer-undo').click();
    await expect(round(page)).toHaveText('Round 1');

    // The keyboard passes too: the big target is a button.
    await page.getByTestId('timer-pass').focus();
    await page.keyboard.press('Enter');
    await expect(current(page)).toHaveText('Player 1');
    await expect(page.getByTestId('timer-player')).toHaveCount(3);
    await expectNoViolations(page);
  });

  test('counts from timestamps: a tab the browser throttled still reads the right time', async ({
    page,
  }) => {
    await fakeTime(page);
    await enableFeature(page, 'turnTimer');
    await startGame(page, 2);
    await expect(turn(page)).toHaveText('0:00');
    // Time moves on without a single tick of the page's timers, as in a hidden tab; then the page looks once.
    await page.clock.setSystemTime(T0.getTime() + 125_000);
    await page.clock.runFor(300);
    await expect(turn(page)).toHaveText('2:05');
    await expect(page.getByTestId('timer-player-time').first()).toHaveText(
      '2:05',
    );
  });

  test('survives a reload mid-game', async ({ page }) => {
    await enableFeature(page, 'turnTimer');
    await startGame(page, 3);
    await page.getByTestId('timer-pass').click();
    await page.waitForTimeout(2_200);
    await page.reload();
    await expect(current(page)).toHaveText('Player 2');
    // Still running, from when the turn began: not back at nought.
    await expect(turn(page)).not.toHaveText(/^0:0[01]$/);
    await expect(page.getByTestId('timer-undo')).toBeEnabled();
  });

  test('pauses and resumes', async ({ page }) => {
    await fakeTime(page);
    await enableFeature(page, 'turnTimer');
    await startGame(page, 2);
    await page.clock.runFor(3_000);
    await expect(turn(page)).toHaveText('0:03');
    await page.getByTestId('timer-pause').click();
    await expect(page.getByTestId('timer-phase')).toHaveText('Paused');
    await page.clock.runFor(10_000);
    await expect(turn(page)).toHaveText('0:03');
    await page.getByTestId('timer-pause').click();
    await page.clock.runFor(2_000);
    await expect(turn(page)).toHaveText('0:05');
  });

  test('ends a game, with an undo', async ({ page }) => {
    await enableFeature(page, 'turnTimer');
    await startGame(page, 2);
    await page.getByTestId('timer-pass').click();
    await page.getByTestId('timer-end').click();
    await expect(page.getByTestId('timer-setup')).toBeVisible();
    await page.getByTestId('toast-undo').click();
    await expect(current(page)).toHaveText('Player 2');
  });

  test.describe('with a limit per turn', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('warns gently, then says the time is up, with a buzz each time', async ({
      page,
    }) => {
      await watchDevice(page);
      await fakeTime(page);
      await enableFeature(page, 'turnTimer');
      await startGame(page, 2, { limit: '30 s' });
      await expect(turn(page)).toHaveText('0:30');
      await expect(page.getByTestId('timer-pass')).toHaveAttribute(
        'data-phase',
        'ok',
      );
      // The screen stays on while the clock runs.
      expect((await deviceCalls(page)).wakeLock).toBeGreaterThan(0);

      await page.clock.runFor(24_500);
      await expect(page.getByTestId('timer-pass')).toHaveAttribute(
        'data-phase',
        'warning',
      );
      await expect(turn(page)).toHaveText('0:06');
      await expect(page.getByTestId('timer-said')).toHaveText(
        'Player 1, time is running out.',
      );
      await expect
        .poll(async () => (await deviceCalls(page)).vibrate)
        .toEqual([[40]]);

      await page.clock.runFor(7_000);
      await expect(page.getByTestId('timer-pass')).toHaveAttribute(
        'data-phase',
        'over',
      );
      await expect(turn(page)).toHaveText('+0:01');
      await expect(page.getByTestId('timer-said')).toHaveText(
        'Player 1, time is up.',
      );
      await expect
        .poll(async () => (await deviceCalls(page)).vibrate)
        .toEqual([[40], [80, 60, 80]]);

      // The next turn starts afresh.
      await page.getByTestId('timer-pass').click();
      await expect(turn(page)).toHaveText('0:30');
      await expect(page.getByTestId('timer-pass')).toHaveAttribute(
        'data-phase',
        'ok',
      );

      // The warning's look passes too; axe needs its timers to run.
      await page.clock.runFor(25_000);
      await expect(page.getByTestId('timer-pass')).toHaveAttribute(
        'data-phase',
        'warning',
      );
      await page.clock.resume();
      await expectNoViolations(page);
    });

    test('stays still without the warning switched on', async ({ page }) => {
      await watchDevice(page);
      await fakeTime(page);
      await enableFeature(page, 'turnTimer');
      await startGame(page, 2, { limit: '30 s', signal: false });
      await page.clock.runFor(31_000);
      await expect(page.getByTestId('timer-pass')).toHaveAttribute(
        'data-phase',
        'over',
      );
      expect((await deviceCalls(page)).vibrate).toEqual([]);
    });
  });

  test('never buzzes under reduced motion', async ({ page }) => {
    await watchDevice(page);
    await fakeTime(page);
    await enableFeature(page, 'turnTimer');
    await startGame(page, 2, { limit: '30 s' });
    await page.clock.runFor(25_000);
    await expect(page.getByTestId('timer-said')).toHaveText(
      'Player 1, time is running out.',
    );
    expect((await deviceCalls(page)).vibrate).toEqual([]);
  });

  test("takes the session's players, and the picker's order round the table", async ({
    page,
  }) => {
    await enableFeature(page, ['players', 'startPlayer', 'turnTimer']);
    await page.goto('session/');
    for (const name of ['Ana', 'Ben', 'Cat']) {
      await page.getByTestId('player-name').fill(name);
      await page.getByTestId('player-add').click();
    }
    await page.goto('timer/');
    await expect(page.getByTestId('timer-roster').locator('li')).toHaveText([
      'Ana',
      'Ben',
      'Cat',
    ]);

    // Who starts is drawn; the others follow clockwise, as the rings sit round the screen.
    await page.goto('pick/');
    await page.getByTestId('pick-players').click();
    const winner = page.locator('[data-testid="pick-finger"][data-winner]');
    const first = (await winner.textContent())?.replace('Starts!', '') ?? '';
    const names = ['Ana', 'Ben', 'Cat'];
    const at = names.indexOf(first);
    expect(at).toBeGreaterThanOrEqual(0);
    const order = [...names.slice(at), ...names.slice(0, at)];
    await page.getByTestId('pick-timer').click();
    await expect(page.getByTestId('timer-roster').locator('li')).toHaveText(
      order,
    );
    await page.getByTestId('timer-start').click();
    await expect(current(page)).toHaveText(order[0]);
    await page.getByTestId('timer-pass').click();
    await expect(current(page)).toHaveText(order[1]);
  });

  test("a drawn turn order is the timer's order", async ({ page }) => {
    await enableFeature(page, ['startPlayer', 'turnTimer']);
    await page.goto('pick/');
    await page.getByTestId('pick-mode').getByText('Turn order').click();
    await page.getByTestId('pick-count').fill('4');
    await page.getByTestId('pick-now').click();
    const colours = await page.getByTestId('pick-finger').evaluateAll((rings) =>
      rings
        .map((ring) => ({
          rank: Number(ring.getAttribute('data-rank')),
          colour: ring.getAttribute('data-colour') ?? '',
        }))
        .sort((a, b) => a.rank - b.rank)
        .map((ring) => `Player in ${ring.colour}`),
    );
    await page.getByTestId('pick-timer').click();
    await expect(page.getByTestId('timer-roster').locator('li')).toHaveText(
      colours,
    );
    // The picked order can be set aside.
    await page.getByTestId('timer-drop-pick').click();
    await expect(page.getByTestId('timer-count')).toBeVisible();
  });

  test('teams give no order to time', async ({ page }) => {
    await enableFeature(page, ['startPlayer', 'turnTimer']);
    await page.goto('pick/');
    await page.getByTestId('pick-mode').getByText('Teams').click();
    await page.getByTestId('pick-now').click();
    await expect(page.getByTestId('pick-stage')).toHaveAttribute(
      'data-phase',
      'result',
    );
    await expect(page.getByTestId('pick-timer')).toHaveCount(0);
  });

  test('runs in table mode too', async ({ page }) => {
    await enableFeature(page, ['tableMode', 'turnTimer']);
    await page.goto('table/');
    await page.getByTestId('table-timer-link').click();
    await page.getByTestId('timer-count').fill('2');
    await page.getByTestId('timer-start').click();
    await page.goto('table/');
    await expect(page.getByTestId('table-timer-current')).toHaveText(
      'Player 1',
    );
    await page.getByTestId('table-timer-pass').click();
    await expect(page.getByTestId('table-timer-current')).toHaveText(
      'Player 2',
    );
    await expectNoViolations(page);
  });

  test('is off by default and offers no way in', async ({ page }) => {
    await enableFeature(page, ['startPlayer', 'tableMode']);
    await page.goto('session/');
    await expect(page.getByTestId('timer-link')).toHaveCount(0);
    await page.goto('table/');
    await expect(page.getByTestId('table-timer-link')).toHaveCount(0);
    await page.goto('pick/');
    await page.getByTestId('pick-now').click();
    await expect(page.getByTestId('pick-timer')).toHaveCount(0);
  });
});
