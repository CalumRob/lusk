/**
 * La Figure Courbe (#1471) : modèle composé depuis ses séries seulement.
 *
 * Une série est une Cellule — toutes ses coordonnées SAUF celle de l'axe — et
 * un rattachement territorial (le Cahier par défaut, un fixe choisi). Les
 * points suivent l'ordre DÉCLARÉ des valeurs de l'axe ; un trou coupe le
 * trait, un point seul reste marqué isolé, et une absence n'est jamais un zéro.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { figureReads } from '../cahier/figure/read'
import { composeFigure } from '../cahier/figure/grammar'
import {
  cellulesDesCourbes, entreesLegendeCourbes, lecturesDesCourbes, sourcesDesCourbes, traitsDeSerie,
} from '../cahier/figure/courbe/modele'
import { courbeVide } from '../cahier/figure/courbe/brouillon'
import type { FigureCourbeSerie, FigureCourbeSpec } from '../cahier/figure/courbe/types'
import { textesParDefautDeFigure } from '../cahier/figure/defaultTexts'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import { figurePourPrereglage } from '../cahier/figure/prereglages'
import type { CahierFigureSpec } from '../cahier/figure/types'
import { VALEUR_RELATIVE_TERRITOIRE } from '../cahier/figure/referencesCouleur'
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

const velo: FigureDiscoveryResource = {
  resource_id: 'acces_velo',
  label: 'Accès à vélo',
  unit: '%',
  cellule: acces.cellule,
}

const densite: FigureDiscoveryResource = {
  resource_id: 'densite',
  label: 'Densité de population',
  unit: 'hab/km²',
  cellule: {
    coordinates: [{
      name: 'annee',
      values: [
        { value: '2022', label: '2022', unit: 'hab/km²' },
        { value: '2021', label: '2021', unit: 'hab/km²' },
      ],
    }],
    default_point: { annee: '2022' },
  },
}

const population: FigureDiscoveryResource = {
  resource_id: 'population',
  label: 'Population',
  unit: 'personnes',
  cellule: { coordinates: [], default_point: {} },
}

const discovery: FigureDiscoveryResource[] = [acces, velo, densite, population]

const HORIZONS = ['5', '10', '15', '20']

function celluleAxe(resource: string, horizon: string) {
  return { resource, coordinates: { horizon } }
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

/** Les valeurs servies d'une série au niveau demandé, horizon par horizon. */
function cohortesSerie(
  resource: string,
  level: string,
  valeurs: Array<number | null>,
  territoires: readonly string[],
  extra?: (territoire: string) => Record<string, unknown>,
): AdmittedCohort[] {
  return HORIZONS.map((horizon, index) =>
    cohorte(celluleAxe(resource, horizon), level, territoires.map((t) => [t, valeurs[index] ?? null]), extra))
}

const communeA = atelierReferenceFixture.find((t) => t.territoire === '22001')!
const region = atelierReferenceFixture.find((t) => t.type === 'region')!

/** Une série : sa Cellule sans l'axe, et le territoire où elle se lit. */
function serie(cell: FigureCourbeSerie['cell'], territory?: FigureCourbeSerie['territory']): FigureCourbeSerie {
  return { cell, territory: territory ?? { kind: 'cahier' } }
}

const CELLULE_ACCES = { resource: 'acces_equipements', coordinates: {} }

function specCourbe(
  override: Partial<CahierFigureSpec> = {},
  courbe: Partial<FigureCourbeSpec> = {},
): CahierFigureSpec {
  return {
    ...figurePourPrereglage('courbe', 'commune')!,
    courbe: { ...courbeVide(), axe: 'horizon', series: [serie(CELLULE_ACCES)], ...courbe },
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
    cohorts: options.cohorts ?? cohortesSerie('acces_equipements', 'commune', [10, null, 30, 40], ['22001']),
    discovery,
    cahierTerritory: options.cahierTerritory === undefined ? communeA : options.cahierTerritory,
  })
}

describe('Figure Courbe — l’axe et les points', () => {
  it('les points suivent l’ordre DÉCLARÉ des valeurs d’axe, libellés tels que déclarés', () => {
    const modele = compose(specCourbe())
    const courbe = modele.courbe!
    expect(courbe.axe).toBe('horizon')
    expect(courbe.axeLabel).toBe('Durée')
    expect(courbe.axeUnit).toBe('minutes')
    expect(courbe.axisValues).toEqual(HORIZONS)
    expect(courbe.axisLabels).toEqual(['5 min', '10 min', '15 min', '20 min'])
    const points = courbe.series[0]!.points
    expect(points.map((point) => point.axisValue)).toEqual(HORIZONS)
    expect(points.map((point) => point.value)).toEqual([10, null, 30, 40])
    expect(points[1]!.reason).toBeTruthy()
    expect(modele.mark).toBe('line')
  })

  it('un trou coupe le trait, un point seul reste isolé — jamais un segment par-dessus l’absence', () => {
    const courbe = compose(specCourbe()).courbe!
    expect(courbe.series[0]!.segments).toEqual([[2, 3]])
    expect(courbe.series[0]!.isoles).toEqual([0])
    // La règle pure : deux points séparés par un trou ne se rejoignent jamais.
    expect(traitsDeSerie([{ value: 1 }, { value: null }, { value: 2 }])).toEqual({ segments: [], isoles: [0, 2] })
    expect(traitsDeSerie([{ value: 1 }, { value: 2 }, { value: null }])).toEqual({ segments: [[0, 1]], isoles: [] })
    expect(traitsDeSerie([{ value: null }, { value: null }])).toEqual({ segments: [], isoles: [] })
  })

  it('l’axe Y est le domaine des valeurs montrées, zéro compris', () => {
    const modele = compose(specCourbe())
    expect(modele.axes.x?.title).toContain('Durée')
    expect(modele.axes.x?.unit).toBe('minutes')
    expect(modele.axes.y?.title).toBe('%')
    expect(modele.courbe!.minimum).toBe(0)
    expect(modele.courbe!.maximum).toBeGreaterThanOrEqual(40)
    expect(modele.courbe!.ticks).toHaveLength(5)
  })

  it('une série sans aucun point reste dans la légende, « non disponible »', () => {
    const modele = compose(specCourbe({}, {
      series: [serie(CELLULE_ACCES), serie({ resource: 'acces_velo', coordinates: {} })],
    }), {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, null], ['22001']),
      ],
    })
    const courbe = modele.courbe!
    expect(courbe.series[1]!.missing).toBe(true)
    const entree = courbe.legend.find((l) => l.key === courbe.series[1]!.id)!
    expect(entree.missing).toBe(true)
    const rendue = entreesLegendeCourbes(courbe.legend).find((l) => l.key === courbe.series[1]!.id)!
    expect(rendue.label).toContain('non disponible')
    expect(rendue.marker).toBe('line')
    expect(courbe.toutesIndisponibles).toBe(false)
    // Toutes absentes : le texte honnête du territoire, jamais un zéro.
    const vide = compose(specCourbe(), { cohorts: [] }).courbe!
    expect(vide.toutesIndisponibles).toBe(true)
    expect(vide.emptyText).toBe('Données non disponibles pour ce territoire.')
  })

  it('une Figure sans série dit qu’il n’y en a aucune', () => {
    const modele = compose(specCourbe({}, { series: [] }))
    expect(modele.courbe!.series).toEqual([])
    expect(modele.emptyText).toBe('Aucune série : ajoutez un indicateur.')
    expect(modele.legend.entries).toEqual([{ key: 'series', label: 'Communes', marker: 'line' }])
  })

  it('suit le Cahier, et un territoire fixé se lit à son niveau', () => {
    const fixed = serie(CELLULE_ACCES, { kind: 'fixed', type: 'region', id: '53' })
    const modele = compose(specCourbe({}, { series: [serie(CELLULE_ACCES), fixed] }), {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
        ...cohortesSerie('acces_equipements', 'region', [60, 70, 80, 90], ['53']),
      ],
    })
    const [parCahier, parFixe] = modele.courbe!.series
    expect(parCahier!.points.map((p) => p.value)).toEqual([10, 20, 30, 40])
    expect(parFixe!.points.map((p) => p.value)).toEqual([60, 70, 80, 90])
    expect(parFixe!.territory).toMatchObject({ id: '53', nom: 'Bretagne' })
    expect(parCahier!.territory).toMatchObject({ id: '22001' })
  })
})

describe('Figure Courbe — noms, couleurs et demi-teinte', () => {
  it('deux séries de la même Cellule ajoutent leur territoire à TOUS les noms en double', () => {
    const modele = compose(specCourbe({}, {
      series: [
        serie(CELLULE_ACCES),
        serie(CELLULE_ACCES, { kind: 'fixed', type: 'region', id: '53' }),
      ],
    }), {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
        ...cohortesSerie('acces_equipements', 'region', [50, 60, 70, 80], ['53']),
      ],
    })
    const noms = modele.courbe!.series.map((s) => s.name)
    expect(noms).toEqual(['Accès aux équipements · Commune A', 'Accès aux équipements · Bretagne'])
    // La légende porte la part qui distingue chaque série (la part commune monte
    // au titre, comme aux Barres) : ici, le territoire.
    expect(modele.courbe!.sharedName).toBe('Accès aux équipements')
    expect(modele.courbe!.legend.map((l) => l.label)).toEqual(['Commune A', 'Bretagne'])
  })

  it('le nom écrit par l’auteur (par id de série) gagne, et « auto » garde le nom automatique', () => {
    const base = specCourbe({}, {
      series: [
        serie(CELLULE_ACCES),
        serie(CELLULE_ACCES, { kind: 'fixed', type: 'region', id: '53' }),
      ],
    })
    const avecId = {
      ...base,
      courbe: {
        ...base.courbe!,
        series: [
          { ...base.courbe!.series[0]!, id: 'serie-a' },
          { ...base.courbe!.series[1]!, id: 'serie-b' },
        ],
        labels: { 'serie-b': 'Ma série maison' },
      },
    } as CahierFigureSpec
    const modele = compose(avecId, {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
        ...cohortesSerie('acces_equipements', 'region', [50, 60, 70, 80], ['53']),
      ],
    })
    const [a, b] = modele.courbe!.series
    expect(a!.name).toBe('Accès aux équipements · Commune A')
    expect(a!.customLabel).toBeUndefined()
    expect(b!.name).toBe('Ma série maison')
    expect(b!.customLabel).toBe(true)
    expect(b!.defaultName).toBe('Accès aux équipements · Bretagne')
    expect(modele.courbe!.legend.map((l) => l.label)).toContain('Ma série maison')
  })

  it('un nom écrit est affiché tel quel (légende et modèle), même s’il partage le préfixe Cellule (#1488)', () => {
    const base = specCourbe({}, {
      series: [
        serie(CELLULE_ACCES),
        serie(CELLULE_ACCES, { kind: 'fixed', type: 'region', id: '53' }),
      ],
    })
    const nomEcrit = 'Accès aux équipements — ma série'
    const avecId = {
      ...base,
      courbe: {
        ...base.courbe!,
        series: [
          { ...base.courbe!.series[0]!, id: 'serie-a' },
          { ...base.courbe!.series[1]!, id: 'serie-b' },
        ],
        labels: { 'serie-b': nomEcrit },
      },
    } as CahierFigureSpec
    const modele = compose(avecId, {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
        ...cohortesSerie('acces_equipements', 'region', [50, 60, 70, 80], ['53']),
      ],
    })
    const [a, b] = modele.courbe!.series
    expect(b!.name).toBe(nomEcrit)
    expect(b!.customLabel).toBe(true)
    expect(modele.courbe!.legend.map((l) => l.label)).toEqual(['Commune A', nomEcrit])
    // La part commune monte toujours au titre pour les noms automatiques.
    expect(a!.name).toBe('Accès aux équipements · Commune A')
  })

  it('la couleur suit la source : par Cellule, ou par Territoire ; la teinte enregistrée s’applique', () => {
    const deux = specCourbe({}, {
      series: [
        serie(CELLULE_ACCES),
        serie({ resource: 'acces_velo', coordinates: {} }),
      ],
    })
    const parCellule = compose(deux).courbe!
    expect(parCellule.series[0]!.color).not.toBe(parCellule.series[1]!.color)
    const memeCle = compose(specCourbe({}, {
      series: [
        serie(CELLULE_ACCES),
        serie(CELLULE_ACCES, { kind: 'fixed', type: 'region', id: '53' }),
      ],
    }), {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
        ...cohortesSerie('acces_equipements', 'region', [50, 60, 70, 80], ['53']),
      ],
    }).courbe!
    // Même Cellule : une seule clé de couleur, donc une seule teinte.
    expect(memeCle.series[0]!.color).toBe(memeCle.series[1]!.color)

    // #1539: couleur par territoire via encodings.colour (plus courbe.colourSource).
    const parTerritoire = compose(specCourbe({ encodings: { colour: { kind: 'source', par: 'territoire' } } }, {
      series: [
        serie(CELLULE_ACCES),
        serie(CELLULE_ACCES, { kind: 'fixed', type: 'region', id: '53' }),
      ],
    }), {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
        ...cohortesSerie('acces_equipements', 'region', [50, 60, 70, 80], ['53']),
      ],
    }).courbe!
    expect(parTerritoire.series[0]!.color).not.toBe(parTerritoire.series[1]!.color)

    const personnalisee = compose(specCourbe({ colours: { categories: { [cellKey(CELLULE_ACCES)]: '#123456' } } })).courbe!
    expect(personnalisee.series[0]!.color).toBe('#123456')
  })

  it('l’alpha d’une série éclaircit sa teinte au pourcentage demandé, jamais automatique', () => {
    const modele = compose(specCourbe({}, {
      series: [{ ...serie(CELLULE_ACCES), alpha: 45 }],
    })).courbe!
    expect(modele.series[0]!.alpha).toBe(45)
    expect(modele.series[0]!.color).toContain('color-mix')
    expect(modele.series[0]!.color).toContain('45%')
    expect(modele.legend[0]!.alpha).toBe(45)
    const pleine = compose(specCourbe({}, {
      series: [{ ...serie(CELLULE_ACCES), alpha: 100 }],
    })).courbe!
    expect(pleine.series[0]!.alpha).toBeUndefined()
    expect(pleine.series[0]!.color).not.toContain('color-mix')
  })
})

describe('Figure Courbe — repère et filtre de population', () => {
  it('le repère de l’axe de mesure peut être fixe, et élargit le domaine', () => {
    const modele = compose(specCourbe({}, { reperes: { y: { value: 90, label: 'Cible', axis: 'y' } } }))
    expect(modele.courbe!.repere).toEqual({ value: 90, label: 'Cible', axis: 'y' })
    expect(modele.courbe!.maximum).toBeGreaterThanOrEqual(90)
  })

  it('le repère variable se lit sur le territoire du Cahier ; invisible sans valeur servie', () => {
    const repereCell = { resource: 'population', coordinates: {} }
    const avecCohorte = compose(specCourbe({}, { reperes: { y: { cellule: repereCell, axis: 'y' } } }), {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
        cohorte(repereCell, 'commune', [['22001', 33]]),
      ],
    })
    expect(avecCohorte.courbe!.repere).toEqual({ value: 33, axis: 'y' })
    const sansCohorte = compose(specCourbe({}, { reperes: { y: { cellule: repereCell, axis: 'y' } } }))
    expect(sansCohorte.courbe!.repere).toBeNull()
  })

  it('un filtre plus fin recalcule chaque point sur ses membres passants ; absent si incomputable', () => {
    const spec = specCourbe({
      rows: { kind: 'level', level: 'region' },
      filtre: {
        conditions: {
          A: {
            source: { kind: 'cellule', cellule: { resource: 'population', coordinates: {} }, niveau: 'commune' },
            condition: { kind: 'au-moins', valeur: 1000 },
          },
        },
        expression: 'A',
        auto: true,
      },
    }, { series: [serie(CELLULE_ACCES)] })

    const equality = () => ({ numerateur: 0, denominateur: 0 })
    const cohorts: AdmittedCohort[] = [
      ...HORIZONS.map((horizon) => cohorte(
        celluleAxe('acces_equipements', horizon), 'region', [['53', 12]],
        () => equality(),
      )),
      // Membres mesurés : deux communes, une seule passe le filtre.
      ...HORIZONS.map((horizon) => ({
        ...cohorte(
          celluleAxe('acces_equipements', horizon), 'commune',
          [['22001', 15], ['22002', 5]],
          (territoire) => (territoire === '22001'
            ? { numerateur: 15, denominateur: 100 }
            : { numerateur: 5, denominateur: 100 }),
        ),
        echelle: 100,
      })),
      cohorte({ resource: 'population', coordinates: {} }, 'commune', [['22001', 2000], ['22002', 500]]),
    ]
    const modele = compose(spec, { cohorts, cahierTerritory: region })
    const points = modele.courbe!.series[0]!.points
    // Seule Commune A passe : Moyenne poolée de ses composantes (15/100 → 15 %).
    expect(points.map((p) => p.value)).toEqual([15, 15, 15, 15])
    expect(points[0]!.passingMembers).toBe(1)
    expect(points[0]!.membresRetenus).toBe(1)
    // Les candidates du recalcul sont les communes de la référence (4), dont une passe.
    expect(points[0]!.membresTotal).toBe(4)
    expect(modele.filterInfo?.retenues).toBe(4)
    expect(modele.filterInfo?.total).toBe(16)

    // Sans composantes servies au niveau membre : absence honnête, jamais l’agrégat publié.
    const sansComposantes = compose(spec, {
      cohorts: [
        ...HORIZONS.map((horizon) => cohorte(celluleAxe('acces_equipements', horizon), 'region', [['53', 12]])),
        ...HORIZONS.map((horizon) => cohorte(
          celluleAxe('acces_equipements', horizon), 'commune', [['22001', 15], ['22002', 5]],
        )),
        cohorte({ resource: 'population', coordinates: {} }, 'commune', [['22001', 2000], ['22002', 500]]),
      ],
      cahierTerritory: region,
    })
    expect(sansComposantes.courbe!.series[0]!.points[0]!.value).toBeNull()
    expect(sansComposantes.courbe!.series[0]!.points[0]!.reason).toContain('non calculable')
  })

  it('la liste des séries n’est jamais cachée par le filtre', () => {
    const spec = specCourbe({
      filtre: {
        conditions: {
          A: {
            source: { kind: 'cellule', cellule: { resource: 'population', coordinates: {} }, niveau: 'region' },
            condition: { kind: 'au-moins', valeur: 1000 },
          },
        },
        expression: 'A',
        auto: true,
      },
    }, { series: [serie(CELLULE_ACCES), serie({ resource: 'acces_velo', coordinates: {} })] })
    const modele = compose(spec, {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
        ...cohortesSerie('acces_velo', 'commune', [5, 6, 7, 8], ['22001']),
        cohorte({ resource: 'population', coordinates: {} }, 'region', [['53', 0]]),
      ],
    })
    // Le filtre est plus grossier que le point : valeurs publiées intactes.
    expect(modele.courbe!.series).toHaveLength(2)
    expect(modele.courbe!.series.map((s) => s.points[0]!.value)).toEqual([10, 5])
  })

  it('un prédicat relatif se résout sur le territoire focal ; sans catégorie focale, aucun membre', () => {
    const spec = specCourbe({
      rows: { kind: 'level', level: 'region' },
      filtre: {
        conditions: {
          A: {
            source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
            condition: { kind: 'dans', valeurs: [VALEUR_RELATIVE_TERRITOIRE] },
          },
        },
        expression: 'A',
        auto: true,
      },
    })
    const membres = HORIZONS.map((horizon) => cohorte(
      celluleAxe('acces_equipements', horizon), 'commune',
      [['22001', 15], ['22002', 5]],
      () => ({ numerateur: 10, denominateur: 100 }),
    ))
    const modele = compose(spec, {
      cohorts: [
        ...HORIZONS.map((horizon) => cohorte(celluleAxe('acces_equipements', horizon), 'region', [['53', 12]])),
        ...membres,
      ],
      cahierTerritory: region,
    })
    // La région (territoire focal) ne porte pas de classe de densité : la part
    // relative est Inconnue, aucun membre ne passe — absence honnête, jamais
    // l'agrégat publié ni un zéro.
    const point = modele.courbe!.series[0]!.points[0]!
    expect(point.value).toBeNull()
    expect(point.reason).toBe('Aucun membre ne passe le filtre.')
  })

  it('le sous-titre auto verbalise le filtre de la figure', () => {
    const spec = specCourbe({
      display: { ...figurePourPrereglage('courbe', 'commune')!.display, subtitle: true },
      filtre: {
        conditions: {
          A: {
            source: { kind: 'cellule', cellule: { resource: 'population', coordinates: {} }, niveau: 'commune' },
            condition: { kind: 'au-moins', valeur: 1000 },
          },
        },
        expression: 'A',
        auto: true,
      },
    })
    const modele = compose(spec, {
      cohorts: [
        ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
        cohorte({ resource: 'population', coordinates: {} }, 'commune', [['22001', 2000]]),
      ],
    })
    expect(modele.subtitle).toContain('Population')
    expect(modele.subtitleVisible).toBe(true)
  })
})

describe('Figure Courbe — lectures, sources et textes par défaut', () => {
  it('les lectures couvrent chaque série × chaque valeur d’axe, à son niveau', () => {
    const spec = specCourbe({}, {
      series: [
        serie(CELLULE_ACCES),
        serie(CELLULE_ACCES, { kind: 'fixed', type: 'region', id: '53' }),
      ],
    })
    const lectures = lecturesDesCourbes(spec, discovery, 'commune')
    expect(lectures).toHaveLength(8)
    expect(lectures.filter((l) => l.level === 'region')).toHaveLength(4)
    expect(lectures[0]!.cell).toEqual({ resource: 'acces_equipements', coordinates: { horizon: '5' } })
    // Le plan de lecture de la Figure lit les mêmes Cellules.
    const reads = figureReads(spec, 'commune', discovery)
    expect(reads).toHaveLength(8)
    // Sans découverte, l'axe et ses valeurs sont inconnus : aucune lecture inventée.
    expect(figureReads(spec, 'commune')).toEqual([])
  })

  it('le plan de lecture joint les Cellules des conditions de filtre, à leur niveau', () => {
    const spec = specCourbe({
      filtre: {
        conditions: {
          A: {
            source: { kind: 'cellule', cellule: { resource: 'population', coordinates: {} }, niveau: 'commune' },
            condition: { kind: 'au-moins', valeur: 1000 },
          },
        },
        expression: 'A',
        auto: true,
      },
    })
    const reads = figureReads(spec, 'commune', discovery)
    expect(reads.some((r) => r.cell.resource === 'population' && r.level === 'commune')).toBe(true)
  })

  it('les sources incluent chaque série × axe aux niveaux lus et le prédicat du filtre', () => {
    const spec = specCourbe({
      filtre: {
        conditions: {
          A: {
            source: { kind: 'cellule', cellule: { resource: 'population', coordinates: {} }, niveau: 'commune' },
            condition: { kind: 'au-moins', valeur: 1000 },
          },
        },
        expression: 'A',
        auto: true,
      },
    })
    const cohorts = [
      ...cohortesSerie('acces_equipements', 'commune', [10, 20, 30, 40], ['22001']),
      cohorte({ resource: 'population', coordinates: {} }, 'commune', [['22001', 2000]]),
    ]
    const sources = sourcesDesCourbes(spec, cohorts, discovery)
    expect(sources.length).toBeGreaterThan(0)
    expect(sources.every((s) => s.name === 'Source de test')).toBe(true)
  })

  it('les Cellules liées d’une Courbe sont ses séries, une fois chacune', () => {
    const spec = specCourbe({}, {
      series: [
        serie(CELLULE_ACCES),
        serie(CELLULE_ACCES, { kind: 'fixed', type: 'region', id: '53' }),
        serie({ resource: 'acces_velo', coordinates: {} }),
      ],
    })
    expect(cellulesDesCourbes(spec.courbe!).map((c) => c.resource))
      .toEqual(['acces_equipements', 'acces_velo'])
  })

  it('la légende d’une Courbe n’a pas de texte joint par défaut (#1369 r7)', () => {
    const modele = compose(specCourbe())
    const defauts = textesParDefautDeFigure(modele, modele.sources.entries, { loading: false })
    expect(defauts.figureLegend).toBe('')
    expect(defauts.figureAxisX).toContain('Durée')
    expect(defauts.figureAxisY).toBe('%')
  })
})
