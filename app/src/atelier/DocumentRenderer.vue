<script setup lang="ts">
/**
 * Renders a Cahier document JSON without Tiptap (ADR-0052 decision 3).
 * Used by Aperçu and must never import @tiptap/* or prosemirror-*.
 */
import { computed } from 'vue'
import { styleDeCellule, type CahierDocument } from '@/cahier/document'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import CahierFigure from '@/cahier/figure/CahierFigure.vue'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'
import './cahierDoc.css'

const props = defineProps<{
  document: CahierDocument
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  loading?: boolean
  erreur?: string | null
}>()

const content = computed(() => (Array.isArray(props.document?.content) ? props.document.content : []))
</script>

<script lang="ts">
import { defineComponent, h, type PropType } from 'vue'

function styleObjectFromString(styleStr: string): Record<string, string> {
  const style: Record<string, string> = {}
  for (const part of styleStr.split(';')) {
    const [k, ...rest] = part.split(':')
    if (!k || rest.length === 0) continue
    const key = k.trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
    const val = rest.join(':').trim()
    if (val) style[key] = val
  }
  return style
}

export const CahierDocNodes = defineComponent({
  name: 'CahierDocNodes',
  props: {
    nodes: { type: Array as PropType<any[]>, default: () => [] },
    reference: { type: Array as PropType<any[]>, default: () => [] },
    cohorts: { type: Array as PropType<any[]>, default: () => [] },
    discovery: { type: Array as PropType<any[]>, default: () => [] },
    loading: { type: Boolean, default: false },
    erreur: { type: String, default: undefined as any },
  },
  setup(props) {
    const figureCache = new Map<string, any>()
    const figureSizeStyle = (attrs: any) => {
      const w = String(attrs?.width ?? 'full')
      const a = String(attrs?.align ?? 'left')
      const h = String(attrs?.height ?? 'normal')
      const maxWidth = w === 'third' ? '33%' : w === 'half' ? '50%' : w === 'two-thirds' ? '66.666%' : '100%'
      const marginLeft = a === 'center' ? 'auto' : a === 'right' ? 'auto' : '0'
      const marginRight = a === 'center' ? 'auto' : a === 'right' ? '0' : 'auto'
      const minHeight = h === 'compact' ? '180px' : h === 'tall' ? '520px' : '320px'
      return { maxWidth, marginLeft, marginRight, minHeight, width: '100%' } as Record<string, string>
    }
    const renderMarks = (text: string, marks: any[]) => {
      let node: any = text
      for (const m of marks ?? []) {
        if (m.type === 'bold') node = h('strong', {}, [node])
        else if (m.type === 'italic') node = h('em', {}, [node])
        else if (m.type === 'underline') node = h('u', {}, [node])
        else if (m.type === 'textStyle') {
          const style: Record<string, string> = {}
          if (m.attrs?.color) style.color = String(m.attrs.color)
          if (m.attrs?.fontSize) style.fontSize = String(m.attrs.fontSize)
          if (Object.keys(style).length > 0) node = h('span', { style }, [node])
        }
        else if (m.type === 'highlight') {
          const color = m.attrs?.color ? String(m.attrs.color) : null
          node = h('mark', { style: color ? { backgroundColor: color, color: 'inherit' } : undefined, 'data-color': color ?? undefined }, [node])
        }
      }
      return node
    }
    const inline = (nodes: any[] = []) => nodes.flatMap((n: any, i: number) => {
      if (!n) return []
      if (n.type === 'hardBreak') return [h('br', { key: i })]
      if (n.type === 'text') return [renderMarks(n.text ?? '', n.marks ?? [])]
      return []
    })
    const block = (n: any, i: number): any => {
      if (!n) return null
      const ta = n.attrs?.textAlign && n.attrs.textAlign !== 'left' ? { textAlign: n.attrs.textAlign } : {}
      switch (n.type) {
        case 'paragraph': {
          const children = inline(n.content)
          return h('p', { key: i, style: ta }, children.length > 0 ? children : [h('br')])
        }
        case 'heading': {
          const level = Number(n.attrs?.level) === 3 ? 'h3' : 'h2'
          const children = inline(n.content)
          return h(level, { key: i, style: ta }, children.length > 0 ? children : [h('br')])
        }
        case 'bulletList': return h('ul', { key: i }, (n.content || []).map((c: any, j: number) => block(c, j)))
        case 'orderedList': return h('ol', { key: i, start: n.attrs?.start ?? undefined }, (n.content || []).map((c: any, j: number) => block(c, j)))
        case 'listItem': return h('li', { key: i }, (n.content || []).map((c: any, j: number) => block(c, j)))
        case 'figure': {
          const spec = n.attrs?.spec as CahierFigureSpec | undefined
          if (!spec) return null
          const sizeStyle = figureSizeStyle(n.attrs)
          const specKey = JSON.stringify(spec) + '|' + JSON.stringify({w:n.attrs?.width,a:n.attrs?.align,h:n.attrs?.height})
          const cacheKey = `fig:${i}`
          const prev = figureCache.get(cacheKey)
          if (prev && prev.specKey === specKey && prev.reference === props.reference && prev.cohorts === props.cohorts && prev.discovery === props.discovery && prev.loading === props.loading && prev.erreur === props.erreur) {
            return prev.vnode
          }
          const vnode = h('figure', { key: i, class: 'cahier-figure-node', 'data-cahier-figure': '', 'data-largeur': String(n.attrs?.width ?? 'full'), 'data-align': String(n.attrs?.align ?? 'left'), 'data-hauteur': String(n.attrs?.height ?? 'normal'), style: sizeStyle }, [
            h(CahierFigure as any, {
              figure: spec,
              reference: props.reference,
              cohorts: props.cohorts,
              discovery: props.discovery,
              uid: `r-${i}-${String((spec as any).prereglage ?? 'f')}`,
              editable: false,
              loading: props.loading,
              erreur: props.erreur,
              height: String(n.attrs?.height ?? 'normal'),
            })
          ])
          figureCache.set(cacheKey, { specKey, reference: props.reference, cohorts: props.cohorts, discovery: props.discovery, loading: props.loading, erreur: props.erreur, vnode })
          return vnode
        }
        case 'image': {
          const src = typeof n.attrs?.src === 'string' ? n.attrs.src : null
          const alt = typeof n.attrs?.alt === 'string' ? n.attrs.alt : ''
          const width = typeof n.attrs?.width === 'string' ? n.attrs.width : 'full'
          return h('figure', { key: i, class: `cahier-image cahier-image--${width}`, 'data-cahier-image': '', 'data-largeur': width }, [
            src
              ? h('img', { src, alt, class: 'cahier-image__img' })
              : h('div', { class: 'cahier-image__stub', 'aria-label': 'Image à choisir' }, [
                  h('span', { class: 'cahier-image__stub-icone', 'aria-hidden': 'true' }, '🖼'),
                  h('span', { class: 'cahier-image__stub-texte' }, 'Image à choisir'),
                ]),
            alt ? h('figcaption', { class: 'cahier-image__caption' }, alt) : null,
          ])
        }
        case 'table': {
          const rows = (n.content || [])
          let hasHeader = false
          rows.forEach((r: any) => (r.content || []).forEach((c: any) => { if (c.type === 'tableHeader') hasHeader = true }))
          return h('div', { key: i, class: 'tableWrapper' }, [
            h('table', { class: 'cahier-table', role: hasHeader ? undefined : 'presentation' }, [
              h('tbody', {}, rows.map((row: any, ri: number) => h('tr', { key: ri }, (row.content || []).map((cell: any, ci: number) => {
                const tag = cell.type === 'tableHeader' ? 'th' : 'td'
                const a = (cell.attrs || {}) as Record<string, unknown>
                const style = styleObjectFromString(styleDeCellule(a))
                if (a.colwidth && Array.isArray(a.colwidth) && a.colwidth.length) style.width = `${(a.colwidth as number[]).reduce((s:number,v:number)=>s+Number(v||0),0)}px`
                const attrs: Record<string, unknown> = { key: ci, style }
                if (Number(a.colspan) > 1) attrs.colspan = Number(a.colspan)
                if (Number(a.rowspan) > 1) attrs.rowspan = Number(a.rowspan)
                const children = (cell.content || []).map((c: any, k: number) => block(c, k))
                return h(tag, attrs, children)
              }))))
            ])
          ])
        }
        default: return null
      }
    }
    return () => h('div', { class: 'cahier-doc' }, (props.nodes || []).map((n: any, i: number) => block(n, i)))
  }
})
</script>

<template>
  <div class="cahier-doc-root">
    <CahierDocNodes
      :nodes="content"
      :reference="reference as any"
      :cohorts="cohorts as any"
      :discovery="discovery as any"
      :loading="loading"
      :erreur="erreur ?? undefined"
    />
  </div>
</template>

<style scoped>
.cahier-doc-root { min-width: 0; }
</style>
