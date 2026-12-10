<script setup lang="ts">
/**
 * Le bloc « Ligne de repère » de la boîte à outils (#1369), partagé : case
 * d'activation, valeur, libellé. Le libellé naît VIDE : sans texte écrit, la
 * ligne seule se dessine ; vider le champ retire le libellé stocké. Émet le
 * repère complet, ou `null` pour le retirer.
 */
import {
  FIGURE_BARRES_REPERE_LABEL, FIGURE_BARRES_REPERE_LIBELLE_LABEL, FIGURE_BARRES_REPERE_VALEUR_LABEL,
  FIGURE_REPERE_AXE_X_LABEL, FIGURE_REPERE_AXE_Y_LABEL,
} from '@/cahier/content'
import { analyserSaisieValeurRepere, formaterValeurRepere, valeurRepereParDefaut } from './libelle'
import type { FigureRepere, FigureRepereAxis } from './types'

const props = defineProps<{
  repere: FigureRepere | null
  unite: string | null
  /** L'étendue de l'axe des valeurs : la ligne naît en son milieu. */
  axe: { minimum: number; maximum: number } | null
  /** L'axe des valeurs du type de Figure hôte. */
  axis: FigureRepereAxis
  /**
   * Choix d'axe proposé (#1369) : présent seulement quand l'hôte permet les
   * deux axes (Nuage). Chaque entrée est l'étendue de l'axe, où la valeur
   * de départ du repère bascule quand l'auteur change d'axe.
   */
  axesChoix?: { x: { minimum: number; maximum: number } | null; y: { minimum: number; maximum: number } | null } | null
}>()

const emit = defineEmits<{ change: [repere: FigureRepere | null] }>()

function avec(axisDefaut: FigureRepereAxis): FigureRepere['axis'] {
  return props.repere?.axis ?? axisDefaut
}

function basculer(actif: boolean): void {
  emit('change', actif ? { value: valeurRepereParDefaut(props.axe), axis: props.axis } : null)
}

/** Bascule d'axe (#1369) : le libellé suit, la valeur repart au milieu du nouvel axe. */
function choisirAxe(nouvelAxe: FigureRepereAxis): void {
  if (!props.repere || !props.axesChoix) return
  if (avec(props.axis) === nouvelAxe) return
  emit('change', {
    value: valeurRepereParDefaut(props.axesChoix[nouvelAxe]),
    axis: nouvelAxe,
    ...(props.repere.label ? { label: props.repere.label } : {}),
  })
}

function onValeur(ev: Event): void {
  const champ = ev.target as HTMLInputElement
  if (!props.repere) return
  // Champ brut (#1369) : la saisie ne commet qu'au change ; vide ou invalide,
  // la valeur précédente est restaurée — seule la case retire la ligne.
  const value = analyserSaisieValeurRepere(champ.value)
  if (value === null) {
    champ.value = formaterValeurRepere(props.repere.value)
    return
  }
  emit('change', {
    value,
    axis: avec(props.axis),
    ...(props.repere.label ? { label: props.repere.label } : {}),
  })
}

function onLibelle(ev: Event): void {
  if (!props.repere) return
  const libelle = (ev.target as HTMLInputElement).value.trim()
  emit('change', {
    value: props.repere.value,
    axis: avec(props.axis),
    ...(libelle ? { label: libelle } : {}),
  })
}
</script>

<template>
  <div class="ed-field">
    <label class="ed-check">
      <input type="checkbox" data-repere-actif :checked="repere !== null" @change="basculer(($event.target as HTMLInputElement).checked)" />
      {{ FIGURE_BARRES_REPERE_LABEL }}
    </label>
    <div v-if="repere" class="ed-repere">
      <div v-if="axesChoix" class="ed-field">
        <span class="ed-panel__label">{{ FIGURE_BARRES_REPERE_LABEL }}</span>
        <div class="ed-segmented" role="group" :aria-label="FIGURE_BARRES_REPERE_LABEL">
          <button type="button" class="ed-btn ed-btn--text" data-axe="x" :aria-pressed="avec(axis) === 'x'" @click="choisirAxe('x')">{{ FIGURE_REPERE_AXE_X_LABEL }}</button>
          <button type="button" class="ed-btn ed-btn--text" data-axe="y" :aria-pressed="avec(axis) === 'y'" @click="choisirAxe('y')">{{ FIGURE_REPERE_AXE_Y_LABEL }}</button>
        </div>
      </div>
      <label class="ed-field">
        <span class="ed-panel__label">{{ FIGURE_BARRES_REPERE_VALEUR_LABEL }}{{ unite ? ` (${unite})` : '' }}</span>
        <input class="ed-field__input" data-repere="valeur" type="text" inputmode="decimal" :value="formaterValeurRepere(repere.value)" @change="onValeur" />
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
.ed-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.ed-panel__label { font-size: 12px; font-weight: 700; color: var(--editorial-muted, var(--muted, #666)); }
.ed-field__input { width: 64px; min-height: 32px; border: 1px solid var(--editorial-page-border-color, #ddd); background: transparent; color: inherit; font: inherit; font-size: 13px; padding: 0 4px; box-sizing: border-box; }
.ed-field__input--fluide { width: 100%; max-width: 100%; }
.ed-repere { display: grid; gap: 8px; min-width: 0; padding-inline-start: 0; }
/* Même segmented que la boîte à outils (styles locaux au bloc partagé). */
.ed-segmented { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; min-width: 0; }
.ed-segmented .ed-btn { min-width: 0; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; background: transparent; border: 1px solid var(--editorial-page-border-color, #ddd); color: inherit; font: inherit; cursor: pointer; min-height: 32px; }
.ed-segmented .ed-btn[aria-pressed="true"] { border-color: var(--accent-primary, #b3261e); outline: 1px solid var(--accent-primary, #b3261e); }
</style>
