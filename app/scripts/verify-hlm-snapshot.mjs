// Run against the local #1039 dev server: node scripts/verify-hlm-snapshot.mjs
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const base = 'http://localhost:5280'
const evidence = process.env.HLM_SCREENSHOTS
if (evidence) await mkdir(evidence, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const routes = [
  ['commune/35288', 'Saint-Malo', '18 communes', null],
  ['epci/243500782', 'CA du Pays de Saint Malo Agglomération', '61 EPCI', '18 communes'],
  ['departement/35', 'Ille-et-Vilaine', '4 départements', '332 communes'],
]

try {
  for (const viewport of [undefined, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport })
    const size = page.viewportSize()
    for (const [route, focal, peerLabel, memberLabel] of routes) {
      const response = await page.goto(`${base}/territoire/${route}?theme=habitat&prototype=hlm`)
      assert.equal(response?.status(), 200)
      const cloud = page.locator('.snapshot-cloud')
      const svg = cloud.locator('.snapshot-cloud-svg')
      const region = cloud.getByRole('region', { name: /^Graphique défilant/ })
      const right = cloud.getByRole('button', { name: 'Défiler vers la droite' })
      const left = cloud.getByRole('button', { name: 'Défiler vers la gauche' })
      await right.waitFor()
      await region.evaluate((element) => element.scrollIntoView({ block: 'center' }))
      assert.match(await svg.getAttribute('aria-label'), new RegExp(`^${peerLabel}`))
      assert.equal(await cloud.locator('.snapshot-cloud-focal-label').textContent(), focal)
      assert.equal(await page.locator('.snapshot-sources a').count(), 3)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), size.width)
      const metrics = () => region.evaluate((e) => ({ width: e.clientWidth, content: e.scrollWidth, left: e.scrollLeft, page: scrollY }))
      const regionId = await region.getAttribute('id')
      const offsetChanged = (from, direction) => page.waitForFunction(({ id, from, direction }) => {
        const e = document.getElementById(id)
        return e && (direction === 'right' ? e.scrollLeft > from : e.scrollLeft < from)
      }, { id: regionId, from, direction }, { timeout: 3000 })
      assert.equal(await right.getAttribute('aria-controls'), regionId)
      const start = await metrics()
      assert(start.content > start.width)

      await right.click()
      await offsetChanged(start.left, 'right')
      const pointer = await metrics()
      await left.click()
      await offsetChanged(pointer.left, 'left')
      await region.press('ArrowRight')
      await offsetChanged(start.left, 'right')
      const keyboard = await metrics()
      await region.press('ArrowLeft')
      await offsetChanged(keyboard.left, 'left')

      const bounds = await region.boundingBox()
      assert(bounds)
      await page.mouse.move(bounds.x + 30, bounds.y + 70)
      await page.mouse.wheel(130, 0) // Horizontal trackpad/wheel delta.
      await offsetChanged(start.left, 'right')
      const horizontal = await metrics()
      await page.keyboard.down('Shift')
      await page.mouse.wheel(0, -130) // Conventional wheel on the horizontal scrollport.
      await page.keyboard.up('Shift')
      await offsetChanged(horizontal.left, 'left')
      const shifted = await metrics()
      await page.mouse.wheel(0, 130)
      await page.waitForFunction((from) => scrollY > from, shifted.page, { timeout: 3000 })
      const vertical = await metrics()
      assert.equal(vertical.left, shifted.left)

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

      const captions = await page.locator('.snapshot-categories caption').allTextContents()
      assert.deepEqual(captions, memberLabel ? [focal, 'Groupe comparé'] : ['Groupe comparé'])
      const counts = await page.locator('.snapshot-categories').evaluateAll((tables) =>
        tables.map((table) => Array.from(table.querySelectorAll('td'), (cell) => cell.textContent)))
      const swatch = await page.locator('.snapshot-categories td').first().evaluate((cell) => getComputedStyle(cell).color)
      assert.equal(swatch, 'rgb(113, 155, 150)')
      const name = route.replace('/', '-')
      if (evidence) await cloud.screenshot({ path: resolve(evidence, `${name}-${size.width}-comparison.png`) })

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

      console.log(JSON.stringify({ route, size, captions, counts, swatch, peerLabel, memberLabel, start, pointer, keyboard, horizontal, shifted, vertical }))
    }
    await page.close()
  }
} finally {
  await browser.close()
}
