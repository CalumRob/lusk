// Run against the local #1039 dev server: node scripts/verify-hlm-snapshot.mjs
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const base = process.env.HLM_BASE ?? 'http://127.0.0.1:5282'
const evidence = process.env.HLM_SCREENSHOTS
if (evidence) await mkdir(evidence, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const routes = [
  ['commune/35288', 'Saint-Malo', '18 communes', null],
  ['epci/243500782', 'CA du Pays de Saint Malo Agglomération', '61 EPCI', '18 communes'],
  ['departement/35', 'Ille-et-Vilaine', '4 départements', '332 communes'],
]

try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport })
    const size = page.viewportSize()
    for (const [route, focal, peerLabel, memberLabel] of routes) {
      const response = await page.goto(`${base}/territoire/${route}?theme=habitat&prototype=hlm`)
      assert.equal(response?.status(), 200)
      await page.waitForTimeout(3000) // let the Vue prototype mount before querying the cloud
      const cloud = page.locator('.snapshot-cloud')
      const svg = cloud.locator('.cahier-scatter-svg')
      const region = cloud.getByRole('region', { name: /^Graphique/ })
      await region.waitFor({ state: 'attached' })
      const right = cloud.getByRole('button', { name: 'Défiler vers la droite' })
      const left = cloud.getByRole('button', { name: 'Défiler vers la gauche' })
      await region.evaluate((element) => element.scrollIntoView({ block: 'center' }))
      assert.match(await svg.getAttribute('aria-label'), new RegExp(`^${peerLabel}`))
      assert.equal(await cloud.locator('.cahier-scatter-focal-label').textContent(), focal)
      assert.equal(await page.locator('.snapshot-sources a').count(), 5)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), size.width)
      const metrics = () => region.evaluate((e) => ({ width: e.clientWidth, content: e.scrollWidth, left: e.scrollLeft, page: scrollY }))
      const regionId = await region.getAttribute('id')
      const offsetChanged = (from, direction) => page.waitForFunction(({ id, from, direction }) => {
        const e = document.getElementById(id)
        return e && (direction === 'right' ? e.scrollLeft > from : e.scrollLeft < from)
      }, { id: regionId, from, direction }, { timeout: 3000 })
      // The scroll affordances only render when the cloud overflows (narrow layouts).
      let start = null, pointer = null, keyboard = null, horizontal = null, shifted = null, vertical = null
      if ((await right.count()) > 0) {
        assert.equal(await right.getAttribute('aria-controls'), regionId)
        start = await metrics()
        assert(start.content > start.width)

        await right.click()
        await offsetChanged(start.left, 'right')
        pointer = await metrics()
        await left.click()
        await offsetChanged(pointer.left, 'left')
        await region.press('ArrowRight')
        await offsetChanged(start.left, 'right')
        keyboard = await metrics()
        await region.press('ArrowLeft')
        await offsetChanged(keyboard.left, 'left')

        const bounds = await region.boundingBox()
        assert(bounds)
        await page.mouse.move(bounds.x + 30, bounds.y + 70)
        await page.mouse.wheel(130, 0) // Horizontal trackpad/wheel delta.
        await offsetChanged(start.left, 'right')
        horizontal = await metrics()
        await page.keyboard.down('Shift')
        await page.mouse.wheel(0, -130) // Conventional wheel on the horizontal scrollport.
        await page.keyboard.up('Shift')
        await offsetChanged(horizontal.left, 'left')
        shifted = await metrics()
        await page.mouse.wheel(0, 130)
        await page.waitForFunction((from) => scrollY > from, shifted.page, { timeout: 3000 })
        vertical = await metrics()
        assert.equal(vertical.left, shifted.left)
      }

      // Focus via keyboard in the actual browser, then inspect a point and dismiss it.
      await region.focus()
      await page.keyboard.press('Tab')
      const tooltip = cloud.getByRole('tooltip')
      await tooltip.waitFor()
      assert((await tooltip.textContent()).includes(focal))
      await page.keyboard.press('ArrowRight')
      assert(!(await tooltip.textContent()).includes(focal))
      await page.keyboard.press('Escape')
      await tooltip.waitFor({ state: 'hidden' })

      // The focal title identifies the first table; only the compared table has a caption.
      assert.equal(await page.locator('.snapshot-focal-title').textContent(), focal)
      const captions = await page.locator('.snapshot-categories caption').allTextContents()
      assert.deepEqual(captions, ['Groupe comparé'])
      const counts = await page.locator('.snapshot-categories').evaluateAll((tables) =>
        tables.map((table) => Array.from(table.querySelectorAll('td'), (cell) => cell.textContent)))
      const swatch = await page.locator('.snapshot-categories:not(.snapshot-categories--focal) td').first().evaluate((cell) => getComputedStyle(cell).color)
      assert.equal(swatch, 'rgb(113, 155, 150)')

      let levyLayout = null
      if (size.width === 390) {
        // Runtime proof that the paired scalars stack and stay inside their cells
        // and the status figure, with no overlapping scalar boxes.
        levyLayout = await page.evaluate(() => {
          const fig = document.querySelector('.snapshot-status-col').getBoundingClientRect()
          const pairs = ['.snapshot-levy-focal', '.snapshot-levy-group'].map((root) => {
            const pair = document.querySelector(`${root} .summary-metrics--paired`)
            const cols = getComputedStyle(pair).gridTemplateColumns.split(/\s+/).filter(Boolean).length
            const scalars = [...pair.querySelectorAll('.cahier-figure-scalar')].map((scalar) => {
              const box = scalar.getBoundingClientRect()
              const value = scalar.querySelector('.cahier-figure-scalar-value strong').getBoundingClientRect()
              const rank = scalar.querySelector('.cahier-rank-ink')?.getBoundingClientRect() ?? null
              return {
                box: { l: box.left, r: box.right, t: box.top, b: box.bottom },
                value: { l: value.left, r: value.right, b: value.bottom },
                rank: rank ? { l: rank.left, r: rank.right, t: rank.top } : null,
              }
            })
            return { cols, scalars }
          })
          return { fig: { l: fig.left, r: fig.right }, pairs }
        })
        assert.deepEqual(levyLayout.pairs.map((pair) => pair.cols), [1, 1], 'both scalar pairs must be one column at 390')
        for (const pair of levyLayout.pairs) {
          const [first, second] = pair.scalars
          assert(first.box.b <= second.box.t + 1, 'scalar cells must not overlap')
          for (const scalar of pair.scalars) {
            for (const item of [scalar.value, scalar.rank].filter(Boolean)) {
              assert(item.l >= scalar.box.l - 1 && item.r <= scalar.box.r + 1, 'scalar content must stay in its cell')
              assert(item.l >= levyLayout.fig.l - 1 && item.r <= levyLayout.fig.r + 1, 'scalar content must stay in the figure')
            }
            if (scalar.rank) assert(scalar.rank.t >= scalar.value.b - 1, 'rank must sit below its value')
          }
        }
      }
      const name = route.replace('/', '-')
      if (evidence) await cloud.screenshot({ path: resolve(evidence, `${name}-${size.width}-comparison.png`) })

      // Section 2 stacked entries figure: rendered proof at this viewport —
      // segments drawn with positive size (no slivers), the entry-kind legend
      // lists the kinds present, and the figure fits the viewport width.
      const flux = page.locator('.produits-flux-cell')
      await flux.locator('.cahier-grouped-vertical-bar-chart__segment').first().waitFor({ state: 'attached' })
      const segmentCount = await flux.locator('.cahier-grouped-vertical-bar-chart__segment').count()
      assert(segmentCount > 0, 'stacked entry-kind segments must render')
      const kindItems = await flux.locator('[aria-label="Modes d’entrée"] .cahier-figure-legend-item').count()
      assert(kindItems >= 3, 'entry-kind legend must list the kinds present in the bars')
      const fluxBox = await flux.boundingBox()
      assert(fluxBox && fluxBox.x >= -1 && fluxBox.x + fluxBox.width <= size.width + 1,
        'entries figure must fit inside the viewport width')
      const segmentBoxes = await flux.locator('.cahier-grouped-vertical-bar-chart__segment')
        .evaluateAll((rects) => rects.map((rect) => {
          const box = rect.getBoundingClientRect()
          return { w: box.width, h: box.height }
        }))
      assert(segmentBoxes.every((box) => box.w > 0 && box.h > 0),
        'every drawn segment must have positive size (zero segments omitted, no slivers)')
      if (evidence) await flux.screenshot({ path: resolve(evidence, `${name}-${size.width}-entries.png`) })

      if (memberLabel) {
        const selectedGroup = page.locator('.page-heading button[aria-label^="Comparaison :"]')
        const selectedLabel = await selectedGroup.getAttribute('aria-label')
        const comparison = cloud.getByRole('button', { name: 'Groupe comparé' })
        const changeView = cloud.getByRole('button', { name: 'Communes du territoire' })
        assert.equal(await changeView.getAttribute('aria-controls'), regionId)
        assert.equal(await cloud.locator('.cahier-figure-legend').count(), 0)
        assert.equal(await cloud.locator('.snapshot-objectives').count(), 0)
        await changeView.click()
        assert.match(await svg.getAttribute('aria-label'), new RegExp(`^${memberLabel}`))
        assert.match(await cloud.locator('.cahier-figure-axis-title--x').innerText(), /Base SRU/i)
        assert.equal(await cloud.locator('.snapshot-objectives').count(), 0)
        await cloud.getByRole('list', { name: 'Situations SRU' }).waitFor()
        assert.equal(await selectedGroup.getAttribute('aria-label'), selectedLabel)
        if (evidence) await cloud.screenshot({ path: resolve(evidence, `${name}-${size.width}-members.png`) })
        await comparison.click()
        assert.match(await svg.getAttribute('aria-label'), new RegExp(`^${peerLabel}`))
        assert.equal(await selectedGroup.getAttribute('aria-label'), selectedLabel)
        await selectedGroup.press('ArrowUp')
        await page.getByRole('menuitemradio', { name: 'Aucune comparaison', exact: true }).press('Enter')
        assert(await comparison.isDisabled())
        assert.match(await svg.getAttribute('aria-label'), new RegExp(`^${memberLabel}`))
        assert.equal(await page.locator('.snapshot-categories').count(), 1)
      }

      console.log(JSON.stringify({ route, size, captions, counts, swatch, levyLayout, peerLabel, memberLabel, start, pointer, keyboard, horizontal, shifted, vertical }))
    }
    await page.close()
  }
} finally {
  await browser.close()
}
