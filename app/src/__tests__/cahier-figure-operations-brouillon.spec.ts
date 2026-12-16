import { describe, expect, it } from 'vitest'

import {
  appliquerFiltresSegments, changerPartieBarres, changerPartieCourbe, changerPrereglage,
  commettreFigure, definirEncodage, definirFiltre, definirNiveau, retirerEncodage,
} from '@/cahier/figure/operations'
import { REGISTRE_MARQUES, descripteurMarque } from '@/cahier/figure/operations/registreMarques'
import { figurePourPrereglage } from '@/cahier/figure/prereglages'
import type { FiltreSpecData } from '@/cahier/figure/core/filtre'
import type { CahierFigureSpec, FigureCell, FigureColourReference } from '@/cahier/figure/types'

const cellA: FigureCell = { resource: 'chomage', coordinates: { sex: 'F' } }
const cellB: FigureCell = { resource: 'revenu', coordinates: { detail: 'median' } }
const refCouleur: FigureColourReference = { kind: 'reference', attribute: 'densite' }

function spec(overrides: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'nuage',
    mark: 'point',
    rows: { kind: 'level', level: 'commune' },
    encodings: { x: cellA, y: cellA },
    display: { title: true, subtitle: false, axisTitles: true, legend: true, sources: true },
    texts: {},
    ...overrides,
  }
}

const filtreActif: FiltreSpecData = {
  conditions: {
    A: { source: { kind: 'cellule', cellule: cellA, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } },
  },
  expression: 'A',
  auto: true,
}

const barsSpec = (): CahierFigureSpec => ({
  ...spec(),
  prereglage: 'barres',
  mark: 'bar',
  encodings: {},
  bars: {
    bars: [{ barres: [{ segments: [{ cell: cellA, territory: { kind: 'cahier' } }] }] }],
    orientation: 'colonnes',
    sort: 'manuel',
    percentScale: false,
    nameSource: 'cellule',
    colourSource: 'cellule',
  },
})

const courbeSpec = (): CahierFigureSpec => ({
  ...spec(),
  prereglage: 'courbe',
  mark: 'line',
  encodings: {},
  courbe: {
    series: [{ cell: cellA, territory: { kind: 'cahier' } }],
    nameSource: 'cellule',
    colourSource: 'cellule',
  },
})

describe('opérations de brouillon (slice 2)', () => {
  it('definirEncodage pose une Cellule sur un encodage', () => {
    const next = definirEncodage(spec({ encodings: { x: cellA } }), 'y', cellB)
    expect(next.encodings.y).toEqual(cellB)
    expect(next.encodings.x).toEqual(cellA)
  })

  it('definirEncodage pose un attribut de référence Couleur', () => {
    const next = definirEncodage(spec(), 'colour', refCouleur)
    expect(next.encodings.colour).toEqual(refCouleur)
  })

  it('definirEncodage retire un encodage quand la source est null', () => {
    const next = definirEncodage(spec({ encodings: { x: cellA, y: cellA, colour: cellB } }), 'colour', null)
    expect(next.encodings.colour).toBeUndefined()
    expect(next.encodings.x).toEqual(cellA)
  })

  it('definirNiveau change le niveau et ne garde que les encodages valides au niveau cible', () => {
    const base = spec({ encodings: { x: cellA, y: cellB, colour: refCouleur } })
    const next = definirNiveau(base, 'epci', (source) => source !== cellB)
    expect(next.rows).toEqual({ kind: 'level', level: 'epci' })
    expect(next.encodings.x).toEqual(cellA)
    expect(next.encodings.y).toBeUndefined()
    expect(next.encodings.colour).toEqual(refCouleur)
  })

  it('definirNiveau sans validateur garde les encodages (par défaut tout valide)', () => {
    const next = definirNiveau(spec(), 'region')
    expect(next.rows.level).toBe('region')
    expect(next.encodings.x).toEqual(cellA)
  })

  it('definirFiltre pose le filtre de figure', () => {
    const next = definirFiltre(spec(), filtreActif)
    expect(next.filtre).toEqual(filtreActif)
    expect(next.filtre).not.toBe(filtreActif)
  })

  it('definirFiltre retire le filtre quand null ou vide', () => {
    const avec = spec({ filtre: filtreActif })
    expect(definirFiltre(avec, null).filtre).toBeUndefined()
    expect(definirFiltre(avec, { conditions: {}, expression: '', auto: true }).filtre).toBeUndefined()
  })

  it('appliquerFiltresSegments applique un filtre sur un segment au niveau spec', () => {
    const base = barsSpec()
      // id may be absent; apply via known key shape after ensuring ids by using the real bar id from normalized shape
    // the bar has no explicit id, but appliquerFiltreSegments normalizes; use the stable fallback 'barre-0'
    const next = appliquerFiltresSegments(base, { 'barre-0::0': filtreActif })
    expect(next.bars?.bars[0]?.barres[0]?.segments[0]?.filtre).toEqual(filtreActif)
  })

  it('appliquerFiltresSegments est un no-op sans part barres', () => {
    const base = spec()
    expect(appliquerFiltresSegments(base, { 'barre-0::0': filtreActif })).toBe(base)
  })

  it('changerPrereglage change le préréglage en conservant la marque et le reste', () => {
    const base = spec({ prereglage: 'nuage-a' })
    const next = changerPrereglage(base, 'nuage-b')
    expect(next.prereglage).toBe('nuage-b')
    expect(next.mark).toBe('point')
    expect(next.encodings).toEqual(base.encodings)
  })
})

describe('descripteurs : brouillon vide et complétude', () => {
  it('chaque marque expose un panneau, un brouillonVide et estComplet', () => {
    for (const mark of ['point', 'bar', 'line'] as const) {
      const d = descripteurMarque(mark)
      expect(['nuage', 'barres', 'courbe']).toContain(d.panneau)
      expect(typeof d.brouillonVide).toBe('function')
      expect(typeof d.estComplet).toBe('function')
    }
  })

  it('brouillonVide du nuage reprend la logique figurePourPrereglage (point)', () => {
    const fromDesc = descripteurMarque('point').brouillonVide('nuage', 'commune')
    const fromFn = figurePourPrereglage('nuage', 'commune')
    expect(fromDesc).toEqual(fromFn)
  })

  it('brouillonVide des barres reprend la logique figurePourPrereglage (bar)', () => {
    const fromDesc = descripteurMarque('bar').brouillonVide('barres', 'commune')
    const fromFn = figurePourPrereglage('barres', 'commune')
    expect(fromDesc).toEqual(fromFn)
  })

  it('brouillonVide de la courbe reprend la logique figurePourPrereglage (line)', () => {
    const fromDesc = descripteurMarque('line').brouillonVide('courbe', 'commune')
    const fromFn = figurePourPrereglage('courbe', 'commune')
    expect(fromDesc).toEqual(fromFn)
  })

  it('estComplet barres reflète bars.length', () => {
    const d = descripteurMarque('bar')
    expect(d.estComplet(barsSpec())).toBe(true)
    expect(d.estComplet(figurePourPrereglage('barres', 'commune')!)).toBe(false)
  })

  it('estComplet courbe reflète series.length', () => {
    const d = descripteurMarque('line')
    expect(d.estComplet(courbeSpec())).toBe(true)
    expect(d.estComplet(figurePourPrereglage('courbe', 'commune')!)).toBe(false)
  })

  it('estComplet nuage exige les encodages requis valides', () => {
    const d = descripteurMarque('point')
    const base = spec({ encodings: { x: cellA, y: cellA } })
    const valide = (c: unknown) => Boolean(c)
    expect(d.estComplet(base, { encodagesRequis: ['x', 'y'], celluleValide: valide as never })).toBe(true)
    expect(d.estComplet(spec({ encodings: { x: cellA } }), { encodagesRequis: ['x', 'y'], celluleValide: valide as never })).toBe(false)
  })

  it('le registre couvre les trois marques du dialogue', () => {
    expect(Object.keys(REGISTRE_MARQUES).sort()).toEqual(['bar', 'line', 'point'])
  })
})

describe('équivalence dialogue / boîte à outils (mêmes opérations => même spec commise)', () => {
  it('changement de Cellule Couleur (nuage) : palette purgée, résultat identique', () => {
    const avant = spec({ encodings: { x: cellA, y: cellA, colour: cellA }, colours: { categories: { A: '#111' } } })
    // Chemin « boîte à outils » / opération directe
    const apresOutil = definirEncodage(avant, 'colour', cellB)
    // Chemin « dialogue » : le brouillon subit la même opération nommée
    const brouillonDialogue = definirEncodage({ ...avant }, 'colour', cellB)
    const commitOutil = commettreFigure(avant, apresOutil)
    const commitDialogue = commettreFigure(avant, brouillonDialogue)
    expect(commitDialogue).toEqual(commitOutil)
    expect(commitDialogue.colours).toBeUndefined()
    expect(commitDialogue.encodings.colour).toEqual(cellB)
  })

  it('filtre ajouté : sous-titre activé, résultat identique', () => {
    const avant = spec()
    const apresOutil = definirFiltre(avant, filtreActif)
    const apresDialogue = definirFiltre({ ...avant }, filtreActif)
    const commitOutil = commettreFigure(avant, apresOutil)
    const commitDialogue = commettreFigure(avant, apresDialogue)
    expect(commitDialogue).toEqual(commitOutil)
    expect(commitDialogue.display.subtitle).toBe(true)
    expect(commitDialogue.filtre).toEqual(filtreActif)
  })

  it('encodage retiré : résultat identique', () => {
    const avant = spec({ encodings: { x: cellA, y: cellA, colour: cellB } })
    const apresOutil = retirerEncodage(avant, 'colour')
    const apresDialogue = retirerEncodage({ ...avant }, 'colour')
    expect(commettreFigure(avant, apresDialogue)).toEqual(commettreFigure(avant, apresOutil))
    expect(commettreFigure(avant, apresDialogue).encodings.colour).toBeUndefined()
  })

  it('option Barres (orientation) : résultat identique', () => {
    const avant = barsSpec()
    const apresOutil = changerPartieBarres(avant, { orientation: 'lignes' })
    const apresDialogue = changerPartieBarres({ ...avant }, { orientation: 'lignes' })
    expect(commettreFigure(avant, apresDialogue)).toEqual(commettreFigure(avant, apresOutil))
    expect(commettreFigure(avant, apresDialogue).bars?.orientation).toBe('lignes')
  })

  it('option Courbe (nameSource) : résultat identique', () => {
    const avant = courbeSpec()
    const apresOutil = changerPartieCourbe(avant, { nameSource: 'territoire' })
    const apresDialogue = changerPartieCourbe({ ...avant }, { nameSource: 'territoire' })
    expect(commettreFigure(avant, apresDialogue)).toEqual(commettreFigure(avant, apresOutil))
    expect(commettreFigure(avant, apresDialogue).courbe?.nameSource).toBe('territoire')
  })
})
