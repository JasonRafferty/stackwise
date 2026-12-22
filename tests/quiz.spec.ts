import { expect, test, type Page } from '@playwright/test'
import { SEED } from '../shared/bank/index.ts'

/** Click the right option for whatever question is showing */
async function answerRight(page: Page) {
  const text = (await page.getByTestId('question').textContent())!.trim()
  const q = SEED.find((x) => x.q === text)!
  await page.locator('.option').filter({ has: page.getByText(q.options[0], { exact: true }) }).click()
  return q
}

/** Topics live on their own page, opened from the Topics tile */
async function openTopic(page: Page, name: RegExp) {
  await page.getByRole('button', { name: /^Topics/ }).click()
  await page.locator('.topic-grid').getByRole('button', { name }).click()
}

test('home: quiz me, level picker, topics page, no AI status line', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Stackwise' })).toBeVisible()
  await expect(page.getByText(/AI marking/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Quiz me/ })).toContainText('10 questions · At your level')
  await page.getByRole('radio', { name: 'Senior' }).click()
  await expect(page.getByRole('button', { name: /Quiz me/ })).toContainText('Senior')
  await expect(page.locator('.topic-tile')).toHaveCount(0)
  await page.getByRole('button', { name: /^Topics/ }).click()
  await expect(page.getByRole('button', { name: /^Daily review/ })).toBeVisible()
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
  await openTopic(page, /Networking & DNS/)
  // skip until a question with a hand-made diagram comes up, then open Learn more
  for (let i = 0; i < 10; i++) {
    const text = (await page.getByTestId('question').textContent())!.trim()
    const q = SEED.find((x) => x.q === text)!
    await page.getByRole('button', { name: "I don't know" }).click()
    if (q.concept) {
      await page.getByRole('button', { name: /Learn more/ }).click()
      await expect(page.getByTestId('diagram').locator('svg')).toBeVisible()
      await expect(page.getByTestId('explanation')).toContainText(q.explain.slice(0, 20))
      return
    }
    await page.getByRole('button', { name: /Next/ }).click()
  }
  throw new Error('No question with a diagram found')
})

test('too easy moves the rest of the quiz up a level and leaves the Level setting alone', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quiz me/ }).click()
  await expect(page.locator('.chip').nth(1)).toHaveText('Beginner')
  await page.getByRole('button', { name: 'Too easy' }).click()
  await expect(page.getByText('Rest of this quiz: Intermediate')).toBeVisible()
  await page.locator('.option').first().click()
  await page.getByRole('button', { name: /Next/ }).click()
  await expect(page.locator('.chip').nth(1)).toHaveText('Intermediate')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Auto' })).toHaveAttribute('aria-checked', 'true')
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

test('wrong options explain why they are wrong after answering', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quiz me/ }).click()
  await expect(page.getByTestId('why-wrong')).toHaveCount(0)
  await answerRight(page)
  await expect(page.getByTestId('why-wrong')).toHaveCount(3)
})

test('a question with a concept links to its guide', async ({ page }) => {
  await page.goto('/')
  await openTopic(page, /Networking & DNS/)
  for (let i = 0; i < 10; i++) {
    const q = await answerRight(page)
    if (q.concept === 'dns-lookup') {
      await page.getByTestId('guide-link').click()
      await expect(page.getByRole('heading', { name: 'DNS explained' })).toBeVisible()
      return
    }
    await page.getByRole('button', { name: /Next/ }).click()
  }
  throw new Error('no DNS question came up')
})

test('passing a level shows a level-up moment', async ({ page, request }) => {
  // Last 10 Infrastructure Beginner answers: 3 wrong then 7 right = 70%. One more right answer pushes out a wrong one = 80%, a pass.
  const { hidden } = await (await request.get('/api/questions')).json()
  const beginner = SEED.filter((q) => q.topic === 'infra' && q.difficulty === 1 && !q.kind && !hidden.includes(q.id))
  const now = Date.now()
  await request.post('/api/attempts', {
    data: { attempts: beginner.slice(0, 10).map((q, i) => ({ id: `lvl-${now}-${i}`, questionId: q.id, ts: now + i, score: i < 3 ? 0 : 2, mode: 'mc' })) },
  })
  await page.goto('/')
  await page.getByRole('radio', { name: 'Beginner' }).click()
  await openTopic(page, /Infrastructure/)
  await answerRight(page)
  await expect(page.getByTestId('levelup')).toContainText("Infrastructure: you're now Intermediate")
})

test('stats show this week and role readiness', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Quiz me/ }).click()
  await answerRight(page)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('tab', { name: 'Stats' }).click()
  await expect(page.getByTestId('weekly')).toContainText(/answered/)
  await expect(page.getByTestId('roles').locator('.stat-row').first()).toContainText('%')
})

test('multiple choice: the right answer is not given away by being the longest', () => {
  const longest = SEED.filter((q) => {
    const [right, ...wrong] = q.options.map((o) => o.length)
    expect(right, `${q.id}: right answer much longer than the wrong ones`).toBeLessThanOrEqual(Math.max(...wrong) * 1.4)
    return right > Math.max(...wrong)
  })
  // Pure chance is 25%; keep it well under half
  expect(longest.length / SEED.length).toBeLessThan(0.45)
})

test('a right answer marked as a guess counts as half', async ({ page, request }) => {
  await page.goto('/')
  await openTopic(page, /Software Automation/)
  await page.getByTestId('unsure').click()
  await expect(page.getByTestId('unsure')).toHaveAttribute('aria-pressed', 'true')
  const q = await answerRight(page)
  await expect(page.getByText('Right guess')).toBeVisible()
  await expect(page.getByTestId('unsure')).toHaveCount(0)
  await expect.poll(async () => {
    const { attempts } = await (await request.get('/api/attempts')).json()
    return attempts.filter((a: { questionId: string }) => a.questionId === q.id).at(-1)?.score
  }).toBe(1)
})

test('refresh button sits left of settings and reloads the app', async ({ page }) => {
  await page.goto('/')
  const refresh = page.getByRole('button', { name: 'Refresh' })
  const settings = page.getByRole('button', { name: 'Settings' })
  expect((await refresh.boundingBox())!.x).toBeLessThan((await settings.boundingBox())!.x)
  await Promise.all([page.waitForEvent('load'), refresh.click()])
  await expect(page.getByRole('heading', { name: 'Stackwise' })).toBeVisible()
})

test('the quiz home page fits one screen with no scrolling, even with Resume showing', async ({ page }) => {
  const fits = () => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)
  await page.goto('/')
  await expect.poll(fits).toBe(true)
  await page.getByRole('button', { name: /Quiz me/ }).click()
  await page.locator('.option').first().click()
  await page.getByRole('button', { name: /Next/ }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByTestId('resume')).toBeVisible()
  await expect.poll(fits).toBe(true)
})

test('service worker and page are never cached, so deploys reach the phone', async ({ request }) => {
  for (const path of ['/', '/sw.js', '/service-worker.js', '/manifest.webmanifest', '/api/update'])
    expect((await request.get(path)).headers()['cache-control'], path).toContain('no-store')
})

test('the /api/update page installs the new version and returns to the app', async ({ page }) => {
  await page.goto('/api/update')
  await page.waitForURL((u) => u.pathname === '/')
  await expect(page.getByRole('heading', { name: 'Stackwise' })).toBeVisible()
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.scriptURL)).toContain('/service-worker.js')
})

test('a missing app file is a 404, not the page', async ({ request }) => {
  expect((await request.get('/assets/index-old.js')).status()).toBe(404)
})
