<script setup lang="ts">
/**
 * Un bloc « repère » par axe (#1369 r15) : case d'activation, valeur brute,
 * libellé. Le libellé naît VIDE : sans texte écrit, la ligne seule se dessine ;
 * vider le champ retire le libellé stocké. Émet le repère de CET axe, ou
 * `null` pour le retirer. Le titre nomme l'axe (« Axe X » / « Axe Y »).
 */
import {
  FIGURE_BARRES_REPERE_LIBELLE_LABEL, FIGURE_BARRES_REPERE_VALEUR_LABEL,
} from '@/cahier/content'
import { analyserSaisieValeurRepere, formaterValeurRepere, valeurRepereParDefaut } from './libelle'
import type { FigureRepere, FigureRepereAxis } from './types'

const props = defineProps<{
  /** Le titre du bloc : l'axe (« Axe X » / « Axe Y »), aussi libellé de la case. */
  titre: string
  repere: FigureRepere | null
  unite: string | null
  /** L'étendue de l'axe de CE bloc : la ligne naît en son milieu. */
  axe: { minimum: number; maximum: number } | null
  /** L'axe de ce bloc, fixe. */
  axis: FigureRepereAxis
}>()

const emit = defineEmits<{ change: [repere: FigureRepere | null] }>()

function avec(axisDefaut: FigureRepereAxis): FigureRepere['axis'] {
  return props.repere?.axis ?? axisDefaut
}

function basculer(actif: boolean): void {
  emit('change', actif ? { value: valeurRepereParDefaut(props.axe), axis: props.axis } : null)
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
  <div class="ed-field" :data-repere-bloc="axis">
    <label class="ed-check">
      <input type="checkbox" data-repere-actif :checked="repere !== null" @change="basculer(($event.target as HTMLInputElement).checked)" />
      {{ titre }}
    </label>
    <div v-if="repere" class="ed-repere">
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
</style>
