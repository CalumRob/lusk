import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it } from 'vitest'

import VarianteCahierLibre from '@/fiche/prototype/VarianteCahierLibre.vue'
import VarianteCahierLibreE from '@/fiche/prototype/VarianteCahierLibreE.vue'
import CartographicBreakoutPrototype from '@/fiche/prototype/CartographicBreakoutPrototype.vue'
import { SOMMAIRE_LABEL } from '@/cahier/content'
import { cahierPaginationFor } from '@/fiche/prototype/cahierPagination'
import { resolveMobiliteThemeContent } from '@/fiche/content/themeContent'
import { territoryFactsFor } from './helpers/territoryFactsFixture'
import type { TerritoryFacts } from '@/fiche/content/territoryFacts'
import type { ThemeContent } from '@/fiche/content/themeContent'
import {
  histoiresMobiliteFixture,
  indicateursMobiliteFixture,
  metadonneesMobiliteRaccordementFixture,
  metadonneesThemesFixtures,
  territoiresFixture,
  vintagesFixture,
} from '@/payload/fixtures'
import type { PayloadFixture as Payload } from '@/payload/fixtures'
import { routes } from '@/router'

const varianteCahierLibreStyles = readFileSync(
  join(process.cwd(), 'src', 'fiche', 'prototype', 'VarianteCahierLibre.vue'),
  'utf-8',
).match(/<style scoped>([\s\S]*?)<\/style>/)?.[1] ?? ''
const cahierEvidenceSourceStyles = readFileSync(
  join(process.cwd(), 'src', 'fiche', 'prototype', 'cahierEvidenceSource.css'),
  'utf-8',
)
const tokensStyles = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf-8')
// #1093 — the page surface and page-heading type now live in one shared layer.
const sharedPageStyles = readFileSync(join(process.cwd(), 'src', 'styles', 'editorialPage.css'), 'utf-8')
const cahierShellStyles = readFileSync(join(process.cwd(), 'src', 'styles', 'cahierShell.css'), 'utf-8')
// #1274 : l'en-tête de Page (les deux rangées, la grille indexée) est un composant partagé.
const cahierPageHeaderStyles = readFileSync(
  join(process.cwd(), 'src', 'cahier', 'CahierPageHeader.vue'),
  'utf-8',
).match(/<style scoped>([\s\S]*?)<\/style>/)?.[1] ?? ''

function regleCss(css: string, selector: string): string {
  const match = css.match(new RegExp(`${selector}\\s*\\{([\\s\\S]*?)\\}`))
  if (!match) throw new Error(`CSS rule not found: ${selector}`)
  return match[1]
}

function blocCss(css: string, atRule: string): string {
  const start = css.lastIndexOf(atRule)
  if (start < 0) throw new Error(`CSS at-rule not found: ${atRule}`)
  const open = css.indexOf('{', start)
  let depth = 0
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1
    if (css[index] === '}' && --depth === 0) return css.slice(open + 1, index)
  }
  throw new Error(`Unclosed CSS at-rule: ${atRule}`)
}

function mediaCssBlocks(css: string): string[] {
  const blocks: string[] = []
  const mediaStarts = [...css.matchAll(/@media\b/g)].map((match) => match.index ?? -1)
  for (const start of mediaStarts) {
    const open = css.indexOf('{', start)
    let depth = 0
    for (let index = open; index < css.length; index += 1) {
      if (css[index] === '{') depth += 1
      if (css[index] === '}' && --depth === 0) {
        blocks.push(css.slice(open + 1, index))
        break
      }
    }
  }
  return blocks
}

const payload: Payload = {
  territoires: territoiresFixture,
  indicateurs: [
    ...indicateursMobiliteFixture,
    ...indicateursMobiliteFixture
      .filter((row) => row.territoire === '22001' && row.key.startsWith('share_'))
      .map((row) => ({ ...row, territoire: '22002' })),
  ],
  histoires: histoiresMobiliteFixture,
  runReport: null,
  vintages: vintagesFixture,
  programmes: null,
  themeMetadata: { mobilite: structuredClone(metadonneesThemesFixtures.mobilite) },
}

function factsForTarget(): TerritoryFacts {
  const facts = territoryFactsFor(payload, '22001')
  if (!facts) throw new Error('Test target should exist')
  return facts
}

/** Coherent bike partition for the map-tooltip rendering test. */
function factsWithCoherentBike(): TerritoryFacts {
  const facts = factsForTarget()
  const set = (key: string, detail: string, value: number) => {
    const fact = facts.mobility.indicators.find((candidate) => candidate.key === key && candidate.detail === detail)
    if (fact) {
      fact.value = value
      fact.availability = 'complete'
    }
  }
  set('reseaux_par_habitant', 'b_km_1000', 8)
  set('offre_cyclable', 'protege_km_1000', 5)
  set('offre_cyclable', 'partage_km_1000', 3)
  set('reseaux', 'b_longueur', 6)
  set('offre_cyclable', 'protege_longueur', 4)
  set('offre_cyclable', 'partage_longueur', 2)
  return facts
}

function paginationFor(content: ThemeContent) {
  return cahierPaginationFor(payload, content)
}

async function render(content: ThemeContent, presentation: 'ruled' | 'plain' = 'ruled') {
  const router = createRouter({ history: createMemoryHistory(), routes })
  const wrapper = mount(VarianteCahierLibre, {
    props: { content, pagination: paginationFor(content), presentation },
    global: { plugins: [router] },
  })
  await router.isReady()
  await flushPromises()
  return wrapper
}

describe('sommaire téléphone partagé (#1286)', () => {
  it('uses the light shared Sommaire in the continuous mount, with spine anchors', async () => {
    const content = resolveMobiliteThemeContent(factsForTarget(), metadonneesMobiliteRaccordementFixture)
    const wrapper = await render(content)
    const details = wrapper.get('details.mobile-index')
    expect(details.classes()).not.toContain('mobile-index--quiet')
    expect(details.find('summary').text()).toBe(SOMMAIRE_LABEL)
    // Continuous mode names the spine anchors, so the links still scroll.
    expect(details.findAll('a')[0]!.attributes('href')).toBe('#figure-lecture')
    expect(details.findAll('a')).toHaveLength(wrapper.props('pagination').entries.length)
    wrapper.unmount()
  })
})

describe('figures des unités Mobilité ajoutées', () => {
  it.each([['mean', 'Moyenne'], ['median', 'Médiane']] as const)(
    'nomme la référence selon la statistique servie (%s), pas selon la famille', async (kind, word) => {
      const facts = factsForTarget()
      for (const fact of facts.mobility.indicators) {
        fact.comparison = {
          direction: 'plus-est-mieux', scope: { kind: 'communes-epci', label: 'communes de EPCI X' },
          reference: { kind, value: 2 }, rank: null,
        }
      }
      const content = resolveMobiliteThemeContent(facts, metadonneesMobiliteRaccordementFixture)
      const router = createRouter({ history: createMemoryHistory(), routes })
      const wrapper = mount(VarianteCahierLibreE, {
        props: { content, pagination: paginationFor(content), nativeComparisonStatus: 'ready' },
        global: { plugins: [router] },
      })
      await router.isReady()
      await flushPromises()
      const names = wrapper.findAll('.mobilite-comparison-bars__legend .cahier-figure-legend-toggle')
        .filter((button) => button.text().includes('Groupe comparé'))
      expect(names.length).toBeGreaterThan(0)
      for (const name of names) {
        expect(name.text()).toBe('Groupe comparé')
        expect(name.attributes('aria-label')).toBe(`Groupe comparé : ${word} des communes de EPCI X`)
      }
      for (const mark of wrapper.findAll('.cahier-comparison-value__reference')) {
        expect(mark.text()).not.toMatch(/Moyenne|Médiane|EPCI|·/)
        expect(mark.text()).toMatch(/^Groupe comparé :/)
        expect(mark.attributes('aria-label')).toContain(`${word} des communes de EPCI X`)
      }
      wrapper.unmount()
    },
  )
})

describe('Variante D — le seam ThemeContent → Cahier', () => {
  it('uses the payload-owned EPCI name verbatim', () => {
    const publicName = 'CA EPCI X'
    const payloadWithPublicName: Payload = {
      ...payload,
      territoires: payload.territoires.map((territoire) =>
        territoire.territoire === '200000001'
          ? { ...territoire, nom: publicName }
          : territoire,
      ),
    }

    expect(territoryFactsFor(payloadWithPublicName, '22001')?.territory.epciName).toBe(publicName)
  })
  it('renders the body content, pagination and honest empty access unit (#627)', async () => {
    const content = resolveMobiliteThemeContent(factsForTarget(), metadonneesMobiliteRaccordementFixture)
    const wrapper = await render(content)

    expect(wrapper.find('.cahier-cover').exists()).toBe(false)
    expect(wrapper.find('.cahier-page').text()).toContain('L’accès aux services')
    // #627 - the acces-aux-services unit keeps its structural identity and
    // renders no legacy placeholder sections: only the retained subgroups
    // carry sections.
    expect(wrapper.find('[data-section="resume"]').exists()).toBe(false)
    expect(wrapper.find('[data-section="profils-acces-par-mode"]').exists()).toBe(false)
    expect(wrapper.find('[data-section="services-essentiels"]').exists()).toBe(false)
    expect(wrapper.find('[data-section="distribution-acces-par-batiment"]').exists()).toBe(false)
    expect(wrapper.find('.summary-evidence').exists()).toBe(false)
    expect(wrapper.find('.bpe-evidence').exists()).toBe(false)
    expect(wrapper.find('.access-figure-collection').exists()).toBe(false)
    expect(wrapper.find('.sources-page').text()).toContain(content.sourceRegister[0]?.source)
    expect(wrapper.find('.page-number').text()).toBe('page 01/13')
  })
  it('renders Variant E subgroups vertically at full width and in content order', async () => {
    const content = resolveMobiliteThemeContent(factsForTarget(), metadonneesMobiliteRaccordementFixture)
    const wrapper = await render(content, 'plain')
    const groups = wrapper.findAll('.concept-group')

    expect(wrapper.find('.cahier').classes()).toContain('cahier--sans-grille')
    // #627 - the single-unit (non-showAllUnits) presentation renders only the
    // first unit, which now carries the structural access identity with no
    // sections: no legacy placeholder body renders. The production cahier
    // mounts with showAllUnits (covered by the public-space test below).
    expect(groups).toHaveLength(0)
    expect(wrapper.find('.cahier-page').text()).toContain('L’accès aux services')
    expect(wrapper.findAll('.cahier-section-exploration--unit-footer')).toHaveLength(0)
  })
})

describe('Variante E — partage de l’espace public', () => {
  it('uses the spacing token for mobile Cahier page insets', () => {
    const mobileStyles = blocCss(varianteCahierLibreStyles, '@media (max-width: 760px)')

    expect(mobileStyles).toContain('--page-left-inset: var(--space-4);')
    expect(mobileStyles).toContain('--page-right-inset: var(--space-4);')
    expect(mobileStyles).toContain('padding-inline: var(--space-4);')
  })

  it('flows plain Cahier marginalia below the page content through the mobile breakpoint', () => {
    const mobileStyles = blocCss(varianteCahierLibreStyles, '@media (max-width: 760px)')

    expect(regleCss(mobileStyles, '\\.page-margin')).toContain('position: static;')
  })

  it('routes Cahier reading and title styles through semantic font roles', () => {
    expect(regleCss(sharedPageStyles, '\\.editorial-page')).toContain(
      'font-family: var(--font-body);',
    )
    const pageHeading = regleCss(sharedPageStyles, '\\.editorial-page-title')
    expect(pageHeading).toContain('font: var(--text-page-heading);')
    expect(pageHeading).toContain('letter-spacing: var(--text-page-heading-tracking);')
    expect(pageHeading).not.toMatch(/font-(?:family|weight)\s*:|line-height\s*:/)
    const sectionHeading = regleCss(varianteCahierLibreStyles, '\\.concept-group-heading h3')
    expect(sectionHeading).toContain('font: var(--text-cahier-section);')
    expect(sectionHeading).not.toContain('font-family:')
    expect(sectionHeading).not.toContain('font-size:')
    expect(sectionHeading).not.toContain('font-weight:')
    expect(sectionHeading).not.toContain('line-height:')
    expect(regleCss(varianteCahierLibreStyles, '\\.cahier--sans-grille \.summary-metric-title')).toContain(
      'font-family: var(--font-figure-label);',
    )
  })

  it('keeps the indexed page heading on its token size and reflows its metadata row on mobile', () => {
    const evidenceSource = regleCss(cahierEvidenceSourceStyles, '\\.cahier-evidence-source')
    const marginSource = regleCss(varianteCahierLibreStyles, '\\.margin-sources a')
    for (const rule of [evidenceSource, marginSource]) {
      expect(rule).toContain('font: 500 var(--text-source-stamp-size)/1.4 var(--font-metadata);')
      expect(rule).toContain('letter-spacing: var(--text-caption-tracking);')
    }
    expect(cahierEvidenceSourceStyles).not.toContain('@media (max-width: 760px)')
    expect(varianteCahierLibreStyles).not.toContain('.margin-sources a { font-size: 11px; }')
    expect(tokensStyles).toMatch(/--text-source-stamp-size:\s*0\.625rem;/u)
    expect(tokensStyles).toMatch(
      /@media\s*\(max-width:\s*760px\)\s*\{\s*:root\s*\{\s*--text-source-stamp-size:\s*0\.6875rem;\s*\}\s*\}/u,
    )
    expect(regleCss(varianteCahierLibreStyles, '\\.page-number span, \\.page-number small')).toContain(
      'font: var(--text-overline);',
    )
    const pageNumberSpan = regleCss(varianteCahierLibreStyles, '\\.page-number span')
    expect(pageNumberSpan).toContain('text-transform: uppercase;')
    expect(pageNumberSpan).not.toMatch(/font-weight\s*:|letter-spacing\s*:/)
    expect(varianteCahierLibreStyles).not.toMatch(/\.concept-group-label\s*\{\s*font-family\s*:/)
    const mobileStyles = blocCss(varianteCahierLibreStyles, '@media (max-width: 600px)')
    expect(mobileStyles).toContain('--cahier-indexed-heading-index-column: 36px;')
    const headerMobileStyles = blocCss(cahierPageHeaderStyles, '@media (max-width: 600px)')
    const indexedHeading = regleCss(
      cahierPageHeaderStyles,
      '\\.page-heading--indexed h2',
    )
    expect(indexedHeading).toContain('text-align: left;')
    expect(indexedHeading).not.toMatch(/font-(?:family|size|weight)\s*:|letter-spacing\s*:|line-height\s*:/)
    for (const mediaBlock of mediaCssBlocks(cahierPageHeaderStyles)) {
      const mediaHeading = mediaBlock.match(
        /\.page-heading--indexed\s+h2\s*\{([^}]*)\}/,
      )?.[1] ?? ''
      expect(mediaHeading).not.toMatch(/font-size\s*:/)
    }

    const pageHeadingContext = regleCss(
      cahierPageHeaderStyles,
      '\\.page-heading--indexed \\.page-heading-context',
    )
    expect(pageHeadingContext).toContain('font-size: var(--text-cahier-min-size);')
    expect(pageHeadingContext).not.toContain('--type-figure-tick-size')
    const mobilePageHeadingContext = regleCss(
      headerMobileStyles,
      '\\.page-heading--indexed \\.page-heading-context',
    )
    expect(mobilePageHeadingContext).not.toMatch(/font-size\s*:/)
    expect(
      regleCss(headerMobileStyles, '\\.page-heading--indexed'),
    ).toContain('grid-template-columns: var(--cahier-indexed-heading-index-column, 36px) minmax(0, 1fr);')
    expect(regleCss(headerMobileStyles, '\\.page-heading--indexed \\.page-heading-index')).toContain(
      'grid-column: 1;',
    )
    expect(regleCss(headerMobileStyles, '\\.page-heading--indexed \\.page-heading-index')).toContain(
      'grid-row: 1;',
    )
    expect(regleCss(headerMobileStyles, '\\.page-heading--indexed h2')).toContain(
      'grid-column: 1 / -1;',
    )
    expect(regleCss(headerMobileStyles, '\\.page-heading--indexed h2')).toContain(
      'grid-row: 2;',
    )
    expect(mobilePageHeadingContext).toContain('grid-column: 2;')
    expect(mobilePageHeadingContext).toContain('grid-row: 1;')
  })

  it('starts at the persistent AppHeader edge and aligns Sommaire page targets there', () => {
    expect(regleCss(varianteCahierLibreStyles, '\\.cahier')).toContain(
      '--cahier-sticky-top: var(--header-height);',
    )
    const anchorRules = [...varianteCahierLibreStyles.matchAll(
      /\.cahier--sans-grille \.cahier-page,\s*\.cahier--sans-grille \.sources-page\s*\{([^}]*)\}/g,
    )]
    expect(anchorRules.some((rule) => rule[1]?.includes('scroll-margin-top: var(--cahier-sticky-top);'))).toBe(true)
    expect(regleCss(cahierShellStyles, '\\.page-layout--sticky \\.page-heading')).toContain(
      'top: var(--cahier-sticky-top, 60px);',
    )
    expect(regleCss(varianteCahierLibreStyles, '\\.page-layout--sticky > \\.page-margin')).toContain(
      'top: var(--cahier-sticky-top);',
    )
  })

  it('keeps the sticky page title separate from the right-margin metadata', async () => {
    const content = resolveMobiliteThemeContent(factsForTarget(), metadonneesMobiliteRaccordementFixture)
    const router = createRouter({ history: createMemoryHistory(), routes })
    const wrapper = mount(VarianteCahierLibreE, {
      props: { content, pagination: cahierPaginationFor(payload, content, true) },
      global: { plugins: [router] },
    })
    await router.isReady()
    await flushPromises()

    const pages = wrapper.findAll('.cahier-page')
    expect(pages).toHaveLength(content.units.length)
    pages.forEach((page, index) => {
      const layout = page.find('.page-layout--sticky')
      expect(layout.exists()).toBe(true)

      const main = layout.find('.page-main')
      const title = main.find('.page-heading h2')
      const margin = layout.find('aside.page-margin')
      expect(page.attributes('aria-labelledby')).toBe(title.attributes('id'))
      expect(page.findAll('.page-heading .page-subtitle')).toHaveLength(0)
      expect(margin.find('.page-number').text()).toContain('page')
      // #1305 — the margin is per Page: page 1 (AEDAR) owns its source as
      // evidence, pages 2–3 show their own declared sources.
      expect(margin.findAll('.margin-sources a').length > 0).toBe(index > 0)
    })
  })

  it('lists only its own declared sources in each Page margin, before values arrive', async () => {
    const facts = factsForTarget()
    const sansValeurs = { ...facts, mobility: { ...facts.mobility, indicators: [] } }
    const content = resolveMobiliteThemeContent(sansValeurs, metadonneesMobiliteRaccordementFixture)
    const router = createRouter({ history: createMemoryHistory(), routes })
    const wrapper = mount(VarianteCahierLibreE, {
      props: { content, pagination: cahierPaginationFor(payload, content, true) },
      global: { plugins: [router] },
    })
    await router.isReady()
    await flushPromises()

    const pages = wrapper.findAll('.cahier-page')
    const labels = (index: number) => pages[index]!
      .findAll('.margin-sources a').map((link) => link.text())
    // Page 1 is the AEDAR unit: its source is evidence-owned, not declared.
    expect(labels(0)).toEqual([])
    // Page 2 and page 3 each carry their own declared sources only.
    expect(labels(1)).not.toContain('Bretagne Mobilité · 2026-02')
    expect(labels(2)).toContain('Bretagne Mobilité · 2026-02')
    expect(labels(2)).not.toContain('OpenStreetMap · 2026-08')
    wrapper.unmount()
  })

  it('renders the public-space unit with its three sections and local reading helpers', async () => {
    const facts = structuredClone(factsForTarget())
    const bikeParking = facts.mobility.indicators.find((fact) => fact.key === 'places_stationnement_velo_1000')
    if (!bikeParking) throw new Error('Expected bike parking facts')
    facts.mobility.indicators = [
      ...facts.mobility.indicators,
      {
        ...bikeParking,
        key: 'places_stationnement_voiture_1000',
        value: 25,
        unit: 'places / 1 000 hab',
      },
      {
        ...bikeParking,
        key: 'stationnement_velo_par_voiture',
        value: 0.2,
        unit: 'places vélo / place voiture',
      },
    ]
    const content = resolveMobiliteThemeContent(facts, metadonneesMobiliteRaccordementFixture)
    const router = createRouter({ history: createMemoryHistory(), routes })
    const wrapper = mount(VarianteCahierLibreE, {
      props: { content, pagination: cahierPaginationFor(payload, content, true) },
      global: { plugins: [router] },
    })
    await router.isReady()
    await flushPromises()

    expect(wrapper.find('.cahier').classes()).toContain('cahier--sans-grille')
    expect(wrapper.findAll('.cahier-page h2').map((heading) => heading.text())).toEqual([
      'L’accès aux services',
      'Le partage de l’espace public',
      'L’offre de transports en commun',
    ])
    expect(wrapper.findAll('.cahier-page .page-number').map((number) => number.text())).toEqual([
      'page 01/13',
      'page 02/13',
      'page 03/13',
    ])
    for (const page of wrapper.findAll('.cahier-page')) {
      const groups = page.findAll('.concept-group')
      expect(groups.every((group) => !group.attributes('style'))).toBe(true)
    }
    // C2 — one subtitle paragraph replaces the retired introduction and rundown.
    expect(wrapper.findAll('.page-rundown')).toHaveLength(2)
    // Page 1 keeps its historical empty rundown block (document-flow guard);
    // only the migrated page 2 omits the property.
    expect(wrapper.findAll('.cahier-page')[0]!.find('.page-rundown').exists()).toBe(true)
    expect(wrapper.findAll('.cahier-page')[1]!.find('.page-rundown').exists()).toBe(false)
    // C1 — the new Mobilité sections carry no Marelle.
    expect(wrapper.findAll('.concept-group-narrative')).toHaveLength(0)
    expect(wrapper.find('.map-breakout').exists()).toBe(true)
    expect(wrapper.find('.mobilite-section--reseaux').exists()).toBe(true)
    expect(wrapper.find('.mobilite-section--stationnement-ravitaillement').exists()).toBe(true)
    expect(wrapper.findAll('.mobilite-comparison-bars')).toHaveLength(3)
    expect(wrapper.findAll('.mobilite-ratio-scalar')).toHaveLength(2)
    expect(wrapper.find('.sharing-networks-evidence').exists()).toBe(false)
    expect(wrapper.find('.sharing-cycling-offer-evidence').exists()).toBe(false)
    expect(wrapper.find('.sharing-parking-evidence').exists()).toBe(false)
    expect(wrapper.find('.road-surface-figure').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Une piste ne suffit pas')
    expect(wrapper.text()).not.toContain('Trois longueurs, un horizon')
    expect(wrapper.findAll('.cahier-figure-lecture')).toHaveLength(0)
    // #1507: les Pages d'indicateur et leurs routes sont retirées — plus de
    // passarelle « En savoir plus » vers une page supprimée.
    expect(wrapper.findAll('.cahier-section-exploration--unit-footer')).toHaveLength(0)
    expect(wrapper.findAll('.cahier-comparison-note')).toHaveLength(0)
  })

  it('renders the cleaned map plate: maps and tooltips only, no helpers or bars', async () => {
    const content = resolveMobiliteThemeContent(factsWithCoherentBike(), metadonneesMobiliteRaccordementFixture)
    const sharing = content.units
      .find((unit) => unit.key === 'partage-de-lespace-public')
      ?.sections.find((section) => section.key === 'reseaux')
    if (!sharing?.evidence || sharing.evidence.kind !== 'mobilite-networks') {
      throw new Error('Expected mobilite-network evidence')
    }
    const evidence = structuredClone(sharing.evidence)
    const bike = evidence.figure.categories.find((category) => category.key === 'bike')!
    bike.value.fact.comparison = {
      direction: 'plus-est-mieux',
      scope: { kind: 'communes-epci', label: 'communes de EPCI X' },
      rank: { position: 2, size: 3 },
      reference: { kind: 'median', value: 1.2 },
    }
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push({ path: '/' })
    await router.isReady()
    document.querySelectorAll('.lusk-map-gallery').forEach((element) => element.remove())
    const wrapper = mount(CartographicBreakoutPrototype, {
      props: { evidence, territory: { code: content.territory.code, name: content.territory.name } },
      global: { plugins: [router] },
    })
    await flushPromises()

    expect(wrapper.find('.map-breakout--c').exists()).toBe(true)
    expect(wrapper.find('.plate').attributes('aria-label')).toContain(content.territory.name)
    expect(wrapper.find('.map-breakout .plate > .cahier-figure-title').text()).toBe('Cartes des réseaux de mobilité, par mode')
    expect(wrapper.findAll('.map-panel').map((panel) => panel.classes()[1])).toEqual([
      'map-panel--car',
      'map-panel--walk',
      'map-panel--bike',
    ])
    expect(wrapper.findAll('.map-panel-label').map((label) => label.text())).toEqual([
      'Réseau automobile',
      'Réseau piéton',
      'Réseau cyclable',
    ])
    expect(wrapper.findAll('.map-panel img').map((image) => image.attributes('src'))).toEqual(
      ['car', 'walk', 'bike'].map((mode) => `https://images.calumrobertson.fr/maps/v1/${content.territory.code}-${mode}-inline.webp`),
    )

    // The retired plate helpers are gone.
    expect(wrapper.find('.plate-keys').exists()).toBe(false)
    expect(wrapper.find('.border-legend').exists()).toBe(false)
    expect(wrapper.find('.plate-orientation').exists()).toBe(false)
    expect(wrapper.find('.plate-subfigure').exists()).toBe(false)
    expect(wrapper.find('.plate-exploration').exists()).toBe(false)
    expect(wrapper.find('.plate-apparatus-heading').exists()).toBe(false)
    expect(wrapper.find('.map-breakout-tagline').exists()).toBe(false)
    expect(wrapper.find('.cahier-figure-lecture').exists()).toBe(false)
    expect(wrapper.find('.plate-sources').exists()).toBe(false)
    expect(wrapper.findAll('.cahier-network-bar-row')).toHaveLength(0)

    await wrapper.find('.map-panel--bike').trigger('mouseenter')
    const tooltip = wrapper.get('.plate-network-tooltip')
    expect(tooltip.text()).toContain('Groupe comparé')
    expect(tooltip.text()).not.toContain('Médiane des communes de EPCI X')
    const rows = tooltip.findAll('.cahier-figure-tooltip-row')
    expect(rows.map((row) => row.get('.cahier-figure-tooltip-label').text())).toEqual([
      'Total vélo',
      'Protégé',
      'Longueur protégée',
      'Partagé',
      'Longueur partagée',
      'Longueur brute — à vélo',
    ])
    expect(tooltip.findAll('.cahier-figure-tooltip-row-comparison')).toHaveLength(1)
    expect(rows[0]!.attributes('aria-label')).toContain('km / 1 000 hab.')
    expect(rows[0]!.findAll('dd')[0]!.text()).not.toContain('km')
    expect(rows[5]!.text()).not.toContain('km')
    expect(rows[5]!.attributes('aria-label')).toContain('km')
    expect(rows[5]!.attributes('aria-label')).toContain('valeur brute')
    const comparisonRow = rows.find((row) => row.find('.cahier-figure-tooltip-row-comparison').exists())!
    expect(comparisonRow.get('.cahier-figure-tooltip-comparison-value').text()).not.toContain('km')
    expect(comparisonRow.attributes('aria-label')).toContain('km / 1 000 hab.')
    expect(comparisonRow.attributes('aria-label')).toMatch(/Rang \d/)
    await wrapper.find('.map-panel img').trigger('error')
    await flushPromises()
    expect(wrapper.find('.map-panel--car img').exists()).toBe(false)
    expect(wrapper.find('.map-panel--car [role="status"]').text()).toBe('Carte indisponible')
    expect(wrapper.find('.map-panel--bike img').exists()).toBe(true)
    await wrapper.find('.map-panel--car .map-viewport').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.map-gallery-source img').map((image) => image.attributes('src'))).toEqual(
      ['car', 'walk', 'bike'].map((mode) => `https://images.calumrobertson.fr/maps/v1/${content.territory.code}-${mode}-inspection.webp`),
    )
    const viewer = document.querySelector('.lusk-map-gallery')
    expect(viewer).not.toBeNull()
    expect(viewer?.querySelector('.viewer-navbar')).not.toBeNull()
  })

  it('keeps Andel’s inline bike map and omits zero-coverage inspection while opening car and walk', async () => {
    const content = resolveMobiliteThemeContent(factsForTarget(), metadonneesMobiliteRaccordementFixture)
    const sharing = content.units.find((unit) => unit.key === 'partage-de-lespace-public')?.sections.find((section) => section.key === 'reseaux')
    if (!sharing?.evidence || sharing.evidence.kind !== 'mobilite-networks') throw new Error('Expected mobilite-network evidence')
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/')
    await router.isReady()
    document.querySelectorAll('.lusk-map-gallery').forEach((element) => element.remove())
    const andelEvidence = {
      ...sharing.evidence,
      figure: {
        ...sharing.evidence.figure,
        categories: sharing.evidence.figure.categories.map((category) => category.key === 'bike'
          ? { ...category, value: { ...category.value, fact: { ...category.value.fact, value: 0 } } }
          : category),
      },
    }
    const wrapper = mount(CartographicBreakoutPrototype, {
      props: { evidence: andelEvidence, territory: { code: '22002', name: 'Andel' } },
      global: { plugins: [router] },
    })
    await flushPromises()
    const bikeInline = wrapper.find('.map-panel--bike img')
    expect(bikeInline.attributes('src')).toBe('https://images.calumrobertson.fr/maps/v1/22002-bike-inline.webp')
    expect(wrapper.findAll('.map-gallery-source img')).toHaveLength(2)
    expect(wrapper.findAll('.map-gallery-source img').every((image) => image.attributes('src') === undefined)).toBe(true)
    await bikeInline.trigger('load')
    await wrapper.find('.map-panel--bike .map-viewport').trigger('click')
    await flushPromises()
    expect(document.querySelector('.lusk-map-gallery')).toBeNull()
    expect(wrapper.find('.inspection-unavailable').text()).toContain('Réseau cyclable sans réseau recensé')
    for (const mode of ['car', 'walk'] as const) {
      await wrapper.find(`.map-panel--${mode} .map-viewport`).trigger('click')
      await flushPromises()
      expect(wrapper.findAll('.map-gallery-source img').map((image) => image.attributes('src'))).toEqual(['car', 'walk'].map((m) => `https://images.calumrobertson.fr/maps/v1/22002-${m}-inspection.webp`))
      expect(document.querySelector('.lusk-map-gallery .viewer-navbar')).not.toBeNull()
    }
    expect(wrapper.find('.inspection-unavailable').exists()).toBe(false)
    expect(wrapper.find('.map-panel--bike img').attributes('src')).toBe('https://images.calumrobertson.fr/maps/v1/22002-bike-inline.webp')
    expect(wrapper.find('.map-panel--bike [role="status"]').exists()).toBe(false)
  })

  it('delegates the Réseaux section to the mobilite renderer below the maps', async () => {
    const content = resolveMobiliteThemeContent(factsForTarget(), metadonneesMobiliteRaccordementFixture)
    const router = createRouter({ history: createMemoryHistory(), routes })
    const wrapper = mount(VarianteCahierLibre, {
      props: {
        content,
        pagination: paginationFor(content),
        showAllUnits: true,
        showMapPrototype: true,
      },
      global: { plugins: [router] },
    })
    await router.isReady()
    await flushPromises()

    expect(wrapper.find('.map-breakout').exists()).toBe(true)
    const mapGroup = wrapper.find('.concept-group[data-section="reseaux"]')
    expect(mapGroup.exists()).toBe(true)
    expect(mapGroup.attributes('style')).toBeUndefined()
    expect(mapGroup.find('.mobilite-delegate').exists()).toBe(true)
    expect(mapGroup.find('.map-breakout').exists()).toBe(true)
    expect(mapGroup.find('.map-breakout .plate > .cahier-figure-title').text()).toBe('Cartes des réseaux de mobilité, par mode')
    expect(mapGroup.find('.plate-apparatus-heading').exists()).toBe(false)
    expect(mapGroup.find('.plate-exploration').exists()).toBe(false)
    expect(mapGroup.find('.mobilite-comparison-bars').exists()).toBe(true)
    expect(mapGroup.find('.mobilite-ratio').exists()).toBe(false)
    expect(wrapper.find('.sharing-networks-evidence').exists()).toBe(false)
    expect(wrapper.find('.sharing-cycling-offer-evidence').exists()).toBe(false)
  })
})
