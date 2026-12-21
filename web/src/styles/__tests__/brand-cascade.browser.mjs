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
// Run after `bun run build`: node src/styles/__tests__/brand-cascade.browser.mjs
// Uses an installed Chrome (or CHROME_BIN) and the real production stylesheet.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const webRoot = resolve(import.meta.dirname, '../../..')
const dist = join(webRoot, 'dist')
const index = readFileSync(join(dist, 'index.html'), 'utf8')
const stylesheets = [
  ...index.matchAll(/<link\b[^>]*href="([^"]+\.css)"[^>]*>/g),
]
assert.ok(stylesheets.length > 0, 'Build the frontend before running this test')
const links = stylesheets
  .map(([, href]) => {
    assert.ok(
      !href.includes('://'),
      'Only local build stylesheets may be loaded'
    )
    return `<link rel="stylesheet" href="${pathToFileURL(resolve(dist, href.replace(/^\//, '')))}">`
  })
  .join('\n')
let chrome = process.env.CHROME_BIN
if (!chrome) {
  if (process.platform === 'win32') {
    chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  } else if (process.platform === 'darwin') {
    chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  } else {
    chrome = 'google-chrome'
  }
}
const temporary = mkdtempSync(join(tmpdir(), 'wcai-cascade-'))
try {
  const document = join(temporary, 'test.html')
  writeFileSync(
    document,
    `<!doctype html><html><head>${links}</head><body>
    <div id="root">
    <div class="wcai-console">
      <header class="wcai-app-header"></header>
      <div class="wcai-page-heading"></div>
      <aside data-slot="sidebar-inner"></aside>
      <div class="wcai-usage-metrics bg-card"></div>
      <div class="wcai-chart-panel bg-card"></div>
      <div class="wcai-credit"></div>
      <div id="table-wrap" class="bg-card">
        <div data-slot="table-container"><table data-slot="table"></table></div>
      </div>
      <div class="wcai-page-footer bg-background"></div>
      <div id="surface-card" data-slot="card" class="bg-card"></div>
      <div id="normal" data-slot="card" class="ring-1 ring-foreground/10"></div>
      <div id="danger" data-slot="card" class="ring-1 ring-destructive/30"></div>
      <div id="plain" data-slot="card" class="ring-1 ring-foreground/10 shadow-none"></div>
      <div id="border" data-slot="card" class="border border-primary/70"></div>
      <button id="active-nav" data-slot="sidebar-menu-button" data-active class="ring-sidebar-ring focus-visible:ring-2">Active navigation</button>
    </div>
    <div class="wcai-hero"><button id="primary" data-slot="button" class="bg-primary ring-ring/50 focus-visible:ring-3">Get started</button></div>
    <div class="wcai-public wcai-pricing"><input id="search" type="text" class="ring-ring/50 focus-visible:ring-3" aria-label="Search"></div>
    <div class="wucora-landing"><div class="wucora-landing-header"><div class="wucora-nav-frame"></div></div>
      <div class="wucora-hero"><div class="wucora-aperture"></div><div class="wucora-section-index"></div></div>
      <section class="wucora-discovery"></section>
      <section class="wucora-integration"></section>
      <section class="wucora-workspace"></section>
      <section class="wucora-start"></section>
      <div class="wucora-home-footer"><footer></footer></div>
    </div>
    <div class="wcai-auth"><aside class="wcai-auth-story"></aside><div class="wcai-auth-panel">
      <input id="auth-input" data-slot="form-control" class="border-input border h-8 focus-visible:ring-3 focus-visible:ring-ring/50" aria-label="Username">
      <input id="invalid-input" data-slot="input" aria-invalid="true" class="border border-input aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20" aria-label="Invalid username">
      <input id="disabled-input" data-slot="input" disabled class="disabled:opacity-50" aria-label="Disabled username">
      <button id="auth-submit" type="submit" class="bg-primary text-primary-foreground">Sign in</button>
    </div></div>
    </div>
    <div data-slot="dialog-content"></div><div data-slot="sheet-content" class="wucora-mobile-nav"></div>
    <pre id="results"></pre>
    <script>addEventListener('load', () => {
      const results = [];
      for (const mode of ['light', 'dark']) {
        document.documentElement.classList.toggle('dark', mode === 'dark');
        const normal = getComputedStyle(document.getElementById('normal')).boxShadow;
        const danger = getComputedStyle(document.getElementById('danger')).boxShadow;
        const plain = getComputedStyle(document.getElementById('plain')).boxShadow;
        const card = document.getElementById('border');
        card.setAttribute('data-slot', 'card');
        const border = getComputedStyle(card).borderColor;
        card.removeAttribute('data-slot');
        const nav = document.getElementById('active-nav');
        nav.blur();
        const restingShadow = getComputedStyle(nav).boxShadow;
        nav.focus({ focusVisible: true });
        const navigationFocus = nav.matches(':focus-visible') && getComputedStyle(nav).boxShadow !== restingShadow;
        const primary = document.getElementById('primary');
        const primaryShadow = getComputedStyle(primary).boxShadow;
        primary.focus({ focusVisible: true });
        const primaryFocus = primary.matches(':focus-visible') && getComputedStyle(primary).boxShadow !== primaryShadow;
        const search = document.getElementById('search');
        const searchShadow = getComputedStyle(search).boxShadow;
        search.focus({ focusVisible: true });
        const searchFocus = search.matches(':focus-visible') && getComputedStyle(search).boxShadow !== searchShadow;
        search.blur();
        const authInput = document.getElementById('auth-input');
        const inputHeight = authInput.getBoundingClientRect().height >= 44;
        const invalidInput = document.getElementById('invalid-input');
        const invalidState = getComputedStyle(invalidInput).borderColor !== getComputedStyle(authInput).borderColor;
        const disabledState = Number(getComputedStyle(document.getElementById('disabled-input')).opacity) < 1;
        authInput.focus({ focusVisible: true });
        const authFocus = authInput.matches(':focus-visible') && getComputedStyle(authInput).boxShadow !== 'none';
        authInput.blur();
        const layers = (selector, pseudo) => getComputedStyle(document.querySelector(selector), pseudo).backgroundImage;
        const painting = selector => layers(selector).split('url(').slice(1).map(value => value.split(')')[0]);
        const homePainting = painting('.wucora-landing');
        const authPainting = painting('.wcai-auth');
        const publicPainting = painting('.wcai-public');
        const sharedPainting = homePainting.length === 1 &&
          homePainting[0].includes('console-sunset') &&
          authPainting.length === 1 && authPainting[0] === homePainting[0] &&
          publicPainting.length === 1 && publicPainting[0].includes('monet-sunrise');
        const rgbaOf = (color) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const context = canvas.getContext('2d');
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          return context.getImageData(0, 0, 1, 1).data;
        };
        const alphaOf = color => rgbaOf(color)[3] / 255;
        const luminance = color => Array.from(rgbaOf(color).slice(0, 3)).reduce((sum, byte, index) => {
          const channel = byte / 255;
          const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          return sum + linear * [0.2126, 0.7152, 0.0722][index];
        }, 0);
        const surface = (selector) => getComputedStyle(document.querySelector(selector));
        const modulesRevealPainting = [
          '.wucora-section-index', '.wucora-discovery', '.wucora-integration',
          '.wucora-workspace', '.wucora-start', '.wucora-home-footer footer'
        ].every(selector => layers(selector) === 'none' && alphaOf(surface(selector).backgroundColor) === 0)
          && alphaOf(surface('.wucora-nav-frame').backgroundColor) > 0
          && alphaOf(surface('.wucora-nav-frame').backgroundColor) < 0.5
          && painting('.wucora-mobile-nav')[0] === homePainting[0]
          && ['#surface-card', '#table-wrap', '.wcai-page-footer'].every(
          selector => { const alpha = alphaOf(surface(selector).backgroundColor); return alpha > 0 && alpha < 0.85; }
        ) && alphaOf(surface('[data-slot=table-container]').backgroundColor) === 0;
        const consoleWash = alphaOf(surface('.wcai-console').getPropertyValue('--oil-wash').trim());
        const publicWash = alphaOf(surface('.wcai-public').getPropertyValue('--oil-wash').trim());
        const consolePainting = painting('.wcai-console');
        const consoleRevealsPainting = consolePainting.length === 1 &&
          consolePainting[0] === homePainting[0] &&
          consoleWash > 0 && consoleWash < publicWash &&
          ['.wcai-app-header', '.wcai-page-heading', '[data-slot=sidebar-inner]', '.wcai-usage-metrics', '.wcai-chart-panel'].every(selector => {
            const opacity = alphaOf(surface(selector).backgroundColor);
            return opacity > 0 && (1 - consoleWash) * (1 - opacity) >= 0.19;
          });
        const contrast = (ink, fill) => {
          const palette = getComputedStyle(document.body);
          const values = [ink, fill].map(token => luminance(palette.getPropertyValue(token).trim()));
          return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
        };
        const readablePalette = [
          ['--primary-foreground', '--primary'], ['--foreground', '--background'],
          ['--muted-foreground', '--card'], ['--popover-foreground', '--popover']
        ].every(pair => contrast(...pair) >= 4.5);
        const authSubmit = surface('#auth-submit');
        const authPalette = authSubmit.backgroundColor === surface('#primary').backgroundColor &&
          luminance(authSubmit.color) === luminance(authSubmit.getPropertyValue('--primary-foreground').trim());
        const defaultPrimary = surface('.wucora-landing').getPropertyValue('--primary').trim();
        document.body.dataset.themePreset = 'rose-garden';
        const presetRetained = surface('.wucora-landing').getPropertyValue('--primary').trim() !== defaultPrimary;
        delete document.body.dataset.themePreset;
        const overlay = surface('[data-slot=dialog-content]');
        const floatingSurface = overlay.backdropFilter.includes('blur') && alphaOf(overlay.backgroundColor) < 1;
        const transparentSections = layers('.wucora-hero') === 'none' && getComputedStyle(document.querySelector('.wucora-aperture'), '::before').content === 'none' && layers('.wcai-auth-story') === 'none';
        results.push({ mode, sharedPainting, transparentSections, modulesRevealPainting, consoleRevealsPainting, readablePalette, authPalette, presetRetained, floatingSurface, warningRing: danger !== normal, explicitShadow: plain !== normal, semanticBorder: border === getComputedStyle(card).borderColor, navigationFocus, primaryFocus, searchFocus, inputHeight, invalidState, disabledState, authFocus });
      }
      document.getElementById('results').textContent = JSON.stringify(results);
    });</script></body></html>`
  )
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--allow-file-access-from-files',
    `--user-data-dir=${join(temporary, 'profile')}`,
    '--dump-dom',
    pathToFileURL(document).href,
  ]
  if (process.getuid?.() === 0) args.unshift('--no-sandbox')
  const browser = spawnSync(chrome, args, {
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 1024 * 1024,
  })
  assert.equal(
    browser.status,
    0,
    'Chrome could not run; set CHROME_BIN to an installed Chrome executable'
  )
  const output = browser.stdout.match(/<pre id="results">([^<]+)<\/pre>/)?.[1]
  assert.ok(output, 'Chrome did not return stylesheet regression results')
  const results = JSON.parse(output)
  for (const result of results) {
    assert.ok(
      result.sharedPainting,
      `${result.mode}: home and auth use the supplied artwork while the other public pages retain the Monet backdrop`
    )
    assert.ok(
      result.transparentSections,
      `${result.mode}: hero and auth story must let the page backdrop show through`
    )
    assert.ok(
      result.modulesRevealPainting,
      `${result.mode}: large modules and data surfaces must reveal the painting`
    )
    assert.ok(
      result.consoleRevealsPainting,
      `${result.mode}: console chrome and data panels retain the underlying painting`
    )
    assert.ok(
      result.readablePalette,
      `${result.mode}: text and primary actions use readable paired tones`
    )
    assert.ok(
      result.authPalette,
      `${result.mode}: the authentication action uses the same primary tones as home`
    )
    assert.ok(
      result.presetRetained,
      `${result.mode}: choosing a named theme still changes the accent`
    )
    assert.ok(
      result.floatingSurface,
      `${result.mode}: a portaled dialog must use the translucent palette`
    )
    assert.ok(
      result.warningRing,
      `${result.mode}: dangerous account action must retain its distinct warning ring`
    )
    assert.ok(
      result.explicitShadow,
      `${result.mode}: explicit no-shadow preference must be respected`
    )
    assert.ok(
      result.semanticBorder,
      `${result.mode}: semantic card border must remain visible`
    )
    assert.ok(
      result.navigationFocus,
      `${result.mode}: active navigation must retain its keyboard focus ring`
    )
    assert.ok(
      result.primaryFocus,
      `${result.mode}: primary action shadow must retain its keyboard focus ring`
    )
    assert.ok(
      result.inputHeight,
      `${result.mode}: authentication inputs must remain touch-friendly`
    )
    assert.ok(
      result.invalidState,
      `${result.mode}: invalid authentication fields retain their error border`
    )
    assert.ok(
      result.disabledState,
      `${result.mode}: disabled authentication fields remain visibly disabled`
    )
    assert.ok(
      result.authFocus,
      `${result.mode}: authentication inputs retain a visible keyboard focus ring`
    )
    assert.ok(
      result.searchFocus,
      `${result.mode}: pricing search shadow must retain its keyboard focus ring`
    )
  }
  process.stdout.write(`${JSON.stringify({ checks: results, total: 36 })}\n`)
} finally {
  const resolved = resolve(temporary)
  assert.ok(
    resolved.startsWith(resolve(tmpdir()) + sep) &&
      resolved.includes('wcai-cascade-')
  )
  rmSync(resolved, {
    recursive: true,
    force: true,
    maxRetries: 3,
    retryDelay: 100,
  })
}
