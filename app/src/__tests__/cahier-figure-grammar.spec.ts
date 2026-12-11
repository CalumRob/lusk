/**
 * La grammaire de Figure (#1272) : rows × mark × encodings.
 *
 * Testée depuis ses entrées seulement : un Cahier de test, la référence des
 * territoires et des cohortes admises (aucun réseau, aucun Vue). Les attendus
 * vérifient l'honnêteté — jamais un zéro pour une absence — et que le
 * Préréglage reste une donnée : changer son nom ne change pas le rendu.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { ThemeMetadata } from '@/payload/types'
import type { CahierFigureSpec } from '../cahier/figure/types'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import { cahierSources, composeFigure, figureSources } from '../cahier/figure/grammar'
import { sourceTexte } from '../cahier/figure/sources'
import { figurePourPrereglage } from '../cahier/figure/prereglages'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const xCell = {
  resource: 'aedar_territorial_aggregate',
  coordinates: { typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' },
}
const yCell = { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } }

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'aedar_territorial_aggregate',
    label: 'Accès aux équipements',
    unit: '',
    allowed_levels: ['commune', 'epci', 'departement', 'region'],
    cellule: {
      coordinates: [
        { name: 'typequ', values: [{ value: 'D265', label: 'Médecin généraliste' }] },
        { name: 'horizon', values: [{ value: '15', label: '15 min', unit: 'minutes' }] },
        { name: 'mode', values: [{ value: 'bike_lts2', label: 'Vélo LTS2' }] },
        { name: 'statistic', values: [{ value: 'share', label: 'Part' }] },
      ],
      valid_combinations: [{ typequ: 'D265', horizon: '15', mode: 'bike_lts2', statistic: 'share' }],
    },
  },
  {
    resource_id: 'structure_age',
    label: 'Structure par âge',
    unit: '%',
    allowed_levels: ['commune'],
    cellule: {
      coordinates: [
        { name: 'detail', values: [{ value: '65-79', label: '65 à 79 ans', unit: '%' }] },
        { name: 'sex', values: [{ value: 'F', label: 'Femmes' }] },
      ],
      valid_combinations: [{ detail: '65-79', sex: 'F' }],
    },
  },
]

const bpe = { sourceId: 'bpe', name: 'BPE — INSEE', vintageId: '2026-v1', version: '2026' }
const insee = { sourceId: 'insee-rp', name: 'INSEE — Recensement', vintageId: '2023', version: '2023' }

function cohort(
  cell: { resource: string; coordinates: Record<string, string> },
  rows: Array<[string, number | null, 'measured' | 'suppressed' | 'not_available']>,
  source: typeof bpe,
): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|commune`,
    cell,
    level: 'commune',
    availability: { status: 'available' },
    values: rows.map(([territory, value, status]) => ({
      territory,
      type: 'commune',
      nom: territory,
      value,
      status,
      sources: [source],
    })),
  }
}

const cohorts: AdmittedCohort[] = [
  cohort(xCell, [
    ['22001', 0, 'measured'],
    ['22002', 21, 'measured'],
    ['29001', null, 'suppressed'],
  ], bpe),
  cohort(yCell, [
    ['22001', 0.051, 'measured'],
    ['22002', 0.062, 'measured'],
    ['29001', 0.044, 'measured'],
    ['29002', null, 'not_available'],
  ], insee),
]

function spec(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('nuage', 'commune')!,
    encodings: { x: xCell, y: yCell },
    ...overrides,
  }
}

function compose(overrides: Partial<CahierFigureSpec> = {}) {
  return composeFigure({
    spec: spec(overrides),
    reference: atelierReferenceFixture,
    cohorts,
    discovery,
  })
}

describe('grammaire de Figure — points et non tracés', () => {
  it('trace chaque commune qui porte les deux valeurs, zéro mesuré compris', () => {
    const model = compose()
    expect(model.points.map((point) => point.key)).toEqual(['22001', '22002'])
    expect(model.points[0]).toMatchObject({ x: 0, y: 5.1, territory: { nom: 'Commune A' } })
    expect(model.emptyText).toBeNull()
  })

  it('compte une valeur absente ou masquée « non tracée », jamais zéro', () => {
    const model = compose()
    expect(model.nonTracees.count).toBe(2)
    expect(model.points.some((point) => point.key === '29001' || point.key === '29002')).toBe(false)
    const parTerritoire = Object.fromEntries(model.nonTracees.rows.map((row) => [row.territory.id, row.reasons]))
    expect(parTerritoire['29001']!.join(' ')).toContain('Valeur masquée')
    expect(parTerritoire['29001']!.join(' ')).toContain('Médecin généraliste')
    expect(parTerritoire['29002']!.join(' ')).toContain('Valeur non disponible')
    expect(parTerritoire['29002']!.join(' ')).toContain('65 à 79 ans')
  })

  it('ne borne les axes que des valeurs réellement tracées, zéro compris', () => {
    const model = compose()
    expect(model.axes.x!.minimum).toBe(0)
    expect(model.axes.x!.maximum).toBeGreaterThanOrEqual(21)
    expect(model.axes.y!.maximum).toBeGreaterThanOrEqual(6.2)
  })

  it('englobe le zéro quand une valeur tracée est négative', () => {
    const model = composeFigure({
      spec: spec(),
      reference: atelierReferenceFixture,
      discovery,
      cohorts: [
        cohort(xCell, [['22001', -5, 'measured'], ['22002', 3, 'measured']], bpe),
        cohort(yCell, [['22001', -0.02, 'measured'], ['22002', 0.02, 'measured']], insee),
      ],
    })

    expect(model.axes.x!.minimum).toBeLessThanOrEqual(-5)
    expect(model.axes.x!.maximum).toBeGreaterThanOrEqual(3)
    expect(model.axes.y!.minimum).toBeLessThanOrEqual(-2)
    expect(model.axes.y!.maximum).toBeGreaterThanOrEqual(2)
  })

  it('ne produit jamais un domaine vide quand toutes les valeurs sont nulles', () => {
    const model = composeFigure({
      spec: spec(),
      reference: atelierReferenceFixture,
      discovery,
      cohorts: [
        cohort(xCell, [['22001', 0, 'measured'], ['22002', 0, 'measured']], bpe),
        cohort(yCell, [['22001', 0, 'measured'], ['22002', 0, 'measured']], insee),
      ],
    })

    expect(model.axes.x!.maximum).toBeGreaterThan(model.axes.x!.minimum)
    expect(model.axes.y!.maximum).toBeGreaterThan(model.axes.y!.minimum)
  })

  it('le préréglage est une donnée : le renommer ne change pas le rendu', () => {
    const nuage = compose()
    const autre = compose({ prereglage: 'autre-nom' })
    expect(autre.points).toEqual(nuage.points)
    expect(autre.title).toBe(nuage.title)
  })
})

describe('grammaire de Figure — titre et axes', () => {
  it('engendre le titre depuis ses variables, sans unité', () => {
    const model = compose()
    expect(model.titleGenerated).toBe(true)
    expect(model.title).toBe(
      'Structure par âge · 65 à 79 ans · Femmes selon accès aux équipements · Médecin généraliste · 15 min · Vélo LTS2 · Part',
    )
  })

  it('porte l’unité déclarée dans le titre d’axe par défaut', () => {
    const model = compose()
    expect(model.axes.y!.defaultTitle).toBe('Structure par âge · 65 à 79 ans · Femmes (%)')
    expect(model.axes.y!.title).toBe(model.axes.y!.defaultTitle)
    // L’AEDAR ne déclare pas d’unité de fait : aucun « minutes » volé au temps.
    expect(model.axes.x!.defaultTitle).not.toContain('minutes')
  })

  it('un titre d’axe édité remplace le défaut, et le vider le réinitialise', () => {
    const edited = compose({ texts: { x: 'Mon axe', y: 'Mon autre axe' } })
    expect(edited.axes.x!.title).toBe('Mon axe')
    expect(edited.axes.x!.generated).toBe(false)
    expect(edited.axes.x!.defaultTitle).toBe('Accès aux équipements · Médecin généraliste · 15 min · Vélo LTS2 · Part')

    const reset = compose({ texts: {} })
    expect(reset.axes.x!.title).toBe(reset.axes.x!.defaultTitle)
    expect(reset.axes.x!.generated).toBe(true)
  })

  it('un titre de figure édité remplace le titre engendré, et le vider le réinitialise', () => {
    const edited = compose({ texts: { title: 'Mon titre' } })
    expect(edited.title).toBe('Mon titre')
    expect(edited.titleGenerated).toBe(false)
    expect(compose({ texts: { title: '' } }).titleGenerated).toBe(true)
  })

  it('nomme une valeur sans libellé lecteur et rend une part en pourcentage', () => {
    const densiteCell = { resource: 'densite', coordinates: {} }
    const dpeCell = { resource: 'distribution_dpe', coordinates: { detail: 'A' } }
    const dpeDiscovery: FigureDiscoveryResource[] = [
      {
        resource_id: 'densite', label: 'Densité de population', unit: 'hab/km²',
        cellule: { coordinates: [] },
      },
      {
        resource_id: 'distribution_dpe', label: 'Distribution des étiquettes DPE (A à G)', unit: '%',
        cellule: {
          coordinates: [{ name: 'detail', values: [{ value: 'A', label: 'A', unit: '%' }] }],
        },
      },
    ]
    const model = composeFigure({
      spec: { ...spec(), encodings: { x: densiteCell, y: dpeCell } },
      reference: atelierReferenceFixture,
      discovery: dpeDiscovery,
      cohorts: [
        cohort(densiteCell, [['22001', 100, 'measured'], ['22002', 200, 'measured']], bpe),
        cohort(dpeCell, [['22001', 0.12, 'measured'], ['22002', 0.3, 'measured']], insee),
      ],
    })

    expect(model.title).toBe(
      'Distribution des étiquettes DPE (A à G) : A selon densité de population',
    )
    expect(model.axes.y!.defaultTitle).toBe('Distribution des étiquettes DPE (A à G) : A (%)')
    expect(model.points[0]).toMatchObject({ x: 100, y: 12 })
    expect(model.axes.y!.maximum).toBeGreaterThanOrEqual(30)
  })

  it('chaque élément partagé est montré par défaut et retirable séparément', () => {
    const model = compose()
    expect(model.titleVisible).toBe(true)
    expect(model.subtitleVisible).toBe(false)
    expect(model.axes.x!.visible).toBe(true)
    expect(model.axes.y!.visible).toBe(true)
    expect(model.legend.visible).toBe(true)
    expect(model.sources.visible).toBe(true)
    expect(model.titleAlign).toBe('gauche')
    expect(model.subtitleAlign).toBe('gauche')

    const sansTitre = compose({ display: { ...spec().display, title: false } })
    expect(sansTitre.titleVisible).toBe(false)
    expect(sansTitre.axes.x!.visible).toBe(true)
    expect(sansTitre.legend.visible).toBe(true)

    const sansAxes = compose({ display: { ...spec().display, axisTitles: false } })
    expect(sansAxes.axes.x!.visible).toBe(false)
    expect(sansAxes.axes.y!.visible).toBe(false)

    const sansLegende = compose({ display: { ...spec().display, legend: false } })
    expect(sansLegende.legend.visible).toBe(false)
    expect(sansLegende.legend.entries.length).toBeGreaterThan(0)

    const sansSources = compose({ display: { ...spec().display, sources: false } })
    expect(sansSources.sources.visible).toBe(false)
    expect(sansSources.sources.entries).not.toEqual([])
  })

  it('porte le sous-titre, ses alignements et la légende éditée (#1306)', () => {
    const model = compose({
      display: { ...spec().display, subtitle: true },
      texts: { title: 'Mon titre', subtitle: 'Une précision', legend: 'Communes littorales' },
      alignments: { title: 'centre', subtitle: 'centre' },
    })

    expect(model.subtitle).toBe('Une précision')
    expect(model.subtitleVisible).toBe(true)
    expect(model.titleAlign).toBe('centre')
    expect(model.subtitleAlign).toBe('centre')
    expect(model.legend.entries).toEqual([{ key: 'series', label: 'Communes littorales', marker: 'dot' }])
  })

  it('garde le sous-titre caché tant que le Cahier ne l’affiche pas, même écrit', () => {
    const model = compose({ texts: { subtitle: 'Une précision' } })
    expect(model.subtitle).toBe('Une précision')
    expect(model.subtitleVisible).toBe(false)
  })
})

describe('grammaire de Figure — légende et sources', () => {
  it('nomme la légende par le niveau, en français', () => {
    expect(compose().legend.entries).toEqual([{ key: 'series', label: 'Communes', marker: 'dot' }])
  })

  it('cite les sources des Cellules liées, une fois chacune', () => {
    const model = compose()
    expect(model.sources.entries.map((source) => source.sourceId).sort()).toEqual(['bpe', 'insee-rp'])
    expect(figureSources(spec(), cohorts).map((source) => source.name).sort()).toEqual([
      'BPE — INSEE', 'INSEE — Recensement',
    ])
  })

  it('rend un message honnête quand aucun territoire ne porte les deux valeurs', () => {
    const model = composeFigure({
      spec: spec(),
      reference: atelierReferenceFixture,
      cohorts: [cohort(xCell, [['22001', null, 'suppressed']], bpe), cohort(yCell, [['22001', null, 'suppressed']], insee)],
      discovery,
    })
    expect(model.points).toEqual([])
    expect(model.emptyText).not.toBeNull()
    expect(model.nonTracees.count).toBe(4)
  })

  it('garde le libellé et l’ordre des sources déclarées quand les valeurs arrivent (#1305)', () => {
    const declaredDiscovery: FigureDiscoveryResource[] = [
      { resource_id: 'structure_age', theme_id: 'demographie', label: 'Structure', unit: '%', sources: ['age_detail'] },
      { resource_id: 'densite', theme_id: 'demographie', label: 'Densité', unit: 'hab/km²', sources: ['serie_historique'] },
    ]
    const declaredMetadata = {
      demographie: {
        theme: 'demographie', label: 'Démographie', subgroups: [], indicator_keys: [],
        sources: { structure_age: 'age_detail', densite: 'serie_historique' },
        indicator_labels: {}, detail_labels: {}, param_labels: {},
        source_records: {
          age_detail: {
            dataset: 'INSEE — Recensement', publisher: 'INSEE', url: 'https://www.insee.fr',
            licence: 'Licence Ouverte', vintage: '2023', freshness: '',
            vintages: [{ id: 'age_detail', version: '2023', dateReference: '2023-01-01', datePublication: '2026-06-30' }],
          },
          serie_historique: {
            dataset: 'IGN — Série historique', publisher: 'IGN', url: '', licence: '',
            vintage: '2022', freshness: '',
            vintages: [{ id: 'serie_historique', version: '2022', dateReference: '2022-01-01', datePublication: '2025-06-30' }],
          },
        },
      } as unknown as ThemeMetadata,
    }
    const declaredSpec: CahierFigureSpec = {
      ...spec(),
      encodings: {
        x: { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } },
        y: { resource: 'densite', coordinates: { annee: '2022' } },
      },
    }
    const declaredOnly = cahierSources([declaredSpec], [], declaredDiscovery, declaredMetadata)
    const served = [
      cohort({ resource: 'densite', coordinates: { annee: '2022' } },
        [['22001', 5, 'measured']],
        { sourceId: 'serie_historique', name: 'IGN — Série historique', vintageId: 'v2', version: '2022' } as typeof bpe),
      cohort({ resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } },
        [['22001', 0.1, 'measured']],
        { sourceId: 'age_detail', name: 'INSEE — Recensement', vintageId: 'v1', version: '2023' } as typeof bpe),
    ]
    const withValues = cahierSources([declaredSpec], served, declaredDiscovery, declaredMetadata)

    expect(declaredOnly.map(sourceTexte)).toEqual(['INSEE (2023)', 'IGN (2022)'])
    expect(withValues.map(sourceTexte)).toEqual(declaredOnly.map(sourceTexte))
    expect(withValues.map((source) => source.sourceId)).toEqual(declaredOnly.map((source) => source.sourceId))
  })
})

describe('grammaire de Figure - échelle de couleur numérique (#1336)', () => {
  const seq = (extra: Record<string, unknown> = {}) => ({
    preset: 'personnalise', mode: 'classes' as const, classes: 4 as const, colors: ['#ffffff', '#000000'], ...extra,
  })
  const div = (extra: Record<string, unknown> = {}) => ({
    preset: 'personnalise', mode: 'classes' as const, classes: 4 as const,
    colors: ['#000000', '#808080', '#ffffff'], center: { kind: 'zero' as const }, ...extra,
  })
  const values = (...v: number[]) => new Map(v.map((x, i) => [`k${i}`, x] as const))

  it('calcule des classes à intervalles égaux sur min/max des valeurs montrées uniquement', async () => {
    const { computeNumericColourScale } = await import('../cahier/figure/grammar')
    const v = values(10, 20, 30, 50)
    const out = computeNumericColourScale(v, seq(), 'Test')!
    expect(out.bounds).toEqual([10, 20, 30, 40, 50])
    expect(out.legend.bands.map((b) => [b.from, b.to])).toEqual([[10, 20], [20, 30], [30, 40], [40, 50]])
    expect(out.legend.bands[0]!.label).toBe('10 → 20')
    // Les bornes sont les graduations de la barre, à parts égales.
    expect(out.legend.ticks).toEqual([10, 20, 30, 40, 50])
    expect(out.legend.tickPositions).toEqual([0, 0.25, 0.5, 0.75, 1])
    // No extra values influence bounds.
    const out2 = computeNumericColourScale(new Map([['x', 50], ['y', 10]]), seq(), 'Test')!
    expect(out2.bounds).toEqual([10, 20, 30, 40, 50])
  })

  it('nombre de classes libre 3–10 (#1391 retour) : 10 classes rendent 10 bandes, 3 classes divergentes gardent le centre en borne', async () => {
    const { computeNumericColourScale, echelleNumerique } = await import('../cahier/figure/grammar')
    const v = values(0, 10, 20)
    const dix = computeNumericColourScale(v, {
      preset: 'chaine', kind: 'sequentielle', mode: 'classes', classes: 10, colors: ['#ffffff', '#000000'],
    }, 'Test')!
    expect(dix.legend.bands).toHaveLength(10)
    expect(dix.bounds).toHaveLength(11)
    expect(dix.bounds[0]).toBe(0)
    expect(dix.bounds.at(-1)).toBe(20)
    expect(dix.legend.ticks).toHaveLength(11)
    expect(echelleNumerique(0, 20, {
      preset: 'chaine', kind: 'sequentielle', mode: 'classes', classes: 10, colors: ['#ffffff', '#000000'],
    }).colors).toHaveLength(10)

    const trois = computeNumericColourScale(new Map([['a', -10], ['b', 0], ['c', 10]]), {
      preset: 'chaine', kind: 'divergente', mode: 'classes', classes: 3,
      colors: ['#000000', '#808080', '#ffffff'], center: { kind: 'milieu' },
    }, 'Test')!
    expect(trois.legend.bands).toHaveLength(3)
    expect(trois.bounds).toHaveLength(4)
    // Le centre (milieu de l'étendue = 0) reste une borne de classe, au moins une classe par côté.
    expect(trois.bounds).toContain(0)
    expect(trois.legend.bands[0]!.to).toBeLessThanOrEqual(0)
    expect(trois.legend.bands.at(-1)!.from).toBeGreaterThanOrEqual(0)
  })

  it('en classes un point porte la couleur de sa classe ; en continu, celle de sa valeur', async () => {
    const { computeNumericColourScale } = await import('../cahier/figure/grammar')
    const v = values(10, 14, 26, 50)
    const classes = computeNumericColourScale(v, seq(), 'Test')!
    const bandColor = (i: number) => classes.legend.bands[i]!.color
    expect(classes.pointColors.get('k0')).toBe(bandColor(0))
    expect(classes.pointColors.get('k1')).toBe(bandColor(0))
    expect(classes.pointColors.get('k2')).toBe(bandColor(1))
    expect(classes.pointColors.get('k3')).toBe(bandColor(3))
    const continu = computeNumericColourScale(v, seq({ mode: 'continu' }), 'Test')!
    expect(continu.pointColors.get('k0')).not.toBe(continu.pointColors.get('k1'))
  })

  it('une seule source de couleurs : barre de la boîte à outils = cases de la légende = remplissage des points', async () => {
    const { computeNumericColourScale, echelleNumerique } = await import('../cahier/figure/grammar')
    const { PRESETS_ECHELLES } = await import('../cahier/figure/echellesCouleur')
    const v = values(-5, 2, 7, 20)
    for (const preset of PRESETS_ECHELLES) {
      for (const classes of [4, 5, 6] as const) {
        const scale = {
          preset: preset.id, mode: 'classes' as const, classes,
          ...(preset.kind === 'divergente' ? { center: { kind: 'milieu' as const } } : {}),
        }
        const rendu = computeNumericColourScale(v, scale, 'T')!
        const barre = echelleNumerique(-5, 20, scale)
        expect(rendu.legend.colors).toEqual(barre.colors)
        for (const color of rendu.pointColors.values()) expect(barre.colors).toContain(color)
      }
      // Continu : la rampe de la barre est celle de la légende.
      const scale = {
        preset: preset.id, mode: 'continu' as const, classes: 5 as const,
        ...(preset.kind === 'divergente' ? { center: { kind: 'milieu' as const } } : {}),
      }
      const rendu = computeNumericColourScale(v, scale, 'T')!
      const barre = echelleNumerique(-5, 20, scale)
      expect(rendu.legend.colors).toEqual(barre.colors)
      expect(barre.colors).toHaveLength(24)
    }
  })

  it('une étendue nulle donne une seule classe à cette valeur, jamais des bornes inventées', async () => {
    const { computeNumericColourScale, echelleNumerique } = await import('../cahier/figure/grammar')
    const out = computeNumericColourScale(new Map([['a', 7], ['b', 7]]), seq(), 'T')!
    expect(out.bounds).toEqual([7, 7])
    expect(out.legend.bands).toHaveLength(1)
    expect(out.legend.bands[0]!.label).toBe('7')
    expect(out.legend.ticks).toEqual([7])
    expect(new Set(out.pointColors.values()).size).toBe(1)
    const barre = echelleNumerique(7, 7, seq())
    expect(barre.colors).toHaveLength(1)
    expect(barre.tickLabels).toEqual(['7'])
  })

  it('recolorer un modèle donne le même résultat qu une recomposition complète', async () => {
    const { composeFigure, recolourFigure } = await import('../cahier/figure/grammar')
    const avant: CahierFigureSpec = spec({
      encodings: { x: xCell, y: yCell, colour: xCell },
      colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 5 } },
    })
    const base = composeFigure({ spec: avant, reference: atelierReferenceFixture, cohorts, discovery })
    const apres: CahierFigureSpec = {
      ...avant,
      colours: { scale: { preset: 'corail-indigo', mode: 'classes', classes: 6, center: { kind: 'zero' } } },
    }
    const recolore = recolourFigure(base, apres)!
    const complet = composeFigure({ spec: apres, reference: atelierReferenceFixture, cohorts, discovery })
    expect(recolore.points.map((point) => point.fill)).toEqual(complet.points.map((point) => point.fill))
    expect(recolore.colourLegend).toEqual(complet.colourLegend)
    expect(recolore.legend.entries).toEqual(complet.legend.entries)
  })

  describe('divergente : le milieu est toujours une borne de classe (décision du 2026-12-08)', () => {
    it('milieu dans l\'étendue : classes réparties au prorata, milieu en borne, intervalles égaux de chaque côté', async () => {
      const { computeNumericColourScale } = await import('../cahier/figure/grammar')
      const out = computeNumericColourScale(values(-10, 5, 30), div(), 'T')!
      expect(out.bounds).toEqual([-10, 0, 10, 20, 30]) // 10 vs 30 d'étendue : 1 classe dessous, 3 dessus
      expect(out.legend.bands.map((b) => [b.from, b.to])).toEqual([[-10, 0], [0, 10], [10, 20], [20, 30]])
    })

    it('le nombre total de classes est conservé et chaque côté en a au moins une', async () => {
      const { classBounds } = await import('../cahier/figure/grammar')
      for (const classes of [2, 3, 5, 9]) {
        for (const [min, max] of [[-10, 10], [-0.1, 100], [-100, 0.1], [-3, 40]] as const) {
          const bounds = classBounds(min, max, classes, 0)
          expect(bounds).toHaveLength(classes + 1)
          expect(bounds[0]).toBe(min)
          expect(bounds.at(-1)).toBe(max)
          const split = bounds.indexOf(0)
          expect(split).toBeGreaterThanOrEqual(1)
          expect(split).toBeLessThanOrEqual(classes - 1)
        }
      }
      const five = classBounds(-10, 10, 5, 0) // 10 vs 10 d'étendue : 3 dessous (arrondi de 2,5), 2 dessus
      ;[-10, -20 / 3, -10 / 3, 0, 5, 10].forEach((expected, i) => expect(five[i]).toBeCloseTo(expected))
    })

    it('le milieu par défaut est le milieu de l\'étendue : avec 5 classes la 3e est neutre', async () => {
      const { computeNumericColourScale, echelleNumerique } = await import('../cahier/figure/grammar')
      const v = values(0, 4, 10)
      const out = computeNumericColourScale(v, div({ classes: 5, center: { kind: 'milieu' } }), 'T')!
      // (0 + 10) / 2 = 5 : borne de classe, 3 classes dessous (5 × 0,5 arrondi à 3).
      expect(out.bounds[3]).toBe(5)
      expect(out.legend.note).toBeUndefined()
      const barre = echelleNumerique(0, 10, div({ classes: 5, center: { kind: 'milieu' } }))
      expect(barre.colors[2]).toBe('#808080') // la 3e classe porte exactement le Milieu
    })

    it('milieu en bout d\'étendue ou hors étendue : un seul côté, toutes les classes dessus', async () => {
      const { classBounds, computeNumericColourScale } = await import('../cahier/figure/grammar')
      expect(classBounds(0, 40, 4, 0)).toEqual([0, 10, 20, 30, 40])
      expect(classBounds(10, 50, 4, 0)).toEqual([10, 20, 30, 40, 50])
      expect(classBounds(10, 50, 4, 100)).toEqual([10, 20, 30, 40, 50])
      const out = computeNumericColourScale(values(10, 50), div({ center: { kind: 'zero' } }), 'T')!
      // Tout au-dessus du milieu : de « Milieu » vers « Haut », jamais un « Bas ».
      expect(out.pointColors.get('k0')).not.toBe('#000000')
      expect(out.legend.tickLabels).toEqual(['10', '20', '30', '40', '50'])
    })

    it('milieu typé : borne de classe, « Seuil choisi » avec l\'unité, couleurs Bas → Milieu → Haut', async () => {
      const { computeNumericColourScale } = await import('../cahier/figure/grammar')
      const out = computeNumericColourScale(values(0, 10, 30), div({ classes: 4, center: { kind: 'value', value: 10 } }), 'T', '%')!
      // 10 vs 20 d'étendue sur 4 classes : 1 dessous, 3 dessus.
      expect(out.bounds).toHaveLength(5)
      expect(out.bounds[1]).toBe(10)
      expect(out.bounds[2]).toBeCloseTo(50 / 3)
      expect(out.legend.note).toBe('Seuil choisi : 10 %')
      expect(out.legend.bands[0]!.to).toBe(10)
      expect(out.legend.bands[1]!.from).toBe(10)
    })

    it('continu : rampe par morceaux, Bas au min, Milieu au milieu, Haut au max', async () => {
      const { computeNumericColourScale } = await import('../cahier/figure/grammar')
      const out = computeNumericColourScale(values(-10, 30), div({ mode: 'continu' }), 'T')!
      expect(out.legend.colors[0]).toBe('#000000')
      expect(out.legend.colors.at(-1)).toBe('#ffffff')
      expect(out.legend.colors[6]).toBe('#808080') // 6 teintes sur 24 : le quart de l'étendue est dessous
      expect(out.legend.ticks).toEqual([-10, 0, 30])
      expect(out.legend.tickPositions).toEqual([0, 0.25, 1])
      expect(out.pointColors.get('k0')).toBe('#000000')
      expect(out.pointColors.get('k1')).toBe('#ffffff')
    })

    it('continu : le milieu d\'une divergente est une graduation ; une séquentielle garde min/max', async () => {
      const { computeNumericColourScale } = await import('../cahier/figure/grammar')
      const v = values(0, 10, 20)
      const out = computeNumericColourScale(v, div({ mode: 'continu', center: { kind: 'value', value: 10 } }), 'T')!
      expect(out.legend.ticks).toEqual([0, 10, 20])
      expect(out.legend.tickPositions).toEqual([0, 0.5, 1])
      const sequentielle = computeNumericColourScale(v, seq({ mode: 'continu' }), 'T')!
      expect(sequentielle.legend.ticks).toEqual([0, 20])
      expect(sequentielle.legend.tickPositions).toBeUndefined()
    })
  })

  it('la légende numérique a pour titre le texte de légende de la Figure, éditable comme les autres', async () => {
    const { textesParDefautDeFigure } = await import('../cahier/figure/defaultTexts')
    const { computeNumericColourScale } = await import('../cahier/figure/grammar')
    const scale = { preset: 'personnalise', mode: 'classes' as const, classes: 4 as const, colors: ['#ffffff', '#000000'] }
    const legend = computeNumericColourScale(new Map([['a', 1], ['b', 9]]), scale, 'Densité')!.legend
    const model = { legend: { entries: [{ key: 'series', label: 'Communes', marker: 'dot' }] }, colourLegend: legend } as never
    expect(textesParDefautDeFigure(model, [], { loading: false }).figureLegend).toBe('Densité')
    expect(textesParDefautDeFigure(model, [], { loading: false, ecrit: { legend: true } }).figureLegend).toBe('')
  })
})

