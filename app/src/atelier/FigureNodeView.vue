<script setup lang="ts">
/**
 * Tiptap node view for a Figure node. Renders the real CahierFigure using
 * the figure context provided by the Atelier. In-plot editing (title, axes,
 * legend, sources wording) stays in the figure; actions live in the toolbox.
 */
import { computed, inject, onMounted } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'

import CahierFigure from '@/cahier/figure/CahierFigure.vue'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'
import { nextFigureId } from '@/cahier/document'

export interface FigureContext {
  reference: { value: readonly Territoire[] }
  cohorts: { value: readonly AdmittedCohort[] }
  discovery: { value: readonly FigureDiscoveryResource[] }
  loading: { value: boolean }
  erreur: { value: string | null }
  editable: { value: boolean }
  figureSettingsOpen?: { value: boolean }
}

const props = defineProps(nodeViewProps)
const ctx = inject<FigureContext | null>('cahierFigureContext', null)

const spec = computed(() => props.node.attrs.spec as CahierFigureSpec | null)
const localId = (props.node.attrs.id as string | undefined) || nextFigureId()
onMounted(() => { if (!props.node.attrs.id) props.updateAttributes({ id: localId }) })
const width = computed(() => String(props.node.attrs.width ?? 'full'))
const align = computed(() => String(props.node.attrs.align ?? 'left'))
const height = computed(() => String(props.node.attrs.height ?? 'normal'))
const figureStyle = computed(() => {
  const w = width.value
  const a = align.value
  const h = height.value
  const maxWidth = w === 'third' ? '33%' : w === 'half' ? '50%' : w === 'two-thirds' ? '66.666%' : '100%'
  const marginLeft = a === 'center' ? 'auto' : a === 'right' ? 'auto' : '0'
  const marginRight = a === 'center' ? 'auto' : a === 'right' ? '0' : 'auto'
  const minHeight = h === 'compact' ? '180px' : h === 'tall' ? '520px' : '320px'
  return { maxWidth, marginLeft, marginRight, minHeight, width: '100%' } as Record<string, string>
})
const uid = computed(() => {
  const s = spec.value
  const prereglage = s && typeof s.prereglage === 'string' ? s.prereglage : 'figure'
  const id = (props.node.attrs.id as string | undefined) || localId
  return `fig-${prereglage}-${id}`
})

function onUpdate(next: CahierFigureSpec) {
  props.updateAttributes({ spec: next })
}
function onRemove() {
  props.deleteNode()
}
</script>

<template>
  <NodeViewWrapper as="figure" class="cahier-figure-node" data-cahier-figure :contenteditable="false" :style="figureStyle" :data-largeur="width" :data-align="align" :data-hauteur="height">
    <div v-if="spec && ctx" class="cahier-figure-node__inner">
      <CahierFigure
        :figure="spec"
        :reference="(ctx.reference.value ?? []) as any"
        :cohorts="(ctx.cohorts.value ?? []) as any"
        :discovery="(ctx.discovery.value ?? []) as any"
        :uid="uid"
        :editable="ctx.editable.value"
        :settings-open="ctx.figureSettingsOpen?.value ?? false"
        :height="(height as any)"
        :loading="ctx.loading.value"
        :erreur="ctx.erreur.value"
        @update="onUpdate"
        @remove="onRemove"
      />
    </div>
    <figcaption v-else class="cahier-figure-node__placeholder">Figure</figcaption>
  </NodeViewWrapper>
</template>

<style scoped>
.cahier-figure-node { margin-left: 0; margin-right: 0; }
.cahier-figure-node__placeholder { font-size: 0.85rem; color: var(--muted, #666); padding: var(--space-2); border: 1px dashed var(--editorial-page-border-color, #ddd); }
</style>
