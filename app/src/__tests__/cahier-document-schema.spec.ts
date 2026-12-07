import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'

import { extensionsCahier } from '@/atelier/editorSchema'
import { ATTRS_CELLULE, ATTRS_TEXTE_FIGURE, DEFAUTS_CELLULE, NOMS_MARQUES, NOMS_NOEUDS, NOMS_NOEUDS_TEXTE_FIGURE } from '@/cahier/document'

describe('cahier schema (single source)', () => {
  it('editor node and mark names match document.ts', () => {
    const schema = getSchema(extensionsCahier())
    expect(Object.keys(schema.nodes).sort()).toEqual([...NOMS_NOEUDS].sort())
    expect(Object.keys(schema.marks).sort()).toEqual([...NOMS_MARQUES].sort())
  })

  it('figure text node attributes match document.ts', () => {
    const schema = getSchema(extensionsCahier())
    for (const name of NOMS_NOEUDS_TEXTE_FIGURE) {
      const attrs = schema.nodes[name].spec.attrs ?? {}
      expect(Object.keys(attrs).sort(), name).toEqual([...ATTRS_TEXTE_FIGURE].sort())
      expect(attrs.auto?.default, name).toBe(true)
    }
  })

  it('tableCell attributes match document.ts', () => {
    const schema = getSchema(extensionsCahier())
    const cellAttrs = schema.nodes.tableCell.spec.attrs ?? {}
    expect(Object.keys(cellAttrs).sort()).toEqual([...ATTRS_CELLULE].sort())
    expect(cellAttrs.borderTop?.default).toBe(DEFAUTS_CELLULE.borderTop)
    expect(cellAttrs.borderRight?.default).toBe(DEFAUTS_CELLULE.borderRight)
    expect(cellAttrs.borderBottom?.default).toBe(DEFAUTS_CELLULE.borderBottom)
    expect(cellAttrs.borderLeft?.default).toBe(DEFAUTS_CELLULE.borderLeft)
    expect(cellAttrs.borderColor?.default).toBe(DEFAUTS_CELLULE.borderColor)
    expect(cellAttrs.borderWidth?.default).toBe(DEFAUTS_CELLULE.borderWidth)
    expect(cellAttrs.padding?.default).toBe(DEFAUTS_CELLULE.padding)
    expect(cellAttrs.verticalAlign?.default).toBe(DEFAUTS_CELLULE.verticalAlign)
    expect(cellAttrs.background?.default).toBe(DEFAUTS_CELLULE.background)
  })

  it('tableHeader attributes match document.ts', () => {
    const schema = getSchema(extensionsCahier())
    const cellAttrs = schema.nodes.tableHeader.spec.attrs ?? {}
    expect(Object.keys(cellAttrs).sort()).toEqual([...ATTRS_CELLULE].sort())
  })
})
