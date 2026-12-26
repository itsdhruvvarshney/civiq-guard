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
      timezoneId: 'UTC',
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(5000)
    const issues = []
    const dashboard = () => page.evaluate(async () => (await fetch('/api/dashboard')).json())
    const screenshot = async (name) => {
      if (process.env.TEST_SCREENSHOTS)
        await page.screenshot({
          path: require('path').join(process.env.TEST_SCREENSHOTS, name + '.png'),
          fullPage: name === 'platform-entry',
        })
    }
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
      await page.getByRole('heading', { name: 'From observation to verification' }).waitFor()
      if (process.env.CIVIQ_JURY_DEMO === '1') await screenshot('platform-entry')
      for (const width of [390, 820]) {
        await page.setViewportSize({ width, height: 850 })
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2))
          issues.push('landing overflow ' + width)
      }
      await page.setViewportSize({ width: 1440, height: 960 })
      await page.getByRole('link', { name: 'Explore the Platform' }).click()
      await page.getByRole('heading', { name: 'From observation to verification' }).waitFor()
      if (process.env.CIVIQ_JURY_DEMO === '1') {
        await page.getByRole('button', { name: 'Enter Platform', exact: true }).first().click()
        await page.locator('.stats').waitFor()
        await screenshot('command-centre')
        await page.getByRole('button', { name: 'Explore the Workflow' }).click()
        await page.getByRole('heading', { name: 'Start with the published benchmark' }).waitFor()
        await page.getByRole('button', { name: 'Skip walkthrough' }).click()
        await page.getByRole('button', { name: 'Explore the Workflow' }).click()
        for (let step = 1; step < 12; step++)
          await page.getByRole('button', { name: 'Next step' }).click()
        await page.getByRole('button', { name: 'Finish overview' }).click()
        await page.goto(origin + '/#fleet')
        await page.getByRole('button', { name: 'Process Audit Footage' }).click()
        await page.getByRole('row', { name: /Synthetic clip.*COMPLETED/ }).waitFor({ timeout: 15000 })
        await page.getByRole('link', { name: 'Open AI evidence' }).click()
        await page.locator('.evidenceImage').first().waitFor()
        await page.getByRole('heading', { name: 'Audit evidence archive' }).waitFor()
        const fixture = (await dashboard()).audits.find((a) => a.name?.startsWith('Synthetic clip'))
        if (JSON.parse(fixture.result_json).input_source !== 'SIMULATED_TELEMETRY')
          throw Error('Missing input provenance')
        await page.goto(origin + '/#map?gps=1')
        await page.locator('input[type=checkbox]:checked').first().waitFor()
        await page.getByRole('combobox', { name: 'Map layer' }).selectOption('Curves')
        if (await page.getByRole('button', { name: 'Dismiss', exact: true }).count())
          await page.getByRole('button', { name: 'Dismiss', exact: true }).click()
        await screenshot('network-map')
        await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
        await page.getByRole('button', { name: 'Fit corridor', exact: true }).click()
        await page.goto(origin + '/#risk')
        await page.getByRole('heading', { name: 'Risk Prioritisation', exact: true }).waitFor()
        await screenshot('risk-assessment')
        await page.goto(origin + '/#impact')
        await page.getByRole('heading', { name: 'Impact Verification', exact: true }).waitFor()
        await screenshot('impact-verification')
        await page.goto(origin + '/#nodes')
        await page.fill('input[name=code]', 'QA-NODE-001')
        await page.fill('input[name=name]', 'Roadside feedback node')
        await page.getByRole('button', { name: 'Register device' }).click()
        const device = page.locator('select[aria-label="Select device"]')
        await device.selectOption({ label: 'Roadside feedback node' })
        await page.getByRole('button', { name: 'Start', exact: true }).click()
        await page.waitForSelector('fieldset:not([disabled])')
        await page.fill('input[name=speed]', '99')
        await page.getByRole('button', { name: 'Inject speed event' }).click()
        await page.waitForFunction(async () => {
          const data = await (await fetch('/api/dashboard')).json()
          return data.gateway_readings.some(
            (r) =>
              r.readings.device_id === 'QA-NODE-001' &&
              r.warning_state === 'Warning' &&
              r.readings.solar_power_w !== undefined,
          )
        })
        await page.waitForSelector('fieldset:not([disabled])')
        if (await page.getByRole('button', { name: 'Dismiss', exact: true }).count())
          await page.getByRole('button', { name: 'Dismiss', exact: true }).click()
        await page
          .locator('section.card')
          .filter({ has: page.getByRole('heading', { name: 'Roadside feedback node', exact: true }) })
          .scrollIntoViewIfNeeded()
        await screenshot('edge-device')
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
        const first = await dashboard()
        await page.locator('button.source').click()
        await page.fill('input[name=seed]', '281')
        await page.getByRole('button', { name: /generate new scenario/i }).click()
        await page.waitForFunction(() =>
          document.querySelector('footer')?.textContent.includes('Seed 281'),
        )
        const second = await dashboard()
        if (
          first.active === second.active ||
          second.runs.length !== 3 ||
          second.observations.some((o) => o.run_id !== second.active)
        )
          throw Error('Run isolation failure')
        console.log(
          'Platform overview, synthetic OpenCV, offline map, node registration, warning, power, reconnect and scenario history verified',
        )
        return
      }
      await page.getByRole('button', { name: 'Enter Platform', exact: true }).click()
      if (
        !(await page.locator('input[name=name]').evaluate((input) => input === document.activeElement))
      )
        throw Error('Private workspace CTA did not focus the operator field')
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
      await page.goto(origin + '/#fleet')
      await page.getByLabel('Audit name').fill('Private QA track audit')
      await page.locator('input[name=captured_at]').fill('2025-11-04T19:00')
      await page.locator('input[name=file]').setInputFiles(process.env.TEST_CLIP)
      await page.locator('input[name=gps]').setInputFiles(process.env.TEST_TRACK)
      await page.getByRole('button', { name: 'Upload and queue analysis' }).click()
      await page
        .getByRole('row', { name: /Private QA track audit.*COMPLETED/ })
        .waitFor({ timeout: 15000 })
      await page.goto(origin + '/#analysis')
      await page.locator('.evidenceImage').first().waitFor()
      await page.goto(origin + '/#map?gps=1')
      await page.locator('input[type=checkbox]:checked').first().waitFor()
      await page.getByRole('combobox', { name: 'Map layer' }).selectOption('Visibility')
      await page.getByRole('button', { name: 'Search workspace' }).click()
      await page.getByRole('textbox', { name: 'Find pages or roads' }).fill('Risk Prioritisation')
      await page.getByRole('dialog').getByRole('link', { name: 'Risk Prioritisation' }).click()
      await page.getByRole('button', { name: 'Reassess segment' }).click()
      await page.waitForSelector('fieldset:not([disabled])')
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
      const newest = page.locator('form.plan').nth(1)
      await newest.locator('input[name=assignee]').fill('QA field engineer')
      await newest.locator('select[name=status]').selectOption('APPROVED')
      await newest.getByRole('button', { name: 'Save' }).click()
      await newest.locator('select[name=status]').selectOption('COMPLETED')
      await newest.locator('input[name=completion_notes]').fill('Demo field review complete')
      await newest.getByRole('button', { name: 'Save' }).click()
      await page.waitForFunction(async () =>
        (await (await fetch('/api/dashboard')).json()).plans.some(
          (p) => p.assignee === 'QA field engineer' && p.completed_result,
        ),
      )
      await page.goto(origin + '/#impact')
      await page.getByRole('button', { name: 'Compare periods' }).click()
      await page.getByText(/comparison · Threshold/).waitFor()
      await page.goto(origin + '/#sos')
      await page.locator('input[name=latitude]').fill('11.22')
      await page.locator('input[name=longitude]').fill('78.16')
      await page.fill('textarea[name=details]', 'Exercise test on a demo road')
      await page.getByRole('button', { name: 'Record local SOS' }).click()
      await page.waitForFunction(
        () => document.querySelectorAll('select[aria-label^=Review]').length === 3,
      )
      await page.locator('select[aria-label^=Review]').first().selectOption('VERIFIED')
      await page.waitForSelector('fieldset:not([disabled])')
      await page.locator('input[name=assignee]').fill('QA reviewer')
      await page.locator('select[name=decision]').selectOption('CONFIRMED')
      await page.locator('textarea[name=notes]').fill('Reviewed synthetic observation')
      await page.getByRole('button', { name: 'Save event decision' }).click()
      await page.getByText('Reviewed synthetic observation', { exact: true }).waitFor()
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
      await page.getByRole('button', { name: 'Open navigation' }).click()
      await page.locator('nav').getByRole('link', { name: 'Road Intelligence Map' }).click()
      await page.getByRole('heading', { name: 'Road Intelligence Map' }).first().waitFor()
      for (const width of [390, 820]) {
        await page.setViewportSize({ width, height: 850 })
        for (const url of routes) {
          await page.evaluate((hash) => (location.hash = hash), url)
          await page.waitForTimeout(150)
          if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2))
            issues.push('overflow ' + width + ' ' + url)
        }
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
