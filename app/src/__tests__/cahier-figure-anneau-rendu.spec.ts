import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * Le rendu de l'Anneau (#1575, groupes #1581) : le dessin partagé
 * `CahierDonutChart` porte des groupes côte à côte (1 à 3 anneaux concentriques
 * par groupe), sans légende interne ni nom de groupe dessiné (le nom est un
 * texte du document de la Figure, #1600) ; l'infobulle donne la valeur et la
 * part du cercle complet ; une part absente est nommée jamais dimensionnée ; la
 * géométrie du pointeur lit la boîte du `<svg>` avec une tolérance radiale ; la
 * toile sélectionne les parts et pilote le cercle complet (dont le total d'un
 * indicateur).
 */
import { describe, expect, it } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import DocumentEditor from '@/atelier/DocumentEditor.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { composeFigure } from '../cahier/figure/grammar'
import { figurePourPrereglage } from '../cahier/figure/prereglages'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import type { CahierFigureSpec } from '../cahier/figure/types'
import type {
  FigureAnneauGroupe, FigureAnneauPart, FigureAnneauRing, FigureAnneauSpec,
} from '../cahier/figure/anneau/types'
import { normaliserPartieAnneau } from '../cahier/figure/anneau/persistance'
import { definirTourComplet } from '../cahier/figure/anneau/brouillon'
import AnneauCanvas from '../cahier/figure/anneau/AnneauCanvas.vue'
import CahierAnneauChart from '../cahier/figure/anneau/CahierAnneauChart.vue'
import CahierDonutChart from '../cahier/figure/marks/CahierDonutChart.vue'
import {
  CAHIER_DONUT_DIAMETERS, CAHIER_DONUT_ECHELLE_FIGURE,
  type CahierDonutGroupe, type CahierDonutReading, type CahierDonutRing,
} from '../cahier/figure/marks/cahierDonut'
import { CAHIER_SCATTER_HEIGHTS, hauteurDessinFigurePx } from '../cahier/figure/marks/cahierScatterGeometry'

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
  cohorte(cellTotal, 'commune', [['22001', 200], ['22002', 100]]),
  cohorte(cellTotal, 'departement', [['22', 150]]),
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

function groupe(
  rings: FigureAnneauRing[],
  id?: string,
  libelle?: string,
): FigureAnneauGroupe {
  return { ...(id ? { id } : {}), ...(libelle ? { libelle } : {}), rings }
}

function specAnneau(anneau: Partial<FigureAnneauSpec> = {}, overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('anneau', 'commune')!,
    anneau: { groupes: [], echelle: 'chacun-le-sien', tri: 'manuel', ...anneau },
    ...overrides,
  }
}

function composer(spec: CahierFigureSpec) {
  return composeFigure({
    spec: resoudreSpecFigure(spec, LISTE_CONDITIONS_VIDE),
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

function monterToile(spec: CahierFigureSpec, options: { withModel?: boolean; celluleCourante?: FigureAnneauPart['cell'] | null; attach?: boolean; figure?: Record<string, unknown> } = {}) {
  const modele = composer(spec).anneau!
  const w = mount(AnneauCanvas, {
    ...(options.attach ? { attachTo: document.body } : {}),
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      spec: spec.anneau!,
      modele: options.withModel === false ? null : modele,
      reference: atelierReferenceFixture,
      cahier,
      discovery,
      cible: { kind: 'anneau', anneauId: spec.anneau!.groupes[0]?.rings[0]?.id ?? 'r1' },
      celluleCourante: options.celluleCourante ?? null,
      ...options.figure,
    },
  })
  return { w, modele }
}

describe('CahierDonutChart — géométrie, groupes et lectures partagées (#1575, #1581)', () => {
  const rings: CahierDonutRing[] = [
    { key: 'r1', label: 'Anneau 1', total: 100, segments: [{ key: 'a', label: 'A', value: 50, color: 'red' }, { key: 'b', label: 'B', value: 50, color: 'blue' }] },
    { key: 'r2', label: 'Anneau 2', total: 100, segments: [{ key: 'a', label: 'A', value: 25, color: 'red' }] },
  ]
  const groupes = (liste: readonly CahierDonutRing[][]): CahierDonutGroupe[] =>
    liste.map((anneaux, index) => ({ key: `g${index + 1}`, rings: anneaux }))
  const describe = (key: string): CahierDonutReading | null => key === 'a' ? { title: 'A', rows: [{ label: 'Part', value: '25 %' }] } : null

  it('1 à 3 anneaux concentriques dans un groupe : une seule zone, des bandes de rayons distincts', () => {
    for (const count of [1, 2, 3]) {
      const choisis: CahierDonutRing[] = Array.from({ length: count }, (_, index) => ({
        key: `r${index + 1}`,
        label: `Anneau ${index + 1}`,
        total: 100,
        segments: [{ key: `a${index}`, label: 'A', value: 50, color: 'red' }],
      }))
      const w = mount(CahierDonutChart, {
        props: { title: 'Titre', groupes: groupes([choisis]), describe },
      })
      expect(w.findAll('[data-donut-zone]')).toHaveLength(1)
      const arcs = w.findAll('[data-donut-arc]')
      expect(arcs).toHaveLength(count)
      expect(new Set(arcs.map((arc) => arc.attributes('d'))).size).toBe(count)
    }
  })

  it('plusieurs groupes : un tracé par groupe côte à côte, aucun nom de groupe dessiné (#1600)', () => {
    const quatre = Array.from({ length: 4 }, (_, index) => ({
      key: `r${index + 1}`,
      label: `Anneau ${index + 1}`,
      total: 100,
      segments: [{ key: `a${index}`, label: 'A', value: 50, color: 'red' }],
    }))
    const w = mount(CahierDonutChart, {
      props: { title: 'Titre', groupes: groupes([[quatre[0]!], [quatre[1]!], [quatre[2]!], [quatre[3]!]]), describe },
    })
    expect(w.findAll('[data-donut-zone]')).toHaveLength(4)
    expect(w.findAll('[data-donut-arc]')).toHaveLength(4)
    expect(w.find('[data-donut-groupe-nom]').exists()).toBe(false)
    expect(w.find('[data-edition-nom]').exists()).toBe(false)
    expect(w.findAll('p')).toHaveLength(0)
  })

  it('ne dessine aucune légende : la légende de la Figure reste la seule (#1581)', () => {
    const w = mount(CahierDonutChart, {
      props: { title: 'Titre', groupes: groupes([rings]), describe },
    })
    expect(w.findAll('.cahier-figure-legend')).toHaveLength(0)
    expect(w.text()).not.toContain('Parts')
    expect(w.text()).not.toContain('Anneaux')
  })

  it('infobulle : décrit la part survolée / focusée par sa clé partagée', async () => {
    const w = mount(CahierDonutChart, {
      props: { title: 'Titre', groupes: groupes([rings]), describe },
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
      props: { title: 'Titre', groupes: groupes([rings]), describe, selectable: true, selectedKeys: ['b'] },
    })
    expect(w.find('[data-donut-arc="b"]').classes()).toContain('is-selected')
    await w.find('[data-donut-arc="a"]').trigger('click')
    expect(w.emitted('selectSegment')?.[0]).toEqual(['a', { ctrl: false, shift: false }])
    await w.find('[data-donut-arc="a"]').trigger('keydown', { key: ' ' })
    expect(w.emitted('toucheSegment')?.[0]).toEqual(['a', ' ', { shift: false }])
  })
})

describe('CahierDonutChart — géométrie du pointeur : boîte du svg et tolérance radiale (#1581)', () => {
  const rings: CahierDonutRing[] = [
    { key: 'r1', label: 'Intérieur', total: 100, segments: [{ key: 'a', label: 'A', value: 100, color: 'red' }] },
    { key: 'r2', label: 'Extérieur', total: 100, segments: [{ key: 'b', label: 'B', value: 100, color: 'blue' }] },
  ]
  const describe = (key: string): CahierDonutReading | null => ({
    title: key === 'a' ? 'Part intérieure' : 'Part extérieure',
    rows: [],
  })
  /** Un rectangle DOM minimal pour happy-dom. */
  function rect(left: number, top: number, width: number, height: number): DOMRect {
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
  }
  /** Le point client d'un point viewBox (260 × 260) dans la boîte du svg. */
  function client(svg: DOMRect, x: number, y: number): { clientX: number; clientY: number } {
    return { clientX: svg.left + (x / 260) * svg.width, clientY: svg.top + (y / 260) * svg.height }
  }
  function monterAvecBoite(selectable = false) {
    const w = mount(CahierDonutChart, {
      props: {
        title: 'Titre',
        groupes: [{ key: 'g1', rings }],
        describe,
        selectable,
      },
    })
    // Conteneur large (600 px) et svg carré étroit (200 px) centré dedans : les
    // deux boîtes diffèrent, le pointeur doit se lire sur celle du svg.
    const svg = rect(200, 20, 200, 200)
    const plot = rect(0, 20, 600, 200)
    const svgEl = w.find('.cahier-donut__svg').element as Element
    const plotEl = w.find('.cahier-donut__plot').element as Element
    svgEl.getBoundingClientRect = () => svg
    plotEl.getBoundingClientRect = () => plot
    return { w, svg, plot }
  }

  it('dans un conteneur large avec un svg étroit centré, viser un arc atteint la bonne bande (pas de décalage)', async () => {
    const { w, svg } = monterAvecBoite()
    const hit = w.find('.cahier-donut__hit')
    // Angle 0 (midi) : bande extérieure [98, 124], rayon 110 → viewBox (130, 20).
    await hit.trigger('pointermove', client(svg, 130, 20))
    expect(w.find('[role="tooltip"]').exists()).toBe(true)
    expect(w.find('[role="tooltip"]').text()).toContain('Part extérieure')
    // Bande intérieure [58, 88], rayon 73 → viewBox (130, 57).
    await hit.trigger('pointermove', client(svg, 130, 57))
    expect(w.find('[role="tooltip"]').text()).toContain('Part intérieure')
  })

  it('clic sur le fond dans la même boîte : un arc émet sa sélection, le centre vide émet clicAilleurs', async () => {
    const { w, svg } = monterAvecBoite(true)
    const hit = w.find('.cahier-donut__hit')
    await hit.trigger('click', client(svg, 130, 20))
    expect(w.emitted('selectSegment')?.[0]).toEqual(['b', { ctrl: false, shift: false }])
    await hit.trigger('click', client(svg, 130, 130))
    expect(w.emitted('clicAilleurs')).toHaveLength(1)
  })

  it('tolérance radiale : l’écart entre deux bandes vise la plus proche, et traverser un vide ne ferme pas l’infobulle', async () => {
    const { w, svg } = monterAvecBoite()
    const hit = w.find('.cahier-donut__hit')
    // Écart entre [58, 88] et [98, 124] : r = 93 est à 5 des deux, r = 96 est à 2 de l'extérieure.
    await hit.trigger('pointermove', client(svg, 130, 130 - 96))
    expect(w.find('[role="tooltip"]').text()).toContain('Part extérieure')
    await hit.trigger('pointermove', client(svg, 130, 130 - 91))
    expect(w.find('[role="tooltip"]').text()).toContain('Part intérieure')
    // Le trou central ne correspond à aucune bande : l'infobulle reste stable.
    await hit.trigger('pointermove', client(svg, 130, 130))
    expect(w.find('[role="tooltip"]').exists()).toBe(true)
    expect(w.find('[role="tooltip"]').text()).toContain('Part intérieure')
    // Une vraie sortie la ferme.
    await hit.trigger('pointerleave')
    expect(w.find('[role="tooltip"]').exists()).toBe(false)
  })

  it('deux graphiques montés ensemble gardent leurs propres boîtes (aucun partage entre instances)', async () => {
    const w1 = mount(CahierDonutChart, {
      attachTo: document.body,
      props: { title: 'Titre 1', groupes: [{ key: 'g1', rings }], describe },
    })
    const w2 = mount(CahierDonutChart, {
      attachTo: document.body,
      props: { title: 'Titre 2', groupes: [{ key: 'g1', rings }], describe },
    })
    try {
      const svg1 = rect(0, 0, 260, 260)
      const svg2 = rect(600, 0, 260, 260)
      ;(w1.find('.cahier-donut__svg').element as Element).getBoundingClientRect = () => svg1
      ;(w2.find('.cahier-donut__svg').element as Element).getBoundingClientRect = () => svg2
      ;(w1.find('.cahier-donut__plot').element as Element).getBoundingClientRect = () => svg1
      ;(w2.find('.cahier-donut__plot').element as Element).getBoundingClientRect = () => svg2
      await w1.find('.cahier-donut__hit').trigger('pointermove', client(svg1, 130, 20))
      expect(w1.find('[role="tooltip"]').exists()).toBe(true)
      expect(w2.find('[role="tooltip"]').exists()).toBe(false)
      await w2.find('.cahier-donut__hit').trigger('pointermove', client(svg2, 130, 20))
      expect(w2.find('[role="tooltip"]').text()).toContain('Part extérieure')
      // La boîte du premier n'a pas été écrasée par le second montage.
      await w1.find('.cahier-donut__hit').trigger('pointermove', client(svg1, 130, 57))
      expect(w1.find('[role="tooltip"]').text()).toContain('Part intérieure')
    } finally {
      w1.unmount()
      w2.unmount()
      document.body.innerHTML = ''
    }
  })
})

describe('CahierAnneauChart — modèle composé rendu et états honnêtes (#1575, #1581)', () => {
  it('un groupe concentrique : un seul tracé, des arcs par part et des bandes distinctes', () => {
    const { w } = monterAnneau(specAnneau({
      groupes: [groupe([
        ring('r1', [part(cellA), part(cellB)]),
        ring('r2', [part(cellA), part(cellB)]),
      ])],
    }))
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
    // Le nom du groupe n'est plus dessiné par le graphique : c'est un texte du document (#1600).
    expect(w.find('[data-donut-groupe-nom]').exists()).toBe(false)
  })

  it('quatre groupes côte à côte donnent quatre tracés, sans nom dessiné', () => {
    const { w } = monterAnneau(specAnneau({
      groupes: [
        groupe([ring('r1', [part(cellA)], { kind: 'somme' }, 'Commune')], 'g1', 'Commune'),
        groupe([ring('r2', [part(cellB)], { kind: 'somme' }, 'Département')], 'g2', 'Département'),
        groupe([ring('r3', [part(cellA)], { kind: 'somme' }, 'Région')], 'g3', 'Région'),
        groupe([ring('r4', [part(cellB)], { kind: 'somme' }, 'France')], 'g4', 'France'),
      ],
    }))
    expect(w.findAll('[data-donut-zone]')).toHaveLength(4)
    expect(w.findAll('[data-donut-arc]')).toHaveLength(4)
    expect(w.find('[data-donut-groupe-nom]').exists()).toBe(false)
    expect(w.findAll('.cahier-figure-legend')).toHaveLength(0)
  })

  it('infobulle : valeur et part du cercle complet, par anneau (l’anneau garde son nom)', async () => {
    const { w } = monterAnneau(specAnneau({
      groupes: [groupe([
        ring('r1', [part(cellA), part(cellB)], { kind: 'somme' }, 'Commune'),
        ring('r2', [part(cellA, { kind: 'fixed', type: 'departement', id: '22' }, { alpha: 45 })], { kind: 'somme' }, 'Département'),
      ], 'g1', 'Mon groupe')],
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

  it('part absente contre un cercle fixe : les parts connues sont dessinées, l’absente nommée', async () => {
    const { w } = monterAnneau(specAnneau({
      groupes: [groupe([ring('r1', [
        part(cellA),
        part(cellB, { kind: 'fixed', type: 'commune', id: '29001' }),
      ], { kind: 'nombre', valeur: 200 })])],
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
      groupes: [groupe([
        ring('r1', [part(cellA), part(cellB)], { kind: 'nombre', valeur: 80 }),
        ring('r2', [part(cellA)], { kind: 'somme' }),
      ])],
    }))
    expect(depasse.w.findAll('[data-donut-arc]')).toHaveLength(1)
    expect(depasse.w.text()).toContain('dépasse le total')

    const totalManquant = monterAnneau(specAnneau({
      groupes: [groupe([
        ring('r1', [part(cellA)], {
          kind: 'cellule', cell: cellTotal, territory: { kind: 'fixed', type: 'commune', id: '29001' },
        }),
        ring('r2', [part(cellA)], { kind: 'somme' }),
      ])],
    }))
    expect(totalManquant.w.findAll('[data-donut-arc]')).toHaveLength(1)
    expect(totalManquant.w.text()).toContain('Total indisponible')
    expect(totalManquant.w.text()).toContain('Total du parc')
  })
})

describe('Anneau — la Hauteur de la Figure règle le diamètre des anneaux (#1595, #1598)', () => {
  const diametre = (w: VueWrapper) => (w.find('.cahier-donut').element as HTMLElement).style.getPropertyValue('--cahier-donut-max-size')
  const px = (valeur: string) => Number.parseFloat(valeur)
  const HAUTEURS = ['compact', 'normal', 'tall'] as const

  it('la carte des diamètres dérive chaque hauteur du multiplicateur unique sur la base des hauteurs partagée', () => {
    expect(Object.keys(CAHIER_DONUT_DIAMETERS).sort()).toEqual(['compact', 'normal', 'tall'])
    expect(CAHIER_DONUT_ECHELLE_FIGURE).toBeCloseTo(0.5, 10)
    for (const height of HAUTEURS) {
      expect(CAHIER_DONUT_DIAMETERS[height].endsWith('px')).toBe(true)
      expect(px(CAHIER_DONUT_DIAMETERS[height]))
        .toBeCloseTo(hauteurDessinFigurePx(height) * CAHIER_DONUT_ECHELLE_FIGURE, 1)
    }
    const normal = px(CAHIER_DONUT_DIAMETERS.normal)
    // 120 / 170 / 240 px : la Normale vaut 170 px, l'échelle a encore baissé (#1600).
    expect(px(CAHIER_DONUT_DIAMETERS.compact)).toBeCloseTo(120, 1)
    expect(normal).toBeCloseTo(170, 1)
    expect(px(CAHIER_DONUT_DIAMETERS.tall)).toBeCloseTo(240, 1)
    expect(px(CAHIER_DONUT_DIAMETERS.compact)).toBeLessThan(normal)
    expect(px(CAHIER_DONUT_DIAMETERS.tall)).toBeGreaterThan(normal)
    // Une seule échelle : le rapport de chaque hauteur à la Normale est exactement celui des hauteurs des figures.
    expect(px(CAHIER_DONUT_DIAMETERS.compact) / normal)
      .toBeCloseTo(CAHIER_SCATTER_HEIGHTS.compact / CAHIER_SCATTER_HEIGHTS.normal, 3)
    expect(px(CAHIER_DONUT_DIAMETERS.tall) / normal)
      .toBeCloseTo(CAHIER_SCATTER_HEIGHTS.tall / CAHIER_SCATTER_HEIGHTS.normal, 3)
  })

  it('CahierAnneauChart dérive le diamètre de la Hauteur : absente = Normale dérivée, size explicite l’emporte', () => {
    const spec = specAnneau({
      groupes: [groupe([ring('r1', [part(cellA), part(cellB)])])],
    })
    const modele = composer(spec).anneau!
    const defaut = mount(CahierAnneauChart, { props: { anneau: modele, title: 'Figure' } })
    expect(diametre(defaut)).toBe(CAHIER_DONUT_DIAMETERS.normal)
    expect(px(diametre(defaut))).toBeCloseTo(CAHIER_SCATTER_HEIGHTS.normal * CAHIER_DONUT_ECHELLE_FIGURE, 1)
    for (const height of HAUTEURS) {
      const w = mount(CahierAnneauChart, { props: { anneau: modele, title: 'Figure', height } })
      expect(diametre(w)).toBe(CAHIER_DONUT_DIAMETERS[height])
      expect(px(diametre(w))).toBeCloseTo(hauteurDessinFigurePx(height) * CAHIER_DONUT_ECHELLE_FIGURE, 1)
    }
    const explicite = mount(CahierAnneauChart, { props: { anneau: modele, title: 'Figure', size: '8rem' } })
    expect(diametre(explicite)).toBe('8rem')
  })

  it('Aperçu et Modifier : la Hauteur de la Figure change le diamètre dessiné (Compacte / Normale / Haute)', async () => {
    const spec = specAnneau({
      groupes: [groupe([ring('r1', [part(cellA), part(cellB)])])],
    })
    const documentPour = (height: 'compact' | 'normal' | 'tall') => ({
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec, id: 'f1', width: 'full', height },
        content: [
          { type: 'figureTitle', attrs: { auto: true } },
          { type: 'figureSubtitle', attrs: { auto: true } },
          { type: 'figureAxisX', attrs: { auto: true } },
          { type: 'figureAxisY', attrs: { auto: true } },
          { type: 'figureLegend', attrs: { auto: true } },
          { type: 'figureSource', attrs: { auto: true } },
        ],
      }],
    })
    for (const height of HAUTEURS) {
      const apercu = mount(DocumentRenderer, {
        props: {
          conditionsDuCahier: LISTE_CONDITIONS_VIDE,
          document: documentPour(height) as never,
          reference: atelierReferenceFixture,
          cohorts,
          discovery,
          territoire: cahier,
        },
      })
      try {
        expect(diametre(apercu)).toBe(CAHIER_DONUT_DIAMETERS[height])
        expect(px(diametre(apercu))).toBeCloseTo(hauteurDessinFigurePx(height) * CAHIER_DONUT_ECHELLE_FIGURE, 1)
      } finally {
        apercu.unmount()
      }

      const ctx = {
        reference: ref(atelierReferenceFixture),
        cohorts: ref(cohorts),
        discovery: ref(discovery),
        loading: ref(false),
        erreur: ref<string | null>(null),
        editable: ref(true),
      }
      const doc = ref(JSON.parse(JSON.stringify(documentPour(height))))
      const Harness = defineComponent({
        components: { DocumentEditor },
        setup() { return { doc } },
        template: '<DocumentEditor :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
      })
      const editeur = mount(Harness, {
        global: {
          provide: {
            cahierFigureContext: ctx,
            cahierTerritoire: ref(cahier),
          },
        },
      })
      try {
        for (let i = 0; i < 3; i++) await nextTick()
        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(diametre(editeur)).toBe(CAHIER_DONUT_DIAMETERS[height])
        expect(px(diametre(editeur))).toBeCloseTo(hauteurDessinFigurePx(height) * CAHIER_DONUT_ECHELLE_FIGURE, 1)
      } finally {
        editeur.unmount()
      }
    }
  })
})

describe('Anneau — Total d’un indicateur de bout en bout (#1581)', () => {
  it('choisir un total différent des parts : parts dessinées contre ce total, reste calculé ; le territoire du total change la lecture', () => {
    const base = specAnneau({
      groupes: [groupe([ring('r1', [part(cellA), part(cellB)], {
        kind: 'cellule', cell: cellTotal, territory: { kind: 'cahier' },
      })])],
    })
    const modele = composer(base).anneau!
    const r = modele.rings[0]!
    expect(r.drawn).toBe(true)
    expect(r.tourComplet).toBe(200)
    expect(r.parts.map((p) => p.share)).toEqual([25, 25])
    expect(r.remainder).toBeCloseTo(0.5, 9)

    // Changer le rattachement territorial du total : lu à son propre territoire.
    const autreTerritoire = definirTourComplet(
      base.anneau!,
      'r1',
      { kind: 'cellule', cell: cellTotal, territory: { kind: 'fixed', type: 'commune', id: '22002' } },
      discovery,
    )
    const modeleAutre = composer({ ...base, anneau: autreTerritoire }).anneau!
    const rAutre = modeleAutre.rings[0]!
    expect(rAutre.tourComplet).toBe(100)
    expect(rAutre.parts.map((p) => p.share)).toEqual([50, 50])
    expect(rAutre.remainder).toBeCloseTo(0, 9)

    // Persistance : le total choisi et son territoire survivent au rechargement.
    const recharge = normaliserPartieAnneau({ ...base, anneau: autreTerritoire }, discovery)
    expect(recharge.anneau!.groupes[0]!.rings[0]!.tourComplet).toEqual({
      kind: 'cellule', cell: cellTotal, territory: { kind: 'fixed', type: 'commune', id: '22002' },
    })
    const relu = composer(recharge).anneau!.rings[0]!
    expect(relu.tourComplet).toBe(100)
    expect(relu.parts.map((p) => p.share)).toEqual([50, 50])
  })

  it('depuis la toile : choisir « Total d’un indicateur », puis l’indicateur dans la liste, écrit le total et le rend', async () => {
    const spec = specAnneau({ groupes: [groupe([ring('r1', [part(cellA), part(cellB)])])] })
    const { w } = monterToile(spec, { withModel: false })
    expect(w.find('[data-tour-anneau="cellule"]').text()).toBe('Total d’un indicateur')
    await w.find('[data-tour-anneau="cellule"]').trigger('click')
    let update = w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
    expect(update.groupes[0]!.rings[0]!.tourComplet.kind).toBe('cellule')
    // La toile est pilotée par la spec : le parent renvoie la spec mise à jour.
    await w.setProps({ spec: update })
    // Le sélecteur d'indicateur du total est offert ; choisir « total » remplace la Cellule du total.
    const select = w.find('[data-tour-indicateur]')
    expect(select.exists()).toBe(true)
    await select.setValue('total')
    update = w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
    expect(update.groupes[0]!.rings[0]!.tourComplet).toEqual({
      kind: 'cellule', cell: cellTotal, territory: { kind: 'cahier' },
    })
    // Le modèle composé avec ce total donne bien les parts et le reste.
    const modele = composer({ ...spec, anneau: update }).anneau!
    expect(modele.rings[0]!.tourComplet).toBe(200)
    expect(modele.rings[0]!.parts.map((p) => p.share)).toEqual([25, 25])
    expect(modele.rings[0]!.remainder).toBeCloseTo(0.5, 9)
  })

  it('depuis la toile : « Utiliser l’indicateur choisi » emploie délibérément la sélection courante du catalogue', async () => {
    const spec = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)])])] })
    const { w } = monterToile(spec, { withModel: false, celluleCourante: cellTotal })
    await w.find('[data-tour-anneau="cellule"]').trigger('click')
    const apres = w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
    await w.setProps({ spec: apres })
    const utiliser = w.find('[data-utiliser-indicateur-choisi]')
    expect(utiliser.attributes('disabled')).toBeUndefined()
    await utiliser.trigger('click')
    const update = w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
    expect(update.groupes[0]!.rings[0]!.tourComplet).toEqual({
      kind: 'cellule', cell: cellTotal, territory: { kind: 'cahier' },
    })
  })

  it('depuis la toile : choisir le territoire du total par le menu partagé change la lecture', async () => {
    const spec = specAnneau({
      groupes: [groupe([ring('r1', [part(cellA), part(cellB)], {
        kind: 'cellule', cell: cellTotal, territory: { kind: 'cahier' },
      })])],
    })
    const { w } = monterToile(spec, { attach: true })
    try {
      const declencheur = w.find('[data-tour-territoire-declencheur]')
      expect(declencheur.text()).toBe('Territoire du Cahier')
      await declencheur.trigger('click')
      const menu = new DOMWrapper(document.body)
      await menu.find('.bouton-comparaison__champ').setValue('Commune B')
      await new Promise((resolve) => setTimeout(resolve, 250))
      const option = [...document.querySelectorAll('.bouton-comparaison__option:not([data-option-cahier])')]
        .find((o) => o.textContent?.includes('Commune B'))!
      await new DOMWrapper(option).trigger('click')
      await flushPromises()
      const update = w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
      expect(update.groupes[0]!.rings[0]!.tourComplet).toEqual({
        kind: 'cellule', cell: cellTotal, territory: { kind: 'fixed', type: 'commune', id: '22002' },
      })
      const modele = composer({ ...spec, anneau: update }).anneau!
      expect(modele.rings[0]!.tourComplet).toBe(100)
      expect(modele.rings[0]!.parts.map((p) => p.share)).toEqual([50, 50])
      expect(modele.rings[0]!.remainder).toBeCloseTo(0, 9)
    } finally {
      w.unmount()
      document.body.innerHTML = ''
    }
  })

  it('rechargement et rendu Aperçu / Modifier : le total d’un indicateur survit à la lecture et dessine le reste', async () => {
    const spec = specAnneau({
      groupes: [groupe([ring('r1', [part(cellA), part(cellB)], {
        kind: 'cellule', cell: cellTotal, territory: { kind: 'cahier' },
      })])],
    })
    const recharge = normaliserPartieAnneau(JSON.parse(JSON.stringify(spec)), discovery)
    expect(recharge.anneau!.groupes[0]!.rings[0]!.tourComplet).toEqual({
      kind: 'cellule', cell: cellTotal, territory: { kind: 'cahier' },
    })
    const documentFigure = {
      type: 'doc',
      content: [{
        type: 'figure',
        attrs: { spec: recharge, id: 'f1', width: 'full', height: 'normal' },
        content: [
          { type: 'figureTitle', attrs: { auto: true } },
          { type: 'figureSubtitle', attrs: { auto: true } },
          { type: 'figureAxisX', attrs: { auto: true } },
          { type: 'figureAxisY', attrs: { auto: true } },
          { type: 'figureLegend', attrs: { auto: true } },
          { type: 'figureSource', attrs: { auto: true } },
        ],
      }],
    }
    const apercu = mount(DocumentRenderer, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        document: documentFigure as never,
        reference: atelierReferenceFixture,
        cohorts,
        discovery,
        territoire: cahier,
      },
    })
    try {
      expect(apercu.find('.cahier-anneau').exists()).toBe(true)
      expect(apercu.findAll('[data-donut-arc]')).toHaveLength(2)
      expect(apercu.findAll('.cahier-donut__track')).toHaveLength(1)
      await apercu.find('[data-donut-arc]').trigger('focus')
      const tooltip = apercu.find('[role="tooltip"]')
      expect(tooltip.text()).toContain('25 %')
      expect(tooltip.text()).toContain('Reste')
    } finally {
      apercu.unmount()
    }

    // Modifier (FigureNodeView dans DocumentEditor) rend le même total rechargé.
    const ctx = {
      reference: ref(atelierReferenceFixture),
      cohorts: ref(cohorts),
      discovery: ref(discovery),
      loading: ref(false),
      erreur: ref<string | null>(null),
      editable: ref(true),
    }
    const doc = ref(JSON.parse(JSON.stringify(documentFigure)))
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { doc } },
      template: '<DocumentEditor :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
    })
    const editeur = mount(Harness, {
      global: {
        provide: {
          cahierFigureContext: ctx,
          cahierTerritoire: ref(cahier),
        },
      },
    })
    try {
      for (let i = 0; i < 3; i++) await nextTick()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(editeur.find('.cahier-anneau').exists()).toBe(true)
      expect(editeur.findAll('[data-donut-arc]')).toHaveLength(2)
      expect(editeur.findAll('.cahier-donut__track')).toHaveLength(1)
    } finally {
      editeur.unmount()
    }
  })
})

describe('AnneauCanvas — groupes, unité par anneau et sélection (#1575, #1581)', () => {
  it('figure réduite : seul le dessin est disposé à la taille réelle puis réduit (#1663 revue round 11)', () => {
    const spec = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)])], 'g1')] })
    const { w } = monterToile(spec, {
      figure: { largeurFigurePx: 1010, echelleFigure: 0.5, largeurFigureReduitePx: 505, hauteurFigureReduitePx: 170 },
    })
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('width: 1010px')
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('transform: scale(0.5)')
    expect(w.find('.canvas-figure').attributes('style')).toContain('width: 505px')
    expect(w.find('.canvas-figure').attributes('style')).toContain('height: 170px')
  })

  it('un groupe plein (3 anneaux) offre un nouveau groupe au lieu d’un quatrième anneau', () => {
    const spec = specAnneau({
      groupes: [groupe([
        ring('r1', [part(cellA)]),
        ring('r2', [part(cellB)]),
        ring('r3', [part(cellA)]),
      ], 'g1')],
    })
    const { w } = monterToile(spec, { withModel: false })
    expect(w.find('[data-ajouter-dans-groupe-anneau]').exists()).toBe(false)
    expect(w.find('[data-ajouter-nouveau-groupe]').exists()).toBe(true)
    expect(w.find('[data-groupe-plein]').text()).toContain('trois anneaux')
  })

  it('un groupe non plein expose « Ajouter dans le groupe » et cible le groupe', async () => {
    const spec = specAnneau({
      groupes: [groupe([ring('r1', [part(cellA)])], 'g1', 'Mon groupe')],
    })
    const { w } = monterToile(spec, { withModel: false })
    const bouton = w.find('[data-ajouter-dans-groupe-anneau]')
    expect(bouton.exists()).toBe(true)
    await bouton.trigger('click')
    expect(w.emitted('ciblerGroupe')?.[0]).toEqual(['g1'])
  })

  it('le champ « Nom du groupe » écrit la valeur transitoire du dialogue (portée au nœud au Valider)', async () => {
    const spec = specAnneau({
      groupes: [groupe([ring('r1', [part(cellA)])], 'g1')],
    })
    const { w } = monterToile(spec)
    const champ = w.find('[data-libelle-groupe-anneau]')
    expect(champ.exists()).toBe(true)
    await champ.setValue('Mon groupe')
    await champ.trigger('change')
    const update = w.emitted('update:spec')?.at(-1)?.[0] as FigureAnneauSpec
    expect(update.groupes[0]!.libelle).toBe('Mon groupe')
  })

  it('ne propose « 100 % » que sur un anneau d’unité en pourcentage', () => {
    const spec = specAnneau({
      groupes: [groupe([
        ring('r1', [part(cellA)], { kind: 'somme' }, 'Pourcentage'),
        ring('r2', [part(cellC)], { kind: 'somme' }, 'Âge'),
      ])],
    })
    const { w } = monterToile(spec, { withModel: false })
    expect(w.find('[data-anneau="r1"] [data-tour-anneau="pour-cent"]').exists()).toBe(true)
    expect(w.find('[data-anneau="r2"] [data-tour-anneau="pour-cent"]').exists()).toBe(false)
  })

  it('le libellé du cercle complet est « Cercle complet » (plus « Tour complet »)', () => {
    const spec = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)])])] })
    const { w } = monterToile(spec, { withModel: false })
    expect(w.find('.cercle-complet__legende').text()).toBe('Cercle complet')
    expect(w.text()).not.toContain('Tour complet')
  })

  it('la toile montée seule porte les classes partagées (le CSS voyage avec les primitives)', () => {
    const spec = specAnneau({ groupes: [groupe([ring('r1', [part(cellA)])])] })
    const { w } = monterToile(spec, { withModel: false })
    expect(w.find('.toile-canvas').exists()).toBe(true)
    expect(w.find('.toile-bouton').exists()).toBe(true)
    expect(w.find('.toile-champ').exists()).toBe(true)
    expect(w.find('.toile-panneau').exists()).toBe(true)
    expect(w.find('.toile-aide').exists()).toBe(true)
    w.unmount()
  })

  it('sélectionne une part au clic : la sélection de clé est émise et l’anneau devient la cible', async () => {
    const spec = specAnneau({
      groupes: [groupe([
        ring('r1', [part(cellA), part(cellB)]),
        ring('r2', [part(cellA, { kind: 'fixed', type: 'departement', id: '22' })]),
      ])],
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
