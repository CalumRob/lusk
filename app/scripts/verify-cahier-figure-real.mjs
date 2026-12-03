/**
 * #1306 — real-API evidence for the finished Cahier Figure.
 *
 * The Vite dev server proxies `/api` to the public read-only API (vite.config.ts,
 * LUSK_API_ORIGIN). Nothing is intercepted here: no `page.route`, no fixtures,
 * no synthetic data. The script opens `/atelier` and drives the reader's own UI:
 * the two dialogs, a nuage built from two searches, its hover state, a subtitle
 * with a centred title, an axis title being edited, and the loading state of a
 * second figure whose read is held back by browser-level latency (CDP network
 * throttling, not request interception).
 *
 * Captures at 1440 and 390:
 *   dialog-styles, dialog-indicateurs, nuage-repos, nuage-survole,
 *   nuage-sous-titre-centre, axe-en-edition, axe-retablir, chargement.
 *
 * Run from app/:
 *   CAHIER_FIGURE_EVIDENCE_DIR=/path/outside/the/repo npm run verify:cahier-figure-real
 *
 * The evidence directory is never inside the repository.
 */
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const appRoot = process.cwd()
const evidenceDir = resolve(
  process.env.CAHIER_FIGURE_EVIDENCE_DIR ?? join(tmpdir(), 'lusk-cahier-figure-evidence'),
)
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE

const WIDTHS = [1440, 390]
const PAIR = {
  xQuery: 'médecin vélo 15',
  xResult: 'Médecin généraliste',
  yQuery: '65-79 femmes',
  yResult: 'Structure par âge',
}
/** A second, distinct pair so the loading figure is a real cold read. */
const SECOND_PAIR = {
  xQuery: 'densité',
  xResult: 'Densité de population',
  yQuery: 'distribution DPE A',
  yResult: 'Distribution des étiquettes DPE',
}

const server = await createServer({
  configFile: `${appRoot}/vite.config.ts`,
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  logLevel: 'error',
})
let browser
const receipt = { scenario: 'Cahier Figure, reader finish (#1306)', captures: [] }

async function startPage() {
  const page = await browser.newPage({ viewport: { width: WIDTHS[0], height: 1000 }, deviceScaleFactor: 1 })
  const failures = []
  page.on('requestfailed', (request) => {
    if (request.url().includes('/api/')) {
      failures.push(`${request.method()} ${request.url()}`)
      console.log('[api échouée]', request.method(), request.url(), request.failure()?.errorText)
    }
  })
  page.on('response', async (response) => {
    if (!response.url().includes('/api/') || response.status() < 400) return
    console.log('[api]', response.status(), response.request().method(), response.url())
    console.log('[api réponse]', (await response.text().catch(() => '')).slice(0, 1000))
  })
  await page.goto(`${baseUrl}atelier`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => window.localStorage.clear())
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.atelier-page')
  return { page, failures }
}

async function openBuilder(page) {
  await page.locator('.atelier-ajouter-figure').click()
  await page.waitForSelector('.prereglage')
}

async function fillPair(page, pair = PAIR) {
  await page.locator('#figure-x-q').fill(pair.xQuery)
  await page.locator('#figure-x-list .resultat').filter({ hasText: pair.xResult }).first().click()
  await page.locator('#figure-y-q').fill(pair.yQuery)
  await page.locator('#figure-y-list .resultat').filter({ hasText: pair.yResult }).first().click()
  await page.waitForFunction(() => {
    const button = document.querySelector('.constructeur-figure__ajouter')
    return button instanceof HTMLButtonElement && !button.disabled
  })
}

async function shot(page, name, width, locator = null) {
  const path = resolve(evidenceDir, `${name}-${width}.png`)
  if (locator) await locator.scrollIntoViewIfNeeded()
  else await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(150)
  if (locator) await locator.screenshot({ path })
  else await page.screenshot({ path, fullPage: true })
  receipt.captures.push({ name, width, path })
}

async function captureScenario(width) {
  const { page, failures } = await startPage()
  await page.setViewportSize({ width, height: 1000 })

  /* Les deux étapes du dialogue « Ajouter une figure ». */
  await openBuilder(page)
  await shot(page, 'dialog-styles', width, page.locator('.atelier-dialog-figure'))
  await page.locator('.prereglage').click()
  await shot(page, 'dialog-indicateurs', width, page.locator('.atelier-dialog-figure'))

  /* Le nuage réel, au repos puis survolé. */
  await fillPair(page)
  await page.locator('.constructeur-figure__ajouter').click()
  await page.waitForFunction(() => Boolean(document.querySelector('.cahier-figure .cahier-scatter-points circle')))
  const figure = page.locator('.cahier-figure').first()
  await page.mouse.move(0, 0)
  await shot(page, 'nuage-repos', width, figure)
  await figure.locator('.cahier-figure__titres').hover()
  await shot(page, 'nuage-survole', width, figure)

  /* Sous-titre et titre centré, réglés depuis la Figure elle-même. */
  await figure.locator('.cahier-figure__reglages-bouton').click()
  await figure.locator('.cahier-figure__reglage').filter({ hasText: 'Sous-titre' }).locator('input').check()
  await figure.locator('[data-cle="title"][data-valeur="centre"]').click()
  await figure.locator('.cahier-figure__reglages-bouton').click()
  await page.waitForFunction(() => document.querySelector('.cahier-figure__titre-texte')?.classList.contains('is-centre'))
  await figure.locator('.cahier-figure__sous-titre .atelier-editable__bouton').click()
  await figure.locator('.cahier-figure__sous-titre input').fill('Comparer l’accès aux médecins et la part des 65 à 79 ans')
  await figure.locator('.cahier-figure__sous-titre input').press('Enter')
  await page.mouse.move(0, 0)
  await shot(page, 'nuage-sous-titre-centre', width, figure)

  /* Un titre d'axe en cours d'édition, sur la Figure. */
  await figure.locator('.cahier-figure__axe-titre-x .atelier-editable__bouton').click()
  await figure.locator('.cahier-figure__axe-titre-x input').fill('Part des adresses à 15 min à vélo')
  await shot(page, 'axe-en-edition', width, figure)
  await figure.locator('.cahier-figure__axe-titre-x input').press('Enter')

  /* Le titre modifié rouvert : l'action « Rétablir » est alors visible. */
  await figure.locator('.cahier-figure__axe-titre-x .atelier-editable__bouton').click()
  await figure.locator('.cahier-figure__axe-titre-x .atelier-editable__retablir').waitFor()
  await shot(page, 'axe-retablir', width, figure)
  await figure.locator('.cahier-figure__axe-titre-x .atelier-editable__retablir').click()

  /* L'état de chargement : un second nuage dont la lecture est retardée par le
     réseau du navigateur (aucune interception de requête). */
  await openBuilder(page)
  await page.locator('.prereglage').click()
  await fillPair(page, SECOND_PAIR)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 3000, downloadThroughput: -1, uploadThroughput: -1,
  })
  await page.locator('.constructeur-figure__ajouter').click()
  await page.waitForFunction(() => document.querySelectorAll('.cahier-figure').length === 2)
  const seconde = page.locator('.cahier-figure').last()
  await seconde.locator('.cahier-scatter-empty').waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.cahier-scatter-empty').length > 0 &&
    [...document.querySelectorAll('.cahier-scatter-empty')].some((node) => node.textContent?.includes('Chargement des valeurs')))
  await page.mouse.move(0, 0)
  await shot(page, 'chargement', width, seconde)
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  })
  await page.waitForFunction(() => Boolean(document.querySelectorAll('.cahier-figure')[1]?.querySelector('.cahier-scatter-points circle')))

  assert.deepEqual(failures, [], `Les requêtes /api ont échoué : ${failures.join(', ')}`)
  receipt.captures.push({ name: `figure-count-${width}`, value: await page.locator('.cahier-figure').count() })
  await page.close()
}

let baseUrl
try {
  await server.listen()
  baseUrl = server.resolvedUrls.local[0]
  console.log(`[figure-réelle] API réelle via ${baseUrl}api (aucune interception)`)
  await mkdir(evidenceDir, { recursive: true })
  browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  })

  for (const width of WIDTHS) await captureScenario(width)

  const receiptPath = resolve(evidenceDir, 'receipt.json')
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`)
  console.log(`[figure-réelle] captures : ${receiptPath}`)
  for (const capture of receipt.captures) console.log(' ', capture.name, capture.width ?? '', capture.path ?? capture.value ?? '')
} finally {
  await browser?.close()
  await server.close()
}
