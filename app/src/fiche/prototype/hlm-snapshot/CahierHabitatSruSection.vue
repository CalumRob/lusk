<script setup lang="ts">
import { computed } from 'vue'
import type { FigureLegendEntry } from '@/fiche/cahierFigureGrammaire'
import { GROUPE_COMPARE_LABEL } from '@/fiche/content/comparisonWording'
import type { AedarEvidenceSource, ContentSource } from '@/fiche/content/themeContent'
import type { HabitatSruEvidence } from '@/fiche/content/habitatSruSnapshot'
import CahierEvidenceSource from '../CahierEvidenceSource.vue'
import CahierFigureLegend from '../CahierFigureLegend.vue'
import CahierProse from '../CahierProse.vue'
import HlmSnapshotBars from './HlmSnapshotBars.vue'
import HlmSnapshotCloud from './HlmSnapshotCloud.vue'
import { number } from './model'
import { habitatStatusBadge } from './section'

const props = defineProps<{ evidence: HabitatSruEvidence }>()

const badge = computed(() => habitatStatusBadge(props.evidence))

/** One shared legend item carries the combined objective/status reading. */
const statusEntry = computed<readonly FigureLegendEntry[]>(() => [{
  key: 'status',
  label: badge.value,
  marker: 'dot',
}])
const statusColors = computed<Readonly<Record<string, string>>>(() => ({
  status: `var(--hlm-status-${props.evidence.status})`,
}))

/** The classical comparison helper uses the app-owned wording and comparison ink. */
const comparisonHelperEntry: readonly FigureLegendEntry[] = [{
  key: 'comparison',
  label: GROUPE_COMPARE_LABEL,
  marker: 'square',
  tone: 'peer',
}]
const comparisonHelperColors: Readonly<Record<string, string>> = {
  comparison: 'var(--brand-200)',
}

const categoryAria = computed(() => `Situations SRU du groupe comparé${props.evidence.comparisonLabel ? ` — ${props.evidence.comparisonLabel}` : ''}`)

function sourceFor(source: ContentSource): AedarEvidenceSource {
  return {
    label: source.source,
    version: source.version,
    url: source.url ?? '',
    credit: null,
    referenceDate: source.referenceDate,
    publicationDate: source.publicationDate,
  }
}
</script>

<template>
  <div class="habitat-sru">
    <div class="snapshot-opening">
      <div class="snapshot-figure-col">
        <HlmSnapshotBars :evidence="evidence" />

        <div class="snapshot-status-row" :data-status="evidence.status">
          <CahierFigureLegend
            class="snapshot-status-legend"
            :entries="statusEntry"
            :mark-colors="statusColors"
            label="Statut SRU de la commune"
          />
        </div>

        <template v-if="!evidence.comparisonNone">
          <CahierFigureLegend
            class="snapshot-compare-helper"
            :entries="comparisonHelperEntry"
            :mark-colors="comparisonHelperColors"
            :label="GROUPE_COMPARE_LABEL"
          />
          <table class="snapshot-categories" :aria-label="categoryAria">
            <thead>
              <tr>
                <th
                  v-for="category in evidence.categories"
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
                <td v-for="category in evidence.categories" :key="category.key">{{ number(category.count) }}</td>
              </tr>
            </tbody>
          </table>
        </template>
        <p v-else class="cahier-evidence-source">Aucune comparaison sélectionnée.</p>

        <div class="snapshot-notes">
          <p v-if="evidence.entry === 'new_2026'" class="cahier-evidence-source">
            Entrée dans le dispositif en 2026 · l’inventaire est absent : le repli RPLS ne permet pas de conclure à l’atteinte de l’objectif.
          </p>
          <p v-else-if="evidence.classificationNote" class="cahier-evidence-source">{{ evidence.classificationNote }}</p>
          <p v-if="evidence.omittedNote" class="cahier-evidence-source">{{ evidence.omittedNote }}</p>
          <p v-if="evidence.comparisonNote" class="cahier-evidence-source">{{ evidence.comparisonNote }}</p>
          <p v-if="!evidence.comparisonNone" class="cahier-evidence-source">{{ evidence.proximityNote }}</p>
          <p v-if="evidence.mixedReferenceNote" class="cahier-evidence-source">{{ evidence.mixedReferenceNote }}</p>
        </div>
      </div>

      <div class="snapshot-copy">
        <CahierProse class="argument-copy" :blocks="evidence.prose" />
        <div class="snapshot-sources">
          <CahierEvidenceSource
            v-for="source in evidence.sources"
            :key="source.id"
            :source="sourceFor(source)"
          />
        </div>
      </div>
    </div>

    <HlmSnapshotCloud :evidence="evidence" />

    <p class="cahier-evidence-source snapshot-footer">{{ evidence.footerNote }}</p>
  </div>
</template>

<style scoped>
.habitat-sru {
  --hlm-status-met: var(--theme-habitat-strong);
  --hlm-status-deficit: var(--theme-habitat);
  --hlm-status-carence: color-mix(in srgb, var(--theme-habitat) 64%, var(--editorial-margin));
  --hlm-status-exempt: color-mix(in srgb, var(--theme-habitat) 38%, var(--editorial-muted));
  --hlm-status-entrant: var(--editorial-ink);
  --hlm-status-discordant: var(--editorial-margin);
  --hlm-status-near: color-mix(in srgb, var(--theme-habitat) 55%, var(--editorial-ink));
  --hlm-status-outside: var(--editorial-muted);
  --hlm-status-unknown: var(--editorial-muted);
  min-width: 0;
}

.snapshot-opening {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-10);
  align-items: start;
}

.snapshot-figure-col { min-width: 0; }
.snapshot-copy { min-width: 0; }
.snapshot-status-row { margin: var(--space-5) 0 var(--space-4); }
/* The shared legend already centres its items; keep the intent local so the
 * combined status and the comparison helper stay centred in the left column. */
.snapshot-status-legend,
.snapshot-compare-helper { justify-content: center; }
.snapshot-compare-helper { margin-block: 0; }

.snapshot-categories {
  width: 100%;
  border-collapse: collapse;
  margin: var(--space-3) 0 0;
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
  color: var(--brand-200);
  font: var(--type-figure-comparison);
}

.snapshot-notes { display: grid; gap: var(--space-3); margin-top: var(--space-3); }
.snapshot-sources { display: grid; gap: var(--space-1); margin-top: var(--space-5); }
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
/* Six owner labels cannot share one row inside the narrow left column without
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
  .snapshot-categories th:nth-child(1) { grid-area: 1 / 1 / 2 / 2; }
  .snapshot-categories td:nth-child(1) { grid-area: 2 / 1 / 3 / 2; }
  .snapshot-categories th:nth-child(2) { grid-area: 1 / 2 / 2 / 3; }
  .snapshot-categories td:nth-child(2) { grid-area: 2 / 2 / 3 / 3; }
  .snapshot-categories th:nth-child(3) { grid-area: 1 / 3 / 2 / 4; }
  .snapshot-categories td:nth-child(3) { grid-area: 2 / 3 / 3 / 4; }
  .snapshot-categories th:nth-child(4) { grid-area: 3 / 1 / 4 / 2; }
  .snapshot-categories td:nth-child(4) { grid-area: 4 / 1 / 5 / 2; }
  .snapshot-categories th:nth-child(5) { grid-area: 3 / 2 / 4 / 3; }
  .snapshot-categories td:nth-child(5) { grid-area: 4 / 2 / 5 / 3; }
  .snapshot-categories th:nth-child(6) { grid-area: 3 / 3 / 4 / 4; }
  .snapshot-categories td:nth-child(6) { grid-area: 4 / 3 / 5 / 4; }
}
</style>
<style>
@import "../cahierEvidenceSource.css";
</style>
