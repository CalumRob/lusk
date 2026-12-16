/**
 * Le schéma fermé de la part Barres d'une Figure (#1369).
 *
 * Les barres sont des données du document : barres ordonnées, segments
 * ordonnés, rattachement territorial en union fermée. Le schéma refuse tout
 * ce que l'application ne sait pas rendre, jamais un cas valide.
 */
import { describe, expect, it } from 'vitest'

import { documentInvalidPath } from '@/cahier/document'
import { parseLegacyV1V2 } from '@/cahier/conversion'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { displayedByDefault } from '@/cahier/figure/types'

const CELLULE = { resource: 'reseau_routier', coordinates: { detail: 'route' } }

function spec(override: Partial<CahierFigureSpec> = {}): CahierFigureSpec {
  return {
    prereglage: 'barres',
    mark: 'bar',
    rows: { kind: 'level', level: 'region' },
    encodings: {},
    display: displayedByDefault(),
    texts: {},
    bars: {
      bars: [{ barres: [{ segments: [{ cell: CELLULE, territory: { kind: 'cahier' } }] }] }],
      orientation: 'colonnes',
      sort: 'manuel',
      percentScale: false,
      nameSource: 'cellule',
      colourSource: 'cellule',
    },
    ...override,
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

describe('schéma Figure Barres (#1369)', () => {
  it('accepte une barre, une pile, le territoire du Cahier et un territoire fixé', () => {
    expect(documentInvalidPath(doc(spec()))).toBeNull()
    const barreEmpilee = spec({
      bars: {
        ...spec().bars!,
        bars: [
          { barres: [{ segments: [{ cell: CELLULE, territory: { kind: 'cahier' } }, { cell: { resource: 'b', coordinates: {} }, territory: { kind: 'cahier' } }] }] },
          { barres: [{ segments: [{ cell: { resource: 'c', coordinates: { x: '1' } }, territory: { kind: 'fixed', type: 'region', id: '53' } }] }] },
        ],
        orientation: 'lignes',
        sort: 'descendant',
        percentScale: true,
        nameSource: 'territoire',
        colourSource: 'territoire',
        reperes: { x: { value: 42, label: 'Moyenne' } },
      },
    })
    expect(documentInvalidPath(doc(barreEmpilee))).toBeNull()
  })

  it('accepte le repère sans libellé et la liste de barres vide', () => {
    const vide = spec({ bars: { ...spec().bars!, bars: [], reperes: { y: { value: 0 } } } })
    expect(documentInvalidPath(doc(vide))).toBeNull()
  })

  it('accepte les id de barres, les noms écrits par id et les étiquettes inclinées', () => {
    const avecNoms = spec({
      bars: {
        ...spec().bars!,
        bars: [{ barres: [{ id: 'ma-barre', segments: [{ cell: CELLULE, territory: { kind: 'cahier' } }] }] }],
        labels: { 'ma-barre': 'Mon nom' },
        inclineLabels: true,
      },
    })
    expect(documentInvalidPath(doc(avecNoms))).toBeNull()
    const avec = (bars: unknown) => documentInvalidPath(doc(spec({ bars: bars as CahierFigureSpec['bars'] })))
    expect(avec({ ...spec().bars!, labels: { 'ma-barre': '   ' } })).toContain('figure.bars.labels')
    expect(avec({ ...spec().bars!, labels: { x: 'y'.repeat(121) } })).toContain('figure.bars.labels')
    expect(avec({ ...spec().bars!, inclineLabels: 'oui' })).toContain('figure.bars.inclineLabels')
    expect(avec({
      ...spec().bars!,
      bars: [
        { barres: [{ id: 'doublon', segments: [{ cell: CELLULE, territory: { kind: 'cahier' } }] }] },
        { barres: [{ id: 'doublon', segments: [{ cell: CELLULE, territory: { kind: 'cahier' } }] }] },
      ],
    })).toContain('figure.bars.bars')
  })

  it('accepte les entrées de légende dans le nœud de légende ; refuse les structures invalides (#1369)', () => {
    const avecEntrees = (legendContent: unknown, titleContent: unknown = [{ type: 'text', text: 'Titre' }]) => {
      const value = spec()
      const figureNode = {
        type: 'figure', attrs: { spec: value, id: 'f1' },
        content: [
          { type: 'figureTitle', attrs: { auto: true }, content: titleContent },
          { type: 'figureSubtitle', attrs: { auto: true } },
          { type: 'figureAxisX', attrs: { auto: true } },
          { type: 'figureAxisY', attrs: { auto: true } },
          { type: 'figureLegend', attrs: { auto: true }, content: legendContent },
          { type: 'figureSource', attrs: { auto: true } },
        ],
      }
      return documentInvalidPath({ type: 'doc', content: [figureNode] })
    }
    const entree = (attrs: unknown, content: unknown = [{ type: 'text', text: 'Voiture' }]) =>
      ({ type: 'figureLegendEntry', attrs, content })
    expect(avecEntrees([entree({ key: 'cle-voiture', auto: true })])).toBeNull()
    expect(avecEntrees([entree({ key: 'cle-voiture', auto: false })])).toBeNull()
    // Titre de la légende de couleur (#1369 r17) : texte propre + rupture + entrées.
    expect(avecEntrees([
      { type: 'text', text: 'Variable' },
      { type: 'hardBreak' },
      entree({ key: 'cle-voiture', auto: true }),
    ])).toBeNull()
    expect(avecEntrees([{ type: 'text', text: 'Texte libre du Nuage' }])).toBeNull()
    expect(avecEntrees([entree({ auto: true })])).toContain('attrs.key')
    expect(avecEntrees([entree({ key: '  ', auto: true })])).toContain('attrs.key')
    expect(avecEntrees([entree({ key: 'k', auto: 'oui' })])).toContain('attrs.auto')
    expect(avecEntrees([entree({ key: 'k', auto: true, couleur: '#123456' })])).toContain('attrs')
    expect(avecEntrees([
      { type: 'figureLegendEntry', attrs: { key: 'k', auto: true }, content: [entree({ key: 'imbriquee', auto: true })] },
    ])).toContain('content')
    // Une entrée hors du nœud de légende (ici dans le titre) est refusée.
    expect(avecEntrees([], [entree({ key: 'k', auto: true })])).toContain('content')
  })

  it('les repères par axe du Nuage vivent au niveau de la Figure ; jamais avec la part Barres (#1369 r15)', () => {
    const nuage = (reperes: unknown) => documentInvalidPath(doc({
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: CELLULE, y: CELLULE },
      display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
      reperes,
    } as never))
    expect(nuage({ y: { value: 42, axis: 'y' } })).toBeNull()
    expect(nuage({ x: { value: 42 }, y: { value: 3, label: 'Seuil' } })).toBeNull()
    expect(nuage({ y: { value: 'seuil' } })).toContain('figure.reperes.y.value')
    expect(nuage({ y: { value: 1, cellule: CELLULE } })).toContain('figure.reperes.y')
    expect(nuage({ y: {} })).toContain('figure.reperes.y')
    expect(nuage({ y: { cellule: { resource: '', coordinates: {} } } })).toContain('figure.reperes.y.cellule')
    expect(nuage({ y: { cellule: CELLULE } })).toBeNull()
    expect(nuage({ x: { value: 42, axis: 'z' } })).toContain('figure.reperes.x.axis')
    expect(nuage({ z: { value: 42 } })).toContain('figure.reperes')
    expect(nuage({ value: 42 })).toContain('figure.reperes')
    const avecBars = spec({ reperes: { y: { value: 1 } } } as never)
    expect(documentInvalidPath(doc(avecBars))).toContain('figure.reperes')
  })

  it('la Couleur admet un attribut de référence du registre, rien d’autre (#1369 r17)', () => {
    const nuage = (colour: unknown) => documentInvalidPath(doc({
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: CELLULE, y: CELLULE, colour },
      display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
    } as never))
    expect(nuage(CELLULE)).toBeNull()
    expect(nuage({ kind: 'reference', attribute: 'littoral' })).toBeNull()
    expect(nuage({ kind: 'reference', attribute: 'classe-densite' })).toBeNull()
    expect(nuage({ kind: 'reference', attribute: 'inconnu' })).toContain('figure.encodings.colour')
    expect(nuage({ kind: 'autre', attribute: 'littoral' })).toContain('figure.encodings.colour')
    expect(nuage({ kind: 'reference', attribute: 'littoral', extra: 1 })).toContain('figure.encodings.colour')
    // Une référence n'est pas une Cellule : refusée sur X.
    const surX = documentInvalidPath(doc({
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { kind: 'reference', attribute: 'littoral' }, y: CELLULE },
      display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
    } as never))
    expect(surX).toContain('figure.encodings.x')
  })

  it('parité conversion : la Couleur héritée reste une Cellule, la référence suit la même règle (#1369 r17)', () => {
    const legacy = (colour: unknown) => parseLegacyV1V2({
      schemaVersion: 2, id: 'c1', title: 'T',
      pages: [{
        id: 'p1', title: 'P',
        rangees: [{
          id: 'r1', alignement: 'haut',
          colonnes: [{
            poids: 1,
            blocs: [{
              kind: 'figure', id: 'f1',
              figure: {
                prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
                encodings: { x: CELLULE, y: CELLULE, colour },
                display: { title: true, axisTitles: true, legend: true, sources: true }, texts: {},
              },
            }],
          }],
        }],
      }],
    })
    expect(legacy(CELLULE).ok).toBe(true)
    expect(legacy({ kind: 'reference', attribute: 'epci' }).ok).toBe(true)
    expect(legacy({ kind: 'reference', attribute: 'inconnu' }).ok).toBe(false)
  })

  it('refuse un segment incomplet, une barre vide et un rattachement inconnu', () => {
    const avec = (bars: unknown) => documentInvalidPath(doc(spec({ bars: bars as CahierFigureSpec['bars'] })))
    expect(avec({ ...spec().bars!, bars: [{ segments: [] }] })).toContain('figure.bars.bars')
    expect(avec({ ...spec().bars!, bars: [{ segments: [{ cell: CELLULE }] }] })).toContain('figure.bars.bars')
    expect(avec({ ...spec().bars!, bars: [{ segments: [{ cell: { resource: '', coordinates: {} }, territory: { kind: 'cahier' } }] }] })).toContain('figure.bars.bars')
    expect(avec({ ...spec().bars!, bars: [{ segments: [{ cell: CELLULE, territory: { kind: 'groupe' } }] }] })).toContain('figure.bars.bars')
    expect(avec({ ...spec().bars!, bars: [{ segments: [{ cell: CELLULE, territory: { kind: 'fixed', type: 'commune' } }] }] })).toContain('figure.bars.bars')
    expect(avec({ ...spec().bars!, bars: [{ segments: [{ cell: CELLULE, territory: { kind: 'fixed', type: 'pays', id: 'x' } }] }] })).toContain('figure.bars.bars')
  })

  it('refuse des options hors listes fermées et un repère non numérique', () => {
    const avec = (bars: unknown) => documentInvalidPath(doc(spec({ bars: bars as CahierFigureSpec['bars'] })))
    expect(avec({ ...spec().bars!, orientation: 'diagonale' })).toContain('figure.bars.orientation')
    expect(avec({ ...spec().bars!, sort: 'aleatoire' })).toContain('figure.bars.sort')
    expect(avec({ ...spec().bars!, nameSource: 'couleur' })).toContain('figure.bars.nameSource')
    expect(avec({ ...spec().bars!, colourSource: 'couleur' })).toContain('figure.bars.colourSource')
    expect(avec({ ...spec().bars!, percentScale: 'oui' })).toContain('figure.bars.percentScale')
    expect(avec({ ...spec().bars!, reperes: { y: { value: 'moyenne' } } })).toContain('figure.bars.reperes')
    expect(avec({ ...spec().bars!, reperes: { y: { value: 3, label: 'x'.repeat(81) } } })).toContain('figure.bars.reperes')
    expect(avec({ ...spec().bars!, reperes: { y: { value: 3, axis: 'z' } } })).toContain('figure.bars.reperes')
    expect(avec({ ...spec().bars!, reperes: { y: { value: 3, axis: 'y' } } })).toBeNull()
    expect(avec({ ...spec().bars!, reperes: { y: { value: 3, cellule: CELLULE } } })).toContain('figure.bars.reperes')
    expect(avec({ ...spec().bars!, reperes: { y: { cellule: CELLULE } } })).toBeNull()
    expect(avec({ ...spec().bars!, barWidth: 'geante' })).toContain('figure.bars.barWidth')
    expect(avec({ ...spec().bars!, barWidth: 'large' })).toBeNull()
  })

  it('accepte les groupes à plusieurs sous-barres, leur libellé et l’alpha par segment (#1452, #1489)', () => {
    const groupe = spec({
      bars: {
        ...spec().bars!,
        bars: [
          {
            id: 'g1', libelle: 'Mon créneau',
            barres: [
              { id: 'a', segments: [{ cell: CELLULE, territory: { kind: 'cahier' } }] },
              { id: 'b', segments: [{ cell: CELLULE, territory: { kind: 'cahier' }, alpha: 45 }] },
            ],
          },
          { barres: [{ segments: [{ cell: CELLULE, territory: { kind: 'cahier' } }] }] },
        ],
      },
    })
    expect(documentInvalidPath(doc(groupe))).toBeNull()
    // L'ancienne forme plate reste acceptée (conversion à la lecture, #1452).
    const plat = spec({
      bars: {
        ...spec().bars!,
        bars: [{ id: 'a', segments: [{ cell: CELLULE, territory: { kind: 'cahier' } }] }] as never,
      },
    })
    expect(documentInvalidPath(doc(plat))).toBeNull()
  })

  it('refuse un groupe vide, un libellé blanc, un alpha invalide, une clé historique et des id de groupes doublonnés ou confondus avec des barres (#1452, #1489)', () => {
    const avec = (bars: unknown) => documentInvalidPath(doc(spec({ bars: bars as CahierFigureSpec['bars'] })))
    const base = spec().bars!
    const uneBarre = { segments: [{ cell: CELLULE, territory: { kind: 'cahier' } }] }
    expect(avec({ ...base, bars: [{ barres: [] }] })).toContain('figure.bars.bars')
    expect(avec({ ...base, bars: [{ libelle: '   ', barres: [uneBarre] }] })).toContain('figure.bars.bars')
    expect(avec({ ...base, bars: [{ libelle: 'x'.repeat(121), barres: [uneBarre] }] })).toContain('figure.bars.bars')
    expect(avec({ ...base, bars: [{ barres: [{ segments: [{ ...uneBarre.segments[0]!, alpha: 'oui' }] }] }] })).toContain('figure.bars.bars')
    expect(avec({ ...base, bars: [{ barres: [{ demiTeinte: true, ...uneBarre }] }] })).toContain('figure.bars.bars')
    expect(avec({ ...base, bars: [{ extra: 1, barres: [uneBarre] }] })).toContain('figure.bars.bars')
    expect(avec({
      ...base,
      bars: [
        { id: 'g', barres: [uneBarre] },
        { id: 'g', barres: [uneBarre] },
      ],
    })).toContain('figure.bars.bars')
    expect(avec({
      ...base,
      bars: [{ id: 'a', barres: [{ id: 'a', ...uneBarre }] }],
    })).toContain('figure.bars.bars')
  })

  it("refuse des barres sur un Nuage, un Nuage encodé avec des barres, et un mark bar sans encodage mais avec bars d'un autre mark", () => {
    const nuage = spec({ mark: 'point', prereglage: 'nuage' })
    expect(documentInvalidPath(doc(nuage))).toContain('figure.bars')
    const mixte = spec({ encodings: { x: CELLULE } })
    expect(documentInvalidPath(doc(mixte))).toContain('figure.bars')
  })
})
