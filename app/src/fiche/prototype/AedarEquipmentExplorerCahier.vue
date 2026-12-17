<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { chargerDetailExplorateurV2 } from '@/fiche/mobilite/aedarMobiliteV2'
import type { AedarFact, AedarComparisonEvidence } from '@/fiche/content/aedarV2Contract'
import { AEDAR_EQUIPMENT_BUCKET_HORIZONS } from '@/fiche/content/aedarEquipmentBuckets'
import type { AedarEquipmentHorizon } from '@/fiche/content/aedarEquipmentBuckets'
import { AEDAR_DEFAULT_VISIBLE_RAMP_MODES, AEDAR_EXPLORER_DETAIL_MEASURE_KEYS, AEDAR_RAMP_MODE_LABELS, AEDAR_RAMP_MODES, toggleAedarRampModeSelection } from '@/fiche/content/aedarTimeRampFacts'
import { AEDAR_EXPLORER_COMPARISON_UNAVAILABLE_TEXT } from '@/fiche/content/themeContent'
import type { AedarRampMode } from '@/fiche/content/themeContent'
import type { AedarEquipmentExplorerEvidence } from '@/fiche/content/themeContent'
import type { FigureLegendEntry } from '@/fiche/cahierFigureGrammaire'
import {
  aedarExplorerServedReference,
  aedarExplorerVolumeRamp,
} from './aedarFigureReadings'
import { AEDAR_TIME_MODE_COLORS } from './aedarTimeModeColors'
import CahierDialog from './CahierDialog.vue'
import CahierEvidenceSource from './CahierEvidenceSource.vue'
import CahierFigureLegend from './CahierFigureLegend.vue'
import CahierProse from './CahierProse.vue'
import AedarTravelTimeSelector from './AedarTravelTimeSelector.vue'
import AccessRampFigureCahier from './AccessRampFigureCahier.vue'
import AedarEquipmentQuantileFigureCahier from './AedarEquipmentQuantileFigureCahier.vue'
import CahierActionButton from './CahierActionButton.vue'
import { useCahierExportPublication } from './cahierExportVenue'
import { useCahierNativeRender } from './cahierNativeRenderContext'
import { clientsLegacyAedar } from './aedarLegacyClients'

const props = withDefaults(defineProps<{
  evidence: AedarEquipmentExplorerEvidence
  selectedModes?: readonly AedarRampMode[]
  selectedHorizon?: AedarEquipmentHorizon | null
  comparisonVisible?: boolean
  comparisonLayerSupported?: boolean
  /**
   * #1002 — the reader is on the AEDAR (page-1) chapter. Its cell comparisons and
   * detail values are page-1 evidence: nothing starts while the chapter is not
   * the requested one, and returning resumes only what is genuinely missing.
   */
  chapterActive?: boolean
}>(), { chapterActive: true, comparisonLayerSupported: true })
const emit = defineEmits<{
  'update:selectedModes': [modes: readonly AedarRampMode[]]
  'update:selectedHorizon': [horizon: AedarEquipmentHorizon]
  'update:comparisonVisible': [visible: boolean]
}>()

const HORIZONS = AEDAR_EQUIPMENT_BUCKET_HORIZONS

const nativeRender = useCahierNativeRender()
const v2Meta = computed(() => props.evidence.v2Aedar ?? null)
const selectedTypequ = ref(nativeRender?.typequ ?? props.evidence.initialTypequ)
const selectedDetail = ref<AedarFact | null>(null)
const detailStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('loading')
const detailRetry = ref(0)
const retryDetail = () => { detailRetry.value += 1 }
const comparisonRetry = ref(0)
const retryComparison = () => { comparisonRetry.value += 1 }
let detailRequest = 0
const selectedBaseFact = computed(() => props.evidence.facts.find((fact) => fact.typequ === selectedTypequ.value) ?? null)
const detailComparison = ref<AedarComparisonEvidence | null>(null)
const referenceDetail = ref<AedarFact | null>(null)
const comparisonStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const comparisonError = ref('')
const comparisonIdentity = computed(() => JSON.stringify([selectedTypequ.value, props.evidence.contentVersion,
  props.evidence.referenceContentVersion, props.evidence.comparisonRequest, props.evidence.reference?.territory]))
let comparisonIdentitySeen: string | null = null
let comparisonRetrySeen = 0
watch([comparisonIdentity, comparisonRetry, () => props.chapterActive !== false, () => props.comparisonLayerSupported], async (_value, _old, cleanup) => {
  if (v2Meta.value) return
  const request = props.evidence.comparisonRequest
  const reference = props.evidence.reference
  const fact = selectedBaseFact.value
  // Another equipment/territory/publication is another demand: release the
  // previous evidence. A chapter visit alone keeps it.
  if (comparisonIdentity.value !== comparisonIdentitySeen) {
    comparisonIdentitySeen = comparisonIdentity.value
    detailComparison.value = null
    referenceDetail.value = null
    comparisonStatus.value = 'idle'
    comparisonError.value = ''
  }
  if (!props.comparisonLayerSupported || !fact || (!request && !reference)) return
  // #1002 — the reader is not on the AEDAR chapter: no cell comparison starts
  // (a running one keeps settling into the shared cache), and the settled
  // evidence stays for the return.
  if (props.chapterActive === false) return
  const fresh = comparisonRetry.value !== comparisonRetrySeen
  comparisonRetrySeen = comparisonRetry.value
  let cancelled = false
  const abort = new AbortController()
  cleanup(() => { cancelled = true; abort.abort() })
  comparisonStatus.value = 'loading'
    const measures = [...AEDAR_EXPLORER_DETAIL_MEASURE_KEYS, ...HORIZONS.flatMap((horizon) =>
      AEDAR_RAMP_MODES.map((mode) => `count_${horizon}_${mode}_mean`))]
    if (request) {
      const clients = clientsLegacyAedar()
      if (!clients) { if (!cancelled) comparisonStatus.value = 'idle'; return }
      try {
        const result = await clients.fetchAedarComparison(fact.territory_type, fact.territory_id, { ...request,
          typequ: [selectedTypequ.value], measures, expectedContentVersion: props.evidence.contentVersion,
          expectedReferenceContentVersion: props.evidence.referenceContentVersion, signal: abort.signal, fresh })
        if (cancelled) return
        if (result.status === 'deferred') { comparisonStatus.value = 'idle'; return }
        comparisonStatus.value = result.status === 'ready' ? 'ready' : 'error'
        if (result.status === 'ready') detailComparison.value = result.evidence
        else comparisonError.value = AEDAR_EXPLORER_COMPARISON_UNAVAILABLE_TEXT
      } catch {
        if (cancelled) return
        comparisonStatus.value = 'error'
        comparisonError.value = AEDAR_EXPLORER_COMPARISON_UNAVAILABLE_TEXT
      }
  } else if (reference) {
    const clients = clientsLegacyAedar()
    if (!clients) { if (!cancelled) comparisonStatus.value = 'idle'; return }
    const result = await clients.fetchAedarAggregates(reference.territory.type as AedarFact['territory_type'], reference.territory.id, {
      typequ: [selectedTypequ.value], measures: [...AEDAR_EXPLORER_DETAIL_MEASURE_KEYS, ...HORIZONS.flatMap((horizon) =>
        AEDAR_RAMP_MODES.map((mode) => `count_${horizon}_${mode}_mean`))], expectedContentVersion: props.evidence.contentVersion,
      expectedReferenceContentVersion: props.evidence.referenceContentVersion, signal: abort.signal })
    if (cancelled) return
    comparisonStatus.value = result.status === 'ready' ? 'ready' : 'error'
    if (result.status === 'ready') {
      referenceDetail.value = result.facts.find((candidate) => candidate.typequ === selectedTypequ.value) ?? null
    }
    else comparisonError.value = AEDAR_EXPLORER_COMPARISON_UNAVAILABLE_TEXT
  }
}, { immediate: true })
const activeComparison = computed(() => detailComparison.value ?? props.evidence.comparison ?? null)
const comparisonLabel = computed(() => v2Meta.value
  ? v2Meta.value.comparisonLabel
  : (props.evidence.comparisonRequest?.label
    ?? (props.evidence.reference ? `Moyenne de ${props.evidence.reference.label}` : null)))
const explorerReading = computed(() => ({
  fact: selectedFact.value,
  baseFact: selectedBaseFact.value,
  comparison: activeComparison.value,
  referenceDetail: referenceDetail.value,
  comparisonRequestPresent: v2Meta.value
    ? (v2Meta.value.group?.length ?? 0) > 0
    : Boolean(props.evidence.comparisonRequest),
  comparisonLabel: comparisonLabel.value,
  comparisonLayerSupported: props.comparisonLayerSupported,
  volumeYAxisTitle: props.evidence.volumeYAxisTitle,
}))


const detailIdentity = computed(() => {
  const fact = selectedBaseFact.value
  return JSON.stringify([fact?.territory_type, fact?.territory_id, selectedTypequ.value,
    props.evidence.contentVersion, props.evidence.referenceContentVersion,
    fact?.source_id, fact?.vintage_id, fact?.source_url, fact?.licence, fact?.attribution,
    fact?.reference_date, fact?.publication_date, fact?.identity])
})
let detailIdentitySeen: string | null = null
watch([selectedTypequ, detailRetry, detailIdentity, () => props.chapterActive !== false],
  async ([typequ, , identityAtStart], _old, onCleanup) => {
  if (v2Meta.value) return
  // Another equipment/territory/publication releases the previous detail; a
  // chapter visit alone keeps it.
  if (detailIdentity.value !== detailIdentitySeen) {
    detailIdentitySeen = detailIdentity.value
    selectedDetail.value = null
    detailStatus.value = 'idle'
  }
  const identity = selectedBaseFact.value
  if (!identity) { detailStatus.value = 'error'; return }
  // #1002 — the reader is not on the AEDAR chapter: this detail read belongs to
  // page 1, so nothing starts here and the settled values stay.
  if (props.chapterActive === false) return
  const request = ++detailRequest
  let invalidated = false
  // #1002 — a running read stops waiting when the chapter or the selection
  // leaves; it never starts its remaining queued batches off-screen.
  const abort = new AbortController()
  onCleanup(() => { invalidated = true; abort.abort() })
  detailStatus.value = 'loading'
  const requestedTerritory = { type: identity.territory_type, id: identity.territory_id }
  const requestedContentVersion = props.evidence.contentVersion
  const requestedReferenceVersion = props.evidence.referenceContentVersion
  const clients = clientsLegacyAedar()
  if (!clients) { detailStatus.value = 'idle'; return }
  const result = await clients.fetchAedarAggregates(requestedTerritory.type, requestedTerritory.id,
    { typequ: [typequ], measures: AEDAR_EXPLORER_DETAIL_MEASURE_KEYS, signal: abort.signal,
      expectedContentVersion: requestedContentVersion, expectedReferenceContentVersion: requestedReferenceVersion })
  if (!invalidated && request === detailRequest && detailIdentity.value === identityAtStart
    && selectedTypequ.value === typequ) {
    if (result.status === 'ready' && result.facts[0]
      && result.facts[0].territory_type === requestedTerritory.type
      && result.facts[0].territory_id === requestedTerritory.id
      && result.contentVersion === requestedContentVersion
      && result.referenceContentVersion === requestedReferenceVersion) {
      selectedDetail.value = result.facts[0]
      detailStatus.value = 'ready'
    }
    else detailStatus.value = 'error'
  }
}, { immediate: true })

/**
 * #1505 — le TYPEQU du Bac à sable sur la couche v2 et la loi : le détail et
 * sa comparaison viennent de `chargerDetailExplorateurV2` (cibles pour un seul
 * territoire, ressource filtrée en entier quand le groupe comparé est actif).
 * Aucun client sémantique v1 n'est appelé dans ce mode.
 */
let v2IdentitySeen: string | null = null
watch([v2Meta, selectedTypequ, detailRetry, comparisonRetry, () => props.chapterActive !== false],
  async ([meta, typequ, , , active], _old, onCleanup) => {
    if (!meta) return
    const identite = JSON.stringify([meta.focal, meta.group, meta.referenceVersion, typequ,
      props.evidence.contentVersion])
    if (v2IdentitySeen !== identite) {
      v2IdentitySeen = identite
      selectedDetail.value = null
      detailComparison.value = null
      referenceDetail.value = null
      detailStatus.value = 'idle'
      comparisonStatus.value = 'idle'
      comparisonError.value = ''
    }
    if (!selectedBaseFact.value) { detailStatus.value = 'error'; return }
    if (active === false) return
    const request = ++detailRequest
    let cancelled = false
    onCleanup(() => { cancelled = true })
    detailStatus.value = 'loading'
    if (meta.group && meta.group.length > 0) comparisonStatus.value = 'loading'
    try {
      const resultat = await chargerDetailExplorateurV2(meta, typequ)
      if (cancelled || request !== detailRequest || selectedTypequ.value !== typequ) return
      selectedDetail.value = resultat.fact
      detailComparison.value = resultat.comparison
      referenceDetail.value = null
      detailStatus.value = 'ready'
      comparisonStatus.value = resultat.comparison ? 'ready' : 'idle'
      comparisonError.value = ''
    } catch (error) {
      if (cancelled || request !== detailRequest) return
      detailStatus.value = 'error'
      comparisonStatus.value = meta.group && meta.group.length > 0 ? 'error' : 'idle'
      comparisonError.value = AEDAR_EXPLORER_COMPARISON_UNAVAILABLE_TEXT
    }
  }, { immediate: true })
const localHorizonMinutes = ref<AedarEquipmentHorizon>(props.evidence.initialHorizonMinutes)
const horizonMinutes = computed(() => props.selectedHorizon ?? localHorizonMinutes.value)
const localSelectedModes = ref<AedarRampMode[]>([...AEDAR_DEFAULT_VISIBLE_RAMP_MODES])
const selectedModes = computed(() => props.selectedModes ?? localSelectedModes.value)
const localComparisonVisible = ref(true)
const comparisonVisible = computed(() => props.comparisonLayerSupported && (props.comparisonVisible ?? localComparisonVisible.value))
const pickerOpen = ref(false)
const search = ref('')

const selectedFact = computed(() => {
  const base = selectedBaseFact.value
  return base && selectedDetail.value?.typequ === base.typequ
    ? { ...base, measures: { ...base.measures, ...selectedDetail.value.measures } } : base
})
const selectedTypeLabel = computed(() => selectedFact.value
  ? `${selectedFact.value.typequ_label} (${selectedFact.value.typequ})`
  : 'Type d’équipement indisponible')
const selectedTypeFigureLabel = computed(() => selectedFact.value?.typequ_label ?? 'Type indisponible')
// #1021 — equipment identity stays with its only consumer; the capture reads
// the effective TYPEQU, its acquired detail and the real comparison evidence.
useCahierExportPublication(() => ({
  owner: 'aedar-equipment-explorer',
  state: {
    typequ: selectedTypequ.value,
    typequLabel: selectedFact.value?.typequ_label ?? null,
    selectedDetail: selectedDetail.value,
    detailStatus: detailStatus.value,
    comparisonStatus: comparisonStatus.value,
    comparisonError: comparisonError.value || null,
    comparison: activeComparison.value,
    referenceDetail: referenceDetail.value,
  },
}), 'equipment')

/** A served reference exists for at least one drawn measure of the given modes. */
function servedReferenceFor(modes: readonly AedarRampMode[]): boolean {
  // The same resolver the volume ramp draws with: coverage and source-clock
  // guards, and the comparisonRequest-vs-direct-reference choice, are reused.
  return aedarExplorerServedReference(explorerReading.value, modes)
}
const referenceAvailable = computed(() => servedReferenceFor(AEDAR_RAMP_MODES))
const visibleReferenceAvailable = computed(() => servedReferenceFor(selectedModes.value))
// #1021 — the explorer publishes whether its drawn reference survives the
// effective selected modes; acquired reference availability stays separate.
useCahierExportPublication(() => ({
  owner: 'aedar-comparison-layer',
  state: {
    toggle: comparisonVisible.value,
    referenceAvailable: referenceAvailable.value,
    visibleReferenceAvailable: visibleReferenceAvailable.value,
    displayed: props.comparisonLayerSupported
      && comparisonVisible.value
      && visibleReferenceAvailable.value,
  },
}), 'comparison')
const modeEntries = computed<FigureLegendEntry[]>(() => [...AEDAR_RAMP_MODES.map((mode) => ({
  key: mode,
  label: AEDAR_RAMP_MODE_LABELS[mode],
  marker: 'line',
} as const)), ...(props.comparisonLayerSupported ? [{ key: 'comparison', label: 'Groupe comparé',
  ariaLabel: `Groupe comparé : ${comparisonLabel.value ?? 'Indisponible'}`, marker: 'dash', tone: 'peer', persistentToggle: true } as const] : [])])
const modeColors = Object.fromEntries(AEDAR_RAMP_MODES.map((mode) => [mode, AEDAR_TIME_MODE_COLORS[mode]]))

const filteredFacts = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('fr-FR')
  if (!query) return props.evidence.facts
  return props.evidence.facts.filter((fact) => fact.typequ.toLocaleLowerCase('fr-FR').includes(query)
    || fact.typequ_label.toLocaleLowerCase('fr-FR').includes(query))
})

const volumeRamp = computed(() => aedarExplorerVolumeRamp(explorerReading.value))

function toggleMode(key: string): void {
  if (key === 'comparison') {
    const next = !comparisonVisible.value
    if (props.comparisonVisible !== undefined) emit('update:comparisonVisible', next)
    else localComparisonVisible.value = next
    return
  }
  const next = toggleAedarRampModeSelection(selectedModes.value, key as AedarRampMode)
  if (props.selectedModes !== undefined) emit('update:selectedModes', next)
  else localSelectedModes.value = next
}

function setHorizonMinutes(horizon: AedarEquipmentHorizon): void {
  localHorizonMinutes.value = horizon
  emit('update:selectedHorizon', horizon)
}

function chooseType(fact: AedarFact): void {
  selectedTypequ.value = fact.typequ
  pickerOpen.value = false
  search.value = ''
}
</script>

<template>
  <div class="aedar-equipment-explorer">
    <CahierProse class="argument-copy aedar-equipment-explorer-introduction" :blocks="evidence.introduction" />
    <CahierEvidenceSource v-for="(source, i) in evidence.sources" :key="i" :source="source" />

    <div class="aedar-equipment-explorer-selection">
      <div class="aedar-equipment-explorer-type-selection">
        <p class="aedar-equipment-explorer-selection-label">Équipement sélectionné</p>
        <p class="aedar-equipment-explorer-selected" role="status" aria-live="polite">
          <strong>{{ selectedTypeLabel }}</strong>
        </p>
        <CahierActionButton class="aedar-equipment-explorer-change" aria-label="Choisir un autre équipement" @click="pickerOpen = true">
          Choisir un autre équipement
        </CahierActionButton>
      </div>
      <AedarTravelTimeSelector
        class="aedar-equipment-explorer-horizon"
        :model-value="horizonMinutes"
        label="Temps de trajet de la distribution"
        @update:model-value="setHorizonMinutes"
      />
    </div>
    <p v-if="detailStatus === 'loading'" class="aedar-equipment-explorer-load-state" role="status">Chargement des valeurs pour ce type d’équipement…</p>
    <p v-else-if="detailStatus === 'error'" class="aedar-equipment-explorer-load-state" role="alert">
      Valeurs indisponibles pour ce type d’équipement. <button type="button" @click="retryDetail">Réessayer</button>
    </p>
    <div class="aedar-equipment-explorer-figures">
      <figure class="aedar-equipment-explorer-figure">
        <figcaption class="cahier-figure-title cahier-baseline-anchor">
          <span>{{ evidence.volumeFigureTitle }}</span>
          <span class="aedar-equipment-explorer-figure-title-type">{{ selectedTypeFigureLabel }}</span>
        </figcaption>
        <AccessRampFigureCahier
          :time-ramp="volumeRamp"
          :territory-name="selectedTypeLabel"
          :selected-modes="selectedModes"
          :show-mode-legend="false"
          :comparison-visible="comparisonVisible"
          :comparison-status="comparisonStatus"
          :comparison-error="comparisonError"
        />
        </figure>

      <figure class="aedar-equipment-explorer-figure">
        <figcaption class="cahier-figure-title cahier-baseline-anchor">
          <span>{{ evidence.distributionFigureTitle }}</span>
          <span class="aedar-equipment-explorer-figure-title-type">{{ selectedTypeFigureLabel }}</span>
        </figcaption>
        <AedarEquipmentQuantileFigureCahier
          :fact="selectedFact"
          :horizon-minutes="horizonMinutes"
          :selected-modes="selectedModes"
          :evidence="evidence"
          :comparison="activeComparison"
          :reference-fact="referenceDetail"
          :comparison-label="comparisonLabel"
          :comparison-visible="comparisonVisible"
          :comparison-layer-supported="comparisonLayerSupported"
        />
      </figure>
    </div>

    <CahierFigureLegend
      class="aedar-equipment-explorer-modes"
      :entries="modeEntries"
      :mark-colors="modeColors"
      :selected-keys="[...selectedModes, ...(comparisonVisible ? ['comparison'] : [])]"
      :toggle-keys="AEDAR_RAMP_MODES"
      :comparison-status="comparisonStatus"
      :comparison-error="comparisonError"
      :label="comparisonLayerSupported ? 'Modes de déplacement et groupe comparé' : 'Modes de déplacement'"
      @toggle="toggleMode"
    />
    <button v-if="comparisonLayerSupported && comparisonStatus === 'error'" class="aedar-equipment-explorer-retry" type="button" @click="retryComparison">Réessayer les comparaisons</button>

    <CahierDialog
      :open="pickerOpen"
      title="Choisir un type d’équipement"
      labelled-by="aedar-equipment-explorer-picker-title"
      @close="pickerOpen = false"
    >
      <template #toolbar>
        <label class="aedar-equipment-explorer-search">
          <span class="type-figure-label">Rechercher un équipement</span>
          <input v-model="search" type="search" aria-label="Nom ou code BPE" placeholder="Nom ou code BPE" autofocus />
        </label>
      </template>
      <div class="aedar-equipment-explorer-options" role="listbox" aria-label="Types d’équipements BPE">
        <button
          v-for="fact in filteredFacts"
          :key="fact.typequ"
          type="button"
          role="option"
          :aria-selected="fact.typequ === selectedTypequ"
          :aria-label="`Choisir ${fact.typequ_label} (${fact.typequ})`"
          @click="chooseType(fact)"
        >
          <span>{{ fact.typequ_label }}</span>
          <code>{{ fact.typequ }}</code>
        </button>
        <p v-if="filteredFacts.length === 0" class="aedar-equipment-explorer-empty" role="status">
          Aucun type ne correspond à cette recherche.
        </p>
      </div>
    </CahierDialog>
  </div>
</template>

<style scoped>
.aedar-equipment-explorer { display: grid; gap: var(--space-5); width: 100%; min-width: 0; }
.aedar-equipment-explorer-selection { display: grid; justify-items: center; gap: var(--space-4); width: 100%; min-width: 0; }
.aedar-equipment-explorer-type-selection { display: grid; justify-items: center; gap: var(--space-2); width: 100%; min-width: 0; }
.aedar-equipment-explorer-selection-label { margin: 0; color: var(--cahier-default); font: var(--type-figure-label); }
.aedar-equipment-explorer-selected { max-width: 100%; margin: 0; color: var(--cahier-default); font: var(--text-h3); letter-spacing: var(--text-h3-tracking); text-align: center; overflow-wrap: anywhere; }
.aedar-equipment-explorer-horizon { justify-self: center; max-width: 100%; }
.aedar-equipment-explorer :deep(button:focus-visible), .aedar-equipment-explorer :deep(input:focus-visible) { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.aedar-equipment-explorer :deep(.aedar-equipment-explorer-modes) { justify-content: center; margin: 0; }
.aedar-equipment-explorer :deep(.cahier-figure-legend-toggle) { min-height: 36px; }
.aedar-equipment-explorer-retry { justify-self: end; min-height: 2.75rem; padding: 0 var(--space-3); border: 0; border-radius: var(--radius-md); background: transparent; color: var(--text-secondary); font: var(--text-body-sm); text-decoration: underline; cursor: pointer; }
.aedar-equipment-explorer-retry:hover { background: var(--surface-tertiary); color: var(--text-primary); }
.aedar-equipment-explorer-retry:active { background: var(--border-subtle); }
.aedar-equipment-explorer-retry:focus-visible { outline: 2px solid var(--brand-500); outline-offset: 2px; }
.aedar-equipment-explorer-figures { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: var(--space-8); }
/* Match the shared Cahier mobile boundary rather than the generic 768px breakpoint. */
@media (max-width: 760px) {
  .aedar-equipment-explorer-figures { grid-template-columns: minmax(0, 1fr); }
}
.aedar-equipment-explorer-figure { display: grid; gap: var(--space-3); min-width: 0; margin: 0; }
.aedar-equipment-explorer-figure > .cahier-figure-title { display: grid; align-content: start; min-height: 2.5em; margin: 0; text-align: center; }
.aedar-equipment-explorer-figure-title-type { display: block; }
.aedar-equipment-explorer-search { display: flex; flex: 1 1 260px; flex-wrap: wrap; align-items: center; gap: var(--space-2); min-width: 0; }
.aedar-equipment-explorer-search span { flex: 0 0 auto; white-space: nowrap; }
.aedar-equipment-explorer-search input { flex: 1 1 auto; min-width: 0; min-height: 36px; padding: var(--space-1) var(--space-2); border: 1px solid color-mix(in oklab, var(--cahier-default) 22%, transparent); border-radius: 0; background: transparent; color: var(--cahier-default); font: var(--text-body-sm); }
.aedar-equipment-explorer-options { display: grid; max-height: min(58dvh, 580px); overflow: auto; border: 1px solid color-mix(in oklab, var(--cahier-default) 24%, transparent); }
.aedar-equipment-explorer-options button { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-4); min-height: 40px; padding: var(--space-2) var(--space-3); border: 0; border-bottom: 1px solid var(--border-subtle); background: transparent; color: var(--text-primary); font: var(--type-figure-label); text-align: left; cursor: pointer; }
.aedar-equipment-explorer-options button:hover, .aedar-equipment-explorer-options button[aria-selected='true'] { background: color-mix(in srgb, var(--cahier-theme) 10%, transparent); }
.aedar-equipment-explorer-options code { color: var(--text-secondary); font-family: var(--font-metadata); font-size: 0.85em; }
.aedar-equipment-explorer-empty { margin: 0; padding: var(--space-4); color: var(--text-secondary); text-align: center; }
</style>
