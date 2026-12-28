<script setup lang="ts">
import { computed, inject, provide } from 'vue'
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'

import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { Territoire } from '@/payload/types'
import { choixEnAttente, indexBrancheChoisie } from '@/cahier/regles/projectionChoix'
import { contexteEvaluationRegles } from '@/cahier/regles/visibilitePage'
import type { FigureContext } from './FigureNodeView.vue'
import { CHOIX_EVAL_KEY, type ChoixEvaluation } from './choixEvaluation'

const props = defineProps(nodeViewProps)
const ctx = inject<FigureContext | null>('cahierFigureContext', null) ?? ((props.editor as any)?.storage?.cahierFigureContext ?? null)
const territoireDirect = inject<{ value: Territoire | null } | null>('cahierTerritoire', null)

const territoire = computed<Territoire | null>(() => ((ctx?.territoire?.value ?? territoireDirect?.value) ?? null) as Territoire | null)

const contexte = computed(() => contexteEvaluationRegles({
  reference: (ctx?.reference?.value ?? []) as readonly Territoire[],
  cohorts: (ctx?.cohorts?.value ?? []) as readonly AdmittedCohort[],
  discovery: (ctx?.discovery?.value ?? []) as readonly FigureDiscoveryResource[],
  territoire: territoire.value,
}))

const choixNode = computed(() => props.node.toJSON() as any)

const evaluation = computed<ChoixEvaluation>(() => ({
  enAttente: choixEnAttente(choixNode.value, contexte.value, ctx?.clesEnVol?.value),
  indexChoisie: indexBrancheChoisie(choixNode.value, territoire.value, contexte.value, ctx?.clesEnVol?.value),
}))

provide(CHOIX_EVAL_KEY, evaluation)
</script>

<template>
  <NodeViewWrapper as="section" class="cahier-choix" data-choix="">
    <NodeViewContent class="cahier-choix__branches" />
  </NodeViewWrapper>
</template>

<style scoped>
.cahier-choix { margin: 0.75rem 0; }
.cahier-choix__branches { display: grid; gap: 0.25rem; }
</style>
