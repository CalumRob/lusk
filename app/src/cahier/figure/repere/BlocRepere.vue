<script setup lang="ts">
/**
 * Le bloc « Ligne de repère » de la boîte à outils (#1369), partagé : case
 * d'activation, valeur, libellé. Sans libellé écrit, le champ montre le
 * libellé par défaut (valeur formatée avec son unité) en placeholder ; le
 * vider y revient. Émet le repère complet, ou `null` pour le retirer.
 */
import { computed } from 'vue'

import {
  FIGURE_BARRES_REPERE_LABEL, FIGURE_BARRES_REPERE_LIBELLE_LABEL, FIGURE_BARRES_REPERE_VALEUR_LABEL,
} from '@/cahier/content'
import { libelleRepereParDefaut, valeurRepereParDefaut } from './libelle'
import type { FigureRepere, FigureRepereAxis } from './types'

const props = defineProps<{
  repere: FigureRepere | null
  unite: string | null
  /** L'étendue de l'axe des valeurs : la ligne naît en son milieu. */
  axe: { minimum: number; maximum: number } | null
  /** L'axe des valeurs du type de Figure hôte. */
  axis: FigureRepereAxis
}>()

const emit = defineEmits<{ change: [repere: FigureRepere | null] }>()

const libelleParDefaut = computed(() =>
  props.repere ? libelleRepereParDefaut(props.repere.value, props.unite) : '')

function avec(axisDefaut: FigureRepereAxis): FigureRepere['axis'] {
  return props.repere?.axis ?? axisDefaut
}

function basculer(actif: boolean): void {
  emit('change', actif ? { value: valeurRepereParDefaut(props.axe), axis: props.axis } : null)
}

function onValeur(ev: Event): void {
  const brut = (ev.target as HTMLInputElement).value
  // Un champ vidé ne retire pas la ligne : seule la case le fait.
  if (brut === '' || !props.repere) {
    if (props.repere) (ev.target as HTMLInputElement).value = String(props.repere.value)
    return
  }
  const value = Number(brut)
  if (!Number.isFinite(value)) return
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
      <label class="ed-field">
        <span class="ed-panel__label">{{ FIGURE_BARRES_REPERE_VALEUR_LABEL }}{{ unite ? ` (${unite})` : '' }}</span>
        <input class="ed-field__input ed-field__input--fluide" data-repere="valeur" type="number" step="any" :value="repere.value" @change="onValeur" />
      </label>
      <label class="ed-field">
        <span class="ed-panel__label">{{ FIGURE_BARRES_REPERE_LIBELLE_LABEL }}</span>
        <input
          class="ed-field__input ed-field__input--fluide"
          data-repere="libelle"
          type="text"
          maxlength="80"
          :placeholder="libelleParDefaut"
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
</style>
