const origin = 'http://127.0.0.1:' + process.env.TEST_PORT
const { chromium } = require('playwright')
const fs = require('fs')
;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    headless: true,
    args: ['--disable-background-networking'],
  })
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      serviceWorkers: 'block',
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(5000)
    const issues = []
    await ctx.route('**/*', (route) => {
      let u = new URL(route.request().url())
      if (u.origin !== origin) {
        issues.push('external ' + u.origin)
        return route.abort()
      }
      return route.continue()
    })
    page.on('pageerror', (e) => issues.push(e.message))
    page.on('response', (r) => {
      if (r.status() >= 400) issues.push([r.status(), r.url()])
    })
    page.on('console', (m) => {
      if (m.type() === 'error') issues.push(m.text().slice(0, 130))
    })
    try {
      await page.goto(origin + '/')
      if (process.env.CIVIQ_JURY_DEMO === '1') {
        await page
          .getByRole('button', { name: /jury|demo/i })
          .first()
          .click()
        await page.locator('.stats').waitFor()
        await page.goto(origin + '/#nodes')
        const options = page.locator('select[aria-label="Select device"] option')
        await page
          .locator('select[aria-label="Select device"]')
          .selectOption(await options.nth(1).getAttribute('value'))
        await page.getByRole('button', { name: 'Start', exact: true }).click()
        await page.waitForSelector('fieldset:not([disabled])')
        await page.getByRole('button', { name: 'Disconnect', exact: true }).click()
        await page.getByRole('button', { name: 'Reconnect', exact: true }).click()
        await page.getByRole('button', { name: 'Stop', exact: true }).click()
        await page.waitForSelector('fieldset:not([disabled])')
        await page.locator('button.source').click()
        await page.fill('input[name=seed]', '280')
        await page.getByRole('button', { name: /generate new scenario/i }).click()
        await page.waitForFunction(() =>
          document.querySelector('footer')?.textContent.includes('Seed 280'),
        )
        await page.reload()
        await page.waitForFunction(() =>
          document.querySelector('footer')?.textContent.includes('Seed 280'),
        )
        console.log('Jury access, simulator controls and scenario persistence verified')
        return
      }
      if (!(await page.locator('input[autocomplete=new-password]').count()))
        await page.locator('input[autocomplete=new-password]').waitFor()
      await page.locator('input[name=name]').waitFor()
      await page.fill('[name=name]', 'localtest')
      const pass = require('crypto').randomUUID()
      await page.fill('[name=password]', pass)
      await page.locator('form button').click()
      await page.locator('.stats').waitFor()
      if ((await page.locator('.pin').count()) !== 8) throw new Error('Missing offline markers')
      console.log('Overview', await page.locator('.stat').allTextContents())
      const routes = await page.locator('nav a').evaluateAll((a) => a.map((x) => x.hash))
      for (const url of routes) {
        await page.evaluate((hash) => (location.hash = hash), url)
        await page.waitForTimeout(190)
        console.log(
          url,
          await page.locator('h1').first().innerText(),
          await page.locator('section.card').count(),
        )
      }
      await page.evaluate(() => (location.hash = 'overview'))
      await page.waitForTimeout(250)
      if (routes.length !== 13) throw new Error('Navigation incomplete')
      await page.locator('.pin').first().click()
      await page.locator('dialog button').first().click()
      await page.locator('button.source').click()
      await page.fill('input[name=seed]', '831')
      await page.locator('dialog form button').click()
      await page.waitForFunction(() => document.querySelector('footer')?.textContent.includes('831'))
      await page.reload()
      await page.locator('.stats').waitFor()
      await page.goto(origin + '/#map')
      await page.locator('.map').first().waitFor()
      await page.locator('input[type=file]').last().setInputFiles('data/geometry/corridor.geojson')
      await page.locator('select[aria-label*="history"]').first().waitFor()
      await page.goto(origin + '/#analysis')
      await page.locator('input[type=file]').setInputFiles(process.env.TEST_CLIP)
      await page.getByRole('button', { name: 'Upload', exact: true }).click()
      await page.locator('button', { hasText: 'OpenCV' }).click()
      await page.locator('.bar', { hasText: 'samples' }).first().waitFor()
      await page.goto(origin + '/#plans')
      const proposal = page.locator('form.plan').first()
      await proposal.locator('input[name=cost]').fill('18700')
      await proposal.locator('button').click()
      await page.waitForFunction(() => document.querySelectorAll('form.plan').length === 6)
      const item = page.locator('form.plan').last()
      await item.locator('input[name=quantity]').fill('4')
      await item.locator('button').click()
      await page.waitForFunction(() =>
        [...document.querySelectorAll('form.plan input[name=quantity]')].some(
          (i) => i.defaultValue === '4',
        ),
      )
      await page.goto(origin + '/#sos')
      await page.fill('textarea[name=details]', 'Exercise test on a demo road')
      await page.getByRole('button', { name: 'Record local SOS' }).click()
      await page.waitForFunction(
        () => document.querySelectorAll('select[aria-label^=Review]').length === 3,
      )
      await page.locator('select[aria-label^=Review]').first().selectOption('VERIFIED')
      await page.waitForSelector('fieldset:not([disabled])')
      await page.goto(origin + '/#reports')
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('link', { name: 'Download CSV', exact: true }).click(),
      ])
      await page.goto(origin + '/#reports')
      const [pdf] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('link', { name: 'Download PDF', exact: true }).click(),
      ])
      const bytes = fs.readFileSync(await pdf.path())
      if (!bytes.subarray(0, 8).equals(Buffer.from('%PDF-1.4'))) throw Error('Invalid PDF download')
      console.log('PDF bytes', bytes.length)
      await page.goto(origin + '/#overview')
      const snapshot = await page.evaluate(async () => await (await fetch('/api/dashboard')).json())
      if (
        snapshot.plans.length !== 5 ||
        !snapshot.plans.some((p) => p.quantity === 4) ||
        snapshot.incidents.length !== 3 ||
        snapshot.incidents[0].status !== 'VERIFIED'
      )
        throw Error('workflow mismatch')
      console.log('CSV bytes', fs.statSync(await download.path()).size)
      await page.setViewportSize({ width: 390, height: 850 })
      for (const url of routes) {
        await page.evaluate((hash) => (location.hash = hash), url)
        await page.waitForTimeout(150)
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2))
          issues.push('overflow ' + url)
      }
      await page.setViewportSize({ width: 1440, height: 960 })
      await page.goto(origin + '/#overview')
      await page.waitForTimeout(200)
      await page.locator('button.source').click()
      await page.locator('dialog button', { hasText: 'Load' }).first().click()
      await page.waitForFunction(() => document.querySelector('footer')?.innerText.includes('Run 1'))
      await page.locator('button[aria-label="Sign out"]').click()
      await page.locator('input[name=name]').waitFor()
      await page.fill('[name=name]', 'localtest')
      await page.fill('[name=password]', pass)
      await page.locator('form button').click()
      await page.locator('.stats').waitFor()
    } catch (e) {
      console.log(
        await page
          .locator('body')
          .innerText()
          .then((t) => t.slice(0, 400)),
      )
      throw e
    } finally {
      console.log('issues', issues.slice(0, 12))
      if (issues.length) process.exitCode = 1
    }
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
