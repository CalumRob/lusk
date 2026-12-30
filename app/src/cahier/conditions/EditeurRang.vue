<script setup lang="ts">
/**
 * L'éditeur du détail d'une Condition Rang (#1656, ADR-0060 décision 5),
 * PARTAGÉ entre le Filtre de population et le panneau de Règle de Page
 * (comme `DetailCondition`, dont il occupe le slot `personnalise`) : les
 * trois étapes dans l'ordre où l'auteur les remplit — **Indicateur** (la
 * Cellule classée, choisie dans le sélecteur partagé), **Parmi** (une
 * expression sur les lettres de la liste du Cahier, évaluée relativement
 * au territoire du Modèle), **Comparaison** (N premiers / N % premiers /
 * N derniers / N % derniers). Sous le « Parmi », le résumé du groupe —
 * « en cours » tant que les données manquent, jamais un compte faux ;
 * sous la Comparaison, la lecture « rang n sur m » (Inconnu affiché comme
 * tel). Le groupe et le rang viennent de l'UNIQUE résolution du registre
 * (`resoudreGroupeRang`, `rangDuTerritoire`) — jamais un second calcul.
 */
import { computed, ref, useId, watch } from 'vue'

import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import type { AdmittedCohort } from '@/atelier/types'
import {
  FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES, FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS,
  FIGURE_FILTRE_EXPRESSION_MAX_LENGTH, FIGURE_FILTRE_LECTURE_EN_COURS_TEXT,
  FIGURE_FILTRE_MESUREE_SUR_LABEL, FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE,
  REGLE_INCONNU_LABEL, REGLE_RANG_BAS_MAX_LABEL, REGLE_RANG_BOTTOM_POURCENT_LABEL,
  REGLE_RANG_CHANGER_INDICATEUR_LABEL, REGLE_RANG_CHOISIR_INDICATEUR_LABEL,
  REGLE_RANG_COMPARAISON_LABEL, REGLE_RANG_INDICATEUR_LABEL, REGLE_RANG_LECTURE_LABEL,
  REGLE_RANG_MAX_LABEL, REGLE_RANG_PARMI_LABEL, REGLE_RANG_POURCENTAGE_LABEL,
  REGLE_RANG_TOP_POURCENT_LABEL, REGLE_RANG_VALEUR_LABEL,
  figureFiltreRetientLabel, regleRangSurLabel,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'

import type { FigureDiscoveryResource } from '../figure/discovery'
import { cleIndexCohorte, indexCohorts } from '../figure/core/cohortes'
import { FIGURE_LEVELS, type FigureLevel } from '../figure/types'
import ChampExpression from './ChampExpression.vue'
import { niveauxPublies } from './niveauxPublies'
import SelecteurVariableCondition from './SelecteurVariableCondition.vue'
import type { ListeConditionsCahier } from './listeCahier'
import {
  cellulesLuesCondition, rangDuTerritoire, resoudreGroupeRang,
} from '../regles/registreConditions'
import type { ConditionComparaisonRang, ConditionRang } from '../regles/types'

const props = withDefaults(defineProps<{
  condition: ConditionRang
  lettre: string
  liste: ListeConditionsCahier
  territoire: Territoire | null
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  chargement?: boolean
}>(), { chargement: false })

const emit = defineEmits<{ 'update:condition': [condition: ConditionRang] }>()

const uid = useId()
const idKind = `rang-comparaison-kind-${uid}`
const idValeur = `rang-comparaison-valeur-${uid}`

const ctxFiltre = computed(() => ({
  reference: props.reference,
  cohorts: indexCohorts(props.cohorts),
  discovery: props.discovery,
  territoireFocal: props.territoire ?? undefined,
  conditionsCahier: props.liste,
}))

/* ------------------------------------------------------------ Indicateur */

const selecteurOuvert = ref(false)
const ressourceChoisie = computed(() =>
  props.condition.cellule.resource
    ? resourceForCell(props.discovery, props.condition.cellule.resource) ?? null
    : null)
const nomIndicateur = computed(() => {
  if (!props.condition.cellule.resource) return null
  const ressource = ressourceChoisie.value
  return (ressource ? celluleTexte(ressource, props.condition.cellule) : '')
    || ressource?.label?.trim()
    || props.condition.cellule.resource
})
const niveauxOptions = computed<FigureLevel[]>(() => {
  const ressource = ressourceChoisie.value
  const options = ressource ? niveauxPublies(ressource) : [...FIGURE_LEVELS]
  return options.includes(props.condition.niveauMesure)
    ? options
    : [props.condition.niveauMesure, ...options]
})
function surIndicateur(ressource: FigureDiscoveryResource, coordinates: Record<string, string>): void {
  const publies = niveauxPublies(ressource)
  const niveauMesure = publies.includes(props.condition.niveauMesure)
    ? props.condition.niveauMesure
    : publies[0] ?? 'commune'
  selecteurOuvert.value = false
  emit('update:condition', {
    ...props.condition,
    cellule: { resource: ressource.resource_id, coordinates: { ...coordinates } },
    niveauMesure,
  })
}
function surNiveau(niveau: FigureLevel): void {
  emit('update:condition', { ...props.condition, niveauMesure: niveau })
}

/* ------------------------------------------------------------ Parmi + résumé */

const groupe = computed(() => resoudreGroupeRang(props.condition, props.liste, ctxFiltre.value, {
  lettrePropre: props.lettre,
  territoireFocal: props.territoire,
}))
const erreurParmi = computed(() => {
  if (!props.condition.parmi?.trim()) return null
  return groupe.value.erreur
})
/** Toutes les Cellules du Rang (indicateur + Parmi) sont-elles lues ? Sinon le résumé dit l'attente. */
const donneesPresentes = computed(() => {
  const requises = cellulesLuesCondition(props.condition, props.liste)
  if (!requises.length) return false
  const cles = new Set(props.cohorts.map((c) => c.key))
  return requises.every((lecture) => cles.has(cleIndexCohorte(lecture.cell, lecture.level)))
})
const enAttente = computed(() => props.chargement || !donneesPresentes.value)
const resumeGroupe = computed(() => {
  if (enAttente.value) return FIGURE_FILTRE_LECTURE_EN_COURS_TEXT
  if (groupe.value.erreur) return groupe.value.erreur.message
  return figureFiltreRetientLabel(groupe.value.passants.length, groupe.value.candidats.length, props.condition.niveauMesure)
})
function surParmi(texte: string): void {
  emit('update:condition', { ...props.condition, parmi: texte })
}

/* ------------------------------------------------------------ lecture du territoire */

const lectureRang = computed(() => {
  if (enAttente.value) return FIGURE_FILTRE_LECTURE_EN_COURS_TEXT
  if (!props.territoire) return REGLE_INCONNU_LABEL
  const lecture = rangDuTerritoire(props.condition, props.territoire, ctxFiltre.value, props.liste)
  return lecture ? regleRangSurLabel(lecture.rang, lecture.total) : REGLE_INCONNU_LABEL
})

/* ------------------------------------------------------------ Comparaison */

const estPourcentage = computed(() =>
  props.condition.comparaison.kind === 'top-pourcent' || props.condition.comparaison.kind === 'bottom-pourcent')
const valeurComparaison = computed(() => {
  const c = props.condition.comparaison
  return (c.kind === 'top-pourcent' || c.kind === 'bottom-pourcent') ? c.pourcentage : c.rang
})
function comparaisonAvec(kind: ConditionComparaisonRang['kind'], valeur: number): ConditionComparaisonRang {
  if (kind === 'top-pourcent' || kind === 'bottom-pourcent') return { kind, pourcentage: valeur }
  return { kind, rang: valeur } as ConditionComparaisonRang
}
function surComparaisonKind(kind: string): void {
  if (kind !== 'top-pourcent' && kind !== 'bottom-pourcent' && kind !== 'rang-max' && kind !== 'rang-bas-max') return
  const actuelle = valeurComparaison.value
  const valeur = Number.isFinite(actuelle) && actuelle > 0 ? actuelle : 1
  // Le tampon se vide : l'affichage repart de la valeur émise, jamais d'un
  // texte divergent de la valeur stockée (revue nit).
  tamponValeur.value = null
  emit('update:condition', { ...props.condition, comparaison: comparaisonAvec(kind, valeur) })
}
/**
 * Le tampon local du champ nombre (revue nit) : vider le champ ne devient
 * jamais « 0 » sous les doigts — le tampon garde le texte tapé, et la valeur
 * émise est NaN tant qu'il ne se lit pas (motif « comparaison » incomplète).
 */
const tamponValeur = ref<string | null>(null)
watch(() => props.condition.comparaison, (nouvelle) => {
  // Le tampon ne cède que devant un changement venu d'ailleurs (retour du
  // parent différent de ce qui a été tapé) ; champ vidé = tampon gardé.
  const tampon = tamponValeur.value
  if (tampon === null || !tampon.trim()) return
  const courante = (nouvelle.kind === 'top-pourcent' || nouvelle.kind === 'bottom-pourcent')
    ? nouvelle.pourcentage
    : nouvelle.rang
  if (Number(tampon.replace(',', '.')) !== courante) tamponValeur.value = null
})
const valeurAffichee = computed(() => tamponValeur.value ?? String(valeurComparaison.value))
function surComparaisonValeur(texte: string): void {
  tamponValeur.value = texte
  const valeur = texte.trim() ? Number(texte.replace(',', '.')) : Number.NaN
  emit('update:condition', {
    ...props.condition,
    comparaison: comparaisonAvec(props.condition.comparaison.kind, valeur),
  })
}
// Un changement d'indicateur ou de niveau rend le résumé à recalculer : rien
// d'autre à faire — le groupe et la lecture sont dérivés, jamais stockés.
watch(() => [props.condition.cellule.resource, props.condition.niveauMesure], () => {
  selecteurOuvert.value = false
})
</script>

<template>
  <div class="rang-editeur">
    <section class="rang-editeur__etape" data-rang-etape="indicateur">
      <p class="rang-editeur__etape-titre">{{ REGLE_RANG_INDICATEUR_LABEL }}</p>
      <p v-if="nomIndicateur" class="rang-editeur__indicateur" data-rang-indicateur>{{ nomIndicateur }}</p>
      <button
        type="button"
        class="rang-editeur__bouton"
        data-rang-choisir-indicateur
        @click="selecteurOuvert = !selecteurOuvert"
      >{{ nomIndicateur ? REGLE_RANG_CHANGER_INDICATEUR_LABEL : REGLE_RANG_CHOISIR_INDICATEUR_LABEL }}</button>
      <SelecteurVariableCondition
        v-if="selecteurOuvert"
        integre
        :discovery="discovery"
        :reference="reference"
        @choisir-cellule="surIndicateur"
      />
      <label v-if="nomIndicateur" class="rang-editeur__champ">
        <span>{{ FIGURE_FILTRE_MESUREE_SUR_LABEL }}</span>
        <select
          class="rang-editeur__input" data-rang-niveau
          :value="condition.niveauMesure"
          @change="surNiveau(($event.target as HTMLSelectElement).value as FigureLevel)"
        >
          <option v-for="option in niveauxOptions" :key="option" :value="option">
            {{ FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE[option] }}
          </option>
        </select>
      </label>
    </section>

    <section class="rang-editeur__etape" data-rang-etape="parmi">
      <ChampExpression
        :label="REGLE_RANG_PARMI_LABEL"
        :texte="condition.parmi"
        :erreur="erreurParmi"
        :aide-operateurs="FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS"
        :aide-exemples="FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES"
        :maxlength="FIGURE_FILTRE_EXPRESSION_MAX_LENGTH"
        @update:texte="surParmi"
      />
      <p class="rang-editeur__resume" data-rang-resume-groupe role="status">{{ resumeGroupe }}</p>
    </section>

    <section class="rang-editeur__etape" data-rang-etape="comparaison">
      <div class="rang-editeur__champ">
        <label :for="idKind">{{ REGLE_RANG_COMPARAISON_LABEL }}</label>
        <select
          :id="idKind"
          class="rang-editeur__input" data-rang-comparaison-kind
          :value="condition.comparaison.kind"
          @change="surComparaisonKind(($event.target as HTMLSelectElement).value)"
        >
          <option value="rang-max">{{ REGLE_RANG_MAX_LABEL }}</option>
          <option value="top-pourcent">{{ REGLE_RANG_TOP_POURCENT_LABEL }}</option>
          <option value="rang-bas-max">{{ REGLE_RANG_BAS_MAX_LABEL }}</option>
          <option value="bottom-pourcent">{{ REGLE_RANG_BOTTOM_POURCENT_LABEL }}</option>
        </select>
      </div>
      <div class="rang-editeur__champ">
        <label :for="idValeur">{{ estPourcentage ? REGLE_RANG_POURCENTAGE_LABEL : REGLE_RANG_VALEUR_LABEL }}</label>
        <input
          :id="idValeur"
          class="rang-editeur__input" data-rang-comparaison-valeur
          type="number" min="1" step="1" inputmode="numeric"
          :max="estPourcentage ? 100 : undefined"
          :value="valeurAffichee"
          @input="surComparaisonValeur(($event.target as HTMLInputElement).value)"
        />
      </div>
      <p class="rang-editeur__resume" data-rang-lecture role="status">
        {{ REGLE_RANG_LECTURE_LABEL }} : {{ lectureRang }}
      </p>
    </section>
  </div>
</template>

<style scoped>
.rang-editeur { display: grid; gap: var(--space-3); min-width: 0; }
.rang-editeur__etape { display: grid; gap: 6px; min-width: 0; }
.rang-editeur__etape-titre { display: block; margin: 0; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.rang-editeur__indicateur { margin: 0; font: 600 0.95rem/1.4 var(--font-body); overflow-wrap: anywhere; }
.rang-editeur__bouton { justify-self: start; min-height: 2.2rem; padding: 0.35rem 0.8rem; border: 1px solid var(--red); background: transparent; color: var(--red); font: 600 0.9rem/1.3 var(--font-body); cursor: pointer; }
.rang-editeur__bouton:hover { font-weight: 700; }
.rang-editeur__bouton:focus-visible { outline: var(--focus-ring); outline-offset: 2px; font-weight: 700; }
.rang-editeur__champ { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.rang-editeur__input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.rang-editeur__resume { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
</style>
