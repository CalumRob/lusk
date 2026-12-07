<script setup lang="ts">
/**
 * Renders a Cahier document JSON without Tiptap (ADR-0052 decision 3).
 * Used by Apercu and must never import @tiptap/* or prosemirror-*.
 */
import { computed, defineComponent, h, type PropType } from 'vue'
import { styleDeCellule, type CahierDocument } from '@/cahier/document'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import { composeFigure } from '@/cahier/figure/grammar'
import CahierScatterCloud from '@/cahier/figure/marks/CahierScatterCloud.vue'
import CahierEvidenceSource from '@/fiche/prototype/CahierEvidenceSource.vue'
import { sourceEvidence } from '@/cahier/figure/sources'
import { CAHIER_SCATTER_HEIGHTS } from '@/cahier/figure/marks/cahierScatterGeometry'
import { NOMS_TYPES } from '@/fiche/onglets'
import { FIGURE_COMMANDES_LABEL, FIGURE_SOURCES_CHARGEMENT_TEXT, FIGURE_VALEURS_CHARGEMENT_TEXT, FIGURE_X_LABEL, FIGURE_Y_LABEL, SOURCES_LABEL, figurePlotLabel } from '@/cahier/content'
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

const CahierDocNodes = defineComponent({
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
          if (m.attrs?.fontFamily) style.fontFamily = String(m.attrs.fontFamily)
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
          const d = (spec as any).display ?? {}
          const show = {
            title: d.title !== false,
            subtitle: d.subtitle !== false,
            axisTitles: d.axisTitles !== false,
            legend: d.legend !== false,
            sources: d.sources !== false,
          }
          const model = composeFigure({ spec, reference: props.reference as any, cohorts: props.cohorts as any, discovery: props.discovery as any })
          const markColor = (spec as any).colours?.mark ?? 'var(--cahier-theme-strong)'
          const points = (model.points ?? []).map((pt: any) => ({ key: pt.key, x: pt.x, y: pt.y, isFocal: false, fill: markColor }))
          const territoires = new Map((model.points ?? []).map((pt: any) => [pt.key, pt.territory]))
          const fmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
          const describe = (pt: any) => {
            const terr = territoires.get(pt.key) as any
            const val = (value: number, unite: string | null) => { const t = fmt.format(value); return unite ? t + ' ' + unite : t }
            return { title: terr?.nom ?? pt.key, subtitle: (NOMS_TYPES as any)[(model as any).level] ?? '', rows: [
              { label: FIGURE_X_LABEL, value: val(pt.x, (model as any).axes?.x?.unit ?? null), tone: 'neutral' },
              { label: FIGURE_Y_LABEL, value: val(pt.y, (model as any).axes?.y?.unit ?? null), tone: 'neutral' },
            ] }
          }
          const uid = `r-${i}-${String((spec as any).prereglage ?? 'f')}`
          const sourceEntries = ((model as any).sources?.entries ?? []) as any[]
          const sourceText = sourceEntries.length ? sourceEntries.map((src: any) => [src.name, src.version ?? src.vintageId].filter(Boolean).join(' ')).join(' · ') : (props.loading ? FIGURE_SOURCES_CHARGEMENT_TEXT : '')
          const defaultTextFor = (type: string): string => {
            if (type === 'figureTitle') return (model as any).title ?? ''
            if (type === 'figureSubtitle') return (model as any).subtitle ?? ''
            if (type === 'figureAxisX') return (model as any).axes?.x?.title ?? ''
            if (type === 'figureAxisY') return (model as any).axes?.y?.title ?? ''
            if (type === 'figureLegend') return (model as any).legend?.entries?.[0]?.label ?? ''
            if (type === 'figureSource') return sourceText
            return ''
          }
          const authored = (type: string): string => {
            const child = (n.content || []).find((c: any) => c?.type === type)
            const walk = (nodes: any[] | undefined): string => (nodes ?? [])
              .map((node: any) => (node?.type === 'text' ? String(node.text ?? '') : walk(node?.content)))
              .join('')
            return child ? walk(child.content) : ''
          }
          const axisYText = (authored('figureAxisY') as string).trim() || (show.axisTitles ? ((model as any).axes?.y?.title ?? '') : '')
          const chartHeight = (CAHIER_SCATTER_HEIGHTS as any)[String(n.attrs?.height ?? 'normal')] ?? 320
          const textChildren = (n.content || []).map((c: any, j: number) => {
            if (!c) return null
            const ta2 = c.attrs?.textAlign ? { textAlign: c.attrs.textAlign } : {}
            const cls = 'cahier-figure-text cahier-figure-text--' + String(c.type).replace('figure', '').replace(/[A-Z]/g, (m: string) => '-' + m.toLowerCase()).replace(/^-/, '')
            const inner = inline(c.content)
            const fallback = defaultTextFor(String(c.type))
            const dataAttrs: any = { 'data-figure-text': c.type }
            const tag = c.type === 'figureSource' ? 'div' : 'p'
            // The derived sources keep main's evidence markup (block entries with
            // their credit); the author's wording, when present, replaces it.
            if (c.type === 'figureSource' && !inner.length && sourceEntries.length) {
              return h(tag, { key: 't' + j, class: cls, style: ta2, ...dataAttrs },
                sourceEntries.map((entry: any, k: number) => h(CahierEvidenceSource as any, {
                  key: k,
                  class: 'cahier-figure__source',
                  source: sourceEvidence(entry),
                })))
            }
            if (!inner.length && fallback) dataAttrs['data-placeholder'] = fallback
            return h(tag, { key: 't' + j, class: cls, style: ta2, ...dataAttrs }, inner.length ? inner : (fallback ? [fallback] : [h('br')]))
          })
          return h('figure', {
            key: i,
            class: 'cahier-figure-node cahier-figure',
            'data-cahier-figure': '',
            'data-largeur': String(n.attrs?.width ?? 'full'),
            'data-align': String(n.attrs?.align ?? 'left'),
            'data-hauteur': String(n.attrs?.height ?? 'normal'),
            style: {
              ...sizeStyle,
              '--cahier-figure-mark-color': markColor,
              '--figure-plot-height': `${chartHeight - 96}px`,
              '--figure-sources-label': `"${SOURCES_LABEL} :"`,
            } as any,
            'data-hide-title': !show.title ? '' : undefined,
            'data-hide-subtitle': !show.subtitle ? '' : undefined,
            'data-hide-axes': !show.axisTitles ? '' : undefined,
            'data-hide-legend': !show.legend ? '' : undefined,
            'data-hide-sources': !show.sources ? '' : undefined,
          }, [
            h('div', { class: 'cahier-figure-grid' }, [
              h('div', { class: 'cahier-figure-texts', style: { display: 'contents' } }, textChildren),
              h('div', { class: 'cahier-figure-chart-area' }, [
                (model as any).mark === 'point'
                  ? h(CahierScatterCloud as any, {
                      class: 'cahier-figure__nuage',
                      points,
                      title: '',
                      xTitle: '',
                      yTitle: axisYText,
                      describe,
                      domainValues: [],
                      xMinimum: (model as any).axes?.x?.minimum,
                      xMaximum: (model as any).axes?.x?.maximum,
                      yMinimum: (model as any).axes?.y?.minimum,
                      yMaximum: (model as any).axes?.y?.maximum,
                      domainKey: JSON.stringify(spec.encodings ?? {}),
                      regionId: uid + '-nuage',
                      uid,
                      plotHeight: chartHeight,
                      plotLabel: figurePlotLabel((model.points ?? []).length, (model as any).title ?? 'Figure'),
                      emptyText: (model as any).emptyText ?? '',
                      loading: props.loading,
                      loadingText: FIGURE_VALEURS_CHARGEMENT_TEXT,
                      errorText: props.erreur ?? '',
                      controlsLabel: FIGURE_COMMANDES_LABEL,
                    }, { 'y-title': () => null })
                  : h('p', { class: 'cahier-figure__non-rendue' }, "Ce type de figure n'est pas encore disponible.")
              ]),
            ])
          ])
        }
        case 'image': {
          const src = typeof n.attrs?.src === 'string' ? n.attrs.src : null
          const alt = typeof n.attrs?.alt === 'string' ? n.attrs.alt : ''
          const width = typeof n.attrs?.width === 'string' ? n.attrs.width : 'full'
          return h('figure', { key: i, class: `cahier-image cahier-image--${width}`, 'data-cahier-image': '', 'data-largeur': width }, [
            src
              ? h('img', { src, alt, class: 'cahier-image__img' })
              : h('div', { class: 'cahier-image__stub', 'aria-label': 'Image a choisir' }, [
                  h('span', { class: 'cahier-image__stub-icone', 'aria-hidden': 'true' }, '[]'),
                  h('span', { class: 'cahier-image__stub-texte' }, 'Image a choisir'),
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
                if (a.colwidth && Array.isArray(a.colwidth) && a.colwidth.length) style.width = `${(a.colwidth as number[]).reduce((s: number, v: number) => s + Number(v || 0), 0)}px`
                const attrs: Record<string, unknown> = { key: ci, style }
                if (Number(a.colspan) > 1) attrs.colspan = Number(a.colspan)
                if (Number(a.rowspan) > 1) attrs.rowspan = Number(a.rowspan)
                const children = (cell.content || []).map((c2: any, k: number) => block(c2, k))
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
