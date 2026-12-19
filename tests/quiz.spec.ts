import { expect, test } from '@playwright/test'

test('home shows topics and offline-capable status', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Stackwise' })).toBeVisible()
  await expect(page.getByTestId('status')).toContainText('AI unavailable')
  for (const t of ['System Architecture', 'Networking & DNS', 'DevOps & CI/CD', 'Software Automation'])
    await expect(page.getByRole('button', { name: new RegExp(t) })).toBeVisible()
})

test('quick 10 in multiple choice records progress and syncs to the server', async ({ page, request }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quick 10/ }).click()
  for (let i = 0; i < 10; i++) {
    await expect(page.getByTestId('question')).toBeVisible()
    await expect(page.getByTestId('role')).not.toBeEmpty()
    await page.locator('.option').first().click()
    await expect(page.getByTestId('result')).toContainText('Model answer')
    await page.getByRole('button', { name: 'Next →' }).click()
  }
  await expect(page.getByTestId('summary')).toContainText('/ 10 right')
  await expect.poll(async () => (await (await request.get('/api/attempts')).json()).attempts.length).toBeGreaterThanOrEqual(10)
  await page.getByRole('button', { name: 'Back to home' }).click()
  await expect(page.getByText('Weak spots')).toBeVisible()
  await expect(page.locator('.stat-row').first()).toBeVisible()
})

test('learn more shows the hand-made diagram without AI', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Networking & DNS/ }).click()
  // answer until we hit a question that has a diagram concept, then open Learn more
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: "I don't know" }).click()
    await page.getByRole('button', { name: /Learn more/ }).click()
    const diagram = page.getByTestId('diagram')
    if (await diagram.isVisible({ timeout: 4000 }).catch(() => false)) {
      await expect(diagram.locator('svg')).toBeVisible()
      await expect(page.getByTestId('explanation')).toContainText('Connect to the internet')
      return
    }
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Next →' }).click()
  }
  throw new Error('No question with a diagram found')
})

test('choose screen filters by topic and difficulty', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Choose/ }).click()
  await page.getByRole('button', { name: /Infrastructure/ }).click()
  await page.getByRole('radio', { name: 'Senior' }).click()
  await expect(page.getByRole('button', { name: /Start · 10 of 1\d questions/ })).toBeVisible()
  await page.getByRole('button', { name: /Start/ }).click()
  await expect(page.getByText('Senior').first()).toBeVisible()
})

test('thumbs down hides a question', async ({ page, request }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quick 10/ }).click()
  await page.locator('.option').first().click()
  await page.getByRole('button', { name: 'Bad question, remove it' }).click()
  await expect(page.getByText("won't see this question again")).toBeVisible()
  await expect.poll(async () => (await (await request.get('/api/questions')).json()).hidden.length).toBe(1)
})
