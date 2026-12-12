import type { Browser, Page } from '@playwright/test';

import { expect, test, whenReady } from './fixture';

// Two devices are two browser contexts; the codes travel as text, the camera's fallback.
async function device(
  browser: Browser,
  baseURL: string | undefined,
  { shareSwitch }: { shareSwitch: 'on' | 'off' },
): Promise<Page> {
  const context = await browser.newContext({
    baseURL,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  // Same machine: no STUN needed, and the test must not depend on a public server. The STUN switch shows with shared sessions on.
  // Settings are saved in the background, and leaving the page can cut the save short: set the switches until they
  // survive a reload.
  await expect(async () => {
    await page.goto('settings/');
    await whenReady(page);
    await page.getByTestId('feature-share').check();
    await page.getByTestId('setting-stun').uncheck();
    // Someone invited often has the extra off: joining must work all the same.
    if (shareSwitch === 'off')
      await page.getByTestId('feature-share').uncheck();
    await page.reload();
    await whenReady(page);
    await expect(page.getByTestId('feature-share')).toBeChecked({
      checked: shareSwitch === 'on',
      timeout: 1000,
    });
    if (shareSwitch === 'on')
      await expect(page.getByTestId('setting-stun')).not.toBeChecked({
        timeout: 1000,
      });
  }).toPass();
  await page.goto('share/');
  await whenReady(page);
  return page;
}

async function readCode(page: Page, testId: string): Promise<string> {
  await page.getByTestId(testId).locator('summary').click();
  return page.getByTestId(`${testId}-text`).inputValue();
}

test('a host and a guest share a session, and the guest verifies every roll', async ({
  browser,
  baseURL,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Two contexts over loopback WebRTC are reliable in Chromium only.',
  );
  test.setTimeout(60_000);
  const host = await device(browser, baseURL, { shareSwitch: 'on' });
  const guest = await device(browser, baseURL, { shareSwitch: 'off' });
  await expect(guest.getByTestId('feature-note')).toBeVisible();
  await expect(host.getByTestId('feature-note')).toHaveCount(0);

  await host.getByTestId('share-name').fill('Ana');
  await host.getByTestId('share-session-name').fill('Friday');
  await host.getByTestId('share-host').click();
  await expect(host.getByTestId('commitment')).toBeVisible();
  await host.getByTestId('share-invite').click();
  const offer = await readCode(host, 'host-offer');
  expect(offer).toMatch(/^DB1O/);

  await guest.getByTestId('share-name').fill('Ben');
  await guest.getByTestId('join-offer-input').fill(offer);
  await guest.getByTestId('join-offer-submit').click();
  const answer = await readCode(guest, 'guest-answer');
  expect(answer).toMatch(/^DB1A/);

  await host.getByTestId('host-answer-input').fill(answer);
  await host.getByTestId('host-answer-submit').click();
  await expect(guest.getByTestId('guest-status')).toHaveText('Connected', {
    timeout: 20_000,
  });
  await expect(host.getByTestId('share-participants')).toContainText('Ben');

  // The host rolls for themself; the guest asks for a roll and the host's device rolls it.
  await host.getByTestId('share-builder-input').fill('2d6');
  await host.getByTestId('share-roll').click();
  await guest.getByTestId('share-builder-input').fill('1d20');
  await guest.getByTestId('share-request-roll').click();
  await expect(host.getByTestId('shared-roll')).toHaveCount(2);
  await expect(guest.getByTestId('shared-roll')).toHaveCount(2);

  await host.getByTestId('share-reveal').click();
  await expect(host.getByTestId('host-revealed')).toBeVisible();
  await expect(guest.getByTestId('verification')).toContainText(
    'Verified: all 2 rolls',
  );

  // Both devices keep the rolls in a local session of their own.
  await guest.goto('session/');
  await whenReady(guest);
  await expect(guest.getByTestId('log-entry')).toHaveCount(2);

  await host.context().close();
  await guest.context().close();
});

test('a wrong code is explained, not swallowed', async ({ page }) => {
  // Shared sessions are off on a first visit; the page works anyway.
  await page.goto('share/');
  await expect(page.getByTestId('feature-note')).toBeVisible();
  await page.getByTestId('share-name').fill('Ana');
  await page.getByTestId('join-offer-input').fill('hello');
  await page.getByTestId('join-offer-submit').click();
  await expect(page.getByTestId('share-error')).toContainText(
    'not a DiceBuddy code',
  );
});

test('hosting without a name says what is missing and goes to the field', async ({
  page,
}) => {
  await page.goto('share/');
  await expect(page.getByTestId('share-host')).toBeEnabled();
  await page.getByTestId('share-host').click();
  await expect(page.getByTestId('share-error')).toHaveText(
    'Enter your name first.',
  );
  await expect(page.getByTestId('share-name')).toBeFocused();
  await expect(page.getByTestId('commitment')).toHaveCount(0);
});

test('belongs to the Session tab', async ({ page }) => {
  await page.goto('share/');
  await expect(page.getByTestId('nav-session')).toHaveAttribute(
    'aria-current',
    'page',
  );
});
