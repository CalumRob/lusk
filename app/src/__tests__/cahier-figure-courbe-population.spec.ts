/**
 * La Figure Courbe à lignes générées par population (#1472).
 *
 * Un rattachement `population { level }` déploie la série en une ligne par
 * territoire du niveau qui passe le filtre de la figure (prédicats relatifs
 * résolus pour le Cahier). Le membre focal reste en pleine couleur ; les pairs
 * prennent la même teinte à ~45 % — visuel seulement, aucun drapeau demiTeinte.
 * Un prédicat plus fin recalcule les points de chaque membre ; un plus grossier
 * juge son appartenance par son ancêtre. Les lectures planifient le niveau de
 * la population et la légende produit une entrée par ligne générée.
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import DocumentEditor from '@/atelier/DocumentEditor.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import type { Territoire } from '@/payload/types'
import { VALEUR_RELATIVE_TERRITOIRE } from '../cahier/figure/referencesCouleur'
import { texteAppercuFiltre } from '../cahier/figure/core/filtre'
import { FIGURE_FILTRE_ABSENT_SENTENCE, FIGURE_REASON_FILTRE_NON_CALCULABLE } from '../cahier/content'
import { figureReads } from '../cahier/figure/read'
import { composeFigure } from '../cahier/figure/grammar'
import { lecturesDesCourbes, sourcesDesCourbes } from '../cahier/figure/courbe/modele'
import { courbeVide } from '../cahier/figure/courbe/brouillon'
import type { FigureCourbeSerie, FigureCourbeSpec } from '../cahier/figure/courbe/types'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import { figurePourPrereglage } from '../cahier/figure/prereglages'
import type { CahierFigureSpec, FigureLevel } from '../cahier/figure/types'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const acces: FigureDiscoveryResource = {
  resource_id: 'acces_equipements',
  label: 'Accès aux équipements',
  unit: '%',
  cellule: {
    coordinates: [{
      name: 'horizon',
      values: [
        { value: '5', label: '5 min', unit: 'minutes' },
        { value: '10', label: '10 min', unit: 'minutes' },
        { value: '15', label: '15 min', unit: 'minutes' },
        { value: '20', label: '20 min', unit: 'minutes' },
      ],
    }],
    default_point: { horizon: '15' },
  },
}

const populationRessource: FigureDiscoveryResource = {
  resource_id: 'population',
  label: 'Population',
  unit: 'personnes',
  cellule: { coordinates: [], default_point: {} },
}

const discovery: FigureDiscoveryResource[] = [acces, populationRessource]
const HORIZONS = ['5', '10', '15', '20']
const CELLULE_ACCES = { resource: 'acces_equipements', coordinates: {} }

function celluleAxe(horizon: string) {
  return { resource: 'acces_equipements', coordinates: { horizon } }
}

function cohorte(
  cell: { resource: string; coordinates: Record<string, string> },
  level: string,
  rows: Array<[string, number | null]>,
  extra: (territoire: string) => Record<string, unknown> = () => ({}),
): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`,
    cell,
    level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory,
      type: level,
      nom: territory,
      value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 'src', name: 'Source de test', vintageId: '2026-v1' }],
      ...extra(territory),
    })),
  } as AdmittedCohort
}

/** Les cohortes d'une ressource axée horizon, une par valeur d'axe, aux valeurs fournies par territoire. */
function cohortesAxe(
  level: string,
  parTerritoire: Record<string, Array<number | null>>,
  extra?: (territoire: string) => Record<string, unknown>,
): AdmittedCohort[] {
  return HORIZONS.map((horizon, index) => cohorte(
    celluleAxe(horizon),
    level,
    Object.entries(parTerritoire).map(([territoire, valeurs]) => [territoire, valeurs[index] ?? null]),
    extra,
  ))
}

const cahierDepartement22 = atelierReferenceFixture.find((t) => t.type === 'departement' && t.territoire === '22')!
const cahierEpciX = atelierReferenceFixture.find((t) => t.type === 'epci' && t.territoire === '200000001')!
const cahierEpciY = atelierReferenceFixture.find((t) => t.type === 'epci' && t.territoire === '200000002')!
const cahierRegion = atelierReferenceFixture.find((t) => t.type === 'region')!

function seriePopulation(level: FigureLevel = 'departement', id = 'pop'): FigureCourbeSerie {
  return { id, cell: CELLULE_ACCES, territory: { kind: 'population', level } }
}

function specCourbe(
  override: Partial<CahierFigureSpec> = {},
  courbe: Partial<FigureCourbeSpec> = {},
): CahierFigureSpec {
  return {
    ...figurePourPrereglage('courbe', 'commune')!,
    courbe: { ...courbeVide(), axe: 'horizon', series: [seriePopulation()], ...courbe },
    ...override,
  }
}

function compose(
  specValue: CahierFigureSpec,
  options: { cahierTerritory?: Territoire | null; cohorts?: AdmittedCohort[] } = {},
) {
  return composeFigure({
    spec: specValue,
    reference: atelierReferenceFixture,
    cohorts: options.cohorts ?? [
      ...cohortesAxe('departement', {
        '22': [0.1, 0.2, 0.3, 0.4],
        '29': [0.05, null, 0.15, 0.25],
      }),
    ],
    discovery,
    cahierTerritory: options.cahierTerritory === undefined ? cahierDepartement22 : options.cahierTerritory,
  })
}

function filtreCellule(niveau: string, seuil: number) {
  return {
    conditions: {
      A: {
        source: {
          kind: 'cellule' as const,
          cellule: { resource: 'population', coordinates: {} },
          niveau: niveau as AdmittedCohort['level'],
        },
        condition: { kind: 'au-moins' as const, valeur: seuil },
      },
    },
    expression: 'A',
    auto: true,
  }
}

describe('Figure Courbe — expansion d’un rattachement population (#1472)', () => {
  it('déploie une ligne par membre du niveau, focal fort, pairs à 45 % sans drapeau demiTeinte, trous par ligne', () => {
    const spec = specCourbe({ rows: { kind: 'level', level: 'commune' } })
    const modele = compose(spec)
    const courbe = modele.courbe!

    expect(courbe.series.map((serie) => serie.id)).toEqual(['pop|22', 'pop|29'])
    expect(courbe.series.map((serie) => serie.key)).toEqual(['pop|22', 'pop|29'])
    expect(courbe.series.map((serie) => serie.name)).toEqual(['Département 22', 'Département 29'])
    expect(courbe.series.map((serie) => serie.territory?.id)).toEqual(['22', '29'])
    expect(courbe.series.every((serie) => serie.generatedBy?.serieId === 'pop'
      && serie.generatedBy.level === 'departement')).toBe(true)
    expect(courbe.series.map((serie) => serie.cellLabel)).toEqual(['Accès aux équipements', 'Accès aux équipements'])

    // Chaque ligne porte ses propres valeurs et ses propres trous.
    const [focal, pair] = courbe.series
    expect(focal!.points.map((point) => point.value)).toEqual([10, 20, 30, 40])
    expect(focal!.segments).toEqual([[0, 1, 2, 3]])
    expect(pair!.points.map((point) => point.value)).toEqual([5, null, 15, 25])
    expect(pair!.segments).toEqual([[2, 3]])
    expect(pair!.isoles).toEqual([0])

    // Le membre focal (Cahier) reste pleine couleur ; le pair réduit à 45 %,
    // sans que la spec ni le modèle ne portent un drapeau demiTeinte stocké.
    expect(focal!.color).not.toContain('color-mix')
    expect(pair!.color).toBe(`color-mix(in srgb, ${focal!.color} 45%, transparent)`)
    expect(focal!.demiTeinte).toBeUndefined()
    expect(pair!.demiTeinte).toBeUndefined()
    expect(spec.courbe!.series[0]!.demiTeinte).toBeUndefined()

    // La légende agrège les pairs : au plus deux entrées — le focal nommé par
    // son territoire (pleine couleur) et « Population » à la teinte des pairs.
    expect(courbe.legend.map((entree) => entree.key)).toEqual(['pop|22', 'pop|population'])
    expect(courbe.legend.map((entree) => entree.label)).toEqual(['Département 22', 'Population'])
    expect(courbe.legend[0]!.color).toBe(focal!.color)
    expect(courbe.legend[1]!.color).toBe(pair!.color)
    expect(courbe.legend[1]!.color).toContain('color-mix')
    expect(modele.title).toBe('Accès aux équipements')
    // Les points portent une clé unique par ligne.
    expect(pair!.points[0]!.key).toBe('pop|29|5')
  })

  it('sans membre focal, tous les membres sont des pairs à 45 % — une seule entrée « Population »', () => {
    const sansFocal = compose(specCourbe(), { cahierTerritory: null }).courbe!
    expect(sansFocal.series).toHaveLength(2)
    expect(sansFocal.series.every((serie) => serie.color.includes('color-mix') && serie.demiTeinte === undefined)).toBe(true)
    expect(sansFocal.legend).toHaveLength(1)
    expect(sansFocal.legend[0]!.key).toBe('pop|population')
    expect(sansFocal.legend[0]!.label).toBe('Population')
    expect(sansFocal.legend[0]!.color).toBe(sansFocal.series[0]!.color)
    expect(sansFocal.legend[0]!.color).toContain('color-mix')

    const vide = compose(specCourbe({ rows: { kind: 'level', level: 'commune' } }, {
      series: [seriePopulation('region')],
    }), {
      cohorts: cohortesAxe('region', { '53': [0.1, 0.2, 0.3, 0.4] }),
      cahierTerritory: null,
    }).courbe!
    expect(vide.series).toHaveLength(1)
    expect(vide.series[0]!.name).toBe('Bretagne')

    // Filtre qui n'accepte aucun membre : zéro ligne, texte dédié, jamais « aucune série ».
    const aucun = compose(specCourbe({
      rows: { kind: 'level', level: 'commune' },
      filtre: filtreCellule('departement', 100000),
    }), {
      cohorts: [
        ...cohortesAxe('departement', { '22': [0.1, 0.2, 0.3, 0.4], '29': [0.05, 0.1, 0.15, 0.25] }),
        cohorte({ resource: 'population', coordinates: {} }, 'departement', [['22', 2000], ['29', 500]]),
      ],
    })
    expect(aucun.courbe!.series).toEqual([])
    expect(aucun.courbe!.legend).toEqual([])
    expect(aucun.emptyText).toBe('Aucun territoire ne correspond à la population.')
  })
})

describe('Figure Courbe — population sans niveau délibéré (#1472)', () => {
  it('sans niveau : absence honnête, aucune lecture de membre planifiée', () => {
    const sansNiveau: FigureCourbeSerie = {
      id: 'pop', cell: CELLULE_ACCES, territory: { kind: 'population' },
    }
    const spec = specCourbe({ rows: { kind: 'level', level: 'commune' } }, { series: [sansNiveau] })
    expect(lecturesDesCourbes(spec, discovery, 'commune')).toEqual([])
    expect(figureReads(spec, 'commune', discovery)).toEqual([])

    // Même avec un filtre, aucun membre de la série n'est lu : seules les
    // Cellules des conditions du filtre restent planifiées.
    const avecFiltre = specCourbe({
      rows: { kind: 'level', level: 'commune' },
      filtre: filtreCellule('departement', 1000),
    }, { series: [sansNiveau] })
    expect(lecturesDesCourbes(avecFiltre, discovery, 'commune')).toEqual([])
    const reads = figureReads(avecFiltre, 'commune', discovery)
    expect(reads.some((lecture) => lecture.cell.resource === 'acces_equipements')).toBe(false)

    const modele = compose(spec, { cahierTerritory: null })
    expect(modele.courbe!.series).toEqual([])
    expect(modele.courbe!.legend).toEqual([])
    expect(modele.courbe!.populationCounts).toBeUndefined()
    expect(modele.emptyText).toBe('Choisir un niveau de population')
    expect(modele.courbe!.emptyText).toBe('Choisir un niveau de population')
  })
})

describe('Figure Courbe — filtre d’une population (#1472)', () => {
  it('l’inclusion au niveau du rattachement écarte le membre qui échoue', () => {
    const spec = specCourbe({
      filtre: filtreCellule('departement', 1000),
    })
    const modele = compose(spec, {
      cohorts: [
        ...cohortesAxe('departement', { '22': [0.1, 0.2, 0.3, 0.4], '29': [0.05, 0.1, 0.15, 0.25] }),
        cohorte({ resource: 'population', coordinates: {} }, 'departement', [['22', 2000], ['29', 500]]),
      ],
    })
    const courbe = modele.courbe!
    expect(courbe.series.map((serie) => serie.id)).toEqual(['pop|22'])
    expect(courbe.series[0]!.name).toBe('Département 22')
    expect(courbe.legend.map((entree) => entree.key)).toEqual(['pop|22'])
  })

  it('un prédicat relatif « même département » se résout pour le Cahier, membre par membre', () => {
    const spec = specCourbe({
      filtre: {
        conditions: {
          A: {
            source: { kind: 'reference', attribut: 'departement', niveau: 'epci' },
            condition: { kind: 'dans', valeurs: [VALEUR_RELATIVE_TERRITOIRE] },
          },
        },
        expression: 'A',
        auto: true,
      },
      courbe: { ...courbeVide(), axe: 'horizon', series: [seriePopulation('epci')] },
    })
    const cohorts = cohortesAxe('epci', { '200000001': [0.1, 0.2, 0.3, 0.4], '200000002': [0.5, 0.6, 0.7, 0.8] })

    const surX = compose(spec, { cohorts, cahierTerritory: cahierEpciX }).courbe!
    expect(surX.series.map((serie) => serie.id)).toEqual(['pop|200000001'])
    expect(surX.series[0]!.name).toBe('EPCI X')
    expect(surX.series[0]!.color).not.toContain('color-mix')

    const surY = compose(spec, { cohorts, cahierTerritory: cahierEpciY }).courbe!
    expect(surY.series.map((serie) => serie.id)).toEqual(['pop|200000002'])
    expect(surY.series[0]!.name).toBe('EPCI Y')

    // Le Cahier (région) n'a pas de département : part relative Inconnue, aucun membre, jamais un repli.
    const sansCategorie = compose(spec, { cohorts, cahierTerritory: cahierRegion }).courbe!
    expect(sansCategorie.series).toEqual([])
  })

  it('un prédicat plus fin recalcule les points de chaque membre sur ses sous-membres passants', () => {
    const spec = specCourbe({
      filtre: filtreCellule('commune', 1000),
      courbe: { ...courbeVide(), axe: 'horizon', series: [seriePopulation('epci')] },
    })
    const composantes = (territoire: string) => {
      const numerateurs: Record<string, number> = {
        '22001': 15, '22002': 5, '29001': 20, '29002': 10,
      }
      return { numerateur: numerateurs[territoire]!, denominateur: 100 }
    }
    const cohorts: AdmittedCohort[] = [
      ...cohortesAxe('epci', { '200000001': [0.99, 0.99, 0.99, 0.99], '200000002': [0.99, 0.99, 0.99, 0.99] }, composantes),
      ...cohortesAxe('commune', {
        '22001': [0.15, 0.15, 0.15, 0.15],
        '22002': [0.05, 0.05, 0.05, 0.05],
        '29001': [0.20, 0.20, 0.20, 0.20],
        '29002': [0.10, 0.10, 0.10, 0.10],
      }, composantes),
      cohorte({ resource: 'population', coordinates: {} }, 'commune', [
        ['22001', 2000], ['22002', 500], ['29001', 1500], ['29002', 400],
      ]),
    ]
    const modele = compose(spec, { cohorts, cahierTerritory: null })
    const [epciX, epciY] = modele.courbe!.series
    expect(modele.courbe!.series).toHaveLength(2)
    // Les deux membres restent (le prédicat plus fin ne les exclut pas) ;
    // seuls les sous-membres passants comptent dans la moyenne poolée.
    expect(epciX!.points.map((point) => point.value)).toEqual([15, 15, 15, 15])
    expect(epciX!.points[0]!.membresRetenus).toBe(1)
    expect(epciX!.points[0]!.membresTotal).toBe(2)
    expect(epciY!.points.map((point) => point.value)).toEqual([20, 20, 20, 20])
    expect(epciY!.points[0]!.membresRetenus).toBe(1)
  })

  it('un prédicat plus grossier juge l’appartenance de chaque membre par son ancêtre', () => {
    const spec = specCourbe({
      filtre: filtreCellule('departement', 1000),
      courbe: { ...courbeVide(), axe: 'horizon', series: [seriePopulation('commune')] },
    })
    const cohorts: AdmittedCohort[] = [
      ...cohortesAxe('commune', {
        '22001': [0.1, 0.2, 0.3, 0.4],
        '22002': [0.11, 0.21, 0.31, 0.41],
        '29001': [0.5, 0.6, 0.7, 0.8],
        '29002': [0.51, 0.61, 0.71, 0.81],
      }),
      cohorte({ resource: 'population', coordinates: {} }, 'departement', [['22', 2000], ['29', 500]]),
    ]
    const modele = compose(spec, { cohorts, cahierTerritory: null })
    // Seules les communes du département 22 (ancêtre passant) ont une ligne.
    expect(modele.courbe!.series.map((serie) => serie.id)).toEqual(['pop|22001', 'pop|22002'])
    expect(modele.courbe!.series.map((serie) => serie.name)).toEqual(['Commune A', 'Commune B'])
    expect(modele.courbe!.series[0]!.points.map((point) => point.value)).toEqual([10, 20, 30, 40])
  })
})

describe('Figure Courbe — lectures, légende et rendu d’une population (#1472)', () => {
  it('le plan de lecture couvre le niveau de la population même sans série explicite à ce niveau', () => {
    const spec = specCourbe({ rows: { kind: 'level', level: 'commune' } })
    const lectures = lecturesDesCourbes(spec, discovery, 'commune')
    expect(lectures).toHaveLength(4)
    expect(lectures.every((lecture) => lecture.level === 'departement')).toBe(true)
    expect(lectures.map((lecture) => lecture.cell)).toEqual(HORIZONS.map((horizon) => ({
      resource: 'acces_equipements', coordinates: { horizon },
    })))
    const reads = figureReads(spec, 'commune', discovery)
    expect(reads).toHaveLength(4)
    expect(reads.every((lecture) => lecture.level === 'departement')).toBe(true)
  })

  it('le plan de lecture ajoute le niveau membre du filtre pour une population', () => {
    const spec = specCourbe({
      filtre: filtreCellule('commune', 1000),
      courbe: { ...courbeVide(), axe: 'horizon', series: [seriePopulation('epci')] },
    })
    const reads = figureReads(spec, 'commune', discovery)
    expect(reads.filter((r) => r.cell.resource === 'acces_equipements' && r.level === 'epci')).toHaveLength(4)
    expect(reads.filter((r) => r.cell.resource === 'acces_equipements' && r.level === 'commune')).toHaveLength(4)
    expect(reads.some((r) => r.cell.resource === 'population' && r.level === 'commune')).toBe(true)
  })

  it('les sources servies incluent les lectures de la population', () => {
    const spec = specCourbe()
    const sources = sourcesDesCourbes(spec, [
      ...cohortesAxe('departement', { '22': [0.1, 0.2, 0.3, 0.4], '29': [0.05, null, 0.15, 0.25] }),
    ], discovery)
    expect(sources.length).toBeGreaterThan(0)
    expect(sources.every((source) => source.name === 'Source de test')).toBe(true)
  })

  it('la légende du document agrège une population en focal + Population (Aperçu et Modifier)', async () => {
    const spec = specCourbe()
    const cohorts = cohortesAxe('departement', {
      '22': [0.1, 0.2, 0.3, 0.4], '29': [0.05, null, 0.15, 0.25],
    })
    const documentJson = {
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

    const renderer = mount(DocumentRenderer, {
      props: {
        document: documentJson as never,
        reference: atelierReferenceFixture,
        cohorts,
        discovery,
        territoire: cahierDepartement22,
      },
    })
    expect(renderer.findAll('[data-serie-id]').map((e) => e.attributes('data-serie-id')))
      .toEqual(['pop|22', 'pop|29'])
    expect(renderer.findAll('[data-legend-key]').map((e) => e.attributes('data-legend-key')))
      .toEqual(['pop|22', 'pop|population'])
    expect(renderer.find('[data-legend-key="pop|22"]').text()).toContain('Département 22')
    expect(renderer.find('[data-legend-key="pop|population"]').text()).toContain('Population')

    const ctx = {
      reference: ref(atelierReferenceFixture),
      cohorts: ref(cohorts),
      discovery: ref(discovery),
      loading: ref(false),
      erreur: ref<string | null>(null),
      editable: ref(true),
    }
    const doc = ref(JSON.parse(JSON.stringify(documentJson)))
    const Harness = defineComponent({
      components: { DocumentEditor },
      setup() { return { doc } },
      template: '<DocumentEditor :model-value="doc" @update:modelValue="doc = $event" />',
    })
    const editor = mount(Harness, {
      global: {
        provide: {
          cahierFigureContext: ctx,
          cahierTerritoire: ref(cahierDepartement22),
        },
      },
    })
    for (let i = 0; i < 3; i++) await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    const ed = (editor.findComponent(DocumentEditor).vm as any).editor
    const cles: string[] = []
    const textes: string[] = []
    ed.state.doc.descendants((node: any) => {
      if (node.type.name !== 'figure') return true
      node.forEach((child: any) => {
        if (child.type.name !== 'figureLegend') return
        child.forEach((entree: any) => {
          if (entree.type.name !== 'figureLegendEntry') return
          cles.push(String(entree.attrs.key))
          textes.push(entree.textContent)
        })
      })
      return false
    })
    expect(cles).toEqual(['pop|22', 'pop|population'])
    // Les entrées du document portent le focal nommé par son territoire et
    // l'entrée agrégée « Population » (titre avant la première).
    expect(textes.join(' ')).toContain('Département 22')
    expect(textes.join(' ')).toContain('Population')
    expect(textes.join(' ')).not.toContain('Département 29')
  })
})

describe('Figure Courbe — population : aperçu du filtre et légende agrégés (#1472)', () => {
  const reference61: Territoire[] = Array.from({ length: 61 }, (_, index) => ({
    territoire: `E${String(index + 1).padStart(2, '0')}`,
    type: 'epci',
    nom: `EPCI ${index + 1}`,
    departement: null,
    epci: null,
  })) as Territoire[]

  it('l’aperçu du filtre collapse une population de 61 membres en UNE ligne agrégée', () => {
    const spec = specCourbe({
      rows: { kind: 'level', level: 'commune' },
      filtre: filtreCellule('epci', 1000),
    }, { series: [seriePopulation('epci')] })
    const modele = composeFigure({
      spec,
      reference: reference61,
      cohorts: [cohorte({ resource: 'population', coordinates: {} }, 'epci',
        reference61.map((territoire, index) => [territoire.territoire, index < 12 ? 2000 : 500]))],
      discovery,
      cahierTerritory: reference61[0]!,
    })
    expect(modele.courbe!.series).toHaveLength(12)
    expect(modele.courbe!.populationCounts).toEqual([{ level: 'epci', retenus: 12, total: 61 }])
    const apercu = texteAppercuFiltre(modele)
    expect(apercu).toBe('12 EPCI retenus sur 61')
    expect(apercu!.split(' · ')).toHaveLength(1)
    expect(apercu).not.toContain('0 ')

    // La phrase de calculabilité reste sur sa propre ligne, jamais jointe.
    const avecAbsent = {
      ...modele,
      courbe: {
        ...modele.courbe!,
        series: modele.courbe!.series.map((serie, index) => (index === 0
          ? {
            ...serie,
            points: serie.points.map((point, rang) => (rang === 0
              ? { ...point, reason: FIGURE_REASON_FILTRE_NON_CALCULABLE }
              : point)),
          }
          : serie)),
      },
    }
    expect(texteAppercuFiltre(avecAbsent)).toBe(`12 EPCI retenus sur 61.\n${FIGURE_FILTRE_ABSENT_SENTENCE}`)
  })

  it('légende : 61 membres ⇒ 2 entrées (focal plein + Population à 45 %)', () => {
    const spec = specCourbe({ rows: { kind: 'level', level: 'commune' } }, {
      series: [seriePopulation('epci')],
    })
    const modele = composeFigure({
      spec,
      reference: reference61,
      cohorts: [],
      discovery,
      cahierTerritory: reference61[0]!,
    })
    const courbe = modele.courbe!
    expect(courbe.series).toHaveLength(61)
    expect(courbe.legend).toHaveLength(2)
    expect(courbe.legend.map((entree) => entree.key)).toEqual(['pop|E01', 'pop|population'])
    expect(courbe.legend.map((entree) => entree.label)).toEqual(['EPCI 1', 'Population'])
    expect(courbe.legend[0]!.color).not.toContain('color-mix')
    expect(courbe.legend[1]!.color).toContain('color-mix')
    expect(courbe.legend[1]!.color).toContain('45%')

    // Focal absent de la population : une seule entrée agrégée « Population ».
    const sansFocal = composeFigure({
      spec,
      reference: reference61,
      cohorts: [],
      discovery,
      cahierTerritory: { territoire: '53', type: 'region', nom: 'Bretagne', departement: null, epci: null },
    }).courbe!
    expect(sansFocal.series).toHaveLength(61)
    expect(sansFocal.legend).toHaveLength(1)
    expect(sansFocal.legend[0]!.key).toBe('pop|population')
    expect(sansFocal.legend[0]!.label).toBe('Population')
    expect(sansFocal.legend[0]!.color).toContain('color-mix')
  })

  it('les légendes des séries explicites restent inchangées à côté d’une population', () => {
    const explicite: FigureCourbeSerie = {
      id: 'expl', cell: CELLULE_ACCES, territory: { kind: 'cahier' },
    }
    const modele = compose(specCourbe({ rows: { kind: 'level', level: 'commune' } }, {
      series: [explicite, seriePopulation('departement')],
    }))
    const courbe = modele.courbe!
    expect(courbe.legend.map((entree) => entree.key)).toEqual(['expl', 'pop|22', 'pop|population'])
    expect(courbe.legend[0]!.label).toBe('Accès aux équipements')
    expect(courbe.legend[0]!.color).not.toContain('color-mix')
    expect(courbe.legend.map((entree) => entree.label).slice(1)).toEqual(['Département 22', 'Population'])
  })
})
