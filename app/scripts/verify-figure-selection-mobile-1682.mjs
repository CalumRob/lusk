/**
 * Reproduction #1682 â€” Atelier mobile: once a Figure is touch-selected, tapping
 * text around it does not place a caret and the Figure selection never clears.
 *
 * Deterministic feedback loop (real browser, mobile emulation, real taps):
 *   1. open /atelier, inject a doc [paragraph, figure, paragraph]
 *   2. tap the figure chart -> NodeSelection (figure) + no native DOM range  (#1589)
 *   3. tap the paragraph AFTER the figure -> EXPECT a TextSelection caret in it
 *   4. re-select figure, tap the paragraph BEFORE -> EXPECT caret in it
 *   5. re-select figure, tap an empty editor area below content -> EXPECT figure
 *      selection cleared (caret in a paragraph / no figure NodeSelection)
 *
 * Exits non-zero and writes before-screenshots when the bug is present.
 * Run from app/: node scripts/verify-figure-selection-mobile-1682.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const appRoot = process.cwd()
const evidenceDir = resolve(process.env.EVIDENCE_DIR ?? 'E:/Temp/opencode/shots-1682')
const port = Number(process.env.PORT ?? 5190)
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  || 'C:/Users/calum/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'

const server = await createServer({
  configFile: resolve(appRoot, 'vite.config.ts'),
  server: { host: '127.0.0.1', port, strictPort: true },
})
let browser
const receipt = { ok: true, steps: [] }

function record(name, ok, detail) {
  receipt.steps.push({ name, ok, detail })
  if (!ok) receipt.ok = false
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' â€” ' + JSON.stringify(detail) : ''}`)
}

async function state(page) {
  return page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const view = pm?.editor?.view ?? pm?.pmViewDesc?.view
    const sel = view?.state?.selection
    const domSel = window.getSelection()
    return {
      hasView: Boolean(view),
      selType: sel?.constructor?.name ?? null,
      selNode: sel?.node?.type?.name ?? null,
      anchorParent: sel?.$from?.parent?.type?.name ?? null,
      anchorText: sel?.$from?.parent?.textContent ?? null,
      anchorOffset: sel?.$from?.parentOffset ?? null,
      empty: sel?.empty ?? null,
      domRangeCount: domSel?.rangeCount ?? 0,
      domText: domSel?.toString() ?? '',
      activeIsEditor: document.activeElement === pm,
      figureSelected: pm?.querySelector('[data-cahier-figure].ProseMirror-selectednode') != null,
    }
  })
}

async function injectDoc(page) {
  return page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const view = pm.editor?.view ?? pm.pmViewDesc?.view
    const { schema } = view.state
    const cell = { resource: 'ra', coordinates: {} }
    const spec = {
      prereglage: 'barres', mark: 'bar',
      rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'source', par: 'territoire' } },
      display: {}, texts: {},
      bars: {
        bars: [
          { segments: [{ cell, territory: { kind: 'fixed', type: 'region', id: '53' } }] },
          { segments: [{ cell, territory: { kind: 'fixed', type: 'commune', id: '35238' } }] },
        ],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }
    const textes = ['figureTitle', 'figureSubtitle', 'figureAxisX', 'figureAxisY', 'figureLegend', 'figureSource']
      .map((type) => schema.nodes[type].create({ auto: true, textAlign: 'left' }))
    const fig = schema.nodes.figure.create({ spec, width: 'full', align: 'left', height: 'normal', id: 'fig-t' }, textes)
    const p1 = schema.nodes.paragraph.create(null, schema.text('Avant la figure'))
    const p2 = schema.nodes.paragraph.create(null, schema.text('Apres la figure'))
    const doc = schema.nodes.doc.create(null, [p1, fig, p2])
    const tr = view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content)
    view.dispatch(tr.scrollIntoView())
    // place cursor in the first paragraph so we start from a known state
    let paraPos = 1
    view.state.doc.descendants((n, p) => { if (n.type.name === 'paragraph' && n.textContent === 'Avant la figure') { paraPos = p + 1; return false } return true })
    const sel = view.state.selection.constructor.create(view.state.doc, paraPos)
    view.dispatch(view.state.tr.setSelection(sel))
    return true
  })
}

async function tapLocator(page, locator, opts = {}) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('no bounding box for tap target')
  const x = box.x + box.width * (opts.xRatio ?? 0.5)
  const y = box.y + box.height * (opts.yRatio ?? 0.5)
  await page.touchscreen.tap(x, y)
  await page.waitForTimeout(250)
}

async function tapFigureChart(page) {
  // Tap the lower part of the figure (chart area, below title/subtitle texts).
  const fig = page.locator('[data-cahier-figure]').first()
  await fig.evaluate(el => el.scrollIntoView({block:'center'}))
  await page.waitForTimeout(150)
  const box = await fig.boundingBox()
  if (!box) throw new Error('no figure box')
  // 72% down lands in the chart area, not in the title texts.
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height * 0.72)
  await page.waitForTimeout(300)
  // Confirm selection; if the tap landed on a text node, retry once with a
  // synthetic touch pointer event on the chart area (same tactile path).
  const ok = await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const view = pm?.editor?.view ?? pm?.pmViewDesc?.view
    const sel = view?.state?.selection
    return sel?.node?.type?.name === 'figure'
  })
  if (!ok) {
    await page.evaluate(() => {
      const chart = document.querySelector('[data-cahier-figure] .cahier-figure-chart-area')
      if (!chart) throw new Error('no chart')
      const r = chart.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      const init = { bubbles: true, cancelable: true, pointerType: 'touch', clientX: x, clientY: y, pointerId: 1, isPrimary: true, button: 0, buttons: 1 }
      chart.dispatchEvent(new PointerEvent('pointerdown', init))
      chart.dispatchEvent(new PointerEvent('pointerup', { ...init, buttons: 0 }))
    })
    await page.waitForTimeout(250)
  }
}

async function tapPoint(page, x, y) {
  await page.touchscreen.tap(x, y)
  await page.waitForTimeout(250)
}

try {
  await server.listen()
  const baseUrl = server.resolvedUrls.local[0]
  console.log('server', baseUrl)
  browser = await chromium.launch({ headless: true, executablePath })
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  })
  const page = await context.newPage()
  await page.goto(`${baseUrl}atelier`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.ProseMirror', { timeout: 15000 })
  await page.waitForTimeout(300)
  await injectDoc(page)
  await page.waitForTimeout(300)

  // --- step 1: tap the figure chart to select it (touch) ---
  const chart = page.locator('[data-cahier-figure] .cahier-figure-chart-area').first()
  await chart.evaluate(el => el.scrollIntoView({block:'center'})); await page.waitForTimeout(100)
  await tapFigureChart(page)
  const s1 = await state(page)
  const figSelected = String(s1.selType).includes('NodeSelection') && s1.selNode === 'figure' && s1.figureSelected
  const noNativeRange = s1.domRangeCount === 0 && s1.domText === ''
  record('tap figure selects figure (NodeSelection)', figSelected, s1)
  record('tap figure leaves no native DOM range (#1589)', noNativeRange, { domRangeCount: s1.domRangeCount, domText: s1.domText })
  await page.screenshot({ path: resolve(evidenceDir, 'before-figure-selected.png'), fullPage: false })

  // --- step 2: tap the paragraph AFTER the figure ---
  const paraAfter = page.locator('.ProseMirror p', { hasText: 'Apres la figure' }).first()
  await paraAfter.evaluate(el => el.scrollIntoView({block:'center'})); await page.waitForTimeout(100)
  const boxAfter = await paraAfter.boundingBox()
  const hitAfter = await page.evaluate(({x,y}) => { const el = document.elementFromPoint(x,y); return { tag: el?.tagName, classes: el?.className?.slice?.(0,60), text: (el?.textContent||'').slice(0,40), inEditor: !!el?.closest('.ProseMirror'), inFigure: !!el?.closest('[data-cahier-figure]') } }, {x: boxAfter.x+boxAfter.width/2, y: boxAfter.y+boxAfter.height/2})
  console.log('DEBUG tap after target:', JSON.stringify(hitAfter), 'box:', JSON.stringify(boxAfter))
  await tapLocator(page, paraAfter)
  const s2 = await state(page)
  const caretAfter = String(s2.selType).includes('TextSelection') && s2.empty === true && s2.anchorText === 'Apres la figure'
  record('tap paragraph after figure places caret in it', caretAfter, s2)
  await page.screenshot({ path: resolve(evidenceDir, 'step2-tap-after.png'), fullPage: false })

  // --- step 3: re-select figure, then tap paragraph BEFORE ---
  await tapFigureChart(page)
  const s3a = await state(page)
  record('re-select figure (setup)', String(s3a.selType).includes('NodeSelection') && s3a.selNode === 'figure', s3a)
  const paraBefore = page.locator('.ProseMirror p', { hasText: 'Avant la figure' }).first()
  await paraBefore.evaluate(el => el.scrollIntoView({block:'center'})); await page.waitForTimeout(100)
  await tapLocator(page, paraBefore)
  const s3 = await state(page)
  const caretBefore = String(s3.selType).includes('TextSelection') && s3.empty === true && s3.anchorText === 'Avant la figure'
  record('tap paragraph before figure places caret in it', caretBefore, s3)
  await page.screenshot({ path: resolve(evidenceDir, 'step3-tap-before.png'), fullPage: false })

  // --- step 4: re-select figure, tap empty area below content ---
  await tapFigureChart(page)
  const s4a = await state(page)
  record('re-select figure (setup 2)', String(s4a.selType).includes('NodeSelection') && s4a.selNode === 'figure', s4a)
  const editorBox = await page.locator('.ProseMirror').boundingBox()
  const emptyY = Math.min(editorBox.y + editorBox.height - 20, editorBox.y + editorBox.height - 5)
  await tapPoint(page, editorBox.x + editorBox.width / 2, emptyY)
  const s4 = await state(page)
  const cleared = !(String(s4.selType).includes('NodeSelection') && s4.selNode === 'figure')
  record('tap empty area clears figure selection', cleared, s4)
  await page.screenshot({ path: resolve(evidenceDir, 'step4-tap-empty.png'), fullPage: false })

  await page.close()

  // --- step 5: desktop sanity (mouse) ---
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const dp = await desktop.newPage()
  await dp.goto(`${baseUrl}atelier`, { waitUntil: 'domcontentloaded' })
  await dp.waitForSelector('.ProseMirror', { timeout: 15000 })
  await dp.waitForTimeout(300)
  await injectDoc(dp)
  await dp.waitForTimeout(200)
  const dFig = dp.locator('[data-cahier-figure]').first()
  const dBox = await dFig.boundingBox()
  await dp.mouse.click(dBox.x + dBox.width / 2, dBox.y + dBox.height * 0.72)
  const sd = await state(dp)
  record('desktop mouse click selects figure', String(sd.selType).includes('NodeSelection') && sd.selNode === 'figure', sd)
  const dAfter = dp.locator('.ProseMirror p', { hasText: 'Apres la figure' }).first()
  await dAfter.click()
  const sd2 = await state(dp)
  record('desktop click paragraph after places caret', String(sd2.selType).includes('TextSelection') && sd2.anchorText === 'Apres la figure', sd2)
  await dp.screenshot({ path: resolve(evidenceDir, 'desktop-sanity.png'), fullPage: false })
  await dp.close()

  await mkdir(evidenceDir, { recursive: true })
  await writeFile(resolve(evidenceDir, 'receipt-1682.json'), JSON.stringify(receipt, null, 2))
  console.log('\nRECEIPT:' + JSON.stringify(receipt))
  if (!receipt.ok) process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
  await server.close().catch(() => {})
}

