import { enableFeature, expect, storedRecords, test } from './fixture';
import { fakePixelsDie } from './smartdiceFake';

// Also run against the live site after each deploy; see pages-deploy.yml.
const LIVE = { tag: '@live' };

test.describe('smart dice', () => {
  test(
    'a smart die connects, and its rolls land in the session and in a named die’s history',
    LIVE,
    async ({ page }) => {
      await page.addInitScript(fakePixelsDie);
      await enableFeature(page, ['smartDice', 'diceWorkshop']);
      await page.goto('dice/');
      await page.getByTestId('die-new').click();
      await page.getByTestId('die-name').fill('Red d20');
      await page.getByTestId('die-save').click();
      await expect(page.getByTestId('named-die')).toContainText('Red d20');

      await page.goto('./');
      await page.getByTestId('smart-connect').click();
      await expect(page.getByTestId('smart-die-name')).toHaveText('Crit');
      await expect(page.getByTestId('smart-die-status')).toHaveText(
        'Connected · Battery 87%',
      );

      // A roll of the die, as it lands: the result, its odds and where it came from, then the session log.
      await page.evaluate(() => window.smartDie.roll(19));
      await expect(page.getByTestId('roll-total')).toHaveText('20');
      await expect(page.getByTestId('odds-exactly')).toBeVisible();
      await expect(page.getByTestId('result-card')).toContainText(
        'From a smart die',
      );
      // Rolling and handling are no rolls: only "rolled" counts.
      await expect
        .poll(async () => (await storedRecords(page, 'rolls')).length)
        .toBe(1);

      // Linked to the named die, its next roll counts for that die.
      await page.getByTestId('smart-link').selectOption({ label: 'Red d20' });
      await expect
        .poll(async () => {
          const [settings] = await storedRecords<{
            value: { smartDiceLinks: Record<string, string> };
          }>(page, 'settings');
          return Object.keys(settings.value.smartDiceLinks);
        })
        .toEqual(['fake-pixel-1']);
      await page.evaluate(() => window.smartDie.roll(4));
      await expect(page.getByTestId('roll-total')).toHaveText('5');
      await expect
        .poll(async () =>
          (
            await storedRecords<{
              source: string;
              via?: string;
              dice: { dieId: string; face: number }[];
            }>(page, 'rolls')
          )
            .map((roll) => [
              roll.source,
              roll.via,
              roll.dice[0].dieId.startsWith('named:'),
              roll.dice[0].face,
            ])
            .sort((a, b) => Number(a[3]) - Number(b[3])),
        )
        .toEqual([
          ['manual', 'bluetooth', true, 5],
          ['manual', 'bluetooth', false, 20],
        ]);

      await page.getByTestId('nav-session').click();
      await expect(page.getByTestId('log-entry')).toHaveCount(2);
      await expect(page.getByTestId('log-entry').first()).toContainText(
        'smart die',
      );

      // Moving around the app keeps the die connected; one that drops out is fetched back by itself.
      await page.getByTestId('nav-roll').click();
      await expect(page.getByTestId('smart-die-name')).toHaveText('Crit');
      await page.evaluate(() => window.smartDie.drop());
      await expect(page.getByTestId('smart-die-status')).toContainText(
        'Reconnecting',
      );
      await expect(page.getByTestId('smart-die-status')).toContainText(
        'Connected',
      );
      await page.getByTestId('smart-disconnect').click();
      await expect(page.getByTestId('smart-die')).toHaveCount(0);
    },
  );

  test('a browser without Web Bluetooth gets a clear message, no error', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'bluetooth', {
        configurable: true,
        value: undefined,
      });
    });
    await enableFeature(page, 'smartDice');
    await page.goto('./');
    await expect(page.getByTestId('smart-unsupported')).toContainText(
      'Chrome or Edge',
    );
    await expect(page.getByTestId('smart-connect')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('switched off, the Roll page has no smart dice', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('roll-button')).toBeVisible();
    await expect(page.getByTestId('smart-dice')).toHaveCount(0);
  });
});
