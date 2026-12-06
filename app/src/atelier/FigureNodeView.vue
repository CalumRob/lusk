<script setup lang="ts">
/**
 * Tiptap node view for a Figure node. Renders the real CahierFigure using
 * the figure context provided by the Atelier. Editable in Modifier: in-place
 * controls, settings, title/axis/legend editing, and spec updates.
 */
import { computed, inject, ref, useId } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'

import CahierFigure from '@/cahier/figure/CahierFigure.vue'
import FigureBuilder from '@/cahier/figure/FigureBuilder.vue'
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
  editable: { value: boolean }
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
const builderOuvert = ref(false)

function onUpdate(next: CahierFigureSpec) {
  props.updateAttributes({ spec: next })
}
function onRemove() {
  props.deleteNode()
}
function onBuilderSave(next: CahierFigureSpec) {
  props.updateAttributes({ spec: next })
  builderOuvert.value = false
}
</script>

<template>
  <NodeViewWrapper as="figure" class="cahier-figure-node" data-cahier-figure :contenteditable="false">
    <div v-if="spec && ctx" class="cahier-figure-node__inner">
      <div v-if="ctx.editable.value" class="cahier-figure-node__toolbar">
        <button type="button" class="cahier-figure-node__btn" @mousedown.prevent @click="builderOuvert = !builderOuvert">
          {{ builderOuvert ? 'Fermer le constructeur' : 'Modifier la figure' }}
        </button>
      </div>
      <div v-if="builderOuvert && ctx.editable.value" class="cahier-figure-node__builder">
        <FigureBuilder
          :discovery="ctx.discovery.value"
          :loading="ctx.loading.value"
          :error="ctx.erreur.value"
          @save="onBuilderSave"
          @retry="() => {}"
        />
      </div>
      <CahierFigure
        :figure="spec"
        :reference="ctx.reference.value"
        :cohorts="ctx.cohorts.value"
        :discovery="ctx.discovery.value"
        :uid="uid"
        :editable="ctx.editable.value"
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
.cahier-figure-node__toolbar { display: flex; justify-content: flex-end; margin-bottom: 8px; }
.cahier-figure-node__btn { font: inherit; font-size: 13px; min-height: 32px; padding: 0 10px; border: 1px solid var(--editorial-page-border-color, #ddd); background: var(--editorial-paper, #fff); color: inherit; cursor: pointer; }
.cahier-figure-node__btn:hover { background: color-mix(in srgb, var(--editorial-ink, #000) 6%, transparent); }
.cahier-figure-node__builder { margin-bottom: 12px; }
</style>
