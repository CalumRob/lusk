import { describe, expect, it } from 'vitest'

import { CAHIER_SCHEMA_VERSION, cahierFigures, cahierMontreSources, emptyCahier, emptyPage, pageHasContent, parseCahier, type Cahier } from '../cahier/cahier'
import { emptyDocument } from '../cahier/document'
import type { CahierFigureSpec } from '../cahier/figure/types'
import { DEFAULT_CAHIER_TITLE } from '../cahier/content'

const figureNuage = (): CahierFigureSpec => ({
  prereglage: 'nuage',
  mark: 'point',
  rows: { kind: 'level', level: 'commune' },
  encodings: {
    x: { resource: 'prix_m2', coordinates: { year: '2022' } },
    y: { resource: 'prix_m2', coordinates: { year: '2021' } },
  },
  display: { },
  texts: {},
})

function docTexte(texte: string) {
  return { type: 'doc' as const, content: [{ type: 'paragraph', content: [{ type: 'text', text: texte }] }] }
}

function cahierV3(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'cahier-1',
    title: 'Habitat',
    pages: [
      { id: 'page-1', title: 'Introduction', document: { type: 'doc', content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Un titre' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Un ' }, { type: 'text', text: 'mot', marks: [{ type: 'bold' }] }, { type: 'text', text: '.' }] },
      ] } },
      { id: 'page-2', title: 'Données', document: emptyDocument() },
    ],
  }
}

describe('cahier - modèle v3 (document)', () => {
  it('ouvre un Cahier vide avec une Page vide et le titre par défaut', () => {
    const cahier = emptyCahier('cahier-vide')
    expect(cahier.schemaVersion).toBe(3)
    expect(cahier.id).toBe('cahier-vide')
    expect(cahier.title).toBe(DEFAULT_CAHIER_TITLE)
    expect(cahier.pages).toHaveLength(1)
    expect(cahier.pages[0]?.document).toEqual(emptyDocument())
  })

  it('crée une Page vide avec les identifiants fournis', () => {
    expect(emptyPage('page-x', 'Mon chapitre')).toEqual({ id: 'page-x', title: 'Mon chapitre', document: emptyDocument() })
  })

  it('fait un aller-retour JSON sans perte', () => {
    const cahier = cahierV3()
    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(relu).toEqual({ ok: true, cahier })
  })

  it("fait un aller-retour d'une Figure, grammaire, éléments affichés et textes", () => {
    const figure = { ...figureNuage(), texts: { title: 'Un titre', x: 'Abscisses' }, display: { } }
    const cahier: Cahier = { ...cahierV3(), pages: [{ id: 'page-1', title: 'T', document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figure } }] } }] }
    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(cahierFigures(relu.cahier)).toEqual([figure])
    const node = (relu.cahier as any).pages[0].document.content[0] as any
    expect(node.type).toBe('figure')
    expect(node.content.map((n: any) => n.type)).toEqual(['figureTitle','figureSubtitle','figureAxisX','figureAxisY','figureLegend','figureSource'])
    expect(node.content[0].content[0].text).toBe('Un titre')
    expect(node.content[2].content[0].text).toBe('Abscisses')
  })

  it('accepte les alignements de figure (#1306) et les relit', () => {
    const figure: CahierFigureSpec = { ...figureNuage(), display: { }, texts: { title: 'Un titre', subtitle: 'Une précision', x: 'Abscisses', y: 'Ordonnées', legend: 'Communes littorales' }, alignments: { title: 'centre', subtitle: 'gauche' } }
    const cahier: Cahier = { ...cahierV3(), pages: [{ id: 'page-1', title: 'T', document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figure } }] } }] }
    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(cahierFigures(relu.cahier)).toEqual([figure])
    const node = (relu.cahier as any).pages[0].document.content[0] as any
    expect(node.content[0].attrs?.textAlign).toBe('center')
    expect(node.content[0].content[0].text).toBe('Un titre')
    expect(node.content[1].content[0].text).toBe('Une précision')
  })

  it('refuse une version inconnue par son nom', () => {
    const resultat = parseCahier({ ...cahierV3(), schemaVersion: 99 })
    expect(resultat.ok).toBe(false)
    if (resultat.ok) return
    expect(resultat.rejection).toBe('unknown-version')
    expect(resultat.detail).toContain('schemaVersion')
  })

  it('refuse un type de noeud interdit', () => {
    const bad = { ...cahierV3(), pages: [{ id: 'p', title: 'T', document: { type: 'doc', content: [{ type: 'script', content: [] }] } }] }
    const r = parseCahier(bad)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.detail).toContain('type')
  })

  it('refuse un H1', () => {
    const bad = { ...cahierV3(), pages: [{ id: 'p', title: 'T', document: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Non' }] }] } }] }
    const r = parseCahier(bad)
    expect(r.ok).toBe(false)
  })

  it('refuse un tableau imbriqué dans un tableau', () => {
    const inner = { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph' }] }] }] }
    const bad = { ...cahierV3(), pages: [{ id: 'p', title: 'T', document: { type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [inner] }] }] }] } }] }
    const r = parseCahier(bad)
    expect(r.ok).toBe(false)
  })

  it("refuse une Figure invalide (marque inconnue)", () => {
    const bad = { ...cahierV3(), pages: [{ id: 'p', title: 'T', document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: { ...figureNuage(), mark: 'sankey' } } }] } }] }
    const r = parseCahier(bad)
    expect(r.ok).toBe(false)
  })

  it('refuse un Cahier sans Page / invalide', () => {
    for (const value of [null, undefined, 'x', 42, [], { ...cahierV3(), pages: [] }]) {
      const r = parseCahier(value)
      expect(r.ok).toBe(false)
    }
  })

  it('détecte le contenu de page', () => {
    expect(pageHasContent(emptyPage('p', 'P'))).toBe(false)
    expect(pageHasContent({ id: 'p', title: 'P', document: docTexte('a') })).toBe(true)
  })

  it('montre les Sources dès qu\'une Figure existe', () => {
    expect(cahierMontreSources(emptyCahier())).toBe(false)
    expect(cahierMontreSources(cahierV3())).toBe(false)
    const avecFigure: Cahier = { ...cahierV3(), pages: [{ id: 'p', title: 'T', document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figureNuage() } }] } }] }
    expect(cahierMontreSources(avecFigure)).toBe(true)
  })
})

describe('conversion v1/v2 -> v3', () => {
  it('convertit un v2 (texte, colonnes, encadré, figure) et préserve le contenu', () => {
    // Forme legacy de la Figure v2 (drapeaux de texte encore dans display) ;
    // la migration v3 les retire : la présence des nœuds fait foi (#1607).
    const figure = { ...figureNuage(), display: { title: true, axisTitles: true, legend: true, sources: true } }
    const v2 = {
      schemaVersion: 2, id: 'c1', title: 'Ancien',
      pages: [{
        id: 'p1', title: 'Page',
        rangees: [
          { id: 'r1', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'b1', markdown: '## Titre\n\nUn **gras**.' }] }] },
          { id: 'r2', alignement: 'haut', colonnes: [
            { poids: 1, blocs: [{ kind: 'text', id: 'b2', markdown: 'Gauche' }] },
            { poids: 1, blocs: [{ kind: 'text', id: 'b3', markdown: 'Droite' }] },
          ] },
          { id: 'r3', alignement: 'haut', encadre: 'e1', colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'b4', markdown: 'Encadré' }] }] },
          { id: 'r4', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'b5', figure }] }] },
        ],
      }],
    }
    const r = parseCahier(v2)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.cahier.schemaVersion).toBe(3)
    const json = JSON.stringify(r.cahier)
    expect(json).toContain('Titre')
    expect(json).toContain('gras')
    expect(json).toContain('Gauche')
    expect(json).toContain('Droite')
    expect(json).toContain('Encadré')
    // figure preserved, son display de texte migré (#1607)
    expect(cahierFigures(r.cahier)).toEqual([figureNuage()])
    // columns became a table
    const hasTable = r.cahier.pages[0]!.document.content!.some((n: any) => n.type === 'table')
    expect(hasTable).toBe(true)
    // encadré has background/border
    expect(json).toContain('--cahier-encadre-fond')
    expect(json).toContain('--cahier-encadre-bordure')
  })

  it('convertit un v1 (colonnes sans poids) vers v3', () => {
    const v1 = { schemaVersion: 1, id: 'c', title: 'T', pages: [{ id: 'p', title: 'P', rangees: [{ id: 'r', colonnes: [{ blocs: [{ kind: 'text', id: 'b', markdown: 'Hello' }] }] }] }] }
    const r = parseCahier(v1)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.cahier.schemaVersion).toBe(3)
    expect(JSON.stringify(r.cahier)).toContain('Hello')
  })

  it("round-trip: un v2 converti puis relu reste identique", () => {
    const v2 = { schemaVersion: 2, id: 'c1', title: 'T', pages: [{ id: 'p1', title: 'P', rangees: [{ id: 'r1', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'b1', markdown: 'Texte' }] }] }] }] }
    const first = parseCahier(v2)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = parseCahier(JSON.parse(JSON.stringify(first.cahier)))
    expect(second).toEqual(first)
  })
})
