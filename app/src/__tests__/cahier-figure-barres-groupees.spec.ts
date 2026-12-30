import { LISTE_CONDITIONS_VIDE, resoudreSpecFigure } from '@/cahier/conditions/listeCahier'
/**
 * Barres groupées (#1452) : créneaux, sous-barres, demi-teinte.
 *
 * Stockage : `bars` devient une liste de groupes ; les anciens documents plats
 * se convertissent en groupes singletons SANS changer ni les id de barres ni
 * les noms écrits (`labels`), et rendent à l'identique. Le tri porte sur la
 * première sous-barre ; le libellé du créneau vient d'elle sauf surcharge.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { documentInvalidPath } from '@/cahier/document'
import { displayedByDefault } from '@/cahier/figure/types'
import { composeFigure } from '../cahier/figure/grammar'
import {
  ajouterBarre, ajouterBarreDansGroupe, appliquerGlisserBarre, definirAlphaSegment,
  degagerBarre, retirerSegment, segmentDe,
} from '../cahier/figure/barres/brouillon'
import { definirLibelleCategorie } from '../cahier/figure/operations'
import { normaliserPartBarres } from '../cahier/figure/barres/types'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import type {
  CahierFigureSpec, FigureBar, FigureBarGroup, FigureBarsSpec,
} from '../cahier/figure/types'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const voiture = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }
const velo = { resource: 'acces_velo', coordinates: { mode: 'velo' } }
const age = { resource: 'structure_age', coordinates: { detail: '65-79' } }

const discovery: FigureDiscoveryResource[] = [
  {
    resource_id: 'acces_voiture', label: 'Accès en voiture', unit: '%',
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] }], default_point: { mode: 'voiture' } },
  },
  {
    resource_id: 'acces_velo', label: 'Accès à vélo', unit: '%',
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'velo', label: 'Vélo', unit: '%' }] }], default_point: { mode: 'velo' } },
  },
  {
    resource_id: 'structure_age', label: 'Structure par âge', unit: 'ans',
    cellule: { coordinates: [{ name: 'detail', values: [{ value: '65-79', label: '65 à 79 ans', unit: 'ans' }] }], default_point: { detail: '65-79' } },
  },
]

function cohorte(cell: { resource: string; coordinates: Record<string, string> }, level: string, rows: Array<[string, number | null]>): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`,
    cell,
    level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: level, nom: territory, value,
      status: value === null ? 'not_available' : 'measured',
      sources: [{ sourceId: 'src', name: 'Source de test', vintageId: '2026-v1' }],
    })),
  }
}

const cohorts: AdmittedCohort[] = [
  cohorte(voiture, 'commune', [['22001', 50], ['22002', 25]]),
  cohorte(velo, 'commune', [['22001', 20], ['22002', 10]]),
  cohorte(age, 'commune', [['22001', 40]]),
  cohorte(voiture, 'region', [['53', 60]]),
]

const cahier: Territoire = atelierReferenceFixture.find((t) => t.territoire === '22001')!

function barre(cell: FigureBar['segments'][number]['cell'], extra: Partial<FigureBar> = {}): FigureBar {
  return { segments: [{ cell, territory: { kind: 'cahier' } }], ...extra }
}

function groupe(...barres: FigureBar[]): FigureBarGroup {
  return { barres }
}

function barsSpec(groupes: FigureBarGroup[], override: Partial<FigureBarsSpec> = {}): FigureBarsSpec {
  return {
    bars: groupes, orientation: 'colonnes', sort: 'manuel', percentScale: false,
    nameSource: 'cellule', ...override,
  }
}

function specDe(bars: FigureBarsSpec): CahierFigureSpec {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
    encodings: {}, display: displayedByDefault(), texts: {}, bars,
  }
}

function compose(spec: CahierFigureSpec) {
  const model = composeFigure({
    spec: resoudreSpecFigure(spec, LISTE_CONDITIONS_VIDE), reference: atelierReferenceFixture, cohorts, discovery, cahierTerritory: cahier,
  })
  expect(model.bars).toBeTruthy()
  return model.bars!
}

function docAvecBars(bars: unknown) {
  return {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: {
        id: 'f1',
        spec: {
          prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
          encodings: {}, display: displayedByDefault(), texts: {}, bars,
        },
      },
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
}

describe('migration des anciens documents (#1452)', () => {
  it('plat → groupes singletons : id de barres et labels préservés, aller-retour stable', () => {
    const ancien = {
      bars: [
        { id: 'alpha', segments: [{ cell: voiture, territory: { kind: 'cahier' as const } }] },
        { segments: [{ cell: velo, territory: { kind: 'cahier' as const } }] },
      ],
      orientation: 'colonnes' as const, sort: 'manuel' as const, percentScale: false,
      nameSource: 'cellule' as const,
      labels: { alpha: 'Nom alpha', 'barre-1': 'Nom dérivé' },
    }
    const migre = normaliserPartBarres(ancien)
    expect(migre.bars).toHaveLength(2)
    expect(migre.bars.map((g) => g.barres)).toHaveLength(2)
    expect(migre.bars[0]!.barres[0]!.id).toBe('alpha')
    // La barre sans id reçoit son id dérivé d'origine, écrit : le label retrouve sa barre.
    expect(migre.bars[1]!.barres[0]!.id).toBe('barre-1')
    expect(migre.labels).toEqual(ancien.labels)
    // Les groupes ont des id écrits, distincts des id de barres.
    const idsGroupes = migre.bars.map((g) => g.id)
    expect(idsGroupes.every(Boolean)).toBe(true)
    expect(new Set(idsGroupes).size).toBe(2)
    expect(idsGroupes).not.toContain('alpha')
    // Le document migré valide au schéma, et la conversion est idempotente.
    expect(documentInvalidPath(docAvecBars(migre))).toBeNull()
    expect(documentInvalidPath(docAvecBars(ancien))).toBeNull()
    expect(normaliserPartBarres(migre)).toEqual(migre)
  })

  it('une figure singleton rendue depuis l’ancienne forme et depuis la forme migrée est identique', () => {
    const ancienBars = barsSpec([groupe(barre(voiture)), groupe(barre(velo))], {
      labels: { 'barre-1': 'Mon vélo' },
    })
    const plat = {
      ...ancienBars,
      bars: ancienBars.bars.flatMap((g) => g.barres),
    } as unknown as Parameters<typeof normaliserPartBarres>[0]
    const depuisPlat = compose(specDe(normaliserPartBarres(plat)))
    const depuisGroupe = compose(specDe(ancienBars))
    expect(depuisPlat.bars.map((b) => [b.id, b.name, b.total, b.defaultName])).toEqual(
      depuisGroupe.bars.map((b) => [b.id, b.name, b.total, b.defaultName]),
    )
    expect(depuisPlat.groupes!.map((g) => [g.name, g.barres.map((b) => b.id)])).toEqual(
      depuisGroupe.groupes!.map((g) => [g.name, g.barres.map((b) => b.id)]),
    )
    expect(depuisPlat.groupes).toHaveLength(2)
    expect(depuisPlat.groupes!.every((g) => g.barres.length === 1)).toBe(true)
  })
})

describe('composition groupée (#1452)', () => {
  it('un groupe rend ses sous-barres côte à côte ; le créneau porte le nom de la première', () => {
    const model = compose(specDe(barsSpec([
      { id: 'g1', barres: [barre(voiture), barre(velo)] },
      groupe(barre(age)),
    ])))
    expect(model.groupes).toHaveLength(2)
    expect(model.groupes![0]!.barres.map((b) => b.total)).toEqual([50, 20])
    expect(model.groupes![0]!.name).toBe(model.groupes![0]!.barres[0]!.name)
    expect(model.groupes![0]!.defaultName).toBe(model.groupes![0]!.barres[0]!.defaultName)
    expect(model.bars.map((b) => b.id)).toEqual(model.groupes!.flatMap((g) => g.barres.map((b) => b.id)))
    expect(model.groupes!.map((g) => g.id)).toEqual(['g1', model.groupes![1]!.id])
  })

  it('une pile dans une sous-barre garde sa somme et ses parts', () => {
    const pile: FigureBar = {
      segments: [
        { cell: voiture, territory: { kind: 'cahier' } },
        { cell: velo, territory: { kind: 'cahier' } },
      ],
    }
    const model = compose(specDe(barsSpec([groupe(pile, barre(age))])))
    const sous = model.groupes![0]!.barres[0]!
    expect(sous.total).toBe(70)
    expect(sous.segments.map((s) => s.value)).toEqual([50, 20])
    expect(model.groupes![0]!.barres).toHaveLength(2)
  })

  it('une sous-barre absente reste honnête dans son groupe, les autres se dessinent', () => {
    const model = compose(specDe(barsSpec([
      groupe(barre(voiture), barre({ resource: 'inconnu', coordinates: {} })),
    ])))
    const [presente, absente] = model.groupes![0]!.barres
    expect(presente!.missing).toBe(false)
    expect(absente!.missing).toBe(true)
    expect(absente!.total).toBeNull()
    expect(model.groupes![0]!.missing).toBe(false)
    expect(model.toutesIndisponibles).toBe(false)
  })

  it('le tri décroissant/croissant se joue sur le total de la PREMIÈRE sous-barre', () => {
    const groupes = [
      // Première sous-barre 20 (vélo), somme du groupe 70.
      groupe(barre(velo), barre(voiture)),
      // Première (et seule) 60.
      groupe({ segments: [{ cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' } }] }),
    ]
    const descendant = compose(specDe(barsSpec(groupes, { sort: 'descendant' })))
    expect(descendant.groupes!.map((g) => g.barres[0]!.total)).toEqual([60, 20])
    const ascendant = compose(specDe(barsSpec(groupes, { sort: 'ascendant' })))
    expect(ascendant.groupes!.map((g) => g.barres[0]!.total)).toEqual([20, 60])
    const manuel = compose(specDe(barsSpec(groupes, { sort: 'manuel' })))
    expect(manuel.groupes!.map((g) => g.barres[0]!.total)).toEqual([20, 60])
  })

  it('première sous-barre absente : le créneau trie en dernier, même si la seconde a une valeur (#1452 revue)', () => {
    const groupes = [
      groupe(barre({ resource: 'inconnu', coordinates: {} }), barre(voiture)),
      groupe(barre(velo)),
    ]
    for (const tri of ['descendant', 'ascendant'] as const) {
      const model = compose(specDe(barsSpec(groupes, { sort: tri })))
      expect(model.groupes!.map((g) => g.barres[0]!.missing)).toEqual([false, true])
      expect(model.groupes!.at(-1)!.barres.map((b) => b.total)).toEqual([null, 50])
    }
    const manuel = compose(specDe(barsSpec(groupes, { sort: 'manuel' })))
    expect(manuel.groupes!.map((g) => g.barres[0]!.missing)).toEqual([true, false])
  })

  it('le libellé du créneau : auto = première sous-barre, surcharge partagée par l’id du groupe', () => {
    const avec = compose(specDe(barsSpec([
      { id: 'g1', libelle: 'Mon créneau', barres: [barre(voiture), barre(velo)] },
    ])))
    expect(avec.groupes![0]!.name).toBe('Mon créneau')
    expect(avec.groupes![0]!.customLabel).toBe(true)
    expect(avec.groupes![0]!.defaultName).toBe(avec.groupes![0]!.barres[0]!.defaultName)
    // La sous-barre garde son propre nom (infobulle), inchangé par le libellé du créneau.
    expect(avec.groupes![0]!.barres[0]!.name).not.toBe('Mon créneau')

    let spec = specDe(barsSpec([{ id: 'g1', barres: [barre(voiture), barre(velo)] }]))
    spec = definirLibelleCategorie(spec, 'x', 'g1', '  Écrit au panneau  ')
    expect(spec.axes?.x?.labelOverrides).toEqual({ g1: 'Écrit au panneau' })
    expect(spec.bars!.bars[0]!.libelle).toBeUndefined()
    expect(compose(spec).groupes![0]!.name).toBe('Écrit au panneau')
    spec = definirLibelleCategorie(spec, 'x', 'g1', null)
    expect(compose(spec).groupes![0]!.name).toBe(compose(spec).groupes![0]!.barres[0]!.name)
  })

  it('renommer une sous-barre met à jour le nom auto du créneau (première) sans toucher au libellé écrit (#1490)', () => {
    let spec = specDe(barsSpec([{ id: 'g1', barres: [barre(voiture, { id: 'a' }), barre(velo, { id: 'b' })] }]))
    const auto = compose(spec)
    expect(auto.groupes![0]!.name).toBe(auto.groupes![0]!.barres[0]!.name)
    // Renommer la première sous-barre : le nom auto du créneau la suit.
    spec = definirLibelleCategorie(spec, 'x', 'a', 'Mon nom')
    const renomme = compose(spec)
    expect(renomme.groupes![0]!.name).toBe('Mon nom')
    expect(renomme.groupes![0]!.barres[0]!.name).toBe('Mon nom')
    // La seconde sous-barre ne commande pas le nom du créneau.
    spec = definirLibelleCategorie(spec, 'x', 'b', 'Autre nom')
    expect(compose(spec).groupes![0]!.name).toBe('Mon nom')
    // Un libellé de créneau écrit reste maître, même après un renommage de sous-barre.
    spec = definirLibelleCategorie(spec, 'x', 'g1', 'Mon créneau')
    spec = definirLibelleCategorie(spec, 'x', 'a', 'Encore')
    const avecLibelle = compose(spec)
    expect(avecLibelle.groupes![0]!.name).toBe('Mon créneau')
    expect(avecLibelle.groupes![0]!.customLabel).toBe(true)
    // Retirer le libellé écrit du créneau rend la main à la première sous-barre.
    spec = definirLibelleCategorie(spec, 'x', 'g1', null)
    expect(compose(spec).groupes![0]!.name).toBe('Encore')
    // Un blanc/retrait sur la sous-barre revient au nom automatique, et le créneau suit.
    spec = definirLibelleCategorie(spec, 'x', 'a', null)
    const remis = compose(spec)
    expect(remis.groupes![0]!.name).toBe(remis.groupes![0]!.barres[0]!.name)
  })

  it('alpha : le segment à 45 % se dessine éclairci, les autres gardent leur couleur', () => {
    const model = compose(specDe(barsSpec([
      groupe(barre(voiture), { segments: [{ cell: velo, territory: { kind: 'cahier' }, alpha: 45 }] }),
    ])))
    const [pleine, attenuee] = model.groupes![0]!.barres
    expect(pleine!.segments[0]!.alpha).toBeUndefined()
    expect(pleine!.segments[0]!.fill).not.toContain('color-mix')
    expect(attenuee!.segments[0]!.alpha).toBe(45)
    expect(attenuee!.segments[0]!.fill).toContain('color-mix(in srgb,')
    expect(attenuee!.segments[0]!.fill).toContain(' 45%, transparent)')
    // La légende porte l’entrée du segment atténué, à sa couleur rendue.
    const entreeAttenuee = model.legend.find((e) => e.categoryKey === cellKey(velo))!
    expect(entreeAttenuee.alpha).toBe(45)
    expect(entreeAttenuee.color).toBe(attenuee!.segments[0]!.fill)
  })

  it('plain + teinté de la même variable : deux entrées de légende, deux échantillons (#1452 revue, #1489)', () => {
    const model = compose(specDe(barsSpec([
      groupe(barre(voiture), { segments: [{ cell: voiture, territory: { kind: 'cahier' }, alpha: 45 }] }),
    ])))
    expect(model.legend).toHaveLength(2)
    expect(model.legend.map((e) => e.key)).toEqual([cellKey(voiture), `${cellKey(voiture)}#alpha-45`])
    expect(model.legend.map((e) => e.alpha)).toEqual([undefined, 45])
    expect(model.legend.map((e) => e.categoryKey)).toEqual([cellKey(voiture), cellKey(voiture)])
    expect(model.legend[0]!.color).not.toContain('color-mix')
    expect(model.legend[1]!.color).toContain('color-mix(in srgb,')
    expect(model.legend[0]!.color).not.toBe(model.legend[1]!.color)
  })

  it('sans alpha, la légende garde sa clé historique unique par couleur', () => {
    const model = compose(specDe(barsSpec([
      groupe(barre(voiture), barre(velo)),
      groupe(barre(voiture)),
    ])))
    expect(model.legend.map((e) => e.key)).toEqual([cellKey(voiture), cellKey(velo)])
    expect(model.legend.every((e) => !e.key.includes('#'))).toBe(true)
  })

  it('la légende suit les sous-barres dessinées : une entrée par couleur, dans l’ordre du dessin', () => {
    const model = compose(specDe(barsSpec([
      groupe(barre(voiture), barre(velo)),
      groupe({
        segments: [
          { cell: voiture, territory: { kind: 'cahier' } },
          { cell: velo, territory: { kind: 'cahier' } },
        ],
      }),
    ])))
    // Deux variables sur trois sous-barres (la pile répète les deux couleurs) :
    // deux entrées, à leur première apparition dessinée.
    expect(model.legend.map((e) => e.categoryKey)).toEqual([cellKey(voiture), cellKey(velo)])
    expect(model.legend.map((e) => e.key)).toEqual([cellKey(voiture), cellKey(velo)])
  })
})

describe('brouillon groupé (#1452)', () => {
  const cellA = { resource: 'a', coordinates: { x: '1' } }
  const cellB = { resource: 'b', coordinates: { y: '2' } }
  const cellC = { resource: 'c', coordinates: { z: '3' } }

  it('ajouter : nouveau groupe (« + ») ou dans le groupe choisi, id neufs partout', () => {
    let spec = barsSpec([{ id: 'g1', barres: [{ id: 'a', ...barre(cellA) }] }])
    spec = ajouterBarre(spec, segmentDe(cellB))
    expect(spec.bars).toHaveLength(2)
    expect(spec.bars[1]!.barres).toHaveLength(1)
    expect(spec.bars[1]!.id).toBeTruthy()
    spec = ajouterBarreDansGroupe(spec, 'g1', segmentDe(cellC))
    expect(spec.bars[0]!.barres.map((b) => b.segments[0]!.cell)).toEqual([cellA, cellC])
    const ids = [...spec.bars.map((g) => g.id), ...spec.bars.flatMap((g) => g.barres.map((b) => b.id))]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('alpha : posé par SEGMENT, retiré quand il revient à 100', () => {
    let spec = barsSpec([groupe({ id: 'a', ...barre(cellA) })])
    spec = definirAlphaSegment(spec, 'a', 0, 45)
    expect(spec.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(45)
    spec = definirAlphaSegment(spec, 'a', 0, 100)
    expect(spec.bars[0]!.barres[0]!.segments[0]!.alpha).toBeUndefined()
    spec = definirAlphaSegment(spec, 'a', 0, 0)
    expect(spec.bars[0]!.barres[0]!.segments[0]!.alpha).toBe(0)
  })

  it('retirer le dernier segment d’une sous-barre retire la sous-barre, puis le groupe vide', () => {
    let spec = barsSpec([
      { id: 'g1', barres: [{ id: 'a', ...barre(cellA) }, { id: 'b', ...barre(cellB) }] },
      { id: 'g2', barres: [{ id: 'c', ...barre(cellC) }] },
    ])
    spec = retirerSegment(spec, 'c', 0)
    expect(spec.bars.map((g) => g.id)).toEqual(['g1'])
    spec = retirerSegment(spec, 'a', 0)
    expect(spec.bars).toHaveLength(1)
    expect(spec.bars[0]!.barres.map((b) => b.id)).toEqual(['b'])
  })

  it('un groupe redevenu singleton perd son libellé de créneau (retrait, dégagement) — sinon inchangeable (#1452 revue)', () => {
    let spec = barsSpec([
      { id: 'g1', libelle: 'Mon créneau', barres: [{ id: 'a', ...barre(cellA) }, { id: 'b', ...barre(cellB) }] },
    ])
    // Retirer la seconde sous-barre : le groupe singleton retombe sur le nom de sa barre.
    spec = retirerSegment(spec, 'b', 0)
    expect(spec.bars[0]!.barres.map((b) => b.id)).toEqual(['a'])
    expect(spec.bars[0]!.libelle).toBeUndefined()
    expect(compose(specDe(spec)).groupes![0]!.name).toBe(compose(specDe(spec)).groupes![0]!.barres[0]!.name)

    // Dégager une sous-barre d'un groupe libellé de deux : le restant perd son libellé.
    const spec2 = barsSpec([
      { id: 'g1', libelle: 'Mon créneau', barres: [{ id: 'a', ...barre(cellA) }, { id: 'b', ...barre(cellB) }] },
    ])
    const degage = degagerBarre(spec2, 'b')
    expect(degage.bars[0]!.libelle).toBeUndefined()
    expect(degage.bars[0]!.barres.map((b) => b.id)).toEqual(['a'])

    // Sauvegarde/rechargement : la spec résultante valide et rend le nom de la barre.
    const rechargee = JSON.parse(JSON.stringify(degage)) as FigureBarsSpec
    expect(normaliserPartBarres(rechargee).bars[0]!.libelle).toBeUndefined()
    expect(documentInvalidPath(docAvecBars(rechargee))).toBeNull()
    const model = compose(specDe(rechargee))
    expect(model.groupes).toHaveLength(2)
    expect(model.groupes![0]!.name).toBe(model.groupes![0]!.barres[0]!.name)
  })

  it('dégager une sous-barre la met en singleton juste après son groupe', () => {
    const spec = barsSpec([
      { id: 'g1', barres: [{ id: 'a', ...barre(cellA) }, { id: 'b', ...barre(cellB) }] },
    ])
    const next = degagerBarre(spec, 'b')
    expect(next.bars).toHaveLength(2)
    expect(next.bars[0]!.barres.map((b) => b.id)).toEqual(['a'])
    expect(next.bars[1]!.barres.map((b) => b.id)).toEqual(['b'])
    expect(degagerBarre(next, 'b')).toBe(next)
  })
})

describe('glisser groupé (#1452)', () => {
  const cellA = { resource: 'a', coordinates: { x: '1' } }
  const cellB = { resource: 'b', coordinates: { y: '2' } }
  const cellC = { resource: 'c', coordinates: { z: '3' } }
  const cellD = { resource: 'd', coordinates: { w: '4' } }

  function specTrois(): FigureBarsSpec {
    return barsSpec([
      { id: 'ga', barres: [{ id: 'a', ...barre(cellA) }] },
      { id: 'gb', barres: [{ id: 'b', ...barre(cellB) }] },
      { id: 'gc', barres: [{ id: 'c', ...barre(cellC) }] },
    ], { sort: 'descendant' })
  }
  const ordre = ['ga', 'gb', 'gc']
  const idsGroupes = (spec: FigureBarsSpec) => spec.bars.map((g) => g.id)
  const idsParGroupe = (spec: FigureBarsSpec) => spec.bars.map((g) => g.barres.map((b) => b.id))

  it('centre d’un créneau : la glissée y entre deuxième, la première y reste ; tri des sous-barres → manuel (#1490)', () => {
    const next = appliquerGlisserBarre(specTrois(), {
      barId: 'a', groupeCibleId: 'gb', barreCibleId: 'b', zone: 'centre', cote: null, ordreDessineGroupes: ordre,
    })
    expect(next.sort).toBe('descendant')
    expect(next.sortSousBarres).toBe('manuel')
    expect(idsParGroupe(next)).toEqual([['b', 'a'], ['c']])
  })

  it('bord après un créneau : le créneau glissé se place après', () => {
    const next = appliquerGlisserBarre(specTrois(), {
      barId: 'a', groupeCibleId: 'gc', barreCibleId: 'c', zone: 'apres', cote: null, ordreDessineGroupes: ordre,
    })
    expect(idsParGroupe(next)).toEqual([['b'], ['c'], ['a']])
  })

  it('glisser une sous-barre d’un groupe vers le centre d’un autre la déplace', () => {
    const spec = barsSpec([
      { id: 'g1', barres: [{ id: 'a', ...barre(cellA) }, { id: 'b', ...barre(cellB) }] },
      { id: 'g2', barres: [{ id: 'd', ...barre(cellD) }] },
    ])
    const next = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: 'g2', barreCibleId: 'd', zone: 'centre', cote: null, ordreDessineGroupes: ['g1', 'g2'],
    })
    expect(idsParGroupe(next)).toEqual([['b'], ['d', 'a']])
  })

  it('hors figure après : la sous-barre se dégage en singleton en queue', () => {
    const spec = barsSpec([
      { id: 'g1', barres: [{ id: 'a', ...barre(cellA) }, { id: 'b', ...barre(cellB) }] },
      { id: 'g2', barres: [{ id: 'd', ...barre(cellD) }] },
    ])
    const next = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: null, barreCibleId: null, zone: 'hors-apres', cote: null, ordreDessineGroupes: ['g1', 'g2'],
    })
    expect(next.bars[0]!.barres.map((b) => b.id)).toEqual(['b'])
    expect(next.bars.at(-1)!.barres.map((b) => b.id)).toEqual(['a'])
    expect(next.bars.at(-1)!.barres).toHaveLength(1)
  })

  it('centre de son propre groupe : réordonne avant/après la sous-barre visée', () => {
    const spec = barsSpec([
      { id: 'g1', barres: [{ id: 'a', ...barre(cellA) }, { id: 'b', ...barre(cellB) }, { id: 'c', ...barre(cellC) }] },
    ])
    const apres = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: 'g1', barreCibleId: 'c', zone: 'centre', cote: 'apres', ordreDessineGroupes: ['g1'],
    })
    expect(idsParGroupe(apres)).toEqual([['b', 'c', 'a']])
    const avant = appliquerGlisserBarre(spec, {
      barId: 'c', groupeCibleId: 'g1', barreCibleId: 'a', zone: 'centre', cote: 'avant', ordreDessineGroupes: ['g1'],
    })
    expect(idsParGroupe(avant)).toEqual([['c', 'a', 'b']])
  })

  it('glisser une sous-barre hors d’un groupe libellé de deux laisse un singleton sans libellé (#1452 revue)', () => {
    const spec = barsSpec([
      { id: 'g1', libelle: 'Mon créneau', barres: [{ id: 'a', ...barre(cellA) }, { id: 'b', ...barre(cellB) }] },
      { id: 'g2', barres: [{ id: 'd', ...barre(cellD) }] },
    ])
    const next = appliquerGlisserBarre(spec, {
      barId: 'b', groupeCibleId: 'g2', barreCibleId: 'd', zone: 'centre', cote: null, ordreDessineGroupes: ['g1', 'g2'],
    })
    expect(idsParGroupe(next)).toEqual([['a'], ['d', 'b']])
    expect(next.bars[0]!.libelle).toBeUndefined()
  })

  it('un dépôt sans effet rend la spec d’entrée inchangée', () => {
    const spec = specTrois()
    const next = appliquerGlisserBarre(spec, {
      barId: 'a', groupeCibleId: 'ga', barreCibleId: 'a', zone: 'centre', cote: null, ordreDessineGroupes: ordre,
    })
    expect(next).toBe(spec)
    expect(idsGroupes(spec)).toEqual(ordre)
  })
})
