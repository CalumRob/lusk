<script setup lang="ts">
/**
 * La toile de Barres (#1369) : l'auteur construit sa figure Cellule par
 * Cellule. « + » ajoute une barre, « Empiler » ajoute un segment, la poignée
 * réordonne, « Retirer » enlève. Lignes / Colonnes se bascule à tout moment.
 *
 * Chaque segment se lit au territoire qu'il déclare : celui du Cahier par
 * défaut (il le suit), ou un territoire choisi qui reste fixe. Les valeurs
 * viennent du modèle composé du brouillon : la toile ne calcule jamais un fait.
 */
import { computed, ref } from 'vue'

import {
  FIGURE_BARRES_AJOUTER_LABEL, FIGURE_BARRES_COLONNES_LABEL, FIGURE_BARRES_DEPLACER_LABEL,
  FIGURE_BARRES_EMPILER_LABEL, FIGURE_BARRES_LIGNES_LABEL, FIGURE_BARRES_NON_DISPONIBLE_LABEL,
  FIGURE_BARRES_RETIRER_LABEL, FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL, FIGURE_BARRES_VIDE_TEXT,
  FIGURE_SANS_UNITE_TEXT,
} from '@/cahier/content'
import { NOMS_TYPES } from '@/fiche/onglets'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'
import type { FigureLevel } from '@/cahier/figure/types'
import { deplacerBarre, definirTerritoire, retirerSegment } from '@/cahier/figure/barres/brouillon'
import type { FigureBarsModel, FigureTerritoryBinding } from '@/cahier/figure/barres/types'
import type { FigureBarsSpec } from '@/cahier/figure/types'

const props = defineProps<{
  spec: FigureBarsSpec
  modele: FigureBarsModel | null
  reference: readonly Territoire[]
  cahier: Territoire | null
  unite: string | null
  loading: boolean
  /** La barre que le prochain choix de Cellule remplira. */
  cible: { kind: 'nouvelle' } | { kind: 'segment'; barIndex: number }
}>()

const emit = defineEmits<{
  'update:spec': [spec: FigureBarsSpec]
  ajouter: []
  empiler: [barIndex: number]
  retirer: [barIndex: number, segmentIndex: number]
}>()

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string { return nombre.format(valeur) }

/** Le modèle d'une barre écrite, retrouvé par son index même trié. */
function barreModele(index: number) {
  return props.modele?.bars.find((barre) => barre.sourceIndex === index) ?? null
}

function valeurSegment(barIndex: number, segmentIndex: number): string {
  const segment = barreModele(barIndex)?.segments[segmentIndex]
  if (!segment) return props.loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL
  if (segment.value === null) return `${FIGURE_BARRES_NON_DISPONIBLE_LABEL}${props.loading ? '…' : ''}`
  return `${format(segment.value)}${segment.unit ? ` ${segment.unit}` : ''}`
}

function estIndisponible(barIndex: number, segmentIndex: number): boolean {
  const segment = barreModele(barIndex)?.segments[segmentIndex]
  return !segment || segment.value === null
}

const totale = computed(() => props.modele?.bars.length ?? props.spec.bars.length)

function choisirOrientation(orientation: FigureBarsSpec['orientation']): void {
  if (orientation === props.spec.orientation) return
  emit('update:spec', { ...props.spec, orientation })
}

function onTerritoire(barIndex: number, segmentIndex: number, valeur: string): void {
  const binding: FigureTerritoryBinding = valeur === 'cahier'
    ? { kind: 'cahier' }
    : (() => {
        const [type, ...reste] = valeur.split(':')
        return { kind: 'fixed' as const, type: type as FigureLevel, id: reste.join(':') }
      })()
  emit('update:spec', definirTerritoire(props.spec, barIndex, segmentIndex, binding))
}

function valeurTerritoire(binding: FigureTerritoryBinding): string {
  return binding.kind === 'fixed' ? `${binding.type}:${binding.id}` : 'cahier'
}

function territoiresParType(type: string): Territoire[] {
  return props.reference.filter((territoire) => territoire.type === type)
}

function raisonAbsence(barIndex: number, segmentIndex: number): string {
  return barreModele(barIndex)?.segments[segmentIndex]?.reason ?? ''
}

function retirer(barIndex: number, segmentIndex: number): void {
  emit('update:spec', retirerSegment(props.spec, barIndex, segmentIndex))
  emit('retirer', barIndex, segmentIndex)
}

/* glisser-déposer : l'ordre écrit, jamais l'ordre trié */
const glissee = ref<number | null>(null)
function onDragStart(index: number, event: DragEvent): void {
  if (props.spec.sort !== 'manuel') { event.preventDefault(); return }
  glissee.value = index
  event.dataTransfer?.setData('text/plain', String(index))
}
function onDrop(index: number): void {
  const from = glissee.value
  glissee.value = null
  if (from === null) return
  const next = deplacerBarre(props.spec, from, index)
  if (next !== props.spec) emit('update:spec', next)
}

// Le hint d'ajout nomme la cible : une nouvelle barre, ou la pile d'une barre.
const ajoutLabel = computed(() => (props.cible.kind === 'nouvelle'
  ? FIGURE_BARRES_AJOUTER_LABEL
  : `${FIGURE_BARRES_EMPILER_LABEL} : barre ${props.cible.barIndex + 1}`))
</script>

<template>
  <div class="barres-canvas" data-barres-canvas :data-orientation="spec.orientation">
    <div class="barres-canvas__entete">
      <div class="barres-canvas__orientation" role="group" aria-label="Orientation">
        <button
          type="button"
          class="barres-canvas__bouton"
          :aria-pressed="spec.orientation === 'lignes'"
          @click="choisirOrientation('lignes')"
        >{{ FIGURE_BARRES_LIGNES_LABEL }}</button>
        <button
          type="button"
          class="barres-canvas__bouton"
          :aria-pressed="spec.orientation === 'colonnes'"
          @click="choisirOrientation('colonnes')"
        >{{ FIGURE_BARRES_COLONNES_LABEL }}</button>
      </div>
      <p class="barres-canvas__unite" data-unite>
        Unité : {{ unite ?? FIGURE_SANS_UNITE_TEXT }}
      </p>
    </div>

    <p v-if="!spec.bars.length" class="barres-canvas__vide">{{ FIGURE_BARRES_VIDE_TEXT }}</p>

    <ol v-else class="barres-canvas__barres">
      <li
        v-for="(barre, barIndex) in spec.bars"
        :key="barIndex"
        class="barres-canvas__barre"
        :data-barre="barIndex"
        :data-cible="cible.kind === 'segment' && cible.barIndex === barIndex ? '' : undefined"
        draggable="true"
        @dragstart="onDragStart(barIndex, $event)"
        @dragover.prevent
        @drop.prevent="onDrop(barIndex)"
      >
        <div class="barres-canvas__barre-entete">
          <span
            class="barres-canvas__poignee"
            :aria-label="FIGURE_BARRES_DEPLACER_LABEL"
            :aria-disabled="spec.sort !== 'manuel'"
            :title="FIGURE_BARRES_DEPLACER_LABEL"
            data-poignee
          >⠿</span>
          <span class="barres-canvas__barre-num">{{ barIndex + 1 }}</span>
          <span class="barres-canvas__barre-nom">{{ barreModele(barIndex)?.name ?? '' }}</span>
          <span class="barres-canvas__barre-total" data-total>
            {{ barreModele(barIndex)?.total === null || barreModele(barIndex)?.total === undefined
              ? (loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL)
              : format(barreModele(barIndex)!.total!) }}
          </span>
          <button type="button" class="barres-canvas__action" @click="emit('empiler', barIndex)">{{ FIGURE_BARRES_EMPILER_LABEL }}</button>
        </div>
        <ul class="barres-canvas__segments">
          <li
            v-for="(segment, segmentIndex) in barre.segments"
            :key="segmentIndex"
            class="barres-canvas__segment"
            :data-segment="`${barIndex}-${segmentIndex}`"
            :data-indisponible="estIndisponible(barIndex, segmentIndex) ? '' : undefined"
          >
            <span class="barres-canvas__segment-nom">{{ barreModele(barIndex)?.segments[segmentIndex]?.cellLabel ?? '' }}</span>
            <span class="barres-canvas__segment-valeur" data-valeur :title="raisonAbsence(barIndex, segmentIndex)">{{ valeurSegment(barIndex, segmentIndex) }}</span>
            <label class="barres-canvas__territoire">
              <span class="barres-canvas__territoire-label">Territoire</span>
              <select
                class="barres-canvas__select"
                :value="valeurTerritoire(segment.territory)"
                @change="onTerritoire(barIndex, segmentIndex, ($event.target as HTMLSelectElement).value)"
              >
                <option value="cahier">{{ FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL }}{{ cahier ? ` (${cahier.nom})` : '' }}</option>
                <optgroup v-for="type in TYPES_TERRITOIRE" :key="type" :label="NOMS_TYPES[type]">
                  <option v-for="territoire in territoiresParType(type)" :key="`${type}:${territoire.territoire}`" :value="`${type}:${territoire.territoire}`">
                    {{ territoire.nom }}
                  </option>
                </optgroup>
              </select>
            </label>
            <button type="button" class="barres-canvas__action" :aria-label="`${FIGURE_BARRES_RETIRER_LABEL} ${barreModele(barIndex)?.segments[segmentIndex]?.cellLabel ?? ''}`" @click="retirer(barIndex, segmentIndex)">{{ FIGURE_BARRES_RETIRER_LABEL }}</button>
          </li>
        </ul>
      </li>
    </ol>

    <button type="button" class="barres-canvas__ajouter" data-ajouter @click="emit('ajouter')">
      + {{ ajoutLabel }}
    </button>
    <p class="barres-canvas__resume" aria-live="polite">{{ totale }} barre{{ totale > 1 ? 's' : '' }}</p>
  </div>
</template>

<style scoped>
.barres-canvas { display: grid; gap: var(--space-2, 8px); min-width: 0; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); padding: var(--space-2, 8px); }
.barres-canvas__entete { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.barres-canvas__orientation { display: inline-flex; gap: 4px; }
.barres-canvas__bouton { min-height: 1.9rem; padding: 0.15rem 0.6rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.barres-canvas__bouton[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.barres-canvas__unite { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.barres-canvas__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.barres-canvas__barres { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.barres-canvas__barre { display: grid; gap: 4px; padding: 6px; border: 1px solid color-mix(in srgb, var(--cahier-default) 16%, transparent); background: color-mix(in srgb, var(--paper) 92%, var(--cahier-default)); }
.barres-canvas__barre[data-cible] { outline: 2px solid var(--red); outline-offset: 1px; }
.barres-canvas__barre-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.barres-canvas__poignee { cursor: grab; color: var(--text-secondary); font-size: 1rem; }
.barres-canvas__poignee[aria-disabled="true"] { cursor: not-allowed; opacity: 0.4; }
.barres-canvas__barre-num { font: 600 0.8rem/1.2 var(--font-body); color: var(--red); }
.barres-canvas__barre-nom { font: 600 0.9rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 8rem; }
.barres-canvas__barre-total { font: 600 0.9rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; }
.barres-canvas__segments { list-style: none; margin: 0; padding: 0 0 0 1.2rem; display: grid; gap: 3px; }
.barres-canvas__segment { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 3px 0; border-top: 1px dashed color-mix(in srgb, var(--cahier-default) 18%, transparent); }
.barres-canvas__segment-nom { font: 400 0.82rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 7rem; }
.barres-canvas__segment-valeur { font: 500 0.82rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.barres-canvas__segment[data-indisponible] .barres-canvas__segment-valeur { color: var(--text-secondary); font-style: italic; }
.barres-canvas__territoire { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.barres-canvas__territoire-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.barres-canvas__select { max-width: 12rem; min-height: 1.8rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); }
.barres-canvas__action { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.barres-canvas__action:hover { color: var(--red); border-color: var(--red); }
.barres-canvas__ajouter { justify-self: start; min-height: 2rem; padding: 0.2rem 0.7rem; border: 1px dashed var(--red); background: transparent; color: var(--red); font: 600 0.85rem/1.3 var(--font-body); cursor: pointer; }
.barres-canvas__resume { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
@media (max-width: 760px) {
  .barres-canvas__segment { align-items: stretch; }
  .barres-canvas__select { max-width: 100%; }
}
</style>
