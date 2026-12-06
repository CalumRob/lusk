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
import { GROUPES_COULEURS_PREDEFINIES } from '@/cahier/palettesCouleurs'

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
  return `fig-${prereglage}-${stableId}`
})
const builderOuvert = ref(false)
const couleurOuverte = ref(false)
const markColor = computed(() => (spec.value as any)?.colours?.mark ?? null)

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
function setMarkColor(color: string | null) {
  const cur = spec.value as any
  if (!cur) return
  const next = { ...cur, colours: { ...(cur.colours ?? {}), mark: color ?? undefined } }
  if (!color) delete next.colours.mark
  if (next.colours && Object.keys(next.colours).length === 0) delete next.colours
  props.updateAttributes({ spec: next })
  if (color === null) couleurOuverte.value = false
}
</script>

<template>
  <NodeViewWrapper as="figure" class="cahier-figure-node" data-cahier-figure :contenteditable="false" :style="figureStyle" :data-largeur="width" :data-align="align" :data-hauteur="height">
    <div v-if="spec && ctx" class="cahier-figure-node__inner">
      <div v-if="ctx.editable.value" class="cahier-figure-node__toolbar">
        <button type="button" class="cahier-figure-node__btn" @mousedown.prevent @click="builderOuvert = !builderOuvert">
          {{ builderOuvert ? 'Fermer le constructeur' : 'Modifier la figure' }}
        </button>
        <button type="button" class="cahier-figure-node__btn" @mousedown.prevent @click="couleurOuverte = !couleurOuverte">
          Couleur du repère
        </button>
      </div>
      <div v-if="couleurOuverte && ctx.editable.value" class="cahier-figure-node__colors">
        <span class="cahier-figure-node__colors-label">Couleur du repère</span>
        <div v-for="g in GROUPES_COULEURS_PREDEFINIES" :key="g.id" class="cahier-figure-node__color-group">
          <span class="cahier-figure-node__color-group-label">{{ g.label }}</span>
          <div class="cahier-figure-node__swatches">
            <button v-for="c in g.couleurs" :key="c.value" type="button" class="cahier-figure-node__swatch" :style="{ background: c.value, outline: markColor === c.value ? '2px solid var(--accent-primary, #b3261e)' : 'none' }" :title="c.label" :aria-label="c.label" @mousedown.prevent @click="setMarkColor(c.value)" />
          </div>
        </div>
        <div class="cahier-figure-node__color-actions">
          <button type="button" class="cahier-figure-node__btn" @mousedown.prevent @click="setMarkColor(null)">Aucune</button>
          <label class="cahier-figure-node__custom">Personnalisée… <input type="color" :value="typeof markColor === 'string' && markColor.startsWith('#') ? markColor : '#57726f'" @input="setMarkColor(($event.target as HTMLInputElement).value)" /></label>
        </div>
      </div>
      <div v-if="builderOuvert && ctx.editable.value" class="cahier-figure-node__builder">
        <FigureBuilder
          :discovery="(ctx.discovery.value ?? []) as any"
          :loading="ctx.loading.value"
          :error="ctx.erreur.value"
          @save="onBuilderSave"
          @retry="() => {}"
        />
      </div>
      <CahierFigure
        :figure="spec"
        :reference="(ctx.reference.value ?? []) as any"
        :cohorts="(ctx.cohorts.value ?? []) as any"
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
.cahier-figure-node__toolbar { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 8px; flex-wrap: wrap; }
.cahier-figure-node__colors { display: grid; gap: 8px; margin-bottom: 12px; padding: 10px; border: 1px solid var(--editorial-page-border-color, #ddd); background: var(--editorial-paper, #fff); }
.cahier-figure-node__colors-label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.cahier-figure-node__color-group { display: grid; gap: 4px; }
.cahier-figure-node__color-group-label { font-size: 11px; color: var(--editorial-muted, var(--muted, #666)); }
.cahier-figure-node__swatches { display: flex; flex-wrap: wrap; gap: 4px; }
.cahier-figure-node__swatch { width: 22px; height: 22px; border: 1px solid var(--editorial-page-border-color, #ddd); padding: 0; cursor: pointer; }
.cahier-figure-node__color-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.cahier-figure-node__custom { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.cahier-figure-node__btn { font: inherit; font-size: 13px; min-height: 32px; padding: 0 10px; border: 1px solid var(--editorial-page-border-color, #ddd); background: var(--editorial-paper, #fff); color: inherit; cursor: pointer; }
.cahier-figure-node__btn:hover { background: color-mix(in srgb, var(--editorial-ink, #000) 6%, transparent); }
.cahier-figure-node__builder { margin-bottom: 12px; }
</style>
