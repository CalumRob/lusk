<script setup lang="ts">
/**
 * Tiptap node view for a Figure node. Renders the real CahierFigure using
 * the figure context provided by the Atelier. No editing chrome (delete via
 * editor selection); the builder manages the spec.
 */
import { computed, inject, useId } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'

import CahierFigure from '@/cahier/figure/CahierFigure.vue'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'

export interface FigureContext {
  reference: { value: readonly Territoire[] }
  cohorts: { value: readonly AdmittedCohort[] }
  discovery: { value: readonly FigureDiscoveryResource[] }
  loading: { value: boolean }
  erreur: { value: string | null }
}

const props = defineProps(nodeViewProps)
const ctx = inject<FigureContext | null>('cahierFigureContext', null)

const spec = computed(() => props.node.attrs.spec as CahierFigureSpec | null)
const stableId = useId()
const uid = computed(() => {
  const s = spec.value
  const prereglage = s && typeof s.prereglage === 'string' ? s.prereglage : 'figure'
  return `fig-${prereglage}-${stableId}`
})
</script>

<template>
  <NodeViewWrapper as="figure" class="cahier-figure-node" data-cahier-figure :contenteditable="false">
    <CahierFigure
      v-if="spec && ctx"
      :figure="spec"
      :reference="ctx.reference.value"
      :cohorts="ctx.cohorts.value"
      :discovery="ctx.discovery.value"
      :uid="uid"
      :editable="false"
      :loading="ctx.loading.value"
      :erreur="ctx.erreur.value"
    />
    <figcaption v-else class="cahier-figure-node__placeholder">Figure</figcaption>
  </NodeViewWrapper>
</template>

<style scoped>
.cahier-figure-node { margin-left: 0; margin-right: 0; }
.cahier-figure-node__placeholder { font-size: 0.85rem; color: var(--muted, #666); padding: var(--space-2); border: 1px dashed var(--editorial-page-border-color, #ddd); }
</style>
