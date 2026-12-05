<script setup lang="ts">
/**
 * Renders a Cahier document JSON without Tiptap (ADR-0052 decision 3).
 * Used by Aperçu and must never import @tiptap/* or prosemirror-*.
 */
import { computed } from 'vue'
import type { CahierDocument } from '@/cahier/document'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import CahierFigure from '@/cahier/figure/CahierFigure.vue'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'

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

// A small recursive renderer using render function to avoid template recursion limits.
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
    const renderMarks = (text: string, marks: any[]) => {
      let node: any = text
      for (const m of marks ?? []) {
        if (m.type === 'bold') node = h('strong', {}, [node])
        else if (m.type === 'italic') node = h('em', {}, [node])
        else if (m.type === 'underline') node = h('u', {}, [node])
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
        case 'paragraph': return h('p', { key: i, style: ta }, inline(n.content))
        case 'heading': {
          const level = Number(n.attrs?.level) === 3 ? 'h3' : 'h2'
          return h(level, { key: i, style: ta }, inline(n.content))
        }
        case 'bulletList': return h('ul', { key: i }, (n.content || []).map((c: any, j: number) => block(c, j)))
        case 'orderedList': return h('ol', { key: i, start: n.attrs?.start ?? undefined }, (n.content || []).map((c: any, j: number) => block(c, j)))
        case 'listItem': return h('li', { key: i }, (n.content || []).map((c: any, j: number) => block(c, j)))
        case 'figure': {
          const spec = n.attrs?.spec as CahierFigureSpec | undefined
          if (!spec) return null
          return h('figure', { key: i, class: 'cahier-figure-node', 'data-cahier-figure': '' }, [
            h(CahierFigure as any, {
              figure: spec,
              reference: props.reference,
              cohorts: props.cohorts,
              discovery: props.discovery,
              uid: `r-${i}-${String((spec as any).prereglage ?? 'f')}`,
              editable: false,
              loading: props.loading,
              erreur: props.erreur,
            })
          ])
        }
        case 'table': {
          const rows = (n.content || [])
          let hasHeader = false
          rows.forEach((r: any) => (r.content || []).forEach((c: any) => { if (c.type === 'tableHeader') hasHeader = true }))
          return h('div', { key: i, class: 'cahier-table-wrap' }, [
            h('table', { class: 'cahier-table', role: hasHeader ? undefined : 'presentation' }, [
              h('tbody', {}, rows.map((row: any, ri: number) => h('tr', { key: ri }, (row.content || []).map((cell: any, ci: number) => {
                const tag = cell.type === 'tableHeader' ? 'th' : 'td'
                const a = cell.attrs || {}
                const bc = a.borderColor ? String(a.borderColor) : 'var(--cahier-encadre-bordure, var(--editorial-page-border-color))'
                const bw = `${Math.min(3, Math.max(1, Number(a.borderWidth) || 1))}px`
                const side = (on: unknown) => (on ? `${bw} solid ${bc}` : 'none')
                const style: Record<string, string> = {
                  borderTop: side(a.borderTop), borderRight: side(a.borderRight), borderBottom: side(a.borderBottom), borderLeft: side(a.borderLeft),
                  padding: a.padding === 'none' ? '0' : a.padding === 'small' ? 'var(--space-1, 4px)' : 'var(--space-2, 8px)',
                  verticalAlign: String(a.verticalAlign ?? 'top'),
                }
                if (a.background) style.backgroundColor = String(a.background)
                if (a.colwidth && Array.isArray(a.colwidth) && a.colwidth.length) style.width = `${a.colwidth.reduce((s:number,v:number)=>s+Number(v||0),0)}px`
                const attrs: any = { key: ci, style }
                if (Number(a.colspan) > 1) attrs.colspan = Number(a.colspan)
                if (Number(a.rowspan) > 1) attrs.rowspan = Number(a.rowspan)
                return h(tag, attrs, (cell.content || []).map((c: any, k: number) => block(c, k)))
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
  <div class="cahier-renderer">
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
.cahier-renderer { min-width: 0; }
.cahier-renderer :deep(.cahier-doc) { font-size: var(--cahier-font-size, 1rem); line-height: var(--cahier-line-height, 1.55); color: inherit; }
.cahier-renderer :deep(.cahier-doc > * + *) { margin-top: 12px; }
.cahier-renderer :deep(p), .cahier-renderer :deep(h2), .cahier-renderer :deep(h3), .cahier-renderer :deep(ul), .cahier-renderer :deep(ol), .cahier-renderer :deep(figure) { margin: 0; }
.cahier-renderer :deep(h2) { font-size: 1.4rem; line-height: 1.25; }
.cahier-renderer :deep(h3) { font-size: 1.15rem; line-height: 1.25; }
.cahier-renderer :deep(ul), .cahier-renderer :deep(ol) { padding-inline-start: 1.4em; }
.cahier-renderer :deep(.cahier-table-wrap) { max-width: 100%; overflow: visible; }
.cahier-renderer :deep(table.cahier-table) { border-collapse: collapse; border-spacing: 0; table-layout: fixed; width: 100%; max-width: 100%; min-width: 0; }
.cahier-renderer :deep(table.cahier-table td),
.cahier-renderer :deep(table.cahier-table th) { min-width: 0; overflow-wrap: anywhere; word-break: break-word; }
.cahier-renderer :deep(table.cahier-table th) { font-weight: 700; text-align: left; }
.cahier-renderer :deep(.cahier-figure-node) { margin: 0; }
</style>
