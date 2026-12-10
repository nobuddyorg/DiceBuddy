import type { Browser, Page } from '@playwright/test';

import { expect, test, whenReady } from './fixture';

// Two devices are two browser contexts; the codes travel as text, the camera's fallback.
async function device(
  browser: Browser,
  baseURL: string | undefined,
): Promise<Page> {
  const context = await browser.newContext({
    baseURL,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  // Same machine: no STUN needed, and the test must not depend on a public server.
  await page.goto('settings/');
  await whenReady(page);
  await page.getByTestId('setting-stun').uncheck();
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
  const host = await device(browser, baseURL);
  const guest = await device(browser, baseURL);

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
  await page.goto('share/');
  await page.getByTestId('share-name').fill('Ana');
  await page.getByTestId('join-offer-input').fill('hello');
  await page.getByTestId('join-offer-submit').click();
  await expect(page.getByTestId('share-error')).toContainText(
    'not a DiceBuddy code',
  );
});
