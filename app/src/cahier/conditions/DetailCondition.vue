<script setup lang="ts">
/**
 * Le détail d'une Condition choisie, PARTAGÉ entre le Filtre de population
 * et le panneau de Règle de Page (amendement ADR-0059 du 2026-12-28) :
 * titre, « mesurée sur », puis soit les catégories comptées d'un attribut
 * de référence (entrée relative « même … que le territoire » comprise),
 * soit le bloc numérique (étendue observée, glissières et bornes saisies —
 * sa temporisation de 250 ms et son état local vivent ici, une fois).
 * Le parent fournit les valeurs déjà calculées (options de niveau, étendue,
 * bornes, compte retenu) et reçoit les changements ; ce qui est propre à
 * l'éditeur entre par slots : `effet` (phrase d'effet du Filtre), `extra`
 * (ex. le nom optionnel d'une Condition de Règle) et `personnalise` (le
 * détail d'un kind sans variable publiée, ex. Niveau — le « mesurée sur »
 * y est masqué, il n'y a rien à mesurer, sauf `avecNiveau` pour le Rang).
 * Une Condition d'indicateur se juge de deux façons (décision UX #1656) :
 * la bascule Valeur | Rang (`modeJuge`, motif `.atelier-format__choix` de
 * l'atelier) vit ici, entre « Mesurée sur » et le contenu du mode — Valeur
 * garde les bornes ci-dessous, Rang rend la main au slot `personnalise`
 * (Parmi + Comparaison) ; l'indicateur et son niveau sont l'étape partagée.
 */
import { computed, onUnmounted, ref, watch } from 'vue'

import {
  FIGURE_FILTRE_AUCUNE_VALEUR_TEXT, FIGURE_FILTRE_LECTURE_EN_COURS_TEXT, FIGURE_VALEURS_INDISPONIBLES_TEXT,
  FIGURE_FILTRE_MAXIMUM_LABEL, FIGURE_FILTRE_MESUREE_SUR_LABEL, FIGURE_FILTRE_MINIMUM_LABEL,
  FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE,
  REGLE_CONDITION_RANG_LABEL, REGLE_CONDITION_VALEUR_LABEL, REGLE_MODE_JUGE_LABEL,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'

import { pasGlissiere, type ModeJugeCondition } from './bornes'

export type { ModeJugeCondition }
import { VALEUR_RELATIVE_TERRITOIRE, attributReference, categoriesReference, indexReference } from '../figure/referencesCouleur'
import { conditionRelativeAuTerritoire } from '../regles/registreConditions'
import type { FigureLevel } from '../figure/types'

export type ModeDetailCondition = 'categories' | 'numerique' | 'personnalise'

export interface EtendueComplete {
  minimum: number
  maximum: number
  mediane: number
  nombre: number
}

const props = withDefaults(defineProps<{
  lettre: string
  titreLigne: string
  modeDetail: ModeDetailCondition
  /** Le niveau mesuré courant ; masqué en mode personnalisé sauf `avecNiveau`. */
  niveau?: FigureLevel
  niveauxOptions?: readonly FigureLevel[]
  /** Le « Mesurée sur » s'affiche aussi en mode personnalisé (Rang, #1656). */
  avecNiveau?: boolean
  /**
   * Le jugement courant d'une Condition d'indicateur (décision UX #1656) :
   * fourni, la bascule Valeur | Rang s'affiche entre « Mesurée sur » et le
   * contenu du mode ; absent = aucun choix de jugement (Attribut, Niveau…).
   */
  modeJuge?: ModeJugeCondition | null
  /**
   * Les libellés des options de niveau (« Mesurée sur »), fournis par l'éditeur
   * parent : défaut = le pluriel du Filtre (« les EPCI ») ; la Règle passe ses
   * possessifs (« son EPCI »). Aucun mot propre à un éditeur ne vit ici.
   */
  libellesNiveaux?: Partial<Record<FigureLevel, string>>
  /** Mode catégories : l'attribut de référence réglé. */
  attributKey?: string | null
  reference?: readonly Territoire[]
  /** Mode catégories : les valeurs cochées. */
  valeurs?: readonly string[]
  /** Le territoire focal, pour l'entrée relative « même … que le territoire ». */
  territoireFocal?: Territoire | null
  /**
   * Proposer l’entrée relative « même … que le territoire » (#1655, ADR-0060
   * décision 3) — l’unique façon de le dire (revue round 3) : oui dans un
   * Filtre (défaut), non dans une Règle (le panneau passe `false`), là où le
   * territoire se comparerait à lui-même. L’interprétation d’une Condition
   * déjà relative (case cochée) passe par le prédicat partagé
   * `conditionRelativeAuTerritoire`, jamais par un second balayage.
   */
  proposerRelatif?: boolean
  /** Mode numérique : chargement en cours sans cohorte, aucune valeur lue, lecture en échec, ou Cellule incomplète. */
  etatNumerique?: 'pret' | 'chargement' | 'aucune-valeur' | 'erreur' | 'incomplet'
  /** Le texte de l'incomplétude (coordonnées manquantes nommées), fourni par l'éditeur parent. */
  texteIncomplet?: string | null
  /**
   * Le texte de l'échec de lecture, fourni par l'éditeur parent (la Règle
   * nomme ses données, le Filtre de figure les siennes) ; absent = le texte
   * des valeurs de figure, défaut du Filtre.
   */
  texteErreur?: string | null
  etendueComplete?: EtendueComplete | null
  bornes?: { minimum: number; maximum: number } | null
  /** Le compte/formule propre à l'éditeur (Filtre : retenus) ; null = rien. */
  texteRetenus?: string | null
}>(), {
  niveau: undefined,
  niveauxOptions: () => [],
  avecNiveau: false,
  modeJuge: null,
  libellesNiveaux: undefined,
  attributKey: null,
  reference: () => [],
  valeurs: () => [],
  territoireFocal: null,
  proposerRelatif: true,
  etatNumerique: 'pret',
  texteIncomplet: null,
  texteErreur: null,
  etendueComplete: null,
  bornes: null,
  texteRetenus: null,
})

const emit = defineEmits<{
  niveauChange: [niveau: FigureLevel]
  basculerCategorie: [cle: string, coche: boolean]
  commitBornes: [minimum: number, maximum: number]
  basculerModeJuge: [mode: ModeJugeCondition]
}>()

/* ---------------------------------------------------------- catégories */

const categoriesSelection = computed(() => {
  if (props.modeDetail !== 'categories' || !props.attributKey) return []
  const attribut = attributReference(props.attributKey)
  if (!attribut || props.niveau === undefined) return []
  const niveau = props.niveau
  const parId = indexReference(props.reference)
  const comptes = new Map<string, number>()
  for (const territoire of props.reference) {
    if (territoire.type !== niveau) continue
    const resolue = attribut.resolve(territoire, parId)
    if (resolue) comptes.set(resolue.key, (comptes.get(resolue.key) ?? 0) + 1)
  }
  return categoriesReference(attribut, props.reference, niveau)
    .map((categorie) => ({ ...categorie, compte: comptes.get(categorie.key) ?? 0 }))
})

/** L’entrée relative est-elle cochée ? Par le prédicat partagé, jamais le sentinelle lu à la main. */
const relatifCoche = computed(() =>
  props.attributKey && props.niveau !== undefined
    ? conditionRelativeAuTerritoire({
      kind: 'attribut',
      attribut: props.attributKey,
      niveauMesure: props.niveau,
      valeurs: [...props.valeurs],
    })
    : false,
)

/**
 * L'entrée relative de la condition choisie (#1463) : présente seulement quand
 * le territoire focal résout l'attribut via le registre (même résolveur que
 * l'évaluation). Son compte est celui de la catégorie du focal.
 */
const relatifSelection = computed(() => {
  if (!props.proposerRelatif) return null
  if (props.modeDetail !== 'categories' || !props.attributKey || !props.territoireFocal) return null
  const attribut = attributReference(props.attributKey)
  if (!attribut) return null
  const focale = attribut.resolve(props.territoireFocal, indexReference(props.reference))
  if (!focale) return null
  const compte = categoriesSelection.value.find((c) => c.key === focale.key)?.compte ?? 0
  return { cle: VALEUR_RELATIVE_TERRITOIRE, label: attribut.libelleRelatif, compte }
})

/* ---------------------------------------------------------- numérique */

const etendueSelection = computed(() => {
  const e = props.etendueComplete
  return e && e.nombre ? { minimum: e.minimum, maximum: e.maximum } : null
})
const FORMAT_ETENDUE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const texteEtendue = computed(() => {
  const e = props.etendueComplete
  if (!e || !e.nombre) return ''
  return `min ${FORMAT_ETENDUE.format(e.minimum)} · médiane ${FORMAT_ETENDUE.format(e.mediane)} · max ${FORMAT_ETENDUE.format(e.maximum)}`
})

/** L'affichage saisi des bornes : deux décimales propres, jamais le flottant brut. */
function texteBorne(valeur: number | undefined): string {
  return valeur === undefined ? '' : String(Number(valeur.toFixed(2)))
}

/**
 * Position LOCALE des glissières pendant un déplacement : les ticks `input` ne
 * touchent que ces deux refs — rien ne remonte au parent (ni clone, ni émission,
 * ni re-planification) tant que le geste n'est pas posé. Le commit suit la même
 * temporisation que les bornes saisies : 250 ms de pause, ou immédiatement au
 * `change` (relâchement).
 */
const glissiereMin = ref<number | null>(null)
const glissiereMax = ref<number | null>(null)
let delaiGlissiere: ReturnType<typeof setTimeout> | undefined
/** Temporisation des bornes SAISIES : même garde que les glissières (S2) — lettre capturée, annulée au changement. */
let delaiBornes: ReturnType<typeof setTimeout> | undefined
const glissiereMinAffichee = computed(() => glissiereMin.value ?? props.bornes?.minimum ?? null)
const glissiereMaxAffichee = computed(() => glissiereMax.value ?? props.bornes?.maximum ?? null)
function annulerGlissiere(): void {
  if (delaiGlissiere) { clearTimeout(delaiGlissiere); delaiGlissiere = undefined }
  glissiereMin.value = null
  glissiereMax.value = null
}
function commettreGlissieres(): void {
  const minimum = glissiereMinAffichee.value
  const maximum = glissiereMaxAffichee.value
  glissiereMin.value = null
  glissiereMax.value = null
  if (minimum === null || maximum === null) return
  emit('commitBornes', minimum, maximum)
}
function annulerBornesSaisies(): void {
  if (delaiBornes) { clearTimeout(delaiBornes); delaiBornes = undefined }
}
watch(() => props.lettre, () => { annulerGlissiere(); annulerBornesSaisies() })
onUnmounted(() => {
  if (delaiGlissiere) clearTimeout(delaiGlissiere)
  annulerBornesSaisies()
})

function appliquerBornes(minimum: number, maximum: number): void {
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) return
  emit('commitBornes', minimum, Math.max(maximum, minimum))
}
function lireNombre(champ: HTMLInputElement): number | null {
  if (!champ.value.trim()) return null
  const valeur = Number(champ.value.replace(',', '.'))
  return Number.isFinite(valeur) ? valeur : null
}
function surBorneSaisie(ev: Event, borne: 'minimum' | 'maximum'): void {
  const valeur = lireNombre(ev.target as HTMLInputElement)
  if (valeur === null) return
  annulerGlissiere()
  if (delaiBornes) clearTimeout(delaiBornes)
  // La lettre est capturée à la frappe (S2) : si la sélection a changé avant
  // l'échéance, le commit tombe — jamais appliqué à la mauvaise condition.
  const lettreSaisie = props.lettre
  delaiBornes = setTimeout(() => {
    delaiBornes = undefined
    if (props.lettre !== lettreSaisie) return
    const bornes = props.bornes
    if (!bornes) return
    if (borne === 'minimum') appliquerBornes(valeur, bornes.maximum)
    else appliquerBornes(bornes.minimum, valeur)
  }, 250)
}
function surBorneChangement(ev: Event, borne: 'minimum' | 'maximum'): void {
  annulerGlissiere()
  if (delaiBornes) { clearTimeout(delaiBornes); delaiBornes = undefined }
  const champ = ev.target as HTMLInputElement
  const valeur = lireNombre(champ)
  const bornes = props.bornes
  if (valeur === null || !bornes) {
    if (bornes) champ.value = String(borne === 'minimum' ? bornes.minimum : bornes.maximum)
    return
  }
  if (borne === 'minimum') appliquerBornes(valeur, bornes.maximum)
  else appliquerBornes(bornes.minimum, valeur)
}
function surGlissiere(ev: Event, borne: 'minimum' | 'maximum'): void {
  const valeur = lireNombre(ev.target as HTMLInputElement)
  if (valeur === null) return
  if (delaiBornes) { clearTimeout(delaiBornes); delaiBornes = undefined }
  if (borne === 'minimum') glissiereMin.value = valeur
  else glissiereMax.value = valeur
  if (delaiGlissiere) clearTimeout(delaiGlissiere)
  delaiGlissiere = setTimeout(() => { delaiGlissiere = undefined; commettreGlissieres() }, 250)
}
function surGlissiereChangement(ev: Event, borne: 'minimum' | 'maximum'): void {
  const valeur = lireNombre(ev.target as HTMLInputElement)
  if (valeur === null) return
  if (borne === 'minimum') glissiereMin.value = valeur
  else glissiereMax.value = valeur
  if (delaiGlissiere) { clearTimeout(delaiGlissiere); delaiGlissiere = undefined }
  commettreGlissieres()
}
</script>

<template>
  <p class="filtre-editeur__detail-titre">
    <span class="filtre-editeur__lettre">{{ lettre }}</span>
    {{ titreLigne }}
  </p>
  <p v-if="$slots.effet" class="filtre-editeur__effet" data-filtre-effet><slot name="effet" /></p>
  <slot name="extra" />

  <label v-if="modeDetail !== 'personnalise' || avecNiveau" class="filtre-editeur__champ filtre-editeur__champ--inline">
    <span>{{ FIGURE_FILTRE_MESUREE_SUR_LABEL }}</span>
    <select
      class="filtre-editeur__input" data-filtre-niveau :value="niveau"
      @change="emit('niveauChange', ($event.target as HTMLSelectElement).value as FigureLevel)"
    >
      <option v-for="option in niveauxOptions" :key="option" :value="option">
        {{ libellesNiveaux?.[option] ?? FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE[option] }}
      </option>
    </select>
  </label>

  <div
    v-if="modeJuge"
    class="filtre-editeur__mode-juge"
    role="group"
    :aria-label="REGLE_MODE_JUGE_LABEL"
  >
    <button
      type="button"
      class="filtre-editeur__mode-choix"
      :class="{ 'filtre-editeur__mode-choix--actif': modeJuge === 'valeur' }"
      data-mode-juge="valeur"
      :aria-pressed="modeJuge === 'valeur'"
      @click="emit('basculerModeJuge', 'valeur')"
    >{{ REGLE_CONDITION_VALEUR_LABEL }}</button>
    <button
      type="button"
      class="filtre-editeur__mode-choix"
      :class="{ 'filtre-editeur__mode-choix--actif': modeJuge === 'rang' }"
      data-mode-juge="rang"
      :aria-pressed="modeJuge === 'rang'"
      @click="emit('basculerModeJuge', 'rang')"
    >{{ REGLE_CONDITION_RANG_LABEL }}</button>
  </div>

  <slot v-if="modeDetail === 'personnalise'" name="personnalise" />

  <div v-else-if="modeDetail === 'categories'" class="filtre-editeur__categories" role="group">
    <label v-if="relatifSelection" class="filtre-editeur__categorie">
      <input
        type="checkbox"
        :data-filtre-categorie="relatifSelection.cle"
        :checked="relatifCoche"
        @change="emit('basculerCategorie', relatifSelection.cle, ($event.target as HTMLInputElement).checked)"
      />
      <span>{{ relatifSelection.label }}</span>
      <span class="filtre-editeur__compte">{{ relatifSelection.compte }}</span>
    </label>
    <label v-for="categorie in categoriesSelection" :key="categorie.key" class="filtre-editeur__categorie">
      <input
        type="checkbox"
        :data-filtre-categorie="categorie.key"
        :checked="valeurs.includes(categorie.key)"
        @change="emit('basculerCategorie', categorie.key, ($event.target as HTMLInputElement).checked)"
      />
      <span>{{ categorie.label }}</span>
      <span class="filtre-editeur__compte">{{ categorie.compte }}</span>
    </label>
    <p v-if="texteRetenus" class="filtre-editeur__etendue" data-filtre-retenus>{{ texteRetenus }}</p>
  </div>

  <div v-else class="filtre-editeur__numerique">
    <p v-if="etatNumerique === 'chargement'" class="filtre-editeur__vide" data-filtre-lecture>{{ FIGURE_FILTRE_LECTURE_EN_COURS_TEXT }}</p>
    <p v-else-if="etatNumerique === 'erreur'" class="filtre-editeur__vide" data-filtre-erreur>{{ texteErreur ?? FIGURE_VALEURS_INDISPONIBLES_TEXT }}</p>
    <p v-else-if="etatNumerique === 'incomplet'" class="filtre-editeur__vide" data-filtre-incomplet>{{ texteIncomplet }}</p>
    <p v-else-if="etatNumerique === 'aucune-valeur' || !etendueSelection" class="filtre-editeur__vide">{{ FIGURE_FILTRE_AUCUNE_VALEUR_TEXT }}</p>
    <template v-else>
      <p class="filtre-editeur__etendue" data-filtre-etendue>{{ texteEtendue }}</p>
      <p v-if="texteRetenus" class="filtre-editeur__etendue" data-filtre-retenus>{{ texteRetenus }}</p>
      <div class="filtre-editeur__glissieres">
        <label class="filtre-editeur__champ">
          <span>{{ FIGURE_FILTRE_MINIMUM_LABEL }}</span>
          <input
            type="range" class="filtre-editeur__glissiere" data-filtre-borne-min-glissiere
            :min="etendueSelection.minimum" :max="etendueSelection.maximum"
            :step="pasGlissiere(etendueSelection)"
            :value="glissiereMinAffichee ?? etendueSelection.minimum"
            @input="surGlissiere($event, 'minimum')" @change="surGlissiereChangement($event, 'minimum')"
          />
        </label>
        <label class="filtre-editeur__champ">
          <span>{{ FIGURE_FILTRE_MAXIMUM_LABEL }}</span>
          <input
            type="range" class="filtre-editeur__glissiere" data-filtre-borne-max-glissiere
            :min="etendueSelection.minimum" :max="etendueSelection.maximum"
            :step="pasGlissiere(etendueSelection)"
            :value="glissiereMaxAffichee ?? etendueSelection.maximum"
            @input="surGlissiere($event, 'maximum')" @change="surGlissiereChangement($event, 'maximum')"
          />
        </label>
      </div>
      <div class="filtre-editeur__bornes">
        <label class="filtre-editeur__champ">
          <span>{{ FIGURE_FILTRE_MINIMUM_LABEL }}</span>
          <input
            type="number" step="any" class="filtre-editeur__input" data-filtre-borne-min
            :value="texteBorne(bornes?.minimum)"
            @input="surBorneSaisie($event, 'minimum')" @change="surBorneChangement($event, 'minimum')"
          />
        </label>
        <label class="filtre-editeur__champ">
          <span>{{ FIGURE_FILTRE_MAXIMUM_LABEL }}</span>
          <input
            type="number" step="any" class="filtre-editeur__input" data-filtre-borne-max
            :value="texteBorne(bornes?.maximum)"
            @input="surBorneSaisie($event, 'maximum')" @change="surBorneChangement($event, 'maximum')"
          />
        </label>
      </div>
    </template>
  </div>
</template>

<style scoped>
.filtre-editeur__champ { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.filtre-editeur__champ--inline { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: 100%; }
.filtre-editeur__input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.filtre-editeur__detail-titre { display: flex; align-items: flex-start; gap: 8px; margin: 0; font: 600 0.95rem/1.4 var(--font-body); min-width: 0; overflow-wrap: anywhere; }
/* Bascule Valeur | Rang : même motif que le commutateur de mode de l'atelier (`.atelier-format__choix`). */
.filtre-editeur__mode-juge { display: inline-flex; align-items: stretch; flex-wrap: wrap; }
.filtre-editeur__mode-choix { display: inline-flex; align-items: center; justify-content: center; height: 2.2rem; min-height: 2.2rem; margin-left: -1px; padding: 0 var(--space-3); border: 1px solid var(--editorial-page-border-color); border-radius: 0; background: transparent; color: var(--text-secondary); font: var(--type-figure-label); line-height: 1; cursor: pointer; }
.filtre-editeur__mode-choix:first-of-type { margin-left: 0; }
.filtre-editeur__mode-choix:hover { background: var(--editorial-paper-deep); }
.filtre-editeur__mode-choix:focus-visible { position: relative; outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.filtre-editeur__mode-choix--actif { background: var(--editorial-paper); color: var(--ink); font-weight: 600; }
.filtre-editeur__lettre { flex: 0 0 auto; font: 700 0.95rem/1.2 var(--font-body); color: var(--red); }
.filtre-editeur__effet { margin: 0; color: var(--text-secondary); font: italic 400 0.88rem/1.4 var(--font-body); }
.filtre-editeur__categories { display: grid; gap: 2px; }
.filtre-editeur__categorie { display: flex; align-items: center; gap: 8px; font: 400 0.9rem/1.35 var(--font-body); cursor: pointer; }
.filtre-editeur__compte { margin-left: auto; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.filtre-editeur__numerique { display: grid; gap: var(--space-3); }
.filtre-editeur__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.filtre-editeur__etendue { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); font-variant-numeric: tabular-nums; }
.filtre-editeur__glissieres, .filtre-editeur__bornes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-3); }
.filtre-editeur__glissiere { width: 100%; min-width: 0; max-width: 100%; accent-color: var(--red); }
</style>
