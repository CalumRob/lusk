import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

import { parseCahier } from '../cahier/cahier'
import { documentInvalidPath } from '../cahier/document'
import { convertLegacyCahier } from '../cahier/conversion'

describe('Document renderer (ADR-0052)', () => {
  it('n importe pas Tiptap ni ProseMirror', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../atelier/DocumentRenderer.vue'), 'utf8')
    expect(src).not.toMatch(/from ['"]@tiptap|from ['"]prosemirror|from ['"]tiptap/)
  })
})

describe('Schema document ferme (ADR-0052)', () => {
  it('refuse un H1', () => {
    const doc = { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Titre' }] }] }
    expect(documentInvalidPath(doc)).not.toBeNull()
  })

  it('refuse un tableau imbrique', () => {
    const inner = { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, background: null, borderTop: true, borderRight: true, borderBottom: true, borderLeft: true, borderColor: null, borderWidth: 1, padding: 'normal', verticalAlign: 'top' }, content: [{ type: 'paragraph' }] }] }] }
    const doc = { type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, background: null, borderTop: true, borderRight: true, borderBottom: true, borderLeft: true, borderColor: null, borderWidth: 1, padding: 'normal', verticalAlign: 'top' }, content: [inner] }] }] }] }
    expect(documentInvalidPath(doc)).not.toBeNull()
  })

  it('refuse un lien mark', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'https://example.com' } }] }] }] }
    expect(documentInvalidPath(doc)).not.toBeNull()
  })

  it('accepte un document valide', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Titre' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Bonjour ', marks: [{ type: 'bold' }] }, { type: 'text', text: 'monde' }] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'item' }] }] }] },
        { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, background: null, borderTop: true, borderRight: true, borderBottom: true, borderLeft: true, borderColor: null, borderWidth: 1, padding: 'normal', verticalAlign: 'top' }, content: [{ type: 'paragraph' }] }] }] },
      ],
    }
    expect(documentInvalidPath(doc)).toBeNull()
  })
})

describe('Conversion v1/v2 -> v3 (ADR-0052)', () => {
  it('convertit un texte en paragraphe', () => {
    const legacy = { schemaVersion: 1, id: 'c1', title: 'T', pages: [{ id: 'p1', title: 'P', rangees: [{ id: 'r1', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'b1', markdown: 'Bonjour' }] }] }] }] }
    const r = convertLegacyCahier(legacy as any) as any
    expect(r.pages[0].document.content[0].type).toBe('paragraph')
  })

  it('convertit une rangee multi-colonnes en tableau sans bordure', () => {
    const legacy = { schemaVersion: 2, id: 'c1', title: 'T', pages: [{ id: 'p1', title: 'P', rangees: [{ id: 'r1', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'b1', markdown: 'A' }] }, { poids: 1, blocs: [{ kind: 'text', id: 'b2', markdown: 'B' }] }] }] }] }
    const r = convertLegacyCahier(legacy as any) as any
    const table = r.pages[0].document.content[0]
    expect(table.type).toBe('table')
    expect(table.content[0].content[0].attrs.borderTop).toBe(false)
  })

  it('convertit un encadre en cellule avec tokens de fond/bordure', () => {
    const legacy = { schemaVersion: 2, id: 'c1', title: 'T', pages: [{ id: 'p1', title: 'P', rangees: [{ id: 'r1', alignement: 'haut', encadre: 'e1', colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'b1', markdown: 'Note' }] }] }] }] }
    const r = convertLegacyCahier(legacy as any) as any
    const table = r.pages[0].document.content[0]
    const cell = table.content[0].content[0]
    expect(cell.attrs.background).toBe('var(--cahier-encadre-fond)')
    expect(cell.attrs.borderColor).toBe('var(--cahier-encadre-bordure)')
  })

  it('round-trip: parseCahier convertit v1 en v3', () => {
    const legacy = { schemaVersion: 1, id: 'c1', title: 'T', pages: [{ id: 'p1', title: 'P', rangees: [{ id: 'r1', alignement: 'haut', colonnes: [{ poids: 1, blocs: [] }] }] }] }
    const r = parseCahier(legacy)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.cahier.schemaVersion).toBe(3)
  })
})


describe('Schema document - image et marques (1316/1317)', () => {
  it('accepte une image stub et des marques textStyle/highlight', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [
          { type: 'text', text: 'Couleur', marks: [{ type: 'textStyle', attrs: { color: '#b3261e', fontSize: '18px' } }] },
          { type: 'text', text: ' et surligné', marks: [{ type: 'highlight', attrs: { color: '#fff59d' } }] },
        ] },
        { type: 'image', attrs: { src: null, alt: 'Légende', width: 'full' } },
      ],
    }
    expect(documentInvalidPath(doc)).toBeNull()
  })

  it('refuse une image avec un src non texte', () => {
    const doc = { type: 'doc', content: [{ type: 'image', attrs: { src: 123, alt: '', width: 'full' } }] }
    expect(documentInvalidPath(doc)).not.toBeNull()
  })
})

describe('Schema document - figure couleurs.scale (#1336)', () => {
  const figure = {
    type: 'figure',
    attrs: {
      spec: {
        prereglage: 'nuage',
        mark: 'point',
        rows: { kind: 'level', level: 'commune' },
        encodings: {
          x: { resource: 'a', coordinates: { c: '1' } },
          y: { resource: 'b', coordinates: { c: '2' } },
          colour: { resource: 'c', coordinates: { c: '3' } },
        },
        display: { title: true, axisTitles: true, legend: true, sources: true },
        texts: {},
        colours: {
          scale: { preset: 'terracotta', mode: 'classes', classes: 5 },
        },
      },
      id: 'f1',
    },
    content: [
      { type: 'figureTitle', attrs: { auto: true } },
      { type: 'figureSubtitle', attrs: { auto: true } },
      { type: 'figureAxisX', attrs: { auto: true } },
      { type: 'figureAxisY', attrs: { auto: true } },
      { type: 'figureLegend', attrs: { auto: true } },
      { type: 'figureSource', attrs: { auto: true } },
    ],
  }

  it('accepte une échelle séquentielle', () => {
    const doc = { type: 'doc', content: [figure] }
    expect(documentInvalidPath(doc)).toBeNull()
  })

  it('accepte une échelle divergente avec seuil choisi', () => {
    const doc = { type: 'doc', content: [{ ...figure, attrs: { ...figure.attrs, spec: { ...figure.attrs.spec, colours: { scale: { preset: 'corail-indigo', mode: 'continu', classes: 4, center: { kind: 'value', value: 50 } } } } } }] }
    expect(documentInvalidPath(doc)).toBeNull()
  })

  it('accepte une échelle personnalisée à 2 ou 3 teintes et le milieu de l\'étendue', () => {
    const withScale = (scale: unknown) => ({ type: 'doc', content: [{ ...figure, attrs: { ...figure.attrs, spec: { ...figure.attrs.spec, colours: { scale } } } }] })
    expect(documentInvalidPath(withScale({ preset: 'personnalise', mode: 'classes', classes: 6, colors: ['#fff', '#000'] }))).toBeNull()
    expect(documentInvalidPath(withScale({ preset: 'personnalise', mode: 'classes', classes: 4, colors: ['#00f', '#fff', '#f00'], center: { kind: 'milieu' } }))).toBeNull()
    expect(documentInvalidPath(withScale({ preset: 'corail-indigo', mode: 'classes', classes: 5, center: { kind: 'zero' } }))).toBeNull()
    // Nombre de classes libre dans 3–10 (#1391 retour propriétaire).
    expect(documentInvalidPath(withScale({ preset: 'terracotta', mode: 'classes', classes: 3 }))).toBeNull()
    expect(documentInvalidPath(withScale({ preset: 'terracotta', mode: 'classes', classes: 10 }))).toBeNull()
    expect(documentInvalidPath(withScale({ preset: 'terracotta', mode: 'classes', classes: 11 }))).toContain('colours.scale.classes')
  })

  it('refuse une échelle avec mauvaises bornes/couleurs', () => {
    const bad = { type: 'doc', content: [{ ...figure, attrs: { ...figure.attrs, spec: { ...figure.attrs.spec, colours: { scale: { preset: 'terracotta', mode: 'classes', classes: 2 } } } } }] }
    expect(documentInvalidPath(bad)).toContain('colours.scale.classes')
  })

  it('refuse un préréglage inconnu, des couleurs hors personnalisé, un centre sur une séquentielle', () => {
    const withScale = (scale: unknown) => ({ type: 'doc', content: [{ ...figure, attrs: { ...figure.attrs, spec: { ...figure.attrs.spec, colours: { scale } } } }] })
    expect(documentInvalidPath(withScale({ preset: 'inconnu', mode: 'classes', classes: 5 }))).toContain('colours.scale.preset')
    expect(documentInvalidPath(withScale({ preset: 'personnalise', mode: 'classes', classes: 5 }))).toContain('colours.scale.colors')
    expect(documentInvalidPath(withScale({ preset: 'terracotta', mode: 'classes', classes: 5, colors: ['#fff', '#000'] }))).toContain('colours.scale.colors')
    expect(documentInvalidPath(withScale({ preset: 'terracotta', mode: 'classes', classes: 5, center: { kind: 'zero' } }))).toContain('colours.scale.center')
    expect(documentInvalidPath(withScale({ preset: 'corail-indigo', mode: 'classes', classes: 5, center: { kind: 'zero', value: 3 } }))).toContain('colours.scale.center')
  })
})
