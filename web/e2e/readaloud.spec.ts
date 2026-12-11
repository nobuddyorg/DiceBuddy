import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { enableFeature, expect, storedRecords, test } from './fixture';

interface Spoken {
  text: string;
  voice?: string;
  lang: string;
  rate: number;
}

interface SpeechLog {
  spoken: Spoken[];
  cancels: number;
}

interface StubVoice {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
}

/** An English voice on the device, an English one in the cloud (marked the system default), and a German one. */
const VOICES: StubVoice[] = [
  {
    voiceURI: 'cloud-en',
    name: 'Cloud English',
    lang: 'en-US',
    localService: false,
    default: true,
  },
  {
    voiceURI: 'local-en',
    name: 'Ada',
    lang: 'en-GB',
    localService: true,
    default: false,
  },
  {
    voiceURI: 'local-en-2',
    name: 'Ben',
    lang: 'en-US',
    localService: true,
    default: false,
  },
  {
    voiceURI: 'local-de',
    name: 'Clara',
    lang: 'de-DE',
    localService: true,
    default: false,
  },
];

/**
 * A stand-in speechSynthesis that writes down what it is asked to say instead of saying it: the suite checks the words,
 * the voice and the speed, on any machine, with or without voices. Its voices arrive a moment late, as in Chrome.
 */
async function stubSpeech(page: Page, voices: StubVoice[] = VOICES) {
  await page.addInitScript((voices) => {
    const log: SpeechLog = { spoken: [], cancels: 0 };
    (window as unknown as { __speech: SpeechLog }).__speech = log;
    let loaded: StubVoice[] = [];
    const synthesis = Object.assign(new EventTarget(), {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => loaded,
      speak(utterance: {
        text: string;
        voice: StubVoice | null;
        lang: string;
        rate: number;
      }) {
        log.spoken.push({
          text: utterance.text,
          voice: utterance.voice?.voiceURI,
          lang: utterance.lang,
          rate: utterance.rate,
        });
      },
      cancel() {
        log.cancels++;
      },
      pause() {},
      resume() {},
    });
    setTimeout(() => {
      loaded = voices;
      synthesis.dispatchEvent(new Event('voiceschanged'));
    }, 50);
    class Utterance extends EventTarget {
      voice: StubVoice | null = null;
      lang = '';
      rate = 1;
      pitch = 1;
      volume = 1;
      constructor(public text: string) {
        super();
      }
    }
    Object.defineProperty(window, 'speechSynthesis', {
      value: synthesis,
      configurable: true,
    });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: Utterance,
      configurable: true,
    });
  }, voices);
}

const speech = (page: Page) =>
  page.evaluate(() => (window as unknown as { __speech: SpeechLog }).__speech);
const spoken = async (page: Page) =>
  (await speech(page)).spoken.map((entry) => entry.text);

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

/** Settings → Feedback → Read results aloud, on. */
async function switchOn(page: Page) {
  await page.goto('settings/');
  await page.getByTestId('setting-read-aloud').check();
  await settingsStored(page, (settings) => settings.readAloud === true);
}

/** The faces and the total as the Roll page shows them, from its live region: "Rolled 3, 5. Total 8, chance …". */
async function shown(page: Page) {
  const text =
    (await page.getByTestId('roll-announcement').textContent()) ?? '';
  const [, faces, total] = /Rolled ([^.]*)\. Total (\d+),/.exec(text) ?? [];
  return { faces: faces.split(', '), total };
}

test.describe('reading results aloud', () => {
  test('is off by default: a roll says nothing', async ({ page }) => {
    await stubSpeech(page);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.waitForTimeout(200);
    expect(await speech(page)).toEqual({ spoken: [], cancels: 0 });
    await page.goto('settings/');
    await expect(page.getByTestId('setting-read-aloud')).not.toBeChecked();
    await expect(page.getByTestId('read-aloud-options')).toHaveCount(0);
  });

  test('reads the total and its chance with a voice on the device, then each die when asked', async ({
    page,
  }) => {
    await stubSpeech(page);
    await switchOn(page);
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('2d6');
    await page.getByTestId('roll-button').click();
    await expect.poll(() => spoken(page)).toHaveLength(1);
    const { total, faces } = await shown(page);
    const [said] = (await speech(page)).spoken;
    expect(said.text).toMatch(
      new RegExp(
        `^Total ${total}\\. Chance of exactly this: \\d+(\\.\\d)? percent\\.$`,
      ),
    );
    // Never the cloud voice, though the browser calls it the default: the result would leave the device.
    expect(said).toMatchObject({ voice: 'local-en', lang: 'en-GB', rate: 1 });

    await page.goto('settings/');
    await page.getByTestId('setting-read-aloud-dice').check();
    await settingsStored(page, (settings) => settings.readAloudDice === true);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect.poll(() => spoken(page)).toHaveLength(1);
    const now = await shown(page);
    expect((await spoken(page))[0]).toContain(
      `Total ${now.total}. 2 dice: ${now.faces[0]} and ${now.faces[1]}. Chance`,
    );
    expect(faces).toHaveLength(2);
  });

  test('reads a modifier after the dice, so the total adds up', async ({
    page,
  }) => {
    await stubSpeech(page);
    await switchOn(page);
    await page.getByTestId('setting-read-aloud-dice').check();
    await settingsStored(page, (settings) => settings.readAloudDice === true);
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('1d6-2');
    await page.getByTestId('roll-button').click();
    await expect.poll(() => spoken(page)).toHaveLength(1);
    const face = Number(
      /^Rolled (\d+)/.exec(
        (await page.getByTestId('roll-announcement').textContent()) ?? '',
      )?.[1],
    );
    expect((await spoken(page))[0]).toMatch(
      new RegExp(`^Total ${face - 2}\\. 1 die: ${face}, minus 2\\. Chance`),
    );
  });

  test('never reads a hidden roll, not even once it is uncovered, and a new roll silences the last one', async ({
    page,
  }) => {
    await stubSpeech(page);
    await enableFeature(page, 'hiddenRolls');
    await switchOn(page);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect.poll(() => spoken(page)).toHaveLength(1);
    const before = (await speech(page)).cancels;

    await page.getByTestId('hidden-switch').check();
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('hidden-result')).toBeVisible();
    // The roll before is cut short as the hidden one starts, and nothing new is said.
    await expect
      .poll(async () => (await speech(page)).cancels)
      .toBe(before + 1);
    await page.getByTestId('hidden-result').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.waitForTimeout(200);
    expect(await spoken(page)).toHaveLength(1);
  });

  test('reads in German with a German voice, at the chosen speed and voice', async ({
    page,
  }) => {
    await stubSpeech(page);
    await switchOn(page);
    await page.getByTestId('language-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    const voice = page.getByTestId('setting-read-aloud-voice');
    // Only the voices on the device that speak the language are offered.
    await expect(voice.locator('option')).toHaveText([
      'Automatisch',
      'Clara (de-DE)',
    ]);
    await page.getByTestId('language-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(voice.locator('option')).toHaveText([
      'Automatic',
      'Ada (en-GB)',
      'Ben (en-US)',
    ]);
    await voice.selectOption('local-en-2');
    await page.getByTestId('setting-read-aloud-rate').fill('15');
    await expect(page.getByText('1.5×')).toBeVisible();
    await page.getByTestId('read-aloud-preview').click();
    await expect
      .poll(async () => (await speech(page)).spoken)
      .toEqual([
        {
          text: 'Total 7. Chance of exactly this: 16.7 percent.',
          voice: 'local-en-2',
          lang: 'en-US',
          rate: 1.5,
        },
      ]);
    await settingsStored(
      page,
      (settings) =>
        settings.readAloudVoice === 'local-en-2' &&
        settings.readAloudRate === 1.5,
    );

    await page.getByTestId('language-toggle').click();
    await page.goto('./');
    await page.getByTestId('pool-builder-input').fill('1d6');
    await page.getByTestId('roll-button').click();
    await expect.poll(() => spoken(page)).toHaveLength(1);
    const [said] = (await speech(page)).spoken;
    expect(said).toMatchObject({ voice: 'local-de', lang: 'de-DE', rate: 1.5 });
    expect(said.text).toMatch(
      /^Summe [1-6]\. Chance auf genau das: 16,7 Prozent\.$/,
    );
  });

  test('says nothing and tells why when the device has no voice of its own', async ({
    page,
  }) => {
    await stubSpeech(
      page,
      VOICES.filter((voice) => !voice.localService),
    );
    await switchOn(page);
    await expect(page.getByTestId('read-aloud-no-voice')).toBeVisible();
    await expect(page.getByTestId('setting-read-aloud-voice')).toHaveCount(0);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect(page.getByTestId('roll-total')).toBeVisible();
    await page.waitForTimeout(200);
    expect(await spoken(page)).toEqual([]);
  });

  test('reads at the table too', async ({ page }) => {
    await stubSpeech(page);
    await enableFeature(page, 'tableMode');
    await switchOn(page);
    await page.goto('table/');
    await page.getByTestId('table-roll').click();
    await expect.poll(() => spoken(page)).toHaveLength(1);
    expect((await spoken(page))[0]).toMatch(/^Total \d+\. Chance of exactly/);
  });

  test('leaves the screen reader announcement as it was', async ({ page }) => {
    await stubSpeech(page);
    await switchOn(page);
    await page.goto('./');
    await page.getByTestId('roll-button').click();
    await expect.poll(() => spoken(page)).toHaveLength(1);
    await expect(page.getByTestId('roll-announcement')).toHaveText(
      /^Rolled .*\. Total \d+, chance .*\.$/,
    );
  });

  test('has no accessibility violations in its settings', async ({ page }) => {
    await stubSpeech(page);
    await switchOn(page);
    await page.getByTestId('setting-read-aloud-dice').check();
    await expect(page.getByTestId('setting-read-aloud-voice')).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include('[data-testid="read-aloud-options"]')
      .analyze();
    expect(results.violations).toEqual([]);
  });
});

test.describe('reading aloud with 3D dice', () => {
  // The rest of the suite rolls under reduced motion (playwright.config.ts); here the dice fly.
  test.use({ reducedMotion: 'no-preference' });

  test('waits until the dice have landed', async ({ page }) => {
    test.slow();
    await stubSpeech(page);
    await switchOn(page);
    // The page's clock, held still a moment after loading: the throw then waits mid-air for the test.
    await page.clock.install({ time: new Date('2020-02-02T12:00:00') });
    await page.goto('./');
    test.skip(
      !(await page.evaluate(
        () => document.createElement('canvas').getContext('webgl2') !== null,
      )),
      'This browser has no WebGL 2.',
    );
    await expect(async () => {
      const now = await page.evaluate(() => Date.now());
      await page.clock.pauseAt(now + 1_000);
    }).toPass();
    await page.getByTestId('roll-button').click();
    const dice = page.getByTestId('dice-3d');
    await expect(dice.locator('canvas')).toHaveCount(1, { timeout: 15_000 });
    // The live region has its words already; the voice waits for the dice.
    await expect(page.getByTestId('roll-announcement')).not.toBeEmpty();
    await page.waitForTimeout(300);
    expect(await spoken(page)).toEqual([]);

    await page.mouse.click(10, 300);
    await expect(dice).toHaveCount(0);
    await expect.poll(() => spoken(page)).toHaveLength(1);
    const { total } = await shown(page);
    expect((await spoken(page))[0]).toMatch(new RegExp(`^Total ${total}\\. `));
  });
});
