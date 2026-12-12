import AxeBuilder from '@axe-core/playwright';
import type { CDPSession, Page } from '@playwright/test';

import { enableFeature, expect, test } from './fixture';

// The firing effects are motion: they run as for anyone who has not asked for less (the suite's default is reduced
// motion, playwright.config.ts). The reduced-motion case has its own describe below.
test.use({ reducedMotion: 'no-preference' });

/** Settling (1 s) and the countdown (2.5 s), with room for a slow runner. */
const ROUND = 10_000;

/**
 * Real multi-touch through the DevTools protocol: touchStart and touchMove send every finger on the screen, and
 * Chromium turns the difference to the previous set into pointerdown and pointermove events.
 */
class Fingers {
  private down = new Map<number, { x: number; y: number }>();

  private constructor(private readonly client: CDPSession) {}

  static async on(page: Page): Promise<Fingers> {
    return new Fingers(await page.context().newCDPSession(page));
  }

  private points() {
    return [...this.down].map(([id, { x, y }]) => ({ id, x, y }));
  }

  async place(...points: [id: number, x: number, y: number][]) {
    for (const [id, x, y] of points) this.down.set(id, { x, y });
    await this.client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: this.points(),
    });
  }

  async move(id: number, x: number, y: number) {
    this.down.set(id, { x, y });
    await this.client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: this.points(),
    });
  }

  /** Lifts the given fingers; touchEnd with points releases exactly those, the others stay down. */
  async lift(...ids: number[]) {
    const lifted = ids.map((id) => {
      const point = this.down.get(id);
      this.down.delete(id);
      return { id, x: point?.x ?? 0, y: point?.y ?? 0 };
    });
    await this.client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: lifted,
    });
  }
}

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

async function openPicker(page: Page) {
  await enableFeature(page, 'startPlayer');
  await page.goto('pick/');
  await expect(page.getByTestId('pick-stage')).toBeVisible();
}

const stage = (page: Page) => page.getByTestId('pick-stage');
const rings = (page: Page) => page.getByTestId('pick-finger');
const winners = (page: Page) =>
  page.locator('[data-testid=pick-finger][data-winner]');

/** Points on a circle in the middle of the stage, as fingers around a phone lying on the table. */
async function spots(
  page: Page,
  count: number,
): Promise<[number, number, number][]> {
  const box = await stage(page).boundingBox();
  if (!box) throw new Error('no stage');
  const radius = Math.min(box.width, box.height) * 0.33;
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2;
    return [
      index,
      Math.round(box.x + box.width / 2 + radius * Math.cos(angle)),
      Math.round(box.y + box.height / 2 + radius * Math.sin(angle)),
    ];
  });
}

test.describe('start player picker', () => {
  test('is linked from the session page, right under the players', async ({
    page,
  }) => {
    await enableFeature(page, ['players', 'startPlayer']);
    await page.goto('session/');
    for (const name of ['Ana', 'Ben']) {
      await page.getByTestId('player-name').fill(name);
      await page.getByTestId('player-add').click();
    }
    // With the table's other tools, between who plays and the log: in reach as the game starts, however long it runs.
    const tools = page.getByTestId('session-table-tools');
    await expect(tools.getByTestId('pick-link')).toBeVisible();
    const order = await page
      .locator(
        '[data-testid="players-panel"], [data-testid="session-table-tools"], [data-testid="roll-log-empty"]',
      )
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('data-testid')),
      );
    expect(order).toEqual([
      'players-panel',
      'session-table-tools',
      'roll-log-empty',
    ]);
    await tools.getByTestId('pick-link').click();
    await expect(page.getByTestId('pick-stage')).toBeVisible();
    // A page of its own, without the app's bars: the whole screen is for fingers.
    await expect(page.getByTestId('nav-roll')).toHaveCount(0);
    // The session's players can be picked from without touching the screen.
    await page.getByTestId('pick-players').click();
    await expect(rings(page)).toHaveCount(2);
    await expect(winners(page)).toHaveCount(1);
    await expect(page.getByTestId('pick-announcement')).toHaveText(
      /^(Ana \(red\)|Ben \(blue\)) starts\.$/,
    );
    await page.getByTestId('pick-exit').click();
    await expect(page.getByTestId('pick-link')).toBeVisible();
  });

  test('picks from a number without touch, for keyboards and screen readers', async ({
    page,
  }) => {
    await openPicker(page);
    await page.getByTestId('pick-count').fill('5');
    await page.getByTestId('pick-count').press('Enter');
    await expect(rings(page)).toHaveCount(5);
    await expect(winners(page)).toHaveCount(1);
    await expect(stage(page)).toHaveAttribute('data-phase', 'result');
    await expect(page.getByTestId('pick-announcement')).toHaveText(
      /^Player in (red|blue|yellow|green|pink) starts\.$/,
    );
    // Out of range: the button says no.
    await page.getByTestId('pick-count').fill('11');
    await expect(page.getByTestId('pick-now')).toBeDisabled();
  });

  test('deals balanced teams', async ({ page }) => {
    await openPicker(page);
    await page.getByTestId('pick-mode').getByText('Teams').click();
    await page
      .getByTestId('pick-teams')
      .getByRole('button', { name: '3' })
      .click();
    await page.getByTestId('pick-count').fill('7');
    await page.getByTestId('pick-now').click();
    await expect(rings(page)).toHaveCount(7);
    const teams = await rings(page).evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('data-team')),
    );
    const sizes = ['red', 'blue', 'yellow'].map(
      (team) => teams.filter((t) => t === team).length,
    );
    expect(sizes.sort()).toEqual([2, 2, 3]);
    await expect(page.getByTestId('pick-announcement')).toContainText(
      'Teams: Team A (red):',
    );
  });

  test('places fingers with mouse clicks on a desktop', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has fingers');
    await openPicker(page);
    const points = await spots(page, 3);
    for (const [, x, y] of points) await page.mouse.click(x, y);
    await expect(rings(page)).toHaveCount(3);
    // A second click on a placed finger takes it away again, and the wait starts over.
    await page.mouse.click(points[2][1], points[2][2]);
    await expect(rings(page)).toHaveCount(2);
    await expect(stage(page)).toHaveAttribute('data-phase', 'countdown', {
      timeout: ROUND,
    });
    await expect(stage(page)).toHaveAttribute('data-phase', 'result', {
      timeout: ROUND,
    });
    await expect(winners(page)).toHaveCount(1);
    // The theme's effect fires.
    await expect(page.getByTestId('pick-effect')).toHaveAttribute(
      'data-firing',
      'true',
    );
    // A click after the result starts a new round.
    await page.mouse.click(points[0][1], points[0][2]);
    await expect(rings(page)).toHaveCount(1);
    await expect(stage(page)).toHaveAttribute('data-phase', 'idle');
  });

  test('picks the firing effect by the theme on <html>', async ({ page }) => {
    await openPicker(page);
    const effect = page.getByTestId('pick-effect');
    await expect(effect).toHaveAttribute('data-effect', 'shockwave');
    for (const [attribute, value, expected] of [
      ['data-palette', 'aurora', 'ribbons'],
      ['data-palette', 'midnight', 'starburst'],
      ['data-skin', 'dragon', 'dragonfire'],
      ['data-pick-effect', 'confetti', 'confetti'],
    ] as const) {
      await page.evaluate(
        ([name, v]) => document.documentElement.setAttribute(name, v),
        [attribute, value],
      );
      await expect(effect).toHaveAttribute('data-effect', expected);
    }
  });

  test.describe('with fingers', () => {
    test.beforeEach(({ isMobile }) => {
      test.skip(!isMobile, 'multi-touch needs a touch screen');
    });

    test('counts down once the fingers keep still and picks exactly one', async ({
      page,
    }) => {
      await openPicker(page);
      const fingers = await Fingers.on(page);
      const points = await spots(page, 3);
      await fingers.place(...points);
      await expect(rings(page)).toHaveCount(3);
      await expect(stage(page)).toHaveAttribute('data-phase', 'settling');
      await expect(page.getByTestId('pick-status')).toHaveText(
        '3 fingers – keep still …',
      );
      // A ring follows its finger.
      const [id, x, y] = points[0];
      await fingers.move(id, x + 30, y + 10);
      await expect(rings(page).first()).toHaveAttribute(
        'style',
        /translate\(\d+(\.\d+)?px, \d+(\.\d+)?px\)/,
      );
      await expect(stage(page)).toHaveAttribute('data-phase', 'countdown', {
        timeout: ROUND,
      });
      await expect(stage(page)).toHaveAttribute('data-phase', 'result', {
        timeout: ROUND,
      });
      await expect(winners(page)).toHaveCount(1);
      await expect(
        page.locator('[data-testid=pick-finger][data-out]'),
      ).toHaveCount(2);
      const colour = await winners(page).getAttribute('data-colour');
      await expect(page.getByTestId('pick-announcement')).toHaveText(
        `Player in ${colour} starts.`,
      );

      // Lifting keeps the result; touching again once all are up starts over.
      await fingers.lift(0, 1);
      await expect(
        page.locator('[data-testid=pick-finger][data-lifted]'),
      ).toHaveCount(2);
      await expect(page.getByTestId('pick-status')).toHaveText(
        `Player in ${colour} starts.`,
      );
      await fingers.lift(2);
      await expect(winners(page)).toHaveCount(1);
      await fingers.place([5, points[1][1], points[1][2]]);
      await expect(rings(page)).toHaveCount(1);
      await expect(winners(page)).toHaveCount(0);
      await expect(stage(page)).toHaveAttribute('data-phase', 'idle');
    });

    test('starts the wait again when a finger joins or leaves', async ({
      page,
    }) => {
      await openPicker(page);
      const fingers = await Fingers.on(page);
      const points = await spots(page, 4);
      await fingers.place(points[0], points[1]);
      await expect(stage(page)).toHaveAttribute('data-phase', 'countdown', {
        timeout: ROUND,
      });
      await fingers.place(points[2]);
      await expect(stage(page)).toHaveAttribute('data-phase', 'settling');
      await expect(rings(page)).toHaveCount(3);
      await expect(stage(page)).toHaveAttribute('data-phase', 'countdown', {
        timeout: ROUND,
      });
      await fingers.lift(2);
      await expect(stage(page)).toHaveAttribute('data-phase', 'settling');
      await expect(rings(page)).toHaveCount(2);
      // One finger alone is not a round.
      await fingers.lift(1);
      await expect(stage(page)).toHaveAttribute('data-phase', 'idle');
      await page.waitForTimeout(4_000);
      await expect(stage(page)).toHaveAttribute('data-phase', 'idle');
      await expect(winners(page)).toHaveCount(0);
    });

    test('assigns a full turn order, numbers on the rings', async ({
      page,
    }) => {
      await openPicker(page);
      await page.getByTestId('pick-mode').getByText('Turn order').click();
      const fingers = await Fingers.on(page);
      await fingers.place(...(await spots(page, 4)));
      await expect(stage(page)).toHaveAttribute('data-phase', 'result', {
        timeout: ROUND,
      });
      const ranks = await rings(page).evaluateAll((elements) =>
        elements.map((element) => Number(element.getAttribute('data-rank'))),
      );
      expect([...ranks].sort()).toEqual([1, 2, 3, 4]);
      await expect(winners(page)).toHaveCount(1);
      await expect(page.getByTestId('pick-announcement')).toHaveText(
        /^Turn order: 1\. Player in \w+, 2\. Player in \w+, 3\. Player in \w+, 4\. Player in \w+\.$/,
      );
    });

    test('takes ten fingers at once, each in a colour of its own', async ({
      page,
    }) => {
      await openPicker(page);
      const fingers = await Fingers.on(page);
      await fingers.place(...(await spots(page, 10)));
      await expect(rings(page)).toHaveCount(10);
      const colours = await rings(page).evaluateAll((elements) =>
        elements.map((element) => element.getAttribute('data-colour')),
      );
      expect(new Set(colours).size).toBe(10);
      await expect(stage(page)).toHaveAttribute('data-phase', 'result', {
        timeout: ROUND,
      });
      await expect(winners(page)).toHaveCount(1);
    });
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('marks the winner without particles', async ({ page }) => {
      await openPicker(page);
      await expect(page.getByTestId('pick-effect')).toHaveCount(0);
      await page.getByTestId('pick-count').fill('3');
      await page.getByTestId('pick-now').click();
      await expect(winners(page)).toHaveCount(1);
      // No pulsing: the winner's ring stands still.
      const animation = await winners(page)
        .locator('div')
        .nth(2)
        .evaluate((element) => getComputedStyle(element).animationName);
      expect(animation).toBe('none');
    });
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`has no WCAG violations, waiting and with a result, ${colorScheme} theme`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await openPicker(page);
      await page.waitForLoadState('networkidle');
      await expectNoViolations(page);
      await page.getByTestId('pick-mode').getByText('Turn order').click();
      await page.getByTestId('pick-count').fill('4');
      await page.getByTestId('pick-now').click();
      await expect(rings(page)).toHaveCount(4);
      await expectNoViolations(page);
    });
  }
});
