/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

import { chromium, request } from 'playwright'

// Runs only against a new, disposable gateway. No remote services or real accounts.
const root = path.resolve('..')
const sourceSHA = execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
}).trim()
const output = path.resolve(
  process.env.UI_REPORT_DIR || '../.local-tests/ui-regression'
)
const assets = path.resolve(process.env.UI_ASSETS || 'dist')
const logoutOnly = process.env.UI_LOGOUT_ONLY === '1'
fs.mkdirSync(output, { recursive: true })
const runtime = fs.mkdtempSync(path.join(output, 'runtime-'))
const gateway = path.resolve(process.env.UI_GATEWAY || '../new-api')
const server = http.createServer()
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
const portServer = http.createServer()
await new Promise((resolve) => portServer.listen(0, '127.0.0.1', resolve))
const backendPort = portServer.address().port
await new Promise((resolve) => portServer.close(resolve))
const backend = `http://127.0.0.1:${backendPort}`
const upstream = http.createServer((req, res) => {
  req.resume()
  res.setHeader('Content-Type', 'application/json')
  res.end(
    JSON.stringify({
      id: 'local-affinity-fixture',
      object: 'chat.completion',
      model: 'gpt-4o-mini',
      created: 1,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: 'local fixture' },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    })
  )
})
await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve))
const log = fs.openSync(path.join(runtime, 'gateway.log'), 'w')
const app = spawn(gateway, [], {
  cwd: runtime,
  windowsHide: true,
  stdio: ['ignore', log, log],
  env: {
    ...process.env,
    PORT: String(backendPort),
    HOST: '127.0.0.1',
    ENABLE_PPROF: 'false',
    SQLITE_PATH: path.join(runtime, 'isolated.db'),
    SQL_DSN: '',
    LOG_SQL_DSN: '',
    REDIS_CONN_STRING: '',
    SESSION_SECRET: 'disposable-ui-regression-only-20261030',
    GIN_MODE: 'release',
    UPDATE_TASK: 'false',
    GLOBAL_API_RATE_LIMIT_ENABLE: 'false',
    CRITICAL_RATE_LIMIT: '2000',
    HTTP_PROXY: 'http://127.0.0.1:1',
    HTTPS_PROXY: 'http://127.0.0.1:1',
    NO_PROXY: '127.0.0.1,localhost',
  },
})
server.on('request', (req, res) => {
  if (req.url.startsWith('/api/')) {
    const proxy = http.request(
      backend + req.url,
      {
        method: req.method,
        headers: { ...req.headers, host: new URL(backend).host },
      },
      (upstream) => {
        res.writeHead(upstream.statusCode, upstream.headers)
        upstream.pipe(res)
      }
    )
    proxy.on('error', () => {
      if (res.destroyed || res.writableEnded) return
      if (res.headersSent) {
        res.destroy()
        return
      }
      res.writeHead(502)
      res.end()
    })
    req.pipe(proxy)
    return
  }
  let file = path.resolve(
    assets,
    `.${decodeURIComponent(new URL(req.url, origin).pathname)}`
  )
  if (file !== assets && !file.startsWith(assets + path.sep)) {
    res.writeHead(403)
    res.end()
    return
  }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    file = path.join(assets, 'index.html')
  }
  res.setHeader(
    'Content-Type',
    {
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.css': 'text/css',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.ico': 'image/x-icon',
      '.woff2': 'font/woff2',
    }[path.extname(file)] || 'application/octet-stream'
  )
  fs.createReadStream(file)
    .on('error', () => {
      res.statusCode = 503
      res.end('Build artifact unavailable')
    })
    .pipe(res)
})
const results = []
const errors = []

async function renderedContrast(locator, part = 'text', fillColor) {
  const sample = { part, fillColor }
  return locator.evaluate((element, sample) => {
    const { part, fillColor } = sample
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const surfaces = []
    const style = getComputedStyle(element)
    let surface = part === 'focus' ? element.parentElement : element
    while (surface) {
      surfaces.unshift(getComputedStyle(surface).backgroundColor)
      surface = surface.parentElement
    }
    const luminance = () => {
      const [r, g, b] = Array.from(
        context.getImageData(0, 0, 1, 1).data,
        (v) => {
          const srgb = v / 255
          return srgb <= 0.04045
            ? srgb / 12.92
            : ((srgb + 0.055) / 1.055) ** 2.4
        }
      )
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    for (const color of ['white', ...surfaces]) {
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
    }
    const background = luminance()
    const ink =
      part === 'placeholder'
        ? getComputedStyle(element, '::placeholder')
        : style
    if (
      part === 'focus' &&
      (!element.matches(':focus-visible') ||
        style.outlineStyle === 'none' ||
        parseFloat(style.outlineWidth) < 2)
    ) {
      return 0
    }
    context.fillStyle =
      fillColor ?? (part === 'focus' ? style.outlineColor : ink.color)
    context.globalAlpha = Number(ink.opacity)
    context.fillRect(0, 0, 1, 1)
    const foreground = luminance()
    return (
      (Math.max(background, foreground) + 0.05) /
      (Math.min(background, foreground) + 0.05)
    )
  }, sample)
}

async function checkRoseGardenChart(page) {
  const usage = /\/api\/data(?:\/self)?(?:\?|$)/
  const data = ['rose-a', 'rose-b'].map((model_name) => ({
    model_name,
    username: 'uiregression',
    created_at: Math.floor(Date.now() / 1000),
    quota: 500000,
    count: 1,
    token_used: 100,
  }))
  await page.route(usage, (route) =>
    route.fulfill({ json: { success: true, data } })
  )
  const presetKey = 'newapi:theme:v1:preset'
  await page.evaluate(
    (key) => localStorage.setItem(key, 'rose-garden'),
    presetKey
  )
  try {
    await page.goto(`${origin}/dashboard/models`)
    await page.waitForFunction(
      () => document.body.dataset.themePreset === 'rose-garden'
    )
    const panel = page
      .locator('.wcai-chart-panel')
      .filter({ hasText: 'Quota Distribution' })
    const canvas = panel.locator('canvas').first()
    await canvas.waitFor()
    // The two equal-size bars dominate the opaque pixels in the plot area.
    const colors = await page.waitForFunction(
      (canvas) => {
        const { width, height } = canvas
        if (!width || !height) return false
        const pixels = canvas
          .getContext('2d')
          .getImageData(0, 0, width, height * 0.8).data
        const counts = new Map()
        for (let i = 0; i < pixels.length; i += 16) {
          if (pixels[i + 3] !== 255) continue
          const rgb = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]
          counts.set(rgb, (counts.get(rgb) ?? 0) + 1)
        }
        const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 2)
        if (top.length < 2 || top[1][1] < width * height * 0.002) return false
        return top.map(([rgb]) => `#${rgb.toString(16).padStart(6, '0')}`)
      },
      await canvas.elementHandle()
    )
    await panel.screenshot({
      path: path.join(output, 'rose-garden-light-chart.png'),
      animations: 'disabled',
    })
    for (const color of await colors.jsonValue()) {
      const ratio = await renderedContrast(panel, 'series', color)
      assert.ok(
        ratio >= 3,
        `Rose Garden chart series ${color} contrast: ${ratio.toFixed(2)}`
      )
    }
  } finally {
    await page.evaluate((key) => localStorage.removeItem(key), presetKey)
    await page.unroute(usage)
  }
}

let browser
try {
  await new Promise((resolve, reject) => {
    const start = Date.now()
    const probe = async () => {
      if (app.exitCode !== null) {
        reject(new Error(`Gateway exited: ${app.exitCode}`))
        return
      }
      try {
        if ((await fetch(`${backend}/api/setup`)).ok) {
          resolve()
          return
        }
      } catch {
        /* wait for readiness */
      }
      if (Date.now() - start > 60000) {
        reject(new Error('Gateway readiness timeout'))
        return
      }
      setTimeout(probe, 200)
    }
    void probe()
  })
  const credentials = {
    username: 'uiregression',
    password: 'Disposable-UI-Only-2026!',
  }
  await assert.rejects(
    fetch(`http://127.0.0.2:${backendPort}/api/setup`, {
      signal: AbortSignal.timeout(3000),
    }),
    (error) =>
      error.code === 'ECONNREFUSED' || error.cause?.code === 'ECONNREFUSED',
    'HOST must restrict the real gateway listener to 127.0.0.1'
  )
  results.push({
    status: 'PASS',
    scope: 'HOST=127.0.0.1 serves its configured address and refuses 127.0.0.2',
  })
  const setup = await fetch(`${backend}/api/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...credentials,
      confirmPassword: credentials.password,
      SelfUseModeEnabled: false,
      DemoSiteEnabled: false,
    }),
  }).then((r) => r.json())
  assert.ok(setup.success, JSON.stringify(setup))
  browser = await chromium.launch({
    headless: true,
    chromiumSandbox: true,
    ...(process.env.UI_BROWSER
      ? { executablePath: process.env.UI_BROWSER }
      : {}),
  })
  const seed = await browser.newContext()
  const seedLogin = await seed.request
    .post(`${origin}/api/user/login`, { data: credentials })
    .then((response) => response.json())
  assert.ok(seedLogin.success)
  await seed.setExtraHTTPHeaders({
    Authorization: `Bearer ${seedLogin.data.access_token}`,
  })
  const channel = await seed.request
    .post(`${origin}/api/channel`, {
      data: {
        mode: 'single',
        channel: {
          type: 1,
          name: 'LOCAL UI FIXTURE',
          key: 'sk-fictional-ui-only',
          base_url: `http://127.0.0.1:${upstream.address().port}`,
          models: 'gpt-4o-mini',
          group: 'default',
          status: 1,
        },
      },
    })
    .then((response) => response.json())
  assert.ok(channel.success, 'Create the local catalog and affinity fixture')
  const tokenCreated = await seed.request
    .post(`${origin}/api/token/`, {
      data: {
        name: 'local-affinity-fixture',
        expired_time: -1,
        unlimited_quota: true,
        group: 'default',
      },
    })
    .then((response) => response.json())
  assert.equal(tokenCreated.success, true, 'Create a disposable relay token')
  const tokens = await seed.request
    .get(`${origin}/api/token/`)
    .then((response) => response.json())
  const tokenID = tokens.data.items.find(
    (item) => item.name === 'local-affinity-fixture'
  )?.id
  assert.equal(typeof tokenID, 'number')
  const relayToken = await seed.request
    .post(`${origin}/api/token/${tokenID}/key`)
    .then((response) => response.json())
  assert.equal(relayToken.success, true)
  const relayKey = relayToken.data.key
  await seed.close()
  for (const theme of logoutOnly ? ['light'] : ['light', 'dark']) {
    for (const width of logoutOnly ? [1440] : [1440, 390, 320]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        colorScheme: theme,
        reducedMotion: 'reduce',
      })
      await context.addInitScript((mode) => {
        localStorage.setItem('i18nextLng', 'en')
        localStorage.setItem('newapi:theme:v1:mode', mode)
      }, theme)
      await context.route('**/*', (route) =>
        new URL(route.request().url()).origin === origin
          ? route.continue()
          : route.abort()
      )
      const page = await context.newPage()
      page.on('pageerror', (error) =>
        errors.push({ theme, width, url: page.url(), message: error.message })
      )
      for (const route of logoutOnly
        ? []
        : ['/', '/sign-in', '/sign-up', '/pricing', '/about']) {
        await page.goto(origin + route)
        await page.waitForLoadState('networkidle')
        await page.locator('#root').filter({ hasText: /\S/ }).waitFor()
        await page.evaluate(() => document.fonts.ready)
        assert.equal(new URL(page.url()).pathname, route)
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1
          ),
          `${route} overflow at ${width}/${theme}`
        )
        if (route === '/') {
          assert.ok(await page.locator('main h1').isVisible())
          const description = await renderedContrast(
            page.locator('.wucora-hero-description')
          )
          const action = await renderedContrast(
            page
              .locator('.wucora-hero .wucora-actions [data-slot="button"]')
              .first()
          )
          assert.ok(
            description >= 4.5,
            `Homepage description contrast: ${description}`
          )
          assert.ok(action >= 4.5, `Homepage action contrast: ${action}`)
        }
        if (route === '/' || route === '/sign-in') {
          const surface = route === '/' ? '.wucora-landing' : '.wcai-auth'
          const assetPattern =
            route === '/'
              ? 'console-sunset[^/]*[.]jpg$'
              : 'monet-sunrise[^/]*[.]webp$'
          const art = await page
            .locator(surface)
            .evaluate(async (element, pattern) => {
              const style = getComputedStyle(element)
              const url = style.backgroundImage.match(/url\("([^"]+)"\)/)?.[1]
              if (!url) return false

              const asset = new URL(url, location.href)
              if (
                asset.origin !== location.origin ||
                !new RegExp(pattern).test(
                  asset.pathname.split('/').at(-1) ?? ''
                )
              ) {
                return false
              }

              const painting = new Image()
              painting.src = asset.href
              await painting.decode()
              return (
                painting.naturalWidth >= 400 &&
                style.backgroundSize.split(',').at(-1)?.trim() === 'cover'
              )
            }, assetPattern)
          assert.ok(
            art,
            `${route} uses the expected local artwork as a page background`
          )
        }
        if (route === '/pricing') {
          await page.getByText('gpt-4o-mini', { exact: true }).first().waitFor()
          const search = page.getByRole('textbox', { name: 'Search models' })
          const placeholder = await renderedContrast(search, 'placeholder')
          assert.ok(
            placeholder >= 4.5,
            `Model search placeholder contrast: ${placeholder}`
          )
          await search.focus()
          const focus = await renderedContrast(search, 'focus')
          assert.ok(
            focus >= 3,
            `Model search keyboard focus contrast: ${focus}`
          )
          await search.blur()
        }
        if (route === '/sign-in') {
          const form = page.locator('.wcai-auth-panel')
          const username = form.getByPlaceholder('Enter your username or email')
          await username.focus()
          await page.keyboard.press('Tab')
          assert.equal(
            await page.evaluate(() =>
              document.activeElement?.getAttribute('type')
            ),
            'password',
            'The framed form retains keyboard order from username to password'
          )
          await page
            .getByRole('button', { name: 'Show password', exact: true })
            .click()
          assert.equal(
            await page
              .getByPlaceholder('Enter password', { exact: true })
              .getAttribute('type'),
            'text'
          )
          await page
            .getByRole('button', { name: 'Hide password', exact: true })
            .click()
        }
        await page.screenshot({
          path: path.join(
            output,
            `${route.replaceAll('/', '_') || 'home'}-${width}-${theme}.png`
          ),
          fullPage: true,
        })
        results.push({
          route,
          theme,
          width,
          status: 'PASS',
          scope: 'real gateway, anonymous layout',
        })
      }
      await page.goto(`${origin}/keys`)
      await page.waitForURL('**/sign-in**')
      const login = await context.request
        .post(`${origin}/api/user/login`, { data: credentials })
        .then((r) => r.json())
      assert.ok(login.success, 'Fixture sign-in must succeed')
      if (!logoutOnly && width === 1440 && theme === 'light') {
        await checkRoseGardenChart(page)
        results.push({
          route: '/dashboard/models',
          theme,
          width,
          status: 'PASS',
          scope: 'Rose Garden chart series contrast on the rendered panel',
        })
      }
      for (const route of logoutOnly
        ? ['/dashboard/overview']
        : [
            '/dashboard/overview',
            '/models/metadata',
            '/system-settings/site/footer',
          ]) {
        await page.goto(origin + route)
        await page.waitForLoadState('networkidle')
        assert.equal(new URL(page.url()).pathname, route.split('?')[0])
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1
          ),
          `${route} overflow at ${width}/${theme}`
        )
        await page.locator('header').first().waitFor()
        assert.ok(await page.locator('header').first().isVisible())
        await page.screenshot({
          path: path.join(
            output,
            `${route.split('?')[0].replaceAll('/', '_')}-${width}-${theme}.png`
          ),
          fullPage: true,
        })
        results.push({
          route,
          theme,
          width,
          status: 'PASS',
          scope: 'real local account, authenticated layout',
        })
      }
      if (!logoutOnly) {
        const routingRoute = '/system-settings/request-policies/routing'
        const headers = { Authorization: `Bearer ${login.data.access_token}` }
        const rules = [
          { name: 'WuCora session', key: 'X-Wucora-Session' },
          { name: 'Other session', key: 'X-Other-Session' },
        ].map(({ name, key }) => ({
          name,
          model_regex: ['^gpt-4o-mini$'],
          path_regex: [],
          key_sources: [{ type: 'request_header', key }],
          ttl_seconds: 3600,
          session_mode: 'prefer',
          include_rule_name: true,
          include_model_name: false,
          include_using_group: false,
        }))
        const configured = await context.request
          .patch(`${origin}/api/option/request_policy`, {
            headers,
            data: {
              options: {
                'channel_affinity_setting.enabled': 'true',
                'channel_affinity_setting.session_mode': 'prefer',
                'channel_affinity_setting.rules': JSON.stringify(rules),
              },
            },
          })
          .then((response) => response.json())
        assert.equal(configured.success, true, 'Save real session rules')
        await context.request.delete(
          `${origin}/api/option/channel_affinity_cache?all=true`,
          { headers }
        )
        for (const key of ['X-Wucora-Session', 'X-Other-Session']) {
          // Tokens stay in memory; request-client failure logs must not expose them.
          const response = await fetch(`${backend}/v1/chat/completions`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${relayKey}`,
              'Content-Type': 'application/json',
              [key]: `session-${width}-${theme}`,
            },
            body: JSON.stringify({
              model: 'gpt-4o-mini',
              messages: [{ role: 'user', content: 'local fixture' }],
              max_tokens: 8,
            }),
          })
          assert.equal(
            response.status,
            200,
            'Local relay request must create a real session binding'
          )
          assert.equal((await response.json()).object, 'chat.completion')
        }
        await page.goto(origin + routingRoute)
        const clearRule = page.getByRole('button', {
          name: 'Clear cache for WuCora session',
          exact: true,
        })
        const otherRule = page.getByRole('button', {
          name: 'Clear cache for Other session',
          exact: true,
        })
        await clearRule.waitFor()
        const cacheCell = clearRule.locator('xpath=ancestor::td')
        const stats = await context.request
          .get(`${origin}/api/option/channel_affinity_cache`, { headers })
          .then((response) => response.json())
        assert.equal(
          stats.data.by_rule_name['WuCora session'],
          1,
          'First rule has a real cached binding'
        )
        assert.equal(
          stats.data.by_rule_name['Other session'],
          1,
          'Second rule has a real cached binding'
        )
        await cacheCell.getByText('1', { exact: true }).waitFor()
        assert.equal(await clearRule.isEnabled(), true)
        const mutations = []
        const recordMutation = (request) => {
          if (
            request.method() === 'DELETE' &&
            new URL(request.url()).pathname ===
              '/api/option/channel_affinity_cache'
          ) {
            mutations.push(new URL(request.url()).search)
          }
        }
        page.on('request', recordMutation)
        await page
          .getByRole('button', {
            name: 'Refresh cache statistics',
            exact: true,
          })
          .click()
        await clearRule.click()
        const confirmation = page.getByRole('alertdialog', {
          name: 'Confirm clearing cache for this rule',
        })
        await confirmation
          .getByRole('button', { name: 'Cancel', exact: true })
          .click()
        assert.deepEqual(
          mutations,
          [],
          'Refresh and cancel must leave cache bindings intact'
        )
        await clearRule.click()
        await confirmation
          .getByRole('button', { name: 'Clear cache', exact: true })
          .click()
        await cacheCell.getByText('0', { exact: true }).waitFor()
        await otherRule
          .locator('xpath=ancestor::td')
          .getByText('1', { exact: true })
          .waitFor()
        assert.deepEqual(mutations, ['?rule_name=WuCora+session'])
        await page
          .getByRole('button', { name: 'Clear All Cache', exact: true })
          .click()
        const clearAll = page.getByRole('alertdialog', {
          name: 'Confirm clearing all channel affinity cache',
        })
        assert.equal(
          await clearAll.evaluate(
            (element) =>
              element.getBoundingClientRect().right <= innerWidth + 1 &&
              element.getBoundingClientRect().left >= -1
          ),
          true
        )
        await page.screenshot({
          path: path.join(output, `affinity-confirm-${width}-${theme}.png`),
          fullPage: true,
          animations: 'disabled',
        })
        await clearAll
          .getByRole('button', { name: 'Clear All Cache', exact: true })
          .click()
        await otherRule
          .locator('xpath=ancestor::td')
          .getByText('0', { exact: true })
          .waitFor()
        await page
          .locator('[role="alertdialog"]')
          .waitFor({ state: 'detached' })
        assert.equal(mutations.length, 2)
        page.off('request', recordMutation)
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1
          ),
          true,
          `Session rules overflow at ${width}/${theme}`
        )
        await page.screenshot({
          path: path.join(output, `affinity-rules-${width}-${theme}.png`),
          fullPage: true,
        })
        results.push({
          route: routingRoute,
          theme,
          width,
          status: 'PASS',
          scope:
            'real saved rules and local relay bindings: refresh/cancel preserve both, per-rule clear preserves other binding, clear-all removes it; responsive screenshots',
        })
      }
      if (!logoutOnly) {
        const pricingRoute = '/system-settings/billing/model-pricing'
        const headers = { Authorization: `Bearer ${login.data.access_token}` }
        const snapshot = await context.request
          .get(`${origin}/api/option/model_pricing?model=gpt-image-2`, {
            headers,
          })
          .then((response) => response.json())
        assert.equal(snapshot.success, true)
        const fixture = await context.request
          .patch(`${origin}/api/option/model_pricing`, {
            headers,
            data: {
              changes: [
                {
                  model_name: 'gpt-image-2',
                  expected_version:
                    snapshot.data.entries[0]?.version ||
                    snapshot.data.empty_version,
                  pricing: { ModelPrice: 0.04 },
                },
              ],
            },
          })
          .then((response) => response.json())
        assert.equal(
          fixture.success,
          true,
          'Seed a saved price in the disposable gateway'
        )
        await page.goto(origin + pricingRoute)
        await page
          .getByPlaceholder('Search models...', { exact: true })
          .fill('gpt-image-2')
        const row = page.getByRole('row').filter({ hasText: 'gpt-image-2' })
        await row
          .getByRole('button', { name: 'Open menu', exact: true })
          .click()
        await page
          .getByRole('menuitem', { name: 'Delete', exact: true })
          .click()
        await row.getByText('Pending deletion', { exact: true }).waitFor()
        await row.getByRole('button', { name: 'Undo', exact: true }).click()
        await row
          .getByRole('button', { name: 'Open menu', exact: true })
          .click()
        await page
          .getByRole('menuitem', { name: 'Delete', exact: true })
          .click()
        const save = page
          .getByRole('button', { name: /Save model prices/ })
          .filter({ visible: true })
          .first()
        await save.click()
        const dialog = page.getByRole('alertdialog', {
          name: 'Confirm price changes',
        })
        await dialog
          .getByText('Remove saved price', { exact: true })
          .filter({ visible: true })
          .waitFor()
        assert.ok(
          await dialog.evaluate(
            (element) =>
              element.getBoundingClientRect().right <= innerWidth + 1 &&
              element.getBoundingClientRect().left >= -1
          ),
          `Price confirmation overflow at ${width}/${theme}`
        )
        await dialog.evaluate(async (element) => {
          await Promise.all(
            element.getAnimations().map((animation) => animation.finished)
          )
        })
        assert.equal(
          await dialog.evaluate((element) => getComputedStyle(element).opacity),
          '1',
          'Capture the settled confirmation, after its enter animation'
        )
        await page.screenshot({
          path: path.join(output, `pricing-confirm-${width}-${theme}.png`),
          fullPage: true,
          animations: 'disabled',
        })
        await dialog
          .getByRole('button', { name: 'Cancel', exact: true })
          .click()
        const before = await context.request
          .get(`${origin}/api/option/model_pricing?model=gpt-image-2`, {
            headers,
          })
          .then((response) => response.json())
        assert.equal(
          before.data.entries[0].configured.ModelPrice,
          0.04,
          'Cancel must leave the saved price unchanged'
        )
        await save.click()
        const [saved] = await Promise.all([
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname ===
                '/api/option/model_pricing' &&
              response.request().method() === 'PATCH'
          ),
          dialog
            .getByRole('button', { name: 'Confirm and save', exact: true })
            .click(),
        ])
        assert.equal((await saved.json()).success, true)
        const after = await context.request
          .get(`${origin}/api/option/model_pricing?model=gpt-image-2`, {
            headers,
          })
          .then((response) => response.json())
        assert.equal(
          after.data.entries[0].configured.ModelPrice,
          undefined,
          'Only confirmation removes the saved override'
        )
        results.push({
          route: pricingRoute,
          theme,
          width,
          status: 'PASS',
          scope:
            'real saved price: pending deletion, undo, cancel preserves data, confirmation persists deletion; responsive dialog screenshot',
        })
      }
      if (width === 1440 && theme === 'light') {
        let replay
        let replayStage = 'browser-session-snapshot'
        try {
          // Capture the actual browser session after its latest bootstrap.
          // Keep all credentials in memory, including on assertion failures.
          const [response] = await Promise.all([
            page.waitForResponse(
              (response) =>
                new URL(response.url()).pathname === '/api/user/auth/refresh' &&
                response.request().method() === 'POST'
            ),
            page.reload(),
          ])
          assert.equal(response.status(), 200)
          const bundle = (await response.json()).data
          const sid = bundle?.session?.sid
          assert.equal(typeof sid === 'string' && sid.length > 0, true)
          const cookie = (
            await context.cookies(`${origin}/api/user/auth/refresh`)
          ).find((entry) => entry.name === 'new_api_refresh')
          assert.equal(Boolean(cookie?.value), true)
          replay = await request.newContext({
            baseURL: origin,
            userAgent: await page.evaluate(() => navigator.userAgent),
            extraHTTPHeaders: {
              Cookie: `${cookie.name}=${cookie.value}`,
              'X-Auth-Session': sid,
            },
          })
          // Exercise exactly the frozen cookie before logout. Refresh rotates
          // it; give the new cookie back to the browser for its real UI logout.
          replayStage = 'saved-refresh-valid-before-logout'
          const validRefresh = await replay.post('/api/user/auth/refresh')
          assert.equal(validRefresh.status(), 200)
          const refreshed = await validRefresh.json()
          assert.equal(refreshed.success, true)
          assert.equal(refreshed.data?.session?.sid === sid, true)
          assert.equal(
            refreshed.data.access_expires_at > Date.now() / 1000 + 60,
            true
          )
          await context.addCookies((await replay.storageState()).cookies)
          const accessHeaders = {
            Authorization: `Bearer ${refreshed.data.access_token}`,
          }
          replayStage = 'saved-access-valid-before-logout'
          const validAccess = await replay.get('/api/option/', {
            headers: accessHeaders,
          })
          assert.equal(validAccess.status(), 200)
          assert.equal((await validAccess.json()).success, true)
          replayStage = 'normal-ui-logout'
          await page
            .locator('header button')
            .filter({ has: page.locator('[data-slot="avatar"]') })
            .click()
          await page
            .getByRole('menuitem', { name: 'Sign out', exact: true })
            .click()
          await page
            .getByRole('alertdialog')
            .getByRole('button', { name: 'Sign out', exact: true })
            .click()
          await page.waitForURL('**/sign-in**')
          assert.equal(await page.locator('.wcai-console').count(), 0)
          // Probe access first: replaying a rotated refresh cookie must not
          // itself revoke a still-active session and hide a broken logout.
          replayStage = 'saved-access-rejected-after-logout'
          const deniedAccess = await replay.get('/api/option/', {
            headers: accessHeaders,
          })
          assert.equal(deniedAccess.status(), 401)
          assert.equal((await deniedAccess.json()).code, 'AUTH_SESSION_REVOKED')
          replayStage = 'saved-refresh-rejected-after-logout'
          const deniedRefresh = await replay.post('/api/user/auth/refresh')
          assert.equal(deniedRefresh.status(), 401)
          assert.equal(
            (await deniedRefresh.json()).code,
            'AUTH_SESSION_REVOKED'
          )
          replayStage = 'protected-route-reentry'
          await page.goto(`${origin}/dashboard/overview`)
          await page.waitForURL('**/sign-in**')
          results.push({
            route: '/sign-out',
            theme,
            width,
            status: 'PASS',
            scope:
              'credentials valid before logout; frozen access token and refresh cookie rejected as revoked after UI logout; authenticated DOM removed; protected route denied',
            sessionReplay: {
              sameSession: true,
              beforeLogout: {
                refresh: validRefresh.status(),
                access: validAccess.status(),
              },
              afterLogout: {
                access: deniedAccess.status(),
                refresh: deniedRefresh.status(),
                code: 'AUTH_SESSION_REVOKED',
              },
              accessCheckedBeforeRefreshReplay: true,
            },
          })
        } catch {
          // Playwright request errors can include headers in their call log.
          throw new Error(
            `Logout regression failed at ${replayStage}; credentials omitted`
          )
        } finally {
          await replay?.dispose()
        }
      }
      await context.close()
    }
  }

  if (!logoutOnly) {
    let stage = 'seed-batch-fixtures'
    let fixture
    try {
      const cacheModels = [
        {
          name: 'gpt-ui-cache',
          expression:
            'tier("cache", p * 4 + c * 20 + cr * 0 + cc * 5 + cc12h * 10)',
          labels: ['Cache Write (30m)', 'Cache Write (12h)'],
        },
        {
          name: 'claude-ui-cache',
          expression:
            'tier("cache", p * 4 + c * 20 + cr * 0 + cc * 5 + cc1h * 8)',
          labels: ['Cache Write (5m)', 'Cache Write (1h)'],
        },
        {
          name: 'gemini-ui-cache',
          expression: 'tier("cache", p * 4 + c * 20 + cr * 0.4)',
          labels: ['Cache Read'],
        },
      ]
      fixture = await browser.newContext()
      const signedIn = await fixture.request
        .post(origin + '/api/user/login', { data: credentials })
        .then((r) => r.json())
      assert.equal(signedIn.success, true)
      const headers = { Authorization: 'Bearer ' + signedIn.data.access_token }
      const created = await fixture.request
        .post(origin + '/api/channel', {
          headers,
          data: {
            mode: 'single',
            channel: {
              type: 1,
              name: 'LOCAL CACHE DISPLAY FIXTURE',
              key: 'sk-fictional-ui-only',
              base_url: 'http://127.0.0.1:' + upstream.address().port,
              models: cacheModels.map((model) => model.name).join(','),
              group: 'default',
              status: 1,
            },
          },
        })
        .then((r) => r.json())
      assert.equal(created.success, true)
      for (const model of cacheModels) {
        const snapshot = await fixture.request
          .get(origin + '/api/option/model_pricing?model=' + model.name, {
            headers,
          })
          .then((r) => r.json())
        assert.equal(snapshot.success, true)
        const saved = await fixture.request
          .patch(origin + '/api/option/model_pricing', {
            headers,
            data: {
              changes: [
                {
                  model_name: model.name,
                  expected_version:
                    snapshot.data.entries[0]?.version ||
                    snapshot.data.empty_version,
                  pricing: {
                    'billing_setting.billing_mode': 'tiered_expr',
                    'billing_setting.billing_expr': model.expression,
                  },
                },
              ],
            },
          })
          .then((r) => r.json())
        assert.equal(saved.success, true)
      }
      for (const theme of ['light', 'dark']) {
        for (const width of [1440, 390, 320]) {
          stage = 'group-editor-' + width + '-' + theme
          const context = await browser.newContext({
            viewport: { width, height: 900 },
            colorScheme: theme,
            reducedMotion: 'reduce',
          })
          try {
            await context.addInitScript((mode) => {
              localStorage.setItem('i18nextLng', 'en')
              localStorage.setItem('newapi:theme:v1:mode', mode)
            }, theme)
            await context.route('**/*', (route) =>
              new URL(route.request().url()).origin === origin
                ? route.continue()
                : route.abort()
            )
            const login = await context.request
              .post(origin + '/api/user/login', { data: credentials })
              .then((r) => r.json())
            assert.equal(login.success, true)
            const auth = { Authorization: 'Bearer ' + login.data.access_token }
            for (const [key, value] of [
              ['GroupRatio', { default: 1, vip: 0.8 }],
              [
                'GroupGroupRatio',
                { vip: { default: 0.55 }, default: { vip: 1.2 } },
              ],
            ]) {
              const seeded = await context.request
                .put(origin + '/api/option/', {
                  headers: auth,
                  data: { key, value: JSON.stringify(value) },
                })
                .then((r) => r.json())
              assert.equal(seeded.success, true)
            }
            const page = await context.newPage()
            page.on('pageerror', (error) =>
              errors.push({
                theme,
                width,
                url: page.url(),
                message: error.message,
              })
            )
            const groupRoute = '/system-settings/billing/group-pricing'
            await page.goto(origin + groupRoute)
            await page
              .getByRole('tab', { name: 'Special ratio rules', exact: true })
              .click()
            const toggle = page.getByRole('button', {
              name: 'Rules for vip',
              exact: true,
            })
            stage = 'group-collapsed-trigger-' + width + '-' + theme
            await toggle.waitFor()
            assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
            assert.equal(
              await page.getByText('0.55', { exact: true }).count(),
              0
            )
            await page.screenshot({
              path: path.join(
                output,
                'groups-collapsed-' + width + '-' + theme + '.png'
              ),
              fullPage: true,
            })
            await toggle.click()
            assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
            const row = page.getByRole('row').filter({ hasText: '0.55' })
            await row.getByRole('button', { name: 'Edit', exact: true }).click()
            const dialog = page.getByRole('dialog', {
              name: 'Edit ratio override',
              exact: true,
            })
            await dialog.getByPlaceholder('1', { exact: true }).fill('0.6')
            await dialog
              .getByRole('button', { name: 'Update', exact: true })
              .click()
            stage = 'group-dialog-close-' + width + '-' + theme
            await dialog.waitFor({ state: 'detached' })
            stage = 'group-updated-ratio-' + width + '-' + theme
            await page.getByRole('cell', { name: /^0\.6\b/ }).waitFor()
            const [response] = await Promise.all([
              page.waitForResponse(
                (r) =>
                  new URL(r.url()).pathname === '/api/option/' &&
                  r.request().method() === 'PUT' &&
                  r.request().postDataJSON()?.key === 'GroupGroupRatio'
              ),
              page
                .getByRole('button', {
                  name: 'Save group settings',
                  exact: true,
                })
                .filter({ visible: true })
                .first()
                .click(),
            ])
            assert.equal((await response.json()).success, true)
            const options = await context.request
              .get(origin + '/api/option/', { headers: auth })
              .then((r) => r.json())
            assert.equal(options.success, true)
            assert.deepEqual(
              JSON.parse(
                options.data.find((o) => o.key === 'GroupGroupRatio').value
              ),
              { vip: { default: 0.6 }, default: { vip: 1.2 } }
            )
            assert.ok(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth + 1
              )
            )
            await page.screenshot({
              path: path.join(
                output,
                'groups-edited-' + width + '-' + theme + '.png'
              ),
              fullPage: true,
            })
            results.push({
              route: groupRoute,
              theme,
              width,
              status: 'PASS',
              batch: '669d7749',
              scope:
                'default collapsed, expand to edit, real saved override updated; other rule preserved',
            })

            for (const model of cacheModels) {
              stage = 'cache-pricing-' + model.name + '-' + width + '-' + theme
              const route = '/pricing/' + model.name
              await page.goto(origin + route + '?tokenUnit=M')
              await page
                .getByRole('heading', { name: model.name, exact: true })
                .waitFor()
              const title = page.getByRole('heading', {
                name: model.name,
                exact: true,
              })
              assert.ok(
                await title.evaluate(
                  (element) => element.scrollWidth <= element.clientWidth + 1
                ),
                'Model names remain readable inside the shared detail header'
              )
              const tabs = page.getByRole('tablist').first()
              const initialTop = await tabs.evaluate(
                (element) => element.getBoundingClientRect().top
              )
              await page.evaluate(
                (top) =>
                  window.scrollTo({ top: top + 80, behavior: 'instant' }),
                initialTop
              )
              const pinnedTop = await tabs.evaluate(
                (element) => element.getBoundingClientRect().top
              )
              assert.ok(
                (await page.evaluate(() => window.scrollY)) > initialTop &&
                  pinnedTop >= 0 &&
                  pinnedTop <= 1,
                'Model detail tabs stay reachable while scrolling the price table'
              )
              await page.evaluate(() =>
                window.scrollTo({ top: 0, behavior: 'instant' })
              )
              for (const label of model.labels) {
                await page.getByText(label, { exact: true }).first().waitFor()
              }
              if (model.name === 'gemini-ui-cache') {
                assert.equal(
                  await page.getByText(/Cache Write/).count(),
                  0,
                  'Gemini cache reads must not invent write duration prices'
                )
              } else {
                assert.match(
                  await page.locator('main').innerText(),
                  /\$\s*0(?:\.0+)?\b/,
                  'Explicit zero cache read price remains visible'
                )
              }
              assert.ok(
                await page.evaluate(
                  () => document.documentElement.scrollWidth <= innerWidth + 1
                )
              )
              await page.screenshot({
                path: path.join(
                  output,
                  'cache-' + model.name + '-' + width + '-' + theme + '.png'
                ),
                fullPage: true,
              })
              results.push({
                route,
                theme,
                width,
                status: 'PASS',
                batch: '669d7749',
                scope:
                  'real saved expression, model-specific cache durations and explicit zero display',
                expectedLabels: model.labels,
              })
            }
          } finally {
            await context.close()
          }
        }
      }
    } catch (error) {
      const message = String(error.message || error)
        .split('\n')[0]
        .replaceAll(/Bearer [A-Za-z0-9._~+\/=-]+/g, 'Bearer [redacted]')
        .replaceAll(
          /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
          '[redacted JWT]'
        )
      throw new Error(
        'Batch 669d7749 regression failed at ' + stage + ': ' + message
      )
    } finally {
      await fixture?.close()
    }
  }

  assert.deepEqual(errors, [])
} catch (error) {
  results.push({ status: 'FAIL', message: error.stack })
  process.exitCode = 1
} finally {
  await browser?.close()
  app.kill()
  server.close()
  upstream.close()
  fs.closeSync(log)
  fs.writeFileSync(
    path.join(output, 'result.json'),
    JSON.stringify(
      {
        root,
        sourceSHA,
        integratedUpstream: JSON.parse(
          fs.readFileSync(path.join(root, '.github/wucora-ui.json'), 'utf8')
        ).integratedUpstream,
        assets,
        browser: process.env.UI_BROWSER || 'playwright Chromium',
        check: logoutOnly ? 'logout' : 'full',
        sandbox: true,
        results,
        errors,
      },
      null,
      2
    )
  )
  console.log(
    JSON.stringify({
      passed: results.filter((r) => r.status === 'PASS').length,
      failures: results.filter((r) => r.status === 'FAIL'),
      output,
    })
  )
}
