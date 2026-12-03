<script setup lang="ts">
/**
 * Une Figure du Cahier (#1272), rendue par la grammaire et la marque point
 * portée du prototype HLM (#1039).
 *
 * Le composant possède les parties communes — titre, titres d'axes éditables,
 * légende, ligne de Sources, comptes « non tracés » — et délègue au nuage la
 * navigation dans un seul dessin. Aucun fait n'est recalculé ici : le modèle
 * de `composeFigure` porte les valeurs publiées et l'absence honnête.
 */
import { computed, ref } from 'vue'
import { Trash2 } from 'lucide-vue-next'

import type { AdmittedCohort } from '@/atelier/types'
import EditableText from '@/atelier/EditableText.vue'
import AppIcon from '@/components/AppIcon.vue'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'
import type { CahierScatterPoint, CahierScatterTooltipContent } from './marks/cahierScatterGeometry'
import CahierScatterCloud from './marks/CahierScatterCloud.vue'
import type { FigureDisplay, CahierFigureSpec } from './types'
import type { FigureDiscoveryResource } from './discovery'
import {
  composeFigure, type FigureAxis, type FigureModel,
} from './grammar'
import {
  FIGURE_ELEMENT_AXES_LABEL, FIGURE_ELEMENT_TITRE_LABEL, FIGURE_LEGENDE_LABEL,
  FIGURE_MARQUE_NON_RENDUE_TEXT, FIGURE_MODIFIER_AXES_LABEL, FIGURE_NON_TRACEES_TITRE,
  FIGURE_REGLAGES_LABEL, FIGURE_REINITIALISER_AXE_LABEL, FIGURE_REINITIALISER_AXES_LABEL,
  FIGURE_RETIRER_LABEL, FIGURE_SANS_SOURCE_TEXT, FIGURE_TITRE_LABEL,
  FIGURE_X_LABEL, FIGURE_Y_LABEL, figureNonTraceesLabel, figurePlotLabel, figureTitreAxeLabel,
} from './content'
import { sourcesTexte } from './sources'
import type { Territoire } from '@/payload/types'
import { SOURCES_LABEL } from '@/cahier/content'

const props = withDefaults(defineProps<{
  figure: CahierFigureSpec
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  editable?: boolean
}>(), { editable: true })

const emit = defineEmits<{
  update: [figure: CahierFigureSpec]
  remove: []
}>()

const modele = computed<FigureModel>(() => composeFigure({
  spec: props.figure,
  reference: props.reference,
  cohorts: props.cohorts,
  discovery: props.discovery,
}))

const listeNonTracees = ref(false)
const editionAxes = ref(false)
const brouillonX = ref('')
const brouillonY = ref('')

const territoires = computed(() => new Map(modele.value.points.map((point) => [point.key, point.territory])))
const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

function valeur(value: number, unite: string | null): string {
  const texte = nombre.format(value)
  return unite ? `${texte} ${unite}` : texte
}

const scatterPoints = computed<CahierScatterPoint[]>(() => modele.value.points.map((point) => ({
  key: point.key,
  x: point.x,
  y: point.y,
  isFocal: false,
  fill: 'var(--cahier-theme-strong)',
})))

const PLURIELS_LECTURE = {
  commune: 'Commune',
  epci: 'EPCI',
  departement: 'Département',
  region: 'Région',
} as const

function describe(point: CahierScatterPoint): CahierScatterTooltipContent {
  const territoire = territoires.value.get(point.key)
  return {
    title: territoire?.nom ?? point.key,
    subtitle: PLURIELS_LECTURE[modele.value.level],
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

function definirTitre(value: string): void {
  const texts = { ...props.figure.texts }
  if (value) texts.title = value
  else delete texts.title
  ecrireTextes(texts)
}

function ouvrirAxes(): void {
  brouillonX.value = modele.value.axes.x?.title ?? ''
  brouillonY.value = modele.value.axes.y?.title ?? ''
  editionAxes.value = !editionAxes.value
}

function commitAxe(axe: 'x' | 'y'): void {
  const texts = { ...props.figure.texts }
  const value = (axe === 'x' ? brouillonX.value : brouillonY.value).trim()
  if (value) texts[axe] = value
  else delete texts[axe]
  ecrireTextes(texts)
}

function reinitialiserAxe(axe: 'x' | 'y'): void {
  const texts = { ...props.figure.texts }
  delete texts[axe]
  ecrireTextes(texts)
  const defaut = modele.value.axes[axe]?.defaultTitle ?? ''
  if (axe === 'x') brouillonX.value = defaut
  else brouillonY.value = defaut
}

function reinitialiserAxes(): void {
  const texts = { ...props.figure.texts }
  delete texts.x
  delete texts.y
  ecrireTextes(texts)
  brouillonX.value = modele.value.axes.x?.defaultTitle ?? ''
  brouillonY.value = modele.value.axes.y?.defaultTitle ?? ''
}

function titreAxe(axe: 'x' | 'y'): FigureAxis | undefined {
  return modele.value.axes[axe]
}
</script>

<template>
  <figure class="cahier-figure" :data-mark="modele.mark">
    <div class="cahier-figure__barre">
      <div class="cahier-figure__titre">
        <EditableText
          v-if="modele.titleVisible && props.editable"
          tag="h3"
          class="cahier-figure__titre-texte"
          :label="FIGURE_TITRE_LABEL"
          :model-value="modele.title"
          @commit="definirTitre"
        />
        <h3 v-else-if="modele.titleVisible" class="cahier-figure__titre-texte">{{ modele.title }}</h3>
      </div>
      <button
        v-if="props.editable"
        type="button"
        class="cahier-figure__retirer"
        :aria-label="FIGURE_RETIRER_LABEL"
        :title="FIGURE_RETIRER_LABEL"
        @click="emit('remove')"
      >
        <AppIcon :icone="Trash2" :taille="15" aria-hidden="true" />
      </button>
    </div>

    <div v-if="props.editable" class="cahier-figure__reglages" :aria-label="FIGURE_REGLAGES_LABEL">
      <span class="cahier-figure__reglages-titre">{{ FIGURE_REGLAGES_LABEL }}</span>
      <button
        v-for="element in elements"
        :key="element.key"
        type="button"
        class="cahier-figure__reglage"
        :aria-pressed="element.visible()"
        @click="basculer(element.key)"
      >
        {{ element.label }}
      </button>
      <button type="button" class="cahier-figure__reglage" :aria-expanded="editionAxes" @click="ouvrirAxes">
        {{ FIGURE_MODIFIER_AXES_LABEL }}
      </button>
    </div>

    <div v-if="props.editable && editionAxes" class="cahier-figure__axes">
      <div class="cahier-figure__axe">
        <label class="cahier-figure__axe-label" for="cahier-figure-axe-x">{{ figureTitreAxeLabel('x') }}</label>
        <input
          id="cahier-figure-axe-x"
          v-model="brouillonX"
          class="cahier-figure__axe-champ"
          type="text"
          @keydown.enter.prevent="commitAxe('x')"
          @blur="commitAxe('x')"
        />
        <button type="button" class="cahier-figure__axe-reset" @click="reinitialiserAxe('x')">
          {{ FIGURE_REINITIALISER_AXE_LABEL }}
        </button>
      </div>
      <div class="cahier-figure__axe">
        <label class="cahier-figure__axe-label" for="cahier-figure-axe-y">{{ figureTitreAxeLabel('y') }}</label>
        <input
          id="cahier-figure-axe-y"
          v-model="brouillonY"
          class="cahier-figure__axe-champ"
          type="text"
          @keydown.enter.prevent="commitAxe('y')"
          @blur="commitAxe('y')"
        />
        <button type="button" class="cahier-figure__axe-reset" @click="reinitialiserAxe('y')">
          {{ FIGURE_REINITIALISER_AXE_LABEL }}
        </button>
      </div>
      <button type="button" class="cahier-figure__axes-reset" @click="reinitialiserAxes">
        {{ FIGURE_REINITIALISER_AXES_LABEL }}
      </button>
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
      :x-maximum="titreAxe('x')?.maximum"
      :y-maximum="titreAxe('y')?.maximum"
      :domain-key="domainKey"
      region-id="cahier-figure-nuage"
      :plot-label="plotLabel"
      :empty-text="modele.emptyText ?? ''"
    />
    <p
      v-if="modele.mark === 'point' && titreAxe('x')?.visible"
      class="cahier-figure__axe-titre-x type-figure-label"
    >
      {{ titreAxe('x')!.title }}
    </p>
    <p v-else-if="modele.mark !== 'point'" class="cahier-figure__non-rendue">{{ FIGURE_MARQUE_NON_RENDUE_TEXT }}</p>

    <CahierFigureLegend
      v-if="modele.legend.visible"
      :entries="modele.legend.entries"
      :label="FIGURE_LEGENDE_LABEL"
    />

    <div v-if="modele.nonTracees.count" class="cahier-figure__nontracees">
      <button
        type="button"
        class="cahier-figure__nontracees-bouton"
        :aria-expanded="listeNonTracees"
        @click="listeNonTracees = !listeNonTracees"
      >
        {{ figureNonTraceesLabel(modele.nonTracees.count) }}
      </button>
      <div v-if="listeNonTracees" class="cahier-figure__nontracees-liste">
        <p class="cahier-figure__nontracees-titre">{{ FIGURE_NON_TRACEES_TITRE }}</p>
        <ul>
          <li v-for="row in modele.nonTracees.rows" :key="row.territory.id">
            <strong>{{ row.territory.nom }}</strong>
            <span v-if="row.reasons.length"> — {{ row.reasons.join(' · ') }}</span>
          </li>
        </ul>
      </div>
    </div>

    <p v-if="modele.sources.visible" class="cahier-evidence-source cahier-figure__sources">
      <template v-if="modele.sources.entries.length">
        {{ SOURCES_LABEL }} : {{ sourcesTexte(modele.sources.entries) }}
      </template>
      <template v-else>{{ FIGURE_SANS_SOURCE_TEXT }}</template>
    </p>
  </figure>
</template>

<style scoped>
.cahier-figure { display: grid; gap: var(--space-2); min-width: 0; margin: 0; }
.cahier-figure__barre { display: flex; align-items: start; justify-content: space-between; gap: var(--space-2); }
.cahier-figure__titre { min-width: 0; }
.cahier-figure :deep(.cahier-figure__titre-texte) { margin: 0; font: var(--type-figure-title); letter-spacing: normal; overflow-wrap: anywhere; }
.cahier-figure__retirer {
  display: grid;
  flex: none;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--red);
  opacity: 0;
  cursor: pointer;
}
.cahier-figure:hover .cahier-figure__retirer,
.cahier-figure:focus-within .cahier-figure__retirer { opacity: 1; }
.cahier-figure__reglages {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  opacity: 0;
  transition: opacity 120ms ease;
}
.cahier-figure:hover .cahier-figure__reglages,
.cahier-figure:focus-within .cahier-figure__reglages { opacity: 1; }
.cahier-figure__reglages-titre { color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.cahier-figure__reglage {
  padding: 0.15rem 0.45rem;
  border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent);
  border-radius: 0;
  background: transparent;
  color: var(--cahier-default);
  font: var(--type-figure-legend);
  cursor: pointer;
}
.cahier-figure__reglage[aria-pressed="true"] { border-color: var(--red); color: var(--red); }
.cahier-figure__reglage:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.cahier-figure__axes { display: grid; gap: var(--space-2); padding: var(--space-2); border: 1px solid var(--red-soft); }
.cahier-figure__axe { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-2); align-items: center; }
.cahier-figure__axe-label { grid-column: 1 / -1; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.cahier-figure__axe-champ { min-height: 2.25rem; padding: 0.3rem 0.45rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); border-radius: 0; background: transparent; color: inherit; font: 400 0.9375rem/1.35 var(--font-body); }
.cahier-figure__axe-champ:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.cahier-figure__axe-reset, .cahier-figure__axes-reset { padding: 0; border: 0; background: transparent; color: var(--red); font: 500 0.8125rem/1.4 var(--font-body); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.cahier-figure__axes-reset { justify-self: start; }
.cahier-figure__nuage { min-width: 0; }
.cahier-figure :deep(.cahier-figure-axis-title) { white-space: normal; overflow-wrap: anywhere; text-align: center; }
.cahier-figure :deep(.cahier-figure-axis-title--x) { max-width: calc(100% - 2rem); }
.cahier-figure :deep(.cahier-figure-axis-title--y) { max-width: 70%; max-height: 60%; }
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
.cahier-figure__nontracees { display: grid; gap: var(--space-1); }
.cahier-figure__nontracees-bouton { justify-self: start; padding: 0; border: 0; background: transparent; color: var(--red); font: 500 0.8125rem/1.4 var(--font-body); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.cahier-figure__nontracees-liste { padding: var(--space-2); border-left: 2px solid var(--red-soft); }
.cahier-figure__nontracees-titre { margin: 0 0 var(--space-1); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.cahier-figure__nontracees-liste ul { display: grid; gap: 0.2rem; margin: 0; padding: 0; list-style: none; color: var(--cahier-default); font: var(--type-figure-legend); }
.cahier-figure__nontracees-liste li { overflow-wrap: anywhere; }
.cahier-figure__sources { margin: 0; }
@media (hover: none) {
  .cahier-figure__retirer, .cahier-figure__reglages { opacity: 1; }
}
</style>
<style>
@import "@/fiche/prototype/cahierEvidenceSource.css";
</style>
