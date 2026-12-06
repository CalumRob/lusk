<script setup lang="ts">
/**
 * Une Figure du Cahier (#1272, #1306), rendue par la grammaire et la marque
 * point portée du prototype HLM (#1039).
 *
 * Le composant possède les parties communes — titre et sous-titre éditables et
 * alignables, titres d'axes et libellé de légende éditables en place, ligne de
 * Sources — et délègue au nuage la navigation dans un seul dessin. Aucun fait
 * n'est recalculé ici : le modèle de `composeFigure` porte les valeurs publiées
 * et l'absence honnête. Les territoires sans valeur ne sont jamais tracés à
 * zéro, et leur compte n'est plus affiché (#1306).
 */
import { computed } from 'vue'

import BlocActions from '@/atelier/BlocActions.vue'
import EditableText from '@/atelier/EditableText.vue'
import type { AdmittedCohort } from '@/atelier/types'
import { NOMS_TYPES } from '@/fiche/onglets'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'
import CahierEvidenceSource from '@/fiche/prototype/CahierEvidenceSource.vue'
import type { CahierScatterPoint, CahierScatterTooltipContent } from './marks/cahierScatterGeometry'
import CahierScatterCloud from './marks/CahierScatterCloud.vue'
import type { FigureAlignment, FigureDisplay, CahierFigureSpec } from './types'
import type { FigureDiscoveryResource } from './discovery'
import {
  composeFigure, type FigureAxis, type FigureModel,
} from './grammar'
import type { PositionDeplacement } from '@/cahier/content'
import {
  FIGURE_ALIGNEMENT_SOUS_TITRE_LABEL, FIGURE_ALIGNEMENT_TITRE_LABEL, FIGURE_ALIGNER_GAUCHE_LABEL,
  FIGURE_CENTRER_LABEL, FIGURE_COMMANDES_LABEL, FIGURE_ELEMENT_AXES_LABEL, FIGURE_ELEMENT_SOUS_TITRE_LABEL,
  FIGURE_ELEMENT_TITRE_LABEL, FIGURE_LEGENDE_LABEL, FIGURE_LEGENDE_LIBELLE_LABEL, FIGURE_MARQUE_NON_RENDUE_TEXT, FIGURE_REGLAGES_LABEL, FIGURE_RETABLIR_LABEL, FIGURE_RETIRER_LABEL,
  FIGURE_SANS_SOURCE_TEXT, FIGURE_SOURCES_CHARGEMENT_TEXT, FIGURE_SOUS_TITRE_LABEL,
  FIGURE_SOUS_TITRE_PLACEHOLDER, FIGURE_TITRE_LABEL, FIGURE_VALEURS_CHARGEMENT_TEXT, FIGURE_X_LABEL,
  FIGURE_Y_LABEL, SOURCES_LABEL, figurePlotLabel, figureTitreAxeLabel,
} from '../content'
import { sourceEvidence } from './sources'
import type { Territoire } from '@/payload/types'
import { CAHIER_SCATTER_HEIGHTS } from './marks/cahierScatterGeometry'

const props = withDefaults(defineProps<{
  figure: CahierFigureSpec
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  /** L'identité du Bloc, pour des ids DOM uniques entre plusieurs Figures. */
  uid: string
  /** Position dans la colonne, la Rangée et la Page, pour la poignée. */
  position?: PositionDeplacement
  editable?: boolean
  /** Vrai tant que les lectures de la Figure ne sont pas retombées. */
  loading?: boolean
  /** Le message d'erreur des lectures ; le vide n'est alors jamais montré. */
  erreur?: string | null
  /** Ouvre le panneau de réglages (piloté par la boîte à outils). */
  settingsOpen?: boolean
  /** Hauteur de la figure (compacte / normale / haute). */
  height?: 'compact' | 'normal' | 'tall'
}>(), {
  position: () => ({ nom: 'Bloc', position: 1, total: 1 }),
  editable: true,
  loading: false,
  erreur: null,
  settingsOpen: false,
  height: 'normal',
})

const emit = defineEmits<{
  update: [figure: CahierFigureSpec]
  remove: []
  move: [delta: -1 | 1]
  'move-colonne': [delta: -1 | 1]
  'move-rangee': [delta: -1 | 1]
  'placer-a-cote': []
  dragstart: [event: DragEvent]
  dragend: []
}>()

const modele = computed<FigureModel>(() => composeFigure({
  spec: props.figure,
  reference: props.reference,
  cohorts: props.cohorts,
  discovery: props.discovery,
}))

const reglagesOuverts = computed(() => props.settingsOpen ?? false)
const regionId = computed(() => `${props.uid}-nuage`)

const territoires = computed(() => new Map(modele.value.points.map((point) => [point.key, point.territory])))
const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

function valeur(value: number, unite: string | null): string {
  const texte = nombre.format(value)
  return unite ? `${texte} ${unite}` : texte
}

const sourceTexteDerive = computed(() => {
  if (props.erreur) return ''
  if (modele.value.sources.entries.length) {
    return modele.value.sources.entries
      .map((source) => [source.name, source.version ?? source.vintageId].filter(Boolean).join(' '))
      .join(' · ')
  }
  return props.loading ? FIGURE_SOURCES_CHARGEMENT_TEXT : FIGURE_SANS_SOURCE_TEXT
})
const sourceTexteAffiche = computed(() => props.figure.texts.source ?? sourceTexteDerive.value)
function commitSource(text: string): void {
  const source = text.trim()
  const next = { ...props.figure.texts }
  if (source) next.source = source
  else delete next.source
  emit('update', { ...props.figure, texts: next })
}

const markColor = computed(() => props.figure.colours?.mark ?? 'var(--cahier-theme-strong)')
const legendMarkColors = computed(() => {
  const byCategory = props.figure.colours?.categories
  // when a single series is shown, use mark color; category colours apply per category key
  const colors: Record<string, string> = { series: markColor.value }
  if (byCategory) {
    for (const [k, v] of Object.entries(byCategory)) colors[k] = v
  }
  return colors
})
const scatterPoints = computed<CahierScatterPoint[]>(() => modele.value.points.map((point) => ({
  key: point.key,
  x: point.x,
  y: point.y,
  isFocal: false,
  fill: markColor.value,
})))

function describe(point: CahierScatterPoint): CahierScatterTooltipContent {
  const territoire = territoires.value.get(point.key)
  return {
    title: territoire?.nom ?? point.key,
    subtitle: NOMS_TYPES[modele.value.level],
    rows: [
      { label: FIGURE_X_LABEL, value: valeur(point.x, modele.value.axes.x?.unit ?? null), tone: 'neutral' },
      { label: FIGURE_Y_LABEL, value: valeur(point.y, modele.value.axes.y?.unit ?? null), tone: 'neutral' },
    ],
  }
}

const domainKey = computed(() => JSON.stringify(props.figure.encodings))
const plotLabel = computed(() => figurePlotLabel(modele.value.points.length, modele.value.title))

const elements: Array<{ key: keyof FigureDisplay; label: string; visible: () => boolean }> = [
  { key: 'title', label: FIGURE_ELEMENT_TITRE_LABEL, visible: () => modele.value.titleVisible },
  { key: 'subtitle', label: FIGURE_ELEMENT_SOUS_TITRE_LABEL, visible: () => modele.value.subtitleVisible },
  { key: 'axisTitles', label: FIGURE_ELEMENT_AXES_LABEL, visible: () => modele.value.axes.x?.visible ?? false },
  { key: 'legend', label: FIGURE_LEGENDE_LABEL, visible: () => modele.value.legend.visible },
  { key: 'sources', label: SOURCES_LABEL, visible: () => modele.value.sources.visible },
]

function basculer(key: keyof FigureDisplay): void {
  emit('update', { ...props.figure, display: { ...props.figure.display, [key]: !props.figure.display[key] } })
}

function ecrireTextes(texts: CahierFigureSpec['texts']): void {
  emit('update', { ...props.figure, texts })
}

/** L'unique écriture d'un texte : vide, la surcharge disparaît et le défaut revient. */
function ecrireTexte(cle: keyof CahierFigureSpec['texts'], valeur: string): void {
  const texts = { ...props.figure.texts }
  if (valeur) texts[cle] = valeur
  else delete texts[cle]
  ecrireTextes(texts)
}

function definirAlignement(cle: 'title' | 'subtitle', valeur: FigureAlignment): void {
  emit('update', {
    ...props.figure,
    alignments: { ...props.figure.alignments, [cle]: valeur },
  })
}

function titreAxe(axe: 'x' | 'y'): FigureAxis | undefined {
  return modele.value.axes[axe]
}
</script>

<template>
  <figure class="cahier-figure" :data-mark="modele.mark">
    <div class="cahier-figure__barre">
      <div class="cahier-figure__titres">
        <EditableText
          v-if="modele.titleVisible && props.editable"
          tag="h3"
          class="cahier-figure__titre-texte"
          :class="`is-${modele.titleAlign}`"
          :label="FIGURE_TITRE_LABEL"
          :model-value="modele.title"
          :resettable="!modele.titleGenerated"
          :reset-label="FIGURE_RETABLIR_LABEL"
          @commit="ecrireTexte('title', $event)"
          @reset="ecrireTexte('title', '')"
        />
        <h3
          v-else-if="modele.titleVisible"
          class="cahier-figure__titre-texte"
          :class="`is-${modele.titleAlign}`"
        >{{ modele.title }}</h3>

        <EditableText
          v-if="modele.subtitleVisible && props.editable"
          tag="p"
          class="cahier-figure__sous-titre"
          :class="`is-${modele.subtitleAlign}`"
          :label="FIGURE_SOUS_TITRE_LABEL"
          :placeholder="FIGURE_SOUS_TITRE_PLACEHOLDER"
          :model-value="modele.subtitle ?? ''"
          @commit="ecrireTexte('subtitle', $event)"
        />
        <p
          v-else-if="modele.subtitleVisible && modele.subtitle"
          class="cahier-figure__sous-titre"
          :class="`is-${modele.subtitleAlign}`"
        >{{ modele.subtitle }}</p>
      </div>
    </div>

    <BlocActions
      v-if="props.editable"
      :position="props.position"
      :remove-label="FIGURE_RETIRER_LABEL"
      @remove="emit('remove')"
      @move="emit('move', $event)"
      @move-colonne="emit('move-colonne', $event)"
      @move-rangee="emit('move-rangee', $event)"
      @placer-a-cote="emit('placer-a-cote')"
      @dragstart="emit('dragstart', $event)"
      @dragend="emit('dragend')"
    />

    <div
      v-if="props.editable && reglagesOuverts"
      class="cahier-figure__reglages"
      :aria-label="FIGURE_REGLAGES_LABEL"
    >
      <label v-for="element in elements" :key="element.key" class="cahier-figure__reglage">
        <input
          type="checkbox"
          :checked="element.visible()"
          @change="basculer(element.key)"
        />
        {{ element.label }}
      </label>
      <div class="cahier-figure__alignement">
        <span class="cahier-figure__alignement-label">{{ FIGURE_ALIGNEMENT_TITRE_LABEL }}</span>
        <button
          type="button"
          class="cahier-figure__alignement-bouton"
          data-cle="title"
          data-valeur="gauche"
          :aria-pressed="modele.titleAlign === 'gauche'"
          @click="definirAlignement('title', 'gauche')"
        >{{ FIGURE_ALIGNER_GAUCHE_LABEL }}</button>
        <button
          type="button"
          class="cahier-figure__alignement-bouton"
          data-cle="title"
          data-valeur="centre"
          :aria-pressed="modele.titleAlign === 'centre'"
          @click="definirAlignement('title', 'centre')"
        >{{ FIGURE_CENTRER_LABEL }}</button>
      </div>
      <div class="cahier-figure__alignement">
        <span class="cahier-figure__alignement-label">{{ FIGURE_ALIGNEMENT_SOUS_TITRE_LABEL }}</span>
        <button
          type="button"
          class="cahier-figure__alignement-bouton"
          data-cle="subtitle"
          data-valeur="gauche"
          :aria-pressed="modele.subtitleAlign === 'gauche'"
          @click="definirAlignement('subtitle', 'gauche')"
        >{{ FIGURE_ALIGNER_GAUCHE_LABEL }}</button>
        <button
          type="button"
          class="cahier-figure__alignement-bouton"
          data-cle="subtitle"
          data-valeur="centre"
          :aria-pressed="modele.subtitleAlign === 'centre'"
          @click="definirAlignement('subtitle', 'centre')"
        >{{ FIGURE_CENTRER_LABEL }}</button>
      </div>
    </div>

    <CahierScatterCloud
      v-if="modele.mark === 'point'"
      class="cahier-figure__nuage"
      :points="scatterPoints"
      title=""
      x-title=""
      :y-title="titreAxe('y')?.visible ? titreAxe('y')!.title : ''"
      :describe="describe"
      :domain-values="[]"
      :x-minimum="titreAxe('x')?.minimum"
      :x-maximum="titreAxe('x')?.maximum"
      :y-minimum="titreAxe('y')?.minimum"
      :y-maximum="titreAxe('y')?.maximum"
      :domain-key="domainKey"
      :region-id="regionId"
      :uid="props.uid"
      :plot-height="CAHIER_SCATTER_HEIGHTS[props.height]"
      :plot-label="plotLabel"
      :empty-text="modele.emptyText ?? ''"
      :loading="props.loading"
      :loading-text="FIGURE_VALEURS_CHARGEMENT_TEXT"
      :error-text="props.erreur ?? ''"
      :controls-label="FIGURE_COMMANDES_LABEL"
    >

      <template v-if="titreAxe('y')?.visible" #y-title="{ lines, titleWidth }">
        <span
          class="cahier-figure-axis-title cahier-figure-axis-title--y type-figure-label"
          :data-line-count="lines.length"
          :data-title-width="titleWidth"
        >
          <EditableText
            v-if="props.editable"
            tag="span"
            :label="figureTitreAxeLabel('y')"
            :model-value="titreAxe('y')!.title"
            :resettable="!titreAxe('y')!.generated"
            :reset-label="FIGURE_RETABLIR_LABEL"
            @commit="ecrireTexte('y', $event)"
            @reset="ecrireTexte('y', '')"
          >
            <span v-for="(ligne, index) in lines" :key="index" class="cahier-figure-axis-title__line">{{ ligne }}</span>
          </EditableText>
          <template v-else>
            <span v-for="(ligne, index) in lines" :key="index" class="cahier-figure-axis-title__line">{{ ligne }}</span>
          </template>
        </span>
      </template>
    </CahierScatterCloud>

    <div
      v-if="modele.mark === 'point' && titreAxe('x')?.visible"
      class="cahier-figure__axe-titre-x type-figure-label"
    >
      <EditableText
        v-if="props.editable"
        tag="span"
        :label="figureTitreAxeLabel('x')"
        :model-value="titreAxe('x')!.title"
        :resettable="!titreAxe('x')!.generated"
        :reset-label="FIGURE_RETABLIR_LABEL"
        @commit="ecrireTexte('x', $event)"
        @reset="ecrireTexte('x', '')"
      />
      <template v-else>{{ titreAxe('x')!.title }}</template>
    </div>
    <p v-else-if="modele.mark !== 'point'" class="cahier-figure__non-rendue">{{ FIGURE_MARQUE_NON_RENDUE_TEXT }}</p>

    <CahierFigureLegend
      v-if="modele.legend.visible"
      :entries="modele.legend.entries"
      :label="FIGURE_LEGENDE_LABEL"
      :mark-colors="legendMarkColors"
    >
      <template #label="{ entry }">
        <EditableText
          v-if="props.editable"
          tag="span"
          class="cahier-figure-legend-label"
          :label="FIGURE_LEGENDE_LIBELLE_LABEL"
          :model-value="entry.label"
          :resettable="Boolean(props.figure.texts.legend)"
          :reset-label="FIGURE_RETABLIR_LABEL"
          @commit="ecrireTexte('legend', $event)"
          @reset="ecrireTexte('legend', '')"
        />
        <span v-else class="cahier-figure-legend-label">{{ entry.label }}</span>
      </template>
    </CahierFigureLegend>

    <div v-if="modele.sources.visible" class="cahier-figure__sources">
      <span class="cahier-figure__sources-label">{{ SOURCES_LABEL }} :</span>
      <EditableText
        v-if="props.editable"
        :id="`${props.uid}-sources`"
        tag="span"
        class="cahier-figure__source-text"
        :label="SOURCES_LABEL"
        :model-value="sourceTexteAffiche"
        @commit="commitSource"
      />
      <template v-else-if="props.figure.texts.source">
        <span class="cahier-figure__source-text">{{ props.figure.texts.source }}</span>
      </template>
      <template v-else-if="modele.sources.entries.length">
        <CahierEvidenceSource
          v-for="source in modele.sources.entries"
          :key="`${source.sourceId}-${source.vintageId ?? ''}-${source.version ?? ''}`"
          class="cahier-figure__source"
          :source="sourceEvidence(source)"
        />
      </template>
      <span v-else-if="!props.erreur">{{ props.loading ? FIGURE_SOURCES_CHARGEMENT_TEXT : FIGURE_SANS_SOURCE_TEXT }}</span>
    </div>
  </figure>
</template>

<style scoped>
.cahier-figure { display: grid; gap: var(--space-2); min-width: 0; margin: 0; }
.cahier-figure__barre { display: flex; align-items: start; justify-content: space-between; gap: var(--space-2); }
.cahier-figure__titres { flex: 1 1 auto; display: grid; gap: 2px; min-width: 0; }
.cahier-figure :deep(.cahier-figure__titre-texte) { margin: 0; font: var(--type-figure-title); letter-spacing: normal; overflow-wrap: anywhere; }
.cahier-figure__sous-titre { margin: 0; color: var(--cahier-default); font: var(--type-figure-legend); overflow-wrap: anywhere; }
.cahier-figure__titre-texte.is-centre,
.cahier-figure__sous-titre.is-centre { text-align: center; }
.cahier-figure__titre-texte.is-gauche,
.cahier-figure__sous-titre.is-gauche { text-align: left; }

/* Les commandes vivent dans le coin du tracé : effacées au repos, pleines au
   survol ou au focus clavier, toujours visibles au toucher. */
.cahier-figure :deep(.cahier-scatter-tools) { opacity: 0; transition: opacity 120ms ease-out; }
.cahier-figure:hover :deep(.cahier-scatter-tools),
.cahier-figure:focus-within :deep(.cahier-scatter-tools) { opacity: 1; }
@media (hover: none) {
  .cahier-figure :deep(.cahier-scatter-tools) { opacity: 1; }
}

.cahier-figure__reglages-bouton {
  padding: 0 var(--space-1);
  border: 1px solid color-mix(in oklab, var(--cahier-default) 24%, transparent);
  background: var(--paper);
  color: var(--text-secondary);
  font: var(--type-figure-legend);
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 2px;
  cursor: pointer;
}
.cahier-figure__reglages-bouton:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.cahier-figure__reglages {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-4);
  padding: var(--space-2) 0;
  border-top: 1px solid var(--red-soft);
}
.cahier-figure__reglage {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--cahier-default);
  font: var(--type-figure-legend);
  cursor: pointer;
}
.cahier-figure__reglage input { accent-color: var(--red); }
.cahier-figure__alignement { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); }
.cahier-figure__alignement-label { color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.cahier-figure__alignement-bouton {
  padding: var(--space-1) var(--space-2);
  border: 1px solid color-mix(in srgb, var(--cahier-default) 24%, transparent);
  background: transparent;
  color: inherit;
  font: var(--type-figure-legend);
  cursor: pointer;
}
.cahier-figure__alignement-bouton[aria-pressed="true"] { border-color: var(--red); color: var(--red); }
.cahier-figure__alignement-bouton:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.cahier-figure__nuage { min-width: 0; }
.cahier-figure :deep(.cahier-figure-axis-title) { white-space: normal; overflow-wrap: anywhere; text-align: center; }
.cahier-figure :deep(.cahier-figure-axis-title--x) { max-width: calc(100% - 2rem); }
.cahier-figure :deep(.cahier-figure-axis-title--y) { max-width: 70%; max-height: 60%; }
.cahier-figure :deep(.cahier-figure-axis-title--y .atelier-editable__bouton) { pointer-events: auto; }
.cahier-figure :deep(.cahier-figure-axis-title--y .atelier-editable__input) {
  min-width: 0;
  width: 100%;
  pointer-events: auto;
}
.cahier-figure__non-rendue { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.cahier-figure__axe-titre-x {
  margin: calc(var(--space-1) * -1) 0 0;
  color: var(--cahier-default);
  font: var(--type-figure-label);
  letter-spacing: var(--type-figure-label-tracking);
  text-align: center;
  white-space: normal;
  overflow-wrap: anywhere;
}
.cahier-figure__sources { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.1rem 0.3rem; margin: 0; }
.cahier-figure__sources-label { color: var(--cahier-default); font: 500 var(--text-source-stamp-size)/1.4 var(--font-metadata); letter-spacing: var(--text-caption-tracking); }
.cahier-figure__source-text, .cahier-figure :deep(.cahier-figure__source-text) { color: var(--cahier-default); font: 500 var(--text-source-stamp-size)/1.4 var(--font-metadata); letter-spacing: var(--text-caption-tracking); overflow-wrap: anywhere; }
.cahier-figure :deep(.cahier-figure__source) { display: inline; margin: 0; }
.cahier-figure :deep(.cahier-figure__source + .cahier-figure__source::before) { content: ' · '; }
</style>
<style>
@import "@/fiche/prototype/cahierEvidenceSource.css";
</style>
