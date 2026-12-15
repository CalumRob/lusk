/**
 * Le schéma fermé de la part Courbe d'une Figure (#1471).
 *
 * Les séries sont des données du document : une Cellule sans sa coordonnée
 * d'axe, un rattachement territorial en union fermée, un id stable. L'axe est
 * stocké par son NOM déclaré, jamais par une position. Le validateur refuse,
 * par nom et chemin, tout ce que l'application ne sait pas rendre.
 */
import { describe, expect, it } from 'vitest'

import { documentFigures, documentInvalidPath } from '@/cahier/document'
import { upgradeV3FigureNodes } from '@/cahier/conversion'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'

const CELL = { resource: 'acces_equipements', coordinates: {} }

const SERIE = { id: 'serie-a', cell: CELL, territory: { kind: 'cahier' } }

function spec(override: Record<string, unknown> = {}): CahierFigureSpec {
  return {
    prereglage: 'courbe',
    mark: 'line',
    rows: { kind: 'level', level: 'commune' },
    encodings: {},
    display: displayedByDefault(),
    texts: {},
    courbe: {
      series: [SERIE],
      axe: 'horizon',
      nameSource: 'cellule',
      colourSource: 'cellule',
    },
    ...override,
  } as CahierFigureSpec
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

const avecCourbe = (courbe: unknown) => documentInvalidPath(doc(spec({ courbe })))
const base = spec().courbe as unknown as Record<string, unknown>

describe('schéma Figure Courbe (#1471)', () => {
  it('accepte une Courbe, ses séries, l’axe nommé, le Cahier et un territoire fixé', () => {
    expect(documentInvalidPath(doc(spec()))).toBeNull()
    expect(documentInvalidPath(doc(spec({
      courbe: {
        ...base,
        series: [
          SERIE,
          { cell: { resource: 'acces_velo', coordinates: {} }, territory: { kind: 'fixed', type: 'region', id: '53' } },
          { id: 'serie-c', cell: CELL, territory: { kind: 'cahier' }, demiTeinte: true },
          { id: 'serie-pop', cell: CELL, territory: { kind: 'population', level: 'epci' } },
          { id: 'serie-pop-sans-niveau', cell: CELL, territory: { kind: 'population' } },
        ],
        nameSource: 'territoire',
        colourSource: 'cellule',
        labels: { 'serie-c': 'Nom écrit' },
        inclineLabels: true,
        reperes: { y: { value: 42, label: 'Cible', axis: 'y' } },
      },
    })))).toBeNull()
    // Une Courbe neuve, sans série ni axe, est un document valide.
    expect(documentInvalidPath(doc(spec({
      courbe: { series: [], nameSource: 'cellule', colourSource: 'cellule' },
    })))).toBeNull()
    // Le repère variable (Cellule) est accepté sur y.
    expect(documentInvalidPath(doc(spec({
      courbe: { ...base, reperes: { y: { cellule: CELL, axis: 'y' } } },
    })))).toBeNull()
  })

  it('accepte display.points booléen et refuse une valeur non booléenne', () => {
    expect(documentInvalidPath(doc(spec({ display: { ...displayedByDefault(), points: true } })))).toBeNull()
    expect(documentInvalidPath(doc(spec({ display: { ...displayedByDefault(), points: false } })))).toBeNull()
    // Les Figures plus anciennes sans `points` restent valides (défaut faux).
    const sansPoints = { ...displayedByDefault() }
    delete (sansPoints as { points?: boolean }).points
    expect(documentInvalidPath(doc(spec({ display: sansPoints })))).toBeNull()
    expect(documentInvalidPath(doc(spec({ display: { ...displayedByDefault(), points: 'oui' } }))))
      .toContain('figure.display')
  })

  it('refuse une clé inconnue, un axe vide ou mal typé, une série vide ou sans Cellule', () => {
    expect(avecCourbe({ ...base, extra: 1 })).toContain('figure.courbe')
    expect(avecCourbe({ ...base, axe: '   ' })).toContain('figure.courbe.axe')
    expect(avecCourbe({ ...base, axe: 'x'.repeat(121) })).toContain('figure.courbe.axe')
    expect(avecCourbe({ ...base, series: 'non' })).toContain('figure.courbe.series')
    expect(avecCourbe({ ...base, series: [{}] })).toContain('figure.courbe.series[0]')
    expect(avecCourbe({ ...base, series: [{ ...SERIE, cell: { resource: '', coordinates: {} } }] }))
      .toContain('figure.courbe.series[0].cell')
    expect(avecCourbe({ ...base, series: [{ ...SERIE, territory: { kind: 'groupe' } }] }))
      .toContain('figure.courbe.series[0].territory')
    expect(avecCourbe({ ...base, series: [{ ...SERIE, territory: { kind: 'fixed', type: 'pays', id: 'x' } }] }))
      .toContain('figure.courbe.series[0].territory')
    // Population (#1472) : le niveau est optionnel (choix délibéré), dans la
    // liste fermée quand il est présent, aucune clé en trop.
    expect(avecCourbe({ ...base, series: [{ ...SERIE, territory: { kind: 'population' } }] })).toBeNull()
    expect(avecCourbe({ ...base, series: [{ ...SERIE, territory: { kind: 'population', level: '' } }] }))
      .toContain('figure.courbe.series[0].territory')
    expect(avecCourbe({ ...base, series: [{ ...SERIE, territory: { kind: 'population', level: 'pays' } }] }))
      .toContain('figure.courbe.series[0].territory')
    expect(avecCourbe({ ...base, series: [{ ...SERIE, territory: { kind: 'population', level: 5 } }] }))
      .toContain('figure.courbe.series[0].territory')
    expect(avecCourbe({ ...base, series: [{ ...SERIE, territory: { kind: 'population', level: 'epci', id: 'x' } }] }))
      .toContain('figure.courbe.series[0].territory')
    expect(avecCourbe({ ...base, series: [{ ...SERIE, demiTeinte: 'oui' }] }))
      .toContain('figure.courbe.series[0].demiTeinte')
    expect(avecCourbe({ ...base, series: [{ ...SERIE, filtre: { conditions: {} } }] }))
      .toContain('figure.courbe.series[0]')
  })

  it('refuse deux séries au même id écrit, et les options hors listes fermées', () => {
    expect(avecCourbe({ ...base, series: [SERIE, SERIE] })).toContain('figure.courbe.series')
    expect(avecCourbe({ ...base, series: [{ ...SERIE, id: '  ' }] })).toContain('figure.courbe.series[0].id')
    expect(avecCourbe({ ...base, nameSource: 'couleur' })).toContain('figure.courbe.nameSource')
    expect(avecCourbe({ ...base, colourSource: 'axe' })).toContain('figure.courbe.colourSource')
    expect(avecCourbe({ ...base, inclineLabels: 'oui' })).toContain('figure.courbe.inclineLabels')
    expect(avecCourbe({ ...base, labels: { a: '   ' } })).toContain('figure.courbe.labels')
    expect(avecCourbe({ ...base, labels: { a: 'x'.repeat(121) } })).toContain('figure.courbe.labels')
  })

  it('refuse le repère d’axe x : la Courbe n’a qu’un axe de mesure', () => {
    expect(avecCourbe({ ...base, reperes: { x: { value: 3 } } })).toContain('figure.courbe.reperes')
    expect(avecCourbe({ ...base, reperes: { y: { value: 'seuil' } } })).toContain('figure.courbe.reperes.y')
    expect(avecCourbe({ ...base, reperes: { y: { value: 1, cellule: CELL } } })).toContain('figure.courbe.reperes.y')
    expect(avecCourbe({ ...base, reperes: { y: { valeur: 1 } } })).toContain('figure.courbe.reperes.y')
  })

  it('refuse une Courbe mêlée aux encodages, aux Barres, ou sous un autre mark', () => {
    const surNuage = documentInvalidPath(doc(spec({ mark: 'point', prereglage: 'nuage' })))
    expect(surNuage).toContain('figure.courbe')
    const avecEncodage = documentInvalidPath(doc(spec({ encodings: { x: CELL } })))
    expect(avecEncodage).toContain('figure.courbe')
    const avecBarres = documentInvalidPath(doc(spec({
      bars: { bars: [], orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule', colourSource: 'cellule' },
    })))
    // La part Barres est refusée sous un mark « line » (chemin des Barres), et
    // jamais deux parts de type à la fois.
    expect(avecBarres).toMatch(/figure\.(bars|courbe)/)
  })

  it('refuse les repères au niveau de la Figure quand une Courbe porte les siens', () => {
    expect(documentInvalidPath(doc(spec({ reperes: { y: { value: 3 } } })))).toContain('figure.reperes')
  })

  it('va et vient : la spec Courbe reste intacte au rechargement du document', () => {
    const sauve = spec({
      courbe: {
        ...base,
        series: [
          SERIE,
          { id: 'serie-b', cell: { resource: 'acces_velo', coordinates: {} }, territory: { kind: 'fixed', type: 'region', id: '53' }, demiTeinte: true },
          { id: 'serie-pop', cell: CELL, territory: { kind: 'population', level: 'departement' } },
          { id: 'serie-pop2', cell: CELL, territory: { kind: 'population' } },
        ],
        labels: { 'serie-b': 'Ma série' },
      },
    })
    const document = doc(sauve)
    const recharge = upgradeV3FigureNodes(JSON.parse(JSON.stringify(document)))
    expect(documentInvalidPath(recharge)).toBeNull()
    const [figure] = documentFigures(recharge) as CahierFigureSpec[]
    expect(figure!.courbe).toEqual(sauve.courbe)
    expect(figure!.courbe!.labels).toEqual({ 'serie-b': 'Ma série' })
    expect(figure!.courbe!.series[2]!.territory).toEqual({ kind: 'population', level: 'departement' })
    expect(figure!.courbe!.series[3]!.territory).toEqual({ kind: 'population' })
  })
})
