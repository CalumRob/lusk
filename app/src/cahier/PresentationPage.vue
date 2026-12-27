<script setup lang="ts">
/**
 * La présentation d'une Page de Cahier (#1279 ronde 2), extraite de l'Aperçu
 * de l'Atelier : un seul composant présente la feuille, l'en-tête indexé
 * (compteur, titre, contexte) et le corps lu — pour l'Aperçu de l'Atelier
 * comme pour la page d'un Cahier publié du dépôt. L'Atelier y passe ses
 * slots d'édition (titre éditable, territoire, actions, corps éditeur,
 * pagination) ; la lecture publiée n'en passe aucun.
 */
import CahierPageHeader from './CahierPageHeader.vue'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { CAHIER_TERRITOIRE_AUCUN_TEXT, DEFAULT_PAGE_TITLE } from './content'
import type { CahierPage } from './cahier'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from './figure/discovery'
import type { Territoire } from '@/payload/types'

import '@/atelier/atelierPage.css'
import '@/styles/cahierShell.css'

withDefaults(defineProps<{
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
}>(), {
  loading: false,
  erreur: null,
  territoire: null,
  liensPublies: false,
  mode: 'apercu',
})
</script>

<template>
  <section
    :id="page.id"
    :data-page="page.id"
    class="atelier-page editorial-sheet"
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

    <slot name="actions" />

    <div class="atelier-page-body" :class="`atelier-page-body--${mode}`">
      <slot name="corps">
        <DocumentRenderer
          :document="page.document"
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
