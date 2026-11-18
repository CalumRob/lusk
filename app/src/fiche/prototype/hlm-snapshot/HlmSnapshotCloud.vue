<script setup lang="ts">
/**
 * THROWAWAY #1039 — the Habitat adapter over the shared Cahier scatter cloud.
 * Owns the SRU wording, status colours and legend, the Communes/comparison views, and
 * the new-tab link to a territory. The plot mechanics live in CahierScatterCloud.
 */
import { computed, inject, ref, useId } from 'vue'
import { routeLocationKey, routerKey } from 'vue-router'
import { Circle } from 'lucide-vue-next'
import type { FigureLegendEntry } from '@/fiche/cahierFigureGrammaire'
import { percent, statusLabels, statusOrder } from './model'
import type { HabitatSruCloudPointEvidence, HabitatSruEvidence, HabitatSruStatus } from '@/fiche/content/habitatSruSnapshot'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import CahierFigureViewControl from '../CahierFigureViewControl.vue'
import CahierScatterCloud from '../CahierScatterCloud.vue'
import type { CahierScatterPoint, CahierScatterReference, CahierScatterTooltipContent } from '../cahierScatterGeometry'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import { PARAM_COMPARAISON } from '@/fiche/comparisonContext'

type HabitatScatterPoint = CahierScatterPoint & { evidence: HabitatSruCloudPointEvidence }

const props = defineProps<{ evidence: HabitatSruEvidence }>()
const router = inject(routerKey, null)
const route = inject(routeLocationKey, null)
const regionId = `hlm-cloud-plot-${useId()}`

type View = 'members' | 'comparison'
const preferredView = ref<View>('comparison')
const canCompare = computed(() => !props.evidence.comparisonNone && props.evidence.points.some((point) => !point.isFocal))
const view = computed<View>({
  get: () => canCompare.value ? preferredView.value : 'members',
  set: (value) => { preferredView.value = value },
})
const views = computed(() => [
  { value: 'members' as const, label: 'Communes du territoire' },
  { value: 'comparison' as const, label: GROUPE_COMPARE_LABEL, disabled: !canCompare.value },
])
const memberView = computed(() => props.evidence.memberPoints !== undefined && view.value === 'members')
const points = computed(() => memberView.value ? props.evidence.memberPoints! : props.evidence.points)
const kind = computed(() => memberView.value ? 'commune' : props.evidence.territory.type)
const unit = computed(() => kind.value === 'epci' ? 'EPCI' : kind.value === 'departement' ? 'départements' : 'communes')
const title = computed(() => memberView.value
  ? `Le parc social dans les communes · ${props.evidence.focalName}`
  : props.evidence.figureTitles.cloud)
const focalPoint = computed(() => points.value.find((point) => point.isFocal) ?? null)

function displayStatus(status: HabitatSruStatus | null): HabitatSruStatus | null {
  return status === 'discordant' ? 'near' : status === 'entrant' ? null : status
}
function pointColor(status: HabitatSruStatus | null, isFocal: boolean): string {
  if (status === null) return isFocal ? 'var(--ink)' : 'var(--cahier-theme-strong)'
  if (status === 'met') return 'var(--paper)'
  return `var(--hlm-status-${displayStatus(status) ?? 'entrant'})`
}
const scatterPoints = computed<HabitatScatterPoint[]>(() => points.value.map((point) => ({
  key: point.code,
  x: point.x,
  y: point.y,
  isFocal: point.isFocal,
  fill: pointColor(point.status, point.isFocal),
  ring: point.status === 'met' ? 'var(--hlm-status-met)' : null,
  solid: point.status === 'met' || point.status === 'deficit',
  evidence: point,
})))
const domainValues = computed(() => [
  props.evidence.target ?? 0,
  ...points.value.flatMap((point) => [point.x, point.y]),
])
const domainKey = computed(() => `${memberView.value}:${props.evidence.territory.code}`)
const references = computed<CahierScatterReference[]>(() => {
  const target = props.evidence.target
  if (target === null) return []
  return [
    ...(focalPoint.value && focalPoint.value.legalRate !== null ? [{ axis: 'x' as const, value: target }] : []),
    { axis: 'y' as const, value: target },
  ]
})
const plotLabel = computed(() => `${points.value.length} ${unit.value}. ${focalPoint.value ? `Repère : ${focalPoint.value.name}. ` : ''}Flèches gauche et droite pour examiner les points ; Entrée ou clic pour ouvrir le territoire dans un nouvel onglet ; Échap pour fermer le détail.`)

const statuses = computed(() => statusOrder.filter((status) =>
  points.value.some((point) => displayStatus(point.status) === status)))
const entries = computed<FigureLegendEntry[]>(() => [
  ...statuses.value.map((status) => ({
    key: status,
    label: statusLabels[status],
    marker: status === 'met' ? 'icon' as const : 'dot' as const,
    iconKey: status === 'met' ? 'met' : undefined,
  })),
  ...(props.evidence.target !== null
    ? [{ key: 'objective', label: `Objectif ${percent(props.evidence.target)}`, marker: 'dash' as const }]
    : []),
])
const legendIcons = { met: Circle }
const markColors = Object.fromEntries([
  ...statusOrder.map((status) => [status, `var(--hlm-status-${status})`]),
  ['objective', 'var(--ink)'],
]) as Readonly<Record<string, string>>

function describe(point: HabitatScatterPoint): CahierScatterTooltipContent {
  const source = point.evidence
  return {
    title: source.name,
    subtitle: source.status === 'discordant' ? `Proches* · ${source.sourceLabel}` : !source.statusLabel || source.status === 'entrant' ? source.sourceLabel : `${source.statusLabel} · ${source.sourceLabel}`,
    rows: [
      { label: source.actualLabel, value: percent(source.x), tone: 'neutral' as const },
      { label: 'Base virtuelle', value: percent(source.y), tone: 'neutral' as const },
      ...(source.target !== null
        ? [{ label: 'Objectif légal', value: percent(source.target), tone: 'neutral' as const }]
        : []),
    ],
  }
}

function queryText(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : undefined
}
/** Open a plotted territory in a new tab, keeping theme, prototype and the comparison selection. */
function openTerritory(code: string): void {
  if (!router) return
  const current = route?.query ?? {}
  const query: Record<string, string> = {
    theme: queryText(current.theme) ?? 'habitat',
    prototype: queryText(current.prototype) ?? 'hlm',
  }
  const comparison = queryText(current[PARAM_COMPARAISON])
  if (comparison !== undefined) query[PARAM_COMPARAISON] = comparison
  const { href } = router.resolve({ name: 'territoire', params: { type: kind.value, id: code }, query })
  window.open(href, '_blank', 'noopener')
}
</script>

<template>
  <CahierScatterCloud
    class="snapshot-cloud"
    :title="title"
    :points="scatterPoints"
    :x-title="kind === 'commune' ? 'Base SRU, sinon résidences principales (%)' : 'Résidences principales (%)'"
    y-title="Base virtuelle (%)"
    :references="references"
    :focal-text="evidence.focalName"
    :domain-values="domainValues"
    :domain-key="domainKey"
    :region-id="regionId"
    :plot-label="plotLabel"
    empty-text="Aucun point disponible pour cette vue."
    :describe="describe"
    @open="openTerritory"
  >
    <template #header>
      <div v-if="evidence.memberPoints" class="snapshot-cloud-views">
        <CahierFigureViewControl v-model="view" :options="views" label="Vue du nuage" :controls="regionId" />
        <p v-if="!canCompare && !evidence.comparisonNone" class="cahier-evidence-source">Aucun autre territoire du groupe ne peut être représenté.</p>
      </div>
    </template>
    <template #footer>
      <CahierFigureLegend v-if="entries.length" :entries="entries" :icons="legendIcons" :mark-colors="markColors" :label="evidence.target === null ? 'Situations SRU' : 'Situations SRU et objectif'" />
      <p v-if="evidence.partialEpciNote" class="cahier-evidence-source snapshot-cloud-note">{{ evidence.partialEpciNote }}</p>
    </template>
  </CahierScatterCloud>
</template>

<style scoped>
.snapshot-cloud-views { margin-block: var(--space-3); text-align: center; }
.snapshot-cloud-note { margin-top: var(--space-3); }
</style>
<style>
@import "../cahierEvidenceSource.css";
</style>
