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
import {
  CAHIER_TERRITOIRE_AUCUN_TEXT, DEFAULT_PAGE_TITLE, EVALUATION_CHARGEMENT_LABEL, FIGURE_RETENTER_LABEL,
} from './content'
import type { CahierPage } from './cahier'
import type { CahierFigureSpecResolu, ErreurFigure } from './figure/types'
import type { ListeConditionsCahier } from './conditions/listeCahier'
import type { AdmittedCohort } from '@/atelier/types'
import type { FigureDiscoveryResource } from './figure/discovery'
import type { Territoire } from '@/payload/types'
import type { FaitsRegles } from './regles/visibilitePage'

import '@/atelier/atelierPage.css'
import '@/styles/cahierShell.css'

const emit = defineEmits<{ (e: 'reessayer'): void }>()

withDefaults(defineProps<{
  page: CahierPage
  index: number
  totalPages: number
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  loading?: boolean
  erreur?: string | null
  /** La Page attend encore un fait de l'Évaluation du Cahier (#1653). */
  enAttente?: boolean
  /** L'hôte sait relancer les lectures en échec (« Réessayer », #1653). */
  peutReessayer?: boolean
  /** La liste des Conditions du Cahier (#1654) : obligatoire, le corps y résout les filtres. */
  conditionsDuCahier: ListeConditionsCahier
  /** L'échec propre à chaque figure (#1653 revue), relayé au rendu. */
  erreurFigure?: (spec: CahierFigureSpecResolu) => ErreurFigure | null
  territoire?: Territoire | null
  /** Les faits réglés de l'Évaluation (#1657) : la projection des Choix attend leurs faits sans rien décider. */
  faitsRegles?: FaitsRegles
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
}>(), {
  loading: false,
  erreur: null,
  enAttente: false,
  peutReessayer: false,
  territoire: null,
  liensPublies: false,
  mode: 'apercu',
  regleTexte: null,
  estompee: false,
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

    <!-- La Règle verbalisée : en « Modifier » de l’Atelier, l’hôte passe le
         slot `regle` (l’étiquette éditable « S’applique si… », #1655) ; sinon
         ce paragraphe, composé par l’hôte via `regleTexte`. -->
    <slot name="regle">
      <p v-if="regleTexte" class="atelier-page__regle">{{ regleTexte }}</p>
    </slot>

    <p v-if="enAttente" class="atelier-page__chargement" role="status">{{ EVALUATION_CHARGEMENT_LABEL }}</p>

    <div v-if="erreur && peutReessayer" class="atelier-page__echec" role="alert">
      <span>{{ erreur }}</span>
      <button type="button" class="bouton-reessayer" @click="emit('reessayer')">{{ FIGURE_RETENTER_LABEL }}</button>
    </div>

    <slot name="actions" />

    <div class="atelier-page-body" :class="`atelier-page-body--${mode}`">
      <slot name="corps">
        <DocumentRenderer
          :document="page.document"
          :reference="reference"
          :cohorts="cohorts"
          :discovery="discovery"
          :loading="loading"
          :erreur-figure="erreurFigure"
          :conditions-du-cahier="conditionsDuCahier"
          :sur-reessayer="peutReessayer ? () => emit('reessayer') : undefined"
          :territoire="territoire"
          :faits-regles="faitsRegles"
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
.atelier-page__chargement {
  margin: 0 0 var(--space-3, 12px);
  color: var(--editorial-muted, var(--muted, #666));
  font-size: 13px;
  font-style: italic;
}
.atelier-page__echec {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-3, 12px);
  margin: 0 0 var(--space-4, 16px);
  color: var(--editorial-muted, var(--muted, #666));
  font-size: 13px;
}
.bouton-reessayer {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--accent-primary);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.bouton-reessayer:hover { color: var(--accent-hover); }
.bouton-reessayer:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
</style>
