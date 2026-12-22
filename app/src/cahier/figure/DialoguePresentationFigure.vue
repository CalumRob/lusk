<script setup lang="ts">
/**
 * Le dialogue « Présentation de la figure », dimension « Textes » (#1608).
 *
 * Deuxième consommateur du squelette partagé (#1606) : en-tête « Type » fixe
 * (la marque de la Figure, jamais modifiable) et la vraie bande
 * `OngletsDonnees` avec la cellule « Textes » et son résumé vivant ; aperçu
 * plein largeur en tête du corps, rendu par le même `DocumentRenderer` que le
 * document et l'Aperçu, à partir du nœud de Figure vivant (sa présence de
 * nœuds de texte est la vérité, #1607) ; liste des éléments à bascules
 * Check/Plus et détail de la ligne sélectionnée ; pied avec
 * « Réinitialiser la présentation », statut et « Fermer ».
 *
 * Toute changement est appliqué en direct par l'hôte (aucun brouillon) : le
 * dialogue émet les opérations, l'Atelier les confie à l'éditeur (une
 * transaction annulable chacune).
 */
import { computed, ref, watch } from 'vue'
import { Check, Plus } from 'lucide-vue-next'

import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import type { AdmittedCohort } from '@/atelier/types'
import type { CahierDocument, CahierNode, NoeudContenuFigure } from '@/cahier/document'
import type { Territoire } from '@/payload/types'
import type { FigureDiscoveryResource } from './discovery'
import {
  APERCU_LABEL,
  FIGURE_DIMENSION_TEXTES_LABEL,
  FIGURE_ELEMENT_NOMS_BARRES_LABEL,
  FIGURE_ELEMENT_NOMS_GROUPE_LABEL,
  FIGURE_ELEMENT_SOUS_TITRE_LABEL,
  FIGURE_ELEMENT_TITRE_AXE_X_LABEL,
  FIGURE_ELEMENT_TITRE_AXE_Y_LABEL,
  FIGURE_ELEMENT_TITRE_LABEL,
  FIGURE_LEGENDE_LABEL,
  FIGURE_NUE_LABEL,
  FIGURE_POINTS_LABEL,
  FIGURE_PRESENTATION_APPLIQUE_TEXT,
  FIGURE_PRESENTATION_AFFICHE_LABEL,
  FIGURE_PRESENTATION_AFFICHER_ACTION_LABEL,
  FIGURE_PRESENTATION_DIALOG_LABEL,
  FIGURE_PRESENTATION_DIMENSIONS_LABEL,
  FIGURE_PRESENTATION_FERMER_LABEL,
  FIGURE_PRESENTATION_FIGURE_NUE_LABEL,
  FIGURE_PRESENTATION_INDISPONIBLE_LABEL,
  FIGURE_PRESENTATION_MASQUE_LABEL,
  FIGURE_PRESENTATION_MASQUER_ACTION_LABEL,
  FIGURE_PRESENTATION_REINITIALISER_LABEL,
  FIGURE_PRESENTATION_TEXTES_AFFICHES_LABEL,
  FIGURE_PRESENTATION_TYPE_ABSENT_LABEL,
  FIGURE_PRESENTATION_TYPE_LABEL,
  SOURCES_LABEL,
  figureMarkTypeLabel,
  figurePresentationBasculeLabel,
  figurePresentationNueActionLabel,
  figurePresentationResumeTextes,
} from '@/cahier/content'
import { FIGURE_PREREGLAGES } from './prereglages'
import SqueletteDialogueFigure from './dialogue/SqueletteDialogueFigure.vue'
import type { OngletDonnee } from './OngletsDonnees.vue'
import {
  canvasActif,
  clesCanvasPourMarque,
  clesTextesPourMarque,
  compterTextesAffiches,
  ELEMENT_PAR_CLE_TEXTE,
  elementsTextePourMarque,
  estFigureNue,
  tousElementsTexteFigure,
  typesEnfantsFigure,
  type CleLigneCanvas,
  type CleLignePresentation,
  type CleLigneTextes,
} from './elementsTexte'
import type { CahierFigureSpec, FigureDisplay, FigureMark } from './types'

const props = withDefaults(defineProps<{
  open: boolean
  /** Le nœud de Figure vivant du document (source unique de la présence et de l'aperçu). */
  figureNode: CahierNode
  reference?: readonly Territoire[]
  cohorts?: readonly AdmittedCohort[]
  discovery?: readonly FigureDiscoveryResource[]
  loading?: boolean
  erreur?: string | null
  territoire?: Territoire | null
}>(), {
  reference: () => [],
  cohorts: () => [],
  discovery: () => [],
  loading: false,
  erreur: null,
  territoire: null,
})

const emit = defineEmits<{
  setTextElement: [elements: readonly NoeudContenuFigure[], present: boolean]
  setDisplay: [key: keyof FigureDisplay, value: boolean]
  reset: []
  close: []
}>()

const spec = computed<CahierFigureSpec | null>(() => {
  const attrs = props.figureNode.attrs as { spec?: CahierFigureSpec | null } | undefined
  return attrs?.spec ?? null
})
const marque = computed<FigureMark | null>(() => spec.value?.mark ?? null)
const display = computed<FigureDisplay>(() => spec.value?.display ?? {})
const typesPresents = computed<ReadonlySet<string>>(() => new Set(typesEnfantsFigure(props.figureNode as { content?: readonly unknown[] })))

const libelleParCleTexte: Readonly<Record<CleLigneTextes, string>> = {
  title: FIGURE_ELEMENT_TITRE_LABEL,
  subtitle: FIGURE_ELEMENT_SOUS_TITRE_LABEL,
  axisX: FIGURE_ELEMENT_TITRE_AXE_X_LABEL,
  axisY: FIGURE_ELEMENT_TITRE_AXE_Y_LABEL,
  groupNames: FIGURE_ELEMENT_NOMS_GROUPE_LABEL,
  legend: FIGURE_LEGENDE_LABEL,
  sources: SOURCES_LABEL,
}
const libelleParCleCanvas: Readonly<Record<CleLigneCanvas, string>> = {
  points: FIGURE_POINTS_LABEL,
  names: FIGURE_ELEMENT_NOMS_BARRES_LABEL,
}

interface LignePresentation {
  id: CleLignePresentation
  kind: 'texte' | 'canvas' | 'nue'
  label: string
  summary: string
  actif: boolean
  element?: NoeudContenuFigure
  cleCanvas?: CleLigneCanvas
}

const lignes = computed<LignePresentation[]>(() => {
  const m = marque.value
  if (!m) return []
  const presents = typesPresents.value
  const disp = display.value
  const rows: LignePresentation[] = clesTextesPourMarque(m).map((cle) => {
    const element = ELEMENT_PAR_CLE_TEXTE[cle]
    const actif = presents.has(element)
    return {
      id: cle,
      kind: 'texte',
      label: libelleParCleTexte[cle],
      summary: actif ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL,
      actif,
      element,
    }
  })
  for (const cle of clesCanvasPourMarque(m)) {
    const actif = canvasActif(cle, disp)
    rows.push({
      id: cle,
      kind: 'canvas',
      label: libelleParCleCanvas[cle],
      summary: actif ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL,
      actif,
      cleCanvas: cle,
    })
  }
  const nue = estFigureNue(m, presents)
  rows.push({
    id: 'nue',
    kind: 'nue',
    label: FIGURE_NUE_LABEL,
    summary: nue ? FIGURE_PRESENTATION_FIGURE_NUE_LABEL : FIGURE_PRESENTATION_TEXTES_AFFICHES_LABEL,
    actif: nue,
  })
  return rows
})

const resumeTextes = computed<string>(() => {
  const m = marque.value
  if (!m) return FIGURE_PRESENTATION_INDISPONIBLE_LABEL
  if (estFigureNue(m, typesPresents.value)) return FIGURE_NUE_LABEL
  const { actifs, total } = compterTextesAffiches(m, typesPresents.value, display.value)
  return figurePresentationResumeTextes(actifs, total)
})

const onglets = computed<readonly OngletDonnee[]>(() => [
  { id: 'textes', label: FIGURE_DIMENSION_TEXTES_LABEL, choix: resumeTextes.value, actif: true },
])

const libelleType = computed<string>(() => {
  const m = marque.value
  if (m) {
    const label = figureMarkTypeLabel(m)
    if (label) return label
  }
  return FIGURE_PREREGLAGES.find((prereglage) => prereglage.id === spec.value?.prereglage)?.label
    ?? FIGURE_PRESENTATION_TYPE_ABSENT_LABEL
})

const selection = ref<CleLignePresentation>('title')
const mobileStep = ref<'list' | 'details'>('list')

const ligneSelectionnee = computed<LignePresentation | null>(() =>
  lignes.value.find((ligne) => ligne.id === selection.value) ?? lignes.value[0] ?? null)

watch(lignes, (rows) => {
  if (!rows.some((ligne) => ligne.id === selection.value)) {
    selection.value = rows[0]?.id ?? 'title'
  }
}, { immediate: true })

watch(() => props.open, (open) => {
  if (open) {
    selection.value = 'title'
    mobileStep.value = 'list'
  }
}, { immediate: true })

function libelleBascule(ligne: LignePresentation): string {
  if (ligne.kind === 'nue') return FIGURE_PRESENTATION_FIGURE_NUE_LABEL
  return figurePresentationBasculeLabel(ligne.label, ligne.actif)
}

function libelleActionDetail(ligne: LignePresentation): string {
  if (ligne.kind === 'nue') return figurePresentationNueActionLabel(ligne.actif)
  return ligne.actif ? FIGURE_PRESENTATION_MASQUER_ACTION_LABEL : FIGURE_PRESENTATION_AFFICHER_ACTION_LABEL
}

function choisir(ligne: LignePresentation): void {
  selection.value = ligne.id
  mobileStep.value = 'details'
}

function basculer(ligne: LignePresentation): void {
  if (ligne.kind === 'texte' && ligne.element) {
    emit('setTextElement', [ligne.element], !ligne.actif)
    return
  }
  if (ligne.kind === 'canvas' && ligne.cleCanvas) {
    emit('setDisplay', ligne.cleCanvas, !ligne.actif)
    return
  }
  if (ligne.kind === 'nue') {
    if (ligne.actif) {
      const m = marque.value
      if (m) emit('setTextElement', elementsTextePourMarque(m), true)
    } else {
      emit('setTextElement', [...tousElementsTexteFigure()], false)
    }
  }
}

const documentApercu = computed<CahierDocument>(() => ({ type: 'doc', content: [props.figureNode] }))
</script>

<template>
  <SqueletteDialogueFigure
    v-if="props.open"
    role="dialog"
    aria-modal="true"
    :aria-label="FIGURE_PRESENTATION_DIALOG_LABEL"
    :type-label="FIGURE_PRESENTATION_TYPE_LABEL"
    :onglets="onglets"
    :aria-label-onglets="FIGURE_PRESENTATION_DIMENSIONS_LABEL"
    :mobile-step="mobileStep"
    :back-label="FIGURE_DIMENSION_TEXTES_LABEL"
    @back="mobileStep = 'list'"
  >
    <template #type>
      <span class="choix-donnees__type-btn choix-donnees__type-btn--fixe" data-presentation-type>{{ libelleType }}</span>
    </template>

    <template #toile>
      <section class="presentation-apercu" :aria-label="APERCU_LABEL" data-presentation-apercu>
        <DocumentRenderer
          :document="documentApercu"
          :reference="props.reference"
          :cohorts="props.cohorts"
          :discovery="props.discovery"
          :loading="props.loading"
          :erreur="props.erreur"
          :territoire="props.territoire"
        />
      </section>
    </template>

    <template #liste>
      <div class="choix-donnees__liste" data-presentation-liste>
        <ul class="choix-donnees__items">
          <li v-for="ligne in lignes" :key="ligne.id" class="choix-donnees__ligne">
            <button
              type="button"
              class="choix-donnees__item"
              :data-presentation-ligne="ligne.id"
              :aria-pressed="selection === ligne.id"
              @click="choisir(ligne)"
            >
              <span class="choix-donnees__item-label">{{ ligne.label }}</span>
              <span class="choix-donnees__item-detail">{{ ligne.summary }}</span>
            </button>
            <button
              type="button"
              class="choix-donnees__bascule"
              :data-presentation-bascule="ligne.id"
              :aria-pressed="ligne.actif"
              :aria-label="libelleBascule(ligne)"
              :title="libelleBascule(ligne)"
              @click.stop="basculer(ligne)"
            >
              <Check v-if="ligne.actif" :size="14" aria-hidden="true" />
              <Plus v-else :size="14" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </div>
    </template>

    <template #detail>
      <div v-if="ligneSelectionnee" class="choix-donnees__details" data-presentation-detail>
        <p class="choix-donnees__label">{{ ligneSelectionnee.label }}</p>
        <p class="choix-donnees__vide" data-presentation-etat>{{ ligneSelectionnee.summary }}</p>
        <div class="choix-donnees__detail-actions">
          <button
            type="button"
            class="choix-donnees__btn choix-donnees__btn--secondaire"
            data-presentation-detail-bascule
            :aria-pressed="ligneSelectionnee.actif"
            :aria-label="libelleBascule(ligneSelectionnee)"
            @click="basculer(ligneSelectionnee)"
          >{{ libelleActionDetail(ligneSelectionnee) }}</button>
        </div>
      </div>
    </template>

    <template #pied>
      <button
        type="button"
        class="choix-donnees__btn choix-donnees__btn--secondaire"
        data-presentation-reinitialiser
        @click="emit('reset')"
      >{{ FIGURE_PRESENTATION_REINITIALISER_LABEL }}</button>
      <div class="choix-donnees__actions">
        <span class="choix-donnees__statut">{{ FIGURE_PRESENTATION_APPLIQUE_TEXT }}</span>
        <button
          type="button"
          class="choix-donnees__btn choix-donnees__btn--secondaire"
          data-presentation-fermer
          @click="emit('close')"
        >{{ FIGURE_PRESENTATION_FERMER_LABEL }}</button>
      </div>
    </template>
  </SqueletteDialogueFigure>
</template>

<style scoped>
.presentation-apercu {
  min-width: 0;
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--red-soft);
}
.presentation-apercu :deep(.cahier-figure-node) { max-width: 100%; }
</style>
