<script setup lang="ts">
import { computed, inject } from 'vue'
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'
import type { ComputedRef } from 'vue'

import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'
import {
  CHOIX_BRANCHE_EN_ATTENTE_LABEL,
  CHOIX_BRANCHE_SINON_NOM,
  choixBrancheRetenueLabel,
} from '@/cahier/content'
import { verbaliserRegle } from '@/cahier/regles/visibilitePage'
import type { FigureContext } from './FigureNodeView.vue'
import { CHOIX_EVAL_KEY, type ChoixEvaluation } from './choixEvaluation'

const props = defineProps(nodeViewProps)
const ctx = inject<FigureContext | null>('cahierFigureContext', null) ?? ((props.editor as any)?.storage?.cahierFigureContext ?? null)
const territoireDirect = inject<{ value: Territoire | null } | null>('cahierTerritoire', null)
const evaluation = inject<ComputedRef<ChoixEvaluation> | null>(CHOIX_EVAL_KEY, null)

const info = computed(() => {
  const pos = typeof props.getPos === 'function' ? props.getPos() : null
  if (typeof pos !== 'number') return null
  const $pos = props.editor.state.doc.resolve(pos)
  const depth = $pos.depth
  const parent = $pos.node(depth)
  if (!parent || parent.type.name !== 'choix') return null
  return {
    index: $pos.index(depth),
    total: parent.childCount,
    conditions: ((parent.attrs as any)?.conditions ?? {}) as Record<string, any>,
  }
})

const estSinon = computed(() => {
  const i = info.value
  if (!i) return false
  return i.index === i.total - 1
})

const territoire = computed<Territoire | null>(() => ((ctx?.territoire?.value ?? territoireDirect?.value) ?? null) as Territoire | null)

const appliquee = computed(() => {
  const i = info.value
  const ev = evaluation?.value
  if (!i || !ev || !territoire.value || ev.enAttente) return false
  return ev.indexChoisie === i.index
})

const libelle = computed(() => {
  const nom = typeof props.node.attrs?.nom === 'string' ? props.node.attrs.nom.trim() : ''
  if (nom) return nom
  if (estSinon.value) return CHOIX_BRANCHE_SINON_NOM
  const i = info.value
  const expr = typeof props.node.attrs?.expression === 'string' ? props.node.attrs.expression : ''
  if (!expr || !i) return expr || CHOIX_BRANCHE_SINON_NOM
  const texte = verbaliserRegle(
    { conditions: i.conditions, expression: expr, auto: false } as any,
    { discovery: (ctx?.discovery?.value ?? []) as readonly FigureDiscoveryResource[], reference: (ctx?.reference?.value ?? []) as readonly Territoire[] },
  )
  return texte || expr
})

const marque = computed(() => {
  if (!territoire.value) return null
  if (evaluation?.value.enAttente) return CHOIX_BRANCHE_EN_ATTENTE_LABEL
  if (appliquee.value) return choixBrancheRetenueLabel(territoire.value.nom)
  return null
})
</script>

<template>
  <NodeViewWrapper
    class="cahier-branche"
    :class="{ 'cahier-branche--appliquee': appliquee, 'cahier-branche--en-attente': evaluation?.value.enAttente }"
    :data-branche-sinon="estSinon ? '' : undefined"
    :data-branche-appliquee="appliquee ? '' : undefined"
  >
    <p class="cahier-branche__entete" contenteditable="false" data-branche-entete>
      <span class="cahier-branche__nom">{{ libelle }}</span>
      <span v-if="marque" class="cahier-branche__marque" data-branche-marque>— {{ marque }}</span>
    </p>
    <NodeViewContent class="cahier-branche__contenu" />
  </NodeViewWrapper>
</template>

<style scoped>
.cahier-branche {
  margin: 0.75rem 0;
  padding: 0.5rem 0;
}
.cahier-branche + .cahier-branche {
  border-top: 1px solid var(--editorial-page-border-color, #d8d2c8);
  padding-top: 0.75rem;
}
.cahier-branche__entete {
  margin: 0 0 0.5rem;
  font-size: 13px;
  color: var(--editorial-muted, var(--muted, #666));
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  user-select: none;
}
.cahier-branche__nom { font-weight: 600; color: var(--editorial-ink, #1b1b1b); }
.cahier-branche__marque { font-size: 12px; }
.cahier-branche--appliquee .cahier-branche__marque { color: var(--accent-primary, #b3261e); }
.cahier-branche__contenu { min-width: 0; }
</style>
