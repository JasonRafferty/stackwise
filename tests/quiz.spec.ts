import { expect, test } from '@playwright/test'

test('home: quiz me, level picker, collapsible topics, no AI status line', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Stackwise' })).toBeVisible()
  await expect(page.getByText(/AI marking/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Quiz me/ })).toContainText('10 questions · At your level')
  await page.getByRole('radio', { name: 'Senior' }).click()
  await expect(page.getByRole('button', { name: /Quiz me/ })).toContainText('Senior')
  await expect(page.getByRole('button', { name: /Networking & DNS/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Topics' }).click()
  for (const t of ['System Architecture', 'Networking & DNS', 'DevOps & CI/CD', 'Software Automation'])
    await expect(page.getByRole('button', { name: new RegExp(t) })).toBeVisible()
})

test('quiz me in multiple choice records progress and syncs to the server', async ({ page, request }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quiz me/ }).click()
  for (let i = 0; i < 10; i++) {
    await expect(page.getByTestId('question')).toBeVisible()
    await expect(page.getByTestId('role')).not.toBeEmpty()
    await page.locator('.option').first().click()
    await expect(page.getByTestId('result')).toContainText('Model answer')
    await page.getByRole('button', { name: /Next/ }).click()
  }
  await expect(page.getByTestId('summary')).toContainText('/ 10 right')
  await expect.poll(async () => (await (await request.get('/api/attempts')).json()).attempts.length).toBeGreaterThanOrEqual(10)
  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.getByRole('tab', { name: 'Stats' }).click()
  await expect(page.locator('.stat-row').first()).toBeVisible()
})

test('learn more shows the hand-made diagram without AI', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Topics' }).click()
  await page.locator('.topic-list').getByRole('button', { name: /Networking & DNS/ }).click()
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
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.getByRole('button', { name: /Next/ }).click()
  }
  throw new Error('No question with a diagram found')
})

test('too easy moves the rest of the quiz up a level and saves it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quiz me/ }).click()
  await expect(page.locator('.chip').nth(1)).toHaveText('Beginner')
  await page.getByRole('button', { name: 'Too easy' }).click()
  await expect(page.getByText('Level set to Intermediate')).toBeVisible()
  await page.locator('.option').first().click()
  await page.getByRole('button', { name: /Next/ }).click()
  await expect(page.locator('.chip').nth(1)).toHaveText('Intermediate')
})

test('settings screen opens from the gear and changes quiz length', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByTestId('ai-status')).toHaveText('Unavailable')
  await page.getByRole('radio', { name: '5', exact: true }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('button', { name: /Quiz me/ })).toContainText('5 questions')
})

test('thumbs down hides a question', async ({ page, request }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quiz me/ }).click()
  await page.locator('.option').first().click()
  await page.getByRole('button', { name: 'Bad question, remove it' }).click()
  await expect(page.getByText("won't see this question again")).toBeVisible()
  await expect.poll(async () => (await (await request.get('/api/questions')).json()).hidden.length).toBe(1)
})

test('learn tab lists guides under topics and opens one with a diagram', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Learn' }).click()
  await expect(page.getByRole('tab', { name: 'Learn' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: /DNS explained/ }).click()
  await expect(page.getByTestId('guide')).toContainText('phone book')
  await expect(page.getByTestId('diagram').locator('svg')).toBeVisible()
  await page.getByRole('button', { name: /Quiz me on this/ }).click()
  await expect(page.getByTestId('question')).toBeVisible()
})

test('swiping moves between Quiz, Learn and Stats', async ({ page }) => {
  await page.goto('/')
  const pager = page.locator('.pager')
  await pager.evaluate((el) => el.scrollTo({ left: el.clientWidth * 2 }))
  await expect(page.getByRole('tab', { name: 'Stats' })).toHaveAttribute('aria-selected', 'true')
})

test('stats show accuracy after answering', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quiz me/ }).click()
  for (let i = 0; i < 3; i++) {
    await page.locator('.option').first().click()
    await page.getByRole('button', { name: /Next/ }).click()
  }
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('tab', { name: 'Stats' }).click()
  await expect(page.getByTestId('kpi-accuracy')).toHaveText(/\d+%/)
  await expect(page.getByText('By topic')).toBeVisible()
})

test('leaving a quiz shows Resume, which carries on from the same question, even after a reload', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quiz me/ }).click()
  for (let i = 0; i < 2; i++) {
    await page.locator('.option').first().click()
    await page.getByRole('button', { name: /Next/ }).click()
  }
  const third = await page.getByTestId('question').textContent()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByTestId('resume')).toContainText('Question 3 of 10')
  await page.reload()
  await page.getByTestId('resume').click()
  await expect(page.locator('.status')).toHaveText('Question 3 of 10')
  await expect(page.getByTestId('question')).toHaveText(third!)
})

test('scenarios show the situation with its log and can be answered', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /^Scenarios/ }).click()
  await expect(page.getByText(/Scenario · what's wrong/)).toBeVisible()
  await expect(page.getByTestId('log')).not.toBeEmpty()
  await page.locator('.option').first().click()
  await expect(page.getByTestId('result')).toContainText('Model answer')
})

test('improvements can be added and ticked off from settings', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByTestId('open-improvements').click()
  const note = `Test note ${Date.now()}`
  await page.getByTestId('improvement-text').fill(note)
  await page.getByRole('button', { name: 'Add improvement' }).click()
  const item = page.getByTestId('improvement').filter({ hasText: note })
  await expect(item).toHaveAttribute('data-status', 'open')
  await item.getByRole('button', { name: 'Done' }).click()
  await expect(item).toHaveAttribute('data-status', 'done')
  await item.getByRole('button', { name: 'Delete' }).click()
  await expect(item).toBeVisible()
  await item.getByRole('button', { name: 'Tap to delete' }).click()
  await expect(item).toHaveCount(0)
})

test('stats show your level in every topic', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quiz me/ }).click()
  await page.locator('.option').first().click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('tab', { name: 'Stats' }).click()
  await expect(page.getByTestId('levels').locator('.stat-row')).toHaveCount(6)
  await expect(page.getByTestId('levels')).toContainText(/more right answers? at Beginner to reach Intermediate/)
})

test('resuming after answering (before Next) skips to the next question instead of asking it again', async ({ page, request }) => {
  await page.goto('/')
  const before = (await (await request.get('/api/attempts')).json()).attempts.length
  await page.getByRole('button', { name: /Quiz me/ }).click()
  await page.locator('.option').first().click()
  await expect(page.getByTestId('result')).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByTestId('resume')).toContainText('Question 2 of 10')
  await page.getByTestId('resume').click()
  await expect(page.locator('.status')).toHaveText('Question 2 of 10')
  await expect.poll(async () => (await (await request.get('/api/attempts')).json()).attempts.length).toBe(before + 1)
})
