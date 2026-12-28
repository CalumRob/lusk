<script setup lang="ts">
/**
 * L'éditeur du filtre de population (#1089 revue) : à gauche, les conditions
 * letterées A, B, C… en une ligne pleine chacune ; à droite, le réglage de
 * la condition choisie — bornes déplaçables et saisissables sur l'étendue observée
 * pour une variable numérique, catégories comptées pour un attribut de
 * référence. En bas, l'expression tapée verbatim (lettres, parenthèses,
 * ET/OU/NON en français ou en anglais), automatique tant que l'auteur n'y
 * a pas touché, validée avec sa position dès la frappe.
 *
 * Ce composant ne possède aucune donnée : il reçoit le brouillon du filtre
 * et les cohortes déjà lues, et rend chaque changement au parent. Rien
 * n'entre dans le document avant le « Valider » du dialogue.
 */
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'

import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import {
  FIGURE_FILTRE_AJOUTER_CONDITION_LABEL, FIGURE_FILTRE_AUCUNE_CONDITION_TEXT,
  FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL, FIGURE_FILTRE_CONDITIONS_LABEL,
  FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES, FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS, FIGURE_FILTRE_EXPRESSION_LABEL,
  FIGURE_FILTRE_EXPRESSION_MAX_LENGTH,
  FIGURE_FILTRE_EFFET_AUCUN_TEXT, FIGURE_FILTRE_EFFET_BARRES_VARIE_TEXT, FIGURE_FILTRE_EFFET_DANS_VIDE_TEXT,
  FIGURE_FILTRE_EFFET_LIBRE_TEXT,
  FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE, FIGURE_FILTRE_RETIRER_CONDITION_LABEL,
  figureFiltreEffetInclusionAutreNiveauLabel, figureFiltreEffetInclusionMemeNiveauLabel,
  figureFiltreEffetMembresBarresLabel, figureFiltreEffetMembresCourbesLabel, figureFiltreEffetRecalculLabel, figureFiltreRetientLabel,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import { bornesDepuisCondition, conditionDepuisBornes } from '@/cahier/conditions/bornes'
import CartesConditions from '@/cahier/conditions/CartesConditions.vue'
import ChampExpression from '@/cahier/conditions/ChampExpression.vue'
import DetailCondition from '@/cahier/conditions/DetailCondition.vue'
import SelecteurVariableCondition from '@/cahier/conditions/SelecteurVariableCondition.vue'

import type { FigureDiscoveryResource } from '../discovery'
import { cleIndexCohorte, indexCohorts } from '../core/cohortes'
import {
  ancetreAuNiveau, compterRetenusCondition, descendantsAuNiveau, effetPredicatFiltre, expressionAutomatique,
  libelleConditionFiltre, rangNiveau, resoudreFiltre,
  type FiltreCondition, type FiltreConditionEntree, type FiltreSpecData,
} from '../core/filtre'
import {
  VALEUR_RELATIVE_TERRITOIRE, attributReference, categoriesReference,
} from '../referencesCouleur'
import { FIGURE_LEVELS, type FigureLevel } from '../types'

defineOptions({ name: 'FiltreEditor' })

const props = withDefaults(defineProps<{
  modelValue: FiltreSpecData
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
}>(), { chargement: false, apercu: null, territoire: null })

const emit = defineEmits<{ 'update:modelValue': [filtre: FiltreSpecData] }>()

const ctxVerbalisation = computed(() => ({ discovery: props.discovery, reference: props.reference }))
const lettres = computed(() => Object.keys(props.modelValue.conditions).sort())
const lettreSelectionnee = ref<string | null>(null)
watch(lettres, (nouvelles) => {
  if (!lettreSelectionnee.value || !nouvelles.includes(lettreSelectionnee.value)) {
    lettreSelectionnee.value = nouvelles[0] ?? null
  }
}, { immediate: true })

const selectionnee = computed<{ lettre: string; entree: FiltreConditionEntree } | null>(() => {
  const lettre = lettreSelectionnee.value
  if (!lettre) return null
  const entree = props.modelValue.conditions[lettre]
  return entree ? { lettre, entree } : null
})

const erreurExpression = computed(() =>
  Object.keys(props.modelValue.conditions).length ? resoudreFiltre(props.modelValue).erreur : null)
const expressionAffichee = computed(() =>
  props.modelValue.auto ? expressionAutomatique(props.modelValue.conditions) : props.modelValue.expression)

function clonerSpec(): FiltreSpecData {
  const copie = JSON.parse(JSON.stringify(props.modelValue)) as FiltreSpecData
  return { conditions: copie.conditions ?? {}, expression: copie.expression ?? '', auto: copie.auto !== false }
}
function emettre(next: FiltreSpecData): void {
  if (next.auto) next.expression = expressionAutomatique(next.conditions)
  emit('update:modelValue', next)
}
function avecEntree(lettre: string, entree: FiltreConditionEntree): void {
  // Copie du seul chemin changé (la condition) : jamais de clonage JSON du spec entier.
  emettre({ ...props.modelValue, conditions: { ...props.modelValue.conditions, [lettre]: entree } })
}

/* ---------------------------------------------------------- lignes de conditions */

function ligneCondition(entree: FiltreConditionEntree): string {
  return `${libelleConditionFiltre(entree, ctxVerbalisation.value)} — mesurée sur ${FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE[entree.source.niveau]}`
}
/** Le nom de la variable d'une condition : cliquable dans la ligne, il ouvre le sélecteur. */
function nomVariable(entree: FiltreConditionEntree): string {
  if (entree.source.kind === 'reference') {
    return attributReference(entree.source.attribut)?.label ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
  }
  const ressource = resourceForCell(props.discovery, entree.source.cellule.resource)
  return (ressource ? celluleTexte(ressource, entree.source.cellule) : '')
    || ressource?.label?.trim()
    || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
}
/** Les cartes partagées (`CartesConditions`) : ligne pleine + nom de variable cliquable, fournis par l'éditeur. */
const entreesCartes = computed(() => lettres.value.map((lettre) => {
  const entree = props.modelValue.conditions[lettre]!
  return { lettre, ligne: ligneCondition(entree), nom: nomVariable(entree) }
}))
function ouvrirPourLettre(lettre: string): void {
  lettreSelectionnee.value = lettre
  ouvrirSelecteur({ mode: 'remplacement', lettre })
}
const phraseEffet = computed(() => {
  const sel = selectionnee.value
  if (!sel) return ''
  if (sel.entree.libre) return FIGURE_FILTRE_EFFET_LIBRE_TEXT
  if (sel.entree.condition.kind === 'dans' && sel.entree.condition.valeurs.length === 0) {
    return FIGURE_FILTRE_EFFET_DANS_VIDE_TEXT
  }
  // Barres (#1453 revue) : l'effet se juge contre le niveau des territoires
  // RÉSOLUS des segments, jamais contre le niveau de lignes. Niveau commun
  // inconnu (mixte ou irrésolu) = phrase neutre, jamais « sans effet ».
  if (props.mode !== 'nuage' && !props.niveauSegment) {
    return FIGURE_FILTRE_EFFET_BARRES_VARIE_TEXT
  }
  const mesure = sel.entree.source.niveau
  const niveauEffet = props.mode !== 'nuage' ? props.niveauSegment! : props.niveauLignes
  const effet = effetPredicatFiltre({ kind: 'predicat', ...sel.entree }, niveauEffet, props.mode)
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

function retirerCondition(lettre: string): void {
  const next = clonerSpec()
  delete next.conditions[lettre]
  emettre(next)
  if (lettreSelectionnee.value === lettre) lettreSelectionnee.value = null
}

function surExpression(texte: string): void {
  const next = clonerSpec()
  next.auto = false
  next.expression = texte
  emit('update:modelValue', next)
}

/* ---------------------------------------------------------- sélecteur de variable */
/*
 * Le sélecteur lui-même est partagé (`SelecteurVariableCondition`) : il rend
 * le choix (référence, Cellule + coordonnées) et ce parent en fait une entrée
 * du filtre — niveau des lignes préféré, condition fraîche inerte.
 */

const selecteurOuvert = ref<null | { mode: 'ajout' } | { mode: 'remplacement'; lettre: string }>(null)

function ouvrirSelecteur(cible: NonNullable<typeof selecteurOuvert.value>): void {
  selecteurOuvert.value = cible
}
function revenirAuDetail(): void {
  void nextTick(() => {
    document.querySelector('[data-filtre-detail]')?.scrollIntoView?.({ block: 'start', behavior: 'auto' })
  })
}
function lettreLibre(): string | null {
  for (const code of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (!props.modelValue.conditions[code]) return code
  }
  return null
}
function niveauxPublies(ressource: FigureDiscoveryResource): FigureLevel[] {
  const autorises = ressource.allowed_levels
    ? FIGURE_LEVELS.filter((niveau) => ressource.allowed_levels!.includes(niveau))
    : [...FIGURE_LEVELS]
  return autorises.length ? autorises : [...FIGURE_LEVELS]
}
function commettreEntree(entree: FiltreConditionEntree): void {
  const cible = selecteurOuvert.value
  if (!cible) return
  const lettre = cible.mode === 'remplacement' ? cible.lettre : lettreLibre()
  if (!lettre) return
  avecEntree(lettre, entree)
  lettreSelectionnee.value = lettre
  selecteurOuvert.value = null
  revenirAuDetail()
}
function choisirReference(attributKey: string): void {
  const attribut = attributReference(attributKey)
  if (!attribut) return
  const niveaux = attribut.niveaux.filter((n) => categoriesReference(attribut, props.reference, n).length > 0)
  const niveau = niveaux.includes(props.niveauLignes) ? props.niveauLignes : niveaux[0] ?? attribut.niveaux[0]!
  // Aucune catégorie pré-cochée (propriétaire) : une condition fraîche démarre
  // sur l'ensemble vide — inerte/neutre tant que l'auteur ne coche rien.
  commettreEntree({
    source: { kind: 'reference', attribut: attributKey, niveau },
    condition: { kind: 'dans', valeurs: [] },
  })
}
function onChoisirCellule(ressource: FigureDiscoveryResource, coordinates: Record<string, string>): void {
  const publies = niveauxPublies(ressource)
  const niveau = publies.includes(props.niveauLignes) ? props.niveauLignes : publies[0]!
  const source = { kind: 'cellule' as const, cellule: { resource: ressource.resource_id, coordinates: { ...coordinates } }, niveau }
  // Numérique fraîche : inerte tant qu'aucune borne n'est posée (slider ou saisie).
  commettreEntree({ source, condition: { kind: 'au-moins', valeur: 0 }, libre: true })
}

/* ---------------------------------------------------------- valeurs candidates et étendue observée */

/**
 * Les territoires candidats de la figure, ramenés au niveau mesuré de la condition.
 * Mémoïsés par identité de la référence (WeakMap), niveau de lignes et niveau mesuré :
 * un rescannage de la référence par appel coûtait à chaque tick de glissière.
 */
const cacheCandidats = new WeakMap<object, Map<string, Set<string>>>()
/**
 * La source des candidats : aux Barres, les segments eux-mêmes (union de leurs
 * membres/contreparties — S1) ; sinon, les lignes de la figure. La clé de
 * mémoïsation suit la source, jamais le contenu des candidats.
 */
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

/** Les valeurs affichées de la condition, sur les territoires candidats seulement. */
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
/**
 * L'étendue observée (min · médiane · max) est calculée UNE fois par
 * (Cellule, niveau mesuré, ensemble de candidats) puis mise en cache :
 * déplacer une borne ne rescanner jamais les candidats. Une cohorte ABSENTE
 * n'est jamais mise en cache — son absence est un état de chargement, pas un
 * résultat (leçon #1089 retour 3 : un cache empoisonné par le calcul fait
 * avant l'arrivée de la cohorte la rendait invisible pour toujours).
 */
/**
 * Clé O(1) : l'ensemble des candidats mémoïsé EST l'identité (référence, niveau de
 * lignes, niveau mesuré) — on s'en sert comme clé WeakMap, plus aucun tri+join des id.
 */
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
const cohorteSelection = computed(() => (selectionnee.value ? cohorteDe(selectionnee.value.entree) : undefined))
const etendueSelectionComplete = computed(() => (selectionnee.value ? etenduePour(selectionnee.value.entree) : null))
const etendueSelection = computed(() => {
  const e = etendueSelectionComplete.value
  return e && e.nombre ? { minimum: e.minimum, maximum: e.maximum } : null
})
const indexCohortes = computed(() => indexCohorts(props.cohorts))
/**
 * Le compte retenu de la condition choisie SEULE (#1089 retour 5), au niveau
 * mesuré, sur les mêmes candidats que l'étendue : moteur du filtre, jamais un
 * second compteur. Libre ⇒ rien ; Cellule non lue ou non publiée ⇒ rien
 * (l'état de lecture ou « aucune valeur » est dit juste au-dessus).
 */
const texteRetenuSelection = computed<string | null>(() => {
  const sel = selectionnee.value
  if (!sel || sel.entree.libre) return null
  const { source } = sel.entree
  if (source.kind === 'cellule') {
    const cohort = indexCohortes.value.get(cleIndexCohorte(source.cellule, source.niveau))
    if (!cohort || cohort.availability.status !== 'available') return null
  }
  const ids = identifiantsCandidats(source.niveau)
  const candidats = props.reference.filter((t) => ids.has(t.territoire))
  const compte = compterRetenusCondition(sel.entree, candidats, {
    reference: props.reference, cohorts: indexCohortes.value, discovery: props.discovery,
    territoireFocal: props.territoire,
  })
  return compte ? figureFiltreRetientLabel(compte.retenus, compte.total, source.niveau) : null
})
const bornesSelection = computed(() => {
  const sel = selectionnee.value
  return sel ? bornesDepuisCondition(sel.entree.condition, sel.entree.libre === true, etendueSelection.value) : null
})
function appliquerBornes(minimum: number, maximum: number): void {
  const sel = selectionnee.value
  const etendue = etendueSelection.value
  if (!sel || !etendue || !Number.isFinite(minimum) || !Number.isFinite(maximum)) return
  // Conversion partagée (`conditions/bornes.ts`) : une poignée au bout de
  // l'étendue ne pose pas de borne de ce côté-là ; les deux aux extrémités
  // rendent la condition libre (inerte), comme une condition fraîche.
  const seuil = conditionDepuisBornes(minimum, maximum, etendue)
  if (seuil.kind === 'libre') {
    avecEntree(sel.lettre, { ...sel.entree, condition: { kind: 'au-moins', valeur: 0 }, libre: true })
    return
  }
  const entree: FiltreConditionEntree = { ...sel.entree, condition: seuil }
  delete entree.libre
  avecEntree(sel.lettre, entree)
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
  if (!sel) return
  const entree: FiltreConditionEntree = JSON.parse(JSON.stringify(sel.entree)) as FiltreConditionEntree
  entree.source = { ...entree.source, niveau }
  if (entree.source.kind === 'reference' && entree.condition.kind === 'dans') {
    const attribut = attributReference(entree.source.attribut)
    const cles = attribut
      ? new Set(categoriesReference(attribut, props.reference, niveau).map((c) => c.key))
      : new Set<string>()
    // Le sentinelle relatif (#1463) n'est pas une catégorie du niveau : il survit au changement.
    entree.condition = {
      kind: 'dans',
      valeurs: entree.condition.valeurs.filter((v) => v === VALEUR_RELATIVE_TERRITOIRE || cles.has(v)),
    }
  }
  avecEntree(sel.lettre, entree)
}

function basculerCategorie(cle: string, coche: boolean): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind !== 'dans') return
  const valeurs = coche
    ? [...sel.entree.condition.valeurs, cle]
    : sel.entree.condition.valeurs.filter((v) => v !== cle)
  avecEntree(sel.lettre, { ...sel.entree, condition: { kind: 'dans', valeurs } })
}
</script>

<template>
  <div class="filtre-editeur">
    <div class="filtre-editeur__colonnes">
      <CartesConditions
        :entrees="entreesCartes"
        :selectionnee="lettreSelectionnee"
        :label="FIGURE_FILTRE_CONDITIONS_LABEL"
        :vide-texte="FIGURE_FILTRE_AUCUNE_CONDITION_TEXT"
        :ajouter-label="FIGURE_FILTRE_AJOUTER_CONDITION_LABEL"
        :retirer-label="FIGURE_FILTRE_RETIRER_CONDITION_LABEL"
        :choisir-variable-label="FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL"
        @selectionner="(lettre) => (lettreSelectionnee = lettre)"
        @choisir-variable="ouvrirPourLettre"
        @retirer="retirerCondition"
        @ajouter="ouvrirSelecteur({ mode: 'ajout' })"
      />

      <section v-if="selectionnee || selecteurOuvert" class="filtre-editeur__droite" data-filtre-detail>
        <DetailCondition
          v-if="selectionnee && !selecteurOuvert"
          :lettre="selectionnee.lettre"
          :titre-ligne="ligneCondition(selectionnee.entree)"
          :mode-detail="selectionnee.entree.source.kind === 'reference' ? 'categories' : 'numerique'"
          :niveau="selectionnee.entree.source.niveau"
          :niveaux-options="niveauxOptions(selectionnee.entree)"
          :attribut-key="selectionnee.entree.source.kind === 'reference' ? selectionnee.entree.source.attribut : null"
          :reference="reference"
          :valeurs="selectionnee.entree.condition.kind === 'dans' ? selectionnee.entree.condition.valeurs : []"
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
        </DetailCondition>

        <SelecteurVariableCondition
          v-if="selecteurOuvert"
          :discovery="discovery"
          :reference="reference"
          @choisir-reference="choisirReference"
          @choisir-cellule="onChoisirCellule"
        />
      </section>
    </div>

    <div class="filtre-editeur__expression">
      <ChampExpression
        :label="FIGURE_FILTRE_EXPRESSION_LABEL"
        :texte="expressionAffichee"
        :erreur="erreurExpression"
        :apercu="apercu"
        :aide-operateurs="FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS"
        :aide-exemples="FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES"
        :maxlength="FIGURE_FILTRE_EXPRESSION_MAX_LENGTH"
        @update:texte="surExpression"
      />
    </div>
  </div>
</template>

<style scoped>
.filtre-editeur { display: grid; gap: var(--space-3); min-width: 0; max-width: 100%; color: var(--editorial-ink, var(--ink)); }
.filtre-editeur__colonnes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-4); min-width: 0; max-width: 100%; align-items: start; }
.filtre-editeur__colonnes > * { min-width: 0; }
.filtre-editeur__droite { display: grid; gap: var(--space-3); min-width: 0; }
.filtre-editeur__expression { position: sticky; bottom: 0; z-index: 1; background: var(--paper); display: grid; gap: 6px; padding-top: var(--space-2); padding-bottom: var(--space-2); border-top: 1px solid var(--red-soft); }

@media (max-width: 760px) {
  .filtre-editeur__colonnes { grid-template-columns: 1fr; }
}
</style>
