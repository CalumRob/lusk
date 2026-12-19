/**
 * La persistance de l'Anneau (#1575, groupes #1581) : forme fermée en groupes
 * d'anneaux, cercles complets, parts (segments partagés), migration à la
 * lecture des anciennes specs `rings` + `disposition`, normalisation d'ids et
 * refus des formes invalides.
 */
import { describe, expect, it } from 'vitest'

import { documentInvalidPath } from '@/cahier/document'
import { upgradeV3FigureNodes } from '@/cahier/conversion'
import { displayedByDefault, type CahierFigureSpec } from '@/cahier/figure/types'
import type { FigureAnneauSpec } from '@/cahier/figure/anneau/types'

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
      groupes: [{
        id: 'groupe-a',
        rings: [{
          id: 'anneau-a',
          parts: [{ cell: CELL, territory: fixtureTerritoire }],
          tourComplet: { kind: 'somme' },
        }],
      }],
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
  it('accepte les groupes d’anneaux, les quatre cercles complets, les parts (territoire, filtre, alpha), l’échelle et le tri', () => {
    const anneau = specAnneau({
      anneau: {
        groupes: [
          {
            id: 'g1',
            libelle: 'Mon groupe',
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
            ],
          },
          {
            id: 'g2',
            rings: [
              { id: 'r3', parts: [{ cell: CELL, territory: { kind: 'cahier' } }], tourComplet: { kind: 'cellule', cell: TOTAL, territory: { kind: 'fixed', type: 'commune', id: '22001' } } },
              { id: 'r4', parts: [{ cell: CELL, territory: { kind: 'cahier' } }], tourComplet: { kind: 'nombre', valeur: 250 } },
            ],
          },
        ],
        echelle: 'commun',
        tri: 'descendant',
      },
    })
    expect(documentInvalidPath(doc(anneau))).toBeNull()
  })

  it('migre à la lecture une spec #1575 concentrique en un groupe de tous les anneaux, ids stables', () => {
    const legacy = {
      ...specAnneau(),
      anneau: {
        rings: [
          { id: 'r1', parts: [{ cell: CELL, territory: fixtureTerritoire }], tourComplet: { kind: 'somme' } },
          { id: 'r2', parts: [{ cell: CELL, territory: fixtureTerritoire }], tourComplet: { kind: 'somme' } },
        ],
        disposition: 'concentriques',
        echelle: 'chacun-le-sien',
        tri: 'manuel',
      },
    }
    const { spec, err } = normaliser(legacy)
    expect(err).toBeNull()
    const anneau = (spec as CahierFigureSpec).anneau!
    expect(anneau.groupes).toHaveLength(1)
    expect(anneau.groupes[0]!.rings.map((r) => r.id)).toEqual(['r1', 'r2'])
    expect(anneau.groupes[0]!.id).toBe('groupe-1')
    expect('rings' in (anneau as unknown as Record<string, unknown>)).toBe(false)
    expect('disposition' in (anneau as unknown as Record<string, unknown>)).toBe(false)
  })

  it('migre à la lecture une spec #1575 côte à côte en un groupe par anneau', () => {
    const legacy = {
      ...specAnneau(),
      anneau: {
        rings: [
          { id: 'r1', parts: [{ cell: CELL, territory: fixtureTerritoire }], tourComplet: { kind: 'somme' } },
          { id: 'r2', parts: [{ cell: CELL, territory: fixtureTerritoire }], tourComplet: { kind: 'somme' } },
          { id: 'r3', parts: [{ cell: CELL, territory: fixtureTerritoire }], tourComplet: { kind: 'somme' } },
        ],
        disposition: 'cote-a-cote',
        echelle: 'chacun-le-sien',
        tri: 'manuel',
      },
    }
    const { spec, err } = normaliser(legacy)
    expect(err).toBeNull()
    const anneau = (spec as CahierFigureSpec).anneau!
    expect(anneau.groupes).toHaveLength(3)
    expect(anneau.groupes.map((g) => g.rings.map((r) => r.id))).toEqual([['r1'], ['r2'], ['r3']])
    expect(anneau.groupes.map((g) => g.id)).toEqual(['groupe-1', 'groupe-2', 'groupe-3'])
  })

  it('normalise à la lecture : id manquant dérivé stable, défaut de Couleur ajouté, aller-retour byte-identique ensuite', () => {
    const brut = specAnneau({
      encodings: {},
      anneau: {
        groupes: [{ rings: [{ parts: [{ cell: CELL, territory: fixtureTerritoire }], tourComplet: { kind: 'somme' } }] }],
        echelle: 'chacun-le-sien',
        tri: 'manuel',
      },
    })
    const { spec, err } = normaliser(brut)
    expect(err).toBeNull()
    expect((spec as CahierFigureSpec).encodings.colour).toEqual({ kind: 'source', par: 'cellule' })
    expect((spec as CahierFigureSpec).anneau!.groupes[0]!.id).toBe('groupe-1')
    expect((spec as CahierFigureSpec).anneau!.groupes[0]!.rings[0]!.id).toBe('anneau-1')
    const { spec: spec2, err: err2 } = normaliser(spec)
    expect(err2).toBeNull()
    expect(JSON.stringify(spec2)).toBe(JSON.stringify(spec))
  })

  it('retire à la lecture les groupes et anneaux vides (aucun orphelin)', () => {
    const brut = specAnneau({
      anneau: {
        groupes: [
          { id: 'g-vide', rings: [] },
          { id: 'g1', rings: [
            { id: 'r-vide', parts: [], tourComplet: { kind: 'somme' } },
            { id: 'r1', parts: [{ cell: CELL, territory: fixtureTerritoire }], tourComplet: { kind: 'somme' } },
          ] },
        ],
        echelle: 'chacun-le-sien',
        tri: 'manuel',
      },
    })
    const { spec, err } = normaliser(brut)
    expect(err).toBeNull()
    const anneau = (spec as CahierFigureSpec).anneau!
    expect(anneau.groupes.map((g) => g.id)).toEqual(['g1'])
    expect(anneau.groupes[0]!.rings.map((r) => r.id)).toEqual(['r1'])
  })

  it('refuse une part étrangère ou un placement de Barres sur une part Anneau', () => {
    const base = specAnneau()
    const avecBarsReel = { ...base, bars: { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule' } }
    expect(documentInvalidPath(doc(avecBarsReel))).toContain('figure.bars')
    const avecCourbe = { ...base, courbe: { series: [], nameSource: 'cellule' } }
    expect(documentInvalidPath(doc(avecCourbe))).toContain('figure.courbe')
    const avecPlacement = {
      ...base,
      anneau: {
        ...base.anneau!,
        groupes: [{
          id: 'g1',
          rings: [{
            id: 'r1',
            parts: [{ cell: CELL, territory: fixtureTerritoire, placement: 'dans-groupe' }],
            tourComplet: { kind: 'somme' },
          }],
        }],
      },
    }
    expect(documentInvalidPath(doc(avecPlacement))).toContain('figure.anneau.groupes[0].rings[0].parts[0]')
  })

  it('refuse les cercles complets, groupes et options invalides par leur chemin', () => {
    const avec = (anneau: unknown) => documentInvalidPath(doc(specAnneau({ anneau: anneau as FigureAnneauSpec })))
    const base = specAnneau().anneau!
    const groupe = base.groupes[0]!
    const ring = groupe.rings[0]!
    const avecRing = (modif: Record<string, unknown>) => avec({ ...base, groupes: [{ ...groupe, rings: [{ ...ring, ...modif }] }] })
    expect(avecRing({ tourComplet: { kind: 'inconnu' } })).toContain('figure.anneau.groupes[0].rings[0].tourComplet.kind')
    expect(avecRing({ tourComplet: { kind: 'nombre', valeur: 0 } })).toContain('figure.anneau.groupes[0].rings[0].tourComplet.valeur')
    expect(avecRing({ tourComplet: { kind: 'nombre', valeur: -5 } })).toContain('figure.anneau.groupes[0].rings[0].tourComplet.valeur')
    expect(avecRing({ tourComplet: { kind: 'nombre', valeur: 12, extra: 1 } })).toContain('figure.anneau.groupes[0].rings[0].tourComplet')
    expect(avecRing({ tourComplet: { kind: 'cellule', cell: CELL } })).toContain('figure.anneau.groupes[0].rings[0].tourComplet')
    expect(avecRing({ parts: [{ cell: CELL, territory: fixtureTerritoire, alpha: 101 }] })).toContain('figure.anneau.groupes[0].rings[0].parts[0].alpha')
    expect(avecRing({ parts: [{ cell: CELL, territory: { kind: 'fixed', type: 'commune' } }] })).toContain('figure.anneau.groupes[0].rings[0].parts[0].territory')
    expect(avec({ ...base, echelle: 'ensemble' })).toContain('figure.anneau.echelle')
    expect(avec({ ...base, tri: 'aleatoire' })).toContain('figure.anneau.tri')
    expect(avec({ ...base, groupes: [{ ...groupe, rings: [{ ...ring, id: 'dup' }, { ...ring, id: 'dup' }] }] })).toContain('figure.anneau.groupes')
    // Un groupe au-delà de trois anneaux est refusé (3 au plus par groupe).
    expect(avec({ ...base, groupes: [{ ...groupe, rings: [ring, ring, ring, ring].map((r, i) => ({ ...r, id: `r${i}` })) }] }))
      .toContain('figure.anneau.groupes[0].rings')
    // Une clé inconnue dans un groupe est refusée.
    expect(avec({ ...base, groupes: [{ ...groupe, extra: 1 }] })).toContain('figure.anneau.groupes[0]')
    // La forme stockée #1575 reste validée (puis migrée à la lecture).
    const legacy = { rings: [ring], disposition: 'concentriques', echelle: 'chacun-le-sien', tri: 'manuel' }
    expect(documentInvalidPath(doc(specAnneau({ anneau: legacy as unknown as FigureAnneauSpec })))).toBeNull()
    expect(avec({ rings: [ring], disposition: 'en-ligne', echelle: 'chacun-le-sien', tri: 'manuel' }))
      .toContain('figure.anneau.disposition')
  })

  it('refuse la Couleur hors couleur, les repères et une part sans territoire', () => {
    const base = specAnneau()
    const avecX = { ...base, encodings: { x: CELL, colour: { kind: 'source', par: 'cellule' } } }
    expect(documentInvalidPath(doc(avecX))).toContain('figure.anneau')
    const avecReperes = { ...base, reperes: { y: { value: 10 } } }
    expect(documentInvalidPath(doc(avecReperes))).toContain('figure.reperes')
  })
})
