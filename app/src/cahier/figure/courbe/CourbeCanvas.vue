<script setup lang="ts">
/**
 * La toile de Courbe (#1471) : une maquette vivante de la Figure.
 *
 * Le dessin est le même composant que la Figure rendue (`CahierLineChart`), en
 * petit et interactif : cliquer une série (sur le dessin ou dans sa liste) la
 * sélectionne ; « + » au bout de l'axe prépare une série de plus. Le panneau
 * règle la série choisie : nom, territoire (menu partagé), demi-teinte,
 * changer l'indicateur (même axe, même unité), monter/descendre, retirer.
 */
import { computed, ref, watch } from 'vue'
import { ChartLine } from 'lucide-vue-next'

import {
  FIGURE_BARRES_DEMI_TEINTE_LABEL, FIGURE_BARRES_NON_DISPONIBLE_LABEL, FIGURE_BARRES_RETIRER_LABEL,
  FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL, FIGURE_COURBE_AJOUTER_LABEL,
  FIGURE_COURBE_CHANGER_CELLULE_LABEL, FIGURE_COURBE_CIBLE_NOUVELLE_TEXT,
  FIGURE_COURBE_DESCENDRE_LABEL, FIGURE_COURBE_HINT_TEXT, FIGURE_COURBE_LABEL,
  FIGURE_COURBE_LIBELLE_SERIE_LABEL, FIGURE_COURBE_MONTER_LABEL, FIGURE_COURBE_POPULATION_LABEL,
  FIGURE_COURBE_POPULATION_NIVEAU_LABEL, FIGURE_COURBE_POPULATION_NIVEAU_PLACEHOLDER,
  FIGURE_COURBE_POPULATION_NOTE, figureCourbeAxeLabel, figureCourbeCibleRemplacementText,
  figureCourbePopulationLabel, figureCourbeSerieLabel, figureUniteLabel,
} from '@/cahier/content'
import { NOMS_TYPES } from '@/fiche/onglets'
import type { Territoire } from '@/payload/types'
import MenuTerritoire from '@/cahier/MenuTerritoire.vue'
import CahierLineChart from '@/cahier/figure/marks/CahierLineChart.vue'
import {
  definirDemiTeinte, definirLibelleSerie, definirTerritoireSerie, deplacerSerie, retirerSerie,
} from '@/cahier/figure/courbe/brouillon'
import type {
  FigureCourbeModel, FigureCourbeSerieModel, FigureCourbeSpec, FigureCourbeTerritoryBinding,
} from '@/cahier/figure/courbe/types'
import { idSerie } from '@/cahier/figure/courbe/types'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { FIGURE_LEVELS, type FigureCourbeSerie, type FigureLevel } from '@/cahier/figure/types'

const props = withDefaults(defineProps<{
  spec: FigureCourbeSpec
  modele: FigureCourbeModel | null
  reference: readonly Territoire[]
  cahier: Territoire | null
  unite: string | null
  axeLibelle: string | null
  loading: boolean
  /** La série que le prochain choix de Cellule remplira. */
  cible: { kind: 'nouvelle' } | { kind: 'cellule'; serieId: string }
  /** La découverte producteur : les niveaux autorisés d'une Cellule pour une population (#1472). */
  discovery?: readonly FigureDiscoveryResource[]
}>(), { discovery: () => [] })

const emit = defineEmits<{
  'update:spec': [spec: FigureCourbeSpec]
  ajouter: []
  changerCellule: [serieId: string]
}>()

const MODELE_VIDE: FigureCourbeModel = {
  axe: null, axeLabel: null, axeUnit: null, axisValues: [], axisLabels: [], inclineLabels: false,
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
const modeleChoisi = computed(() => {
  if (selection.value === null || !props.modele) return null
  return props.modele.series.find((serie) => serie.id === selection.value)
    ?? props.modele.series.find((serie) => serie.generatedBy?.serieId === selection.value)
    ?? null
})
/** La série choisie se déploie-t-elle en population de territoires (#1472) ? */
const estPopulation = computed(() => serieChoisie.value?.territory.kind === 'population')
/** Population sans niveau délibérément choisi : le select reste vide sur son placeholder. */
const populationSansNiveau = computed(() => {
  const liaison = serieChoisie.value?.territory
  return liaison?.kind === 'population' && !liaison.level
})
/** Les lignes rendues d'une entrée de spec : une seule pour une explicite, une par membre pour une population. */
function lignesEntree(serie: FigureCourbeSerie, index: number): FigureCourbeSerieModel[] {
  const id = idSerie(serie, index)
  return (props.modele?.series ?? []).filter((ligne) => (serie.territory.kind === 'population'
    ? ligne.generatedBy?.serieId === id
    : ligne.id === id))
}
function infoEntree(serie: FigureCourbeSerie, index: number): {
  nom: string; color: string; missing: boolean
} {
  const lignes = lignesEntree(serie, index)
  const premiere = lignes[0]
  if (serie.territory.kind === 'population') {
    return {
      nom: premiere?.cellLabel ?? serie.cell.resource,
      color: premiere?.color ?? 'currentColor',
      missing: lignes.length > 0 && lignes.every((ligne) => ligne.missing),
    }
  }
  return {
    nom: premiere?.name ?? serie.cell.resource,
    color: premiere?.color ?? 'currentColor',
    missing: premiere?.missing ?? false,
  }
}
/** Les niveaux offerts à une population : les `allowed_levels` déclarés de la Cellule, toutes sinon. */
const niveauxPossibles = computed<FigureLevel[]>(() => {
  const cell = serieChoisie.value?.cell
  const ressource = cell ? props.discovery.find((r) => r.resource_id === cell.resource) : undefined
  const autorises = (ressource?.allowed_levels ?? [])
    .filter((niveau): niveau is FigureLevel => (FIGURE_LEVELS as readonly string[]).includes(niveau))
  return autorises.length ? autorises : [...FIGURE_LEVELS]
})
/** Le compte live des membres : une ligne générée par membre retenu (#1472). */
const membresPopulation = computed(() => {
  if (selection.value === null || !props.modele) return null
  return props.modele.series.filter((serie) => serie.generatedBy?.serieId === selection.value).length
})
const compteMembresTexte = computed(() => {
  const liaison = serieChoisie.value?.territory
  if (liaison?.kind !== 'population' || !liaison.level) return ''
  if (membresPopulation.value === null) return '…'
  return figureCourbePopulationLabel(membresPopulation.value, liaison.level)
})
const titrePanneau = computed(() => {
  if (estPopulation.value) return modeleChoisi.value?.cellLabel ?? serieChoisie.value?.cell.resource ?? ''
  return modeleChoisi.value?.name || figureCourbeSerieLabel(indexChoisi.value + 1)
})

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
function format(valeur: number): string { return nombre.format(valeur) }

const valeurDerivee = computed(() => {
  const serie = modeleChoisi.value
  if (!serie) return null
  const presentes = serie.points.filter((point) => point.value !== null)
  return presentes.length ? `${format(presentes[presentes.length - 1]!.value!)}${serie.points[0]?.unit ? ` ${serie.points[0]!.unit}` : ''}` : null
})

function surSelection(id: string): void { selection.value = id }

function surNom(id: string, libelle: string | null): void {
  emit('update:spec', definirLibelleSerie(props.spec, id, libelle))
}

function surDemiTeinte(): void {
  if (selection.value === null) return
  const active = serieChoisie.value?.demiTeinte ?? false
  emit('update:spec', definirDemiTeinte(props.spec, selection.value, !active))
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
function surTerritoire(binding: FigureCourbeTerritoryBinding): void {
  menuOuvert.value = false
  if (selection.value === null) return
  emit('update:spec', definirTerritoireSerie(props.spec, selection.value, binding))
}

/**
 * Le choix « Population » : avec un territoire du Cahier, le niveau démarre au
 * type de ce territoire s'il est autorisé ; SANS territoire, aucun défaut
 * (jamais Bretagne/région par surprise) — le niveau reste à choisir.
 */
function surPopulation(): void {
  if (selection.value === null) return
  const actuel = serieChoisie.value?.territory
  if (actuel?.kind === 'population') return
  const niveaux = niveauxPossibles.value
  const typeCahier = props.cahier?.type as FigureLevel | undefined
  const niveau = props.cahier
    ? (typeCahier && niveaux.includes(typeCahier) ? typeCahier : niveaux[0])
    : undefined
  emit('update:spec', definirTerritoireSerie(
    props.spec,
    selection.value,
    niveau ? { kind: 'population', level: niveau } : { kind: 'population' },
  ))
}

function surNiveauPopulation(event: Event): void {
  if (selection.value === null) return
  const brut = (event.target as HTMLSelectElement).value
  const level = (FIGURE_LEVELS as readonly string[]).includes(brut) ? brut as FigureLevel : undefined
  emit('update:spec', definirTerritoireSerie(
    props.spec,
    selection.value,
    level ? { kind: 'population', level } : { kind: 'population' },
  ))
}

function libelleTerritoire(binding: FigureCourbeTerritoryBinding): string {
  if (binding.kind === 'cahier') return FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL
  if (binding.kind === 'population') return FIGURE_COURBE_POPULATION_LABEL
  return props.reference.find((t) => t.type === binding.type && t.territoire === binding.id)?.nom ?? binding.id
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
    <div class="courbe-canvas__entete">
      <span class="courbe-canvas__axe" data-axe>
        {{ axeLibelle ? figureCourbeAxeLabel(axeLibelle) : FIGURE_COURBE_LABEL }}
      </span>
      <p class="courbe-canvas__unite" data-unite>{{ figureUniteLabel(unite) }}</p>
    </div>

    <!-- Même frontière que la page : le dessin est un objet, jamais un lieu de caret. -->
    <div class="courbe-canvas__dessin" data-dessin contenteditable="false">
      <CahierLineChart
        :courbe="modeleAffiche"
        height="normal"
        :height-px="170"
        mode="lecteur"
        interactive
        toile
        :loading="loading"
        :selected-serie="selection"
        @select-serie="surSelection"
        @add-serie="emit('ajouter')"
      />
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
            :style="{ background: infoEntree(serie, index).color }"
            aria-hidden="true"
          />
          <span class="courbe-canvas__item-nom">{{ infoEntree(serie, index).nom }}</span>
          <span
            v-if="infoEntree(serie, index).missing"
            class="courbe-canvas__item-absent"
          >{{ loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL }}</span>
        </button>
      </li>
    </ul>

    <section
      v-if="serieChoisie && selection !== null"
      class="courbe-canvas__panneau"
      data-panneau
      :aria-label="figureCourbeSerieLabel(indexChoisi + 1)"
    >
      <header class="courbe-canvas__panneau-entete">
        <ChartLine :size="14" aria-hidden="true" />
        <span class="courbe-canvas__panneau-titre">{{ titrePanneau }}</span>
        <span v-if="!estPopulation" class="courbe-canvas__panneau-valeur" data-valeur>
          {{ valeurDerivee ?? (loading ? '…' : FIGURE_BARRES_NON_DISPONIBLE_LABEL) }}
        </span>
        <span v-else-if="!populationSansNiveau" class="courbe-canvas__panneau-valeur" data-membres-population>
          {{ loading ? '…' : compteMembresTexte }}
        </span>
      </header>
      <label v-if="!estPopulation" class="courbe-canvas__nom">
        <span>{{ FIGURE_COURBE_LIBELLE_SERIE_LABEL }}</span>
        <input
          type="text"
          data-libelle-serie
          maxlength="120"
          :value="modeleChoisi?.name ?? ''"
          :placeholder="modeleChoisi?.defaultName ?? ''"
          :aria-label="FIGURE_COURBE_LIBELLE_SERIE_LABEL"
          @change="surNom(selection, ($event.target as HTMLInputElement).value)"
        />
      </label>
      <p v-else class="courbe-canvas__hint" data-note-population>{{ FIGURE_COURBE_POPULATION_NOTE }}</p>
      <div class="courbe-canvas__liaisons">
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
        <button
          type="button"
          class="courbe-canvas__action"
          data-rattachement-population
          :aria-pressed="estPopulation"
          @click="surPopulation"
        >{{ FIGURE_COURBE_POPULATION_LABEL }}</button>
        <label v-if="estPopulation && serieChoisie.territory.kind === 'population'" class="courbe-canvas__niveau">
          <span>{{ FIGURE_COURBE_POPULATION_NIVEAU_LABEL }}</span>
          <select
            data-niveau-population
            :value="serieChoisie.territory.level ?? ''"
            :aria-label="FIGURE_COURBE_POPULATION_NIVEAU_LABEL"
            @change="surNiveauPopulation"
          >
            <option v-if="!serieChoisie.territory.level" value="" disabled>
              {{ FIGURE_COURBE_POPULATION_NIVEAU_PLACEHOLDER }}
            </option>
            <option v-for="niveau in niveauxPossibles" :key="niveau" :value="niveau">{{ NOMS_TYPES[niveau] }}</option>
          </select>
        </label>
      </div>
      <div class="courbe-canvas__actions">
        <button type="button" class="courbe-canvas__action" data-changer-cellule @click="emit('changerCellule', selection)">
          {{ FIGURE_COURBE_CHANGER_CELLULE_LABEL }}
        </button>
        <button
          v-if="!estPopulation"
          type="button"
          class="courbe-canvas__action"
          data-demi-teinte
          :aria-pressed="serieChoisie.demiTeinte ?? false"
          @click="surDemiTeinte"
        >{{ FIGURE_BARRES_DEMI_TEINTE_LABEL }}</button>
        <button
          type="button"
          class="courbe-canvas__action"
          data-monter-serie
          :disabled="indexChoisi <= 0"
          :aria-label="FIGURE_COURBE_MONTER_LABEL"
          @click="surDeplacer(-1)"
        >{{ FIGURE_COURBE_MONTER_LABEL }}</button>
        <button
          type="button"
          class="courbe-canvas__action"
          data-descendre-serie
          :disabled="indexChoisi >= spec.series.length - 1"
          :aria-label="FIGURE_COURBE_DESCENDRE_LABEL"
          @click="surDeplacer(1)"
        >{{ FIGURE_COURBE_DESCENDRE_LABEL }}</button>
        <button
          type="button"
          class="courbe-canvas__action"
          :data-retirer-serie="selection"
          :aria-label="`${FIGURE_BARRES_RETIRER_LABEL} ${modeleChoisi?.name ?? ''}`"
          @click="surRetirer"
        >{{ FIGURE_BARRES_RETIRER_LABEL }}</button>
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
.courbe-canvas { display: grid; gap: var(--space-2, 8px); min-width: 0; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); padding: var(--space-2, 8px); }
.courbe-canvas__entete { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.courbe-canvas__axe { font: 600 0.85rem/1.3 var(--font-body); }
.courbe-canvas__unite { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.courbe-canvas__dessin { min-width: 0; }
.courbe-canvas__liste { min-width: 0; list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.courbe-canvas__item { width: 100%; display: flex; align-items: center; gap: 6px; min-height: 1.8rem; padding: 0 0.4rem; border: 1px solid transparent; background: transparent; color: inherit; font: 400 0.82rem/1.3 var(--font-body); cursor: pointer; text-align: left; }
.courbe-canvas__item[aria-pressed="true"] { border-color: var(--ink); background: color-mix(in srgb, var(--ink) 6%, transparent); }
.courbe-canvas__item-nom { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.courbe-canvas__item-absent { color: var(--text-secondary); font: var(--type-figure-legend); white-space: nowrap; }
.courbe-canvas__pastille { width: 10px; height: 3px; border-radius: 2px; flex: 0 0 auto; }
.courbe-canvas__panneau { min-width: 0; display: grid; gap: 4px; padding: 6px; border: 1px solid color-mix(in srgb, var(--cahier-default) 16%, transparent); background: color-mix(in srgb, var(--paper) 92%, var(--cahier-default)); }
.courbe-canvas__panneau-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.courbe-canvas__panneau-titre { font: 600 0.9rem/1.3 var(--font-body); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 8rem; }
.courbe-canvas__panneau-valeur { font: 600 0.85rem/1.3 var(--font-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
.courbe-canvas__nom { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font: var(--type-figure-legend); color: var(--text-secondary); }
.courbe-canvas__nom input { flex: 1 1 10rem; min-width: 0; min-height: 1.8rem; padding: 0.15rem 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: inherit; font: 400 0.82rem/1.3 var(--font-body); }
.courbe-canvas__liaisons { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.courbe-canvas__niveau { display: inline-flex; align-items: center; gap: 4px; font: var(--type-figure-legend); color: var(--text-secondary); }
.courbe-canvas__niveau select { min-height: 1.8rem; padding: 0 0.3rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); }
.courbe-canvas__territoire { position: relative; display: inline-flex; align-items: center; min-width: 0; max-width: 100%; flex: 0 1 auto; }
.courbe-canvas__territoire-bouton { max-width: 14rem; min-height: 1.8rem; padding: 0 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.courbe-canvas__actions { display: flex; flex-wrap: wrap; gap: 4px; }
.courbe-canvas__action { min-height: 1.8rem; padding: 0 0.5rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: var(--text-secondary); font: 500 0.78rem/1.2 var(--font-body); cursor: pointer; }
.courbe-canvas__action:hover:not(:disabled) { color: var(--red); border-color: var(--red); }
.courbe-canvas__action:disabled { opacity: 0.45; cursor: not-allowed; }
.courbe-canvas__action[aria-pressed="true"] { background: var(--ink); color: var(--paper); border-color: var(--ink); }
.courbe-canvas__ajouter { justify-self: start; min-height: 2rem; padding: 0.2rem 0.7rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.courbe-canvas__hint, .courbe-canvas__cible { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
@media (max-width: 760px) {
  .courbe-canvas__territoire { flex: 1 1 9rem; }
  .courbe-canvas__territoire-bouton { width: 100%; max-width: 100%; text-align: left; }
}
</style>
