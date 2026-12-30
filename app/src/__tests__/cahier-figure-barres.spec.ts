import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * La Figure de Barres (#1369) : modèle composé depuis ses entrées seulement.
 *
 * Une barre est une Cellule ou une pile ; chaque Cellule se lit au territoire
 * qu'elle déclare (le Cahier par défaut, sa région sans Cahier, un fixe choisi).
 * Une absence n'est jamais un zéro : la barre garde sa place et son nom.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { composeFigure } from '../cahier/figure/grammar'
import { entreesLegendeBarres, prefixeCommun, sansPrefixe } from '../cahier/figure/barres/modele'
import { LONGUEUR_MAX_LIBELLE, tronquerLibelle } from '../cahier/figure/core/noms'
import { paletteCategorielleFigure } from '../cahier/figure/couleurFigure'
import { categoriesFigure } from '../cahier/figure/couleurFigure'
import { textesParDefautDeFigure } from '../cahier/figure/defaultTexts'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import { figurePourPrereglage } from '../cahier/figure/prereglages'
import type { CahierFigureSpec, FigureBar, FigureBarsSpec } from '../cahier/figure/types'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const voiture = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }
const velo = { resource: 'acces_velo', coordinates: { mode: 'velo' } }
const age = { resource: 'structure_age', coordinates: { detail: '65-79' } }

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'acces_voiture', label: 'Accès en voiture', unit: '%',
    cellule: {
      coordinates: [{ name: 'mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] }],
      default_point: { mode: 'voiture' },
    },
  },
  {
    resource_id: 'acces_velo', label: 'Accès à vélo', unit: '%',
    cellule: {
      coordinates: [{ name: 'mode', values: [{ value: 'velo', label: 'Vélo', unit: '%' }] }],
      default_point: { mode: 'velo' },
    },
  },
  {
    resource_id: 'structure_age', label: 'Structure par âge', unit: 'ans',
    cellule: {
      coordinates: [{ name: 'detail', values: [{ value: '65-79', label: '65 à 79 ans', unit: 'ans' }] }],
      default_point: { detail: '65-79' },
    },
  },
]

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
    values: rows.map(([territory, value]) => ({
      territory,
      type: level,
      nom: territory,
      value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 'src', name: 'Source de test', vintageId: '2026-v1' }],
    })),
  }
}

const cohorts: AdmittedCohort[] = [
  cohorte(voiture, 'commune', [['22001', 50], ['22002', 25], ['29001', null]]),
  cohorte(velo, 'commune', [['22001', 20], ['22002', 10], ['29001', null]]),
  cohorte(age, 'commune', [['22001', 40], ['22002', 30]]),
  cohorte(voiture, 'region', [['53', 60]]),
]

const cahier: Territoire = atelierReferenceFixture.find((t) => t.territoire === '22001')!

function barre(cell: FigureBar['segments'][number]['cell'], territory?: FigureBar['segments'][number]['territory']): FigureBar {
  return { segments: [{ cell, territory: territory ?? { kind: 'cahier' } }] }
}

/** Les barres d'un fixture : la liste plate devient des groupes singletons (#1452). */
type BarsOverride = Omit<Partial<FigureBarsSpec>, 'bars'> & { bars?: FigureBar[] }

function bars(override: BarsOverride = {}): FigureBarsSpec {
  const { bars: liste, ...reste } = override
  return {
    bars: (liste ?? [barre(voiture)]).map((b) => ({ barres: [b] })),
    orientation: 'colonnes',
    sort: 'manuel',
    percentScale: false,
    nameSource: 'cellule',
    ...reste,
  }
}

function spec(override: Partial<CahierFigureSpec> = {}, barsOverride: BarsOverride = {}): CahierFigureSpec {
  return {
    ...figurePourPrereglage('barres', 'commune')!,
    bars: bars(barsOverride),
    ...override,
  }
}

function compose(
  specValue: CahierFigureSpec = spec(),
  options: { cahierTerritory?: Territoire | null; cohorts?: AdmittedCohort[] } = {},
) {
  return composeFigure({
    spec: resoudreSpecFigure(specValue, LISTE_CONDITIONS_VIDE),
    reference: atelierReferenceFixture,
    cohorts: options.cohorts ?? cohorts,
    discovery,
    cahierTerritory: options.cahierTerritory === undefined ? cahier : options.cahierTerritory,
  })
}

describe('Figure de Barres — valeurs et territoires', () => {
  it('lit chaque Cellule au territoire du Cahier, en affichage (un % reste un %)', () => {
    const model = compose()
    expect(model.bars!.bars).toHaveLength(1)
    expect(model.bars!.bars[0]).toMatchObject({ name: 'Accès en voiture · Voiture', total: 50, missing: false })
    expect(model.bars!.bars[0]!.segments[0]).toMatchObject({ value: 50, reason: null, unit: '%' })
    expect(model.bars!.unit).toBe('%')
    expect(model.mark).toBe('bar')
  })

  it('suit le Cahier : changer son territoire change la valeur, sans Cahier c’est la région de la référence', () => {
    const communeB = atelierReferenceFixture.find((t) => t.territoire === '22002')!
    expect(compose(spec(), { cahierTerritory: communeB }).bars!.bars[0]!.total).toBe(25)
    const sansCahier = compose(spec(), { cahierTerritory: null })
    expect(sansCahier.bars!.bars[0]!.total).toBe(60)
    expect(sansCahier.bars!.bars[0]!.territory).toMatchObject({ id: '53', nom: 'Bretagne', type: 'region' })
  })

  it('un territoire fixé ne suit pas le Cahier, et se lit à son niveau', () => {
    const fixe = barre(voiture, { kind: 'fixed', type: 'region', id: '53' })
    const model = compose(spec({ bars: bars({ bars: [fixe, barre(velo)] }) }))
    expect(model.bars!.bars.map((b) => [b.territory?.id, b.total])).toEqual([['53', 60], ['22001', 20]])
  })

  it('une barre sans valeur garde sa place et son nom, jamais un zéro', () => {
    const model = compose(
      spec({ bars: bars({ bars: [barre(voiture), barre(age)] }) }),
      { cahierTerritory: atelierReferenceFixture.find((t) => t.territoire === '29001')! },
    )
    const seconde = model.bars!.bars[1]!
    expect(seconde.missing).toBe(true)
    expect(seconde.total).toBeNull()
    expect(seconde.name).toContain('Structure par âge')
    expect(seconde.segments[0]!.value).toBeNull()
    expect(seconde.segments[0]!.reason).toBeTruthy()
    expect(model.nonTracees.count).toBe(2)
  })

  it('une valeur masquée reste absente, jamais zéro', () => {
    const modele = compose(spec(), { cahierTerritory: atelierReferenceFixture.find((t) => t.territoire === '29001')! })
    expect(modele.bars!.bars[0]!.missing).toBe(true)
    expect(modele.bars!.bars[0]!.segments[0]!.value).toBeNull()
  })

  it('rien d’available : toutesIndisponibles et le texte honnête du Cahier', () => {
    const model = compose(spec({ bars: bars({ bars: [barre({ resource: 'inconnu', coordinates: {} })] }) }))
    expect(model.bars!.toutesIndisponibles).toBe(true)
    expect(model.bars!.emptyText).toBe('Données non disponibles pour ce territoire.')
    expect(model.emptyText).toBe('Données non disponibles pour ce territoire.')
  })
})

describe('Figure de Barres — piles, tri, noms et couleurs', () => {
  it('une pile additionne ses segments et chaque part est du total', () => {
    const pile: FigureBar = { segments: [{ cell: voiture, territory: { kind: 'cahier' } }, { cell: velo, territory: { kind: 'cahier' } }] }
    const model = compose(spec({ bars: bars({ bars: [pile] }) }))
    const modelBarre = model.bars!.bars[0]!
    expect(modelBarre.total).toBe(70)
    expect(modelBarre.segments.map((s) => s.value)).toEqual([50, 20])
    expect(modelBarre.segments[0]!.fraction).toBeCloseTo(50 / 70)
    expect(modelBarre.segments[1]!.fraction).toBeCloseTo(20 / 70)
  })

  it('un segment absent n’est pas dessiné mais il est signalé dans la légende', () => {
    const pile: FigureBar = { segments: [{ cell: voiture, territory: { kind: 'cahier' } }, { cell: age, territory: { kind: 'cahier' } }] }
    const model = compose(spec({ bars: bars({ bars: [pile] }) }), { cahierTerritory: atelierReferenceFixture.find((t) => t.territoire === '29001')! })
    const segment = model.bars!.bars[0]!.segments[1]!
    expect(segment.value).toBeNull()
    expect(model.bars!.bars[0]!.total).toBeNull()
    const legende = model.bars!.legend.find((entry) => entry.categoryKey === segment.key)!
    expect(legende.missing).toBe(true)
  })

  it('trie par total décroissant puis croissant, les barres sans valeur toujours en dernier', () => {
    const liste = [barre(velo), barre({ resource: 'inconnu', coordinates: {} }), barre(voiture)]
    const descendant = compose(spec({ bars: bars({ bars: liste, sort: 'descendant' }) })).bars!.bars
    expect(descendant.map((b) => b.total)).toEqual([50, 20, null])
    const ascendant = compose(spec({ bars: bars({ bars: liste, sort: 'ascendant' }) })).bars!.bars
    expect(ascendant.map((b) => b.total)).toEqual([20, 50, null])
    const manuel = compose(spec({ bars: bars({ bars: liste, sort: 'manuel' }) })).bars!.bars
    expect(manuel.map((b) => b.sourceIndex)).toEqual([0, 1, 2])
  })

  it('le nom écrit par l’auteur sur une barre (par id) remplace l’auto ; sans surcharge, l’auto reste', () => {
    const model = compose(spec({
      bars: bars({
        bars: [barre(voiture), barre(velo)],
        labels: { 'barre-1': 'Mon vélo maison' },
      }),
    })).bars!
    expect(model.bars[1]!.name).toBe('Mon vélo maison')
    expect(model.bars[1]!.customLabel).toBe(true)
    expect(model.bars[1]!.defaultName).toBe('à vélo · Vélo')
    expect(model.bars[0]!.customLabel).toBeUndefined()
    expect(model.bars[0]!.name).toBe('en voiture · Voiture')
  })

  it('« Étiquettes inclinées » se rend dans le modèle, éteinte par défaut', () => {
    expect(compose(spec()).bars!.inclineLabels).toBe(false)
    expect(compose(spec({}, { inclineLabels: true })).bars!.inclineLabels).toBe(true)
  })

  it('le nom vient de la Cellule ou du Territoire ; la couleur suit encodings.colour (#1539)', () => {
    const deux = [barre(voiture), barre(velo)]
    const parCellule = compose(spec({ bars: bars({ bars: deux, nameSource: 'cellule' }) })).bars!
    const parTerritoireNom = compose(spec({ bars: bars({ bars: deux, nameSource: 'territoire' }) })).bars!
    // La part commune des noms monte dans le titre d'axe ; chaque barre garde la sienne.
    expect(parCellule.sharedName).toBe('Accès')
    expect(parCellule.bars[0]!.name).toBe('en voiture · Voiture')
    expect(parCellule.bars[1]!.name).toBe('à vélo · Vélo')
    expect(parTerritoireNom.bars[0]!.name).toBe('Commune A')
    // #1539: couleur découplée du nom — portée par encodings.colour.
    const couleurCellule = compose(spec({ encodings: { colour: { kind: 'source', par: 'cellule' } }, bars: bars({ bars: deux, nameSource: 'territoire' }) })).bars!
    const couleurTerritoire = compose(spec({ encodings: { colour: { kind: 'source', par: 'territoire' } }, bars: bars({ bars: deux, nameSource: 'cellule' }) })).bars!
    // Source indicateur : deux Cellules, deux couleurs. Source territoire : même territoire, même couleur.
    expect(couleurCellule.bars[0]!.segments[0]!.fill).not.toBe(couleurCellule.bars[1]!.segments[0]!.fill)
    expect(couleurTerritoire.bars[0]!.segments[0]!.fill).toBe(couleurTerritoire.bars[1]!.segments[0]!.fill)
  })

  it('les couleurs par défaut sont celles du Nuage, et une couleur enregistrée par catégorie s’applique barre et légende (#1369)', () => {
    const palette = paletteCategorielleFigure()
    const defaut = compose(spec({ bars: bars({ bars: [barre(voiture), barre(velo)] }) })).bars!
    expect(defaut.bars[0]!.segments[0]!.fill).toBe(palette[0])
    expect(defaut.bars[1]!.segments[0]!.fill).toBe(palette[1])
    expect(defaut.legend.map((e) => e.color)).toEqual([palette[0], palette[1]])

    const cleVoiture = cellKey(voiture)
    const personnalise = compose(spec({
      colours: { categories: { [cleVoiture]: '#123456' } },
      bars: bars({ bars: [barre(voiture), barre(velo)] }),
    })).bars!
    expect(personnalise.bars[0]!.segments[0]!.fill).toBe('#123456')
    expect(personnalise.legend.find((e) => e.categoryKey === cleVoiture)?.color).toBe('#123456')
    expect(personnalise.bars[1]!.segments[0]!.fill).toBe(palette[1])
  })

  it('source Territoire : les catégories sont nommées par la référence, jamais par code ; au retour à Indicateur, la liste suit (#1369 r7)', () => {
    const deuxTerritoires = [
      barre(voiture, { kind: 'fixed', type: 'commune', id: '22001' }),
      barre(voiture, { kind: 'fixed', type: 'region', id: '53' }),
    ]
    const specTerritoire = spec({
      // #1539: source de couleur portée par encodings.colour.
      encodings: { colour: { kind: 'source', par: 'territoire' } },
      colours: { categories: { '22001': '#123456' } },
      bars: bars({ bars: deuxTerritoires }),
    })
    const modelTerritoire = compose(specTerritoire)
    expect(modelTerritoire.bars!.legend.map((e) => [e.categoryKey, e.label])).toEqual([
      ['22001', 'Commune A'],
      ['53', 'Bretagne'],
    ])
    expect(categoriesFigure(specTerritoire, modelTerritoire)).toEqual([
      { key: '22001', label: 'Commune A', color: '#123456' },
      { key: '53', label: 'Bretagne', color: modelTerritoire.bars!.legend[1]!.color },
    ])

    const specIndicateur = spec({
      colours: { categories: { '22001': '#123456' } },
      bars: bars({ bars: deuxTerritoires }),
    })
    const modelIndicateur = compose(specIndicateur)
    const categories = categoriesFigure(specIndicateur, modelIndicateur)
    expect(categories.map((c) => c.key)).toEqual([cellKey(voiture)])
    expect(categories.map((c) => c.label)).not.toContain('22001')
    // La couleur stockée pour l'ancien territoire reste dans la spec, non listée.
    expect(specIndicateur.colours?.categories).toEqual({ '22001': '#123456' })
  })

  it('deux Cellules de même unité ont deux couleurs ; la légende porte le nom de chaque segment', () => {
    const model = compose(spec({ bars: bars({ bars: [barre(voiture), barre(velo)] }) }))
    const [a, b] = model.bars!.bars
    expect(a!.segments[0]!.fill).not.toBe(b!.segments[0]!.fill)
    expect(model.bars!.legend).toHaveLength(2)
  })
})

describe('Figure de Barres — échelle, repère et options', () => {
  it('l’échelle 0–100 % fixe l’axe et ses graduations', () => {
    const model = compose(spec({}, { percentScale: true }))
    expect(model.bars!.maximum).toBe(100)
    expect(model.bars!.minimum).toBe(0)
    expect(model.bars!.ticks).toEqual([0, 25, 50, 75, 100])
  })

  it('sans échelle pourcent, l’axe couvre les totaux et le repère', () => {
    const model = compose(spec({}, { reperes: { y: { value: 180, label: 'Cible' } } }))
    expect(model.bars!.maximum).toBeGreaterThanOrEqual(180)
    expect(model.bars!.maximum).toBeLessThan(1000)
  })

  it('le repère rend sa valeur, son libellé et son axe de mesure ; l’autre emplacement est ignoré (#1369 r15)', () => {
    const model = compose(spec({}, { reperes: { y: { value: 42, label: ' Moyenne ' } } }))
    expect(model.bars!.repere).toEqual({ value: 42, label: 'Moyenne', axis: 'y' })
    expect(compose(spec({}, { orientation: 'lignes', reperes: { x: { value: 42 } } })).bars!.repere!.axis).toBe('x')
    // Un repère rangé sur l'autre axe n'est pas dessiné pour cette orientation.
    expect(compose(spec({}, { reperes: { x: { value: 42 } } })).bars!.repere).toBeNull()
    expect(compose(spec()).bars!.repere).toBeNull()
  })

  it('sans libellé écrit, le repère résolu ne porte aucun libellé : la ligne seule se dessine (#1369)', () => {
    expect(compose(spec({}, { reperes: { y: { value: 60 } } })).bars!.repere).toEqual({ value: 60, axis: 'y' })
    expect(compose(spec({}, { reperes: { y: { value: 60, label: '   ' } } })).bars!.repere!.label).toBeUndefined()
  })

  it('un repère variable se lit comme un segment lié au Cahier, région par défaut comprise (#1369 r16)', () => {
    // Cahier = 22001 : voiture y vaut 0,5 → 50 en affichage %.
    expect(compose(spec({}, { reperes: { y: { cellule: voiture } } })).bars!.repere)
      .toEqual({ value: 50, axis: 'y' })
    // Sans Cahier : la région de la référence (53) fait foi, comme les barres.
    expect(compose(spec({}, { reperes: { y: { cellule: voiture } } }), { cahierTerritory: null }).bars!.repere)
      .toEqual({ value: 60, axis: 'y' })
    // Valeur absente sur le territoire focal : rien n'est dessiné.
    const communeC = atelierReferenceFixture.find((t) => t.territoire === '29001')!
    expect(compose(spec({}, { reperes: { y: { cellule: velo } } }), { cahierTerritory: communeC }).bars!.repere).toBeNull()
  })

  it('les lignes gardent toutes les barres ; seule l’orientation change', () => {
    const colonnes = compose(spec({}, { orientation: 'colonnes' }))
    const lignes = compose(spec({}, { orientation: 'lignes' }))
    expect(colonnes.bars!.orientation).toBe('colonnes')
    expect(lignes.bars!.orientation).toBe('lignes')
    expect(lignes.bars!.bars.map((b) => b.key)).toEqual(colonnes.bars!.bars.map((b) => b.key))
    // En Lignes, les catégories sont sur Y et la valeur sur X ; en Colonnes, l'inverse.
    expect(lignes.axes.y!.defaultTitle).toBe('')
    expect(lignes.axes.x!.defaultTitle).toBe('%')
    expect(colonnes.axes.x!.defaultTitle).toBe('')
    expect(colonnes.axes.y!.defaultTitle).toBe('%')
  })

  it('le titre par défaut est la part commune des libellés, sans séparateur de fin', () => {
    const model = compose(spec({ bars: bars({ bars: [barre(voiture), barre(velo)] }) }))
    expect(model.title).toBe('Accès')
    expect(model.bars!.sharedName).toBe('Accès')
  })

  it('deux barres au même nom se distinguent par leur territoire, et seulement celles-là', () => {
    const model = compose(spec({ bars: bars({ bars: [
      barre(voiture),
      barre(velo),
      barre(voiture, { kind: 'fixed', type: 'region', id: '53' }),
    ] }) }))
    const noms = model.bars!.bars.map((b) => b.name)
    expect(noms).toContain('en voiture · Voiture · Commune A')
    expect(noms).toContain('en voiture · Voiture · Bretagne')
    expect(noms).toContain('à vélo · Vélo')
  })

  it('la légende ne répète pas une couleur : une entrée par Cellule, même en groupes (#1452)', () => {
    const model = compose(spec({ bars: bars({ bars: [
      barre(voiture),
      barre(voiture, { kind: 'fixed', type: 'region', id: '53' }),
    ] }) }))
    expect(model.bars!.legend).toHaveLength(1)
    expect(model.legend.entries).toHaveLength(1)
  })

  it('pas de texte de légende joint pour les Barres (#1369 r7) : la légende est rendue entrée par entrée', () => {
    const model = compose(spec({ bars: bars({ bars: [barre(voiture), barre(velo)] }) }))
    expect(textesParDefautDeFigure(model, [], { loading: false }).figureLegend).toBe('')
    const entrees = entreesLegendeBarres(model.bars!.legend)
    expect(entrees).toHaveLength(2)
    expect(entrees.every((e) => e.marker === 'square')).toBe(true)
  })

  it('une entrée absente est signalée dans SON libellé de légende', () => {
    const model = compose(spec({ bars: bars({ bars: [barre(voiture), barre(velo)] }) }),
      { cahierTerritory: atelierReferenceFixture.find((t) => t.territoire === '29001')! })
    const absente = model.legend.entries.find((e) => e.key === cellKey(velo))!
    expect(absente.label).toContain('Vélo')
    expect(absente.label).toContain('(non disponible)')
    expect(model.bars!.legend.find((e) => e.categoryKey === cellKey(velo))!.label).not.toContain('non disponible')
  })

  it('sous un tri, la légende suit l’ordre dessiné des barres (#1369 r7)', () => {
    const model = compose(spec({ bars: bars({ bars: [barre(velo), barre(voiture)], sort: 'descendant' }) }))
    expect(model.bars!.bars.map((b) => b.segments[0]!.key)).toEqual([cellKey(voiture), cellKey(velo)])
    expect(model.bars!.legend.map((e) => e.categoryKey)).toEqual([cellKey(voiture), cellKey(velo)])
    expect(model.legend.entries.map((e) => e.key)).toEqual(model.bars!.legend.map((e) => e.key))
  })

  it('les entrées portent la marque carrée et la teinte de leur clé', () => {
    const model = compose(spec({ bars: bars({ bars: [barre(voiture), barre(velo)] }) }))
    expect(model.legend.entries.map((e) => [e.marker, e.color])).toEqual([
      ['square', model.bars!.legend[0]!.color],
      ['square', model.bars!.legend[1]!.color],
    ])
  })
})

describe('Figure de Barres — noms partagés', () => {
  it('quand tous les bars partagent la même Cellule, le nom généré ne garde que le territoire', () => {
    const model = compose(spec({ bars: bars({ bars: [
      barre(voiture, { kind: 'fixed', type: 'region', id: '53' }),
      barre(voiture, { kind: 'fixed', type: 'commune', id: '22002' }),
    ] }) })).bars!
    const commun = 'Accès en voiture · Voiture'
    expect(model.sharedName).toBe(commun)
    expect(model.bars.map((b) => b.name)).toEqual(['Bretagne', 'Commune B'])
    expect(model.bars.map((b) => b.defaultName)).toEqual(['Bretagne', 'Commune B'])
  })

  it('un nom écrit par l’auteur reste verbatim quand les noms générés tombent à la partie commune', () => {
    const model = compose(spec({ bars: bars({
      bars: [
        barre(voiture, { kind: 'fixed', type: 'region', id: '53' }),
        barre(voiture, { kind: 'fixed', type: 'commune', id: '22002' }),
      ],
      labels: { 'barre-0': 'Mon nom à moi' },
    }) })).bars!
    expect(model.bars[0]!.name).toBe('Mon nom à moi')
    expect(model.bars[0]!.customLabel).toBe(true)
    expect(model.bars[1]!.name).toBe('Commune B')
  })

  it('des indicateurs différents sur le même territoire gardent leurs noms (pas de bascule au territoire seul)', () => {
    const model = compose(spec({ bars: bars({ bars: [barre(voiture), barre(velo)] }) })).bars!
    expect(model.sharedName).toBe('Accès')
    expect(model.bars.map((b) => b.name)).toEqual(['en voiture · Voiture', 'à vélo · Vélo'])
    expect(model.bars.map((b) => b.territory?.nom)).toEqual(['Commune A', 'Commune A'])
  })

  it('tronque un libellé trop long avec une ellipse, sous la longueur maximale', () => {
    expect(tronquerLibelle('Court')).toBe('Court')
    const long = 'a'.repeat(LONGUEUR_MAX_LIBELLE + 10)
    const coupe = tronquerLibelle(long)
    expect(coupe.length).toBeLessThanOrEqual(LONGUEUR_MAX_LIBELLE)
    expect(coupe.endsWith('…')).toBe(true)
    expect(tronquerLibelle(long, 8)).toBe('aaaaaaa…')
  })

  it('le défaut de figure et les surcharges de nom se rendent dans le modèle (#1564)', () => {
    const model = compose(spec({
      display: { names: false },
    }, { bars: [{ ...barre(voiture), showName: true }] })).bars!
    expect(model.namesVisible).toBe(false)
    expect(model.bars[0]!.showName).toBe(true)
    const avecGroupe = compose({
      ...spec(),
      bars: { ...bars(), bars: [{ id: 'g1', showName: false, barres: [barre(voiture)] }] },
    }).bars!
    expect(avecGroupe.namesVisible).toBe(true)
    expect(avecGroupe.groupes[0]!.showName).toBe(false)
  })

  it('le préfixe commun se calcule mot à mot, jamais au caractère près', () => {
    expect(prefixeCommun([
      'Réseaux à pied / vélo / voiture · Longueur — à pied ou en transports en commun',
      'Réseaux à pied / vélo / voiture · Longueur — à vélo',
      'Réseaux à pied / vélo / voiture · Longueur — en voiture',
    ])).toBe('Réseaux à pied / vélo / voiture · Longueur')
    expect(prefixeCommun(['Un seul libellé'])).toBe('')
    expect(prefixeCommun(['a b', 'c d'])).toBe('')
    expect(sansPrefixe('Réseaux · Longueur — à vélo', 'Réseaux · Longueur')).toBe('à vélo')
    expect(sansPrefixe('Réseaux · Longueur', 'Réseaux · Longueur')).toBe('Réseaux · Longueur')
  })
})
