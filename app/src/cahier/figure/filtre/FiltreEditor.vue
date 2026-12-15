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

import { celluleCoordinateLabel, celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import {
  FIGURE_FILTRE_AJOUTER_CONDITION_LABEL, FIGURE_FILTRE_AUCUNE_CONDITION_TEXT,
  FIGURE_FILTRE_AUCUNE_VALEUR_TEXT, FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL, FIGURE_FILTRE_CONDITIONS_LABEL,
  FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES, FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS, FIGURE_FILTRE_EXPRESSION_LABEL,
  FIGURE_FILTRE_EXPRESSION_MAX_LENGTH,
  FIGURE_FILTRE_MAXIMUM_LABEL, FIGURE_FILTRE_MESUREE_SUR_LABEL,
  FIGURE_FILTRE_EFFET_AUCUN_TEXT, FIGURE_FILTRE_EFFET_BARRES_VARIE_TEXT, FIGURE_FILTRE_EFFET_DANS_VIDE_TEXT,
  FIGURE_FILTRE_EFFET_LIBRE_TEXT, FIGURE_FILTRE_LECTURE_EN_COURS_TEXT, FIGURE_FILTRE_MINIMUM_LABEL,
  FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE, FIGURE_FILTRE_RETIRER_CONDITION_LABEL,
  figureFiltreEffetInclusionAutreNiveauLabel, figureFiltreEffetInclusionMemeNiveauLabel,
  figureFiltreEffetMembresBarresLabel, figureFiltreEffetMembresCourbesLabel, figureFiltreEffetRecalculLabel, figureFiltreRetientLabel,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL,
  FIGURE_FILTRE_VARIABLES_LABEL, FIGURE_RECHERCHER_INDICATEUR_LABEL,
} from '@/cahier/content'
import { NOMS_THEMES } from '@/fiche/onglets'
import { THEMES_CANONIQUES, type Territoire } from '@/payload/types'
import { valeurAffichage } from '@/payload/selectors'

import type { FigureDiscoveryResource } from '../discovery'
import { indexCohorts } from '../core/cohortes'
import {
  ancetreAuNiveau, compterRetenusCondition, descendantsAuNiveau, effetPredicatFiltre, expressionAutomatique,
  libelleConditionFiltre, rangNiveau, resoudreFiltre,
  type FiltreCondition, type FiltreConditionEntree, type FiltreSpecData,
} from '../core/filtre'
import {
  ATTRIBUTS_REFERENCE, VALEUR_RELATIVE_TERRITOIRE, attributReference, categoriesReference, indexReference,
} from '../referencesCouleur'
import { matchesText } from '../search'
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
   * `nuage` : inclusion des lignes ; `barres` et `courbe` : appartenance
   * seulement, avec recalcul des points/segments sur les membres passants.
   */
  mode: 'nuage' | 'barres' | 'courbe'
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
/** La ligne découpée autour du nom de variable (le reste : borne/catégories + niveau), pour le clic ciblé. */
function partiesLigne(entree: FiltreConditionEntree): { avant: string; nom: string; apres: string } {
  const libelle = libelleConditionFiltre(entree, ctxVerbalisation.value)
  const nomBrut = nomVariable(entree)
  const indice = libelle.toLocaleLowerCase('fr-FR').indexOf(nomBrut.toLocaleLowerCase('fr-FR'))
  if (indice < 0) return { avant: '', nom: libelle, apres: '' }
  return {
    avant: libelle.slice(0, indice),
    nom: libelle.slice(indice, indice + nomBrut.length),
    apres: libelle.slice(indice + nomBrut.length),
  }
}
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
    return props.mode === 'barres'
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

function surExpression(ev: Event): void {
  const next = clonerSpec()
  next.auto = false
  next.expression = (ev.target as HTMLInputElement).value
  emit('update:modelValue', next)
}

/* ---------------------------------------------------------- sélecteur de variable */

const selecteurOuvert = ref<null | { mode: 'ajout' } | { mode: 'remplacement'; lettre: string }>(null)
const recherche = ref('')
const ressourceChoisieId = ref<string | null>(null)
const coordsChoisies = ref<Record<string, string>>({})

const attributsOffers = computed(() => {
  const requete = recherche.value
  return ATTRIBUTS_REFERENCE.filter((attribut) =>
    attribut.niveaux.some((niveau) => categoriesReference(attribut, props.reference, niveau).length > 0)
    && (!requete.trim() || matchesText(requete, attribut.label)))
})

const groupesCellules = computed(() => {
  const requete = recherche.value
  const parTheme = new Map<string, FigureDiscoveryResource[]>()
  for (const ressource of props.discovery.filter((r) => r.cellule)) {
    const hay = `${ressource.label} ${ressource.resource_id.replace(/_/g, ' ')}`
    if (requete.trim() && !matchesText(requete, hay)) {
      let trouve = false
      for (const coord of ressource.cellule?.coordinates ?? []) {
        for (const valeur of coord.values) {
          if (matchesText(requete, `${valeur.label ?? ''} ${valeur.value}`)) { trouve = true; break }
        }
        if (trouve) break
      }
      if (!trouve) continue
    }
    const theme = ressource.theme_id && (THEMES_CANONIQUES as readonly string[]).includes(ressource.theme_id)
      ? ressource.theme_id : '__autres__'
    const liste = parTheme.get(theme) ?? []
    liste.push(ressource)
    parTheme.set(theme, liste)
  }
  const groupes: Array<{ id: string; label: string; items: FigureDiscoveryResource[] }> = []
  for (const theme of THEMES_CANONIQUES) {
    const items = parTheme.get(theme)
    if (items?.length) groupes.push({ id: theme, label: NOMS_THEMES[theme], items })
  }
  const autres = parTheme.get('__autres__')
  if (autres?.length) groupes.push({ id: '__autres__', label: FIGURE_FILTRE_VARIABLES_LABEL, items: autres })
  return groupes
})

const ressourceChoisie = computed(() =>
  ressourceChoisieId.value
    ? props.discovery.find((r) => r.resource_id === ressourceChoisieId.value) ?? null
    : null)

function ouvrirSelecteur(cible: NonNullable<typeof selecteurOuvert.value>): void {
  selecteurOuvert.value = cible
  recherche.value = ''
  ressourceChoisieId.value = null
  coordsChoisies.value = {}
  // Le sélecteur est sa propre vue du panneau de droite : retour en haut, jamais au milieu des réglages.
  void nextTick(() => {
    document.querySelector('.filtre-editeur__selecteur')?.scrollIntoView?.({ block: 'start', behavior: 'auto' })
  })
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
function choisirRessource(ressource: FigureDiscoveryResource): void {
  ressourceChoisieId.value = ressource.resource_id
  const coords: Record<string, string> = {}
  for (const coord of ressource.cellule?.coordinates ?? []) {
    const defaut = ressource.cellule?.default_point?.[coord.name]
    if (defaut) coords[coord.name] = defaut
  }
  coordsChoisies.value = coords
  // Un clic sur la variable la commet sur-le-champ quand ses coordonnées sont complètes par défaut.
  if (coordsCompletes()) commettreCellule()
}
function surCoordonneeChoisie(nom: string, valeur: string): void {
  coordsChoisies.value = { ...coordsChoisies.value, [nom]: valeur }
  // Le dernier détail choisi commet la condition, sans bouton supplémentaire.
  if (coordsCompletes()) commettreCellule()
}
function coordsCompletes(): boolean {
  const ressource = ressourceChoisie.value
  if (!ressource) return false
  return (ressource.cellule?.coordinates ?? []).every((c) => !!coordsChoisies.value[c.name])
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
function commettreCellule(): void {
  const ressource = ressourceChoisie.value
  if (!ressource || !coordsCompletes()) return
  const publies = niveauxPublies(ressource)
  const niveau = publies.includes(props.niveauLignes) ? props.niveauLignes : publies[0]!
  const source = { kind: 'cellule' as const, cellule: { resource: ressource.resource_id, coordinates: { ...coordsChoisies.value } }, niveau }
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
  if (props.mode === 'barres' && props.territoiresSegments?.length) {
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
  if (props.mode === 'barres' && props.territoiresSegments?.length) {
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
  const cohort = props.cohorts.find((c) => c.key === `${cellKey(cellule)}|${niveau}`)
  if (!cohort) return []
  const ressource = resourceForCell(props.discovery, cellule.resource)
  const unite = celluleUnit(ressource, cellule)
  const candidats = identifiantsCandidats(niveau)
  const valeurs: number[] = []
  for (const ligne of cohort.values) {
    if (!candidats.has(ligne.territory) || ligne.value === null || !Number.isFinite(ligne.value)) continue
    valeurs.push(valeurAffichage(ligne.value, unite))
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
  return props.cohorts.find((c) => c.key === `${cellKey(cellule)}|${niveau}`)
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
const FORMAT_ETENDUE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const texteEtendue = computed(() => {
  const e = etendueSelectionComplete.value
  if (!e || !e.nombre) return ''
  return `min ${FORMAT_ETENDUE.format(e.minimum)} · médiane ${FORMAT_ETENDUE.format(e.mediane)} · max ${FORMAT_ETENDUE.format(e.maximum)}`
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
    const cohort = indexCohortes.value.get(`${cellKey(source.cellule)}|${source.niveau}`)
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
function bornesActuelles(entree: FiltreConditionEntree): { minimum: number; maximum: number } | null {
  const etendue = etendueSelection.value
  if (entree.libre) return etendue
  const c = entree.condition
  if (c.kind === 'entre') return { minimum: c.minimum, maximum: c.maximum }
  if (c.kind === 'au-moins') return { minimum: c.valeur, maximum: etendue?.maximum ?? c.valeur }
  if (c.kind === 'au-plus') return { minimum: etendue?.minimum ?? c.valeur, maximum: c.valeur }
  return etendue
}
const bornesSelection = computed(() =>
  selectionnee.value ? bornesActuelles(selectionnee.value.entree) : null)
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
const glissiereMinAffichee = computed(() => glissiereMin.value ?? bornesSelection.value?.minimum ?? null)
const glissiereMaxAffichee = computed(() => glissiereMax.value ?? bornesSelection.value?.maximum ?? null)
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
  appliquerBornes(minimum, maximum)
}
function annulerBornesSaisies(): void {
  if (delaiBornes) { clearTimeout(delaiBornes); delaiBornes = undefined }
}
watch(lettreSelectionnee, () => { annulerGlissiere(); annulerBornesSaisies() })
onUnmounted(() => {
  if (delaiGlissiere) clearTimeout(delaiGlissiere)
  annulerBornesSaisies()
})

function appliquerBornes(minimum: number, maximum: number): void {
  const sel = selectionnee.value
  if (!sel || !Number.isFinite(minimum) || !Number.isFinite(maximum)) return
  const condition: FiltreCondition = {
    kind: 'entre', minimum, maximum: Math.max(maximum, minimum),
  }
  const entree: FiltreConditionEntree = { ...sel.entree, condition }
  delete entree.libre
  avecEntree(sel.lettre, entree)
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
  const lettreSaisie = selectionnee.value?.lettre
  delaiBornes = setTimeout(() => {
    delaiBornes = undefined
    if (!lettreSaisie || lettreSelectionnee.value !== lettreSaisie) return
    const bornes = bornesSelection.value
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
  const bornes = bornesSelection.value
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
  if (delaiBornes) { clearTimeout(delaiBornes); delaiBornes = undefined }
  if (borne === 'minimum') glissiereMin.value = valeur
  else glissiereMax.value = valeur
  if (delaiGlissiere) { clearTimeout(delaiGlissiere); delaiGlissiere = undefined }
  commettreGlissieres()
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
function surNiveau(ev: Event): void {
  const sel = selectionnee.value
  if (!sel) return
  const niveau = (ev.target as HTMLSelectElement).value as FigureLevel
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

const categoriesSelection = computed(() => {
  const sel = selectionnee.value
  if (!sel || sel.entree.source.kind !== 'reference') return []
  const attribut = attributReference(sel.entree.source.attribut)
  if (!attribut) return []
  const niveau = sel.entree.source.niveau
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

/**
 * L'entrée relative de la condition choisie (#1463) : présente seulement quand
 * le territoire focal résout l'attribut via le registre (même résolveur que
 * l'évaluation) — commune sans EPCI ou lecteur ouvert : absente, sans repli.
 * Son compte est celui de la catégorie du focal, comme les autres lignes.
 */
const relatifSelection = computed(() => {
  const sel = selectionnee.value
  if (!sel || sel.entree.source.kind !== 'reference' || !props.territoire) return null
  const attribut = attributReference(sel.entree.source.attribut)
  if (!attribut) return null
  const focale = attribut.resolve(props.territoire, indexReference(props.reference))
  if (!focale) return null
  const compte = categoriesSelection.value.find((c) => c.key === focale.key)?.compte ?? 0
  return { cle: VALEUR_RELATIVE_TERRITOIRE, label: attribut.libelleRelatif, compte }
})
function basculerCategorie(cle: string, ev: Event): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind !== 'dans') return
  const coche = (ev.target as HTMLInputElement).checked
  const valeurs = coche
    ? [...sel.entree.condition.valeurs, cle]
    : sel.entree.condition.valeurs.filter((v) => v !== cle)
  avecEntree(sel.lettre, { ...sel.entree, condition: { kind: 'dans', valeurs } })
}

function libelleRessource(ressource: FigureDiscoveryResource): string {
  return celluleTexte(ressource, { resource: ressource.resource_id, coordinates: ressource.cellule?.default_point ?? {} })
    || ressource.label?.trim()
    || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
}
</script>

<template>
  <div class="filtre-editeur">
    <div class="filtre-editeur__colonnes">
      <section class="filtre-editeur__gauche" :aria-label="FIGURE_FILTRE_CONDITIONS_LABEL">
        <p class="filtre-editeur__label">{{ FIGURE_FILTRE_CONDITIONS_LABEL }}</p>
        <ul v-if="lettres.length" class="filtre-editeur__conditions">
          <li v-for="lettre in lettres" :key="lettre" class="filtre-editeur__condition-ligne">
            <div
              class="filtre-editeur__condition-carte"
              :class="{ 'filtre-editeur__condition-carte--active': lettre === lettreSelectionnee }"
            >
              <button
                type="button"
                class="filtre-editeur__condition"
                :data-filtre-condition-lettre="lettre"
                :aria-pressed="lettre === lettreSelectionnee"
                :aria-label="ligneCondition(modelValue.conditions[lettre]!)"
                @click="lettreSelectionnee = lettre"
              >
                <span class="filtre-editeur__lettre">{{ lettre }}</span>
              </button>
              <span class="filtre-editeur__condition-texte">
                {{ partiesLigne(modelValue.conditions[lettre]!).avant }}<button
                  type="button"
                  class="filtre-editeur__variable"
                  :data-filtre-choisir-variable="lettre"
                  :aria-label="`${FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL} (${lettre})`"
                  @click.stop="ouvrirPourLettre(lettre)"
                >{{ partiesLigne(modelValue.conditions[lettre]!).nom }}</button>{{ partiesLigne(modelValue.conditions[lettre]!).apres }} — mesurée sur {{ FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE[modelValue.conditions[lettre]!.source.niveau] }}
              </span>
              <button
                type="button" class="filtre-editeur__retirer-croix"
                :data-filtre-retirer-condition="lettre"
                :aria-label="`${FIGURE_FILTRE_RETIRER_CONDITION_LABEL} ${lettre}`"
                @click.stop="retirerCondition(lettre)"
              >×</button>
            </div>
          </li>
        </ul>
        <p v-else class="filtre-editeur__vide">{{ FIGURE_FILTRE_AUCUNE_CONDITION_TEXT }}</p>
        <button
          type="button" class="filtre-editeur__ajout" data-filtre-ajouter-condition
          @click="ouvrirSelecteur({ mode: 'ajout' })"
        >{{ FIGURE_FILTRE_AJOUTER_CONDITION_LABEL }}</button>
      </section>

      <section v-if="selectionnee || selecteurOuvert" class="filtre-editeur__droite" data-filtre-detail>
        <template v-if="selectionnee && !selecteurOuvert">
        <p class="filtre-editeur__detail-titre">
          <span class="filtre-editeur__lettre">{{ selectionnee.lettre }}</span>
          {{ ligneCondition(selectionnee.entree) }}
        </p>
        <p class="filtre-editeur__effet" data-filtre-effet>{{ phraseEffet }}</p>

        <label class="filtre-editeur__champ filtre-editeur__champ--inline">
          <span>{{ FIGURE_FILTRE_MESUREE_SUR_LABEL }}</span>
          <select class="filtre-editeur__input" data-filtre-niveau :value="selectionnee.entree.source.niveau" @change="surNiveau">
            <option v-for="niveau in niveauxOptions(selectionnee.entree)" :key="niveau" :value="niveau">
              {{ FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE[niveau] }}
            </option>
          </select>
        </label>
        <div v-if="selectionnee.entree.source.kind === 'reference'" class="filtre-editeur__categories" role="group">
          <label v-if="relatifSelection" class="filtre-editeur__categorie">
            <input
              type="checkbox"
              :data-filtre-categorie="relatifSelection.cle"
              :checked="selectionnee.entree.condition.kind === 'dans' && selectionnee.entree.condition.valeurs.includes(relatifSelection.cle)"
              @change="basculerCategorie(relatifSelection.cle, $event)"
            />
            <span>{{ relatifSelection.label }}</span>
            <span class="filtre-editeur__compte">{{ relatifSelection.compte }}</span>
          </label>
          <label v-for="categorie in categoriesSelection" :key="categorie.key" class="filtre-editeur__categorie">
            <input
              type="checkbox"
              :data-filtre-categorie="categorie.key"
              :checked="selectionnee.entree.condition.kind === 'dans' && selectionnee.entree.condition.valeurs.includes(categorie.key)"
              @change="basculerCategorie(categorie.key, $event)"
            />
            <span>{{ categorie.label }}</span>
            <span class="filtre-editeur__compte">{{ categorie.compte }}</span>
          </label>
          <p v-if="texteRetenuSelection" class="filtre-editeur__etendue" data-filtre-retenus>{{ texteRetenuSelection }}</p>
        </div>

        <div v-else class="filtre-editeur__numerique">
          <p v-if="chargement && !cohorteSelection" class="filtre-editeur__vide" data-filtre-lecture>{{ FIGURE_FILTRE_LECTURE_EN_COURS_TEXT }}</p>
          <p v-else-if="!etendueSelection" class="filtre-editeur__vide">{{ FIGURE_FILTRE_AUCUNE_VALEUR_TEXT }}</p>
          <template v-else>
            <p class="filtre-editeur__etendue" data-filtre-etendue>{{ texteEtendue }}</p>
            <p v-if="texteRetenuSelection" class="filtre-editeur__etendue" data-filtre-retenus>{{ texteRetenuSelection }}</p>
            <div class="filtre-editeur__glissieres">
              <label class="filtre-editeur__champ">
                <span>{{ FIGURE_FILTRE_MINIMUM_LABEL }}</span>
                <input
                  type="range" class="filtre-editeur__glissiere" data-filtre-borne-min-glissiere
                  :min="etendueSelection!.minimum" :max="etendueSelection!.maximum"
                  :step="(etendueSelection!.maximum - etendueSelection!.minimum) / 100 || 1"
                  :value="glissiereMinAffichee ?? etendueSelection!.minimum"
                  @input="surGlissiere($event, 'minimum')" @change="surGlissiereChangement($event, 'minimum')"
                />
              </label>
              <label class="filtre-editeur__champ">
                <span>{{ FIGURE_FILTRE_MAXIMUM_LABEL }}</span>
                <input
                  type="range" class="filtre-editeur__glissiere" data-filtre-borne-max-glissiere
                  :min="etendueSelection!.minimum" :max="etendueSelection!.maximum"
                  :step="(etendueSelection!.maximum - etendueSelection!.minimum) / 100 || 1"
                  :value="glissiereMaxAffichee ?? etendueSelection!.maximum"
                  @input="surGlissiere($event, 'maximum')" @change="surGlissiereChangement($event, 'maximum')"
                />
              </label>
            </div>
            <div class="filtre-editeur__bornes">
              <label class="filtre-editeur__champ">
                <span>{{ FIGURE_FILTRE_MINIMUM_LABEL }}</span>
                <input
                  type="number" step="any" class="filtre-editeur__input" data-filtre-borne-min
                  :value="texteBorne(bornesSelection?.minimum)"
                  @input="surBorneSaisie($event, 'minimum')" @change="surBorneChangement($event, 'minimum')"
                />
              </label>
              <label class="filtre-editeur__champ">
                <span>{{ FIGURE_FILTRE_MAXIMUM_LABEL }}</span>
                <input
                  type="number" step="any" class="filtre-editeur__input" data-filtre-borne-max
                  :value="texteBorne(bornesSelection?.maximum)"
                  @input="surBorneSaisie($event, 'maximum')" @change="surBorneChangement($event, 'maximum')"
                />
              </label>
            </div>
          </template>
        </div>
        </template>

        <div v-if="selecteurOuvert" class="filtre-editeur__selecteur">
          <p class="filtre-editeur__label">{{ FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL }}</p>
          <label class="filtre-editeur__champ">
            <span>{{ FIGURE_RECHERCHER_INDICATEUR_LABEL }}</span>
            <input
              v-model="recherche" class="filtre-editeur__input" type="search" autocomplete="off"
              :placeholder="FIGURE_RECHERCHER_INDICATEUR_LABEL"
            />
          </label>
          <div v-if="attributsOffers.length" class="filtre-editeur__references">
            <button
              v-for="attribut in attributsOffers" :key="attribut.key" type="button"
              class="filtre-editeur__choix"
              :data-filtre-choix-reference="attribut.key"
              @click="choisirReference(attribut.key)"
            >{{ attribut.label }}</button>
          </div>
          <div class="filtre-editeur__liste" :aria-label="FIGURE_FILTRE_VARIABLES_LABEL">
            <div v-for="groupe in groupesCellules" :key="groupe.id">
              <p class="filtre-editeur__theme">{{ groupe.label }}</p>
              <button
                v-for="ressource in groupe.items" :key="ressource.resource_id" type="button"
                class="filtre-editeur__choix"
                :data-filtre-choix-cellule="ressource.resource_id"
                :aria-pressed="ressourceChoisieId === ressource.resource_id"
                @click="choisirRessource(ressource)"
              >{{ libelleRessource(ressource) }}</button>
            </div>
          </div>
          <template v-if="ressourceChoisie">
            <div v-for="coord in (ressourceChoisie.cellule?.coordinates ?? [])" :key="coord.name" class="filtre-editeur__champ">
              <span>{{ coord.name }}</span>
              <select
                class="filtre-editeur__input" :data-filtre-coordonnee="coord.name"
                :value="coordsChoisies[coord.name] ?? ''"
                @change="surCoordonneeChoisie(coord.name, ($event.target as HTMLSelectElement).value)"
              >
                <option value="" disabled>Choisir…</option>
                <option v-for="valeur in coord.values" :key="valeur.value" :value="valeur.value">
                  {{ celluleCoordinateLabel(ressourceChoisie, coord.name, valeur.value) }}
                </option>
              </select>
            </div>
          </template>
        </div>
      </section>
    </div>

    <div class="filtre-editeur__expression">
      <label class="filtre-editeur__champ">
        <span>{{ FIGURE_FILTRE_EXPRESSION_LABEL }}</span>
        <input
          class="filtre-editeur__input filtre-editeur__input--expression" type="text"
          data-filtre-expression autocomplete="off" spellcheck="false"
          :maxlength="FIGURE_FILTRE_EXPRESSION_MAX_LENGTH"
          :value="expressionAffichee" @input="surExpression"
        />
      </label>
      <p v-if="erreurExpression" class="filtre-editeur__erreur" data-filtre-erreur role="alert">
        {{ erreurExpression.message }} (position {{ erreurExpression.position + 1 }})
      </p>
      <p v-else-if="apercu" class="filtre-editeur__apercu" data-filtre-apercu role="status">{{ apercu }}</p>
      <p class="filtre-editeur__aide">{{ FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS }}</p>
      <p class="filtre-editeur__aide">{{ FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES }}</p>
    </div>
  </div>
</template>

<style scoped>
.filtre-editeur { display: grid; gap: var(--space-3); min-width: 0; max-width: 100%; color: var(--editorial-ink, var(--ink)); }
.filtre-editeur__colonnes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-4); min-width: 0; max-width: 100%; align-items: start; }
.filtre-editeur__colonnes > * { min-width: 0; }
.filtre-editeur__gauche, .filtre-editeur__droite { display: grid; gap: var(--space-3); min-width: 0; }
.filtre-editeur__label { display: block; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); margin: 0 0 4px; }
.filtre-editeur__conditions { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.filtre-editeur__condition-ligne { display: grid; gap: 2px; }
.filtre-editeur__condition-carte { display: flex; align-items: flex-start; gap: 2px; border: 1px solid color-mix(in srgb, var(--cahier-default) 22%, transparent); min-width: 0; }
.filtre-editeur__condition-carte--active { outline: 2px solid var(--red); outline-offset: 1px; background: color-mix(in srgb, var(--red) 8%, transparent); }
.filtre-editeur__condition { flex: 0 0 auto; padding: 0.4rem 0.2rem 0.4rem 0.5rem; border: 0; background: transparent; cursor: pointer; }
.filtre-editeur__lettre { flex: 0 0 auto; font: 700 0.95rem/1.2 var(--font-body); color: var(--red); }
.filtre-editeur__condition-texte { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; padding: 0.4rem 0; font: 400 0.9rem/1.35 var(--font-body); }
.filtre-editeur__variable { padding: 0; border: 0; background: transparent; font: inherit; color: var(--red); text-decoration: underline; cursor: pointer; }
.filtre-editeur__variable:hover, .filtre-editeur__variable:focus-visible { outline: none; font-weight: 600; }
.filtre-editeur__retirer-croix { flex: 0 0 auto; padding: 0.3rem 0.5rem; border: 0; background: transparent; color: var(--text-secondary); font: 400 1rem/1 var(--font-body); cursor: pointer; }
.filtre-editeur__retirer-croix:hover { color: var(--red); }
.filtre-editeur__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.filtre-editeur__ajout, .filtre-editeur__btn { justify-self: start; min-height: 2.2rem; padding: 0.35rem 0.8rem; border: 1px solid var(--red); background: transparent; color: var(--red); font: 600 0.9rem/1.3 var(--font-body); cursor: pointer; }
.filtre-editeur__ajout:hover, .filtre-editeur__btn:hover:not(:disabled) { background: var(--red); color: var(--paper); }
.filtre-editeur__btn:disabled { opacity: 0.45; cursor: not-allowed; }
.filtre-editeur__selecteur { display: grid; gap: 6px; padding: 8px; border: 1px solid var(--red-soft); max-height: 420px; overflow: auto; min-width: 0; }
.filtre-editeur__references { display: grid; gap: 4px; }
.filtre-editeur__liste { display: grid; gap: 2px; }
.filtre-editeur__theme { margin: 8px 0 4px; font: 700 0.8rem/1.3 var(--font-body); color: var(--red); }
.filtre-editeur__choix { width: 100%; min-width: 0; overflow-wrap: anywhere; text-align: left; padding: 0.35rem 0.25rem; border: 0; border-bottom: 1px solid var(--red-soft); background: transparent; color: inherit; font: 500 0.9rem/1.3 var(--font-body); cursor: pointer; }
.filtre-editeur__choix:hover, .filtre-editeur__choix:focus-visible { background: color-mix(in srgb, var(--ink) 5%, transparent); outline: none; }
.filtre-editeur__choix[aria-pressed="true"] { background: color-mix(in srgb, var(--red) 8%, transparent); }
.filtre-editeur__champ { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.filtre-editeur__champ--inline { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: 100%; }
.filtre-editeur__input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.filtre-editeur__input--expression { font-family: ui-monospace, monospace; }
.filtre-editeur__detail-titre { display: flex; align-items: flex-start; gap: 8px; margin: 0; font: 600 0.95rem/1.4 var(--font-body); min-width: 0; overflow-wrap: anywhere; }
.filtre-editeur__effet { margin: 0; color: var(--text-secondary); font: italic 400 0.88rem/1.4 var(--font-body); }
.filtre-editeur__categories { display: grid; gap: 2px; }
.filtre-editeur__categorie { display: flex; align-items: center; gap: 8px; font: 400 0.9rem/1.35 var(--font-body); cursor: pointer; }
.filtre-editeur__compte { margin-left: auto; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.filtre-editeur__numerique { display: grid; gap: var(--space-3); }
.filtre-editeur__etendue { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); font-variant-numeric: tabular-nums; }
.filtre-editeur__glissieres, .filtre-editeur__bornes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-3); }
.filtre-editeur__glissiere { width: 100%; min-width: 0; max-width: 100%; accent-color: var(--red); }
.filtre-editeur__expression { position: sticky; bottom: 0; z-index: 1; background: var(--paper); display: grid; gap: 6px; padding-top: var(--space-2); padding-bottom: var(--space-2); border-top: 1px solid var(--red-soft); }
.filtre-editeur__erreur { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.filtre-editeur__apercu { margin: 0; font: 600 0.9rem/1.35 var(--font-body); white-space: pre-line; }
.filtre-editeur__aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }

@media (max-width: 760px) {
  .filtre-editeur__colonnes { grid-template-columns: 1fr; }
  .filtre-editeur__selecteur { max-height: none; }
}
</style>
