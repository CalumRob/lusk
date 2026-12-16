<script setup lang="ts">
/**
 * L'onglet Territoire(s) des Barres et des Courbes (#1488) : la toile et sa
 * liste sélectionnent des segments (Barres) ou des séries (Courbe) par clics
 * basculants ; le panneau règle leur rattachement collectif via le menu
 * partagé, développe un rattachement au-dessus de la commune dans un dialogue
 * d'aperçu, ou replie un générateur sur sa source unique.
 *
 * Aucune écriture avant « Valider » : tout passe par les ops du brouillon ;
 * le dialogue ne charge rien et « Annuler » n'écrit rien.
 */
import { computed, ref, watch } from 'vue'

import type { Territoire } from '@/payload/types'
import type { AdmittedCohort } from '@/atelier/types'
import {
  ANNULER_LABEL,
  FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL,
  FIGURE_TERRITOIRE_CANVAS_AIDE_TEXT,
  FIGURE_TERRITOIRE_CHOISIR_LABEL,
  FIGURE_TERRITOIRE_CONFIRMER_LABEL,
  FIGURE_TERRITOIRE_DEVELOPPER_INDISPONIBLE_TEXT,
  FIGURE_TERRITOIRE_DEVELOPPER_LABEL,
  FIGURE_TERRITOIRE_DIALOGUE_LABEL,
  FIGURE_TERRITOIRE_LISTE_SEGMENTS_LABEL,
  FIGURE_TERRITOIRE_LISTE_SERIES_LABEL,
  FIGURE_TERRITOIRE_NIVEAU_LABEL,
  FIGURE_TERRITOIRE_PANNEAU_LABEL,
  FIGURE_TERRITOIRE_PANNEAU_VIDE_TEXT,
  FIGURE_TERRITOIRE_PLACEMENT_DANS_GROUPE_LABEL,
  FIGURE_TERRITOIRE_PLACEMENT_LABEL,
  FIGURE_TERRITOIRE_PLACEMENT_NOUVEAUX_GROUPES_LABEL,
  FIGURE_TERRITOIRE_REPLIER_LABEL,
  PLURIELS_NIVEAUX,
  figureFiltreRetenusLabel,
  figureTerritoireSelectionSegmentsLabel,
  figureTerritoireSelectionSeriesLabel,
  figureTerritoireSourceLabel,
  figureTerritoireSourcesLabel,
} from '@/cahier/content'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { FiltreSpecData } from '@/cahier/figure/core/filtre'
import { indexCohorts } from '@/cahier/figure/core/cohortes'
import { libelleTerritoireBinding, sourceDeBinding } from '@/cahier/figure/core/generateur'
import {
  assignerTerritoireSegments,
  assignerTerritoireSeries,
  cibleModeleDepuisSegment,
  cibleSerieDepuisModele,
  compterNiveauGenerateur,
  developperSegments,
  developperSeries,
  filtreEffectif,
  listerCiblesSegments,
  listerCiblesSeries,
  nomTerritoireSource,
  parserCibleSegment,
  replierSegments,
  replierSeries,
  selectionModeleDepuisSegments,
  selectionModeleDepuisSeries,
  sourceResolueAuDessusCommune,
  niveauxSousSource,
  type CibleSegment,
  type CibleTerritoire,
  type FiltreEffectif,
} from '@/cahier/figure/core/territoireOnglet'
import type {
  FigureBarPlacement, FigureBarsModel, FigureBarsSpec, FigureTerritoryBinding, FigureTerritorySource,
} from '@/cahier/figure/barres/types'
import type { FigureLevel } from '@/cahier/figure/types'
import type { FigureCourbeModel, FigureCourbeSpec } from '@/cahier/figure/courbe/types'
import MenuTerritoire from '@/cahier/MenuTerritoire.vue'
import CahierBarChart from '@/cahier/figure/marks/CahierBarChart.vue'
import CahierLineChart from '@/cahier/figure/marks/CahierLineChart.vue'

const props = defineProps<{
  mode: 'barres' | 'courbe'
  bars: FigureBarsSpec
  courbe: FigureCourbeSpec
  modeleBarres: FigureBarsModel | null
  modeleCourbe: FigureCourbeModel | null
  reference: readonly Territoire[]
  cahier: Territoire | null
  discovery: readonly FigureDiscoveryResource[]
  cohorts: readonly AdmittedCohort[]
  filtreFigure: FiltreSpecData | null
  filtresBarres: Readonly<Record<string, FiltreSpecData>>
  loading: boolean
}>()

const emit = defineEmits<{
  'update:bars': [spec: FigureBarsSpec]
  'update:courbe': [spec: FigureCourbeSpec]
}>()

/* --------------------------------------------------- sélection */

const cibles = computed<CibleTerritoire[]>(() => (props.mode === 'barres'
  ? listerCiblesSegments(props.bars, props.discovery)
  : listerCiblesSeries(props.courbe, props.discovery, props.modeleCourbe)))

const selection = ref<string[]>([])

function basculerCible(cle: string): void {
  const ensemble = new Set(selection.value)
  if (ensemble.has(cle)) ensemble.delete(cle)
  else ensemble.add(cle)
  selection.value = cibles.value.map((cible) => cible.key).filter((candidate) => ensemble.has(candidate))
}

const ciblesChoisies = computed(() => cibles.value.filter((cible) => selection.value.includes(cible.key)))

function libelleCible(cible: CibleTerritoire): string {
  return libelleTerritoireBinding(cible.binding, props.reference)
}

const ciblesSegmentsChoisies = computed<CibleSegment[]>(() => (props.mode === 'barres'
  ? selection.value.map(parserCibleSegment).filter((cible): cible is CibleSegment => cible !== null)
  : []))

const selectionModeleBarres = computed(() => selectionModeleDepuisSegments(props.bars, props.modeleBarres, ciblesSegmentsChoisies.value))
const selectionModeleSeries = computed(() => selectionModeleDepuisSeries(props.courbe, props.modeleCourbe, selection.value))

function surSegmentModele(modelBarId: string, modelSegmentIndex: number): void {
  const cible = cibleModeleDepuisSegment(props.bars, props.modeleBarres, modelBarId, modelSegmentIndex)
  if (cible) basculerCible(cible.key)
}

function surSerieModele(modelSerieId: string): void {
  const cle = cibleSerieDepuisModele(props.modeleCourbe, modelSerieId)
  if (cle) basculerCible(cle)
}

/* --------------------------------------------------- assignation collective */

const libelleCahier = computed(() => `${FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL}${props.cahier ? ` (${props.cahier.nom})` : ''}`)
const menuOuvert = ref(false)
const menuAncre = ref<HTMLElement | null>(null)

const territoireCollectifCahier = computed(() => ciblesChoisies.value.length > 0
  && ciblesChoisies.value.every((cible) => cible.binding.kind === 'cahier'))
const territoireCollectifFixe = computed<string | null>(() => {
  if (!ciblesChoisies.value.length) return null
  const ids = ciblesChoisies.value.map((cible) => (cible.binding.kind === 'fixed' ? cible.binding.id : null))
  return ids.every((id): id is string => id !== null && id === ids[0]) ? ids[0]! : null
})

function assigner(binding: FigureTerritoryBinding): void {
  menuOuvert.value = false
  if (!selection.value.length) return
  if (props.mode === 'barres') {
    const next = assignerTerritoireSegments(props.bars, ciblesSegmentsChoisies.value, binding)
    if (next !== props.bars) emit('update:bars', next)
    return
  }
  const next = assignerTerritoireSeries(props.courbe, selection.value, binding)
  if (next !== props.courbe) emit('update:courbe', next)
}

/* --------------------------------------------------- développer / replier */

const peutDevelopper = computed(() => ciblesChoisies.value.length > 0
  && ciblesChoisies.value.every((cible) => sourceResolueAuDessusCommune(cible.binding, props.cahier, props.reference)))
const peutReplier = computed(() => ciblesChoisies.value.some((cible) => cible.binding.kind === 'generator'))

function replierSelection(): void {
  if (!peutReplier.value) return
  if (props.mode === 'barres') {
    const next = replierSegments(props.bars, ciblesSegmentsChoisies.value)
    if (next !== props.bars) emit('update:bars', next)
    return
  }
  const next = replierSeries(props.courbe, selection.value)
  if (next !== props.courbe) emit('update:courbe', next)
}

const dialogueOuvert = ref(false)
const ciblesDialogue = ref<CibleTerritoire[]>([])
const niveauChoisi = ref<FigureLevel | null>(null)
const placementChoisi = ref<FigureBarPlacement>('dans-groupe')

watch(
  () => [props.mode, cibles.value.map((cible) => cible.key).join('|')] as const,
  () => {
    const cles = new Set(cibles.value.map((cible) => cible.key))
    const restantes = selection.value.filter((cle) => cles.has(cle))
    if (restantes.length !== selection.value.length) selection.value = restantes
    if (dialogueOuvert.value && !ciblesDialogue.value.every((cible) => cles.has(cible.key))) fermerDialogue()
  },
  { immediate: true },
)

function niveauxPourCibles(liste: readonly CibleTerritoire[]): FigureLevel[] {
  if (!liste.length) return []
  const listes = liste.map((cible) => niveauxSousSource(cible.binding, props.cahier, props.reference))
  if (listes.some((niveaux) => !niveaux.length)) return []
  return listes[0]!.filter((niveau) => listes.every((autres) => autres.includes(niveau)))
}

function ouvrirDialogue(): void {
  if (!peutDevelopper.value) return
  ciblesDialogue.value = ciblesChoisies.value.map((cible) => ({ ...cible }))
  const niveaux = niveauxPourCibles(ciblesDialogue.value)
  if (!niveaux.length) { ciblesDialogue.value = []; return }
  niveauChoisi.value = niveaux[0]!
  placementChoisi.value = 'dans-groupe'
  dialogueOuvert.value = true
}

function fermerDialogue(): void {
  dialogueOuvert.value = false
  ciblesDialogue.value = []
  niveauChoisi.value = null
}

function annulerDialogue(): void {
  fermerDialogue()
}

const niveauxDialogue = computed<FigureLevel[]>(() => niveauxPourCibles(ciblesDialogue.value))

const sourcesDialogue = computed<string[]>(() => {
  const noms: string[] = []
  for (const cible of ciblesDialogue.value) {
    const nom = nomTerritoireSource(sourceDeBinding(cible.binding), props.cahier, props.reference)
    if (nom && !noms.includes(nom)) noms.push(nom)
  }
  return noms
})

interface ComboComptage {
  key: string
  source: FigureTerritorySource
  filtre: FiltreEffectif
}

const combosDialogue = computed<ComboComptage[]>(() => {
  const combos: ComboComptage[] = []
  const vus = new Set<string>()
  for (const cible of ciblesDialogue.value) {
    const source = sourceDeBinding(cible.binding)
    const barId = props.mode === 'barres' ? parserCibleSegment(cible.key)?.barId : undefined
    const filtre = filtreEffectif(props.filtreFigure, barId ? props.filtresBarres[barId] : null)
    const cle = `${JSON.stringify(source)}|${JSON.stringify(filtre.arbre)}|${filtre.erreur ?? ''}`
    if (vus.has(cle)) continue
    vus.add(cle)
    combos.push({ key: cle, source, filtre })
  }
  return combos
})

interface ComptesNiveau {
  retenus: number
  eligibles: number
  motif: string | null
  confirmable: boolean
}

const indexCohortes = computed(() => indexCohorts(props.cohorts))
const comptesParNiveau = computed<Partial<Record<FigureLevel, ComptesNiveau>>>(() => {
  const out: Partial<Record<FigureLevel, ComptesNiveau>> = {}
  for (const niveau of niveauxDialogue.value) {
    let retenus = 0
    let eligibles = 0
    let motif: string | null = null
    let confirmable = combosDialogue.value.length > 0
    for (const combo of combosDialogue.value) {
      const comptes = compterNiveauGenerateur(combo.source, niveau, combo.filtre, props.reference, {
        cahier: props.cahier,
        cohorts: indexCohortes.value,
        discovery: props.discovery,
      })
      retenus += comptes.retenus
      eligibles += comptes.eligibles
      if (comptes.retenus === 0) confirmable = false
      if (!motif && comptes.motif) motif = comptes.motif
    }
    out[niveau] = { retenus, eligibles, motif, confirmable }
  }
  return out
})

const comptesCourants = computed<ComptesNiveau | null>(() => (niveauChoisi.value
  ? comptesParNiveau.value[niveauChoisi.value] ?? null
  : null))
const motifBlocage = computed(() => (comptesCourants.value && !comptesCourants.value.confirmable
  ? comptesCourants.value.motif
  : null))
const peutConfirmer = computed(() => dialogueOuvert.value
  && niveauChoisi.value !== null
  && sourcesDialogue.value.length > 0
  && Boolean(comptesCourants.value?.confirmable))

function confirmerDialogue(): void {
  if (!peutConfirmer.value || niveauChoisi.value === null) return
  const cibles = ciblesDialogue.value
  const niveau = niveauChoisi.value
  if (props.mode === 'barres') {
    const segments = cibles.map((cible) => parserCibleSegment(cible.key)).filter((cible): cible is CibleSegment => cible !== null)
    const next = developperSegments(props.bars, segments, { level: niveau, placement: placementChoisi.value })
    if (next !== props.bars) emit('update:bars', next)
  } else {
    const next = developperSeries(props.courbe, cibles.map((cible) => cible.key), { level: niveau })
    if (next !== props.courbe) emit('update:courbe', next)
  }
  fermerDialogue()
}
</script>

<template>
  <div class="onglet-territoire" data-onglet-territoire :data-mode="mode">
    <p class="onglet-territoire__aide">{{ FIGURE_TERRITOIRE_CANVAS_AIDE_TEXT }}</p>

    <div class="onglet-territoire__toile" data-territoire-canvas contenteditable="false">
      <CahierBarChart
        v-if="mode === 'barres' && modeleBarres"
        :bars="modeleBarres"
        height="normal"
        :height-px="170"
        mode="lecteur"
        interactive
        selection-seule
        selection-segments
        :selected-segments="selectionModeleBarres"
        :loading="loading"
        toile
        @select-segment="surSegmentModele"
      />
      <CahierLineChart
        v-else-if="mode === 'courbe' && modeleCourbe"
        :courbe="modeleCourbe"
        height="normal"
        :height-px="170"
        mode="lecteur"
        interactive
        selection-seule
        :selected-series="selectionModeleSeries"
        :loading="loading"
        toile
        @select-serie="surSerieModele"
      />
    </div>

    <ul
      v-if="cibles.length"
      class="onglet-territoire__liste"
      data-liste-cibles
      :aria-label="mode === 'barres' ? FIGURE_TERRITOIRE_LISTE_SEGMENTS_LABEL : FIGURE_TERRITOIRE_LISTE_SERIES_LABEL"
    >
      <li v-for="cible in cibles" :key="cible.key">
        <button
          type="button"
          class="onglet-territoire__item"
          :data-territoire-cible="cible.key"
          :aria-pressed="selection.includes(cible.key)"
          @click="basculerCible(cible.key)"
        >
          <span class="onglet-territoire__item-nom">{{ cible.label }}</span>
          <span class="onglet-territoire__item-binding" data-binding>{{ libelleCible(cible) }}</span>
        </button>
      </li>
    </ul>

    <section
      v-if="ciblesChoisies.length"
      class="onglet-territoire__panneau"
      data-panneau-territoire
      :aria-label="FIGURE_TERRITOIRE_PANNEAU_LABEL"
    >
      <header class="onglet-territoire__panneau-entete">
        <span class="onglet-territoire__panneau-titre">
          {{ mode === 'barres'
            ? figureTerritoireSelectionSegmentsLabel(ciblesChoisies.length)
            : figureTerritoireSelectionSeriesLabel(ciblesChoisies.length) }}
        </span>
      </header>
      <ul class="onglet-territoire__bindings" data-bindings-choisis>
        <li v-for="cible in ciblesChoisies" :key="cible.key" :data-binding-cible="cible.key">
          <span class="onglet-territoire__binding-nom">{{ cible.label }}</span>
          <span class="onglet-territoire__binding-valeur" data-binding>{{ libelleCible(cible) }}</span>
        </li>
      </ul>
      <div class="onglet-territoire__actions">
        <span class="onglet-territoire__territoire">
          <button
            type="button"
            class="onglet-territoire__bouton"
            data-territoire-collectif
            aria-haspopup="menu"
            :aria-expanded="menuOuvert"
            :aria-label="FIGURE_TERRITOIRE_CHOISIR_LABEL"
            @click="menuAncre = $event.currentTarget as HTMLElement; menuOuvert = !menuOuvert"
          >{{ FIGURE_TERRITOIRE_CHOISIR_LABEL }}</button>
          <MenuTerritoire
            v-if="menuOuvert"
            :territoires="reference"
            teleporte
            :ancre="menuAncre"
            :libelle-cahier="libelleCahier"
            :cahier-actif="territoireCollectifCahier"
            :actif="territoireCollectifFixe"
            @choisir-cahier="assigner({ kind: 'cahier' })"
            @choisir="(territoire: Territoire) => assigner({ kind: 'fixed', type: territoire.type, id: territoire.territoire })"
            @fermer="menuOuvert = false"
          />
        </span>
        <button
          type="button"
          class="onglet-territoire__bouton"
          data-developper
          :disabled="!peutDevelopper"
          :title="!peutDevelopper ? FIGURE_TERRITOIRE_DEVELOPPER_INDISPONIBLE_TEXT : undefined"
          @click="ouvrirDialogue"
        >{{ FIGURE_TERRITOIRE_DEVELOPPER_LABEL }}</button>
        <button
          v-if="peutReplier"
          type="button"
          class="onglet-territoire__bouton"
          data-replier
          @click="replierSelection"
        >{{ FIGURE_TERRITOIRE_REPLIER_LABEL }}</button>
      </div>
    </section>
    <p v-else class="onglet-territoire__hint">{{ FIGURE_TERRITOIRE_PANNEAU_VIDE_TEXT }}</p>

    <div
      v-if="dialogueOuvert"
      class="onglet-territoire__dialogue-fond"
      data-dialogue-developper
      role="dialog"
      aria-modal="true"
      :aria-label="FIGURE_TERRITOIRE_DIALOGUE_LABEL"
    >
      <div class="onglet-territoire__dialogue">
        <h3 class="onglet-territoire__dialogue-titre">{{ FIGURE_TERRITOIRE_DIALOGUE_LABEL }}</h3>
        <p v-if="sourcesDialogue.length === 1" class="onglet-territoire__source" data-dialogue-source>
          {{ figureTerritoireSourceLabel(sourcesDialogue[0]!) }}
        </p>
        <p v-else-if="sourcesDialogue.length > 1" class="onglet-territoire__source" data-dialogue-source>
          {{ figureTerritoireSourcesLabel(sourcesDialogue) }}
        </p>

        <fieldset class="onglet-territoire__groupe">
          <legend>{{ FIGURE_TERRITOIRE_NIVEAU_LABEL }}</legend>
          <label
            v-for="niveau in niveauxDialogue"
            :key="niveau"
            class="onglet-territoire__choix"
            :data-niveau-option="niveau"
          >
            <input
              type="radio"
              name="territoire-developper-niveau"
              :value="niveau"
              :checked="niveauChoisi === niveau"
              @change="niveauChoisi = niveau"
            />
            <span class="onglet-territoire__choix-nom">{{ PLURIELS_NIVEAUX[niveau] }}</span>
            <span class="onglet-territoire__choix-compte" data-niveau-compte>{{
              figureFiltreRetenusLabel(
                comptesParNiveau[niveau]?.retenus ?? 0,
                comptesParNiveau[niveau]?.eligibles ?? 0,
                niveau,
              )
            }}</span>
          </label>
        </fieldset>

        <fieldset v-if="mode === 'barres'" class="onglet-territoire__groupe">
          <legend>{{ FIGURE_TERRITOIRE_PLACEMENT_LABEL }}</legend>
          <label class="onglet-territoire__choix" data-placement-option="dans-groupe">
            <input
              type="radio"
              name="territoire-developper-placement"
              value="dans-groupe"
              :checked="placementChoisi === 'dans-groupe'"
              @change="placementChoisi = 'dans-groupe'"
            />
            <span class="onglet-territoire__choix-nom">{{ FIGURE_TERRITOIRE_PLACEMENT_DANS_GROUPE_LABEL }}</span>
          </label>
          <label class="onglet-territoire__choix" data-placement-option="nouveaux-groupes">
            <input
              type="radio"
              name="territoire-developper-placement"
              value="nouveaux-groupes"
              :checked="placementChoisi === 'nouveaux-groupes'"
              @change="placementChoisi = 'nouveaux-groupes'"
            />
            <span class="onglet-territoire__choix-nom">{{ FIGURE_TERRITOIRE_PLACEMENT_NOUVEAUX_GROUPES_LABEL }}</span>
          </label>
        </fieldset>

        <p v-if="motifBlocage" class="onglet-territoire__raison" role="status" data-raison-developper>
          {{ motifBlocage }}
        </p>

        <div class="onglet-territoire__dialogue-actions">
          <button type="button" class="onglet-territoire__bouton" data-annuler-developper @click="annulerDialogue">
            {{ ANNULER_LABEL }}
          </button>
          <button
            type="button"
            class="onglet-territoire__bouton onglet-territoire__bouton--principal"
            data-confirmer-developper
            :disabled="!peutConfirmer"
            @click="confirmerDialogue"
          >{{ FIGURE_TERRITOIRE_CONFIRMER_LABEL }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.onglet-territoire { grid-column: 1 / -1; display: grid; gap: var(--space-2, 8px); min-width: 0; min-height: 0; }
.onglet-territoire__aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.onglet-territoire__toile { min-width: 0; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); padding: var(--space-2, 8px); }
.onglet-territoire__liste { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; max-height: 180px; overflow: auto; border-top: 1px solid var(--red-soft); padding-top: 4px; }
.onglet-territoire__item { width: 100%; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; text-align: left; padding: 0.35rem 0.45rem; border: 1px solid transparent; border-bottom-color: var(--red-soft); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.onglet-territoire__item:hover, .onglet-territoire__item:focus-visible { background: color-mix(in srgb, var(--ink) 5%, transparent); outline: none; }
.onglet-territoire__item[aria-pressed="true"] { border-color: var(--ink); background: color-mix(in srgb, var(--ink) 6%, transparent); }
.onglet-territoire__item-nom { font: 500 0.88rem/1.3 var(--font-body); min-width: 0; }
.onglet-territoire__item-binding { color: var(--text-secondary); font: var(--type-figure-legend); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.onglet-territoire__panneau { min-width: 0; display: grid; gap: 6px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); background: color-mix(in srgb, var(--paper) 92%, var(--cahier-default)); }
.onglet-territoire__panneau-entete { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.onglet-territoire__panneau-titre { font: 600 0.9rem/1.3 var(--font-body); }
.onglet-territoire__bindings { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.onglet-territoire__bindings li { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 10px; padding: 2px 0; border-top: 1px dashed color-mix(in srgb, var(--cahier-default) 18%, transparent); }
.onglet-territoire__binding-nom { font: 400 0.82rem/1.3 var(--font-body); }
.onglet-territoire__binding-valeur { color: var(--text-secondary); font: var(--type-figure-legend); }
.onglet-territoire__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.onglet-territoire__territoire { position: relative; display: inline-flex; align-items: center; min-width: 0; max-width: 100%; }
.onglet-territoire__bouton { min-height: 2rem; padding: 0.25rem 0.7rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 35%, transparent); background: transparent; color: inherit; font: 500 0.82rem/1.2 var(--font-body); cursor: pointer; }
.onglet-territoire__bouton:hover:not(:disabled) { border-color: var(--red); color: var(--red); }
.onglet-territoire__bouton:disabled { opacity: 0.45; cursor: not-allowed; }
.onglet-territoire__bouton--principal { border-color: var(--red); color: var(--red); }
.onglet-territoire__bouton--principal:hover:not(:disabled) { background: var(--red); color: var(--paper); }
.onglet-territoire__hint { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.onglet-territoire__dialogue-fond { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: var(--space-3, 12px); background: color-mix(in srgb, var(--ink) 35%, transparent); }
.onglet-territoire__dialogue { width: min(480px, 100%); max-height: calc(100vh - 2 * var(--space-3, 12px)); overflow: auto; display: grid; gap: var(--space-3, 12px); padding: var(--space-4, 16px); border: 1px solid var(--cahier-default); background: var(--paper); color: var(--editorial-ink, var(--ink)); box-shadow: 0 12px 32px color-mix(in srgb, var(--ink) 20%, transparent); }
.onglet-territoire__dialogue-titre { margin: 0; font: 600 1rem/1.3 var(--font-body); }
.onglet-territoire__source { margin: 0; font: 500 0.88rem/1.35 var(--font-body); }
.onglet-territoire__groupe { display: grid; gap: 6px; margin: 0; padding: 0; border: 0; min-width: 0; }
.onglet-territoire__groupe legend { padding: 0; margin-bottom: 4px; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.onglet-territoire__choix { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font: 400 0.85rem/1.35 var(--font-body); cursor: pointer; }
.onglet-territoire__choix-nom { font-weight: 600; }
.onglet-territoire__choix-compte { color: var(--text-secondary); font: var(--type-figure-legend); }
.onglet-territoire__raison { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.onglet-territoire__dialogue-actions { display: flex; justify-content: flex-end; gap: 8px; }
@media (max-width: 760px) {
  .onglet-territoire__dialogue-fond { padding: var(--space-2, 8px); }
  .onglet-territoire__dialogue { padding: var(--space-3, 12px); }
  .onglet-territoire__item { align-items: flex-start; flex-direction: column; }
}
</style>
