<script setup lang="ts">
import { computed } from 'vue'

import PresetsCouleur from '@/atelier/PresetsCouleur.vue'
import EchelleCouleurBar from '@/cahier/figure/EchelleCouleurBar.vue'
import {
  PRESETS_ECHELLES,
  PRESETS_PALETTES_CATEGORIELLES,
} from '@/cahier/figure/echellesCouleur'
import { teintesActuelles, type ProtoState } from './presentationProtoState'

const props = defineProps<{
  state: ProtoState
  /** Réglage seul (détail d'une ligne) ; sans champ, les trois. */
  field?: 'mark' | 'scale' | 'categories'
}>()

const echellesDuType = computed(() =>
  PRESETS_ECHELLES.filter((preset) => preset.kind === props.state.scaleKind))

const teintes = computed(() => teintesActuelles(props.state))

const montreMarque = computed(() => !props.field || props.field === 'mark')
const montreTeintes = computed(() => !props.field || props.field === 'scale')
const montreCategories = computed(() => !props.field || props.field === 'categories')

function choisirType(kind: 'sequentielle' | 'divergente'): void {
  if (props.state.scaleKind === kind) return
  props.state.scaleKind = kind
  const first = PRESETS_ECHELLES.find((preset) => preset.kind === kind)
  if (first) props.state.scalePresetId = first.id
}

function choisirEchelle(id: string, kind: 'sequentielle' | 'divergente'): void {
  props.state.scalePresetId = id
  props.state.scaleKind = kind
}

function choisirPalette(id: string): void {
  const palette = PRESETS_PALETTES_CATEGORIELLES.find((preset) => preset.id === id)
  if (!palette) return
  props.state.categoryPaletteId = id
  props.state.categoryColors = props.state.categories.map(
    (_, index) => palette.colors[index % palette.colors.length]!,
  )
}

function changerCouleurCategorie(index: number, event: Event): void {
  props.state.categoryColors[index] = (event.target as HTMLInputElement).value
  props.state.categoryPaletteId = ''
}
</script>

<template>
  <div class="pp-colors">
    <div v-if="montreMarque" class="pp-field">
      <span v-if="!props.field" class="pp-label">Couleur de marque</span>
      <div class="pp-mark-color">
        <span class="pp-swatch" :style="{ background: props.state.markColor }" aria-hidden="true"></span>
        <PresetsCouleur :selection="props.state.markColor" @choisir="(hex) => (props.state.markColor = hex)" />
      </div>
    </div>

    <div v-if="montreTeintes" class="pp-field">
      <span v-if="!props.field" class="pp-label">Teintes</span>
      <div class="pp-seg" role="group" aria-label="Type d’échelle de teintes">
        <button
          type="button"
          class="pp-seg__btn"
          :aria-pressed="props.state.scaleKind === 'sequentielle'"
          @click="choisirType('sequentielle')"
        >Séquentielle</button>
        <button
          type="button"
          class="pp-seg__btn"
          :aria-pressed="props.state.scaleKind === 'divergente'"
          @click="choisirType('divergente')"
        >Divergente</button>
      </div>
      <div class="pp-scale-preview">
        <EchelleCouleurBar :colors="teintes" compact />
      </div>
      <div class="pp-presets" role="group" aria-label="Préréglages des teintes">
        <button
          v-for="preset in echellesDuType"
          :key="preset.id"
          type="button"
          class="pp-preset"
          :title="preset.label"
          :aria-label="preset.label"
          :aria-pressed="props.state.scalePresetId === preset.id"
          @click="choisirEchelle(preset.id, preset.kind)"
        >
          <EchelleCouleurBar :colors="preset.colors" compact />
        </button>
      </div>
    </div>

    <div v-if="montreCategories" class="pp-field">
      <span v-if="!props.field" class="pp-label">Couleurs de catégorie</span>
      <div class="pp-presets pp-presets--palettes" role="group" aria-label="Palettes des catégories">
        <button
          v-for="palette in PRESETS_PALETTES_CATEGORIELLES"
          :key="palette.id"
          type="button"
          class="pp-preset"
          :title="palette.label"
          :aria-label="palette.label"
          :aria-pressed="props.state.categoryPaletteId === palette.id"
          @click="choisirPalette(palette.id)"
        >
          <EchelleCouleurBar :colors="palette.colors" compact />
        </button>
      </div>
      <ul class="pp-cat-colors">
        <li v-for="(cat, index) in props.state.categories" :key="cat.id" class="pp-cat-colors__row">
          <input
            class="pp-cat-colors__input"
            type="color"
            :value="props.state.categoryColors[index]"
            :aria-label="`Couleur de la catégorie ${cat.label}`"
            @input="changerCouleurCategorie(index, $event)"
          />
          <span class="pp-cat-colors__name">{{ cat.label }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>
