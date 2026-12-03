<script setup lang="ts">
/**
 * « Ajouter une figure » (#1081, #1272) : les Préréglages d'abord, puis la
 * grammaire ouverte sur ses encodages. Le Préréglage n'est qu'une donnée : le
 * constructeur pose la marque et demande les Cellules qu'il déclare.
 */
import { computed, ref, watch } from 'vue'

import {
  FIGURE_AJOUTER_LA_FIGURE_LABEL, FIGURE_CELLULE_INVALIDE_NIVEAU_TEXT, FIGURE_CHARGEMENT_TEXT,
  FIGURE_ENCODING_LABELS, FIGURE_GRAMMAIRE_LABEL, FIGURE_MARQUE_LABEL, FIGURE_MARQUES_LABELS,
  FIGURE_NIVEAU_LABEL, FIGURE_OUVRIR_GRAMMAIRE_LABEL, FIGURE_PREREGLAGES_LABEL,
  FIGURE_RETENTER_LABEL, FIGURE_RETOUR_PREREGLAGES_LABEL,
} from '@/cahier/figure/content'
import { niveauAutorise, type FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { FIGURE_PREREGLAGES, type FigurePrereglage } from '@/cahier/figure/prereglages'
import type { FigureCell, FigureEncoding, FigureLevel, CahierFigureSpec } from '@/cahier/figure/types'
import { FIGURE_LEVELS, displayedByDefault } from '@/cahier/figure/types'
import { NOMS_TYPES } from '@/fiche/onglets'

import CelluleSearch from './CelluleSearch.vue'

const props = withDefaults(defineProps<{
  discovery: readonly FigureDiscoveryResource[]
  loading: boolean
  error: string | null
  /** Les Préréglages offerts ; une donnée, jamais un type codé dans la vue. */
  prereglages?: readonly FigurePrereglage[]
}>(), { prereglages: () => FIGURE_PREREGLAGES })
const emit = defineEmits<{ save: [spec: CahierFigureSpec]; retry: [] }>()

const prereglageId = ref<string | null>(null)
const level = ref<FigureLevel>('commune')
const cellules = ref<Partial<Record<FigureEncoding, FigureCell | null>>>({})
const messageNiveau = ref<string | null>(null)

const prereglage = computed<FigurePrereglage | null>(() =>
  prereglageId.value
    ? props.prereglages.find((entree) => entree.id === prereglageId.value) ?? null
    : null)

function celluleValide(cell: FigureCell | null | undefined): boolean {
  if (!cell) return false
  const resource = props.discovery.find((candidate) => candidate.resource_id === cell.resource)
  return resource ? niveauAutorise(resource, level.value) : false
}

const pret = computed(() => prereglage.value !== null &&
  prereglage.value.encodings.every((encoding) => celluleValide(cellules.value[encoding])))

watch(level, () => {
  let retiree = false
  for (const encoding of prereglage.value?.encodings ?? []) {
    const cell = cellules.value[encoding]
    if (cell && !celluleValide(cell)) {
      cellules.value = { ...cellules.value, [encoding]: null }
      retiree = true
    }
  }
  messageNiveau.value = retiree ? FIGURE_CELLULE_INVALIDE_NIVEAU_TEXT : null
})

function choisir(prereglageChoisi: FigurePrereglage): void {
  prereglageId.value = prereglageChoisi.id
  cellules.value = {}
  messageNiveau.value = null
}

function retour(): void {
  prereglageId.value = null
  cellules.value = {}
  messageNiveau.value = null
}

function ajouter(): void {
  if (!prereglage.value || !pret.value) return
  emit('save', {
    prereglage: prereglage.value.id,
    mark: prereglage.value.mark,
    rows: { kind: 'level', level: level.value },
    encodings: Object.fromEntries(prereglage.value.encodings.map((encoding) => [
      encoding, cellules.value[encoding]!,
    ])),
    display: displayedByDefault(),
    texts: {},
  })
}
</script>

<template>
  <div class="constructeur-figure">
    <p v-if="props.loading" class="constructeur-figure__etat" role="status">
      {{ FIGURE_CHARGEMENT_TEXT }}
    </p>
    <div v-else-if="props.error" class="constructeur-figure__etat" role="alert">
      <p>{{ props.error }}</p>
      <button type="button" class="constructeur-figure__retry" @click="emit('retry')">
        {{ FIGURE_RETENTER_LABEL }}
      </button>
    </div>

    <template v-else-if="!prereglage">
      <h3 class="constructeur-figure__titre">{{ FIGURE_PREREGLAGES_LABEL }}</h3>
      <ul class="constructeur-figure__prereglages">
        <li v-for="entree in props.prereglages" :key="entree.id">
          <button type="button" class="prereglage" @click="choisir(entree)">
            <span class="prereglage__label">{{ entree.label }}</span>
            <span class="prereglage__description">{{ entree.description }}</span>
            <span class="prereglage__ouvrir">{{ FIGURE_OUVRIR_GRAMMAIRE_LABEL }}</span>
          </button>
        </li>
      </ul>
    </template>

    <template v-else>
      <header class="constructeur-figure__entete">
        <div>
          <p class="constructeur-figure__kicker">{{ FIGURE_PREREGLAGES_LABEL }}</p>
          <h3 class="constructeur-figure__titre">{{ prereglage.label }}</h3>
        </div>
        <button type="button" class="constructeur-figure__retour" @click="retour">
          {{ FIGURE_RETOUR_PREREGLAGES_LABEL }}
        </button>
      </header>

      <section class="constructeur-figure__grammaire" :aria-label="FIGURE_GRAMMAIRE_LABEL">
        <h4 class="constructeur-figure__sous-titre">{{ FIGURE_GRAMMAIRE_LABEL }}</h4>
        <p class="constructeur-figure__marque">
          {{ FIGURE_MARQUE_LABEL }} : <strong>{{ FIGURE_MARQUES_LABELS[prereglage.mark] }}</strong>
        </p>

        <label class="constructeur-figure__niveau">
          <span>{{ FIGURE_NIVEAU_LABEL }}</span>
          <select v-model="level">
            <option v-for="niveau in FIGURE_LEVELS" :key="niveau" :value="niveau">
              {{ NOMS_TYPES[niveau] }}
            </option>
          </select>
        </label>

        <p v-if="messageNiveau" class="constructeur-figure__message">{{ messageNiveau }}</p>

        <div class="constructeur-figure__encodages">
          <CelluleSearch
            v-for="encoding in prereglage.encodings"
            :key="encoding"
            :model-value="cellules[encoding] ?? null"
            :uid="`figure-${encoding}`"
            :discovery="props.discovery"
            :level="level"
            :label="FIGURE_ENCODING_LABELS[encoding]"
            @update:model-value="cellules[encoding] = $event"
          />
        </div>
      </section>

      <footer class="constructeur-figure__pied">
        <button type="button" class="constructeur-figure__ajouter" :disabled="!pret" @click="ajouter">
          {{ FIGURE_AJOUTER_LA_FIGURE_LABEL }}
        </button>
      </footer>
    </template>
  </div>
</template>

<style scoped>
.constructeur-figure { display: grid; gap: var(--space-4); min-width: 0; }
.constructeur-figure__etat { margin: 0; color: var(--cahier-default); font: var(--type-figure-legend); }
.constructeur-figure__etat p { margin: 0 0 var(--space-2); }
.constructeur-figure__retry { justify-self: start; padding: 0; border: 0; background: transparent; color: var(--red); font: 500 0.875rem/1.4 var(--font-body); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.constructeur-figure__titre { margin: 0; font: var(--text-h3); letter-spacing: var(--text-h3-tracking); }
.constructeur-figure__kicker { margin: 0 0 2px; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.constructeur-figure__prereglages { display: grid; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
.prereglage {
  display: grid;
  gap: 2px;
  width: 100%;
  padding: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent);
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.prereglage:hover, .prereglage:focus-visible { background: color-mix(in srgb, var(--ink) 5%, transparent); outline: 2px solid var(--red); outline-offset: 2px; }
.prereglage__label { font: 600 1rem/1.3 var(--font-body); }
.prereglage__description { color: var(--cahier-default); font: var(--type-figure-legend); }
.prereglage__ouvrir { color: var(--red); font: 500 0.875rem/1.4 var(--font-body); }
.constructeur-figure__entete { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: var(--space-2); }
.constructeur-figure__retour { padding: 0; border: 0; background: transparent; color: var(--red); font: 500 0.875rem/1.4 var(--font-body); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.constructeur-figure__grammaire { display: grid; gap: var(--space-3); padding-top: var(--space-2); border-top: 1px solid var(--red-soft); }
.constructeur-figure__sous-titre { margin: 0; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.constructeur-figure__marque { margin: 0; font: var(--type-figure-legend); }
.constructeur-figure__niveau { display: grid; gap: 2px; justify-items: start; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.constructeur-figure__niveau select { min-height: 2.25rem; padding: 0.3rem 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); border-radius: 0; background: transparent; color: var(--cahier-default); font: 500 0.9375rem/1.3 var(--font-body); }
.constructeur-figure__encodages { display: grid; gap: var(--space-3); grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
.constructeur-figure__message { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.constructeur-figure__pied { display: flex; justify-content: flex-end; padding-top: var(--space-2); border-top: 1px solid var(--red-soft); }
.constructeur-figure__ajouter { min-height: 2.5rem; padding: 0.4rem 0.9rem; border: 1px solid var(--red); border-radius: 0; background: transparent; color: var(--red); font: 600 0.9375rem/1.3 var(--font-body); cursor: pointer; }
.constructeur-figure__ajouter:hover:not(:disabled) { background: var(--red); color: var(--paper); }
.constructeur-figure__ajouter:disabled { opacity: 0.45; cursor: not-allowed; }
@media (max-width: 720px) {
  .constructeur-figure__encodages { grid-template-columns: minmax(0, 1fr); }
}
</style>
