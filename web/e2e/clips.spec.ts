import { readFile } from 'node:fs/promises';

import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import {
  enableFeature,
  expect,
  storedRecords,
  test,
  whenReady,
} from './fixture';

// Clips record the 3D dice, which fly only when motion is welcome (playwright.config.ts reduces it for the rest).
test.use({ reducedMotion: 'no-preference' });

/** Whether this browser can draw the dice at all; without WebGL there is no throw to record. */
async function hasWebGL(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.createElement('canvas').getContext('webgl2') !== null,
  );
}

/** Shaders compile on a software GPU first, then the throw, then the end card: give it time. */
const CLIP = { timeout: 30_000 };

/** The clip's captions: the end card's text, as the preview's track has loaded it. */
async function captions(page: Page): Promise<string> {
  return page
    .getByTestId('clip-preview')
    .locator('track')
    .evaluate(
      (track: HTMLTrackElement) =>
        new Promise<string>((resolve) => {
          const read = () =>
            resolve(
              [...(track.track.cues ?? [])]
                .map((cue) => (cue as VTTCue).text)
                .join('\n'),
            );
          // A default track loads by itself; its cues are there once it has.
          if (track.readyState === HTMLTrackElement.LOADED) read();
          else track.addEventListener('load', read, { once: true });
          track.track.mode = 'hidden';
        }),
    );
}

/** Arms the recorder, rolls and waits for the clip. */
async function recordRoll(page: Page, pool: string) {
  await page.getByTestId('pool-builder-input').fill(pool);
  await page.getByTestId('clip-arm').click();
  await expect(page.getByTestId('clip-armed')).toBeVisible();
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('dice-3d')).toBeVisible(CLIP);
  await expect(page.getByTestId('clip-preview')).toBeVisible(CLIP);
  await expect(page.getByTestId('clip-status')).toHaveText(
    'Your clip is ready.',
  );
}

test.describe('roll clips', () => {
  test.beforeEach(() => test.slow());

  test('are off until switched on', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('roll-button')).toBeVisible();
    await expect(page.getByTestId('clip-card')).toHaveCount(0);
  });

  test('record the next roll as a video with its result, offered to save', async ({
    page,
  }) => {
    await enableFeature(page, 'rollClips');
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await recordRoll(page, '2d6');

    // A video of the throw, made on the device.
    const preview = page.getByTestId('clip-preview');
    expect(await preview.getAttribute('data-type')).toMatch(
      /^video\/(webm|mp4)$/,
    );
    expect(Number(await preview.getAttribute('data-size'))).toBeGreaterThan(0);
    // Its end card names the result the page shows.
    const total = await page.getByTestId('roll-total').textContent();
    const text = await captions(page);
    expect(text).toContain(`2d6 · ${total} · `);
    expect(text).toContain('Exactly this: ');

    await new AxeBuilder({ page })
      .include('[data-testid="clip-card"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
      .then(({ violations }) =>
        expect(violations.map((violation) => violation.id)).toEqual([]),
      );

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('clip-save').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^dicebuddy-roll-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d\.(webm|mp4)$/,
    );
    const bytes = await readFile((await download.path())!);
    expect(bytes.length).toBeGreaterThan(0);
    // A real video file: WebM's EBML header or MP4's ftyp box.
    const webm = bytes.subarray(0, 4).toString('hex') === '1a45dfa3';
    const mp4 = bytes.subarray(4, 8).toString('latin1') === 'ftyp';
    expect(webm || mp4).toBe(true);
    await expect(page.getByTestId('clip-status')).toHaveText(
      'Saved as a video.',
    );

    // Done with it: the card offers the next recording again.
    await page.getByTestId('clip-discard').click();
    await expect(page.getByTestId('clip-arm')).toBeVisible();
  });

  test('end the clip where the dice land when they stay until the tap', async ({
    page,
  }) => {
    await enableFeature(page, 'rollClips');
    await page.goto('settings/');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('setting-dice-until-tap').click();
    await expect
      .poll(async () => {
        const [record] = await storedRecords<{
          value?: { diceUntilTap?: boolean };
        }>(page, 'settings');
        return record?.value?.diceUntilTap === true;
      })
      .toBe(true);
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2d6');
    await page.getByTestId('clip-arm').click();
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice).toHaveAttribute('data-state', 'resting', CLIP);
    // The clip is made while the dice still lie there: landing ends it and the end card follows (1.5 s), well before
    // the 8 s cap on a clip, which alone would end it more than 5 s after the landing.
    await expect(page.getByTestId('clip-preview')).toBeVisible({
      timeout: 4_000,
    });
    await expect(dice).toHaveAttribute('data-state', 'resting');
    await dice.click();
    await expect(dice).toHaveCount(0);
    const total = await page.getByTestId('roll-total').textContent();
    expect(await captions(page)).toContain(`2d6 · ${total} · `);
  });

  test('record a roll only when armed, and can be called off', async ({
    page,
  }) => {
    await enableFeature(page, 'rollClips');
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('clip-arm').click();
    await page.getByTestId('clip-cancel').click();
    await expect(page.getByTestId('clip-arm')).toBeVisible();
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('dice-3d')).toBeVisible(CLIP);
    await expect(page.getByTestId('dice-3d')).toHaveCount(0, CLIP);
    await expect(page.getByTestId('clip-preview')).toHaveCount(0);
    await expect(page.getByTestId('clip-recording')).toHaveCount(0);
  });

  test('never show the result of a hidden roll', async ({ page }) => {
    await enableFeature(page, ['rollClips', 'hiddenRolls']);
    await page.goto('./');
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    await page.getByTestId('hidden-switch').check();
    await recordRoll(page, '3d6');
    const text = await captions(page);
    expect(text).toContain('3d6 · ? · Rolled hidden');
    expect(text).not.toMatch(/Exactly|%/);
  });

  test('say so where the browser cannot record video', async ({ page }) => {
    await page.addInitScript(() => {
      // @ts-expect-error: a browser without MediaRecorder.
      delete window.MediaRecorder;
    });
    await enableFeature(page, 'rollClips');
    await page.goto('./');
    await expect(page.getByTestId('clip-unsupported')).toBeVisible();
    await expect(page.getByTestId('clip-arm')).toHaveCount(0);
  });

  test('tilt the tray: off until switched on, kept, and the dice still land showing the result', async ({
    page,
  }) => {
    await enableFeature(page, 'rollClips');
    // The visitor allows the motion sensors when asked. Without that, Chromium's headless shell (what CI runs) answers
    // the request with "prompt" rather than "granted", and the switch rightly stays off; the full browser grants it.
    await page
      .context()
      .grantPermissions(['accelerometer', 'gyroscope', 'magnetometer']);
    await page.goto('settings/');
    await whenReady(page);
    test.skip(!(await hasWebGL(page)), 'This browser has no WebGL 2.');
    const tilt = page.getByTestId('setting-tray-tilt');
    await expect(tilt).not.toBeChecked();
    // As in enableFeature: a tap that lands while the settings are still settling is tried again.
    await expect(() => tilt.check({ timeout: 2_000 })).toPass();
    await expect
      .poll(async () => {
        const [record] = await storedRecords<{
          value?: { trayTilt?: boolean };
        }>(page, 'settings');
        return record?.value?.trayTilt;
      })
      .toBe(true);
    await page.reload();
    await expect(page.getByTestId('setting-tray-tilt')).toBeChecked();

    // The phone held tilted to the right: the throw leans, and still shows what was rolled.
    await page.goto('./');
    await page.evaluate(() =>
      window.dispatchEvent(
        Object.assign(new Event('deviceorientation'), { beta: 30, gamma: 20 }),
      ),
    );
    await page.getByTestId('pool-builder-input').fill('1d6');
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice).toBeVisible(CLIP);
    const showing = await dice.getAttribute('data-showing');
    await expect(dice).toHaveCount(0, CLIP);
    await expect(page.getByTestId('roll-total')).toHaveText(showing!);
  });

  test.describe('under reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('explain that clips need the 3D dice', async ({ page }) => {
      await enableFeature(page, 'rollClips');
      await page.goto('./');
      await expect(page.getByTestId('clip-no3d')).toContainText(
        'animations are reduced',
      );
      await expect(page.getByTestId('clip-arm')).toHaveCount(0);
    });
  });
});
