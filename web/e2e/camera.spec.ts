import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import { decodePng } from '../src/camera/png';
import { enableFeature, expect, storedRecords, test } from './fixture';
import { expectNoViolations } from './axe';

// Also run against the live site after each deploy; see pages-deploy.yml.
const LIVE = { tag: '@live' };

/**
 * Chromium's fake camera plays a file: e2e/camera-dice.png (three white dice showing 4, 2 and 5 from left to right,
 * made by scripts/make-dice-images.mjs), turned into the one-frame Y4M video it reads (YUV 4:2:0, full range).
 */
function fakeCameraFile(): string {
  const image = decodePng(
    readFileSync(join(__dirname, 'camera-dice.png')),
    (data) => inflateSync(data),
  );
  const { width, height, data } = image;
  const y = Buffer.alloc(width * height);
  const u = Buffer.alloc((width / 2) * (height / 2));
  const v = Buffer.alloc((width / 2) * (height / 2));
  const rgb = (i: number) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = rgb(i);
    y[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }
  for (let cy = 0; cy < height / 2; cy++)
    for (let cx = 0; cx < width / 2; cx++) {
      let [r, g, b] = [0, 0, 0];
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        const [pr, pg, pb] = rgb((cy * 2 + dy) * width + cx * 2 + dx);
        r += pr / 4;
        g += pg / 4;
        b += pb / 4;
      }
      const at = cy * (width / 2) + cx;
      u[at] = Math.round(-0.168736 * r - 0.331264 * g + 0.5 * b + 128);
      v[at] = Math.round(0.5 * r - 0.418688 * g - 0.081312 * b + 128);
    }
  const file = join(
    mkdtempSync(join(tmpdir(), 'dicebuddy-camera-')),
    'dice.y4m',
  );
  writeFileSync(
    file,
    Buffer.concat([
      Buffer.from(
        `YUV4MPEG2 W${width} H${height} F30:1 Ip A1:1 C420jpeg\nFRAME\n`,
      ),
      y,
      u,
      v,
    ]),
  );
  return file;
}

const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH;
test.use({
  // The full Chromium, not the headless shell Playwright runs headless by default: the shell has no camera permission
  // of its own and turns every getUserMedia down with NotSupportedError, so no camera would ever start, and none
  // would be refused for want of permission either. `npx playwright install chromium` fetches both.
  channel: 'chromium',
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${fakeCameraFile()}`,
    ],
    ...(executablePath ? { executablePath } : {}),
  },
});

/** Every camera stream the page opened, kept so a test can see whether its tracks were stopped. */
function recordStreams() {
  const streams: MediaStream[] = [];
  const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    const stream = await open(constraints);
    streams.push(stream);
    return stream;
  };
  Object.assign(window, {
    liveTracks: () =>
      streams
        .flatMap((s) => s.getTracks())
        .filter((t) => t.readyState === 'live').length,
  });
}

declare global {
  interface Window {
    liveTracks(): number;
  }
}

test.describe('camera dice reader', () => {
  test(
    'reads the dice, takes a correction and saves them as a roll; the camera stops on leaving',
    LIVE,
    async ({ page, context }) => {
      await context.grantPermissions(['camera']);
      await page.addInitScript(recordStreams);
      await enableFeature(page, 'cameraReader');
      await page.goto('./');
      await page.getByTestId('camera-start').click();
      await expect
        .poll(() =>
          page
            .getByTestId('camera-video')
            .evaluate((video: HTMLVideoElement) => video.videoWidth),
        )
        .toBeGreaterThan(0);
      await page.getByTestId('camera-read').click();

      const dice = page.getByTestId('camera-die');
      await expect(dice).toHaveText(['4', '2', '5']);
      await expect(page.getByTestId('camera-result')).toContainText('4, 2, 5');
      await expect(dice.nth(1)).toHaveAccessibleName(
        'Die 2: 2. Tap to change.',
      );
      await expectNoViolations(page, {
        include: '[data-testid="camera-card"]',
      });

      // One tap corrects a die: 2 becomes 3.
      await dice.nth(1).click();
      await expect(dice).toHaveText(['4', '3', '5']);
      await page.getByTestId('camera-save').click();
      await expect(page.getByTestId('roll-total')).toHaveText('12');
      await expect(page.getByTestId('result-card')).toContainText(
        'Read with the camera',
      );
      await expect
        .poll(async () =>
          (
            await storedRecords<{
              source: string;
              via?: string;
              dice: { face: number }[];
            }>(page, 'rolls')
          ).map((roll) => [
            roll.source,
            roll.via,
            roll.dice.map((d) => d.face),
          ]),
        )
        .toEqual([['manual', 'camera', [4, 3, 5]]]);

      // Back to the live picture for the next roll; leaving the page lets the camera go.
      await expect(page.getByTestId('camera-read')).toBeVisible();
      expect(await page.evaluate(() => window.liveTracks())).toBe(1);
      await page.getByTestId('nav-session').click();
      // On a wide screen the Roll page lists the rolls too: the Session page must have taken over first.
      await expect(page).toHaveURL(/\/session\/$/);
      await expect(page.getByTestId('log-entry')).toContainText('camera');
      expect(await page.evaluate(() => window.liveTracks())).toBe(0);
    },
  );

  test('the test bench takes what the camera reads', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['camera']);
    await enableFeature(page, ['cameraReader', 'diceWorkshop']);
    await page.goto('dice/#bench');
    await page.getByTestId('bench-camera').getByTestId('camera-start').click();
    await expect
      .poll(() =>
        page
          .getByTestId('camera-video')
          .evaluate((video: HTMLVideoElement) => video.videoWidth),
      )
      .toBeGreaterThan(0);
    await page.getByTestId('camera-read').click();
    await expect(page.getByTestId('camera-die')).toHaveText(['4', '2', '5']);
    await page.getByTestId('camera-save').click();
    await expect
      .poll(async () =>
        (await storedRecords<{ dice: { face: number }[] }>(page, 'rolls'))
          .map((roll) => roll.dice[0].face)
          .sort(),
      )
      .toEqual([2, 4, 5]);
    // Stopped by hand, the camera is let go at once.
    await page.getByTestId('camera-stop').click();
    await expect(page.getByTestId('camera-video')).toHaveCount(0);
    await expect(page.getByTestId('camera-start')).toBeVisible();
  });

  test('a refused camera gets a helpful message', async ({ page }) => {
    // No permission granted: the browser refuses, as when someone taps "Block".
    await enableFeature(page, 'cameraReader');
    await page.goto('./');
    await page.getByTestId('camera-start').click();
    await expect(page.getByTestId('camera-problem')).toContainText(
      "Allow the camera for this site in your browser's settings",
    );
    await expect(page.getByTestId('camera-start')).toBeEnabled();
  });

  test('switched off, the Roll page has no camera', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('roll-button')).toBeVisible();
    await expect(page.getByTestId('camera-card')).toHaveCount(0);
  });
});
