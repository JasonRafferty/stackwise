import { expect, test, type Locator, type Page } from '@playwright/test'
import { SEED } from '../shared/bank/index.ts'

const PHONE = { width: 375, height: 667 }

/** The screen in front (the ones behind stay mounted but hidden) */
const top = (page: Page) => page.locator('.shell:not([hidden])')
const option = (page: Page) => top(page).locator('.option').first()
const next = (page: Page) => top(page).getByRole('button', { name: /^Next/ })
const back = (page: Page) => top(page).getByRole('button', { name: 'Back', exact: true })
const status = (page: Page) => top(page).locator('.status')
const quizMe = (page: Page) => page.locator('.tile.hero').click()
const scrollTop = (page: Page) => page.evaluate(() => Math.round(scrollY))

/** Pretend the AI is on (or off), optionally slow to answer or failing */
async function mockSync(page: Page, o: { ai: boolean; delay?: number; fail?: boolean }) {
  await page.route('**/api/sync', async (r) => {
    if (o.delay) await new Promise((x) => setTimeout(x, o.delay))
    if (o.fail) return r.abort()
    const res = await r.fetch()
    await r.fulfill({ response: res, json: { ...(await res.json()), ai: o.ai } })
  })
  return o
}
const synced = (page: Page) => page.waitForResponse('**/api/sync')
const swipe = (el: Locator, dx: number, dy: number) =>
  el.evaluate((target, [dx, dy]) => {
    const fire = (type: string, x: number, y: number) => {
      const t = new Touch({ identifier: 1, target, clientX: x, clientY: y })
      target.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] }))
    }
    fire('touchstart', 300, 600)
    fire('touchend', 300 + dx, 600 + dy)
  }, [dx, dy])

test.describe('without the service worker', () => {
  test.use({ serviceWorkers: 'block' })
  // A sync still in flight when a test ends is not a failure
  test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

  test('options stay put when the AI check finishes after you answered', async ({ page }) => {
    await mockSync(page, { ai: true, delay: 1200 })
    const done = synced(page)
    await page.goto('/')
    await quizMe(page)
    await option(page).click()
    await done
    await page.waitForTimeout(300)
    await expect(top(page).locator('.option')).toHaveCount(4)
    await expect(top(page).getByTestId('why-wrong')).toHaveCount(3)
  })

  test('a failed connection check keeps the box you are typing in', async ({ page }) => {
    const o = await mockSync(page, { ai: true })
    const done = synced(page)
    await page.goto('/')
    await done
    await quizMe(page)
    await top(page).getByTestId('answer').fill('half an answer')
    o.fail = true
    const failed = page.waitForEvent('requestfailed')
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await failed
    await page.waitForTimeout(200)
    await expect(top(page).getByTestId('answer')).toHaveValue('half an answer')
    await top(page).getByRole('button', { name: 'Multiple choice' }).click()
    await expect(top(page).locator('.option')).toHaveCount(4)
  })

  test('small phone: the result scrolls into view, and Next starts at the top', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await page.goto('/')
    await page.getByRole('button', { name: /^Scenarios/ }).click()
    await option(page).click()
    await expect(top(page).locator('.verdict')).toBeInViewport({ ratio: 1 })
    await expect(next(page)).toBeInViewport({ ratio: 1 })
    await next(page).click()
    await expect(status(page)).toHaveText('Question 2 of 5')
    expect(await scrollTop(page)).toBe(0)
  })

  test('tapping Next while the result is still scrolling in starts the next question at the top', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await page.goto('/')
    await page.getByRole('button', { name: /^Scenarios/ }).click()
    for (let i = 0; i < 3; i++) {
      await top(page).getByRole('button', { name: "I don't know" }).click()
      await page.waitForTimeout(60)
      await next(page).evaluate((b: HTMLElement) => b.click())
      await page.waitForTimeout(500)
      expect(await scrollTop(page)).toBe(0)
    }
  })

  test('no question is wider than a small phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/')
    await quizMe(page)
    await page.waitForTimeout(400) // slide-in animation
    // Lay out every question's text in the real card and look for anything that sticks out
    const wide = await top(page).locator('.swipe-in').evaluate((box, all) => {
      const bad: string[] = []
      const el = (tag: string, cls: string, text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text })
      for (const q of all) {
        const card = el('div', 'card')
        const options = el('div', 'options')
        for (const o of q.options) {
          const b = el('button', 'option')
          b.append(el('span', 'key', 'A'), el('span', '', o))
          options.append(b)
        }
        const model = el('div', 'model')
        model.append(el('p', '', q.answer), el('p', '', q.explain))
        card.append(el('p', 'question', q.q), el('pre', 'log', q.log ?? ''), options, model)
        box.replaceChildren(card)
        if (document.documentElement.scrollWidth > 320) bad.push(q.id)
      }
      return bad
    }, SEED.map(({ id, q, log, answer, explain, options }) => ({ id, q, log, answer, explain, options })))
    expect(wide).toEqual([])
  })

  test('only a sideways swipe moves on, not a scroll that drifts', async ({ page }) => {
    await page.goto('/')
    await quizMe(page)
    await option(page).click()
    await swipe(top(page).locator('.swipe-in'), -90, -400)
    await page.waitForTimeout(200)
    await expect(status(page)).toHaveText('Question 1 of 10')
    await swipe(top(page).locator('.swipe-in'), -120, 10)
    await expect(status(page)).toHaveText('Question 2 of 10')
  })

  test('removing a question moves on once and can be undone', async ({ page, request }) => {
    await page.goto('/')
    await quizMe(page)
    await option(page).click()
    await top(page).getByRole('button', { name: 'Bad question, remove it' }).click()
    await expect(status(page)).toHaveText('Question 2 of 10')
    const hidden = async () => (await (await request.get('/api/questions')).json()).hidden.length
    await expect.poll(hidden).toBe(1)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect.poll(hidden).toBe(0)
    await page.waitForTimeout(1200)
    await expect(status(page)).toHaveText('Question 2 of 10')
  })

  test('removing a question offline sticks after reconnecting', async ({ page, context, request }) => {
    await page.goto('/')
    await quizMe(page)
    await option(page).click()
    await context.setOffline(true)
    await top(page).getByRole('button', { name: 'Bad question, remove it' }).click()
    await context.setOffline(false)
    await expect.poll(async () => (await (await request.get('/api/questions')).json()).hidden.length).toBe(1)
    expect(await page.evaluate(() => JSON.parse(localStorage['sw.hidden']).length)).toBe(1)
  })

  test('AI questions wait on their tile if you started something else', async ({ page }) => {
    await mockSync(page, { ai: true })
    await page.route('**/api/generate', async (r) => {
      await new Promise((x) => setTimeout(x, 1200))
      await r.fulfill({ json: { questions: [{ id: 'ai-t', topic: 'net', difficulty: 1, role: 'SRE', q: 'Made by AI?', answer: 'a', options: ['a', 'b', 'c', 'd'], explain: '', source: 'ai' }] } })
    })
    await page.goto('/')
    const made = page.waitForResponse('**/api/generate')
    await page.getByRole('button', { name: /^New questions/ }).click()
    await quizMe(page)
    await made
    await page.waitForTimeout(300)
    await expect(top(page).locator('h1')).toHaveText('Quiz me')
    await back(page).click()
    await expect(page.getByTestId('resume')).toContainText('Resume Quiz me')
    await page.getByRole('button', { name: /New questions Ready/ }).click()
    await expect(top(page).getByTestId('question')).toHaveText('Made by AI?')
  })

  test('back to home from a guide quiz goes home, and going back again still works', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('tab', { name: 'Learn' }).click()
    await page.getByRole('button', { name: /DNS explained/ }).click()
    await page.getByRole('button', { name: /Quiz me on this/ }).click()
    while (!(await top(page).getByTestId('summary').count())) {
      await option(page).click()
      await next(page).click()
    }
    await top(page).getByRole('button', { name: 'Back to home' }).click()
    await expect(top(page).getByRole('heading', { name: 'Stackwise' })).toBeVisible()
    await page.getByRole('button', { name: 'Settings' }).click()
    await back(page).click()
    await expect(top(page).getByRole('heading', { name: 'Stackwise' })).toBeVisible()
  })

  test('coming back from a guide keeps your place in the list', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('tab', { name: 'Learn' }).click()
    await expect(page.getByRole('tab', { name: 'Learn' })).toHaveAttribute('aria-selected', 'true')
    const row = page.locator('.guide-row').nth(12)
    await row.scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    const before = await scrollTop(page)
    expect(before).toBeGreaterThan(200)
    await row.click()
    await expect(top(page).getByTestId('guide')).toBeVisible()
    expect(await scrollTop(page)).toBe(0)
    await back(page).click()
    await expect.poll(() => scrollTop(page)).toBe(before)
  })

  test('Learn more loads by itself once the AI check finishes', async ({ page }) => {
    await mockSync(page, { ai: true, delay: 1200 })
    await page.route('**/api/explain/**', (r) => r.fulfill({ json: { questionId: 'x', markdown: 'The full explanation', updatedAt: 1 } }))
    await page.goto('/')
    await quizMe(page)
    await option(page).click()
    await top(page).getByRole('button', { name: /Learn more/ }).click()
    await expect(top(page).getByTestId('explanation')).toContainText('The full explanation')
  })

  test('the end screen lists what you missed and can go again', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: /^Scenarios/ }).click()
    for (let i = 0; i < 5; i++) {
      await top(page).getByRole('button', { name: "I don't know" }).click()
      await next(page).click()
    }
    await expect(page.getByTestId('missed').locator('.guide-row')).toHaveCount(5)
    await page.getByRole('button', { name: 'Go again' }).click()
    await expect(status(page)).toHaveText('Question 1 of 5')
  })

  test('buttons on a question are big enough to tap', async ({ page }) => {
    await page.goto('/')
    await quizMe(page)
    for (const b of await top(page).getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  })

  test('the quiz home never moves up or down, but Stats still scrolls', async ({ page }) => {
    for (const size of [PHONE, { width: 393, height: 760 }, { width: 320, height: 568 }]) {
      await page.setViewportSize(size)
      await page.goto('/')
      await quizMe(page)
      await option(page).click()
      await back(page).click()
      await expect(page.getByTestId('resume')).toBeVisible()
      await expect(page.locator('html')).toHaveClass(/locked/)
      await expect(page.getByRole('button', { name: /^New questions/ })).toBeInViewport({ ratio: 1 })
      await page.mouse.move(150, 400)
      await page.mouse.wheel(0, 300)
      await page.waitForTimeout(150)
      expect(await scrollTop(page)).toBe(0)
    }
    await page.getByRole('tab', { name: 'Stats' }).click()
    await expect(page.locator('html')).not.toHaveClass(/locked/)
    await page.mouse.wheel(0, 300)
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(0)
    await page.getByRole('tab', { name: 'Quiz' }).click()
    await expect.poll(() => scrollTop(page)).toBe(0)
  })

  test('refresh spins, then shows a tick', async ({ page }) => {
    await page.goto('/')
    const refresh = page.getByTestId('refresh')
    const loaded = page.waitForEvent('load')
    await refresh.click()
    await expect(refresh).toHaveClass(/spinning/)
    await loaded
    await expect(refresh).toHaveClass(/done/)
    await expect(refresh).not.toHaveClass(/done/)
  })

  test('tiny phone: topic tiles are never squashed', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/')
    await page.getByRole('button', { name: /^Topics/ }).click()
    const tile = page.locator('.topic-tile').last()
    expect(await tile.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0)
    await tile.scrollIntoViewIfNeeded()
    await expect(tile).toBeInViewport({ ratio: 1 })
  })

  test('answering sends a small sync, never the whole question bank', async ({ page }) => {
    await page.goto('/')
    await quizMe(page)
    await page.waitForLoadState('networkidle')
    const urls: string[] = []
    page.on('request', (r) => urls.push(new URL(r.url()).pathname))
    const [res] = await Promise.all([synced(page), option(page).click()])
    expect((await res.body()).length).toBeLessThan(1000)
    await page.waitForLoadState('networkidle')
    expect(urls).toEqual(['/api/sync'])
  })
})

test('installs without the diagram library, then keeps a diagram for offline', async ({ page, context }) => {
  const outside: string[] = []
  page.on('request', (r) => !r.url().startsWith('http://localhost') && outside.push(r.url()))
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  const cached = () => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).length))).reduce((a, b) => a + b, 0))
  expect(await cached()).toBeLessThan(15)

  const openGuide = async () => {
    await page.getByRole('tab', { name: 'Learn' }).click()
    await page.getByRole('button', { name: /DNS explained/ }).click()
    await expect(page.getByTestId('diagram').first().locator('svg')).toBeVisible()
  }
  await openGuide()
  await context.setOffline(true)
  await page.reload()
  await openGuide()
  expect(await page.evaluate(() => document.fonts.check('700 16px Manrope') && [...document.fonts].some((f) => f.family === 'Manrope' && f.status === 'loaded'))).toBe(true)
  expect(outside).toEqual([])
})
