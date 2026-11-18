import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { ContentSection } from '@/fiche/content/themeContent'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import VarianteCahierLibre from '@/fiche/prototype/VarianteCahierLibre.vue'
import CahierHabitatSruSection from '@/fiche/prototype/hlm-snapshot/CahierHabitatSruSection.vue'
import { cahierSectionRendererFor } from '@/fiche/prototype/cahierSectionRenderers'
import { cahierCaptureFamily, captureCahierSection } from '@/fiche/prototype/cahierExportCapture'
import { evaluerDisponibiliteExportPdf } from '@/fiche/prototype/cahierPdfExport'
import { buildHabitatAggregateSection, habitatStatusBadge } from '@/fiche/prototype/hlm-snapshot/section'
import { cloudTooltipAnchor, nearestCloudPoint } from '@/fiche/prototype/hlm-snapshot/cloudGeometry'
import { CONTROLE_COMPARAISON_KEY } from '@/fiche/comparisonContext'
import { computed } from 'vue'
import { habitatContent, habitatPagination, habitatSection, SNAPSHOT_GROUP, snapshotCommune } from './helpers/habitatSectionFixture'

class ResizeObserverMock {
  observe() { /* no-op */ }
  unobserve() { /* no-op */ }
  disconnect() { /* no-op */ }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
})

async function render(overrides: Parameters<typeof habitatContent>[0] = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div />' } }] })
  await router.push('/')
  await router.isReady()
  return mount(VarianteCahierLibre, {
    props: {
      content: habitatContent(overrides),
      pagination: habitatPagination(),
      presentation: 'plain',
      layoutVariant: 'indexed-sections',
    },
    global: {
      plugins: [router],
      provide: { [CONTROLE_COMPARAISON_KEY as symbol]: computed(() => null) },
    },
  })
}

function captureFor(section: ContentSection) {
  return captureCahierSection({
    section,
    unit: { key: 'parc-social', label: 'Le parc social' },
    territory: { type: 'commune', code: '35288', name: 'Saint-Malo', department: '35', epci: '243500782' },
    readiness: { status: 'ready', reason: 'evidence-ready', availability: 'complete' },
    comparisonEligible: true,
    comparisonStatus: 'idle',
    comparisonError: null,
    control: null,
    aedar: null,
    publications: [],
  })
}

describe('Habitat snapshot as a real Cahier section (#1039 v3)', () => {
  it('keeps separate member status counts and switches the cloud without changing the selected comparison', async () => {
    const territory = { type: 'epci' as const, code: 'a', name: 'Focal' }
    const members = SNAPSHOT_GROUP
    const peer = { code: 'b', name: 'Peer', members: [snapshotCommune({ code: 'b1' })] }
    const input = { territory, members, comparisonLabel: 'EPCI', comparisonNone: false, partialEpci: false, peers: [peer] }
    const wrapper = mount(CahierHabitatSruSection, { props: { evidence: buildHabitatAggregateSection(input).evidence! } })
    const tables = wrapper.findAll('.snapshot-categories')
    expect(tables.map((table) => table.get('caption').text())).toEqual(['Focal', GROUPE_COMPARE_LABEL])
    expect(tables[0]!.findAll('td').map((cell) => cell.text())).toEqual(['2', '1', '1', '1', '2', '1'])
    expect(tables[1]!.findAll('td').map((cell) => cell.text())).toEqual(['1', '0', '0', '0', '0', '0'])
    const plot = wrapper.get('.snapshot-cloud-svg')
    expect(plot.attributes('aria-label')).toContain('2 EPCI')
    expect(wrapper.find('.snapshot-cloud .cahier-figure-legend').exists()).toBe(false)
    await wrapper.get('button[value="members"]').trigger('click')
    expect(plot.attributes('aria-label')).toContain('9 communes')
    expect(wrapper.get('.snapshot-cloud').text()).toContain('Base SRU, sinon résidences principales (%)')
    expect(wrapper.get('.snapshot-cloud .cahier-figure-legend').text()).toContain('Carencée')
    expect(wrapper.find('.snapshot-objectives').exists()).toBe(false)
    expect(tables[1]!.get('caption').text()).toBe(GROUPE_COMPARE_LABEL)
    await wrapper.get('button[value="comparison"]').trigger('click')
    expect(plot.attributes('aria-label')).toContain('2 EPCI')
    await wrapper.setProps({ evidence: buildHabitatAggregateSection({ ...input, comparisonNone: true }).evidence! })
    expect(plot.attributes('aria-label')).toContain('9 communes')
    expect(wrapper.get('button[value="comparison"]').attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('.snapshot-categories')).toHaveLength(1)
    wrapper.unmount()
  })

  it.each(['deficit', 'carence'] as const)('uses an X in the focal %s status badge but retains circular points and dashed objectives', (status) => {
    const focal = snapshotCommune({ legalRate: 12, x: 12, target: 20, deficit: true, carence: status === 'carence' })
    const wrapper = mount(CahierHabitatSruSection, { props: { evidence: habitatSection({ focal }).evidence! } })
    expect(wrapper.get('.snapshot-status-badge svg').classes()).toContain('lucide-x')
    expect(wrapper.find('.snapshot-cloud-points circle').exists()).toBe(true)
    expect(wrapper.find('.snapshot-bars .cahier-figure-legend-mark--dash').exists()).toBe(true)
    wrapper.unmount()
  })
  it('compares independently summed peer shares, ranks the focal only in its cohort, and counts communes', () => {
    const territory = { type: 'epci' as const, code: 'a', name: 'Focal' }
    const members = [snapshotCommune({ code: 'a1', principal: 100, secondary: 100, inventory: 20 })]
    const peer = { code: 'b', name: 'Peer', members: [
      snapshotCommune({ code: 'b1', principal: 1000, secondary: 100, inventory: 100 }),
      snapshotCommune({ code: 'b2', principal: 1000, secondary: 0, inventory: 0 }),
    ] }
    const incomplete = { code: 'c', name: 'Incomplete', members: [snapshotCommune({ code: 'c1', inventory: null, rpls: null })] }
    const input = { territory, members, comparisonLabel: 'EPCI', comparisonNone: false, partialEpci: false }
    const evidence = buildHabitatAggregateSection({ ...input, peers: [{ ...territory, members }, peer, incomplete] }).evidence!
    expect(evidence.metrics[0]).toMatchObject({ focalValue: 20, comparisonMean: 12.5, comparisonRank: { position: 1, size: 2 }, objectiveVisible: false })
    expect(evidence.metrics[1].comparisonMean).toBeCloseTo((10 + 100 * 100 / 2100) / 2)
    expect(evidence.points.map(({ code, x, status, target }) => ({ code, x, status, target }))).toEqual([
      { code: 'b', x: 5, status: null, target: null }, { code: 'a', x: 20, status: null, target: null },
    ])
    expect(evidence.categories.reduce((sum, item) => sum + item.count, 0)).toBe(4)
    expect(evidence.categoryUnit).toBe('communes')
    const custom = buildHabitatAggregateSection({ ...input, peers: [peer] }).evidence!
    expect(custom.metrics[0]).toMatchObject({ comparisonMean: 5, comparisonRank: null })
    expect(custom.comparisonNote).toContain('hors du groupe')
    const none = buildHabitatAggregateSection({ ...input, peers: [], comparisonNone: true }).evidence!
    expect(none.metrics[0]).toMatchObject({ comparisonMean: null, comparisonRank: null })
    expect(none.points.map((point) => point.code)).toEqual(['a'])
  })
  it('registers a typed evidence body for the closed renderer lookup', () => {
    const section = habitatSection()
    const renderer = cahierSectionRendererFor(section.evidence, false)
    expect(renderer.body).not.toBeNull()
    expect(renderer.argument).toBe(false)
    expect(section.key).toBe('parc-social-communal')
    expect(section.evidence?.kind).toBe('habitat-sru-parc-social')
  })

  it('keeps measured prose free of numbers and preserves the two-residence tension', () => {
    const prose = habitatSection().evidence!.prose.flat().map((segment) => segment.value).join(' ')
    expect(prose).toContain('résidences principales')
    expect(prose).toContain('résidences secondaires')
    expect(prose).toContain('hypothétique')
    expect(prose).not.toMatch(/\d/u)
    expect(prose).not.toContain('dilue mécaniquement')
    expect(prose).toContain('instrument et au millésime')
    expect(prose).toContain('taux SRU publiés et des parts RPLS')
    expect(prose).not.toContain('Les deux comptes en présence ne partagent pas le même périmètre')
  })

  it('carries the code-based rank identity and direction through evidence', () => {
    const base = habitatSection()
    const renamed = habitatSection({
      focal: { ...SNAPSHOT_GROUP[0]!, name: 'Nom public changé' },
    })
    const before = base.evidence!.metrics[0].comparisonRank!
    const after = renamed.evidence!.metrics[0].comparisonRank!
    expect(before).toMatchObject({ key: 'hlm-actual-35288', direction: 'plus-est-mieux' })
    expect(after).toEqual(before)
  })

  it('composes the single objective/status badge, including the no-objective and no-inventory cases', () => {
    expect(habitatStatusBadge(habitatSection().evidence!)).toBe('Objectif : 20 % — Objectif atteint')
    const lecousse = snapshotCommune({
      code: '35150', name: 'Lécousse', inventory: null, legalRate: null, target: 20, rpls: 122,
      x: 7.84, y: 7.76, compliance: 'unknown_inventory_missing', entry: 'new_2026',
    })
    expect(habitatStatusBadge(habitatSection({ focal: lecousse, group: [lecousse] }).evidence!))
      .toBe('Objectif : 20 % — Inventaire non disponible')
    const ferel = snapshotCommune({
      code: '56058', name: 'Férel', inventory: null, legalRate: null, target: null, scope: false,
      deficit: null, carence: null, exempt: null, near: true, rpls: 31, x: 2.04, y: 1.73,
      compliance: 'not_in_scope', entry: 'not_in_scope',
    })
    expect(habitatStatusBadge(habitatSection({ focal: ferel, group: [ferel] }).evidence!))
      .toBe('Proche du champ SRU')
    const discordant = snapshotCommune({
      code: '35006', name: 'Discordante', inventory: 600, legalRate: 12.3, target: 20,
      x: 12.5, y: 12, compliance: 'conforme_flag_below_published_target',
      classificationNote: 'Flag « déficitaire » = non ; taux officiel inférieur à la cible publiée.',
    })
    expect(habitatStatusBadge(habitatSection({ focal: discordant, group: [discordant] }).evidence!))
      .toBe('Objectif : 20 % — Statut et taux discordants')
  })

  it('captures the local section honestly: sources yes, published family and clocks no', () => {
    const section = habitatSection()
    const capture = captureFor(section)
    expect(cahierCaptureFamily('habitat-sru-parc-social')).toBeNull()
    expect(capture.figures).toEqual([])
    expect(capture.generation).toEqual({ contentVersion: null, referenceContentVersion: null })
    expect(capture.sources.map((source) => source.label)).toEqual([
      'Ministère chargé du logement — inventaire SRU',
      'SDES — RPLS',
      'INSEE — recensement de la population, logements',
    ])
    expect(evaluerDisponibiliteExportPdf(capture)).toMatchObject({ ready: false, reason: 'capture-unavailable' })
  })

  it('captures the mounted section through the shared venue with no invented family or clock', async () => {
    const wrapper = await render()
    const seam = wrapper.vm as unknown as {
      captureSection: (key: string) => ReturnType<typeof captureCahierSection> | null
      captureAll: () => readonly ReturnType<typeof captureCahierSection>[]
      captureSectionKeys: () => readonly string[]
    }
    expect(seam.captureSectionKeys()).toEqual(['parc-social-communal'])
    const capture = seam.captureSection('parc-social-communal')
    expect(capture).not.toBeNull()
    expect(capture!.identity).toMatchObject({
      sectionKey: 'parc-social-communal',
      evidenceKind: 'habitat-sru-parc-social',
      sectionLabel: 'Le parc social communal',
      unit: { key: 'parc-social', label: 'Le parc social' },
      territory: { type: 'commune', code: '35288', name: 'Saint-Malo' },
    })
    expect(capture!.readiness).toEqual({
      status: 'ready',
      reason: 'evidence-ready',
      availability: 'complete',
    })
    expect(capture!.generation).toEqual({ contentVersion: null, referenceContentVersion: null })
    expect(capture!.sources.map((source) => ({
      id: source.id,
      referenceDate: source.referenceDate,
      publicationDate: source.publicationDate,
    }))).toEqual([
      { id: 'sru-2026', referenceDate: '2025-01-01', publicationDate: null },
      { id: 'rpls-2025', referenceDate: '2025-01-01', publicationDate: null },
      { id: 'rp-2023', referenceDate: null, publicationDate: null },
    ])
    expect(capture!.figures).toEqual([])
    expect(capture!.comparison.capable).toBe(false)
    expect(evaluerDisponibiliteExportPdf(capture!)).toMatchObject({
      ready: false,
      reason: 'capture-unavailable',
    })
    const all = seam.captureAll()
    expect(all).toHaveLength(1)
    expect(all[0]!.identity.sectionKey).toBe('parc-social-communal')
    wrapper.unmount()
  })

  it('renders shared figcaptions, right-hand sources, one badge and the compact six-column table', async () => {
    const wrapper = await render()
    expect(wrapper.find('.evidence-placeholder').exists()).toBe(false)
    expect(wrapper.find('[data-section="parc-social-communal"]').exists()).toBe(true)
    expect(wrapper.find('.snapshot-bars > figcaption.cahier-figure-title').text()).toBe('La place du logement social')
    expect(wrapper.find('.snapshot-cloud > figcaption.cahier-figure-title').text()).toBe('Le parc social dans le groupe comparé')
    expect(wrapper.find('.snapshot-bars h3, .snapshot-bars h4').exists()).toBe(false)
    expect(wrapper.find('.snapshot-bars .cahier-evidence-source').exists()).toBe(false)
    const sources = wrapper.findAll('.snapshot-copy .cahier-evidence-source')
      .filter((source) => source.find('a').exists())
    expect(sources.map((source) => source.text())).toEqual([
      expect.stringContaining('Ministère chargé du logement'),
      expect.stringContaining('SDES — RPLS'),
      expect.stringContaining('INSEE — recensement'),
    ])
    expect(wrapper.get('.snapshot-status-badge').text()).toBe('Objectif : 20 % — Objectif atteint')
    expect(wrapper.get('.snapshot-status-badge').classes()).toContain('cahier-figure-legend')
    expect(wrapper.find('.snapshot-status-badge .cahier-figure-legend-icon').exists()).toBe(true)
    expect(wrapper.get('.snapshot-compare-title').text()).toBe(GROUPE_COMPARE_LABEL)
    expect(wrapper.find('.snapshot-bars .cahier-figure-legend').text()).toContain('Objectif 20,0 %')
    expect(wrapper.find('.snapshot-bars').text()).not.toContain('repère hypothétique')
    expect(wrapper.find('.snapshot-bars').text()).not.toMatch(/moyenne des parts communales|Rangs décroissants/iu)
    expect(wrapper.text()).not.toContain('Dans le groupe comparé')
    expect(wrapper.text()).not.toMatch(/effectif\s+\d+/u)
    wrapper.unmount()
  })

  it('groups discordant counts under Proches and omits unpublished status labels', async () => {
    const wrapper = await render()
    const headers = wrapper.findAll('.snapshot-categories th')
    expect(headers.map((header) => header.attributes('data-category'))).toEqual([
      'met', 'deficit', 'carence', 'exempt', 'near', 'outside',
    ])
    expect(headers[1]!.text()).toBe('Déficit')
    expect(headers[1]!.text()).not.toContain('hors carence')
    expect(headers[2]!.attributes('title')).toContain('Déficit prononcé au sens de la loi SRU')
    expect(headers[5]!.text().replace(/\u00AD/gu, '')).toBe('Non concerné')
    expect(wrapper.get('.snapshot-categories tbody').findAll('td').map((cell) => cell.text()))
      .toEqual(['2', '1', '1', '1', '2', '1'])
    expect(wrapper.get('.snapshot-status-col').text()).toContain('Commune hors champ, mais tous les seuils de la loi SRU sont atteints ou à moins de 10 % en dessous.')
    expect(wrapper.text()).not.toMatch(/sans inventaire|inventaire non disponible|statut et taux discordants/i)
    wrapper.unmount()
  })

  it('removes the cloud reading prose, caption and coordinate table', async () => {
    const wrapper = await render()
    const cloudText = wrapper.get('.snapshot-cloud').text()
    expect(cloudText).not.toContain('Survolez')
    expect(cloudText).not.toContain('Coordonnées et sources')
    expect(cloudText).not.toContain('L’axe horizontal')
    expect(wrapper.find('.snapshot-cloud details').exists()).toBe(false)
    expect(cloudText).not.toContain('Compte SRU')
    expect(cloudText).not.toContain('Repli RPLS')
    wrapper.unmount()
  })

  it('draws uniform circles coloured by status, with a single objective name in the shared legend', async () => {
    const wrapper = await render()
    const points = wrapper.findAll('.snapshot-cloud-points circle')
    expect(points).toHaveLength(9)
    expect(points.every((point) => point.attributes('r') === '4')).toBe(true)
    expect(wrapper.get('.snapshot-cloud-points .is-met').attributes('fill')).toBe('var(--paper)')
    expect(wrapper.get('.snapshot-cloud-points .is-deficit').attributes('fill')).toBe('var(--hlm-status-deficit)')
    expect(wrapper.find('.snapshot-cloud .cahier-figure-legend-icon').exists()).toBe(true)
    expect(wrapper.find('.snapshot-cloud-points path').exists()).toBe(false)
    expect(wrapper.find('.snapshot-cloud .cahier-figure-legend-mark--dash').exists()).toBe(true)
    expect(wrapper.find('.snapshot-cloud .cahier-figure-legend').text()).toContain('Objectif 20,0 %')
    expect(wrapper.find('.snapshot-cloud .cahier-figure-legend').text()).not.toContain('de Saint-Malo')
    expect(wrapper.find('.snapshot-cloud .cahier-figure-legend-mark--square').exists()).toBe(false)
    wrapper.unmount()
  })

  it('anchors the real shared tooltip to the inspected point, clamps it and lets points stay reachable', async () => {
    const wrapper = await render()
    const svg = wrapper.get('.snapshot-cloud-svg')
    expect(wrapper.get('.snapshot-cloud-scroll[role="region"]').element.contains(svg.element)).toBe(true)
    await svg.trigger('focus')
    const tooltip = wrapper.get('[role="tooltip"]')
    expect(tooltip.text()).toContain('Saint-Malo')
    expect(tooltip.attributes('style')).toContain('--cahier-figure-tooltip-anchor-x')
    expect(tooltip.attributes('style')).toContain('pointer-events: none')
    expect(tooltip.classes()).toContain('cahier-figure-tooltip--chart')
    await svg.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.get('[role="tooltip"]').text()).toContain('Rennes')
    await svg.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('does not invent an equality diagonal and keeps the objective off the actual base without a legal rate', async () => {
    const wrapper = await render()
    const lines = wrapper.findAll('.snapshot-objectives line')
    expect(lines).toHaveLength(2)
    expect(lines[0]!.attributes('x1')).toBe(lines[0]!.attributes('x2'))
    expect(lines[1]!.attributes('y1')).toBe(lines[1]!.attributes('y2'))
    wrapper.unmount()

    const lecousse = snapshotCommune({
      code: '35150', name: 'Lécousse', inventory: null, legalRate: null, target: 20, rpls: 122,
      x: 7.84, y: 7.76, compliance: 'unknown_inventory_missing', entry: 'new_2026',
    })
    const lecousseWrapper = await render({ focal: lecousse, group: [lecousse] })
    const lecousseLines = lecousseWrapper.findAll('.snapshot-objectives line')
    expect(lecousseLines).toHaveLength(1)
    expect(lecousseLines[0]!.attributes('y1')).toBe(lecousseLines[0]!.attributes('y2'))
    lecousseWrapper.unmount()
  })

  it('keeps a partial-EPCI caveat and the focused-only cloud when no comparison is selected', async () => {
    const ferel = snapshotCommune({
      code: '56058', name: 'Férel', inventory: null, legalRate: null, target: null, scope: false,
      deficit: null, carence: null, exempt: null, near: true, rpls: 31, x: 2.04, y: 1.73,
      compliance: 'not_in_scope', entry: 'not_in_scope', epciPartial: true,
    })
    const partial = await render({ focal: ferel, group: [ferel], partialEpci: true })
    expect(partial.get('.snapshot-cloud-note').text()).toContain('Périmètre breton seulement')
    expect(partial.text()).not.toMatch(/effectif\s+\d+/u)
    partial.unmount()

    const none = await render({ comparisonNone: true, group: [] })
    expect(none.find('.snapshot-track--reference').exists()).toBe(false)
    expect(none.find('.snapshot-categories').exists()).toBe(false)
    expect(none.findAll('.snapshot-cloud-points circle')).toHaveLength(1)
    expect(none.get('.snapshot-cloud > figcaption').text()).toBe('Le parc social dans la commune')
    expect(none.get('.snapshot-copy').text()).not.toContain('« Proches »')
    none.unmount()
  })

  it('keeps the mixed-source caveat in the prose, not under the comparison label', async () => {
    const wrapper = await render()
    expect(wrapper.get('.snapshot-copy .argument-copy').text()).toContain('Lorsque le groupe comparé mêle des taux SRU publiés et des parts RPLS')
    expect(wrapper.get('.snapshot-bars').text()).not.toContain('Mixte SRU / RPLS')
    expect(wrapper.find('.snapshot-bars .cahier-evidence-source').exists()).toBe(false)
    wrapper.unmount()
  })

  it('states a focal outside the custom group once, not under both metrics', async () => {
    const wrapper = await render({
      group: SNAPSHOT_GROUP.filter((commune) => commune.code !== '35288'),
      comparisonLabel: 'groupe personnalisé',
    })
    const notes = wrapper.findAll('.snapshot-status-col .cahier-evidence-source')
      .filter((note) => note.text().includes('hors du groupe'))
    expect(notes).toHaveLength(1)
    expect(wrapper.find('.snapshot-bars').text()).not.toContain('hors du groupe')
    expect(wrapper.findAll('.cahier-rank')).toHaveLength(0)
    wrapper.unmount()
  })
})

describe('cloud point geometry (#1039 v3)', () => {
  const points = [{ x: 10, y: 10 }, { x: 100, y: 50 }, { x: 190, y: 90 }]

  it('selects the nearest point inside the touch tolerance only', () => {
    expect(nearestCloudPoint(points, 14, 12, 10)).toEqual(points[0])
    expect(nearestCloudPoint(points, 150, 12, 10)).toBeNull()
  })

  it('clamps the tooltip horizontally and flips it vertically near the edges', () => {
    const left = cloudTooltipAnchor({ x: 0, y: 50 }, { width: 760, height: 340 }, 760)
    const right = cloudTooltipAnchor({ x: 760, y: 250 }, { width: 760, height: 340 }, 760)
    expect(parseFloat(left.x)).toBeGreaterThan(0)
    expect(parseFloat(right.x)).toBeLessThan(100)
    expect(left.above).toBe(false)
    expect(right.above).toBe(true)
    expect(right.y).toContain('- 10px')
    expect(cloudTooltipAnchor({ x: 40, y: 40 }, { width: 760, height: 340 }, 0).x).toBe('50.000%')
    const scrolled = cloudTooltipAnchor({ x: 440, y: 100 }, { width: 440, height: 300 }, 300, 140)
    expect(parseFloat(scrolled.x) * 4.4).toBeCloseTo(318, 2)
  })
})
