import type { Page } from '@playwright/test';

import { SOUND_PACK_IDS } from '../src/feedback/packs';

import { expect, storedRecords, test } from './fixture';

/** Settings are saved in the background: wait until the database holds them before leaving the page. */
async function settingsStored(
  page: Page,
  check: (settings: Record<string, unknown>) => boolean,
) {
  await expect
    .poll(async () => {
      const [record] = await storedRecords<{
        value?: Record<string, unknown>;
      }>(page, 'settings');
      return check(record?.value ?? {});
    })
    .toBe(true);
}

interface SoundLog {
  contexts: number;
  resumes: number;
  starts: number[];
  pans: number[];
  vibrations: number[][];
}

/**
 * A stand-in AudioContext that records what is scheduled instead of playing it, and a recording navigator.vibrate:
 * the suite checks what the app asks for, on any machine, sound card or not.
 */
async function stubAudio(page: Page) {
  await page.addInitScript(() => {
    const log: SoundLog = {
      contexts: 0,
      resumes: 0,
      starts: [],
      pans: [],
      vibrations: [],
    };
    (window as unknown as { __sound: SoundLog }).__sound = log;
    const param = () => ({ value: 0, setTargetAtTime() {} });
    class Node {
      connect<T>(target: T): T {
        return target;
      }
      disconnect() {}
    }
    class StubContext {
      currentTime = 0;
      sampleRate = 48000;
      state = 'suspended';
      destination = new Node();
      constructor() {
        log.contexts++;
      }
      async resume() {
        log.resumes++;
        this.state = 'running';
      }
      createBuffer(_channels: number, length: number) {
        return { length, copyToChannel() {} };
      }
      createBufferSource() {
        return Object.assign(new Node(), {
          buffer: null,
          playbackRate: param(),
          onended: null,
          start(when: number) {
            log.starts.push(when);
          },
        });
      }
      createBiquadFilter() {
        return Object.assign(new Node(), {
          type: 'lowpass',
          frequency: param(),
          Q: param(),
        });
      }
      createGain() {
        return Object.assign(new Node(), { gain: param() });
      }
      createStereoPanner() {
        const pan = {
          set value(value: number) {
            log.pans.push(value);
          },
        };
        return Object.assign(new Node(), { pan });
      }
      createDynamicsCompressor() {
        return Object.assign(new Node(), {
          threshold: param(),
          knee: param(),
          ratio: param(),
          attack: param(),
          release: param(),
        });
      }
    }
    Object.defineProperty(window, 'AudioContext', { value: StubContext });
    Object.defineProperty(navigator, 'vibrate', {
      value: (pattern: number[]) => {
        log.vibrations.push(pattern);
        return true;
      },
    });
  });
}

const soundLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sound: SoundLog }).__sound);

/** Whether the roll just made came out rare: then the celebration buzzes too (components/fx/RareCelebration.tsx). */
async function rare(page: Page): Promise<boolean> {
  return (await page.getByTestId('rare-callout').count()) > 0;
}

test.describe('sound and haptics', () => {
  test.beforeEach(async ({ page }) => {
    await stubAudio(page);
  });

  test('the sound settings are there with sound on, and start calm', async ({
    page,
  }) => {
    await page.goto('settings/');
    await expect(page.getByTestId('setting-sound')).toBeChecked();
    await expect(page.getByTestId('setting-sound-pack')).toBeVisible();
    await expect(
      page.getByTestId('setting-sound-pack').getByRole('radio'),
    ).toHaveCount(SOUND_PACK_IDS.length);
    await expect(page.getByTestId('sound-pack-classic')).toBeChecked();
    await expect(page.getByTestId('setting-sound-volume')).toHaveValue('80');
    await expect(page.getByTestId('setting-result-cues')).not.toBeChecked();
    await expect(page.getByTestId('setting-vibration')).toBeChecked();

    await page.getByTestId('setting-sound').uncheck();
    await expect(page.getByTestId('setting-sound-pack')).toHaveCount(0);
    await expect(page.getByTestId('sound-preview')).toHaveCount(0);
  });

  test('pack, volume and result cues are kept across a reload', async ({
    page,
  }) => {
    await page.goto('settings/');
    // Set, stored, then read back after a reload.
    await expect(async () => {
      await page.getByTestId('sound-pack-stone').check();
      await page.getByTestId('setting-sound-volume').fill('40');
      await page.getByTestId('setting-result-cues').check();
      await settingsStored(
        page,
        (settings) =>
          settings.soundPack === 'stone' &&
          settings.soundVolume === 0.4 &&
          settings.resultCues === true,
      );
      await page.reload();
      await expect(page.getByTestId('sound-pack-stone')).toBeChecked({
        timeout: 2_000,
      });
      await expect(page.getByTestId('setting-sound-volume')).toHaveValue('40', {
        timeout: 2_000,
      });
      await expect(page.getByTestId('setting-result-cues')).toBeChecked({
        timeout: 2_000,
      });
    }).toPass();
    await expect(page.getByText('40%')).toBeVisible();
  });

  test('the preview plays the chosen pack from the tap, and silent plays nothing', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('settings/');
    await page.getByTestId('sound-pack-glass').check();
    await page.getByTestId('sound-preview').click();
    await expect
      .poll(async () => (await soundLog(page)).starts.length)
      .toBeGreaterThan(3);
    const log = await soundLog(page);
    expect(log.contexts).toBe(1);
    expect(log.resumes).toBeGreaterThanOrEqual(1);
    expect(log.pans.every((pan) => pan >= -1 && pan <= 1)).toBe(true);

    await page.getByTestId('sound-pack-silent').check();
    const before = (await soundLog(page)).starts.length;
    await page.getByTestId('sound-preview').click();
    expect((await soundLog(page)).starts.length).toBe(before);
    expect(errors).toEqual([]);
  });

  test.describe('with motion', () => {
    // The rest of the suite rolls under reduced motion (playwright.config.ts), where nothing vibrates.
    test.use({ reducedMotion: 'no-preference' });

    test('a roll clatters in the chosen pack and taps along', async ({
      page,
    }) => {
      await page.goto('settings/');
      await page.getByTestId('sound-pack-wood').check();
      // The numbers-only roll: the 3D dice bring their own clatter (below).
      await page.getByTestId('setting-dice3d').uncheck();
      await settingsStored(
        page,
        (settings) =>
          settings.soundPack === 'wood' && settings.dice3d === false,
      );
      await page.goto('./');
      await page.getByTestId('pool-builder-input').fill('3d6');
      await page.getByTestId('roll-button').click();
      await expect(page.getByTestId('roll-total')).toBeVisible();
      const log = await soundLog(page);
      expect(log.starts.length).toBeGreaterThan(3);
      // A rare total also gets the celebration's own buzz, after the taps.
      expect(log.vibrations).toHaveLength((await rare(page)) ? 2 : 1);
      const [pattern] = log.vibrations;
      expect(pattern.length % 2).toBe(1);
      expect(pattern.every((ms) => ms > 0)).toBe(true);
    });

    test('the 3D dice clatter in the chosen pack as they land, and tap along', async ({
      page,
    }) => {
      test.slow();
      await page.goto('./');
      const webgl = await page.evaluate(
        () => document.createElement('canvas').getContext('webgl2') !== null,
      );
      test.skip(!webgl, 'This browser cannot draw the 3D dice.');
      await page.getByTestId('pool-builder-input').fill('3d6');
      await page.getByTestId('roll-button').click();
      // The landing on a software GPU can take a few seconds.
      await expect(page.getByTestId('roll-total')).toBeVisible({
        timeout: 15_000,
      });
      await expect
        .poll(async () => (await soundLog(page)).starts.length)
        .toBeGreaterThan(2);
      const celebrated = await rare(page);
      await expect
        .poll(async () => (await soundLog(page)).vibrations.length)
        .toBe(celebrated ? 2 : 1);
    });
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('a roll still sounds but does not vibrate', async ({ page }) => {
      await page.goto('./');
      await page.getByTestId('roll-button').click();
      await expect(page.getByTestId('roll-total')).toBeVisible();
      const log = await soundLog(page);
      expect(log.starts.length).toBeGreaterThan(0);
      expect(log.vibrations).toEqual([]);
    });
  });

  test('sound off: a roll schedules nothing', async ({ page }) => {
    await page.goto('settings/');
    await page.getByTestId('setting-sound').uncheck();
    await settingsStored(page, (settings) => settings.sound === false);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    expect((await soundLog(page)).starts).toEqual([]);
  });
});

test('the preview and a roll run on the real Web Audio API without an error', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('settings/');
  for (const pack of ['wood', 'metal', 'classic'] as const) {
    await page.getByTestId(`sound-pack-${pack}`).check();
    await page.getByTestId('sound-preview').click();
  }
  await page.getByTestId('setting-result-cues').check();
  await settingsStored(page, (settings) => settings.resultCues === true);
  await page.goto('./');
  await page.getByTestId('roll-button').click();
  await expect(page.getByTestId('roll-total')).toBeVisible();
  expect(errors).toEqual([]);
});
