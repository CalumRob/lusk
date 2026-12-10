<script setup lang="ts">
/**
 * Les champs d'un repère d'axe (#1369 r16) : l'allumage vit dans la rangée de
 * boutons toggle de la boîte à outils ; ce bloc montre la source (valeur fixe
 * ou Cellule variable lue sur le territoire focal), la valeur et le libellé de
 * l'axe allumé. Le libellé naît VIDE dans les deux modes : sans texte écrit, la
 * ligne seule se dessine ; vider le champ retire le libellé stocké.
 */
import { computed } from 'vue'
import {
  FIGURE_BARRES_REPERE_LIBELLE_LABEL, FIGURE_BARRES_REPERE_VALEUR_LABEL,
  FIGURE_REPERE_CHANGER_LABEL, FIGURE_REPERE_SOURCE_FIXE_LABEL, FIGURE_REPERE_SOURCE_VARIABLE_LABEL,
  FIGURE_RETIRER_VARIABLE_LABEL,
} from '@/cahier/content'
import { analyserSaisieValeurRepere, formaterValeurRepere, valeurRepereParDefaut } from './libelle'
import type { FigureRepere, FigureRepereAxis, FigureRepereVariable } from './types'

const props = defineProps<{
  /** Le titre du bloc : l'axe (« Axe X » / « Axe Y »). */
  titre: string
  repere: FigureRepere
  unite: string | null
  /** L'étendue de l'axe de CE bloc : la ligne naît en son milieu. */
  axe: { minimum: number; maximum: number } | null
  /** L'axe de ce bloc, fixe. */
  axis: FigureRepereAxis
  /** Le libellé de la Cellule variable choisie, ou null en mode fixe. */
  libelleCellule?: string | null
}>()

const emit = defineEmits<{
  change: [repere: FigureRepere | null]
  'choisir-variable': []
}>()

const estVariable = computed(() => !('value' in props.repere))
const valeurFixe = computed(() => ('value' in props.repere ? props.repere.value : null))

function avec(axisDefaut: FigureRepereAxis): FigureRepere['axis'] {
  return props.repere?.axis ?? axisDefaut
}

/** Le même repère, source et libellé remplacés : l'autre moitié ne bouge jamais. */
function avecSource(source: { value: number } | { cellule: FigureRepereVariable['cellule'] }, label?: string): FigureRepere {
  return {
    ...source,
    axis: avec(props.axis),
    ...(label ? { label } : {}),
  } as FigureRepere
}

function basculerSourceFixe(): void {
  if (!estVariable.value) return
  emit('change', avecSource({ value: valeurRepereParDefaut(props.axe) }, props.repere.label?.trim() || undefined))
}

function onValeur(ev: Event): void {
  const champ = ev.target as HTMLInputElement
  if (valeurFixe.value === null) return
  // Champ brut (#1369) : la saisie ne commet qu'au change ; vide ou invalide,
  // la valeur précédente est restaurée.
  const value = analyserSaisieValeurRepere(champ.value)
  if (value === null) {
    champ.value = formaterValeurRepere(valeurFixe.value)
    return
  }
  emit('change', avecSource({ value }, props.repere.label?.trim() || undefined))
}

function onLibelle(ev: Event): void {
  const libelle = (ev.target as HTMLInputElement).value.trim()
  if ('value' in props.repere) emit('change', avecSource({ value: props.repere.value }, libelle || undefined))
  else emit('change', avecSource({ cellule: props.repere.cellule }, libelle || undefined))
}
</script>

<template>
  <div class="ed-field" :data-repere-bloc="axis">
    <span class="ed-panel__label">{{ titre }}</span>
    <div class="ed-repere">
      <div class="ed-field">
        <div class="ed-segmented" role="group" :aria-label="titre">
          <button type="button" class="ed-btn ed-btn--text" data-repere-source="fixe" :aria-pressed="!estVariable" @click="basculerSourceFixe">{{ FIGURE_REPERE_SOURCE_FIXE_LABEL }}</button>
          <button type="button" class="ed-btn ed-btn--text" data-repere-source="variable" :aria-pressed="estVariable" @click="emit('choisir-variable')">{{ FIGURE_REPERE_SOURCE_VARIABLE_LABEL }}</button>
        </div>
      </div>
      <div v-if="estVariable" class="ed-field">
        <span class="ed-panel__label">{{ libelleCellule ?? '' }}</span>
        <div class="ed-repere__actions">
          <button type="button" class="ed-btn ed-btn--text" data-repere-changer @click="emit('choisir-variable')">{{ FIGURE_REPERE_CHANGER_LABEL }}</button>
          <button type="button" class="ed-btn ed-btn--text" data-repere-retirer @click="basculerSourceFixe">{{ FIGURE_RETIRER_VARIABLE_LABEL }}</button>
        </div>
      </div>
      <label v-else class="ed-field">
        <span class="ed-panel__label">{{ FIGURE_BARRES_REPERE_VALEUR_LABEL }}{{ unite ? ` (${unite})` : '' }}</span>
        <input class="ed-field__input" data-repere="valeur" type="text" inputmode="decimal" :value="valeurFixe !== null ? formaterValeurRepere(valeurFixe) : ''" @change="onValeur" />
      </label>
      <label class="ed-field">
        <span class="ed-panel__label">{{ FIGURE_BARRES_REPERE_LIBELLE_LABEL }}</span>
        <input
          class="ed-field__input ed-field__input--fluide"
          data-repere="libelle"
          type="text"
          maxlength="80"
          :value="repere.label ?? ''"
          @change="onLibelle"
        />
      </label>
    </div>
  </div>
</template>

<style scoped>
.ed-field { display: grid; gap: 4px; min-width: 0; }
.ed-panel__label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.ed-field__input { width: 64px; min-height: 32px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font: inherit; font-size: 13px; padding: 0 4px; box-sizing: border-box; }
.ed-field__input--fluide { width: 100%; max-width: 100%; }
.ed-repere { display: grid; gap: 8px; min-width: 0; padding-inline-start: 0; }
.ed-repere__actions { display: flex; gap: 6px; flex-wrap: wrap; }
/* Exactement les règles de la boîte à outils (EditorToolbar) : même segmented,
   même état pressé que les boutons de « Mise en page » (#1369 r17). */
.ed-btn { min-height: 32px; min-width: 32px; padding: 0 6px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: 1px solid transparent; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: 13px; position: relative; }
.ed-btn[aria-pressed="true"] { background: color-mix(in srgb, var(--accent-primary, #b3261e) 12%, transparent); border-color: color-mix(in srgb, var(--accent-primary, #b3261e) 30%, transparent); }
.ed-btn--text { min-width: auto; padding: 0 8px; }
.ed-segmented { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; min-width: 0; }
.ed-segmented .ed-btn { min-width: 0; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.ed-repere__actions .ed-btn { background: transparent; border: 1px solid var(--editorial-page-border-color, #ddd); color: inherit; font: inherit; font-size: 12px; cursor: pointer; min-height: 28px; padding: 0 8px; }
</style>
