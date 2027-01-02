<script setup lang="ts">
/**
 * La toile de Courbe (#1471) : une maquette vivante de la Figure.
 *
 * Le dessin est le même composant que la Figure rendue (`CahierLineChart`), en
 * petit et interactif : cliquer une série (sur le dessin ou dans sa liste) la
 * sélectionne ; « + » au bout de l'axe prépare une série de plus. Le panneau
 * règle la série choisie : nom, territoire (menu partagé), changer
 * l'indicateur (même axe, même unité), monter/descendre, retirer. L'alpha
 * vit dans l'onglet Territoire(s) (#1489).
 */
import { computed, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, Repeat, Trash2 } from 'lucide-vue-next'
import AppIcon from '@/components/AppIcon.vue'

import {
  FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_BARRES_RETIRER_LABEL,
  FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL, FIGURE_COURBE_AJOUTER_LABEL,
  FIGURE_COURBE_CHANGER_CELLULE_LABEL, FIGURE_COURBE_CIBLE_NOUVELLE_TEXT,
  FIGURE_COURBE_DESCENDRE_LABEL, FIGURE_COURBE_HINT_TEXT, FIGURE_COURBE_LABEL,
  FIGURE_COURBE_LIBELLE_SERIE_LABEL, FIGURE_COURBE_MONTER_LABEL, figureCourbeAxeLabel,
  figureCourbeCibleRemplacementText, figureCourbeSerieLabel, figureTerritoireDeveloppeResumeLabel,
  figureUniteLabel,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import MenuTerritoire from '@/cahier/MenuTerritoire.vue'
import CahierLineChart from '@/cahier/figure/marks/CahierLineChart.vue'
import CahierColourScaleLegend from '@/cahier/figure/CahierColourScaleLegend.vue'
import CahierFigureLegend from '@/fiche/prototype/CahierFigureLegend.vue'
import type { FigureColourLegend, FigureLegendEntry } from '@/cahier/figure/core/types'
import {
  definirLibelleSerie, definirTerritoireSerie, deplacerSerie, retirerSerie,
} from '@/cahier/figure/courbe/brouillon'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FigureCourbeModel, FigureCourbeSerieModel, FigureCourbeSpec } from '@/cahier/figure/courbe/types'
import { idSerie } from '@/cahier/figure/courbe/types'
import type { FigureTerritoryBinding } from '@/cahier/figure/barres/types'
import { hauteurDessinFigurePx } from '@/cahier/figure/marks/cahierScatterGeometry'
import { stylesFigureReduite } from '@/cahier/figure/dialogue/toile'
import { HAUTEUR_FIGURE_DEFAUT, type AlignementFigure, type HauteurFigure } from '@/cahier/document'
import type { FigureSpacing } from '@/cahier/figure/types'
import { idParentModele, libelleTerritoireBinding } from '@/cahier/figure/core/generateur'
import { nomSerieEcrite } from '@/cahier/figure/core/noms'

const props = defineProps<{
  spec: FigureCourbeSpec
  modele: FigureCourbeModel | null
  reference: readonly Territoire[]
  cahier: Territoire | null
  discovery?: readonly FigureDiscoveryResource[]
  unite: string | null
  axeLibelle: string | null
  loading: boolean
  /** La série que le prochain choix de Cellule remplira. */
  cible: { kind: 'nouvelle' } | { kind: 'cellule'; serieId: string }
  /** Le palier de hauteur de la Figure éditée (#1663 revue round 5) : la toile dessine à la hauteur de la page (défaut Normal, loi des facettes de rendu). */
  hauteurFigure?: HauteurFigure
  /** L'alignement du Brouillon (#1666) : marges de la page sur la boîte de la toile. */
  alignementFigure?: AlignementFigure
  /** La densité résolue de la Figure éditée : son écart s'ajoute au palier, comme en page. */
  espacement?: FigureSpacing
  /**
   * La figure réduite (#1663 revue round 10) : SEUL le dessin est disposé à la
   * largeur réelle puis réduit (`data-figure-contenu`, mesuré par l'hôte) ;
   * en-tête et panneau restent à 1:1 hors du transform.
   */
  largeurFigurePx?: number
  echelleFigure?: number
  largeurFigureReduitePx?: number
  hauteurFigureReduitePx?: number
  /** La légende du Brouillon (#1666) : seulement si l'élément `figureLegend` est présent (même présence que la page). */
  legendPresent?: boolean
  legendEntries?: readonly FigureLegendEntry[]
  legendMarkColors?: Readonly<Record<string, string>>
  colourLegend?: FigureColourLegend | null
}>()

const emit = defineEmits<{
  'update:spec': [spec: FigureCourbeSpec]
  ajouter: []
  changerCellule: [serieId: string]
  /**
   * Un clic sur une série DU DESSIN (#1488 restauré, #1663 revue round 5) :
   * la série écrite désignée (un membre généré désigne sa parente) bascule la
   * sélection Territoire(s), portée par le contrôleur comme les segments des
   * Barres et les parts de l'Anneau.
   */
  selection: [serieId: string]
}>()

const stylesFigure = computed(() => stylesFigureReduite({
  largeurReellePx: props.largeurFigurePx ?? 0,
  largeurReduitePx: props.largeurFigureReduitePx ?? 0,
  hauteurReduitePx: props.hauteurFigureReduitePx ?? 0,
  echelle: props.echelleFigure ?? 1,
  alignement: props.alignementFigure,
}))

const MODELE_VIDE: FigureCourbeModel = {
  axe: null, axeLabel: null, axeUnit: null, axisValues: [], axisLabels: [], axisAutoLabels: [], inclineLabels: false,
  repere: null, nameSource: 'cellule', colourSource: 'cellule', points: false, sharedName: '', unit: null,
  minimum: 0, maximum: 1, ticks: [0, 1], series: [], legend: [], emptyText: null, toutesIndisponibles: true,
}

const modeleAffiche = computed<FigureCourbeModel>(() => props.modele ?? MODELE_VIDE)
const idsDesSeries = (): string[] => props.spec.series.map((serie, index) => idSerie(serie, index))
const selection = ref<string | null>(null)
watch(
  () => idsDesSeries(),
  (ids, anciens) => {
    if (!ids.length) { selection.value = null; return }
    if (anciens) {
      const nouvelles = ids.filter((id) => !anciens.includes(id))
      if (nouvelles.length) { selection.value = nouvelles[nouvelles.length - 1]!; return }
      if (selection.value && !ids.includes(selection.value)) selection.value = null
      return
    }
    if (selection.value && !ids.includes(selection.value)) selection.value = null
  },
  { immediate: true },
)

const indexChoisi = computed(() => (selection.value === null
  ? -1
  : props.spec.series.findIndex((serie, index) => idSerie(serie, index) === selection.value)))
const serieChoisie = computed(() => (indexChoisi.value < 0 ? null : props.spec.series[indexChoisi.value] ?? null))
const modeleChoisi = computed(() => (selection.value === null || !props.modele
  ? null
  : props.modele.series.find((serie) => serie.id === selection.value) ?? null))
const nomChoisi = computed(() => (selection.value === null
  ? { nom: '', nomAutomatique: '' }
  : nomSerieEcrite(props.spec, props.modele, selection.value, {
    discovery: props.discovery,
    repli: figureCourbeSerieLabel(Math.max(1, indexChoisi.value + 1)),
  })))
const membresGeneres = computed<FigureCourbeSerieModel[]>(() => (selection.value === null
  ? []
  : (props.modele?.series ?? []).filter((serie) => serie.generatedBy === selection.value)))

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string { return nombre.format(valeur) }

const valeurDerivee = computed(() => {
  const serie = modeleChoisi.value
  if (!serie) return null
  const presentes = serie.points.filter((point) => point.value !== null)
  return presentes.length ? `${format(presentes[presentes.length - 1]!.value!)}${serie.points[0]?.unit ? ` ${serie.points[0]!.unit}` : ''}` : null
})

const resumeDeveloppe = computed<string | null>(() => {
  const binding = serieChoisie.value?.territory
  if (!binding || binding.kind !== 'generator') return null
  const membres = membresGeneres.value
  if (!membres.length) {
    return props.loading ? '…' : figureTerritoireDeveloppeResumeLabel(0, binding.level)
  }
  const sansValeur = membres.filter((serie) => serie.missing).length
  return figureTerritoireDeveloppeResumeLabel(membres.length, binding.level, sansValeur)
})

const valeurEntete = computed<string>(() => resumeDeveloppe.value
  ?? valeurDerivee.value
  ?? (props.loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL))

function nomListeSerie(serie: FigureCourbeSpec['series'][number], index: number): string {
  const id = idSerie(serie, index)
  return nomSerieEcrite(props.spec, props.modele, id, {
    discovery: props.discovery,
    repli: serie.cell.resource,
  }).nom || serie.cell.resource
}

function surSelection(id: string): void {
  // Un membre généré (#1487) sélectionne sa série parente, seule unité éditable.
  selection.value = idParentModele(props.modele?.series, id)
}

/** Clic sur le dessin : sélection d'édition ET bascule Territoire(s) (#1488). */
function surSelectionDessin(id: string): void {
  surSelection(id)
  const parent = idParentModele(props.modele?.series, id)
  if (parent) emit('selection', parent)
}

function surNom(id: string, libelle: string | null): void {
  emit('update:spec', definirLibelleSerie(props.spec, id, libelle))
}

function surDeplacer(delta: -1 | 1): void {
  if (selection.value === null) return
  emit('update:spec', deplacerSerie(props.spec, selection.value, delta))
}

function surRetirer(): void {
  if (selection.value === null) return
  emit('update:spec', retirerSerie(props.spec, selection.value))
}

const menuOuvert = ref(false)
const menuAncre = ref<HTMLElement | null>(null)
function surTerritoire(binding: FigureTerritoryBinding): void {
  menuOuvert.value = false
  if (selection.value === null) return
  emit('update:spec', definirTerritoireSerie(props.spec, selection.value, binding))
}

function libelleTerritoire(binding: FigureTerritoryBinding): string {
  return libelleTerritoireBinding(binding, props.reference)
}

const noteCible = computed(() => {
  const cible = props.cible
  if (cible.kind !== 'cellule') return FIGURE_COURBE_CIBLE_NOUVELLE_TEXT
  const nom = props.modele?.series.find((serie) => serie.id === cible.serieId)?.name
  return figureCourbeCibleRemplacementText(nom)
})
</script>

<template>
  <div class="courbe-canvas" data-courbe-canvas>
    <!-- Épinglable sur téléphone (#1663 revue round 12) : en-tête + figure en tête ; liste et panneau défilent dessous. -->
    <div class="canvas-epingle">
    <div class="courbe-canvas__entete" data-figure-outils>
      <span class="courbe-canvas__axe" data-axe>
        {{ axeLibelle ? figureCourbeAxeLabel(axeLibelle) : FIGURE_COURBE_LABEL }}
      </span>
      <p class="courbe-canvas__unite" data-unite>{{ figureUniteLabel(unite) }}</p>
    </div>

    <!-- Même frontière que la page : le dessin est un objet, jamais un lieu de caret.
         Seul ce dessin entre dans le transform de réduction (#1663 revue round 10). -->
    <div class="canvas-figure" :style="stylesFigure.boite">
      <div class="canvas-figure__contenu" data-figure-contenu :style="stylesFigure.contenu">
        <div class="courbe-canvas__dessin" data-dessin contenteditable="false">
      <CahierLineChart
        :courbe="modeleAffiche"
        :height="props.hauteurFigure ?? HAUTEUR_FIGURE_DEFAUT"
        :height-px="hauteurDessinFigurePx(props.hauteurFigure ?? HAUTEUR_FIGURE_DEFAUT, props.espacement)"
        mode="lecteur"
        interactive
        toile
        :loading="loading"
        :selected-serie="selection"
        @select-serie="surSelectionDessin"
        @add-serie="emit('ajouter')"
      />
        </div>
        <!-- La légende du Brouillon (#1666) : échelle ou entrées du modèle, seulement si l'élément est présent. -->
        <CahierColourScaleLegend v-if="legendPresent && colourLegend" :legend="colourLegend" />
        <CahierFigureLegend v-else-if="legendPresent && legendEntries?.length" :entries="legendEntries" :mark-colors="legendMarkColors" />

      </div>
    </div>
    </div>

    <ul v-if="spec.series.length" class="courbe-canvas__liste" data-liste-series>
      <li v-for="(serie, index) in spec.series" :key="idSerie(serie, index)">
        <button
          type="button"
          class="courbe-canvas__item"
          :data-serie-item="idSerie(serie, index)"
          :aria-pressed="selection === idSerie(serie, index)"
          @click="surSelection(idSerie(serie, index))"
        >
          <span
            class="courbe-canvas__pastille"
            :style="{ background: modele?.series.find((s) => s.id === idSerie(serie, index))?.color ?? 'currentColor' }"
            aria-hidden="true"
          />
          <span class="courbe-canvas__item-nom">{{ nomListeSerie(serie, index) }}</span>
          <span
            v-if="modele?.series.find((s) => s.id === idSerie(serie, index))?.missing"
            class="courbe-canvas__item-absent"
          >{{ loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL }}</span>
        </button>
      </li>
    </ul>

    <section
      v-if="serieChoisie && selection !== null"
      class="toile-panneau"
      data-panneau
      :aria-label="figureCourbeSerieLabel(indexChoisi + 1)"
    >
      <header class="courbe-canvas__panneau-entete">
        <span class="courbe-canvas__panneau-titre">{{ nomChoisi.nom || figureCourbeSerieLabel(indexChoisi + 1) }}</span>
        <span class="courbe-canvas__panneau-valeur" data-valeur>{{ valeurEntete }}</span>
      </header>
      <label class="courbe-canvas__nom">
        <span>{{ FIGURE_COURBE_LIBELLE_SERIE_LABEL }}</span>
        <input
          type="text"
          data-libelle-serie
          maxlength="120"
          :value="nomChoisi.nom"
          :placeholder="nomChoisi.nomAutomatique"
          :aria-label="FIGURE_COURBE_LIBELLE_SERIE_LABEL"
          @change="surNom(selection, ($event.target as HTMLInputElement).value)"
        />
      </label>
      <span class="courbe-canvas__territoire">
        <button
          type="button"
          class="courbe-canvas__territoire-bouton"
          data-territoire-declencheur
          aria-haspopup="menu"
          :aria-expanded="menuOuvert"
          :aria-label="`Territoire : ${libelleTerritoire(serieChoisie.territory)}`"
          @click="menuAncre = $event.currentTarget as HTMLElement; menuOuvert = !menuOuvert"
        >{{ libelleTerritoire(serieChoisie.territory) }}</button>
        <MenuTerritoire
          v-if="menuOuvert"
          :territoires="reference"
          teleporte
          :ancre="menuAncre"
          :libelle-cahier="`${FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL}${cahier ? ` (${cahier.nom})` : ''}`"
          :cahier-actif="serieChoisie.territory.kind === 'cahier'"
          :actif="serieChoisie.territory.kind === 'fixed' ? serieChoisie.territory.id : null"
          @choisir-cahier="surTerritoire({ kind: 'cahier' })"
          @choisir="(territoire: Territoire) => surTerritoire({ kind: 'fixed', type: territoire.type, id: territoire.territoire })"
          @fermer="menuOuvert = false"
        />
      </span>
      <div class="courbe-canvas__actions">
        <button type="button" class="courbe-canvas__action" data-changer-cellule @click="emit('changerCellule', selection)">
          <AppIcon :icone="Repeat" :taille="14" />{{ FIGURE_COURBE_CHANGER_CELLULE_LABEL }}
        </button>
        <button
          type="button"
          class="courbe-canvas__action"
          data-monter-serie
          :disabled="indexChoisi <= 0"
          :aria-label="FIGURE_COURBE_MONTER_LABEL"
          @click="surDeplacer(-1)"
        ><AppIcon :icone="ArrowUp" :taille="14" />{{ FIGURE_COURBE_MONTER_LABEL }}</button>
        <button
          type="button"
          class="courbe-canvas__action"
          data-descendre-serie
          :disabled="indexChoisi >= spec.series.length - 1"
          :aria-label="FIGURE_COURBE_DESCENDRE_LABEL"
          @click="surDeplacer(1)"
        ><AppIcon :icone="ArrowDown" :taille="14" />{{ FIGURE_COURBE_DESCENDRE_LABEL }}</button>
        <button
          type="button"
          class="courbe-canvas__action courbe-canvas__action--danger"
          :data-retirer-serie="selection"
          :aria-label="`${FIGURE_BARRES_RETIRER_LABEL} ${nomChoisi.nom}`"
          @click="surRetirer"
        ><AppIcon :icone="Trash2" :taille="14" />{{ FIGURE_BARRES_RETIRER_LABEL }}</button>
      </div>
    </section>
    <p v-else class="courbe-canvas__hint">{{ FIGURE_COURBE_HINT_TEXT }}</p>

    <button
      v-if="cible.kind === 'nouvelle'"
      type="button"
      class="courbe-canvas__ajouter"
      data-ajouter-serie-bouton
      @click="emit('ajouter')"
    >{{ FIGURE_COURBE_AJOUTER_LABEL }}</button>

    <p class="courbe-canvas__cible" aria-live="polite">{{ noteCible }}</p>
  </div>
</template>

<style scoped>
/* Sans cadre (#1663 revue round 5) : même zone que les autres marques. */
.courbe-canvas { display: grid; gap: var(--space-2, 8px); min-width: 0; }
.courbe-canvas__entete { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.courbe-canvas__axe { font: 600 0.85rem/1.3 var(--font-body); }
.courbe-canvas__unite { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.courbe-canvas__dessin { min-width: 0; }
/* La liste des séries (#1663 revue round 8) : lignes du catalogue des tiroirs —
   filet fin, survol teinté, sélection lavée, nom en 500. */
.courbe-canvas__liste { min-width: 0; list-style: none; margin: 0; padding: 0; display: grid; gap: 0; }
.courbe-canvas__item { width: 100%; display: flex; align-items: center; gap: 6px; min-height: 2.4rem; padding: var(--space-2) var(--space-1); border: 0; border-top: 1px solid var(--red-soft); background: transparent; color: inherit; font: 500 0.9rem/1.3 var(--font-body); cursor: pointer; text-align: left; }
.courbe-canvas__item:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.courbe-canvas__item:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.courbe-canvas__item[aria-pressed="true"] { background: color-mix(in srgb, var(--ink) 8%, transparent); }
.courbe-canvas__item-nom { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.courbe-canvas__item-absent { color: var(--text-secondary); font: var(--type-figure-legend); white-space: nowrap; }
.courbe-canvas__pastille { width: 10px; height: 3px; border-radius: 2px; flex: 0 0 auto; }
.courbe-canvas__panneau-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.courbe-canvas__panneau-titre { font: 600 0.9rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 8rem; }
.courbe-canvas__panneau-valeur { font: 600 0.85rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.courbe-canvas__nom { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font: var(--type-figure-legend); color: var(--text-secondary); }
.courbe-canvas__nom input { flex: 1 1 10rem; min-width: 0; min-height: 2.4rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.courbe-canvas__territoire { position: relative; display: inline-flex; align-items: center; min-width: 0; max-width: 100%; flex: 0 1 auto; }
.courbe-canvas__territoire-bouton { max-width: 14rem; min-height: 1.8rem; padding: 0 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.courbe-canvas__actions { display: flex; flex-wrap: wrap; gap: 4px; }
.courbe-canvas__action { display: inline-flex; align-items: center; gap: 6px; min-height: 1.8rem; padding: 0.25rem 0.45rem; border: 0; background: transparent; color: var(--text-secondary); font: 500 0.82rem/1.2 var(--font-body); cursor: pointer; white-space: nowrap; }
.courbe-canvas__action--danger { color: var(--red); }
.courbe-canvas__action:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 5%, transparent); color: var(--red); }
.courbe-canvas__action:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.courbe-canvas__action:disabled { opacity: 0.45; cursor: not-allowed; }
.courbe-canvas__action[aria-pressed="true"] { background: var(--ink); color: var(--paper); }
.courbe-canvas__ajouter { display: inline-flex; align-items: center; gap: 6px; justify-self: start; min-height: 2rem; padding: 0.25rem 0.45rem; border: 0; background: transparent; color: var(--text-secondary); font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.courbe-canvas__ajouter:hover { color: var(--red); text-decoration: underline; }
.courbe-canvas__ajouter:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.courbe-canvas__hint, .courbe-canvas__cible { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
@media (max-width: 760px) {
  /* Sans boîte sur téléphone (#1663 revue round 13) : l'ensemble épinglable reste collé sur tout le défilement du corps. */
  .courbe-canvas { display: contents; }
  .courbe-canvas__territoire { flex: 1 1 9rem; }
  .courbe-canvas__territoire-bouton { width: 100%; max-width: 100%; text-align: left; }
}
</style>
