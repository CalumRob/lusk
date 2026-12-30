<script setup lang="ts">
/**
 * Le détail du mode Rang d'une Condition d'indicateur (#1656) : **Parmi**
 * territorial (revue round 11) — zéro, une ou plusieurs catégories de
 * référence partagées avec le territoire classé (cases dérivées du contrat
 * publié de la référence, jamais une liste codée ici ; vide = le niveau
 * entier) — puis **Comparaison** (N premiers / N % premiers / N derniers /
 * N % derniers), sous le résumé du groupe du territoire courant (« en
 * cours » tant que les données manquent, « Sans territoire » sans focal,
 * jamais un compte faux) et la lecture « rang n sur m » (Inconnu affiché
 * comme tel). L'indicateur et son niveau mesuré sont l'étape PARTAGÉE
 * amont (`DetailCondition` : titre, « Mesurée sur », bascule Valeur | Rang)
 * — aucun second sélecteur ici. Le groupe et le rang viennent de l'UNIQUE
 * résolution du registre (`resoudreGroupeRang`, `rangDuTerritoire`).
 */
import { computed, ref, useId, watch } from 'vue'

import type { AdmittedCohort } from '@/atelier/types'
import {
  FIGURE_FILTRE_LECTURE_EN_COURS_TEXT,
  REGLE_INCONNU_LABEL, REGLE_RANG_BAS_MAX_LABEL, REGLE_RANG_BOTTOM_POURCENT_LABEL,
  REGLE_RANG_COMPARAISON_LABEL, REGLE_RANG_LECTURE_LABEL,
  REGLE_RANG_MAX_LABEL, REGLE_RANG_PARMI_LABEL, REGLE_RANG_POURCENTAGE_LABEL,
  REGLE_RANG_TOP_POURCENT_LABEL, REGLE_RANG_VALEUR_LABEL, REGLE_SANS_TERRITOIRE_LABEL,
  figureFiltreRetientLabel, regleRangSurLabel,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'

import type { FigureDiscoveryResource } from '../figure/discovery'
import { cleIndexCohorte, indexCohorts } from '../figure/core/cohortes'
import { attributsDisponibles } from '../figure/referencesCouleur'
import type { ListeConditionsCahier } from './listeCahier'
import {
  categorieParmiApplicable, cellulesLuesCondition, rangDuTerritoire, resoudreGroupeRang,
} from '../regles/registreConditions'
import type { ConditionComparaisonRang, ConditionRang } from '../regles/types'

const props = withDefaults(defineProps<{
  condition: ConditionRang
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
  territoireFocal: props.territoire,
}))

/* ------------------------------------------------------------ Parmi + résumé */

/**
 * Les catégories offertes au niveau mesuré : la loi statique du registre
 * (`categorieParmiApplicable`), filtrée en présentation par ce que la
 * référence chargée porte réellement (`attributsDisponibles`).
 */
const categoriesParmi = computed(() => attributsDisponibles(props.reference, props.condition.niveauMesure)
  .filter((attribut) => categorieParmiApplicable(attribut.key, props.condition.niveauMesure)))
function surCategorie(cle: string, coche: boolean): void {
  const choisies = new Set(props.condition.parmi)
  if (coche) choisies.add(cle)
  else choisies.delete(cle)
  // Ordre du registre publié (attributsDisponibles suit ATTRIBUTS_REFERENCE).
  const parmi = categoriesParmi.value.map((attribut) => attribut.key).filter((id) => choisies.has(id))
  emit('update:condition', { ...props.condition, parmi })
}

const groupe = computed(() => resoudreGroupeRang(props.condition, ctxFiltre.value, props.territoire))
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
  if (!props.territoire) return REGLE_SANS_TERRITOIRE_LABEL
  if (!groupe.value.complet) return REGLE_INCONNU_LABEL
  return figureFiltreRetientLabel(groupe.value.passants.length, groupe.value.candidats.length, props.condition.niveauMesure)
})

/* ------------------------------------------------------------ lecture du territoire */

const lectureRang = computed(() => {
  if (enAttente.value) return FIGURE_FILTRE_LECTURE_EN_COURS_TEXT
  if (!props.territoire) return REGLE_INCONNU_LABEL
  const lecture = rangDuTerritoire(props.condition, props.territoire, ctxFiltre.value)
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
</script>

<template>
  <div class="rang-editeur">
    <section class="rang-editeur__etape" data-rang-etape="parmi">
      <p class="rang-editeur__etape-titre">{{ REGLE_RANG_PARMI_LABEL }}</p>
      <div class="rang-editeur__categories" role="group" :aria-label="REGLE_RANG_PARMI_LABEL">
        <label v-for="attribut in categoriesParmi" :key="attribut.key" class="rang-editeur__categorie">
          <input
            type="checkbox"
            :data-rang-categorie="attribut.key"
            :checked="condition.parmi.includes(attribut.key)"
            @change="surCategorie(attribut.key, ($event.target as HTMLInputElement).checked)"
          />
          <span>{{ attribut.label }}</span>
        </label>
      </div>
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
.rang-editeur__champ { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.rang-editeur__input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.rang-editeur__resume { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.rang-editeur__etape-titre { display: block; margin: 0; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); }
.rang-editeur__categories { display: grid; gap: 4px; }
.rang-editeur__categorie { display: flex; align-items: center; gap: 8px; font: 400 0.9rem/1.35 var(--font-body); cursor: pointer; }
</style>
