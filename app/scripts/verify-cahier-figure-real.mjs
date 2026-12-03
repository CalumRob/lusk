/**
 * #1272 — real-API evidence for a Cahier Figure: captures and reader latency.
 *
 * The Vite dev server proxies `/api` to the public read-only API (vite.config.ts,
 * LUSK_API_ORIGIN). Nothing is intercepted here: no `page.route`, no fixtures.
 * The script opens `/atelier`, builds the figure through the reader's own UI
 * (Préréglage → two Cellule searches → « Ajouter la figure »), and records:
 *
 *   - five screenshots at 1440 and 390: Préréglage, the cloud, the non-tracés
 *     list, the Sources page and two Figures on one page;
 *   - five sequential adds in one page: the first is cold (no read-batch yet),
 *     the next four are warm (the shared client's publication cache). No
 *     parallel page, no synthetic data, one light Figure at a time.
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
const RUNS = 5
const X_QUERY = 'densité'
const X_RESULT = 'Densité de population'
const Y_QUERY = 'distribution DPE A'
const Y_RESULT = 'Distribution des étiquettes DPE'

const server = await createServer({
  configFile: `${appRoot}/vite.config.ts`,
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  logLevel: 'error',
})
let browser
const receipt = { scenario: 'Cahier Figure on the real API', captures: [], latency: null }

function median(values) {
  const ordered = [...values].sort((left, right) => left - right)
  return ordered[Math.floor(ordered.length / 2)]
}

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
    console.log('[api corps]', response.request().postData()?.slice(0, 1000))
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

async function prepareCloud(page, open = true) {
  if (open) await openBuilder(page)
  await page.locator('.prereglage').click()
  await page.locator('#figure-x-q').fill(X_QUERY)
  await page.locator('#figure-x-list .resultat').filter({ hasText: X_RESULT }).first().click()
  await page.locator('#figure-y-q').fill(Y_QUERY)
  await page.locator('#figure-y-list .resultat').filter({ hasText: Y_RESULT }).first().click()
  await page.waitForFunction(() => {
    const button = document.querySelector('.constructeur-figure__ajouter')
    return button instanceof HTMLButtonElement && !button.disabled
  })
}

async function submitFigure(page) {
  await page.locator('.constructeur-figure__ajouter').click()
  await page.waitForSelector('.cahier-figure')
  await page.waitForSelector('.cahier-figure .cahier-scatter-points circle')
}

async function addFigure(page) {
  await prepareCloud(page)
  await submitFigure(page)
}

async function shot(page, name, width) {
  const path = resolve(evidenceDir, `${name}-${width}.png`)
  // A fixed header is painted at the current scroll offset in a full-page
  // capture; start every receipt at the top so the header appears once.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(50)
  await page.screenshot({ path, fullPage: true })
  receipt.captures.push({ name, width, path })
}

async function selectEntry(page, label) {
  await page.evaluate((text) => {
    const links = [...document.querySelectorAll('.cahier-spine a, .mobile-index a')]
    const link = text === 'page'
      ? links.find((candidate) => candidate.getAttribute('href')?.startsWith('#page-'))
      : links.find((candidate) => candidate.textContent?.trim().includes(text))
    if (!(link instanceof HTMLElement)) throw new Error(`entrée de sommaire introuvable : ${text}`)
    link.click()
  }, label)
}

async function captureScenario(width) {
  const { page, failures } = await startPage()
  await page.setViewportSize({ width, height: 1000 })

  await openBuilder(page)
  await shot(page, 'prereglage', width)

  await prepareCloud(page, false)
  await submitFigure(page)
  await shot(page, 'nuage', width)

  const nonTracees = page.locator('.cahier-figure__nontracees-bouton')
  if (await nonTracees.count()) {
    await nonTracees.first().click()
    await page.waitForTimeout(150)
  }
  await shot(page, 'non-tracees', width)

  await selectEntry(page, 'Sources')
  await page.waitForSelector('.atelier-sources__liste')
  await shot(page, 'sources', width)

  await selectEntry(page, 'page')
  await page.waitForSelector('.atelier-page')
  await addFigure(page)
  await page.waitForFunction(() => document.querySelectorAll('.cahier-figure').length === 2)
  await shot(page, 'deux-figures', width)

  assert.deepEqual(failures, [], `Les requêtes /api ont échoué : ${failures.join(', ')}`)
  await page.close()
}

async function measureLatency() {
  const { page, failures } = await startPage()
  let readBatches = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/resources/read-batch')) readBatches += 1
  })

  const runs = []
  for (let index = 0; index < RUNS; index += 1) {
    await prepareCloud(page)
    const before = readBatches
    const start = performance.now()
    await submitFigure(page)
    const ms = performance.now() - start
    runs.push({ run: index + 1, kind: index === 0 ? 'cold' : 'warm', ms: Number(ms.toFixed(2)),
      readBatches: readBatches - before })

    const remove = page.locator('.cahier-figure').last().getByRole('button', { name: 'Retirer la figure' })
    await remove.click()
    await page.waitForFunction(() => document.querySelectorAll('.cahier-figure').length === 0)
  }

  const cold = runs.filter((run) => run.kind === 'cold').map((run) => run.ms)
  const warm = runs.filter((run) => run.kind === 'warm').map((run) => run.ms)
  receipt.latency = {
    runs,
    coldMedianMs: median(cold),
    warmMedianMs: median(warm),
    coldReadBatches: runs[0].readBatches,
    warmReadBatches: runs.slice(1).reduce((total, run) => total + run.readBatches, 0),
  }

  assert.deepEqual(failures, [], `Les requêtes /api ont échoué : ${failures.join(', ')}`)
  assert.equal(runs.length, RUNS)
  assert.ok(runs[0].readBatches >= 1, 'le premier ajout doit lire l’API')
  assert.ok(receipt.latency.coldMedianMs > 0 && receipt.latency.warmMedianMs > 0)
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
  await measureLatency()

  const receiptPath = resolve(evidenceDir, 'receipt.json')
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`)
  console.log(`[figure-réelle] captures et latence : ${receiptPath}`)
  console.log(JSON.stringify(receipt.latency, null, 2))
} finally {
  await browser?.close()
  await server.close()
}
