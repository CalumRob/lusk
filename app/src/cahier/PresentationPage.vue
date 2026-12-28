<script setup lang="ts">
/**
 * La présentation d'une Page de Cahier (#1279 ronde 2), extraite de l'Aperçu
 * de l'Atelier : un seul composant présente la feuille, l'en-tête indexé
 * (compteur, titre, contexte) et le corps lu — pour l'Aperçu de l'Atelier
 * comme pour la page d'un Cahier publié du dépôt. L'Atelier y passe ses
 * slots d'édition (titre éditable, territoire, actions, corps éditeur,
 * pagination) ; la lecture publiée n'en passe aucun.
 */
import { computed } from 'vue'

import CahierPageHeader from './CahierPageHeader.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { CAHIER_TERRITOIRE_AUCUN_TEXT, DEFAULT_PAGE_TITLE } from './content'
import type { CahierPage } from './cahier'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from './figure/discovery'
import { contexteEvaluationRegles } from './regles/visibilitePage'
import { projeterDocumentChoix } from './regles/projectionChoix'
import type { Territoire } from '@/payload/types'

import '@/atelier/atelierPage.css'
import '@/styles/cahierShell.css'

const props = withDefaults(defineProps<{
  page: CahierPage
  index: number
  totalPages: number
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  loading?: boolean
  erreur?: string | null
  territoire?: Territoire | null
  /** Les liens ordinaires ne se rendent qu'en contexte publié (#1279). */
  liensPublies?: boolean
  /** Classe de corps de l'Atelier (`atelier-page-body--modifier` en édition). */
  mode?: 'apercu' | 'modifier'
  /**
   * La Règle de Page verbalisée sous le titre, en « Modifier » seulement
   * (#1631) : l'hôte la compose par `verbaliserRegle` — jamais ici.
   */
  regleTexte?: string | null
  /** Page dont la Règle n'est pas Oui sur ce territoire : estompée en « Modifier ». */
  estompee?: boolean
  clesEnVol?: ReadonlySet<string>
}>(), {
  loading: false,
  erreur: null,
  territoire: null,
  liensPublies: false,
  mode: 'apercu',
  regleTexte: null,
  estompee: false,
  clesEnVol: () => new Set(),
})

const documentAffiche = computed(() => {
  if (props.mode === 'modifier') return props.page.document
  const ctx = contexteEvaluationRegles({
    reference: props.reference,
    cohorts: props.cohorts,
    discovery: props.discovery,
    territoire: props.territoire ?? null,
  })
  return projeterDocumentChoix(props.page.document, props.territoire ?? null, ctx, props.clesEnVol)
})
</script>

<template>
  <section
    :id="page.id"
    :data-page="page.id"
    class="atelier-page editorial-sheet"
    :class="{ 'atelier-page--estompee-regle': estompee }"
    :aria-labelledby="`page-titre-${page.id}`"
  >
    <CahierPageHeader
      :index="index"
      :total-pages="totalPages"
      :title-id="`page-titre-${page.id}`"
      :show-comparison="false"
      :territory-name="territoire?.nom ?? null"
      indexed
    >
      <template #titre>
        <slot name="titre">
          <h2 :id="`page-titre-${page.id}`" class="atelier-page-titre editorial-page-title">{{ page.title || DEFAULT_PAGE_TITLE }}</h2>
        </slot>
      </template>
      <template #territoire>
        <slot name="territoire">
          <span class="page-heading-territory">{{ territoire?.nom ?? CAHIER_TERRITOIRE_AUCUN_TEXT }}</span>
        </slot>
      </template>
    </CahierPageHeader>

    <p v-if="regleTexte" class="atelier-page__regle">{{ regleTexte }}</p>

    <slot name="actions" />

    <div class="atelier-page-body" :class="`atelier-page-body--${mode}`">
      <slot name="corps">
        <DocumentRenderer
          :document="documentAffiche"
          :reference="reference"
          :cohorts="cohorts"
          :discovery="discovery"
          :loading="loading"
          :erreur="erreur"
          :territoire="territoire"
          :liens-publies="liensPublies"
        />
      </slot>
    </div>

    <slot name="pagination" />
  </section>
</template>

<style scoped>
/* En « Modifier », une Page dont la Règle n'est pas Oui reste éditable mais
   estompée (#1631) : l'auteur voit ce que le territoire ne lira jamais. */
.atelier-page--estompee-regle { opacity: .55; }
.atelier-page__regle {
  margin: 0 0 var(--space-3, 12px);
  color: var(--editorial-muted, var(--muted, #666));
  font-size: 13px;
}
</style>
