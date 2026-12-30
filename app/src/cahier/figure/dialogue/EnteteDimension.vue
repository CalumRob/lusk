<script lang="ts">
/**
 * Les icônes des en-têtes de dimensions de l'Éditeur de figure (#1663 revue) :
 * UNE correspondance clé → composant lucide, utilisée par l'en-tête de section
 * (ci-dessous) et par les choix du tiroir Type (DataChooser). Les clés vivent
 * dans la couche contenu (`CleIconeSection`, `content.ts`), à côté des libellés.
 */
import type { Component } from 'vue'
import {
  Axis3d, ChartColumn, ChartLine, Database, Donut, Filter, LayoutTemplate, MapPin,
  MoveHorizontal, MoveVertical, Palette, Ruler, Scaling, ScatterChart, Shapes, SlidersHorizontal, Type,
} from 'lucide-vue-next'

import type { CleIconeSection } from '@/cahier/content'
import type { FigureMark } from '../types'

export const ICONES_SECTIONS: Readonly<Record<CleIconeSection, Component>> = {
  type: Shapes,
  donnees: Database,
  population: Filter,
  territoire: MapPin,
  couleur: Palette,
  x: MoveHorizontal,
  y: MoveVertical,
  taille: Scaling,
  axes: Axis3d,
  repere: Ruler,
  elements: Type,
  'mise-en-page': LayoutTemplate,
  style: SlidersHorizontal,
}

/** L'icône de chaque marque du tiroir Type ; repli générique pour les autres marques. */
const ICONES_MARQUES: Readonly<Partial<Record<FigureMark, Component>>> = {
  point: ScatterChart,
  bar: ChartColumn,
  line: ChartLine,
  arc: Donut,
}
export function iconeMarque(mark: FigureMark): Component {
  return ICONES_MARQUES[mark] ?? Shapes
}
</script>

<script setup lang="ts">
/**
 * L'en-tête d'UNE dimension de figure (#1663 revue) — l'unique implémentation
 * de l'en-tête (libellé + résumé courant + requis + retrait), en deux variantes :
 *
 * - `bande` : la cellule historique de la bande `OngletsDonnees` (Présentation),
 *   libellé au-dessus du résumé, bouton-presse (`aria-pressed`) ;
 * - `section` : la ligne compacte d'un tiroir de l'Éditeur de figure — icône,
 *   libellé, résumé d'une ligne à droite en style discret, chevron —, portée
 *   par `aria-expanded`. Ouverture et activation restent décidées par l'hôte :
 *   ce composant ne fait qu'émettre `select` / `retirer`.
 */
import { computed } from 'vue'
import { ChevronDown } from 'lucide-vue-next'

import AppIcon from '@/components/AppIcon.vue'
import type { OngletDonnee } from '../OngletsDonnees.vue'

const props = withDefaults(defineProps<{
  dimension: OngletDonnee
  variante?: 'bande' | 'section'
}>(), { variante: 'section' })

const emit = defineEmits<{
  select: [id: string]
  retirer: [id: string]
}>()

const icone = computed(() => (props.dimension.icone ? ICONES_SECTIONS[props.dimension.icone] : undefined))
</script>

<template>
  <template v-if="props.variante === 'bande'">
    <button
      type="button"
      class="choix-donnees__enc"
      :class="{
        'choix-donnees__enc--actif': props.dimension.actif,
        'choix-donnees__enc--rempli': props.dimension.rempli,
      }"
      :aria-pressed="props.dimension.actif"
      :data-onglet="props.dimension.id"
      @click="emit('select', props.dimension.id)"
    >
      <span class="choix-donnees__enc-nom">
        {{ props.dimension.label }}
        <span v-if="props.dimension.requis" class="choix-donnees__requis" aria-hidden="true">*</span>
      </span>
      <span class="choix-donnees__enc-valeur">{{ props.dimension.choix }}</span>
    </button>
    <button
      v-if="props.dimension.retirerLabel"
      type="button"
      class="choix-donnees__enc-retirer"
      :aria-label="`${props.dimension.retirerLabel} ${props.dimension.label}`"
      @click.stop="emit('retirer', props.dimension.id)"
    >{{ props.dimension.retirerLabel }}</button>
  </template>
  <template v-else>
    <button
      type="button"
      class="choix-donnees__section-entete"
      :class="{
        'choix-donnees__section-entete--actif': props.dimension.actif,
        'choix-donnees__section-entete--rempli': props.dimension.rempli,
      }"
      :data-onglet="props.dimension.id"
      :aria-expanded="props.dimension.ouvert ?? false"
      :aria-controls="`section-corps-${props.dimension.id}`"
      @click="emit('select', props.dimension.id)"
    >
      <AppIcon
        v-if="icone"
        :icone="icone"
        :taille="16"
        class="choix-donnees__section-icone"
      />
      <span class="choix-donnees__section-nom">{{ props.dimension.label }}<span v-if="props.dimension.requis" class="choix-donnees__section-requis" aria-hidden="true">*</span></span>
      <span class="choix-donnees__section-resume">{{ props.dimension.choix }}</span>
      <ChevronDown
        :size="16"
        class="choix-donnees__section-chevron"
        :class="{ 'choix-donnees__section-chevron--ouvert': props.dimension.ouvert }"
        aria-hidden="true"
      />
    </button>
    <button
      v-if="props.dimension.retirerLabel"
      type="button"
      class="choix-donnees__section-retirer"
      :aria-label="`${props.dimension.retirerLabel} ${props.dimension.label}`"
      @click.stop="emit('retirer', props.dimension.id)"
    >{{ props.dimension.retirerLabel }}</button>
  </template>
</template>

<style scoped>
/* Variante bande : l'ancienne cellule de la bande d'onglets, inchangée. */
.choix-donnees__enc { display: grid; gap: 2px; text-align: left; padding: 0.4rem 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); background: transparent; color: inherit; font: inherit; cursor: pointer; min-width: 0; width: 100%; }
.choix-donnees__enc--actif { outline: 2px solid var(--red); outline-offset: 1px; }
.choix-donnees__enc--rempli .choix-donnees__enc-valeur { color: var(--editorial-ink, var(--ink)); }
.choix-donnees__enc-nom { font: 600 0.82rem/1.2 var(--font-body); color: var(--text-secondary); }
.choix-donnees__enc-valeur { font: 400 0.82rem/1.3 var(--font-body); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.choix-donnees__requis { color: var(--red); margin-left: 2px; }
.choix-donnees__enc-retirer { justify-self: start; padding: 0 2px; border: 0; background: transparent; color: var(--text-secondary); font: 400 0.75rem/1.3 var(--font-body); cursor: pointer; }
.choix-donnees__enc-retirer:hover { color: var(--red); text-decoration: underline; }

/* Variante section : la ligne compacte du tiroir (prototype « Pile de calques »). */
.choix-donnees__section-entete { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; padding: 0.5rem 0.25rem; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.choix-donnees__section-entete:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.choix-donnees__section-entete:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.choix-donnees__section-icone { flex: 0 0 auto; color: var(--text-secondary); }
.choix-donnees__section-entete--actif .choix-donnees__section-icone { color: var(--red); }
.choix-donnees__section-nom { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 0.9rem/1.25 var(--font-body); }
.choix-donnees__section-entete--actif .choix-donnees__section-nom { color: var(--editorial-ink, var(--ink)); }
.choix-donnees__section-resume { flex: 1 1 auto; min-width: 0; margin-left: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right; font: 400 0.85rem/1.3 var(--font-body); color: var(--text-secondary); }
.choix-donnees__section-entete--rempli .choix-donnees__section-resume { color: var(--editorial-ink, var(--ink)); }
.choix-donnees__section-requis { color: var(--red); margin-left: 2px; }
.choix-donnees__section-chevron { flex: 0 0 auto; color: var(--text-secondary); transition: transform 120ms ease; }
.choix-donnees__section-chevron--ouvert { transform: rotate(180deg); }
.choix-donnees__section-retirer { flex: 0 0 auto; padding: 0.25rem 0.4rem; border: 0; background: transparent; color: var(--text-secondary); font: 400 0.75rem/1.3 var(--font-body); cursor: pointer; white-space: nowrap; }
.choix-donnees__section-retirer:hover { color: var(--red); text-decoration: underline; }
.choix-donnees__section-retirer:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
</style>
