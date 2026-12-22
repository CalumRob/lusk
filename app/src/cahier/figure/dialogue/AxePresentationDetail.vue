<script setup lang="ts">
/**
 * Le détail d'une ligne d'axe dans le dialogue « Présentation de la figure »
 * (#1611) : contrôles d'un axe numérique (graduations, étiquettes, format) ou
 * d'un axe de catégories (étiquettes, étiquettes inclinées, renommages).
 *
 * Composant de présentation : il lit la présentation résolue et les catégories
 * composées, et émet les opérations d'axe ; aucune règle de modèle ici.
 */
import {
  FIGURE_AXE_ETIQUETTES_LABEL,
  FIGURE_AXE_FORMAT_LABEL,
  FIGURE_AXE_FORMAT_LABELS,
  FIGURE_AXE_GRADUATIONS_LABEL,
  FIGURE_AXE_INCLINEES_LABEL,
  FIGURE_AXE_RENOMMER_LIBELLES_LABEL,
  FIGURE_PRESENTATION_AFFICHE_LABEL,
  FIGURE_PRESENTATION_MASQUE_LABEL,
  figurePresentationBasculeLabel,
  figurePresentationRenommerCategorieAriaLabel,
} from '@/cahier/content'
import type { FigureCategorieAxe, ChangementPresentationAxe } from '../axesPresentation'
import type {
  FigureAxisFormat, FigureAxisKey, FigureAxisKind, FigureAxisPresentationResolue,
} from '../types'

const props = withDefaults(defineProps<{
  axe: FigureAxisKey
  kind: FigureAxisKind
  presentation: FigureAxisPresentationResolue
  categories?: readonly FigureCategorieAxe[]
}>(), {
  categories: () => [],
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
.axe-presentation__renommer { display: grid; gap: 6px; }
.axe-presentation__categories { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.axe-presentation__categorie { display: grid; }
</style>
