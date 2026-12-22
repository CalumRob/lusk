<script setup lang="ts">
/**
 * Le détail d'une ligne d'axe dans le dialogue « Présentation de la figure »
 * (#1611) : contrôles d'un axe numérique (graduations, étiquettes, format) ou
 * d'un axe de catégories (étiquettes, étiquettes inclinées, renommages).
 *
 * Composant de présentation : il lit la présentation résolue et les catégories
 * composées, et émet les opérations d'axe ; aucune règle de modèle ici.
 */
import { computed, ref, watch } from 'vue'

import {
  FIGURE_AXE_ETENDUE_IGNOREE_TEXT,
  FIGURE_AXE_ETENDUE_INVALIDE_TEXT,
  FIGURE_AXE_ETENDUE_LABEL,
  FIGURE_AXE_ETENDUE_NOMBRE_TEXT,
  FIGURE_AXE_ETIQUETTES_LABEL,
  FIGURE_AXE_FORMAT_LABEL,
  FIGURE_AXE_FORMAT_LABELS,
  FIGURE_AXE_GRADUATIONS_LABEL,
  FIGURE_AXE_INCLINEES_LABEL,
  FIGURE_AXE_MAX_LABEL,
  FIGURE_AXE_MIN_LABEL,
  FIGURE_AXE_RENOMMER_LIBELLES_LABEL,
  FIGURE_PRESENTATION_AFFICHE_LABEL,
  FIGURE_PRESENTATION_MASQUE_LABEL,
  figurePresentationBasculeLabel,
  figurePresentationHorsEtendueText,
  figurePresentationRenommerCategorieAriaLabel,
} from '@/cahier/content'
import { formaterNombreFR } from '@/payload/selectors'
import { parserBorneEtendue, type FigureCategorieAxe, type ChangementPresentationAxe } from '../axesPresentation'
import type {
  FigureAxisFormat, FigureAxisKey, FigureAxisKind, FigureAxisPresentationResolue,
} from '../types'

const props = withDefaults(defineProps<{
  axe: FigureAxisKey
  kind: FigureAxisKind
  presentation: FigureAxisPresentationResolue
  categories?: readonly FigureCategorieAxe[]
  /** Le domaine naturel dérivé de l'axe numérique (#1612) : l'indication des champs vides. */
  domaineNaturel?: { minimum: number; maximum: number }
  /** Les valeurs hors de l'Étendue dessinée, par côté (#1612) ; absent = aucune. */
  horsEtendue?: { bas: number; haut: number }
  /** L'Étendue écrite ne s'applique pas aux données actuelles (#1612 retour) : le modèle l'expose, le détail le dit. */
  etendueIgnoree?: boolean
}>(), {
  categories: () => [],
  domaineNaturel: undefined,
  horsEtendue: undefined,
  etendueIgnoree: false,
})

const emit = defineEmits<{
  setPresentation: [axe: FigureAxisKey, change: ChangementPresentationAxe]
  renameCategory: [axe: FigureAxisKey, cle: string, libelle: string | null]
}>()

function basculer(change: ChangementPresentationAxe): void {
  emit('setPresentation', props.axe, change)
}

function choisirFormat(event: Event): void {
  const valeur = (event.target as HTMLSelectElement).value as FigureAxisFormat
  emit('setPresentation', props.axe, { format: valeur })
}

function renommer(cle: string, event: Event): void {
  const texte = (event.target as HTMLInputElement).value.trim()
  emit('renameCategory', props.axe, cle, texte || null)
}

/* ----------------------------------------------------- Étendue (#1612) */
const erreurEtendue = ref<string | null>(null)
watch(() => props.axe, () => { erreurEtendue.value = null })

const horsEtendueTotal = computed(() =>
  (props.horsEtendue?.bas ?? 0) + (props.horsEtendue?.haut ?? 0))

/**
 * Une borne vide rend au domaine naturel ; une borne qui inverse l'étendue
 * (contre l'autre borne ou contre le naturel) est refusée ici, avec sa
 * raison — jamais écrite dans la spec.
 */
/**
 * Le retour forcé après un refus écrit VRAIMENT dans le DOM : la liaison
 * `:value` ne redescend pas toute seule puisque la borne écrite n'a pas
 * changé — sans cela, la valeur refusée resterait visible à côté de l'erreur.
 * Le `change` synthétique que ce ramenage peut déclencher porte déjà la
 * borne écrite : il est reconnu (`retourAttendu`) et ignoré, jamais émis
 * comme une saisie.
 */
const retourAttendu = ref<string | null>(null)
watch(() => props.axe, () => { retourAttendu.value = null })

function refuser(cote: 'minimum' | 'maximum', cible: HTMLInputElement, message: string): void {
  erreurEtendue.value = message
  const ramenee = String(props.presentation[cote] ?? '')
  retourAttendu.value = ramenee
  cible.value = ramenee
}

function committerBorne(cote: 'minimum' | 'maximum', event: Event): void {
  const cible = event.target as HTMLInputElement
  const texte = cible.value
  if (retourAttendu.value !== null && texte === retourAttendu.value) {
    retourAttendu.value = null
    return
  }
  retourAttendu.value = null
  const borne = parserBorneEtendue(texte)
  if (borne === null) {
    // Illisible ≠ inversée : chaque refus dit sa vraie raison (#1612 retour).
    refuser(cote, cible, FIGURE_AXE_ETENDUE_NOMBRE_TEXT)
    return
  }
  const effMin = cote === 'minimum' ? (borne ?? props.domaineNaturel?.minimum) : (props.presentation.minimum ?? props.domaineNaturel?.minimum)
  const effMax = cote === 'maximum' ? (borne ?? props.domaineNaturel?.maximum) : (props.presentation.maximum ?? props.domaineNaturel?.maximum)
  if (effMin !== undefined && effMax !== undefined && !(effMin < effMax)) {
    refuser(cote, cible, FIGURE_AXE_ETENDUE_INVALIDE_TEXT)
    return
  }
  erreurEtendue.value = null
  emit('setPresentation', props.axe, { [cote]: borne })
}
</script>

<template>
  <div class="axe-presentation" :data-presentation-axe="props.axe" :data-presentation-axe-nature="props.kind">
    <template v-if="props.kind === 'numerique'">
      <div class="axe-presentation__row">
        <span class="choix-donnees__item-label">{{ FIGURE_AXE_GRADUATIONS_LABEL }}</span>
        <button
          type="button"
          class="choix-donnees__btn choix-donnees__btn--secondaire axe-presentation__toggle"
          :data-presentation-axe-graduations="props.axe"
          :aria-pressed="props.presentation.ticksVisible"
          :aria-label="figurePresentationBasculeLabel(FIGURE_AXE_GRADUATIONS_LABEL, props.presentation.ticksVisible)"
          @click="basculer({ ticks: !props.presentation.ticksVisible })"
        >{{ props.presentation.ticksVisible ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL }}</button>
      </div>
      <div class="axe-presentation__row">
        <span class="choix-donnees__item-label">{{ FIGURE_AXE_ETIQUETTES_LABEL }}</span>
        <button
          type="button"
          class="choix-donnees__btn choix-donnees__btn--secondaire axe-presentation__toggle"
          :data-presentation-axe-etiquettes="props.axe"
          :aria-pressed="props.presentation.labelsVisible"
          :aria-label="figurePresentationBasculeLabel(FIGURE_AXE_ETIQUETTES_LABEL, props.presentation.labelsVisible)"
          @click="basculer({ labels: !props.presentation.labelsVisible })"
        >{{ props.presentation.labelsVisible ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL }}</button>
      </div>
      <label class="choix-donnees__detail">
        <span class="choix-donnees__detail-label">{{ FIGURE_AXE_FORMAT_LABEL }}</span>
        <select
          class="choix-donnees__champ"
          :data-presentation-axe-format="props.axe"
          :value="props.presentation.format"
          :aria-label="FIGURE_AXE_FORMAT_LABEL"
          @change="choisirFormat"
        >
          <option
            v-for="(libelle, format) in FIGURE_AXE_FORMAT_LABELS"
            :key="format"
            :value="format"
            :data-format="format"
          >{{ libelle }}</option>
        </select>
      </label>
      <div class="axe-presentation__etendue" data-presentation-etendue>
        <p class="choix-donnees__detail-label">{{ FIGURE_AXE_ETENDUE_LABEL }}</p>
        <div class="axe-presentation__bornes">
          <label class="axe-presentation__borne">
            <span>{{ FIGURE_AXE_MIN_LABEL }}</span>
            <input
              class="choix-donnees__champ choix-donnees__champ--detail"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              spellcheck="false"
              :value="props.presentation.minimum ?? ''"
              :placeholder="props.domaineNaturel ? formaterNombreFR(props.domaineNaturel.minimum) : ''"
              :data-presentation-axe-min="props.axe"
              :aria-label="FIGURE_AXE_MIN_LABEL"
              @change="committerBorne('minimum', $event)"
            >
          </label>
          <label class="axe-presentation__borne">
            <span>{{ FIGURE_AXE_MAX_LABEL }}</span>
            <input
              class="choix-donnees__champ choix-donnees__champ--detail"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              spellcheck="false"
              :value="props.presentation.maximum ?? ''"
              :placeholder="props.domaineNaturel ? formaterNombreFR(props.domaineNaturel.maximum) : ''"
              :data-presentation-axe-max="props.axe"
              :aria-label="FIGURE_AXE_MAX_LABEL"
              @change="committerBorne('maximum', $event)"
            >
          </label>
        </div>
        <p
          v-if="horsEtendueTotal > 0"
          class="axe-presentation__hors"
          data-presentation-axe-hors-etendue
        >{{ figurePresentationHorsEtendueText(horsEtendueTotal) }}</p>
        <p
          v-if="props.etendueIgnoree"
          class="axe-presentation__ignoree"
          data-presentation-axe-etendue-ignoree
        >{{ FIGURE_AXE_ETENDUE_IGNOREE_TEXT }}</p>
        <p
          v-if="erreurEtendue"
          class="axe-presentation__erreur"
          role="alert"
          data-presentation-axe-etendue-erreur
        >{{ erreurEtendue }}</p>
      </div>
    </template>

    <template v-else>
      <div class="axe-presentation__row">
        <span class="choix-donnees__item-label">{{ FIGURE_AXE_ETIQUETTES_LABEL }}</span>
        <button
          type="button"
          class="choix-donnees__btn choix-donnees__btn--secondaire axe-presentation__toggle"
          :data-presentation-axe-etiquettes="props.axe"
          :aria-pressed="props.presentation.labelsVisible"
          :aria-label="figurePresentationBasculeLabel(FIGURE_AXE_ETIQUETTES_LABEL, props.presentation.labelsVisible)"
          @click="basculer({ labels: !props.presentation.labelsVisible })"
        >{{ props.presentation.labelsVisible ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL }}</button>
      </div>
      <div class="axe-presentation__row">
        <span class="choix-donnees__item-label">{{ FIGURE_AXE_INCLINEES_LABEL }}</span>
        <button
          type="button"
          class="choix-donnees__btn choix-donnees__btn--secondaire axe-presentation__toggle"
          :data-presentation-axe-inclinees="props.axe"
          :aria-pressed="props.presentation.inclineLabels"
          :aria-label="figurePresentationBasculeLabel(FIGURE_AXE_INCLINEES_LABEL, props.presentation.inclineLabels)"
          @click="basculer({ inclineLabels: !props.presentation.inclineLabels })"
        >{{ props.presentation.inclineLabels ? FIGURE_PRESENTATION_AFFICHE_LABEL : FIGURE_PRESENTATION_MASQUE_LABEL }}</button>
      </div>
      <div class="axe-presentation__renommer" data-presentation-renommer>
        <p class="choix-donnees__detail-label">{{ FIGURE_AXE_RENOMMER_LIBELLES_LABEL }}</p>
        <ul v-if="props.categories.length" class="axe-presentation__categories">
          <li v-for="categorie in props.categories" :key="categorie.cle" class="axe-presentation__categorie">
            <input
              class="choix-donnees__champ choix-donnees__champ--detail"
              type="text"
              maxlength="120"
              :value="categorie.libelle"
              :placeholder="categorie.autoLibelle"
              :data-presentation-renommer-cle="categorie.cle"
              :aria-label="figurePresentationRenommerCategorieAriaLabel(categorie.autoLibelle)"
              @change="renommer(categorie.cle, $event)"
            >
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<style scoped>
.axe-presentation { display: grid; gap: var(--space-3); }
.axe-presentation__row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.axe-presentation__toggle { min-height: 2rem; padding: 0.25rem 0.7rem; font-size: 0.85rem; }
.axe-presentation__etendue { display: grid; gap: 6px; }
.axe-presentation__bornes { display: flex; gap: var(--space-2); }
.axe-presentation__borne { display: flex; align-items: center; gap: var(--space-2); flex: 1; min-width: 0; }
.axe-presentation__borne span { color: var(--text-secondary); font-size: 0.85rem; }
.axe-presentation__borne input { min-width: 0; width: 100%; }
.axe-presentation__hors { margin: 0; color: var(--text-secondary); font-size: 0.85rem; }
.axe-presentation__ignoree { margin: 0; color: var(--text-secondary); font-size: 0.85rem; }
.axe-presentation__erreur { margin: 0; color: var(--red); font-size: 0.85rem; }
.axe-presentation__renommer { display: grid; gap: 6px; }
.axe-presentation__categories { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.axe-presentation__categorie { display: grid; }
</style>
