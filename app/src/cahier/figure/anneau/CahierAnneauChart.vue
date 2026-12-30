<script setup lang="ts">
/**
 * L'Anneau rendu à partir de son modèle (#1575, groupes #1581) : la marque
 * prépare ses groupes d'anneaux, ses parts, ses couleurs et ses infobulles ;
 * le composant de dessin `CahierDonutChart` ne fait que tracer (sans légende
 * interne : la légende de la Figure reste la seule). Partagé par Modifier
 * (`FigureNodeView`) et l'Aperçu / lecture (`DocumentRenderer`), et par la
 * toile du panneau.
 */
import { computed } from 'vue'

import type { CahierTooltipRow } from '@/fiche/cahierFigureGrammaire'
import {
  FIGURE_ANNEAU_PARTS_SANS_VALEUR_LABEL, FIGURE_ANNEAU_RESTE_AVEC_ABSENCE_LABEL,
  FIGURE_ANNEAU_RESTE_LABEL, FIGURE_RETENTER_LABEL,
  figureAnneauDescriptionLabel, figureAnneauPartDuTourLabel,
  figurePourcentageLabel, figureValeurIndisponibleLabel,
} from '@/cahier/content'
import type { HauteurFigure } from '@/cahier/document'
import type { FigureSpacing } from '@/cahier/figure/types'
import { ecartHauteurDessinFigure } from '@/cahier/figure/espacement'
import type {
  FigureAnneauModel, FigureAnneauPartModel, FigureAnneauRingModel,
} from './types'
import CahierDonutChart from '../marks/CahierDonutChart.vue'
import {
  diametreAnneauAvecEcart, type CahierDonutGroupe, type CahierDonutReading, type CahierDonutRing,
} from '../marks/cahierDonut'

const props = withDefaults(defineProps<{
  anneau: FigureAnneauModel
  title?: string
  loading?: boolean
  /** L'échec de lecture des valeurs (#1653 round 3) : affiché avec « Réessayer ». */
  errorText?: string
  onReessayer?: () => void
  /** Hauteur de la Figure (Compacte / Normale / Haute) : règle le diamètre de l'anneau (#1595). */
  height?: HauteurFigure
  /** Densité résolue (#1613) : le respir du dessin s'ajoute à la Hauteur, sans la remplacer. */
  espacement?: FigureSpacing
  /** Diamètre explicite ; sans lui, la Hauteur de la Figure donne le diamètre. */
  size?: string
  selectable?: boolean
  selectedKeys?: readonly string[]
}>(), {
  title: '',
  loading: false,
  errorText: '',
  height: 'normal',
  espacement: 'normal',
  selectable: false,
  selectedKeys: () => [],
})

const diametre = computed(() => props.size
  ?? diametreAnneauAvecEcart(props.height, ecartHauteurDessinFigure(props.espacement)))

const emit = defineEmits<{
  selectSegment: [key: string, modifs: { ctrl: boolean; shift: boolean }]
  toucheSegment: [key: string, touche: ' ' | 'Enter' | 'ArrowUp' | 'ArrowDown', modifs: { shift: boolean }]
  clicAilleurs: []
}>()

const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function valeurTexte(valeur: number | null, unite: string | null, raison: string | null): string {
  if (valeur === null) return figureValeurIndisponibleLabel(raison)
  return `${decimal.format(valeur)}${unite ? ` ${unite}` : ''}`
}
function pourcentageTexte(part: number | null): string {
  return part === null ? '' : figurePourcentageLabel(percent.format(part))
}

const groupesDessines = computed<CahierDonutGroupe[]>(() => props.anneau.groupes
  .map((groupe) => ({
    key: groupe.id,
    rings: groupe.rings
      .filter((ring) => ring.drawn)
      .map((ring): CahierDonutRing => ({
        key: ring.id,
        label: ring.label,
        total: ring.tourComplet,
        segments: ring.parts
          .filter((part) => part.value !== null && part.value > 0)
          .map((part) => ({
            key: part.occurrenceKey,
            partKey: part.key,
            label: part.cellLabel || part.label,
            value: part.value!,
            color: part.fill,
          })),
      })),
  }))
  .filter((groupe) => groupe.rings.length > 0))

function describe(partKey: string): CahierDonutReading | null {
  const occurrences: Array<{ ring: FigureAnneauRingModel; part: FigureAnneauPartModel }> = []
  for (const ring of props.anneau.rings) {
    if (!ring.drawn) continue
    const trouves = ring.parts.filter((candidate) => candidate.key === partKey)
    const plusieursDansAnneau = trouves.length > 1
    for (const part of trouves) {
      occurrences.push({ ring: { ...ring, label: plusieursDansAnneau && part.label ? `${ring.label} — ${part.label}` : ring.label }, part })
    }
  }
  if (!occurrences.length) return null
  const premiere = occurrences[0]!.part
  const rows: CahierTooltipRow[] = []
  const plusieursAnneaux = occurrences.length > 1
  for (const { ring, part } of occurrences) {
    const valeur = valeurTexte(part.value, part.unit, part.reason)
    const partTexte = part.share !== null ? ` · ${pourcentageTexte(part.share)}` : ''
    rows.push({
      label: plusieursAnneaux ? ring.label : figureAnneauPartDuTourLabel(ring.label),
      value: `${valeur}${partTexte}`,
      tone: 'neutral',
      markerColor: part.fill,
    })
    if (ring.remainder > 0.0001) {
      const labelReste = ring.remainderInclutAbsence
        ? `${FIGURE_ANNEAU_RESTE_AVEC_ABSENCE_LABEL}${ring.missingPartLabels.length ? ` : ${ring.missingPartLabels.join(' · ')}` : ''}`
        : FIGURE_ANNEAU_RESTE_LABEL
      rows.push({
        label: plusieursAnneaux ? `${ring.label} — ${labelReste}` : labelReste,
        value: pourcentageTexte(ring.remainder * 100),
        tone: 'neutral',
      })
    }
  }
  return {
    title: premiere.cellLabel || premiere.label || partKey,
    ...(plusieursAnneaux ? { subtitle: occurrences.map(({ ring }) => ring.label).join(' · ') } : {}),
    rows,
  }
}

/** Les anneaux non dessinés, dits à leur place, et les parts sans valeur d'un anneau dessiné. */
const notes = computed<Array<{ key: string; texte: string }>>(() => {
  const out: Array<{ key: string; texte: string }> = []
  for (const ring of props.anneau.rings) {
    if (ring.reason) {
      out.push({ key: `${ring.id}:raison`, texte: `${ring.label} : ${ring.reason}` })
    }
    if (ring.drawn && ring.remainderInclutAbsence && ring.missingPartLabels.length) {
      out.push({
        key: `${ring.id}:absences`,
        texte: `${ring.label} — ${FIGURE_ANNEAU_PARTS_SANS_VALEUR_LABEL} : ${ring.missingPartLabels.join(' · ')}`,
      })
    }
  }
  return out
})

const vide = computed(() => !props.anneau.rings.some((ring) => ring.parts.length > 0))
const unite = computed(() => props.anneau.unit)
const nombreParts = computed(() => props.anneau.rings.reduce((somme, ring) => somme + ring.parts.length, 0))
const ariaLabel = computed(() => figureAnneauDescriptionLabel(
  props.title,
  props.anneau.rings.length,
  nombreParts.value,
  unite.value,
  props.anneau.toutesIndisponibles,
))
</script>

<template>
  <div class="cahier-anneau">
    <CahierDonutChart
      v-if="!vide"
      :title="ariaLabel"
      :groupes="groupesDessines"
      :describe="describe"
      :size="diametre"
      :selectable="props.selectable"
      :selected-keys="props.selectedKeys"
      @select-segment="(key, modifs) => emit('selectSegment', key, modifs)"
      @touche-segment="(key, touche, modifs) => emit('toucheSegment', key, touche, modifs)"
      @clic-ailleurs="emit('clicAilleurs')"
    />
    <!-- L'erreur propre à la figure se dit même quand des parts existent (un filtre refusé les laisse sans valeur) ; le texte « vide » seulement sans part. -->
    <p v-if="!props.loading && (props.errorText || (vide && props.anneau.emptyText))" class="cahier-anneau__vide" :role="props.errorText ? 'alert' : 'status'">
      {{ props.errorText || props.anneau.emptyText }}
      <button v-if="props.errorText && props.onReessayer" type="button" class="bouton-reessayer" @click="props.onReessayer()">{{ FIGURE_RETENTER_LABEL }}</button>
    </p>
    <ul v-if="notes.length" class="cahier-anneau__notes" role="status">
      <li v-for="note in notes" :key="note.key">{{ note.texte }}</li>
    </ul>
  </div>
</template>

<style scoped>
.cahier-anneau { display: grid; gap: var(--space-2); min-width: 0; }
.cahier-anneau__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.bouton-reessayer {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--accent-primary);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.bouton-reessayer:hover { color: var(--accent-hover); }
.bouton-reessayer:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.cahier-anneau__notes { margin: 0; padding: 0; list-style: none; display: grid; gap: var(--space-1); color: var(--text-secondary); font: var(--type-figure-legend); }
</style>
