/**
 * Territoire(s) 1/4 (#1487) : le rattachement générateur partagé Barres/Courbes,
 * le comptage pur des membres retenus, et les ops brouillon développer/replier.
 */
import { describe, expect, it } from 'vitest'

import { documentInvalidPath } from '@/cahier/document'
import { compterMembresGenerateur, sourceDeBinding } from '@/cahier/figure/core/generateur'
import { combinerFiltresEt, resoudreFiltre, type FiltreSpecData } from '@/cahier/figure/core/filtre'
import { definirTerritoire, definirTerritoireBarres, developperSegment, replierSegment } from '@/cahier/figure/barres/brouillon'
import type { FigureBarsSpec, FigureTerritoryBinding, FigureTerritorySource } from '@/cahier/figure/barres/types'
import { developperSerie, replierSerie } from '@/cahier/figure/courbe/brouillon'
import type { FigureCourbeSpec } from '@/cahier/figure/courbe/types'
import { displayedByDefault } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' } as Territoire,
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' } as Territoire,
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' } as Territoire,
  { territoire: '29002', type: 'commune', nom: 'Commune D', epci: '200000002', departement: '29', classe_densite_code: null, littoral_code: null } as Territoire,
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '22', type: 'departement', nom: 'Département 22', epci: null, departement: null },
  { territoire: '29', type: 'departement', nom: 'Département 29', epci: null, departement: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
]

const CELL = { resource: 'indicateur', coordinates: {} }

const rural: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['7'] } },
  },
  expression: 'A',
  auto: true,
}
const aucun: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['99'] } },
  },
  expression: 'A',
  auto: true,
}

function arbre(filtre: FiltreSpecData | null | undefined) {
  return resoudreFiltre(filtre).arbre
}

function specBarres(territory: FigureTerritoryBinding, extra: Record<string, unknown> = {}): FigureBarsSpec {
  return {
    bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory }] }] }],
    orientation: 'colonnes',
    sort: 'manuel',
    percentScale: false,
    nameSource: 'cellule',
    colourSource: 'cellule',
    ...extra,
  }
}

function specCourbe(territory: FigureTerritoryBinding): FigureCourbeSpec {
  return {
    series: [{ id: 'serie-a', cell: CELL, territory }],
    axe: 'horizon',
    nameSource: 'cellule',
    colourSource: 'cellule',
  }
}

function docFigure(spec: unknown): unknown {
  return {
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
}

function docBarres(bars: unknown): unknown {
  return docFigure({
    prereglage: 'barres',
    mark: 'bar',
    rows: { kind: 'level', level: 'region' },
    encodings: {},
    display: displayedByDefault(),
    texts: {},
    bars: {
      bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: bars }] }] }],
      orientation: 'colonnes',
      sort: 'manuel',
      percentScale: false,
      nameSource: 'cellule',
      colourSource: 'cellule',
    },
  })
}

function docCourbe(territory: unknown): unknown {
  return docFigure({
    prereglage: 'courbe',
    mark: 'line',
    rows: { kind: 'level', level: 'commune' },
    encodings: {},
    display: displayedByDefault(),
    texts: {},
    courbe: {
      series: [{ id: 'serie-a', cell: CELL, territory }],
      axe: 'horizon',
      nameSource: 'cellule',
      colourSource: 'cellule',
    },
  })
}

/* --------------------------------------------------------------- schéma */

describe('schéma — rattachement générateur partagé (#1487)', () => {
  it('accepte un générateur Barres (source fixe ou Cahier, niveau explicite, placement sur le segment)', () => {
    const fixe = { kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'commune' }
    const cahier = { kind: 'generator', source: { kind: 'cahier' }, level: 'commune' }
    expect(documentInvalidPath(docBarres(fixe))).toBeNull()
    expect(documentInvalidPath(docBarres({ ...cahier }))).toBeNull()
    expect(documentInvalidPath(docFigure({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' }, encodings: {},
      display: displayedByDefault(), texts: {},
      bars: {
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: fixe, placement: 'dans-groupe' }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule',
      },
    }))).toBeNull()
    expect(documentInvalidPath(docFigure({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' }, encodings: {},
      display: displayedByDefault(), texts: {},
      bars: {
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: fixe, placement: 'nouveaux-groupes' }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule',
      },
    }))).toBeNull()
  })

  it('refuse un générateur mal formé par chemin, et le placement hors générateur', () => {
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' } })))
      .toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'fixed', type: 'epci', id: '200000001' }, level: 'pays' })))
      .toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'cahier' }, level: 'commune', extra: 1 })))
      .toContain('figure.bars.bars[0].barres[0]')
    // Niveau strictement sous la source fixe : une source commune n'a rien sous elle.
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'fixed', type: 'commune', id: '22001' }, level: 'epci' })))
      .toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'region' })))
      .toContain('figure.bars.bars[0].barres[0]')
    // Un générateur ne peut pas être sa propre source.
    expect(documentInvalidPath(docBarres({ kind: 'generator', source: { kind: 'generator', source: { kind: 'cahier' }, level: 'commune' }, level: 'commune' })))
      .toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docFigure({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' }, encodings: {},
      display: displayedByDefault(), texts: {},
      bars: {
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' }, placement: 'dans-groupe' }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule',
      },
    }))).toContain('figure.bars.bars[0].barres[0]')
    expect(documentInvalidPath(docFigure({
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' }, encodings: {},
      display: displayedByDefault(), texts: {},
      bars: {
        bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: CELL, territory: { kind: 'cahier' }, placement: 'autre' }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule',
      },
    }))).toContain('figure.bars.bars[0].barres[0]')
  })

  it('accepte le générateur sur une série Courbe et refuse la moindre clé en plus', () => {
    const gen = { kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'commune' }
    expect(documentInvalidPath(docCourbe(gen))).toBeNull()
    expect(documentInvalidPath(docCourbe({ ...gen, extra: 1 }))).toContain('figure.courbe.series[0].territory')
    expect(documentInvalidPath(docCourbe({ ...gen, level: undefined }))).toContain('figure.courbe.series[0].territory')
  })
})

/* ------------------------------------------------------- comptage des membres */

describe('comptage des membres générateurs (#1487)', () => {
  it('source fixe EPCI → communes, sous-ensemble filtré, Inconnu exclu', () => {
    const source: FigureTerritorySource = { kind: 'fixed', type: 'epci', id: '200000001' }
    const sans = compterMembresGenerateur(source, 'commune', null, reference)
    expect(sans.eligibles.map((t) => t.territoire)).toEqual(['22001', '22002'])
    expect(sans.retenus.map((t) => t.territoire)).toEqual(['22001', '22002'])
    const filtre = compterMembresGenerateur(source, 'commune', arbre(rural), reference)
    expect(filtre.eligibles.map((t) => t.territoire)).toEqual(['22001', '22002'])
    expect(filtre.retenus.map((t) => t.territoire)).toEqual(['22001'])

    // EPCI Y : Commune D a une classe de densité absente → Inconnu, jamais retenu.
    const inconnu = compterMembresGenerateur(
      { kind: 'fixed', type: 'epci', id: '200000002' },
      'commune',
      arbre(rural),
      reference,
    )
    expect(inconnu.eligibles.map((t) => t.territoire)).toEqual(['29001', '29002'])
    expect(inconnu.retenus.map((t) => t.territoire)).toEqual(['29001'])
  })

  it('source Cahier : le changement de territoire du Cahier fait suivre l’ensemble', () => {
    const epciX = reference.find((t) => t.territoire === '200000001')!
    const epciY = reference.find((t) => t.territoire === '200000002')!
    const avant = compterMembresGenerateur({ kind: 'cahier' }, 'commune', null, reference, { cahier: epciX })
    expect(avant.retenus.map((t) => t.territoire)).toEqual(['22001', '22002'])
    const apres = compterMembresGenerateur({ kind: 'cahier' }, 'commune', null, reference, { cahier: epciY })
    expect(apres.retenus.map((t) => t.territoire)).toEqual(['29001', '29002'])
  })

  it('zéro membre : filtre qui n’en retient aucun, niveau non inférieur à la source', () => {
    const zero = compterMembresGenerateur(
      { kind: 'fixed', type: 'epci', id: '200000001' },
      'commune',
      arbre(aucun),
      reference,
    )
    expect(zero.eligibles).toHaveLength(2)
    expect(zero.retenus).toEqual([])
    const memeNiveau = compterMembresGenerateur(
      { kind: 'fixed', type: 'epci', id: '200000001' },
      'epci',
      null,
      reference,
    )
    expect(memeNiveau.eligibles).toEqual([])
    expect(memeNiveau.retenus).toEqual([])
  })

  it('filtre effectif cumulé : un arbre figure ∧ barre se compose par le moteur existant', () => {
    const effectif = combinerFiltresEt(arbre(rural), arbre({
      conditions: {
        A: { source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['NC'] } },
      },
      expression: 'A', auto: true,
    }))
    const compte = compterMembresGenerateur(
      { kind: 'fixed', type: 'epci', id: '200000001' },
      'commune',
      effectif,
      reference,
    )
    expect(compte.retenus.map((t) => t.territoire)).toEqual(['22001'])
  })
})

/* --------------------------------------------------------------- brouillon */

describe('brouillon — développer / replier (#1487)', () => {
  it('Barres : développer écrit source + niveau explicite et placement sur le segment ; replier revient à la source', () => {
    const depart: FigureBarsSpec = {
      ...specBarres({ kind: 'fixed', type: 'epci', id: '200000001' }),
      bars: [{
        id: 'g1',
        barres: [{
          id: 'b1',
          demiTeinte: true,
          filtre: rural,
          segments: [{ cell: CELL, territory: { kind: 'fixed', type: 'epci', id: '200000001' } }],
        }],
      }],
    }
    const developpe = developperSegment(depart, 'b1', 0, { level: 'commune', placement: 'nouveaux-groupes' })
    const segment = developpe.bars[0]!.barres[0]!.segments[0]!
    expect(segment.territory).toEqual({
      kind: 'generator',
      source: { kind: 'fixed', type: 'epci', id: '200000001' },
      level: 'commune',
    })
    expect(segment.placement).toBe('nouveaux-groupes')
    expect(segment.cell).toEqual(CELL)
    expect(developpe.bars[0]!.barres[0]!.demiTeinte).toBe(true)
    expect(developpe.bars[0]!.barres[0]!.filtre).toEqual(rural)

    const replie = replierSegment(developpe, 'b1', 0)
    const retour = replie.bars[0]!.barres[0]!.segments[0]!
    expect(retour.territory).toEqual({ kind: 'fixed', type: 'epci', id: '200000001' })
    expect(retour.placement).toBeUndefined()
    expect(replierSegment(replie, 'b1', 0)).toBe(replie)
  })

  it('Barres : développer depuis le Cahier garde la source Cahier ; niveau et placement toujours écrits', () => {
    const depart = specBarres({ kind: 'cahier' })
    const developpe = developperSegment(depart, 'b1', 0, { level: 'departement', placement: 'dans-groupe' })
    expect(developpe.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({
      kind: 'generator',
      source: { kind: 'cahier' },
      level: 'departement',
    })
    expect(developpe.bars[0]!.barres[0]!.segments[0]!.placement).toBe('dans-groupe')
    // Redévelopper met à jour niveau et placement sans perdre la source.
    const re = developperSegment(developpe, 'b1', 0, { level: 'commune', placement: 'nouveaux-groupes' })
    expect(re.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({
      kind: 'generator',
      source: { kind: 'cahier' },
      level: 'commune',
    })
    expect(re.bars[0]!.barres[0]!.segments[0]!.placement).toBe('nouveaux-groupes')
  })

  it('Barres : réassigner un territoire sur un segment générateur remplace le binding et retire le placement', () => {
    const depart = specBarres({ kind: 'cahier' })
    const developpe = developperSegment(depart, 'b1', 0, { level: 'commune', placement: 'dans-groupe' })
    const fixe = definirTerritoire(developpe, 'b1', 0, { kind: 'fixed', type: 'region', id: '53' })
    expect(fixe.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    expect(fixe.bars[0]!.barres[0]!.segments[0]!.placement).toBeUndefined()

    const collectif = definirTerritoireBarres(developpe, ['b1'], { kind: 'fixed', type: 'region', id: '53' })
    expect(collectif.bars[0]!.barres[0]!.segments[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    expect(collectif.bars[0]!.barres[0]!.segments[0]!.placement).toBeUndefined()
    // Même binding qu'un générateur : aucune écriture inutile.
    expect(definirTerritoireBarres(developpe, ['b1'], developpe.bars[0]!.barres[0]!.segments[0]!.territory)).toBe(developpe)
  })

  it('Courbe : développer écrit source + niveau, replier revient au binding source unique', () => {
    const depart = {
      ...specCourbe({ kind: 'fixed', type: 'region', id: '53' }),
      series: [{ id: 'serie-a', cell: CELL, territory: { kind: 'fixed', type: 'region', id: '53' } as FigureTerritoryBinding, demiTeinte: true }],
    }
    const developpe = developperSerie(depart, 'serie-a', { level: 'commune' })
    expect(developpe.series[0]!.territory).toEqual({
      kind: 'generator',
      source: { kind: 'fixed', type: 'region', id: '53' },
      level: 'commune',
    })
    expect(developpe.series[0]!.demiTeinte).toBe(true)
    expect(developpe.series[0]!.cell).toEqual(CELL)
    const replie = replierSerie(developpe, 'serie-a')
    expect(replie.series[0]!.territory).toEqual({ kind: 'fixed', type: 'region', id: '53' })
    expect(replierSerie(replie, 'serie-a')).toBe(replie)
  })

  it('sourceDeBinding rend la source du générateur, ou le binding lui-même', () => {
    expect(sourceDeBinding({ kind: 'cahier' })).toEqual({ kind: 'cahier' })
    expect(sourceDeBinding({ kind: 'fixed', type: 'epci', id: '200000001' })).toEqual({ kind: 'fixed', type: 'epci', id: '200000001' })
    expect(sourceDeBinding({ kind: 'generator', source: { kind: 'cahier' }, level: 'commune' })).toEqual({ kind: 'cahier' })
  })
})
