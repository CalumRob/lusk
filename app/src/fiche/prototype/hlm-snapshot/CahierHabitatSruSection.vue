<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { Check, X } from 'lucide-vue-next'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import type { AedarEvidenceSource, ContentSource } from '@/fiche/content/themeContent'
import type { HabitatSruEvidence } from '@/fiche/content/habitatSruSnapshot'
import CahierEvidenceSource from '../CahierEvidenceSource.vue'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import CahierFigureTooltip from '../CahierFigureTooltip.vue'
import CahierProse from '../CahierProse.vue'
import HlmSnapshotBars from './HlmSnapshotBars.vue'
import HlmSnapshotCloud from './HlmSnapshotCloud.vue'
import { number } from './model'
import { habitatStatusBadge } from './section'

const props = defineProps<{ evidence: HabitatSruEvidence }>()
const statusIcons = { met: Check, deficit: X, carence: X }
const levyTooltipId = `hlm-levy-tooltip-${useId()}`
const levyOpen = ref(false)
const levyTrigger = ref<HTMLElement | null>(null)
const levyTooltipStyle = ref<Record<string, string>>({ left: '50%', top: '0' })

/** The figure sits inside an isolated stacking context below the sticky tabs, so
 *  the shared tooltip is teleported to the body and layered with the popover token. */
function placeLevy(): void {
  const trigger = levyTrigger.value
  if (!trigger) return
  const bounds = trigger.getBoundingClientRect()
  const half = Math.min(360, window.innerWidth - 24) / 2
  const center = Math.max(half + 12, Math.min(bounds.left + bounds.width / 2, window.innerWidth - half - 12))
  levyTooltipStyle.value = { left: `${center}px`, top: `${bounds.top}px` }
}
function openLevy(): void { placeLevy(); levyOpen.value = true }
function closeLevy(): void { levyOpen.value = false }
onBeforeUnmount(() => window.removeEventListener('scroll', closeLevy, true))
window.addEventListener('scroll', closeLevy, true)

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
        <CahierFigureLegend v-if="status" class="snapshot-status-badge"
          :entries="[status]" :icons="statusIcons" :mark-colors="statusColors" label="Situation SRU" />

        <div v-if="evidence.levy.line" class="snapshot-levy">
          <p class="snapshot-levy-line">{{ evidence.levy.line }}</p>
          <button ref="levyTrigger" type="button" class="cahier-tooltip-trigger snapshot-levy-trigger"
            :aria-label="evidence.levy.tooltipTitle" :aria-describedby="levyTooltipId"
            @mouseenter="openLevy" @mouseleave="closeLevy" @focus="openLevy" @blur="closeLevy"
            @keydown.esc="closeLevy">?</button>
          <Teleport to="body">
            <CahierFigureTooltip :id="levyTooltipId"
              class="snapshot-levy-tooltip" :class="{ 'is-open': levyOpen }" :style="levyTooltipStyle"
              :title="evidence.levy.tooltipTitle" :subtitle="evidence.levy.note" :rows="evidence.levy.rows" />
          </Teleport>
        </div>

          <table v-for="table in statusTables" :key="table.key" class="snapshot-categories" role="table"
            :class="{ 'snapshot-categories--focal': table.key === 'focal' }"
            :aria-label="`Situations SRU : nombre de ${evidence.categoryUnit} — ${table.context}`">
            <caption class="snapshot-compare-title type-figure-label">{{ table.title }}</caption>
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
.snapshot-levy {
  position: relative; display: flex; align-items: center; justify-content: center;
  gap: var(--space-2); margin-top: var(--space-2); text-align: center;
}
.snapshot-levy-line {
  margin: 0; color: var(--cahier-default); font: var(--type-figure-label); letter-spacing: normal;
}
.snapshot-levy-trigger {
  display: inline-grid; place-items: center; width: 1.25rem; height: 1.25rem; padding: 0;
  border: 1px solid var(--fine-rule); border-radius: 50%; background: transparent;
  color: var(--cahier-default); font: inherit; cursor: help;
}
.snapshot-levy-trigger:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
/* Five comparison rows open upward from the body-level tooltip so the sticky
 * theme tabs cannot cover them. Long row labels wrap instead of truncating the
 * reference measure (« médian du groupe comparé », commune shortfall sums). */
.snapshot-levy-tooltip {
  position: fixed; z-index: var(--z-popover); text-align: left;
  width: min(360px, calc(100vw - 24px));
  transform: translate(-50%, calc(-100% - 8px));
  opacity: 0; visibility: hidden; pointer-events: none;
  transition: opacity 120ms ease, visibility 120ms ease;
}
.snapshot-levy-tooltip.is-open { opacity: 1; visibility: visible; }
.snapshot-levy-tooltip :deep(.cahier-figure-tooltip-label) {
  white-space: normal; overflow: visible; text-overflow: clip;
}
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
  font: var(--type-figure-comparison);
}
/* The focal territory's counts take the SRU status colour of their column (the same
 * --hlm-status-* as the cloud legend) at the figure-value size. The comparison table
 * keeps the mint comparison role above. */
.snapshot-categories--focal td {
  color: var(--snapshot-count-status);
  font: var(--type-figure-value);
}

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
