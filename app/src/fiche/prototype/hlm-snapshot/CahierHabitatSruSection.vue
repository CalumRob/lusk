<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, X } from 'lucide-vue-next'
import type { CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import type { AedarEvidenceSource, ContentSource } from '@/fiche/content/themeContent'
import type { HabitatSruEvidence, HabitatSruLevyScalarEvidence } from '@/fiche/content/habitatSruSnapshot'
import CahierEvidenceSource from '../CahierEvidenceSource.vue'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import CahierFigureScalar from '../CahierFigureScalar.vue'
import CahierFigureTooltip from '../CahierFigureTooltip.vue'
import CahierProse from '../CahierProse.vue'
import CahierRank from '../CahierRank.vue'
import HlmSnapshotBars from './HlmSnapshotBars.vue'
import HlmSnapshotCloud from './HlmSnapshotCloud.vue'
import { number } from './model'
import { habitatStatusBadge } from './section'

const props = defineProps<{ evidence: HabitatSruEvidence }>()
const statusIcons = { met: Check, deficit: X, carence: X }

const status = computed(() => {
  const kind = props.evidence.status
  if (!kind || kind === 'entrant') return null
  return kind === 'discordant'
    ? { key: 'near', label: 'Proches*', marker: 'dot' as const }
    : { key: kind, label: habitatStatusBadge(props.evidence), ...(kind in statusIcons
      ? { marker: 'icon' as const, iconKey: kind }
      : { marker: 'dot' as const }) }
})
const statusColors = computed(() => status.value ? { [status.value.key]: `var(--hlm-status-${status.value.key})` } : {})

const statusTables = computed(() => {
  const { memberStatuses, focalName, comparisonNone, comparisonLabel, categories } = props.evidence
  return [
    ...(memberStatuses ? [{ key: 'focal', title: focalName, context: focalName, categories: memberStatuses }] : []),
    ...(!comparisonNone ? [{ key: 'comparison', title: GROUPE_COMPARE_LABEL, context: comparisonLabel ?? GROUPE_COMPARE_LABEL, categories }] : []),
  ]
})

/** The modelled-gross tooltip follows pointer hover and keyboard focus; it is never pinned. */
const openLevyTooltip = ref<string | null>(null)
type LevyTooltipContext = 'focal' | 'group'
const levyTooltipKey = (context: LevyTooltipContext, scalar: HabitatSruLevyScalarEvidence) => `${context}:${scalar.label}`
const levyTooltipId = (context: LevyTooltipContext) => `hlm-levy-brut-tooltip-${context}`
function levyTooltipRows(scalar: HabitatSruLevyScalarEvidence): readonly CahierTooltipRow[] {
  return scalar.tooltip?.rows.map((row) => ({ label: row.label, value: row.value, tone: 'neutral' as const })) ?? []
}

function sourceFor(source: ContentSource): AedarEvidenceSource {
  return {
    label: source.source,
    version: source.version,
    url: source.url ?? '',
    credit: null,
    datedLinks: source.datedLinks,
    referenceDate: source.referenceDate,
    publicationDate: source.publicationDate,
  }
}
</script>

<template>
  <div class="habitat-sru">
    <div class="snapshot-opening">
      <figure class="snapshot-status-col">
        <figcaption class="cahier-figure-title">{{ evidence.figureTitles.status }}</figcaption>
        <p class="snapshot-focal-title snapshot-compare-title type-figure-label">{{ evidence.focalName }}</p>
        <CahierFigureLegend v-if="status" class="snapshot-status-badge" size="large"
          :entries="[status]" :icons="statusIcons" :mark-colors="statusColors" label="Situation SRU" />

        <div class="snapshot-levy-focal">
          <div class="summary-metrics summary-metrics--paired">
            <div v-for="scalar in evidence.levy.focal" :key="scalar.label"
              class="snapshot-levy-scalar-wrap"
              :class="{ 'snapshot-levy-brut-trigger': !!scalar.tooltip }"
              :tabindex="scalar.tooltip ? 0 : undefined"
              :aria-describedby="scalar.tooltip && openLevyTooltip === levyTooltipKey('focal', scalar) ? levyTooltipId('focal') : undefined"
              @mouseenter="scalar.tooltip ? openLevyTooltip = levyTooltipKey('focal', scalar) : null"
              @mouseleave="openLevyTooltip = null"
              @focus="scalar.tooltip ? openLevyTooltip = levyTooltipKey('focal', scalar) : null"
              @blur="openLevyTooltip = null">
              <CahierFigureScalar
                :value="scalar.value" :label="scalar.label" label-role="metric" :aria-label="scalar.ariaLabel"
                color-value />
              <CahierFigureTooltip
                v-if="scalar.tooltip && openLevyTooltip === levyTooltipKey('focal', scalar)"
                :id="levyTooltipId('focal')"
                :title="scalar.tooltip.title"
                :subtitle="scalar.tooltip.subtitle ?? undefined"
                compact
                class="cahier-figure-tooltip--chart snapshot-levy-brut-tooltip"
                :anchor="{ x: '50%', y: '8px' }"
                :style="{ pointerEvents: 'none' }"
                :rows="levyTooltipRows(scalar)" />
            </div>
          </div>
        </div>

        <template v-for="table in statusTables" :key="table.key">
          <table class="snapshot-categories" role="table"
            :class="{ 'snapshot-categories--focal': table.key === 'focal' }"
            :aria-label="`Situations SRU : nombre de ${evidence.categoryUnit} — ${table.context}`">
            <caption v-if="table.key === 'comparison'" class="snapshot-compare-title type-figure-label">{{ table.title }}</caption>
            <thead>
              <tr>
                <th
                  v-for="category in table.categories"
                  :key="category.key"
                  scope="col"
                  :data-category="category.key"
                  :title="category.definition ?? undefined"
                >
                  {{ category.label }}<span v-if="category.definition" class="snapshot-sr-only"> — {{ category.definition }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td v-for="category in table.categories" :key="category.key" :data-category="category.key"
                  :style="{ '--snapshot-count-status': `var(--hlm-status-${category.key})` }">{{ number(category.count) }}</td>
              </tr>
            </tbody>
          </table>
          <div v-if="table.key === 'comparison' && evidence.levy.group" class="snapshot-levy-group">
            <div class="summary-metrics summary-metrics--paired">
              <div v-for="scalar in evidence.levy.group.scalars" :key="scalar.label"
                class="snapshot-levy-scalar-wrap"
                :class="{ 'snapshot-levy-brut-trigger': !!scalar.tooltip }"
                :tabindex="scalar.tooltip ? 0 : undefined"
                :aria-describedby="scalar.tooltip && openLevyTooltip === levyTooltipKey('group', scalar) ? levyTooltipId('group') : undefined"
                @mouseenter="scalar.tooltip ? openLevyTooltip = levyTooltipKey('group', scalar) : null"
                @mouseleave="openLevyTooltip = null"
                @focus="scalar.tooltip ? openLevyTooltip = levyTooltipKey('group', scalar) : null"
                @blur="openLevyTooltip = null">
                <CahierFigureScalar
                  :value="scalar.value" :label="scalar.label" label-role="metric" :aria-label="scalar.ariaLabel"
                  color-value>
                  <template v-if="scalar.rank" #reference>
                    <CahierRank :served-rank="scalar.rank" placement="comparison" />
                  </template>
                </CahierFigureScalar>
                <CahierFigureTooltip
                  v-if="scalar.tooltip && openLevyTooltip === levyTooltipKey('group', scalar)"
                  :id="levyTooltipId('group')"
                  :title="scalar.tooltip.title"
                  :subtitle="scalar.tooltip.subtitle ?? undefined"
                  compact
                  class="cahier-figure-tooltip--chart snapshot-levy-brut-tooltip"
                  :anchor="{ x: '50%', y: '8px' }"
                  :style="{ pointerEvents: 'none' }"
                  :rows="levyTooltipRows(scalar)" />
              </div>
            </div>
          </div>
        </template>
        <p v-if="evidence.comparisonNone" class="cahier-evidence-source">Aucune comparaison sélectionnée.</p>

        <div class="snapshot-notes">
          <p v-if="evidence.memberOmittedNote" class="cahier-evidence-source">{{ evidence.focalName }} : {{ evidence.memberOmittedNote }}</p>
          <p v-if="evidence.omittedNote" class="cahier-evidence-source">{{ evidence.omittedNote }}</p>
          <p v-if="evidence.comparisonNote" class="cahier-evidence-source">{{ evidence.comparisonNote }}</p>
          <p v-if="!evidence.comparisonNone || evidence.memberStatuses || status?.key === 'near'" class="cahier-evidence-source">{{ evidence.proximityNote }}</p>
        </div>
      </figure>
      <aside class="argument-side snapshot-copy">
        <CahierProse class="argument-copy" :blocks="evidence.prose" />
        <div class="snapshot-sources">
          <CahierEvidenceSource v-for="source in evidence.sources" :key="source.id" :source="sourceFor(source)" />
        </div>
      </aside>
      <HlmSnapshotBars class="snapshot-figure-col" :evidence="evidence" />
      <HlmSnapshotCloud :evidence="evidence" />
    </div>

    <p class="cahier-evidence-source snapshot-footer">{{ evidence.footerNote }}</p>
  </div>
</template>

<style scoped>
.habitat-sru {
  --hlm-status-met: var(--ink);
  --hlm-status-deficit: var(--editorial-margin);
  --hlm-status-carence: color-mix(in oklab, var(--editorial-margin) 45%, var(--ink));
  --hlm-status-exempt: var(--theme-mobilite-strong);
  --hlm-status-entrant: var(--editorial-muted);
  --hlm-status-near: var(--theme-programmes-strong);
  --hlm-status-outside: var(--editorial-muted);
  --hlm-status-unknown: var(--editorial-ink);
  min-width: 0;
}

.snapshot-opening {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-10);
  align-items: center;
}

.snapshot-figure-col, .snapshot-status-col, .snapshot-copy { min-width: 0; margin: 0; }
.snapshot-copy { display: grid; gap: var(--space-3); }
.snapshot-copy .argument-copy { margin: 0; text-align: left; }
.snapshot-status-badge {
  justify-content: center;
  margin-block: var(--space-4);
}
.snapshot-focal-title { margin: 0; }
/* The paired-metrics grid itself lives in the shared Cahier figure stylesheet.
 * Each pair tints its shared scalar values with its own role colour. */
.snapshot-levy-focal { margin-block: var(--space-4); }
.snapshot-levy-focal :deep(.cahier-figure-scalar) { --color-figure-series-label: var(--cahier-theme-strong); }
/* The modelled gross is the only tooltip-bearing scalar; its wrap is the
 * shared paired-grid item for that brick and the tooltip's anchor box. */
.snapshot-levy-scalar-wrap { position: relative; min-width: 0; }
.snapshot-levy-scalar-wrap:focus-visible { outline: var(--focus-ring); outline-offset: 4px; }
.snapshot-levy-brut-trigger { cursor: help; }
/* « Brut reconstitué (hors majoration) » is longer than the shared tooltip's
 * single-line label budget; let this instance's labels wrap instead of clipping. */
.snapshot-levy-brut-tooltip { width: min(270px, calc(100% + 140px)); }
.snapshot-levy-brut-tooltip :deep(.cahier-figure-tooltip-label) {
  white-space: normal; overflow: visible; text-overflow: clip;
}
/* The sums sit inside the group block already captioned by the table above. */
.snapshot-levy-group {
  margin-top: var(--space-4); padding-top: var(--space-4); border-top: 1px solid var(--fine-rule);
}
.snapshot-levy-group :deep(.cahier-figure-scalar) { --color-figure-series-label: var(--cahier-comparison-mint); }
.snapshot-compare-title { padding-block-end: var(--space-2); color: var(--cahier-default); text-align: center; }

.snapshot-categories {
  width: 100%;
  border-collapse: collapse;
  margin: var(--space-4) 0 0;
  text-align: center;
}
.snapshot-categories th {
  padding: var(--space-2) var(--space-1);
  border-bottom: 1px solid var(--fine-rule);
  color: var(--cahier-default);
  font: var(--type-figure-label);
  letter-spacing: normal;
}
.snapshot-categories td {
  padding: var(--space-2) var(--space-1);
  color: var(--cahier-comparison-mint);
  font: var(--type-figure-status-count);
}
/* Both tables share the count role and size; only the ink differs: the focal
 * territory's counts take the SRU status colour of their column, the group stays mint. */
.snapshot-categories--focal td { color: var(--snapshot-count-status); }

.snapshot-notes { display: grid; gap: var(--space-3); margin-top: var(--space-3); }
.snapshot-sources { display: grid; gap: var(--space-1); }
.snapshot-footer {
  margin: var(--space-6) 0 0;
  padding-top: var(--space-3);
  border-top: 1px solid var(--fine-rule);
}
.snapshot-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 760px) {
  .snapshot-opening { grid-template-columns: minmax(0, 1fr); gap: var(--space-8); }
}
/* Six owner labels cannot share one row inside the narrow status column without
 * touching. Keep the real table (name, headers, definitions, comparison counts)
 * and lay its cells out as three columns of two label-above-count pairs. The
 * wide breakpoint below 1280 keeps the original single header + count row. */
@media (max-width: 1279px) {
  .snapshot-categories {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    column-gap: var(--space-3);
    row-gap: var(--space-2);
  }
  .snapshot-categories thead,
  .snapshot-categories tbody,
  .snapshot-categories tr { display: contents; }
  .snapshot-categories th,
  .snapshot-categories td { padding: 0; }
  .snapshot-compare-title { grid-column: 1 / -1; }
  .snapshot-categories th:nth-child(1) { grid-area: 2 / 1; }
  .snapshot-categories td:nth-child(1) { grid-area: 3 / 1; }
  .snapshot-categories th:nth-child(2) { grid-area: 2 / 2; }
  .snapshot-categories td:nth-child(2) { grid-area: 3 / 2; }
  .snapshot-categories th:nth-child(3) { grid-area: 2 / 3; }
  .snapshot-categories td:nth-child(3) { grid-area: 3 / 3; }
  .snapshot-categories th:nth-child(4) { grid-area: 4 / 1; }
  .snapshot-categories td:nth-child(4) { grid-area: 5 / 1; }
  .snapshot-categories th:nth-child(5) { grid-area: 4 / 2; }
  .snapshot-categories td:nth-child(5) { grid-area: 5 / 2; }
  .snapshot-categories th:nth-child(6) { grid-area: 4 / 3; }
  .snapshot-categories td:nth-child(6) { grid-area: 5 / 3; }
}
</style>
<style>
@import "../cahierEvidenceSource.css";
</style>
