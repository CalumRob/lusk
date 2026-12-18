/**
 * Le rendu de l'Anneau (#1575) : le dessin partagé `CahierDonutChart` porte
 * 1 à 3 bandes concentriques ou un anneau par tracé côte à côte ; l'infobulle
 * donne la valeur et la part du tour complet ; une part absente est nommée
 * jamais dimensionnée ; un anneau qui ne peut pas être dessiné est dit avec sa
 * raison ; la toile sélectionne les parts par clic / clavier et ne propose
 * « 100 % » que sur une unité en pourcentage.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { composeFigure } from '../cahier/figure/grammar'
import { figurePourPrereglage } from '../cahier/figure/prereglages'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import type { CahierFigureSpec } from '../cahier/figure/types'
import type { FigureAnneauPart, FigureAnneauRing, FigureAnneauSpec } from '../cahier/figure/anneau/types'
import AnneauCanvas from '../cahier/figure/anneau/AnneauCanvas.vue'
import CahierAnneauChart from '../cahier/figure/anneau/CahierAnneauChart.vue'
import CahierDonutChart from '../cahier/figure/marks/CahierDonutChart.vue'
import type { CahierDonutReading, CahierDonutRing } from '../cahier/figure/marks/cahierDonut'

const cellA = { resource: 'part_a', coordinates: { mode: 'a' } }
const cellB = { resource: 'part_b', coordinates: { mode: 'b' } }
const cellC = { resource: 'part_c', coordinates: { mode: 'c' } }
const cellTotal = { resource: 'total', coordinates: {} }

const discovery = [
  {
    resource_id: 'part_a', label: 'Produit A', unit: '%', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'a', label: 'A', unit: '%' }] }], default_point: { mode: 'a' } },
  },
  {
    resource_id: 'part_b', label: 'Produit B', unit: '%', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'b', label: 'B', unit: '%' }] }], default_point: { mode: 'b' } },
  },
  {
    resource_id: 'part_c', label: 'Âge moyen', unit: 'ans', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'c', label: 'C', unit: 'ans' }] }], default_point: { mode: 'c' } },
  },
  {
    resource_id: 'total', label: 'Total du parc', unit: '%', allowed_levels: ['commune', 'departement', 'region'],
    cellule: { coordinates: [], default_point: {} },
  },
] as unknown as FigureDiscoveryResource[]

function cohorte(
  cell: { resource: string; coordinates: Record<string, string> },
  level: string,
  rows: Array<[string, number | null]>,
): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`,
    cell,
    level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territoire, value]) => ({
      territory: territoire,
      type: level,
      nom: territoire,
      value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 'src', name: 'Source de test', vintageId: '2026-v1' }],
    })),
  } as unknown as AdmittedCohort
}

const cohorts: AdmittedCohort[] = [
  cohorte(cellA, 'commune', [['22001', 50], ['22002', 30]]),
  cohorte(cellA, 'departement', [['22', 40]]),
  cohorte(cellA, 'region', [['53', 60]]),
  cohorte(cellB, 'commune', [['22001', 50], ['22002', 70]]),
  cohorte(cellB, 'departement', [['22', 60]]),
  cohorte(cellB, 'region', [['53', 40]]),
  cohorte(cellC, 'commune', [['22001', 10]]),
  cohorte(cellTotal, 'commune', [['22001', 200]]),
]

const cahier: Territoire = atelierReferenceFixture.find((t) => t.territoire === '22001')!

function part(
  cell: FigureAnneauPart['cell'],
  territory: FigureAnneauPart['territory'] = { kind: 'cahier' },
  extra: Partial<FigureAnneauPart> = {},
): FigureAnneauPart {
  return { cell, territory, ...extra }
}

function ring(
  id: string,
  parts: FigureAnneauPart[],
  tourComplet: FigureAnneauRing['tourComplet'] = { kind: 'somme' },
  label?: string,
): FigureAnneauRing {
  return { id, ...(label ? { label } : {}), parts, tourComplet }
}

function specAnneau(anneau: Partial<FigureAnneauSpec> = {}, overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('anneau', 'commune')!,
    anneau: { rings: [], disposition: 'concentriques', echelle: 'chacun-le-sien', tri: 'manuel', ...anneau },
    ...overrides,
  }
}

function composer(spec: CahierFigureSpec) {
  return composeFigure({
    spec,
    reference: atelierReferenceFixture,
    cohorts,
    discovery,
    cahierTerritory: cahier,
  })
}

function monterAnneau(spec: CahierFigureSpec) {
  const modele = composer(spec).anneau!
  const w = mount(CahierAnneauChart, { props: { anneau: modele, title: 'Figure' } })
  return { w, modele }
}

function monterToile(spec: CahierFigureSpec, options: { withModel?: boolean } = {}) {
  const modele = composer(spec).anneau!
  const w = mount(AnneauCanvas, {
    props: {
      spec: spec.anneau!,
      modele: options.withModel === false ? null : modele,
      reference: atelierReferenceFixture,
      cahier,
      discovery,
      cible: { kind: 'anneau', anneauId: spec.anneau!.rings[0]?.id ?? 'r1' },
    },
  })
  return { w, modele }
}

describe('CahierDonutChart — géométrie et lectures partagées (#1575)', () => {
  const rings: CahierDonutRing[] = [
    { key: 'r1', label: 'Anneau 1', total: 100, segments: [{ key: 'a', label: 'A', value: 50, color: 'red' }, { key: 'b', label: 'B', value: 50, color: 'blue' }] },
    { key: 'r2', label: 'Anneau 2', total: 100, segments: [{ key: 'a', label: 'A', value: 25, color: 'red' }] },
  ]
  const describe = (key: string): CahierDonutReading | null => key === 'a' ? { title: 'A', rows: [{ label: 'Part', value: '25 %' }] } : null

  it('1 à 3 anneaux concentriques : une seule zone, des bandes de rayons distincts', () => {
    for (const count of [1, 2, 3]) {
      const choisis: CahierDonutRing[] = Array.from({ length: count }, (_, index) => ({
        key: `r${index + 1}`,
        label: `Anneau ${index + 1}`,
        total: 100,
        segments: [{ key: `a${index}`, label: 'A', value: 50, color: 'red' }],
      }))
      const w = mount(CahierDonutChart, {
        props: { title: 'Titre', rings: choisis, describe, disposition: 'concentriques' },
      })
      expect(w.findAll('[data-donut-zone]')).toHaveLength(1)
      const arcs = w.findAll('[data-donut-arc]')
      expect(arcs).toHaveLength(count)
      expect(new Set(arcs.map((arc) => arc.attributes('d'))).size).toBe(count)
    }
  })

  it('côte à côte : un tracé par anneau, sans plafond à 3', () => {
    const quatre: CahierDonutRing[] = Array.from({ length: 4 }, (_, index) => ({
      key: `r${index + 1}`,
      label: `Anneau ${index + 1}`,
      total: 100,
      segments: [{ key: `a${index}`, label: 'A', value: 50, color: 'red' }],
    }))
    const w = mount(CahierDonutChart, {
      props: { title: 'Titre', rings: quatre, describe, disposition: 'cote-a-cote' },
    })
    expect(w.find('figure').attributes('data-disposition')).toBe('cote-a-cote')
    expect(w.findAll('[data-donut-zone]')).toHaveLength(4)
    expect(w.findAll('[data-donut-arc]')).toHaveLength(4)
  })

  it('infobulle : décrit la part survolée / focusée par sa clé partagée', async () => {
    const w = mount(CahierDonutChart, {
      props: { title: 'Titre', rings, describe, disposition: 'concentriques' },
    })
    const arc = w.find('[data-donut-arc="a"]')
    expect(arc.exists()).toBe(true)
    await arc.trigger('focus')
    expect(w.find('[role="tooltip"]').exists()).toBe(true)
    expect(w.find('[role="tooltip"]').text()).toContain('A')
    expect(w.find('[role="tooltip"]').text()).toContain('25 %')
  })

  it('sélection : clic et clavier émettent la clé de l’arc', async () => {
    const w = mount(CahierDonutChart, {
      props: { title: 'Titre', rings, describe, selectable: true, selectedKeys: ['b'] },
    })
    expect(w.find('[data-donut-arc="b"]').classes()).toContain('is-selected')
    await w.find('[data-donut-arc="a"]').trigger('click')
    expect(w.emitted('selectSegment')?.[0]).toEqual(['a', { ctrl: false, shift: false }])
    await w.find('[data-donut-arc="a"]').trigger('keydown', { key: ' ' })
    expect(w.emitted('toucheSegment')?.[0]).toEqual(['a', ' ', { shift: false }])
  })
})

describe('CahierAnneauChart — modèle composé rendu et états honnêtes (#1575)', () => {
  it('concentriques : un seul tracé, des arcs par part et des bandes distinctes', () => {
    const { w } = monterAnneau(specAnneau({
      rings: [
        ring('r1', [part(cellA), part(cellB)]),
        ring('r2', [part(cellA), part(cellB)]),
      ],
    }))
    expect(w.find('.cahier-anneau').attributes('data-disposition')).toBe('concentriques')
    expect(w.findAll('[data-donut-zone]')).toHaveLength(1)
    expect(w.findAll('[data-donut-arc]')).toHaveLength(4)
    const arcs = w.findAll('[data-donut-arc]')
    const parAnneau = new Map<string, Set<string>>()
    for (const arc of arcs) {
      const ringId = arc.attributes('data-donut-ring')!
      if (!parAnneau.has(ringId)) parAnneau.set(ringId, new Set())
      parAnneau.get(ringId)!.add(arc.attributes('d')!)
    }
    expect(parAnneau.get('r1')!.size).toBe(2)
    expect(parAnneau.get('r2')!.size).toBe(2)
    expect([...parAnneau.get('r1')!].every((d) => !parAnneau.get('r2')!.has(d))).toBe(true)
  })

  it('côte à côte : quatre anneaux donnent quatre tracés', () => {
    const { w } = monterAnneau(specAnneau({
      disposition: 'cote-a-cote',
      rings: [
        ring('r1', [part(cellA)], { kind: 'somme' }, 'Commune'),
        ring('r2', [part(cellB)], { kind: 'somme' }, 'Département'),
        ring('r3', [part(cellA)], { kind: 'somme' }, 'Région'),
        ring('r4', [part(cellB)], { kind: 'somme' }, 'France'),
      ],
    }))
    expect(w.findAll('[data-donut-zone]')).toHaveLength(4)
    expect(w.findAll('[data-donut-arc]')).toHaveLength(4)
    expect(w.text()).toContain('Commune')
    expect(w.text()).toContain('France')
  })

  it('infobulle : valeur et part du tour complet, par anneau', async () => {
    const { w } = monterAnneau(specAnneau({
      rings: [
        ring('r1', [part(cellA), part(cellB)], { kind: 'somme' }, 'Commune'),
        ring('r2', [part(cellA, { kind: 'fixed', type: 'departement', id: '22' }, { alpha: 45 })], { kind: 'somme' }, 'Département'),
      ],
    }))
    const arc = w.find('[data-donut-arc]')
    expect(arc.exists()).toBe(true)
    await arc.trigger('focus')
    const tooltip = w.find('[role="tooltip"]')
    expect(tooltip.exists()).toBe(true)
    expect(tooltip.text()).toContain('50 %')
    expect(tooltip.text()).toContain('Commune')
    expect(tooltip.text()).toContain('Département')
  })

  it('part absente contre un tour fixe : les parts connues sont dessinées, l’absente nommée', async () => {
    const { w } = monterAnneau(specAnneau({
      rings: [ring('r1', [
        part(cellA),
        part(cellB, { kind: 'fixed', type: 'commune', id: '29001' }),
      ], { kind: 'nombre', valeur: 200 })],
    }))
    expect(w.findAll('[data-donut-arc]')).toHaveLength(1)
    expect(w.text()).toContain('Produit B')
    expect(w.findAll('.cahier-anneau__notes')).toHaveLength(1)
    await w.find('[data-donut-arc]').trigger('focus')
    const tooltip = w.find('[role="tooltip"]')
    expect(tooltip.text()).toContain('Produit B')
    expect(tooltip.text()).toContain('Reste (dont parts sans valeur)')
  })

  it('dépassement et total indisponible : raison lisible, aucun arc de l’anneau fautif', () => {
    const depasse = monterAnneau(specAnneau({
      rings: [
        ring('r1', [part(cellA), part(cellB)], { kind: 'nombre', valeur: 80 }),
        ring('r2', [part(cellA)], { kind: 'somme' }),
      ],
    }))
    expect(depasse.w.findAll('[data-donut-arc]')).toHaveLength(1)
    expect(depasse.w.text()).toContain('dépasse le total')

    const totalManquant = monterAnneau(specAnneau({
      rings: [
        ring('r1', [part(cellA)], {
          kind: 'cellule', cell: cellTotal, territory: { kind: 'fixed', type: 'commune', id: '29001' },
        }),
        ring('r2', [part(cellA)], { kind: 'somme' }),
      ],
    }))
    expect(totalManquant.w.findAll('[data-donut-arc]')).toHaveLength(1)
    expect(totalManquant.w.text()).toContain('Total indisponible')
    expect(totalManquant.w.text()).toContain('Total du parc')
  })
})

describe('AnneauCanvas — disposition, unité par anneau et sélection (#1575)', () => {
  it('passe côte à côte au-delà de trois anneaux concentriques', async () => {
    const spec = specAnneau({
      rings: [
        ring('r1', [part(cellA)]),
        ring('r2', [part(cellB)]),
        ring('r3', [part(cellA)]),
        ring('r4', [part(cellB)]),
      ],
    })
    const { w } = monterToile(spec, { withModel: false })
    const bascule = w.find('[data-basculer-cote-a-cote]')
    expect(bascule.exists()).toBe(true)
    await bascule.trigger('click')
    const update = w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
    expect(update.disposition).toBe('cote-a-cote')
  })

  it('ne propose « 100 % » que sur un anneau d’unité en pourcentage', () => {
    const spec = specAnneau({
      rings: [
        ring('r1', [part(cellA)], { kind: 'somme' }, 'Pourcentage'),
        ring('r2', [part(cellC)], { kind: 'somme' }, 'Âge'),
      ],
    })
    const { w } = monterToile(spec, { withModel: false })
    expect(w.find('[data-anneau="r1"] [data-tour-anneau="pour-cent"]').exists()).toBe(true)
    expect(w.find('[data-anneau="r2"] [data-tour-anneau="pour-cent"]').exists()).toBe(false)
  })

  it('sélectionne une part au clic : la sélection de clé est émise et l’anneau devient la cible', async () => {
    const spec = specAnneau({
      rings: [
        ring('r1', [part(cellA), part(cellB)]),
        ring('r2', [part(cellA, { kind: 'fixed', type: 'departement', id: '22' })]),
      ],
    })
    const { w } = monterToile(spec)
    const arc = w.find('[data-donut-arc]')
    expect(arc.exists()).toBe(true)
    await arc.trigger('click')
    const selection = w.emitted('selection')?.at(-1)?.[0] as string[] | undefined
    expect(selection).toBeTruthy()
    expect(selection!.length).toBe(1)
    expect(selection![0]).toContain('r1::0')
    expect(w.emitted('ciblerAnneau')?.[0]).toEqual(['r1'])
  })
})
