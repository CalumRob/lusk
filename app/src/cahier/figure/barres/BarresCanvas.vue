<script setup lang="ts">
/**
 * La toile de Barres (#1369) : une maquette vivante de la Figure.
 *
 * Le dessin est le même composant que la Figure rendue (`CahierBarChart`),
 * en petit et interactif : cliquer une barre la sélectionne, la faire glisser
 * la réordonne, « + » ferme l'axe. Le panneau montre la barre choisie (ses
 * Cellules, leur territoire, « Empiler », « Retirer ») ; la recherche des
 * indicateurs reste sous la toile, dans le choix des données.
 */
import { computed, ref, watch } from 'vue'

import {
  FIGURE_BARRES_COLONNES_LABEL, FIGURE_BARRES_EMPILER_LABEL, FIGURE_BARRES_LIGNES_LABEL,
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_BARRES_RETIRER_LABEL,
  FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL, FIGURE_SANS_UNITE_TEXT,
} from '@/cahier/content'
import { NOMS_TYPES } from '@/fiche/onglets'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'
import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import { definirTerritoire, deplacerBarre, retirerSegment } from '@/cahier/figure/barres/brouillon'
import type { FigureBarsModel, FigureTerritoryBinding } from '@/cahier/figure/barres/types'
import type { FigureBarsSpec, FigureLevel } from '@/cahier/figure/types'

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
}>()

const MODELE_VIDE: FigureBarsModel = {
  orientation: 'colonnes', sort: 'manuel', percentScale: false, repere: null,
  nameSource: 'cellule', colourSource: 'cellule', sharedName: '', unit: null,
  minimum: 0, maximum: 1, ticks: [0, 1], bars: [], legend: [], emptyText: null,
  toutesIndisponibles: true,
}

const selection = ref<number | null>(null)
watch(
  () => props.spec.bars.length,
  (nombre) => {
    if (!nombre) { selection.value = null; return }
    if (selection.value === null || selection.value >= nombre) selection.value = nombre - 1
  },
  { immediate: true },
)

const modeleAffiche = computed<FigureBarsModel>(() => props.modele ?? MODELE_VIDE)
const barreChoisie = computed(() => (selection.value === null ? null : props.spec.bars[selection.value] ?? null))
const modeleChoisi = computed(() => (selection.value === null
  ? null
  : props.modele?.bars.find((barre) => barre.sourceIndex === selection.value) ?? null))

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string { return nombre.format(valeur) }

function valeurDe(segmentIndex: number): string {
  const segment = modeleChoisi.value?.segments[segmentIndex]
  if (!segment || segment.value === null) return props.loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL
  return `${format(segment.value)}${segment.unit ? ` ${segment.unit}` : ''}`
}

function choisirOrientation(orientation: FigureBarsSpec['orientation']): void {
  if (orientation === props.spec.orientation) return
  emit('update:spec', { ...props.spec, orientation })
}

function surReordonnancement(de: number, vers: number): void {
  emit('update:spec', deplacerBarre(props.spec, de, vers))
  selection.value = vers
}

function surRetrait(barIndex: number, segmentIndex: number): void {
  const derniere = (props.spec.bars[barIndex]?.segments.length ?? 0) === 1
  emit('update:spec', retirerSegment(props.spec, barIndex, segmentIndex))
  if (derniere) selection.value = null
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

const noteCible = computed(() => (props.cible.kind === 'segment'
  ? `Le prochain indicateur choisi s'empilera sur la barre ${props.cible.barIndex + 1}.`
  : "Le prochain indicateur choisi s'ajoutera au bout de l'axe."))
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
      <p class="barres-canvas__unite" data-unite>Unité : {{ unite ?? FIGURE_SANS_UNITE_TEXT }}</p>
    </div>

    <div class="barres-canvas__dessin" data-dessin>
      <CahierBarChart
        :bars="modeleAffiche"
        height="compact"
        mode="lecteur"
        interactive
        :show-legend="false"
        :loading="loading"
        :selected-bar="selection"
        @select-bar="selection = $event"
        @reorder="surReordonnancement"
        @add-bar="emit('ajouter')"
      />
    </div>

    <section v-if="barreChoisie && selection !== null" class="barres-canvas__panneau" data-panneau :aria-label="`Barre ${selection + 1}`">
      <header class="barres-canvas__panneau-entete">
        <span class="barres-canvas__panneau-titre">{{ modeleChoisi?.name || `Barre ${selection + 1}` }}</span>
        <span class="barres-canvas__panneau-total" data-total>
          {{ modeleChoisi?.total === null || modeleChoisi?.total === undefined
            ? (loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL)
            : format(modeleChoisi!.total!) }}
        </span>
        <button type="button" class="barres-canvas__action" @click="emit('empiler', selection)">{{ FIGURE_BARRES_EMPILER_LABEL }}</button>
      </header>
      <ul class="barres-canvas__segments">
        <li
          v-for="(segment, segmentIndex) in barreChoisie.segments"
          :key="segmentIndex"
          class="barres-canvas__segment"
          :data-segment="`${selection}-${segmentIndex}`"
        >
          <span class="barres-canvas__segment-nom">{{ modeleChoisi?.segments[segmentIndex]?.cellLabel ?? '' }}</span>
          <span class="barres-canvas__segment-valeur" data-valeur>{{ valeurDe(segmentIndex) }}</span>
          <label class="barres-canvas__territoire">
            <span class="barres-canvas__territoire-label">Territoire</span>
            <select
              class="barres-canvas__select"
              :value="valeurTerritoire(segment.territory)"
              @change="onTerritoire(selection, segmentIndex, ($event.target as HTMLSelectElement).value)"
            >
              <option value="cahier">{{ FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL }}{{ cahier ? ` (${cahier.nom})` : '' }}</option>
              <optgroup v-for="type in TYPES_TERRITOIRE" :key="type" :label="NOMS_TYPES[type]">
                <option v-for="territoire in territoiresParType(type)" :key="`${type}:${territoire.territoire}`" :value="`${type}:${territoire.territoire}`">
                  {{ territoire.nom }}
                </option>
              </optgroup>
            </select>
          </label>
          <button
            type="button"
            class="barres-canvas__action"
            :aria-label="`${FIGURE_BARRES_RETIRER_LABEL} ${modeleChoisi?.segments[segmentIndex]?.cellLabel ?? ''}`"
            @click="surRetrait(selection, segmentIndex)"
          >{{ FIGURE_BARRES_RETIRER_LABEL }}</button>
        </li>
      </ul>
    </section>
    <p v-else class="barres-canvas__hint">Sélectionnez une barre du dessin pour régler ses Cellules.</p>

    <p class="barres-canvas__cible" aria-live="polite">{{ noteCible }}</p>
  </div>
</template>

<style scoped>
.barres-canvas { display: grid; gap: var(--space-2, 8px); min-width: 0; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); padding: var(--space-2, 8px); }
.barres-canvas__entete { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.barres-canvas__orientation { display: inline-flex; gap: 4px; }
.barres-canvas__bouton { min-height: 1.9rem; padding: 0.15rem 0.6rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.barres-canvas__bouton[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.barres-canvas__unite { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.barres-canvas__dessin { min-width: 0; }
.barres-canvas__panneau { display: grid; gap: 4px; padding: 6px; border: 1px solid color-mix(in srgb, var(--cahier-default) 16%, transparent); background: color-mix(in srgb, var(--paper) 92%, var(--cahier-default)); }
.barres-canvas__panneau-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.barres-canvas__panneau-titre { font: 600 0.9rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 8rem; }
.barres-canvas__panneau-total { font: 600 0.9rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; }
.barres-canvas__segments { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.barres-canvas__segment { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 3px 0; border-top: 1px dashed color-mix(in srgb, var(--cahier-default) 18%, transparent); }
.barres-canvas__segment-nom { font: 400 0.82rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 7rem; }
.barres-canvas__segment-valeur { font: 500 0.82rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.barres-canvas__territoire { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.barres-canvas__territoire-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.barres-canvas__select { max-width: 12rem; min-height: 1.8rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); }
.barres-canvas__action { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.barres-canvas__action:hover { color: var(--red); border-color: var(--red); }
.barres-canvas__hint, .barres-canvas__cible { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
@media (max-width: 760px) {
  .barres-canvas__select { max-width: 100%; }
}
</style>
