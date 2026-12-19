/**
 * La persistance de l'Anneau (#1575) : forme fermée, tours complets, parts
 * (segments partagés), normalisation d'ids et refus des formes invalides.
 */
import { describe, expect, it } from 'vitest'

import { documentInvalidPath } from '@/cahier/document'
import { upgradeV3FigureNodes } from '@/cahier/conversion'
import { displayedByDefault, type CahierFigureSpec } from '@/cahier/figure/types'

const CELL = { resource: 'part_a', coordinates: { mode: 'a' } }
const TOTAL = { resource: 'total', coordinates: {} }
const fixtureTerritoire = { kind: 'cahier' as const }

function specAnneau(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'anneau',
    mark: 'arc',
    rows: { kind: 'level', level: 'commune' },
    encodings: { colour: { kind: 'source', par: 'cellule' } },
    display: displayedByDefault(),
    texts: {},
    anneau: {
      rings: [{
        id: 'anneau-a',
        parts: [{ cell: CELL, territory: fixtureTerritoire }],
        tourComplet: { kind: 'somme' },
      }],
      disposition: 'concentriques',
      echelle: 'chacun-le-sien',
      tri: 'manuel',
    },
    ...overrides,
  }
}

function doc(specValue: unknown) {
  return {
    type: 'doc',
    content: [{
      type: 'figure',
      attrs: { spec: specValue, id: 'f1' },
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

function normaliser(specValue: unknown): { spec: unknown; err: string | null } {
  const upgraded = upgradeV3FigureNodes(JSON.parse(JSON.stringify(doc(specValue))))
  const spec = ((upgraded.content as unknown) as Array<{ attrs: { spec: unknown } }>)[0]!.attrs.spec
  return { spec, err: documentInvalidPath(upgraded) }
}

describe('persistance Anneau : forme fermée et aller-retour', () => {
  it('accepte les quatre tours complets, les parts (territoire, filtre, alpha), les deux dispositions, échelles et tris', () => {
    const anneau = specAnneau({
      anneau: {
        rings: [
          {
            id: 'r1',
            label: 'Mon anneau',
            parts: [
              { cell: CELL, territory: { kind: 'cahier' }, alpha: 45 },
              {
                cell: { resource: 'part_b', coordinates: { mode: 'b' } },
                territory: { kind: 'fixed', type: 'departement', id: '22' },
                filtre: { conditions: {}, expression: '', auto: true },
              },
              {
                cell: CELL,
                territory: { kind: 'generator', source: { kind: 'fixed', type: 'departement', id: '22' }, level: 'commune' },
              },
            ],
            tourComplet: { kind: 'somme' },
          },
          { id: 'r2', parts: [{ cell: CELL, territory: { kind: 'cahier' } }], tourComplet: { kind: 'pour-cent' } },
          { id: 'r3', parts: [{ cell: CELL, territory: { kind: 'cahier' } }], tourComplet: { kind: 'cellule', cell: TOTAL, territory: { kind: 'fixed', type: 'commune', id: '22001' } } },
          { id: 'r4', parts: [{ cell: CELL, territory: { kind: 'cahier' } }], tourComplet: { kind: 'nombre', valeur: 250 } },
        ],
        disposition: 'cote-a-cote',
        echelle: 'commun',
        tri: 'descendant',
      },
    })
    expect(documentInvalidPath(doc(anneau))).toBeNull()
  })

  it('normalise à la lecture : id manquant dérivé stable, défaut de Couleur ajouté, aller-retour byte-identique ensuite', () => {
    const brut = specAnneau({
      encodings: {},
      anneau: {
        rings: [{ parts: [{ cell: CELL, territory: { kind: 'cahier' } }], tourComplet: { kind: 'somme' } }],
        disposition: 'concentriques',
        echelle: 'chacun-le-sien',
        tri: 'manuel',
      },
    })
    const { spec, err } = normaliser(brut)
    expect(err).toBeNull()
    expect((spec as CahierFigureSpec).encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    expect((spec as CahierFigureSpec).anneau!.rings[0]!.id).toBe('anneau-1')
    const { spec: spec2, err: err2 } = normaliser(spec)
    expect(err2).toBeNull()
    expect(JSON.stringify(spec2)).toBe(JSON.stringify(spec))
  })

  it('refuse une part étrangère ou un placement de Barres sur une part Anneau', () => {
    const avecBars = specAnneau({ bars: undefined })
    expect(documentInvalidPath(doc(avecBars))).toBeNull()
    const base = specAnneau()
    const avecBarsReel = { ...base, bars: { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' } }
    expect(documentInvalidPath(doc(avecBarsReel))).toContain('figure.bars')
    const avecCourbe = { ...base, courbe: { series: [], nameSource: 'cellule' } }
    expect(documentInvalidPath(doc(avecCourbe))).toContain('figure.courbe')
    const avecPlacement = {
      ...base,
      anneau: {
        ...base.anneau!,
        rings: [{
          id: 'r1',
          parts: [{ cell: CELL, territory: fixtureTerritoire, placement: 'dans-groupe' }],
          tourComplet: { kind: 'somme' },
        }],
      },
    }
    expect(documentInvalidPath(doc(avecPlacement))).toContain('figure.anneau.rings[0].parts[0]')
  })

  it('refuse les tours complets et options invalides par leur chemin', () => {
    const avec = (anneau: unknown) => documentInvalidPath(doc(specAnneau({ anneau: anneau as CahierFigureSpec['anneau'] })))
    const base = specAnneau().anneau!
    const ring = base.rings[0]!
    expect(avec({ ...base, rings: [{ ...ring, tourComplet: { kind: 'inconnu' } }] })).toContain('figure.anneau.rings[0].tourComplet.kind')
    expect(avec({ ...base, rings: [{ ...ring, tourComplet: { kind: 'nombre', valeur: 0 } }] })).toContain('figure.anneau.rings[0].tourComplet.valeur')
    expect(avec({ ...base, rings: [{ ...ring, tourComplet: { kind: 'nombre', valeur: -5 } }] })).toContain('figure.anneau.rings[0].tourComplet.valeur')
    expect(avec({ ...base, rings: [{ ...ring, tourComplet: { kind: 'nombre', valeur: 12, extra: 1 } }] })).toContain('figure.anneau.rings[0].tourComplet')
    expect(avec({ ...base, rings: [{ ...ring, tourComplet: { kind: 'cellule', cell: CELL } }] })).toContain('figure.anneau.rings[0].tourComplet')
    expect(avec({ ...base, rings: [{ ...ring, tourComplet: { kind: 'somme' }, parts: [{ cell: CELL, territory: fixtureTerritoire, alpha: 101 }] }] })).toContain('figure.anneau.rings[0].parts[0].alpha')
    expect(avec({ ...base, rings: [{ ...ring, tourComplet: { kind: 'somme' }, parts: [{ cell: CELL, territory: { kind: 'fixed', type: 'commune' } }] }] })).toContain('figure.anneau.rings[0].parts[0].territory')
    expect(avec({ ...base, disposition: 'en-ligne' })).toContain('figure.anneau.disposition')
    expect(avec({ ...base, echelle: 'ensemble' })).toContain('figure.anneau.echelle')
    expect(avec({ ...base, tri: 'aleatoire' })).toContain('figure.anneau.tri')
    expect(avec({ ...base, rings: [{ ...ring, id: 'dup' }, { ...ring, id: 'dup' }] })).toContain('figure.anneau.rings')
  })

  it('refuse la Couleur hors couleur, les repères et une part sans territoire', () => {
    const base = specAnneau()
    const avecX = { ...base, encodings: { x: CELL, colour: { kind: 'source', par: 'cellule' } } }
    expect(documentInvalidPath(doc(avecX))).toContain('figure.anneau')
    const avecReperes = { ...base, reperes: { y: { value: 10 } } }
    expect(documentInvalidPath(doc(avecReperes))).toContain('figure.reperes')
  })
})
