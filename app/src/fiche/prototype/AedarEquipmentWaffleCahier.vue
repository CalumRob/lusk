<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Bike, BusFront, CarFront, ChevronDown, Footprints } from 'lucide-vue-next'
import type { Component } from 'vue'
import type { AedarEquipmentProfileEvidence } from '@/fiche/content/themeContent'
import { AEDAR_EQUIPMENT_BUCKET_HORIZONS } from '@/fiche/content/aedarEquipmentBuckets'
import { aedarWaffleTitre } from '@/fiche/content/aedarAccessSection'
import type { AedarEquipmentHorizon } from '@/fiche/content/aedarEquipmentBuckets'
import type { AedarEquipmentBucketKey, AedarEquipmentModeKey } from '@/fiche/content/aedarEquipmentBuckets'
import { AEDAR_EQUIPMENT_MODES, aedarEquipmentShareMeasureKey } from '@/fiche/content/aedarEquipmentBuckets'
import type { FigureLegendEntry, CahierFigureTooltipAnchor } from '@/fiche/cahierFigureGrammaire'
import { AEDAR_TIME_MODE_COLORS, AEDAR_TIME_MODE_LABEL_INKS } from './aedarTimeModeColors'
import { waffleGridPosition } from './cahierFigureNativeGeometry'
import { aedarWaffleModeRows, aedarWaffleReading, aedarWaffleShareLabel } from './aedarFigureReadings'
import CahierFigureLegend from './CahierFigureLegend.vue'
import CahierFigureTooltip from './CahierFigureTooltip.vue'
import CahierDialog from './CahierDialog.vue'
import AedarTravelTimeSelector from './AedarTravelTimeSelector.vue'
import CahierActionButton from './CahierActionButton.vue'

const props = defineProps<{
  evidence: AedarEquipmentProfileEvidence
  /**
   * Dialog accessible name. Pass the host section's label so the modal title
   * and the section heading share one source and cannot drift apart.
   * @defaults to evidence.figureTitle
  */
  title?: string
  selectedHorizon?: AedarEquipmentHorizon | null
}>()
const emit = defineEmits<{
  'update:selectedHorizon': [horizon: AedarEquipmentHorizon]
}>()

const localHorizonMinutes = ref<AedarEquipmentHorizon>(props.evidence.initialHorizonMinutes)
const horizonMinutes = computed(() => props.selectedHorizon ?? localHorizonMinutes.value)
const selectedMode = ref<AedarEquipmentBucketKey | 'all'>('all')
const focusedTypequ = ref<string | null>(null)
const followFocusedMode = ref(false)
const dialogOpen = ref(false)
const search = ref('')
const gridElement = ref<HTMLElement | null>(null)
const hoveredType = ref<TileTooltip | null>(null)
const focusedType = ref<TileTooltip | null>(null)
const hoveredAnchor = ref<CahierFigureTooltipAnchor | undefined>(undefined)
const focusedAnchor = ref<CahierFigureTooltipAnchor | undefined>(undefined)
const tooltipType = computed(() => hoveredType.value ?? focusedType.value)
const tooltipAnchor = computed(() => hoveredType.value ? hoveredAnchor.value : focusedAnchor.value)
const tableScroll = ref<HTMLElement | null>(null)
const canScrollTable = ref(false)
let tableResizeObserver: ResizeObserver | null = null
function aDesMesuresPour(horizon: AedarEquipmentHorizon): boolean {
  return props.evidence.facts.some((fact) => AEDAR_EQUIPMENT_MODES.some((mode) =>
    typeof fact.measures[aedarEquipmentShareMeasureKey(horizon, mode.key)] === 'number'))
}
/** Horizon carried by the evidence facts, or null when no share is measured yet. */
const horizonDesFaits = computed<AedarEquipmentHorizon | null>(() => {
  if (aDesMesuresPour(horizonMinutes.value)) return horizonMinutes.value
  for (const horizon of AEDAR_EQUIPMENT_BUCKET_HORIZONS) {
    if (aDesMesuresPour(horizon)) return horizon
  }
  return null
})
const waffle = computed(() => {
  const donneesHorizon = horizonDesFaits.value
  if (donneesHorizon !== null && donneesHorizon !== horizonMinutes.value) {
    return {
      profile: null,
      summary: `Chargement de la répartition pour ${horizonMinutes.value} minutes…`,
    }
  }
  return aedarWaffleReading({
    facts: props.evidence.facts,
    threshold: props.evidence.threshold,
    horizonMinutes: horizonMinutes.value,
  })
})
const profile = computed(() => waffle.value.profile)
const summary = computed(() => waffle.value.summary)
const modeIcons: Readonly<Record<string, Component>> = {
  walk: Footprints,
  transit: BusFront,
  bike: Bike,
  car: CarFront,
}
const bucketPresentation = {
  walk: { iconKey: 'walk', tone: 'foot', color: AEDAR_TIME_MODE_COLORS.walk, ink: AEDAR_TIME_MODE_LABEL_INKS.walk },
  transit: { iconKey: 'transit', tone: 'foot', color: AEDAR_TIME_MODE_COLORS.transit, ink: AEDAR_TIME_MODE_LABEL_INKS.transit },
  bike_lts2: { iconKey: 'bike', tone: 'bike', color: AEDAR_TIME_MODE_COLORS.bike_lts2, ink: AEDAR_TIME_MODE_LABEL_INKS.bike_lts2 },
  bike_lts4: { iconKey: 'bike', tone: 'bike', color: AEDAR_TIME_MODE_COLORS.bike_lts4, ink: AEDAR_TIME_MODE_LABEL_INKS.bike_lts4 },
  car: { iconKey: 'car', tone: 'car', color: AEDAR_TIME_MODE_COLORS.car, ink: AEDAR_TIME_MODE_LABEL_INKS.car },
  inaccessible: { iconKey: null, tone: 'foot', color: 'var(--text-tertiary)', ink: 'var(--editorial-ink)' },
} satisfies Record<AedarEquipmentBucketKey, { iconKey: keyof typeof modeIcons | null; tone: string; color: string; ink: string }>
const bucketColors = Object.fromEntries(Object.entries(bucketPresentation).map(([key, value]) => [key, value.color])) as Record<AedarEquipmentBucketKey, string>
const bucketInks = Object.fromEntries(Object.entries(bucketPresentation).map(([key, value]) => [key, value.ink])) as Record<AedarEquipmentBucketKey, string>
const bucketEntries = computed<FigureLegendEntry[]>(() => (profile.value?.buckets ?? []).map((bucket) => ({
  key: bucket.key,
  label: bucket.label,
  marker: bucket.key === 'inaccessible' ? 'slash' : 'icon',
  tone: bucketPresentation[bucket.key].tone,
  iconKey: bucketPresentation[bucket.key].iconKey ?? undefined,
})))
const bucketCounts = computed(() => Object.fromEntries((profile.value?.buckets ?? []).map((bucket) => [bucket.key, bucket.count])))
const filteredTypes = computed(() => {
  if (profile.value?.status !== 'complete') return []
  const modeBuckets = selectedMode.value === 'all'
    ? profile.value.buckets
    : profile.value.buckets.filter((item) => item.key === selectedMode.value)
  const query = search.value.trim().toLocaleLowerCase('fr-FR')
  return modeBuckets.flatMap((item) => item.types.map((type) => ({ ...type, bucket: item.key, bucketLabel: item.label })))
    .filter((type) => !query
      || type.label.toLocaleLowerCase('fr-FR').includes(query)
      || type.typequ.toLocaleLowerCase('fr-FR').includes(query))
})
const shareModes = aedarWaffleModeRows()
const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 })

function updateTableScrollAffordance() {
  const element = tableScroll.value
  canScrollTable.value = Boolean(element && element.scrollHeight > element.clientHeight + 2 && element.scrollTop + element.clientHeight < element.scrollHeight - 2)
}

onMounted(() => {
  if (tableScroll.value && typeof ResizeObserver !== 'undefined') {
    tableResizeObserver = new ResizeObserver(updateTableScrollAffordance)
    tableResizeObserver.observe(tableScroll.value)
  }
  updateTableScrollAffordance()
})

onBeforeUnmount(() => tableResizeObserver?.disconnect())

watch([filteredTypes, dialogOpen], async () => {
  await nextTick()
  updateTableScrollAffordance()
}, { flush: 'post' })

function shareFor(typequ: string, mode: AedarEquipmentModeKey): string {
  return aedarWaffleShareLabel(props.evidence.facts, horizonMinutes.value, typequ, mode)
}

function setHorizonMinutes(horizon: AedarEquipmentHorizon): void {
  localHorizonMinutes.value = horizon
  emit('update:selectedHorizon', horizon)
}

function openBucket(key: string) {
  if (!AEDAR_EQUIPMENT_BUCKET_HORIZONS.includes(horizonMinutes.value)) return
  selectedMode.value = key as AedarEquipmentBucketKey
  focusedTypequ.value = null
  followFocusedMode.value = false
  search.value = ''
  dialogOpen.value = true
}

function openEquipment(typequ: string, key: AedarEquipmentBucketKey) {
  selectedMode.value = key
  focusedTypequ.value = typequ
  followFocusedMode.value = true
  search.value = ''
  dialogOpen.value = true
}

type TileTooltip = { label: string; typequ: string; bucketLabel: string }

function tileAnchor(event: Event): CahierFigureTooltipAnchor | undefined {
  const target = event.currentTarget
  const grid = gridElement.value
  if (!(target instanceof HTMLElement) || !grid) return undefined
  const tile = target.getBoundingClientRect()
  const bounds = grid.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return { x: '50%', y: '2%' }
  const x = ((tile.left + tile.width / 2 - bounds.left) / bounds.width) * 100
  const y = ((tile.top - bounds.top) / bounds.height) * 100
  return {
    x: `${Math.min(88, Math.max(12, x))}%`,
    y: `${Math.min(92, Math.max(2, y))}%`,
  }
}

function showHoveredTileTooltip(type: TileTooltip, event: Event): void {
  hoveredType.value = { label: type.label, typequ: type.typequ, bucketLabel: type.bucketLabel }
  hoveredAnchor.value = tileAnchor(event)
}

function hideHoveredTileTooltip(): void {
  hoveredType.value = null
  hoveredAnchor.value = undefined
}

function showFocusedTileTooltip(type: TileTooltip, event: Event): void {
  focusedType.value = { label: type.label, typequ: type.typequ, bucketLabel: type.bucketLabel }
  focusedAnchor.value = tileAnchor(event)
}

function hideFocusedTileTooltip(): void {
  focusedType.value = null
  focusedAnchor.value = undefined
}

function openExplorer() {
  selectedMode.value = 'all'
  focusedTypequ.value = null
  followFocusedMode.value = false
  search.value = ''
  dialogOpen.value = true
}

function selectMode(mode: AedarEquipmentBucketKey | 'all') {
  selectedMode.value = mode
  followFocusedMode.value = false
}

function closeDialog() {
  dialogOpen.value = false
}

watch(horizonMinutes, (horizon) => {
  if (!dialogOpen.value || !followFocusedMode.value || !focusedTypequ.value || profile.value?.status !== 'complete') return
  const mode = profile.value.buckets.find((item) => item.types.some((type) => type.typequ === focusedTypequ.value))
  if (mode) selectedMode.value = mode.key
  void horizon
})
</script>

<template>
  <figure class="aedar-waffle aedar-waffle--centered">
    <figcaption class="cahier-figure-title cahier-baseline-anchor">{{ evidence.figureTitle }}</figcaption>

    <div class="aedar-waffle-controls">
      <AedarTravelTimeSelector
        class="aedar-waffle-horizon"
        :model-value="horizonMinutes"
        label="Temps de trajet"
        @update:model-value="setHorizonMinutes"
      />
    </div>

    <p v-if="profile?.status !== 'complete'" class="aedar-waffle-state" role="status">{{ summary }}</p>
    <template v-else>
      <div ref="gridElement" class="aedar-waffle-grid aedar-waffle-grid--five-rows" role="group" :aria-label="summary">
        <button
          v-for="(type, index) in profile.buckets.flatMap((item) => item.types.map((entry) => ({ ...entry, bucket: item.key, bucketLabel: item.label })))"
          :key="type.typequ"
          class="aedar-waffle-tile"
          :data-bucket="type.bucket"
          :data-typequ="type.typequ"
          :data-waffle-row="waffleGridPosition(index).row"
          :data-waffle-column="waffleGridPosition(index).column"
          :style="{ order: index, '--aedar-bucket-color': bucketColors[type.bucket] }"
          :aria-label="`${type.label}, ${type.typequ}, ${type.bucketLabel}. Afficher le détail.`"
          type="button"
          @mouseenter="showHoveredTileTooltip(type, $event)"
          @mouseleave="hideHoveredTileTooltip"
          @focus="showFocusedTileTooltip(type, $event)"
          @blur="hideFocusedTileTooltip"
          @click="openEquipment(type.typequ, type.bucket)"
        />
        <CahierFigureTooltip
          v-if="tooltipType"
          class="aedar-waffle-tile-tooltip cahier-figure-tooltip--chart"
          :title="`${tooltipType.label} (${tooltipType.typequ})`"
          :subtitle="tooltipType.bucketLabel"
          :rows="[]"
          :anchor="tooltipAnchor"
        />
      </div>
      <CahierFigureLegend
        class="aedar-waffle-legend--centered"
        :entries="bucketEntries"
        :icons="modeIcons"
        :action-keys="bucketEntries.map((entry) => entry.key)"
        :counts="bucketCounts"
        :mark-colors="bucketColors"
        :chip-fills="bucketColors"
        :chip-inks="bucketInks"
        label="Types par premier mode d’accès — ouvrir le détail d’une catégorie"
        @activate="openBucket"
      />
      <CahierActionButton class="aedar-waffle-explore" @click="openExplorer">Parcourir les équipements</CahierActionButton>
    </template>

    <CahierDialog
      v-if="profile?.status === 'complete'"
      v-memo="[profile?.status === 'complete', dialogOpen ? filteredTypes : null, dialogOpen ? selectedMode : null, dialogOpen ? search : null, dialogOpen ? horizonMinutes : null, dialogOpen ? canScrollTable : null]"
      :open="dialogOpen"
      :title="title ?? aedarWaffleTitre(horizonMinutes)"
      labelled-by="aedar-waffle-dialog-title"
      @close="closeDialog"
    >
        <template #toolbar>
          <AedarTravelTimeSelector
            class="aedar-waffle-dialog-horizon"
            :model-value="horizonMinutes"
            label="Temps de trajet dans l’exploration"
            @update:model-value="setHorizonMinutes"
          />
          <label class="aedar-waffle-search aedar-waffle-field">
            <span class="aedar-waffle-field-label type-figure-label">Rechercher un équipement</span>
            <input v-model="search" type="search" aria-label="Nom ou code BPE" placeholder="Nom ou code BPE" autofocus />
          </label>
        </template>
        <div class="aedar-waffle-mode-filter" role="group" aria-label="Filtrer par mode d’accès">
          <button type="button" data-mode="all" :aria-pressed="selectedMode === 'all'" @click="selectMode('all')">
            Tous les modes
          </button>
          <button
            v-for="item in profile.buckets"
            :key="item.key"
            type="button"
            :data-mode="item.key"
            :aria-pressed="selectedMode === item.key"
            :style="{ '--mode-color': bucketColors[item.key] }"
            @click="selectMode(item.key)"
          >
            <component :is="modeIcons[bucketPresentation[item.key].iconKey!]" v-if="bucketPresentation[item.key].iconKey" :size="16" aria-hidden="true" />
            <span v-else aria-hidden="true">∅</span>
            {{ item.label }} <span class="aedar-waffle-mode-count">{{ item.count }}</span>
          </button>
        </div>
        <p class="aedar-waffle-table-explanation">{{ aedarWaffleTitre(horizonMinutes) }} Les catégories d’équipements BPE sont classées selon le mode le plus lent qui permet à au moins {{ percent.format(evidence.threshold) }} des adresses d’y accéder.</p>
        <div class="aedar-waffle-table-frame">
          <div ref="tableScroll" class="aedar-waffle-table-scroll" @scroll="updateTableScrollAffordance">
          <table class="aedar-waffle-share-table">
            <thead>
              <tr>
                <th scope="col">Type d’équipement</th>
                <th v-for="mode in shareModes" :key="mode.key" scope="col">{{ mode.label }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="type in filteredTypes" :key="type.typequ" class="aedar-waffle-dialog-row" :class="{ 'is-highlighted': type.typequ === focusedTypequ }" :style="{ '--mode-color': bucketColors[type.bucket] }" :data-typequ="type.typequ" :aria-current="type.typequ === focusedTypequ ? 'true' : undefined">
                <th scope="row"><span>{{ type.label }}</span><code>{{ type.typequ }}</code></th>
                <td
                  v-for="mode in shareModes"
                  :key="mode.key"
                  :data-mode="mode.key"
                  :class="{ 'is-classifying-bucket': type.bucket === mode.key }"
                >{{ shareFor(type.typequ, mode.key) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="filteredTypes.length === 0" class="aedar-waffle-empty">Aucun type ne correspond à cette recherche.</p>
          </div>
          <div v-if="canScrollTable" class="aedar-waffle-scroll-cue" aria-hidden="true"><ChevronDown :size="20" :stroke-width="2.5" /></div>
        </div>
    </CahierDialog>
  </figure>
</template>

<style scoped>
.aedar-waffle {
  display: grid;
  justify-items: center;
  gap: var(--space-4);
  width: 100%;
  margin: 0;
  text-align: center;
  font-family: var(--font-body);
}
.aedar-waffle > .cahier-figure-title { width: 100%; margin: 0; text-align: center; }
.aedar-waffle-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-3) var(--space-5); width: 100%; }
.aedar-waffle-dialog button:focus-visible, .aedar-waffle-dialog input:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.aedar-waffle-grid { position: relative; display: grid; grid-template-rows: repeat(5, minmax(0, 1fr)); grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px; width: min(100%, 1000px); margin-inline: auto; }
.aedar-waffle-tile { display: block; aspect-ratio: 1; min-width: 0; padding: 0; border: 0; border-radius: 2px; background: var(--aedar-bucket-color); cursor: pointer; }
.aedar-waffle-tile:hover { filter: brightness(0.88); }
.aedar-waffle-tile:focus-visible { position: relative; z-index: 1; outline: 2px solid var(--text-primary); outline-offset: 1px; }
.aedar-waffle-tile-tooltip { width: min(220px, calc(100% - 24px)); pointer-events: none; text-align: left; }
.aedar-waffle :deep(.aedar-waffle-legend--centered) { justify-content: center; width: 100%; margin: 0; }
.aedar-waffle :deep(.cahier-figure-legend-action) { min-height: 36px; }
.aedar-waffle-state { max-width: 72ch; margin: 0; color: var(--text-secondary); font: var(--type-figure-label); line-height: 1.5; }
/* Shared control primitive: a field is one label plus one control, so the
 * dialog's travel-time selector and search box read as the same object. */
.aedar-waffle-field { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.aedar-waffle-field-label { flex: 0 0 auto; color: var(--cahier-default); white-space: nowrap; }
.aedar-waffle-field-control { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.aedar-waffle-field-control button,
.aedar-waffle-field input { display: inline-flex; align-items: center; gap: var(--space-2); min-height: 36px; padding: var(--space-1) var(--space-2); border: 1px solid color-mix(in oklab, var(--cahier-default) 22%, transparent); border-radius: 0; background: transparent; color: var(--cahier-default); font: var(--type-figure-label); }
.aedar-waffle-field-control button { cursor: pointer; }
.aedar-waffle-field input { min-width: 0; flex: 1 1 auto; font: var(--text-body-sm); letter-spacing: normal; }
.aedar-waffle-search { flex: 1 1 260px; min-width: 0; }
.aedar-waffle-field-control button[aria-pressed='true'] { border-color: var(--brand-500); color: var(--brand-600); background: color-mix(in oklab, var(--brand-200) 24%, transparent); }
.aedar-waffle-field-control button:focus-visible, .aedar-waffle-field input:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.aedar-waffle-mode-filter { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.aedar-waffle-mode-filter button { display: inline-flex; align-items: center; gap: var(--space-2); min-height: 36px; padding: var(--space-1) var(--space-2); border: 1px solid color-mix(in oklab, var(--cahier-default) 22%, transparent); border-radius: 0; background: transparent; color: var(--cahier-default); font: var(--type-figure-label); cursor: pointer; }
.aedar-waffle-mode-filter button[aria-pressed='true'] { border-color: var(--mode-color, var(--brand-500)); color: var(--mode-color, var(--brand-500)); background: color-mix(in oklab, var(--mode-color, var(--brand-500)) 10%, transparent); }
.aedar-waffle-mode-filter button:focus-visible { outline: 2px solid var(--red, var(--accent-primary)); outline-offset: 2px; }
.aedar-waffle-mode-count { font-variant-numeric: tabular-nums; }
.aedar-waffle-table-explanation { width: 100%; margin: 0; color: var(--cahier-default); font: var(--text-body-sm); }
.aedar-waffle-table-frame { position: relative; min-width: 0; }
.aedar-waffle-table-scroll { max-height: min(36dvh, 324px); min-height: 0; overflow: auto; border: 1px solid color-mix(in oklab, var(--cahier-default) 24%, transparent); border-radius: 0; }
.aedar-waffle-scroll-cue { position: absolute; right: 0; bottom: 1px; left: 0; display: grid; height: 34px; place-items: end center; padding-bottom: 3px; background: linear-gradient(to bottom, transparent, color-mix(in oklab, var(--paper, #f1f2ec) 94%, white)); color: var(--brand-600); pointer-events: none; }
.aedar-waffle-share-table { width: 100%; border-collapse: collapse; font: var(--type-figure-label); text-align: left; }
.aedar-waffle-share-table th, .aedar-waffle-share-table td { padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--border-subtle); }
.aedar-waffle-share-table thead { position: sticky; z-index: 1; top: 0; background: var(--paper, #f1f2ec); color: var(--cahier-default); }
.aedar-waffle-share-table thead th { min-width: 100px; font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.aedar-waffle-share-table tbody th { min-width: 220px; color: var(--text-primary); font-weight: 500; }
.aedar-waffle-share-table tbody th span { display: block; }
.aedar-waffle-share-table code { color: var(--text-secondary); font-family: var(--font-metadata); font-size: 0.85em; }
.aedar-waffle-share-table td { color: var(--text-primary); font-family: var(--font-figure-value); font-variant-numeric: tabular-nums; white-space: nowrap; }
.aedar-waffle-share-table td.is-classifying-bucket { color: var(--mode-color); font-weight: 700; }
.aedar-waffle-share-table tbody tr.is-highlighted { outline: 2px solid var(--mode-color); outline-offset: -2px; background: color-mix(in oklab, var(--mode-color) 18%, var(--paper, #f1f2ec)); }
.aedar-waffle-share-table tbody tr.is-highlighted th::before { content: '→ '; color: var(--mode-color); }
.aedar-waffle-share-table tbody tr:last-child th, .aedar-waffle-share-table tbody tr:last-child td { border-bottom: 0; }
.aedar-waffle-empty { margin: 0; padding: var(--space-4); color: var(--text-secondary); text-align: center; }
@media (max-width: 760px) {
  .aedar-waffle-grid {
    grid-template-columns: repeat(11, 14px);
    grid-template-rows: none;
    grid-auto-flow: row;
    grid-auto-columns: auto;
    grid-auto-rows: 14px;
    gap: 2px;
    width: fit-content;
    max-width: 100%;
    margin-inline: auto;
  }
  .aedar-waffle-tile {
    box-sizing: border-box;
    display: block;
    width: 14px;
    height: 14px;
    min-width: 14px;
    min-height: 14px;
    border-radius: 2px;
    background: var(--aedar-bucket-color);
  }
  .aedar-waffle-dialog-horizon { order: 1; flex: 1 1 auto; min-width: 0; }
  .aedar-waffle-search { order: 3; flex-basis: 100%; }
  .aedar-waffle-field-control { justify-content: center; }
}
@media (max-width: 520px) { .aedar-waffle-share-table thead th, .aedar-waffle-share-table th, .aedar-waffle-share-table td { padding-inline: var(--space-2); } .aedar-waffle-table-scroll { max-height: 36dvh; } }
</style>
