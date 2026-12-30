<script setup lang="ts">
/**
 * L'éditeur du filtre de population (#1654, ADR-0060 décisions 1–2) :
 * le filtre d'une figure n'est plus qu'une EXPRESSION sur les lettres de
 * la liste des Conditions du Cahier, vide par défaut (aucune restriction).
 * À gauche, les Conditions nommées par l'expression ; à droite, le réglage
 * de la sélection — bornes sur l'étendue observée pour une variable
 * numérique, catégories comptées pour un attribut de référence — et, par
 * le bouton « Toutes les conditions du Cahier », la vue de toute la liste
 * (choisir une Condition existante ou en créer une, « utilisée par… »,
 * suppression refusée quand elle est encore nommée).
 *
 * Interface (cf. PR #1654, « Interface de FiltreEditor ») :
 * - en entrée : `modelValue` (l'expression, texte seul), `conditions`
 *   (la liste du Cahier), `utilisations` (lettre → libellés d'usages) et le
 *   contexte de lecture inchangé (niveaux, découverte, référence, cohortes) ;
 * - en sortie : `update:modelValue` (nouvelle expression) et
 *   `update:conditions` (nouvelle liste) — chaque création, modification
 *   ou suppression d'une Condition sort par l'événement, jamais en place.
 * Le composant ne possède aucune donnée durable : l'hôte tient le brouillon
 * (expression + liste) et ne commit rien avant le « Valider » du dialogue.
 * Modifier une Condition partagée la modifie partout ; « Modifier pour
 * cette figure seulement » en copie une nouvelle lettre et la substitue
 * dans la présente expression.
 */
import { computed, nextTick, ref, watch } from 'vue'

import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import {
  ANNULER_LABEL,
  FIGURE_FILTRE_AJOUTER_CONDITION_LABEL, FIGURE_FILTRE_AUCUNE_CONDITION_TEXT,
  FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL, FIGURE_FILTRE_CONDITIONS_LABEL,
  FIGURE_FILTRE_COPIE_FIGURE_LABEL, FIGURE_FILTRE_CREER_CONDITION_LABEL,
  FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES, FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS, FIGURE_FILTRE_EXPRESSION_LABEL,
  FIGURE_FILTRE_EXPRESSION_MAX_LENGTH, FIGURE_FILTRE_EXPRESSION_VIDE_AIDE_TEXT,
  FIGURE_FILTRE_EFFET_AUCUN_TEXT, FIGURE_FILTRE_EFFET_BARRES_VARIE_TEXT, FIGURE_FILTRE_EFFET_DANS_VIDE_TEXT,
  FIGURE_FILTRE_EFFET_LIBRE_TEXT, FIGURE_FILTRE_LISTE_TITRE_LABEL,
  FIGURE_FILTRE_MODIFIER_CONDITION_LABEL, FIGURE_FILTRE_CONDITION_NIVEAU_TEXT,
  FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE, FIGURE_FILTRE_RETIRER_CONDITION_LABEL,
  FIGURE_FILTRE_SUPPRIMER_CONDITION_LABEL, FIGURE_FILTRE_TOUTES_CONDITIONS_LABEL,
  FIGURE_FILTRE_UTILISER_CONDITION_LABEL,
  REGLE_CONDITION_NOM_LABEL,
  conditionEncoreUtiliseeLabel, conditionUtiliseeParLabel,
  figureFiltreEffetInclusionAutreNiveauLabel, figureFiltreEffetInclusionMemeNiveauLabel,
  figureFiltreEffetMembresBarresLabel, figureFiltreEffetMembresCourbesLabel, figureFiltreEffetRecalculLabel, figureFiltreRetientLabel,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import { bornesDepuisCondition, conditionDepuisBornes, etatLibre } from '@/cahier/conditions/bornes'
import CartesConditions from '@/cahier/conditions/CartesConditions.vue'
import ChampExpression from '@/cahier/conditions/ChampExpression.vue'
import DetailCondition from '@/cahier/conditions/DetailCondition.vue'
import SelecteurVariableCondition from '@/cahier/conditions/SelecteurVariableCondition.vue'
import {
  ajouterCondition, copierCondition, entreeFiltreDepuisTest,
  lettresDeLaListe, lettresReferencees, modifierConditionDuCahier,
  resoudreFiltreDepuisListe, retirerCondition as retirerDeLaListe,
  testDepuisEntreeFiltre, type ListeConditionsCahier,
} from '@/cahier/conditions/listeCahier'
import type { ConditionRegleEntree } from '@/cahier/regles/types'
import { verbaliserCondition } from '@/cahier/regles/registreConditions'

import type { FigureDiscoveryResource } from '../discovery'
import { cleIndexCohorte, indexCohorts } from '../core/cohortes'
import {
  ancetreAuNiveau, compterRetenusCondition, descendantsAuNiveau, effetPredicatFiltre,
  libelleConditionFiltre, rangNiveau,
  type FiltreConditionEntree,
} from '../core/filtre'
import {
  VALEUR_RELATIVE_TERRITOIRE, attributReference, categoriesReference,
} from '../referencesCouleur'
import { FIGURE_LEVELS, type FigureLevel } from '../types'

defineOptions({ name: 'FiltreEditor' })

const props = withDefaults(defineProps<{
  /** L'expression du filtre sur les lettres de la liste ; vide = aucune restriction. */
  modelValue: string
  /** La liste des Conditions du Cahier (lecture seule : tout changement sort en événement). */
  conditions: ListeConditionsCahier
  /** Les utilisations déjà connues de chaque lettre (« utilisée par… »), libellés fournis par l'hôte. */
  utilisations?: Readonly<Record<string, readonly string[]>>
  niveauLignes: FigureLevel
  /**
   * Barres : niveau COMMUN des territoires de segments — l'effet se juge contre
   * lui ; null quand les segments n'ont pas tous le même niveau (phrase neutre).
   */
  niveauSegment?: FigureLevel | null
  /** Barres et Courbes : territoires résolus des segments — les candidats sont leur union au niveau mesuré (S1). */
  territoiresSegments?: readonly Territoire[]
  /**
   * `nuage` : inclusion des lignes ; `barres`, `courbe` et `anneau` :
   * appartenance seulement, avec recalcul des points/segments/parts sur les
   * membres passants.
   */
  mode: 'nuage' | 'barres' | 'courbe' | 'anneau'
  discovery: readonly FigureDiscoveryResource[]
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  /** Une lecture du brouillon est en cours : « Lecture en cours… », jamais « aucune valeur ». */
  chargement?: boolean
  /** Le compte du modèle composé du brouillon (jamais un second calcul). */
  apercu?: string | null
  /**
   * Le territoire focal du Cahier (#1463) : l'entrée relative « Même X que le
   * territoire » n'existe que s'il résout l'attribut de la condition choisie.
   */
  territoire?: Territoire | null
}>(), { utilisations: () => ({}), chargement: false, apercu: null, territoire: null })

const emit = defineEmits<{
  'update:modelValue': [expression: string]
  'update:conditions': [liste: ListeConditionsCahier]
}>()

const ctxVerbalisation = computed(() => ({ discovery: props.discovery, reference: props.reference }))
const lettresListe = computed(() => lettresDeLaListe(props.conditions))
const lettresReferenceesCourantes = computed(() =>
  lettresReferencees(props.modelValue).filter((lettre) => props.conditions.entrees[lettre]))
const lettreSelectionnee = ref<string | null>(null)
watch(lettresListe, (nouvelles) => {
  if (lettreSelectionnee.value && !nouvelles.includes(lettreSelectionnee.value)) {
    lettreSelectionnee.value = null
  }
})
// Changement de portée ou de brouillon (l'expression vient de l'hôte) : la
// sélection explicite d'une autre portée ne doit pas fuiter dans celle-ci.
watch(() => props.modelValue, (nouvelle) => {
  if (lettreSelectionnee.value && !lettresReferencees(nouvelle).includes(lettreSelectionnee.value)) {
    lettreSelectionnee.value = null
  }
})

const selectionnee = computed<{ lettre: string; entree: ConditionRegleEntree } | null>(() => {
  // Jamais la première de la liste hors expression : le détail ne montre
  // que la sélection explicite ou une lettre nommée par l'expression.
  const candidates = [
    lettreSelectionnee.value,
    lettresReferenceesCourantes.value[0],
  ]
  for (const lettre of candidates) {
    if (!lettre) continue
    const entree = props.conditions.entrees[lettre]
    if (entree) return { lettre, entree }
  }
  return null
})
/** L'entrée du moteur de filtre de la sélection (null pour une Condition de niveau). */
const entreeFiltreSelection = computed<FiltreConditionEntree | null>(() =>
  selectionnee.value ? entreeFiltreDepuisTest(selectionnee.value.entree.condition) : null)

const erreurExpression = computed(() =>
  resoudreFiltreDepuisListe(props.modelValue, props.conditions).erreur)

/* ------------------------------------------------------- texte d'expression */

/** Les jetons d'un texte d'expression : mots, parenthèses (espaces perdus, reconstruits à la jointure). */
function jetonsExpression(texte: string): string[] {
  return texte.match(/[A-Za-zÀ-ÿ]+|\(|\)/g) ?? []
}

function joindreJetons(jetons: string[]): string {
  return jetons.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')')
}

const OPERATEURS_EXPRESSION = new Set(['ET', 'AND', 'OU', 'OR', 'NON', 'NOT'])

/** Retire une lettre de l'expression et nettoie les opérateurs pendants — le texte restant reste lisible. */
function retirerLettreDeExpression(texte: string, lettre: string): string {
  let jetons = jetonsExpression(texte).filter((jeton) => jeton.toUpperCase() !== lettre.toUpperCase())
  let change = true
  while (change && jetons.length) {
    change = false
    // Opérateur en tête ou en queue, parenthèses vides, opérateur contre une parenthèse.
    if (OPERATEURS_EXPRESSION.has(jetons[0]!.toUpperCase())) { jetons = jetons.slice(1); change = true; continue }
    const dernier = jetons[jetons.length - 1]!
    if (OPERATEURS_EXPRESSION.has(dernier.toUpperCase())) { jetons = jetons.slice(0, -1); change = true; continue }
    const vide = jetons.findIndex((jeton, i) => jeton === '(' && jetons[i + 1] === ')')
    if (vide >= 0) { jetons = [...jetons.slice(0, vide), ...jetons.slice(vide + 2)]; change = true; continue }
    const contreOuvrante = jetons.findIndex((jeton, i) =>
      jeton === '(' && OPERATEURS_EXPRESSION.has(jetons[i + 1]?.toUpperCase() ?? ''))
    if (contreOuvrante >= 0) { jetons.splice(contreOuvrante + 1, 1); change = true; continue }
    const contreFermante = jetons.findIndex((jeton, i) =>
      jeton === ')' && OPERATEURS_EXPRESSION.has(jetons[i - 1]?.toUpperCase() ?? ''))
    if (contreFermante > 0) { jetons.splice(contreFermante - 1, 1); change = true; continue }
    const doubleOperateur = jetons.findIndex((jeton, i) =>
      i > 0 && OPERATEURS_EXPRESSION.has(jeton.toUpperCase())
      && OPERATEURS_EXPRESSION.has(jetons[i - 1]!.toUpperCase()))
    if (doubleOperateur > 0) { jetons.splice(doubleOperateur - 1, 1); change = true; continue }
  }
  return joindreJetons(jetons)
}

/** Substitue une lettre par une autre dans le texte (copie « pour cette figure seulement »). */
function remplacerLettreDansExpression(texte: string, ancienne: string, nouvelle: string): string {
  return joindreJetons(jetonsExpression(texte).map((jeton) =>
    jeton.toUpperCase() === ancienne.toUpperCase() ? nouvelle : jeton))
}

function ajouterLettreExpression(texte: string, lettre: string): string {
  const base = texte.trim()
  return base ? `${base} ET ${lettre}` : lettre
}

function surExpression(texte: string): void {
  emit('update:modelValue', texte)
}

function retirerCarte(lettre: string): void {
  emit('update:modelValue', retirerLettreDeExpression(props.modelValue, lettre))
  if (lettreSelectionnee.value === lettre) lettreSelectionnee.value = null
}

/* ---------------------------------------------------------- lignes de conditions */

function lignePourLettre(lettre: string): string {
  const entree = props.conditions.entrees[lettre]
  if (!entree) return lettre
  const nom = entree.nom?.trim()
  const suffixeNiveau = entree.condition.kind === 'niveau'
    ? ''
    : ` — mesurée sur ${FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE[entree.condition.niveauMesure]}`
  const base = entree.condition.kind === 'niveau'
    ? verbaliserCondition(entree.condition, ctxVerbalisation.value)
    : libelleConditionFiltre(entreeFiltreDepuisTest(entree.condition)!, ctxVerbalisation.value)
  return `${nom ? `${nom} — ` : ''}${base}${suffixeNiveau}`
}
/** Le nom de la variable d'une condition : cliquable dans la ligne, il ouvre le sélecteur. */
function nomVariablePourLettre(lettre: string): string {
  const entree = props.conditions.entrees[lettre]
  if (!entree) return lettre
  const converted = entreeFiltreDepuisTest(entree.condition)
  if (!converted) return lignePourLettre(lettre)
  if (converted.source.kind === 'reference') {
    return attributReference(converted.source.attribut)?.label ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
  }
  const ressource = resourceForCell(props.discovery, converted.source.cellule.resource)
  return (ressource ? celluleTexte(ressource, converted.source.cellule) : '')
    || ressource?.label?.trim()
    || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
}
const entreesCartes = computed(() => lettresReferenceesCourantes.value.map((lettre) => ({
  lettre,
  ligne: lignePourLettre(lettre),
  nom: nomVariablePourLettre(lettre),
  valeurTexte: conditionUtiliseeParLabel(props.utilisations[lettre] ?? []),
})))
const phraseEffet = computed(() => {
  const sel = selectionnee.value
  if (!sel) return ''
  if (sel.entree.condition.kind === 'niveau') return FIGURE_FILTRE_CONDITION_NIVEAU_TEXT
  const entree = entreeFiltreSelection.value
  if (!entree) return FIGURE_FILTRE_CONDITION_NIVEAU_TEXT
  if (entree.libre) return FIGURE_FILTRE_EFFET_LIBRE_TEXT
  if (entree.condition.kind === 'dans' && entree.condition.valeurs.length === 0) {
    return FIGURE_FILTRE_EFFET_DANS_VIDE_TEXT
  }
  // Barres (#1453 revue) : l'effet se juge contre le niveau des territoires
  // RÉSOLUS des segments, jamais contre le niveau de lignes. Niveau commun
  // inconnu (mixte ou irrésolu) = phrase neutre, jamais « sans effet ».
  if (props.mode !== 'nuage' && !props.niveauSegment) {
    return FIGURE_FILTRE_EFFET_BARRES_VARIE_TEXT
  }
  const mesure = entree.source.niveau
  const niveauEffet = props.mode !== 'nuage' ? props.niveauSegment! : props.niveauLignes
  const effet = effetPredicatFiltre({ kind: 'predicat', ...entree }, niveauEffet, props.mode)
  if (effet === 'membres') {
    if (props.mode === 'courbe') return figureFiltreEffetMembresCourbesLabel(mesure)
    return props.mode === 'barres' || props.mode === 'anneau'
      ? figureFiltreEffetMembresBarresLabel(mesure)
      : figureFiltreEffetRecalculLabel(props.niveauLignes, mesure)
  }
  if (effet === 'inclusion') {
    return mesure === props.niveauLignes
      ? figureFiltreEffetInclusionMemeNiveauLabel(props.niveauLignes)
      : figureFiltreEffetInclusionAutreNiveauLabel(props.niveauLignes, mesure)
  }
  return FIGURE_FILTRE_EFFET_AUCUN_TEXT
})

function fixerNom(lettre: string, nom: string): void {
  emit('update:conditions', modifierConditionDuCahier(props.conditions, lettre, { nom: nom.trim() || null }))
}

function copierPourCetteFigure(): void {
  const sel = selectionnee.value
  if (!sel) return
  const copie = copierCondition(props.conditions, sel.lettre)
  if (!copie) return
  emit('update:conditions', copie.liste)
  emit('update:modelValue', remplacerLettreDansExpression(props.modelValue, sel.lettre, copie.lettre))
  lettreSelectionnee.value = copie.lettre
}

/* ---------------------------------------------------------- vue de toute la liste */

const vueListeOuverte = ref(false)
const refusSuppression = ref<string | null>(null)

function ouvrirListe(): void {
  vueListeOuverte.value = true
  refusSuppression.value = null
}
function fermerListe(): void {
  vueListeOuverte.value = false
}
function utiliserDepuisListe(lettre: string): void {
  emit('update:modelValue', ajouterLettreExpression(props.modelValue, lettre))
  lettreSelectionnee.value = lettre
  vueListeOuverte.value = false
}
function modifierDepuisListe(lettre: string): void {
  lettreSelectionnee.value = lettre
  vueListeOuverte.value = false
}
function supprimerDepuisListe(lettre: string): void {
  const usages: string[] = []
  if (lettresReferencees(props.modelValue).includes(lettre)) usages.push('le filtre en cours')
  for (const usage of props.utilisations[lettre] ?? []) {
    if (!usages.includes(usage)) usages.push(usage)
  }
  if (usages.length) {
    refusSuppression.value = conditionEncoreUtiliseeLabel(lettre, usages)
    return
  }
  refusSuppression.value = null
  emit('update:conditions', retirerDeLaListe(props.conditions, lettre))
  if (lettreSelectionnee.value === lettre) lettreSelectionnee.value = null
}

/* ---------------------------------------------------------- sélecteur de variable */

const selecteurOuvert = ref<null | { mode: 'ajout' } | { mode: 'remplacement'; lettre: string }>(null)

function ouvrirPourLettre(lettre: string): void {
  lettreSelectionnee.value = lettre
  vueListeOuverte.value = false
  selecteurOuvert.value = { mode: 'remplacement', lettre }
}
function revenirAuDetail(): void {
  void nextTick(() => {
    document.querySelector('[data-filtre-detail]')?.scrollIntoView?.({ block: 'start', behavior: 'auto' })
  })
}
function niveauxPublies(ressource: FigureDiscoveryResource): FigureLevel[] {
  const autorises = ressource.allowed_levels
    ? FIGURE_LEVELS.filter((niveau) => ressource.allowed_levels!.includes(niveau))
    : [...FIGURE_LEVELS]
  return autorises.length ? autorises : [...FIGURE_LEVELS]
}
/**
 * Une variable choisie devient un test de Condition : en ajout une nouvelle
 * Condition (nouvelle lettre permanente, nommée par l'expression) ; en
 * remplacement le test de la Condition choisie (partagé partout, nom gardé).
 */
function commettreVariable(entree: FiltreConditionEntree): void {
  const test = testDepuisEntreeFiltre(entree)
  const cible = selecteurOuvert.value
  if (!test || !cible) return
  let lettre: string
  if (cible.mode === 'remplacement') {
    lettre = cible.lettre
    emit('update:conditions', modifierConditionDuCahier(props.conditions, lettre, { condition: test }))
  } else {
    const ajout = ajouterCondition(props.conditions, test)
    lettre = ajout.lettre
    emit('update:conditions', ajout.liste)
    // Une Valeur libre (aucun seuil posé) n'entre pas encore dans
    // l'expression — l'ancienne expression automatique l'excluait ; elle y
    // entre quand la borne se pose (`appliquerBornes`).
    if (!(test.kind === 'valeur' && test.libre)) {
      emit('update:modelValue', ajouterLettreExpression(props.modelValue, lettre))
    }
  }
  lettreSelectionnee.value = lettre
  selecteurOuvert.value = null
  vueListeOuverte.value = false
  revenirAuDetail()
}
function choisirReference(attributKey: string): void {
  const attribut = attributReference(attributKey)
  if (!attribut) return
  const niveaux = attribut.niveaux.filter((n) => categoriesReference(attribut, props.reference, n).length > 0)
  const niveau = niveaux.includes(props.niveauLignes) ? props.niveauLignes : niveaux[0] ?? attribut.niveaux[0]!
  commettreVariable({
    source: { kind: 'reference', attribut: attributKey, niveau },
    condition: { kind: 'dans', valeurs: [] },
  })
}
function onChoisirCellule(ressource: FigureDiscoveryResource, coordinates: Record<string, string>): void {
  const publies = niveauxPublies(ressource)
  const niveau = publies.includes(props.niveauLignes) ? props.niveauLignes : publies[0]!
  const source = { kind: 'cellule' as const, cellule: { resource: ressource.resource_id, coordinates: { ...coordinates } }, niveau }
  commettreVariable({ source, ...etatLibre() })
}

/* ---------------------------------------------------------- valeurs candidates et étendue observée */

const cacheCandidats = new WeakMap<object, Map<string, Set<string>>>()
function cleCandidats(): string {
  if ((props.mode === 'barres' || props.mode === 'anneau') && props.territoiresSegments?.length) {
    return `segments:${props.territoiresSegments.map((t) => `${t.type}:${t.territoire}`).join(',')}`
  }
  return props.niveauLignes
}
function identifiantsCandidats(niveau: FigureLevel): Set<string> {
  let parReference = cacheCandidats.get(props.reference)
  if (!parReference) {
    parReference = new Map()
    cacheCandidats.set(props.reference, parReference)
  }
  const cle = `${cleCandidats()}|${niveau}`
  const enCache = parReference.get(cle)
  if (enCache) return enCache
  const calcule = calculerIdentifiantsCandidats(niveau)
  parReference.set(cle, calcule)
  return calcule
}
function calculerIdentifiantsCandidats(niveau: FigureLevel): Set<string> {
  if ((props.mode === 'barres' || props.mode === 'anneau') && props.territoiresSegments?.length) {
    const ids = new Set<string>()
    for (const territoireSegment of props.territoiresSegments) {
      const typeSegment = territoireSegment.type as FigureLevel
      if (niveau === typeSegment) ids.add(territoireSegment.territoire)
      else if (rangNiveau(niveau) < rangNiveau(typeSegment)) {
        for (const descendant of descendantsAuNiveau(territoireSegment, niveau, props.reference)) {
          ids.add(descendant.territoire)
        }
      } else {
        const ancetre = ancetreAuNiveau(territoireSegment, niveau, props.reference)
        if (ancetre) ids.add(ancetre.territoire)
      }
    }
    return ids
  }
  const lignes = props.reference.filter((t) => t.type === props.niveauLignes)
  if (niveau === props.niveauLignes) return new Set(lignes.map((t) => t.territoire))
  const ids = new Set<string>()
  if (rangNiveau(niveau) < rangNiveau(props.niveauLignes)) {
    for (const ligne of lignes) {
      for (const descendant of descendantsAuNiveau(ligne, niveau, props.reference)) ids.add(descendant.territoire)
    }
  } else {
    for (const ligne of lignes) {
      const ancetre = ancetreAuNiveau(ligne, niveau, props.reference)
      if (ancetre) ids.add(ancetre.territoire)
    }
  }
  return ids
}

function valeursCandidates(entree: FiltreConditionEntree): number[] {
  if (entree.source.kind !== 'cellule') return []
  const { cellule, niveau } = entree.source
  const cohort = props.cohorts.find((c) => c.key === cleIndexCohorte(cellule, niveau))
  if (!cohort) return []
  const candidats = identifiantsCandidats(niveau)
  const valeurs: number[] = []
  for (const ligne of cohort.values) {
    if (!candidats.has(ligne.territory) || ligne.value === null || !Number.isFinite(ligne.value)) continue
    valeurs.push(ligne.value)
  }
  return valeurs
}

interface EtendueCache {
  minimum: number
  maximum: number
  mediane: number
  nombre: number
}
const cacheEtendues = new WeakMap<Set<string>, Map<string, EtendueCache>>()
function cohorteDe(entree: FiltreConditionEntree) {
  if (entree.source.kind !== 'cellule') return undefined
  const { cellule, niveau } = entree.source
  return props.cohorts.find((c) => c.key === cleIndexCohorte(cellule, niveau))
}
function etenduePour(entree: FiltreConditionEntree): EtendueCache | null {
  if (!cohorteDe(entree)) return null
  const { cellule, niveau } = entree.source.kind === 'cellule' ? entree.source : (null as never)
  const candidats = identifiantsCandidats(niveau)
  let parCandidats = cacheEtendues.get(candidats)
  if (!parCandidats) {
    parCandidats = new Map()
    cacheEtendues.set(candidats, parCandidats)
  }
  const cle = cellKey(cellule)
  const enCache = parCandidats.get(cle)
  if (enCache) return enCache
  const valeurs = valeursCandidates(entree)
  let calcule: EtendueCache
  if (!valeurs.length) {
    calcule = { minimum: 0, maximum: 0, mediane: 0, nombre: 0 }
  } else {
    const triees = [...valeurs].sort((a, b) => a - b)
    calcule = {
      minimum: triees[0]!,
      maximum: triees[triees.length - 1]!,
      mediane: triees[Math.floor(triees.length / 2)]!,
      nombre: triees.length,
    }
  }
  parCandidats.set(cle, calcule)
  return calcule
}
const cohorteSelection = computed(() => (entreeFiltreSelection.value ? cohorteDe(entreeFiltreSelection.value) : undefined))
const etendueSelectionComplete = computed(() => (entreeFiltreSelection.value ? etenduePour(entreeFiltreSelection.value) : null))
const etendueSelection = computed(() => {
  const e = etendueSelectionComplete.value
  return e && e.nombre ? { minimum: e.minimum, maximum: e.maximum } : null
})
const indexCohortes = computed(() => indexCohorts(props.cohorts))
const texteRetenuSelection = computed<string | null>(() => {
  const entree = entreeFiltreSelection.value
  if (!entree || entree.libre) return null
  const { source } = entree
  if (source.kind === 'cellule') {
    const cohort = indexCohortes.value.get(cleIndexCohorte(source.cellule, source.niveau))
    if (!cohort || cohort.availability.status !== 'available') return null
  }
  const ids = identifiantsCandidats(source.niveau)
  const candidats = props.reference.filter((t) => ids.has(t.territoire))
  const compte = compterRetenusCondition(entree, candidats, {
    reference: props.reference, cohorts: indexCohortes.value, discovery: props.discovery,
    territoireFocal: props.territoire,
  })
  return compte ? figureFiltreRetientLabel(compte.retenus, compte.total, source.niveau) : null
})
const bornesSelection = computed(() => {
  const entree = entreeFiltreSelection.value
  return entree ? bornesDepuisCondition(entree, etendueSelection.value) : null
})
function appliquerBornes(minimum: number, maximum: number): void {
  const sel = selectionnee.value
  const etendue = etendueSelection.value
  if (!sel || sel.entree.condition.kind !== 'valeur' || !etendue || !Number.isFinite(minimum) || !Number.isFinite(maximum)) return
  const seuil = conditionDepuisBornes(minimum, maximum, etendue)
  const { libre: _libreAvant, ...sansLibre } = sel.entree.condition
  void _libreAvant
  replaceTest(sel.lettre, {
    ...sansLibre,
    condition: seuil.condition,
    ...(seuil.libre ? { libre: true as const } : {}),
  })
  // Le seuil posé fait entrer la lettre dans l'expression si elle n'y est
  // pas encore (Valeur fraîche ajoutée libre, exclue à l'ajout).
  if (!seuil.libre && !lettresReferencees(props.modelValue).includes(sel.lettre)) {
    emit('update:modelValue', ajouterLettreExpression(props.modelValue, sel.lettre))
  }
}
function replaceTest(lettre: string, condition: ConditionRegleEntree['condition']): void {
  emit('update:conditions', modifierConditionDuCahier(props.conditions, lettre, { condition }))
}

/* ---------------------------------------------------------- « mesurée sur » et catégories */

function niveauxOptions(entree: FiltreConditionEntree): FigureLevel[] {
  let options: FigureLevel[]
  if (entree.source.kind === 'reference') {
    const attribut = attributReference(entree.source.attribut)
    options = attribut
      ? attribut.niveaux.filter((n) => categoriesReference(attribut, props.reference, n).length > 0)
      : []
  } else {
    const ressource = resourceForCell(props.discovery, entree.source.cellule.resource)
    options = ressource ? niveauxPublies(ressource) : [...FIGURE_LEVELS]
  }
  return options.includes(entree.source.niveau) ? options : [entree.source.niveau, ...options]
}
function surNiveau(niveau: FigureLevel): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind === 'niveau') return
  const test = sel.entree.condition
  if (test.kind === 'attribut') {
    const attribut = attributReference(test.attribut)
    const cles = attribut
      ? new Set(categoriesReference(attribut, props.reference, niveau).map((c) => c.key))
      : new Set<string>()
    replaceTest(sel.lettre, {
      ...test,
      niveauMesure: niveau,
      valeurs: test.valeurs.filter((v) => v === VALEUR_RELATIVE_TERRITOIRE || cles.has(v)),
    })
    return
  }
  replaceTest(sel.lettre, { ...test, niveauMesure: niveau })
}

function basculerCategorie(cle: string, coche: boolean): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind !== 'attribut') return
  const test = sel.entree.condition
  const valeurs = coche
    ? [...test.valeurs, cle]
    : test.valeurs.filter((v) => v !== cle)
  replaceTest(sel.lettre, { ...test, valeurs })
}

</script>

<template>
  <div class="filtre-editeur">
    <div class="filtre-editeur__entete">
      <button
        type="button"
        class="filtre-editeur__toutes"
        data-filtre-toutes-conditions
        @click="ouvrirListe"
      >{{ FIGURE_FILTRE_TOUTES_CONDITIONS_LABEL }}</button>
    </div>
    <div class="filtre-editeur__colonnes">
      <CartesConditions
        :entrees="entreesCartes"
        :selectionnee="selectionnee?.lettre ?? null"
        :label="FIGURE_FILTRE_CONDITIONS_LABEL"
        :vide-texte="FIGURE_FILTRE_AUCUNE_CONDITION_TEXT"
        :ajouter-label="FIGURE_FILTRE_AJOUTER_CONDITION_LABEL"
        :retirer-label="FIGURE_FILTRE_RETIRER_CONDITION_LABEL"
        :choisir-variable-label="FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL"
        @selectionner="(lettre) => (lettreSelectionnee = lettre)"
        @choisir-variable="ouvrirPourLettre"
        @retirer="retirerCarte"
        @ajouter="ouvrirListe"
      />

      <section
        v-if="vueListeOuverte || selectionnee || selecteurOuvert"
        class="filtre-editeur__droite"
        data-filtre-detail
      >
        <div v-if="vueListeOuverte" class="filtre-editeur__liste" data-filtre-liste>
          <p class="filtre-editeur__label">{{ FIGURE_FILTRE_LISTE_TITRE_LABEL }}</p>
          <p v-if="!lettresListe.length" class="filtre-editeur__vide">{{ FIGURE_FILTRE_AUCUNE_CONDITION_TEXT }}</p>
          <ul v-else class="filtre-editeur__liste-lignes">
            <li v-for="lettre in lettresListe" :key="lettre" class="filtre-editeur__liste-ligne">
              <span class="filtre-editeur__lettre">{{ lettre }}</span>
              <span class="filtre-editeur__liste-texte">
                {{ lignePourLettre(lettre) }}<span
                  v-if="conditionUtiliseeParLabel(utilisations[lettre] ?? [])"
                  class="filtre-editeur__condition-valeur"
                > · {{ conditionUtiliseeParLabel(utilisations[lettre] ?? []) }}</span>
              </span>
              <span class="filtre-editeur__liste-actions">
                <button
                  v-if="!lettresReferenceesCourantes.includes(lettre)"
                  type="button"
                  class="filtre-editeur__liste-bouton"
                  :data-filtre-utiliser-condition="lettre"
                  @click="utiliserDepuisListe(lettre)"
                >{{ FIGURE_FILTRE_UTILISER_CONDITION_LABEL }}</button>
                <button
                  type="button"
                  class="filtre-editeur__liste-bouton"
                  :data-filtre-modifier-condition="lettre"
                  @click="modifierDepuisListe(lettre)"
                >{{ FIGURE_FILTRE_MODIFIER_CONDITION_LABEL }}</button>
                <button
                  type="button"
                  class="filtre-editeur__liste-bouton filtre-editeur__liste-bouton--supprimer"
                  :data-filtre-supprimer-condition="lettre"
                  @click="supprimerDepuisListe(lettre)"
                >{{ FIGURE_FILTRE_SUPPRIMER_CONDITION_LABEL }}</button>
              </span>
            </li>
          </ul>
          <p v-if="refusSuppression" class="filtre-editeur__erreur" role="alert">{{ refusSuppression }}</p>
          <p class="filtre-editeur__label">{{ FIGURE_FILTRE_CREER_CONDITION_LABEL }}</p>
          <SelecteurVariableCondition
            :discovery="discovery"
            :reference="reference"
            @choisir-reference="(cle) => { selecteurOuvert = { mode: 'ajout' }; choisirReference(cle) }"
            @choisir-cellule="(r, c) => { selecteurOuvert = { mode: 'ajout' }; onChoisirCellule(r, c) }"
          />
          <button type="button" class="filtre-editeur__liste-bouton" @click="fermerListe">{{ ANNULER_LABEL }}</button>
        </div>

        <template v-else>
          <DetailCondition
            v-if="selectionnee && !selecteurOuvert"
            :lettre="selectionnee.lettre"
            :titre-ligne="lignePourLettre(selectionnee.lettre)"
            :mode-detail="selectionnee.entree.condition.kind === 'attribut' ? 'categories' : selectionnee.entree.condition.kind === 'valeur' ? 'numerique' : 'personnalise'"
            :niveau="selectionnee.entree.condition.kind === 'niveau' ? undefined : selectionnee.entree.condition.niveauMesure"
            :niveaux-options="entreeFiltreSelection ? niveauxOptions(entreeFiltreSelection) : []"
            :attribut-key="selectionnee.entree.condition.kind === 'attribut' ? selectionnee.entree.condition.attribut : null"
            :reference="reference"
            :valeurs="selectionnee.entree.condition.kind === 'attribut' ? selectionnee.entree.condition.valeurs : []"
            :territoire-focal="territoire"
            :etat-numerique="chargement && !cohorteSelection ? 'chargement' : !etendueSelection ? 'aucune-valeur' : 'pret'"
            :etendue-complete="etendueSelectionComplete"
            :bornes="bornesSelection"
            :texte-retenus="texteRetenuSelection"
            @niveau-change="surNiveau"
            @basculer-categorie="basculerCategorie"
            @commit-bornes="appliquerBornes"
          >
            <template #effet>{{ phraseEffet }}</template>
            <template #extra>
              <label class="filtre-editeur__nom">
                <span>{{ REGLE_CONDITION_NOM_LABEL }}</span>
                <input
                  type="text"
                  class="filtre-editeur__nom-input"
                  :value="selectionnee.entree.nom ?? ''"
                  @input="fixerNom(selectionnee.lettre, ($event.target as HTMLInputElement).value)"
                />
              </label>
              <button
                type="button"
                class="filtre-editeur__liste-bouton"
                data-filtre-copie-figure
                @click="copierPourCetteFigure"
              >{{ FIGURE_FILTRE_COPIE_FIGURE_LABEL }}</button>
            </template>
            <template v-if="selectionnee.entree.condition.kind === 'niveau'" #personnalise>
              <p class="filtre-editeur__vide">{{ FIGURE_FILTRE_CONDITION_NIVEAU_TEXT }}</p>
            </template>
          </DetailCondition>

          <SelecteurVariableCondition
            v-if="selecteurOuvert"
            :discovery="discovery"
            :reference="reference"
            @choisir-reference="choisirReference"
            @choisir-cellule="onChoisirCellule"
          />
        </template>
      </section>
    </div>

    <div class="filtre-editeur__expression">
      <ChampExpression
        :label="FIGURE_FILTRE_EXPRESSION_LABEL"
        :texte="modelValue"
        :erreur="erreurExpression"
        :apercu="apercu"
        :aide-operateurs="FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS"
        :aide-exemples="FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES"
        :maxlength="FIGURE_FILTRE_EXPRESSION_MAX_LENGTH"
        @update:texte="surExpression"
      >
        <template v-if="!modelValue.trim()" #apres>
          <p class="filtre-editeur__aide">{{ FIGURE_FILTRE_EXPRESSION_VIDE_AIDE_TEXT }}</p>
        </template>
      </ChampExpression>
    </div>
  </div>
</template>

<style scoped>
.filtre-editeur { display: grid; gap: var(--space-3); min-width: 0; max-width: 100%; color: var(--editorial-ink, var(--ink)); }
.filtre-editeur__entete { display: flex; }
.filtre-editeur__toutes { min-height: 2.2rem; padding: 0.35rem 0.8rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 600 0.9rem/1.3 var(--font-body); cursor: pointer; }
.filtre-editeur__toutes:hover, .filtre-editeur__toutes:focus-visible { outline: none; font-weight: 700; }
.filtre-editeur__colonnes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-4); min-width: 0; max-width: 100%; align-items: start; }
.filtre-editeur__colonnes > * { min-width: 0; }
.filtre-editeur__droite { display: grid; gap: var(--space-3); min-width: 0; }
.filtre-editeur__expression { position: sticky; bottom: 0; z-index: 1; background: var(--paper); display: grid; gap: 6px; padding-top: var(--space-2); padding-bottom: var(--space-2); border-top: 1px solid var(--red-soft); }
.filtre-editeur__label { display: block; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); margin: 0 0 4px; }
.filtre-editeur__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.filtre-editeur__aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.filtre-editeur__erreur { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.filtre-editeur__lettre { flex: 0 0 auto; font: 700 0.95rem/1.2 var(--font-body); color: var(--red); }
.filtre-editeur__condition-valeur { color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.filtre-editeur__liste { display: grid; gap: var(--space-3); min-width: 0; }
.filtre-editeur__liste-lignes { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.filtre-editeur__liste-ligne { display: flex; align-items: flex-start; gap: 8px; min-width: 0; padding: 0.35rem 0.25rem; border-bottom: 1px solid var(--red-soft); }
.filtre-editeur__liste-texte { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; font: 400 0.9rem/1.35 var(--font-body); }
.filtre-editeur__liste-actions { display: flex; flex-wrap: wrap; gap: 4px; flex: 0 0 auto; }
.filtre-editeur__liste-bouton { min-height: 2rem; padding: 0.25rem 0.6rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.filtre-editeur__liste-bouton:hover, .filtre-editeur__liste-bouton:focus-visible { outline: none; font-weight: 600; }
.filtre-editeur__liste-bouton--supprimer { color: var(--red); }
.filtre-editeur__nom { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.filtre-editeur__nom-input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }

@media (max-width: 760px) {
  .filtre-editeur__colonnes { grid-template-columns: 1fr; }
  .filtre-editeur__liste-ligne { flex-wrap: wrap; }
}
</style>
