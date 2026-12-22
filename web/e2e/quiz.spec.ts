import type { Page } from '@playwright/test';

import {
  enableFeature,
  expect,
  storedRecords,
  test,
  whenReady,
} from './fixture';

// Issue #55: the odds quiz in Learn – a daily five, endless practice and a calibration score, kept with the settings.

interface StoredQuiz {
  value?: { quiz?: { answers?: { day?: string; kind: string }[] } };
}

async function storedAnswers(page: Page) {
  const [record] = await storedRecords<StoredQuiz>(page, 'settings');
  return record?.value?.quiz?.answers ?? [];
}

/** Answers the question on screen: 35 % for an estimate, the first option for a pick. */
async function answer(page: Page) {
  const slider = page.getByTestId('quiz-slider');
  const choice = page.locator('[data-testid^="quiz-choice-"]').first();
  // After a reload the page is there but hidden until the app has opened (lib/boot.ts), and isVisible does not wait: a
  // look too early took a slider question for a choice.
  await expect(slider.or(choice)).toBeVisible();
  if (await slider.isVisible()) {
    await slider.fill('35');
    await expect(page.getByTestId('quiz-estimate')).toHaveText('35%');
    await page.getByTestId('quiz-check').click();
  } else {
    await choice.click();
  }
  await expect(page.getByTestId('quiz-verdict')).not.toBeEmpty();
  await expect(page.getByTestId('quiz-solution')).toBeVisible();
}

async function openQuiz(page: Page) {
  await page.goto('learn/#quiz');
  await whenReady(page);
  await expect(page.getByTestId('quiz')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await enableFeature(page, 'learn');
});

test('the daily five: answered one by one, kept across a reload, then summed up', async ({
  page,
}) => {
  await openQuiz(page);
  const daily = page.getByTestId('quiz-daily');
  await expect(daily).toContainText('Question 1 of 5');
  await expect(page.getByTestId('quiz-calibration')).toContainText(
    'Answer a few questions',
  );

  await answer(page);
  await expect(page.getByTestId('quiz-exact')).toBeVisible();
  await expect(page.getByTestId('quiz-chart')).toBeVisible();
  await page.getByTestId('quiz-next').click();
  await expect(daily).toContainText('Question 2 of 5');
  const second = await page.getByTestId('quiz-question').textContent();

  await expect.poll(async () => (await storedAnswers(page)).length).toBe(1);
  await page.reload();
  await whenReady(page);
  // The same question for the same day: worked out from the date, not drawn at random.
  await expect(page.getByTestId('quiz-daily')).toContainText('Question 2 of 5');
  await expect(page.getByTestId('quiz-question')).toHaveText(second ?? '');

  for (let index = 2; index <= 5; index++) {
    await answer(page);
    await page.getByTestId('quiz-next').click();
  }
  const done = page.getByTestId('quiz-day-done');
  await expect(done).toBeVisible();
  await expect(page.getByTestId('quiz-day-answer')).toHaveCount(5);
  await expect(page.getByTestId('quiz-day-score')).toContainText('of 100');
  await expect(page.getByTestId('quiz-score')).toContainText('of 100');
  await expect(page.getByTestId('quiz-calibration')).toContainText(
    'From your last 5 answers',
  );

  await expect.poll(async () => (await storedAnswers(page)).length).toBe(5);
  const stored = await storedAnswers(page);
  expect(
    stored.every((given) => /^\d{4}-\d{2}-\d{2}$/.test(given.day ?? '')),
  ).toBe(true);
  await page.reload();
  await whenReady(page);
  await expect(page.getByTestId('quiz-day-done')).toBeVisible();
});

test('practice goes on as long as you like and counts towards the calibration', async ({
  page,
}) => {
  await openQuiz(page);
  await page.getByTestId('quiz-mode').getByText('Practice').click();
  const practice = page.getByTestId('quiz-practice');
  await expect(practice).toBeVisible();
  for (let round = 0; round < 3; round++) {
    await answer(page);
    await page.getByTestId('quiz-next').click();
    await expect(page.getByTestId('quiz-solution')).toHaveCount(0);
    await expect(page.getByTestId('quiz-verdict')).toBeEmpty();
  }
  await expect(page.getByTestId('quiz-calibration')).toContainText(
    'From your last 3 answers',
  );
  await expect.poll(async () => (await storedAnswers(page)).length).toBe(3);
  expect((await storedAnswers(page)).every((given) => !given.day)).toBe(true);

  // Every figure explains itself.
  const figures = page.locator('[data-figure]');
  const count = await figures.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index++)
    await expect(figures.nth(index).locator('[data-info]')).toHaveCount(1);
  await page.getByTestId('quiz-score').locator('[data-info]').click();
  await expect(
    page.getByTestId('quiz-score').getByTestId('info-dialog'),
  ).toContainText('Brier');
});

test('an answer leads on to Learn and, for the gambler’s fallacy, to its hint', async ({
  page,
}) => {
  await openQuiz(page);
  await page.getByTestId('quiz-mode').getByText('Practice').click();
  await answer(page);
  const learn = page.getByTestId('quiz-learn-link');
  const target = (await learn.getAttribute('href')) ?? '';
  expect(['#bell', '#lln']).toContain(target);
  await learn.click();
  await expect(page).toHaveURL(new RegExp(`learn/${target}$`));
  await expect(page.getByTestId('quiz')).toHaveCount(0);
  await expect(
    page
      .getByTestId('learn-tabs')
      .getByRole('radio', { name: target === '#bell' ? 'Bell curve' : /law/i }),
  ).toBeChecked();

  // Practice until a gambler's-fallacy question comes up: about one in ten, so a hundred tries all but surely find one.
  await page.goto('learn/#quiz');
  await whenReady(page);
  await page.getByTestId('quiz-mode').getByText('Practice').click();
  for (let tries = 0; tries < 100; tries++) {
    if (await page.getByTestId('quiz-choice-same').isVisible()) break;
    await answer(page);
    await page.getByTestId('quiz-next').click();
  }
  await page.getByTestId('quiz-choice-same').click();
  await expect(page.getByTestId('quiz-verdict')).toHaveText('Right!');
  await expect(page.getByTestId('quiz-learn-link')).toHaveAttribute(
    'href',
    '#lln',
  );
  await page.getByTestId('quiz-fallacy-link').click();
  await expect(page).toHaveURL(/settings\/#hints$/);
  await expect(page.getByTestId('setting-fallacy')).toBeVisible();
});

test('in German', async ({ page }) => {
  await page.goto('settings/');
  await whenReady(page);
  await page.getByTestId('settings-language').getByText('Deutsch').click();
  await openQuiz(page);
  await expect(page.getByTestId('learn-tabs')).toContainText('Chancenquiz');
  await expect(page.getByTestId('quiz-daily')).toContainText('Frage 1 von 5');
  await answer(page);
  await expect(page.getByTestId('quiz-next')).toHaveText('Nächste Frage');
});
