/**
 * Le dessin de la Courbe (#1471) et son rendu dans l'Aperçu : un trait par
 * portion continue, un marqueur par point disponible, un anneau pour un point
 * isolé, un trou jamais relié ; une série sans point reste une entrée de
 * légende « non disponible », et l'infobulle dit l'absence honnêtement.
 */
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { NodeSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'

import DocumentEditor from '@/atelier/DocumentEditor.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import { composeFigure } from '@/cahier/figure/grammar'
import { courbeVide } from '@/cahier/figure/courbe/brouillon'
import type {
  FigureCourbeModel, FigureCourbePointModel, FigureCourbeSerieModel,
} from '@/cahier/figure/courbe/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import CahierLineChart from '@/cahier/figure/marks/CahierLineChart.vue'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'
import { entreesLegendeCourbes } from '@/cahier/figure/courbe/modele'
import { displayedByDefault } from '@/cahier/figure/types'
import { atelierReferenceFixture } from './helpers/atelierFixtures'
import { domRect } from './helpers/domRect'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const HORIZONS = [
  { value: '5', label: '5 min', unit: 'minutes' },
  { value: '10', label: '10 min', unit: 'minutes' },
  { value: '15', label: '15 min', unit: 'minutes' },
  { value: '20', label: '20 min', unit: 'minutes' },
]

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'acces',
    label: 'Accès aux équipements',
    unit: '%',
    cellule: {
      coordinates: [{ name: 'horizon', values: HORIZONS }],
      default_point: { horizon: '15' },
    },
  },
]

function points(valeurs: Array<number | null>, unit = '%'): FigureCourbePointModel[] {
  return HORIZONS.map((horizon, index) => ({
    key: index.toString(),
    axisValue: horizon.value,
    axisLabel: horizon.label,
    value: valeurs[index] ?? null,
    reason: (valeurs[index] ?? null) === null ? 'Absence de donnée.' : null,
    unit,
  }))
}

function serieModele(
  id: string,
  name: string,
  valeurs: Array<number | null>,
  extra: Partial<FigureCourbeSerieModel> = {},
): FigureCourbeSerieModel {
  const modelPoints = points(valeurs)
  const disponibles = modelPoints
    .map((point, index) => (point.value === null ? -1 : index))
    .filter((index) => index >= 0)
  const segments: number[][] = []
  const isoles: number[] = []
  let courant: number[] = []
  modelPoints.forEach((point, index) => {
    if (point.value === null) {
      if (courant.length > 1) segments.push(courant)
      else if (courant.length === 1) isoles.push(courant[0]!)
      courant = []
      return
    }
    courant.push(index)
  })
  if (courant.length > 1) segments.push(courant)
  else if (courant.length === 1) isoles.push(courant[0]!)
  return {
    id, key: id, name, defaultName: name, categoryKey: id, cellLabel: name,
    territory: { id: '22001', type: 'commune', nom: 'Commune A' },
    color: '#111111', points: modelPoints, segments, isoles,
    missing: disponibles.length === 0, sourceIndex: 0, ...extra,
  }
}

function modele(series: FigureCourbeSerieModel[], extra: Partial<FigureCourbeModel> = {}): FigureCourbeModel {
  return {
    axe: 'horizon', axeLabel: 'Durée', axeUnit: 'minutes',
    axisValues: HORIZONS.map((h) => h.value), axisLabels: HORIZONS.map((h) => h.label),
    inclineLabels: false, repere: null, nameSource: 'cellule', points: false,
    sharedName: 'Accès', unit: '%', minimum: 0, maximum: 100, ticks: [0, 25, 50, 75, 100],
    series, legend: [], emptyText: null, toutesIndisponibles: false, ...extra,
  }
}

const monter = (courbe: FigureCourbeModel, props: Record<string, unknown> = {}) =>
  mount(CahierLineChart, { props: { courbe, ...props } })

describe('CahierLineChart — traits, points et absences (#1471)', () => {
  it('un trait par portion continue : le trou coupe la ligne, le point seul reste', () => {
    const w = monter(modele([serieModele('s1', 'Accès aux équipements', [10, null, 30, 40])]))
    const serie = w.find('[data-serie-id="s1"]')
    expect(serie.attributes('data-traits-count')).toBe('1')
    expect(serie.findAll('[data-trait]')).toHaveLength(1)
    // Points masqués par défaut : seul le point isolé reste visible (il
    // disparaîtrait sans marqueur, faute de segment).
    expect(serie.findAll('[data-point]')).toHaveLength(1)
    expect(serie.findAll('[data-point-isole]')).toHaveLength(1)
    expect(serie.find('[data-point][data-isole]').attributes('data-point-key')).toBe('s1|5')
    // Le trait ne contient que les points 15 et 20 min (index 2 et 3).
    const pointsTrait = serie.find('[data-trait]').attributes('points')!.split(' ')
    expect(pointsTrait).toHaveLength(2)
    // Les étiquettes de l'axe sont les libellés DÉCLARÉS.
    expect(w.findAll('.cahier-courbe__valeur').map((label) => label.text()))
      .toEqual(['5 min', '10 min', '15 min', '20 min'])
  })

  it('le réglage display.points affiche tous les marqueurs, et un point isolé reste seul marqué quand il est éteint', () => {
    const eteint = monter(modele([serieModele('s1', 'Accès', [10, 20, 30, 40])]))
    expect(eteint.findAll('[data-point]')).toHaveLength(0)
    expect(eteint.find('[data-serie-id="s1"]').findAll('[data-trait]')).toHaveLength(1)

    const allume = monter(modele([serieModele('s1', 'Accès', [10, 20, 30, 40])], { points: true }))
    expect(allume.findAll('[data-point]')).toHaveLength(4)
    expect(allume.findAll('[data-point-isole]')).toHaveLength(0)
  })

  it('la zone tracée va du premier au dernier point, sans marge intérieure ajoutée', () => {
    const w = monter(modele([serieModele('s1', 'Accès', [10, 20, 30, 40])], { points: true }))
    // 640 par défaut ; marges partagées 64 à gauche, 26 à droite.
    const points = w.find('[data-trait]').attributes('points')!.split(' ')
    expect(points[0]!.split(',')[0]).toBe('64')
    expect(points.at(-1)!.split(',')[0]).toBe('614')
    expect(w.findAll('[data-grille-x]')).toHaveLength(4)
    expect(w.find('[data-grille-x]').attributes('x1')).toBe('64')
    expect(w.findAll('[data-grille-x]').at(-1)!.attributes('x1')).toBe('614')
  })

  it('une série sans point ne dessine aucun trait et la Figure dit l’absence honnête', () => {
    const vide = serieModele('s2', 'Accès à vélo', [null, null, null, null])
    const w = monter(modele([vide], { toutesIndisponibles: true, emptyText: 'Données non disponibles pour ce territoire.' }))
    expect(w.find('[data-serie-id="s2"]').exists()).toBe(false)
    expect(w.find('.cahier-courbe__vide').text()).toBe('Données non disponibles pour ce territoire.')
    // Une Figure réellement sans série reste honnête aussi.
    const aucune = monter(modele([], { emptyText: 'Aucune série : ajoutez un indicateur.' }))
    expect(aucune.find('.cahier-courbe__vide').text()).toBe('Aucune série : ajoutez un indicateur.')
  })

  it('l’infobulle d’un point porte la série, la coordonnée et la valeur avec son unité', async () => {
    const w = monter(modele([serieModele('s1', 'Accès aux équipements', [10, 20, 30, 40])]))
    await w.find('[data-zone-point="s1|15"]').trigger('pointerenter', { pointerType: 'mouse' })
    const tooltip = w.find('.cahier-figure-tooltip')
    expect(tooltip.text()).toContain('Accès aux équipements')
    expect(tooltip.text()).toContain('15 min')
    expect(tooltip.text()).toContain('30 %')
  })

  it('l’infobulle d’une série renommée porte exactement son nom écrit, sans préfixe ni suffixe (#1488)', async () => {
    const w = monter(modele([
      serieModele('s1', 'Mon nom', [10, 20, 30, 40], { customLabel: true }),
    ]))
    await w.find('[data-zone-point="s1|15"]').trigger('pointerenter', { pointerType: 'mouse' })
    const tooltip = w.find('.cahier-figure-tooltip')
    expect(tooltip.find('strong').text()).toBe('Mon nom')
    expect(tooltip.text()).not.toContain('Mon nom ·')
    expect(tooltip.text()).not.toContain('Accès aux équipements')
  })

  it('sélectionner une série génératrice teinte toutes ses lignes générées, pas les autres (#1488)', () => {
    const w = monter(modele([
      serieModele('s1::22001', 'Membre A', [10, 20, 30, 40], { generatedBy: 's1' }),
      serieModele('s1::22002', 'Membre B', [20, 30, 40, 50], { generatedBy: 's1' }),
      serieModele('s2', 'Autre', [5, 10, 15, 20]),
    ]), { interactive: true, selectedSeries: ['s1'] })
    const membres = w.findAll('[data-serie-id^="s1::"]')
    expect(membres).toHaveLength(2)
    expect(membres.every((s) => s.classes().includes('cahier-courbe__serie--choisie'))).toBe(true)
    const autre = w.find('[data-serie-id="s2"]')
    expect(autre.classes()).not.toContain('cahier-courbe__serie--choisie')
  })

  it('l’infobulle d’une position absente dit « non disponible », jamais un zéro', async () => {
    const w = monter(modele([serieModele('s1', 'Accès aux équipements', [10, null, 30, 40])]))
    await w.find('[data-zone-point="s1|10"]').trigger('pointerenter', { pointerType: 'mouse' })
    const tooltip = w.find('.cahier-figure-tooltip')
    expect(tooltip.text()).toContain('non disponible')
    expect(tooltip.text()).not.toContain('0 %')
  })

  it('le repère de mesure se dessine dans le tracé, libellé seulement s’il est écrit', () => {
    const avec = monter(modele([serieModele('s1', 'Accès', [10, 20, 30, 40])], {
      repere: { value: 50, label: 'Cible', axis: 'y' },
    }))
    expect(avec.find('[data-repere]').exists()).toBe(true)
    expect(avec.find('[data-repere]').text()).toBe('Cible')
    const sansLibelle = monter(modele([serieModele('s1', 'Accès', [10, 20, 30, 40])], {
      repere: { value: 50, axis: 'y' },
    }))
    expect(sansLibelle.find('[data-repere]').text()).toBe('')
  })

  it('la toile ajoute une série par « + » au bout de l’axe et sélectionne au clic', async () => {
    const w = monter(modele([serieModele('s1', 'Accès', [10, 20, 30, 40])]), { interactive: true, toile: true })
    expect(w.find('[data-ajouter-serie]').exists()).toBe(true)
    expect(w.find('.cahier-figure-tooltip').exists()).toBe(false)
    await w.find('[data-ajouter-serie]').trigger('click')
    expect(w.emitted('addSerie')).toHaveLength(1)
    await w.find('[data-serie-id="s1"]').trigger('click')
    expect(w.emitted('selectSerie')).toEqual([['s1']])
  })

  it('la légende d’une série absente porte son suffixe honnête et un trait de couleur', () => {
    const legend = [
      { key: 's1', label: 'Accès aux équipements', color: '#111111', missing: false },
      { key: 's2', label: 'Accès à vélo', color: '#222222', missing: true },
    ]
    const w = mount(CahierFigureLegend, { props: { entries: entreesLegendeCourbes(legend) } })
    const entrees = w.findAll('.cahier-figure-legend-item')
    expect(entrees).toHaveLength(2)
    expect(entrees[1]!.text()).toContain('non disponible')
    expect(w.findAll('.cahier-figure-legend-mark--line')).toHaveLength(2)
  })
})

describe('Aperçu — la Courbe se rend depuis le document (#1471)', () => {
  function cohorte(horizon: string, values: Array<[string, number | null]>): AdmittedCohort {
    const cell = { resource: 'acces', coordinates: { horizon } }
    return {
      key: `${cellKey(cell)}|commune`,
      cell,
      level: 'commune',
      availability: { status: 'available' },
      values: values.map(([territory, value]) => ({
        territory, type: 'commune', nom: territory, value,
        status: value === null ? 'not_available' : 'measured',
        sources: [{ sourceId: 'src', name: 'Source de test', vintageId: '2026-v1' }],
      })),
    } as AdmittedCohort
  }

  const cohorts: AdmittedCohort[] = [
    cohorte('5', [['22001', 0.1]]),
    cohorte('10', [['22001', null]]),
    cohorte('15', [['22001', 0.3]]),
    cohorte('20', [['22001', 0.4]]),
  ]

  const spec = {
    prereglage: 'courbe',
    mark: 'line',
    rows: { kind: 'level', level: 'commune' },
    encodings: { colour: { kind: 'source', par: 'cellule' } },
    display: displayedByDefault(),
    texts: {},
    courbe: {
      ...courbeVide(),
      axe: 'horizon',
      series: [{ id: 'serie-a', cell: { resource: 'acces', coordinates: {} }, territory: { kind: 'cahier' } }],
    },
  }

  const document = {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: { spec, id: 'f1' },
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

  it('trace la série au Cahier, avec ses entrées de légende par série', () => {
    const w = mount(DocumentRenderer, {
      props: {
        conditionsDuCahier: LISTE_CONDITIONS_VIDE,
        document: document as never,
        reference: atelierReferenceFixture,
        cohorts,
        discovery,
        territoire: atelierReferenceFixture.find((t) => t.territoire === '22001')!,
      },
    })
    expect(w.find('.cahier-courbe').exists()).toBe(true)
    expect(w.find('[data-serie-id="serie-a"]').exists()).toBe(true)
    // Points masqués par défaut : le seul point isolé (5 min) reste marqué.
    expect(w.findAll('[data-point]')).toHaveLength(1)
    expect(w.find('[data-point]').attributes('data-point-key')).toBe('serie-a|5')
    expect(w.findAll('[data-legend-key]').map((e) => e.attributes('data-legend-key'))).toEqual(['serie-a'])
    const legende = w.find('[data-figure-text="figureLegend"]')
    const titreLegende = legende.find('.cahier-figure-legend-title')
    expect(titreLegende.exists()).toBe(true)
    expect(titreLegende.text()).toBe('Variable')
    expect(legende.element.innerHTML.indexOf('cahier-figure-legend-title'))
      .toBeLessThan(legende.element.innerHTML.indexOf('cahier-figure-legend-entry'))
    expect(w.find('.cahier-figure-legend-mark--line').exists()).toBe(true)
    expect(w.find('[data-couleur-scale]').exists()).toBe(false)
    // Le modèle composé lit la même chose que le rendu.
    const modele = composeFigure({
      spec: spec as never,
      reference: atelierReferenceFixture,
      cohorts,
      discovery,
      cahierTerritory: atelierReferenceFixture.find((t) => t.territoire === '22001')!,
    })
    expect(modele.courbe!.series[0]!.segments).toEqual([[2, 3]])
    expect(modele.courbe!.series[0]!.isoles).toEqual([0])
  })

  it('Modifier trace la même Courbe et synchronise ses entrées de légende par série', async () => {
    const ctx = {
      reference: ref(atelierReferenceFixture),
      cohorts: ref(cohorts),
      discovery: ref(discovery),
      loading: ref(false),
      erreur: ref<string | null>(null),
      editable: ref(true),
    }
    const doc = ref(JSON.parse(JSON.stringify(document)))
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { doc } },
      template: '<DocumentEditor :model-value="doc" @update:modelValue="doc = $event" />',
    })
    const w = mount(Harness, {
      global: {
        provide: {
          cahierFigureContext: ctx,
          cahierTerritoire: ref(atelierReferenceFixture.find((t) => t.territoire === '22001')!),
        },
      },
    })
    for (let i = 0; i < 3; i++) await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(w.find('.cahier-courbe').exists()).toBe(true)
    expect(w.find('[data-serie-id="serie-a"]').exists()).toBe(true)
    expect(w.findAll('[data-point]')).toHaveLength(1)

    const legende = w.find('[data-figure-text="figureLegend"]')
    const titreLegende = legende.find('.cahier-figure-legend-title')
    expect(titreLegende.exists()).toBe(true)
    expect(titreLegende.text()).toBe('Variable')
    expect(legende.element.innerHTML.indexOf('cahier-figure-legend-title'))
      .toBeLessThan(legende.element.innerHTML.indexOf('cahier-figure-legend-entry'))

    const ed = (w.findComponent(DocumentEditor).vm as any).editor
    const cles: string[] = []
    ed.state.doc.descendants((node: any) => {
      if (node.type.name !== 'figure') return true
      node.forEach((child: any) => {
        if (child.type.name !== 'figureLegend') return
        child.forEach((entree: any) => {
          if (entree.type.name === 'figureLegendEntry') cles.push(String(entree.attrs.key))
        })
      })
      return false
    })
    expect(cles).toEqual(['serie-a'])
  })

  it('le réglage « Points » de Modifier persiste dans la spec et affiche les marqueurs', async () => {
    const ctx = {
      reference: ref(atelierReferenceFixture),
      cohorts: ref(cohorts),
      discovery: ref(discovery),
      loading: ref(false),
      erreur: ref<string | null>(null),
      editable: ref(true),
    }
    const doc = ref(JSON.parse(JSON.stringify(document)))
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { doc } },
      template: '<DocumentEditor :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
    })
    const w = mount(Harness, {
      global: {
        provide: {
          cahierFigureContext: ctx,
          cahierTerritoire: ref(atelierReferenceFixture.find((t) => t.territoire === '22001')!),
        },
      },
    })
    for (let i = 0; i < 3; i++) await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    // Par défaut cachés : seul le point isolé est marqué.
    expect(w.findAll('[data-point]')).toHaveLength(1)

    const ed = (w.findComponent(DocumentEditor).vm as any).editor
    let posFigure = 0
    ed.state.doc.descendants((node: any, pos: number) => {
      if (node.type.name === 'figure') { posFigure = pos; return false }
      return true
    })
    ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, posFigure)))
    await nextTick()
    ;(w.findComponent(DocumentEditor).vm as any).toolbarActions.setFigureDisplay('points', true)
    for (let i = 0; i < 3; i++) await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(w.findAll('[data-point]')).toHaveLength(3)
    let specFigure: any = null
    ed.state.doc.descendants((node: any) => {
      if (node.type.name === 'figure') { specFigure = node.attrs.spec; return false }
      return true
    })
    expect(specFigure.display.points).toBe(true)
    expect((doc.value as any).content[0].attrs.spec.display.points).toBe(true)
  })
})

/**
 * Précision du pointeur (#1482) : l'infobulle d'un point s'ancre à la position
 * réellement rendue du point. Sous letterboxing (boîte 640 × 200 pour un
 * viewBox 640 × 340, meet), le contenu est centré avec une marge horizontale
 * et une échelle uniforme réduite — pas un pourcentage brut du viewBox.
 */
describe('CahierLineChart — ancre d’infobulle sous letterboxing (#1482)', () => {
  it('en toile, un clic à la position rendue d’un point sélectionne sa série sous letterboxing', async () => {
    const w = monter(modele([
      serieModele('s1', 'Accès', [10, 20, 30, 40]),
      serieModele('s2', 'Vélo', [40, 30, 20, 10]),
    ]), { interactive: true, toile: true })
    const svg = w.find('.cahier-courbe__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ left: 100, top: 50, width: 640, height: 200 })
    const echelle = 200 / 340
    const margeX = (640 - 640 * echelle) / 2
    const clic = async (cle: string) => {
      const zone = w.find(`[data-zone-point="${cle}"]`)
      const point = { x: Number(zone.attributes('cx')), y: Number(zone.attributes('cy')) }
      svg.dispatchEvent(Object.assign(new Event('click', { bubbles: true }), {
        clientX: 100 + margeX + point.x * echelle,
        clientY: 50 + point.y * echelle,
      }))
      await w.vm.$nextTick()
      return w.emitted('selectSerie')!.at(-1)
    }
    expect(await clic('s1|5')).toEqual(['s1'])
    expect(await clic('s2|5')).toEqual(['s2'])
  })

  it('ancre l’infobulle au point rendu, marge et échelle de preserveAspectRatio comprises', async () => {
    const w = monter(modele([serieModele('s1', 'Accès aux équipements', [10, 20, 30, 40])]))
    const svg = w.find('.cahier-courbe__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 200 })
    const zone = w.find('[data-zone-point="s1|15"]')
    const point = { x: Number(zone.attributes('cx')), y: Number(zone.attributes('cy')) }
    const echelle = 200 / 340
    const margeX = (640 - 640 * echelle) / 2
    const attenduX = ((margeX + point.x * echelle) / 640) * 100
    expect(attenduX).not.toBeCloseTo((point.x / 640) * 100, 2)

    await zone.trigger('pointerenter', { pointerType: 'mouse' })
    const style = w.find('.cahier-figure-tooltip').attributes('style') ?? ''
    const match = /--cahier-figure-tooltip-anchor-x:\s*([^;]+)/.exec(style)
    expect(match).not.toBeNull()
    expect(parseFloat(match![1]!)).toBeCloseTo(attenduX, 2)
    // Le vertical n'est pas décalé ici : la boîte est plus basse, l'origine Y reste à 0.
    const matchY = /--cahier-figure-tooltip-anchor-y:\s*calc\(([-0-9.]+)%/.exec(style)
    expect(matchY).not.toBeNull()
    expect(parseFloat(matchY![1]!)).toBeCloseTo((point.y / 340) * 100, 2)
  })
})
