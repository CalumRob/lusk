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
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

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
  FIGURE_FILTRE_EFFET_LIBRE_TEXT, FIGURE_FILTRE_EFFET_TERRITOIRE_VIDE_TEXT, FIGURE_FILTRE_LISTE_TITRE_LABEL,
  FIGURE_FILTRE_EN_COURS_LABEL, FIGURE_FILTRE_MODIFIER_CONDITION_LABEL, FIGURE_FILTRE_CONDITION_NIVEAU_TEXT,
  figureFiltreCelluleIncompletText,
  FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE, FIGURE_FILTRE_RETIRER_CONDITION_LABEL,
  FIGURE_FILTRE_SUPPRIMER_CONDITION_LABEL, FIGURE_FILTRE_TOUTES_CONDITIONS_LABEL,
  FIGURE_FILTRE_UTILISER_CONDITION_LABEL,
  REGLE_CONDITION_NOM_LABEL, REGLE_CONDITION_TERRITOIRE_LABEL,
  conditionEncoreUtiliseeLabel, conditionUtiliseeParLabel,
  figureFiltreEffetInclusionAutreNiveauLabel, figureFiltreEffetInclusionMemeNiveauLabel,
  figureFiltreEffetMembresBarresLabel, figureFiltreEffetMembresCourbesLabel, figureFiltreEffetRecalculLabel, figureFiltreRetientLabel,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL,
} from '@/cahier/content'
import type { Territoire } from '@/payload/types'
import {
  basculerModeJugeCondition, bornesDepuisCondition, conditionDepuisBornes, etatLibre,
  type ModeJugeCondition,
} from '@/cahier/conditions/bornes'
import { coordonneesManquantes } from '@/cahier/conditions/celluleIncomplet'
import CartesConditions from '@/cahier/conditions/CartesConditions.vue'
import EditeurRang from '@/cahier/conditions/EditeurRang.vue'
import { niveauxPublies } from '@/cahier/conditions/niveauxPublies'
import ChampExpression from '@/cahier/conditions/ChampExpression.vue'
import DetailCondition from '@/cahier/conditions/DetailCondition.vue'
import SelecteurTerritoiresCondition from '@/cahier/conditions/SelecteurTerritoiresCondition.vue'
import SelecteurVariableCondition, { type KindSupplementaire } from '@/cahier/conditions/SelecteurVariableCondition.vue'
import {
  ajouterCondition, conditionsIncompletes, copierCondition, entreeFiltreDepuisTest, indiceLettre,
  lettresDeLaListe, modifierConditionDuCahier,
  resoudreFiltreDepuisListe, retirerConditionDuBrouillon,
  testDepuisEntreeFiltre, type ListeConditionsCahier, type UtilisationCondition,
} from '@/cahier/conditions/listeCahier'
import {
  ajouterLettreExpression, lettresReferenceesExpression, renommerLettresExpression,
  retirerLettreExpression,
} from '../core/filtreNotions'
import type { ConditionRegleEntree, ConditionRegleStockee, TerritoireChoisi } from '@/cahier/regles/types'
import { descripteurCondition, kindsOffertsDansSelecteur, rangAvecNiveau, verbaliserCondition } from '@/cahier/regles/registreConditions'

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
  utilisations?: Readonly<Record<string, readonly UtilisationCondition[]>>
  /**
   * Le compteur de lettres de la liste COMMISE à l'ouverture du brouillon
   * (#1654, revue propriétaire) : une lettre est permanente une fois commise
   * (Valider) ; au-delà, une Condition créée dans ce brouillon puis retirée
   * rend sa lettre. Absent : toutes les lettres de la liste comptent pour
   * commises (rien n'est rendu).
   */
  lettresCommises?: number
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
  /** La Condition dont le détail est montré (null : aucune) : l'hôte lit sa Cellule même hors expression. */
  selectionnee: [lettre: string | null]
}>()

const racine = ref<HTMLElement | null>(null)
/** Le compteur commis : lettres rendues au-delà, jamais en deçà. */
const commises = computed(() => props.lettresCommises ?? props.conditions.allouees)

const ctxVerbalisation = computed(() => ({
  discovery: props.discovery, reference: props.reference,
}))
const lettresListe = computed(() => lettresDeLaListe(props.conditions))
const lettresReferenceesCourantes = computed(() =>
  lettresReferenceesExpression(props.modelValue).filter((lettre) => props.conditions.entrees[lettre]))
const lettreSelectionnee = ref<string | null>(null)
watch(lettresListe, (nouvelles) => {
  if (lettreSelectionnee.value && !nouvelles.includes(lettreSelectionnee.value)) {
    lettreSelectionnee.value = null
  }
})
// Changement de portée ou de brouillon (l'expression vient de l'hôte) : la
// sélection explicite d'une autre portée ne doit pas fuiter dans celle-ci.
watch(() => props.modelValue, (nouvelle) => {
  if (lettreSelectionnee.value && !lettresReferenceesExpression(nouvelle).includes(lettreSelectionnee.value)) {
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
watch(() => selectionnee.value?.lettre ?? null, (lettre) => emit('selectionnee', lettre), { immediate: true })
/** L'entrée du moteur de filtre de la sélection (null pour une Condition de niveau). */
const entreeFiltreSelection = computed<FiltreConditionEntree | null>(() =>
  selectionnee.value
    ? entreeFiltreDepuisTest(selectionnee.value.entree.condition, { lettre: selectionnee.value.lettre, liste: props.conditions })
    : null)

const erreurExpression = computed(() =>
  resoudreFiltreDepuisListe(props.modelValue, props.conditions).erreur)

/* ------------------------------------------------------- texte d'expression */

function surExpression(texte: string): void {
  emit('update:modelValue', texte)
}

/**
 * × sur une carte : la Condition quitte l'expression de cette portée. Une
 * Condition créée dans ce brouillon (lettre au-delà des lettres déjà
 * commises) que plus aucune autre portée ne nomme est abandonnée : sa lettre
 * est rendue, rien n'est consommé dans le Cahier (revue propriétaire BUG 2).
 */
function retirerCarte(lettre: string): void {
  emit('update:modelValue', retirerLettreExpression(props.modelValue, lettre))
  if (lettreSelectionnee.value === lettre) lettreSelectionnee.value = null
  if (indiceLettre(lettre) >= commises.value && !libellesUtilisation(lettre).length) {
    emit('update:conditions', retirerConditionDuBrouillon(props.conditions, lettre, commises.value))
  }
}

/* ---------------------------------------------------------- lignes de conditions */

function lignePourLettre(lettre: string): string {
  const entree = props.conditions.entrees[lettre]
  if (!entree) return lettre
  const nom = entree.nom?.trim()
  const convertie = entreeFiltreDepuisTest(entree.condition, { lettre, liste: props.conditions })
  // Le suffixe « mesurée sur » n'appartient qu'aux Conditions convertibles en
  // prédicat de filtre : un Rang nomme déjà son niveau mesuré dans sa
  // verbalisation du registre (#1656) — ne pas l'ajouter deux fois ; Niveau
  // et Territoire n'ont pas de niveau mesuré (#1665).
  const suffixeNiveau = convertie
    && entree.condition.kind !== 'niveau' && entree.condition.kind !== 'territoire' && entree.condition.kind !== 'rang'
    && 'niveauMesure' in entree.condition
    ? ` — mesurée sur ${FIGURE_FILTRE_NIVEAU_PLURIEL_ARTICULE[entree.condition.niveauMesure]}`
    : ''
  const base = entree.condition.kind === 'niveau' || !convertie
    ? verbaliserCondition(entree.condition, ctxVerbalisation.value)
    : libelleConditionFiltre(convertie, ctxVerbalisation.value)
  return `${nom ? `${nom} — ` : ''}${base}${suffixeNiveau}`
}
/** Le nom de la variable d'une condition : cliquable dans la ligne, il ouvre le sélecteur. */
function nomVariablePourLettre(lettre: string): string {
  const entree = props.conditions.entrees[lettre]
  if (!entree) return lettre
  // Un Rang se nomme par son indicateur classé (#1656) : le nom cliquable
  // ouvre le sélecteur, comme celui d'une Valeur.
  if (entree.condition.kind === 'rang' && entree.condition.cellule.resource) {
    const ressource = resourceForCell(props.discovery, entree.condition.cellule.resource)
    return (ressource ? celluleTexte(ressource, entree.condition.cellule) : '')
      || ressource?.label?.trim()
      || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
  }
  const converted = entreeFiltreDepuisTest(entree.condition, { lettre, liste: props.conditions })
  if (!converted) return lignePourLettre(lettre)
  if (converted.source.kind === 'reference') {
    return attributReference(converted.source.attribut)?.label ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
  }
  if (converted.source.kind === 'rang') return lignePourLettre(lettre)
  if (converted.source.kind === 'territoire') return REGLE_CONDITION_TERRITOIRE_LABEL
  const ressource = resourceForCell(props.discovery, converted.source.cellule.resource)
  return (ressource ? celluleTexte(ressource, converted.source.cellule) : '')
    || ressource?.label?.trim()
    || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
}
/** Les libellés « utilisée par… » d'une lettre (les usages arrivent structurés, filtrés par l'hôte). */
const libellesUtilisation = (lettre: string): string[] =>
  (props.utilisations[lettre] ?? []).map((usage) => usage.libelle)

const entreesCartes = computed(() => lettresReferenceesCourantes.value.map((lettre) => ({
  lettre,
  ligne: lignePourLettre(lettre),
  nom: nomVariablePourLettre(lettre),
  valeurTexte: conditionUtiliseeParLabel(libellesUtilisation(lettre)),
})))
const phraseEffet = computed(() => {
  const sel = selectionnee.value
  if (!sel) return ''
  if (sel.entree.condition.kind === 'niveau') return FIGURE_FILTRE_CONDITION_NIVEAU_TEXT
  if (sel.entree.condition.kind === 'rang') {
    // Incomplet : la raison de la loi unique ; complet : l'effet générique du
    // prédicat Rang ci-dessous (inclusion/membres selon le niveau mesuré).
    const incomplet = conditionsIncompletes(props.conditions).find((i) => i.lettre === sel.lettre)
    if (incomplet) return incomplet.message
  }
  const entree = entreeFiltreSelection.value
  if (!entree) return FIGURE_FILTRE_CONDITION_NIVEAU_TEXT
  if (entree.libre) return FIGURE_FILTRE_EFFET_LIBRE_TEXT
  if (entree.condition.kind === 'dans' && entree.condition.valeurs.length === 0) {
    return entree.source.kind === 'territoire' ? FIGURE_FILTRE_EFFET_TERRITOIRE_VIDE_TEXT : FIGURE_FILTRE_EFFET_DANS_VIDE_TEXT
  }
  // Barres (#1453 revue) : l'effet se juge contre le niveau des territoires
  // RÉSOLUS des segments, jamais contre le niveau de lignes. Niveau commun
  // inconnu (mixte ou irrésolu) = phrase neutre, jamais « sans effet ».
  if (props.mode !== 'nuage' && !props.niveauSegment) {
    return FIGURE_FILTRE_EFFET_BARRES_VARIE_TEXT
  }
  // Territoire (#1665) : aucun niveau mesuré (null) — jugé sur le territoire
  // lui-même, donc l'effet d'un prédicat à son propre niveau.
  const mesure = entree.source.kind === 'territoire' ? null : entree.source.niveau
  const niveauEffet = props.mode !== 'nuage' ? props.niveauSegment! : props.niveauLignes
  const effet = effetPredicatFiltre({ kind: 'predicat', ...entree }, niveauEffet, props.mode)
  if (effet === 'membres') {
    const niveauMesure = mesure ?? props.niveauLignes
    if (props.mode === 'courbe') return figureFiltreEffetMembresCourbesLabel(niveauMesure)
    return props.mode === 'barres' || props.mode === 'anneau'
      ? figureFiltreEffetMembresBarresLabel(niveauMesure)
      : figureFiltreEffetRecalculLabel(props.niveauLignes, niveauMesure)
  }
  if (effet === 'inclusion') {
    return mesure === null || mesure === props.niveauLignes
      ? figureFiltreEffetInclusionMemeNiveauLabel(props.niveauLignes)
      : figureFiltreEffetInclusionAutreNiveauLabel(props.niveauLignes, mesure)
  }
  return FIGURE_FILTRE_EFFET_AUCUN_TEXT
})

function fixerNom(lettre: string, nom: string): void {
  emit('update:conditions', modifierConditionDuCahier(props.conditions, lettre, { nom: nom.trim() || null }))
}
function surNomCondition(event: Event): void {
  const sel = selectionnee.value
  if (!sel || !(event.target instanceof HTMLInputElement)) return
  fixerNom(sel.lettre, event.target.value)
}

function copierPourCetteFigure(): void {
  const sel = selectionnee.value
  if (!sel) return
  const copie = copierCondition(props.conditions, sel.lettre)
  if (!copie) return
  emit('update:conditions', copie.liste)
  emit('update:modelValue', renommerLettresExpression(props.modelValue, new Map([[sel.lettre, copie.lettre]])))
  lettreSelectionnee.value = copie.lettre
}

/* ---------------------------------------------------------- vue de toute la liste */

const vueListeOuverte = ref(false)
const refusSuppression = ref<string | null>(null)

/**
 * Montre la vue demandée et y pose le focus (clavier), sans toucher à
 * aucune autre liste : le sélecteur n'a plus de défilement propre
 * (revue propriétaire BUG 3), seul le dialogue défile.
 */
function reveler(selecteur: string, bordBasSiTrop = false): void {
  void nextTick(() => {
    const cible = racine.value?.querySelector<HTMLElement>(selecteur)
    if (!cible) return
    // La zone qui défile est celle du dialogue ; le champ d'expression collant la recouvre
    // du bas : sa hauteur est réservée (`--filtre-reserve`, lue par `scroll-margin-bottom`
    // des contrôles), donc « nearest » s'arrête AU-DESSUS de lui. Une cible plus haute que
    // la zone visible s'aligne en haut — son début d'abord, jamais son milieu.
    const zone = zoneQuiDefile(cible)
    const visible = zone ? zone.clientHeight - reserveCollante.value : Infinity
    // Plus haute que la zone visible : une liste ou un sélecteur s'alignent en haut (leur début
    // d'abord) ; un détail de Condition s'aligne par le bas, pour que « Mesurée sur », l'étendue,
    // les curseurs et les champs de borne — ce qu'on vient chercher — restent visibles.
    const trop = cible.getBoundingClientRect().height > visible
    const bloc = !trop ? 'nearest' : bordBasSiTrop ? 'end' : 'start'
    cible.scrollIntoView?.({ block: bloc, behavior: 'auto' })
    cible.focus?.({ preventScroll: true })
  })
}
/** L'ancêtre qui défile verticalement (le corps du dialogue), s'il y en a un. */
function zoneQuiDefile(depuis: HTMLElement): HTMLElement | null {
  for (let n = depuis.parentElement; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY
    if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n
  }
  return null
}
/**
 * La hauteur que le champ d'expression collant retire du bas de la zone visible
 * (0 quand il n'est pas collant — téléphone). Mesurée, jamais figée : l'erreur ou
 * l'aperçu l'allongent.
 */
const barreExpression = ref<HTMLElement | null>(null)
const reserveCollante = ref(0)
let observateurBarre: ResizeObserver | null = null
function mesurerBarre(): void {
  const barre = barreExpression.value
  if (!barre) return
  const collante = getComputedStyle(barre).position === 'sticky'
  reserveCollante.value = collante ? Math.ceil(barre.getBoundingClientRect().height) : 0
}
onMounted(() => {
  mesurerBarre()
  if (typeof ResizeObserver === 'undefined' || !barreExpression.value) return
  observateurBarre = new ResizeObserver(mesurerBarre)
  observateurBarre.observe(barreExpression.value)
})
onBeforeUnmount(() => { observateurBarre?.disconnect(); observateurBarre = null })

/** « Toutes les conditions du Cahier » : la vue de la liste, rien d'autre dans la colonne. */
function ouvrirListe(): void {
  vueListeOuverte.value = true
  selecteurOuvert.value = null
  refusSuppression.value = null
  reveler('[data-filtre-liste-titre]')
}
/** « + Condition » : le sélecteur de variable seul dans la colonne de droite, comme avant la liste du Cahier. */
function ouvrirAjout(): void {
  vueListeOuverte.value = false
  refusSuppression.value = null
  selecteurOuvert.value = { mode: 'ajout' }
  reveler('[data-filtre-selecteur] input[type="search"]')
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
  if (lettresReferenceesExpression(props.modelValue).includes(lettre)) usages.push(FIGURE_FILTRE_EN_COURS_LABEL)
  // Le « Parmi » territorial ne cite plus de lettres (revue round 11) : seul
  // l'usage par une expression compte ici.
  for (const libelle of libellesUtilisation(lettre)) {
    if (!usages.includes(libelle)) usages.push(libelle)
  }
  if (usages.length) {
    refusSuppression.value = conditionEncoreUtiliseeLabel(lettre, usages)
    return
  }
  refusSuppression.value = null
  emit('update:conditions', retirerConditionDuBrouillon(props.conditions, lettre, commises.value))
  if (lettreSelectionnee.value === lettre) lettreSelectionnee.value = null
}

/* ---------------------------------------------------------- sélecteur de variable */

const selecteurOuvert = ref<null | { mode: 'ajout' } | { mode: 'remplacement'; lettre: string }>(null)

function ouvrirPourLettre(lettre: string): void {
  lettreSelectionnee.value = lettre
  vueListeOuverte.value = false
  selecteurOuvert.value = { mode: 'remplacement', lettre }
  reveler('[data-filtre-selecteur] input[type="search"]')
}
function revenirAuDetail(): void {
  reveler('[data-filtre-detail]', true)
}
/**
 * Une variable choisie devient un test de Condition : en ajout une nouvelle
 * Condition (nouvelle lettre permanente, nommée par l'expression) ; en
 * remplacement le test de la Condition choisie (partagé partout, nom gardé).
 */
/**
 * Les kinds sans variable publiée offerts dans le filtre (#1665) : l'unique
 * filtre du registre (`kindsOffertsDansSelecteur`), durci ici par la seule
 * couture propre au Filtre — la conversion en entrée de filtre (Territoire
 * oui, Niveau non : il sert aux Règles, pas au filtre).
 */
const kindsSupplementaires = computed<KindSupplementaire[]>(() =>
  kindsOffertsDansSelecteur()
    .filter((descripteur) => entreeFiltreDepuisTest(descripteur.editeur.defaut()) !== null)
    .map((descripteur) => ({ id: descripteur.kind, label: descripteur.libelleKind })))

function onChoisirKind(id: string): void {
  const descripteur = descripteurCondition(id)
  if (descripteur) commettreTest(descripteur.editeur.defaut())
}

function commettreVariable(entree: FiltreConditionEntree): void {
  const testBrut = testDepuisEntreeFiltre(entree)
  if (!testBrut) return
  // Remplacement de l'indicateur d'un Rang via la carte : le mode Rang est
  // conservé, seul l'indicateur (et son niveau) change (#1656 décision UX).
  const cible = selecteurOuvert.value
  const existante = cible?.mode === 'remplacement'
    ? props.conditions.entrees[cible.lettre]?.condition
    : undefined
  const test = existante?.kind === 'rang' && testBrut.kind === 'valeur'
    ? { ...existante, cellule: testBrut.cellule, niveauMesure: testBrut.niveauMesure }
    : testBrut
  commettreTest(test)
}

/** Une Condition choisie devient le test de la portée : ajout ou remplacement. */
function commettreTest(test: ConditionRegleStockee): void {
  const cible = selecteurOuvert.value
  if (!cible) return
  let lettre: string
  if (cible.mode === 'remplacement') {
    lettre = cible.lettre
    emit('update:conditions', modifierConditionDuCahier(props.conditions, lettre, { condition: test }))
  } else {
    const ajout = ajouterCondition(props.conditions, test)
    lettre = ajout.lettre
    emit('update:conditions', ajout.liste)
    // La Condition créée est nommée par l'expression de cette portée dès sa
    // création, libre ou non : sa carte apparaît dans la liste de la figure et
    // sa Cellule est lue pour offrir les bornes (revue propriétaire BUG 1).
    // Une Valeur libre y est inerte — elle ne filtre rien, n'entre pas dans le
    // sous-titre — jusqu'à ce qu'une borne soit posée.
    emit('update:modelValue', ajouterLettreExpression(props.modelValue, lettre))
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

/** Le jugement courant de la sélection d'indicateur (décision UX #1656) : Valeur, Rang, ou aucun choix. */
const modeJugeSelection = computed<ModeJugeCondition | null>(() => {
  const kind = selectionnee.value?.entree.condition.kind
  return kind === 'valeur' ? 'valeur' : kind === 'rang' ? 'rang' : null
})
/** Bascule Valeur ↔ Rang : indicateur conservé, reste réinitialisé, même lettre (un pas). */
function surBasculerModeJuge(mode: ModeJugeCondition): void {
  const sel = selectionnee.value
  if (!sel) return
  const convertie = basculerModeJugeCondition(sel.entree.condition, mode)
  if (convertie) replaceTest(sel.lettre, convertie)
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
/**
 * Choisir une Condition (carte, liste, création) révèle son détail ; ses champs de
 * borne n'arrivent qu'avec la lecture de la Cellule, après coup : la première étendue
 * qui arrive dans les secondes suivantes révèle le détail grandi (une seule fois — poser
 * ensuite une borne ne fait jamais défiler).
 */
let revelerAvantLe = 0
watch(lettreSelectionnee, (lettre) => {
  if (!lettre) return
  revelerAvantLe = Date.now() + 8000
  revenirAuDetail()
})
watch(etendueSelection, (etendue) => {
  if (!etendue || Date.now() > revelerAvantLe) return
  revelerAvantLe = 0
  revenirAuDetail()
})
const indexCohortes = computed(() => indexCohorts(props.cohorts))
/** Coordonnées requises manquantes de la sélection (#1654 revue) : jamais « pour l'instant ». */
const coordonneesIncompletes = computed(() => {
  const entree = entreeFiltreSelection.value
  return entree && entree.source.kind === 'cellule'
    ? coordonneesManquantes(entree.source.cellule, props.discovery)
    : []
})
const texteIncomplet = computed(() => (coordonneesIncompletes.value.length
  ? figureFiltreCelluleIncompletText(coordonneesIncompletes.value)
  : null))
const etatDetailNumerique = computed<'pret' | 'chargement' | 'aucune-valeur' | 'incomplet'>(() => {
  if (props.chargement && !cohorteSelection.value) return 'chargement'
  if (coordonneesIncompletes.value.length) return 'incomplet'
  return etendueSelection.value ? 'pret' : 'aucune-valeur'
})
const texteRetenuSelection = computed<string | null>(() => {
  const entree = entreeFiltreSelection.value
  if (!entree || entree.libre) return null
  const { source } = entree
  // Territoire (#1665) : aucun niveau mesuré, aucun compte de retenus à dire.
  if (source.kind === 'territoire') return null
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
  // Poser une borne sur une Condition que l'expression ne nomme pas encore
  // (ouverte depuis « Toutes les conditions du Cahier », ou retirée de
  // l'expression) l'y fait entrer : une Valeur neuve y est déjà nommée dès
  // sa création (libre = inerte), seule celle-ci manque.
  if (!seuil.libre && !lettresReferenceesExpression(props.modelValue).includes(sel.lettre)) {
    emit('update:modelValue', ajouterLettreExpression(props.modelValue, sel.lettre))
  }
}
function replaceTest(lettre: string, condition: ConditionRegleEntree['condition']): void {
  emit('update:conditions', modifierConditionDuCahier(props.conditions, lettre, { condition }))
}
/** Le Rang édité dans le détail personnalisé (#1656) : sa lettre est celle de la sélection. */
function surConditionRang(nouvelle: ConditionRegleEntree['condition']): void {
  const sel = selectionnee.value
  if (sel) replaceTest(sel.lettre, nouvelle)
}

/* ---------------------------------------------------------- « mesurée sur » et catégories */

function niveauxOptions(entree: FiltreConditionEntree): FigureLevel[] {
  // Territoire (#1665) : aucun niveau mesuré à offrir.
  if (entree.source.kind === 'territoire') return []
  let options: FigureLevel[]
  if (entree.source.kind === 'reference') {
    const attribut = attributReference(entree.source.attribut)
    options = attribut
      ? attribut.niveaux.filter((n) => categoriesReference(attribut, props.reference, n).length > 0)
      : []
  } else {
    const cellule = entree.source.kind === 'rang' ? entree.source.rang.cellule : entree.source.cellule
    const ressource = resourceForCell(props.discovery, cellule.resource)
    options = ressource ? niveauxPublies(ressource) : [...FIGURE_LEVELS]
  }
  return options.includes(entree.source.niveau) ? options : [entree.source.niveau, ...options]
}
function surNiveau(niveau: FigureLevel): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind === 'niveau' || sel.entree.condition.kind === 'territoire') return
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
  // Rang : les catégories inapplicables au nouveau niveau tombent (revue round 12).
  if (test.kind === 'rang') {
    replaceTest(sel.lettre, rangAvecNiveau(test, niveau))
    return
  }
  replaceTest(sel.lettre, { ...test, niveauMesure: niveau })
}

/** Le sélecteur de territoires (#1665) : coche un territoire choisi, décoche le retire. */
function basculerTerritoire(choisi: TerritoireChoisi, coche: boolean): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind !== 'territoire') return
  const test = sel.entree.condition
  const present = test.territoires.some((t) => t.type === choisi.type && t.territoire === choisi.territoire)
  const territoires = coche
    ? (present ? test.territoires : [...test.territoires, choisi])
    : test.territoires.filter((t) => !(t.type === choisi.type && t.territoire === choisi.territoire))
  replaceTest(sel.lettre, { ...test, territoires })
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
  <div ref="racine" class="filtre-editeur" :style="{ '--filtre-reserve': `${reserveCollante}px` }">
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
        @ajouter="ouvrirAjout"
      />

      <section
        v-if="vueListeOuverte || selectionnee || selecteurOuvert"
        class="filtre-editeur__droite"
        data-filtre-detail
      >
        <div v-if="vueListeOuverte" class="filtre-editeur__liste" data-filtre-liste>
          <p class="filtre-editeur__label" tabindex="-1" data-filtre-liste-titre>{{ FIGURE_FILTRE_LISTE_TITRE_LABEL }}</p>
          <p v-if="!lettresListe.length" class="filtre-editeur__vide">{{ FIGURE_FILTRE_AUCUNE_CONDITION_TEXT }}</p>
          <ul v-else class="filtre-editeur__liste-lignes">
            <li v-for="lettre in lettresListe" :key="lettre" class="filtre-editeur__liste-ligne">
              <span class="filtre-editeur__lettre">{{ lettre }}</span>
              <span class="filtre-editeur__liste-texte">
                {{ lignePourLettre(lettre) }}<span
                  v-if="conditionUtiliseeParLabel(libellesUtilisation(lettre))"
                  class="filtre-editeur__condition-valeur"
                > · {{ conditionUtiliseeParLabel(libellesUtilisation(lettre)) }}</span>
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
          <div class="filtre-editeur__liste-pied">
            <button
              type="button" class="filtre-editeur__liste-bouton" data-filtre-creer-condition
              @click="ouvrirAjout"
            >{{ FIGURE_FILTRE_CREER_CONDITION_LABEL }}</button>
            <button type="button" class="filtre-editeur__liste-bouton" @click="fermerListe">{{ ANNULER_LABEL }}</button>
          </div>
        </div>

        <template v-else>
          <DetailCondition
            v-if="selectionnee && !selecteurOuvert"
            :lettre="selectionnee.lettre"
            :titre-ligne="lignePourLettre(selectionnee.lettre)"
            :mode-detail="selectionnee.entree.condition.kind === 'attribut' ? 'categories' : selectionnee.entree.condition.kind === 'valeur' ? 'numerique' : 'personnalise'"
            :mode-juge="modeJugeSelection"
            :avec-niveau="modeJugeSelection !== null"
            :niveau="selectionnee.entree.condition.kind === 'niveau' || selectionnee.entree.condition.kind === 'territoire' ? undefined : selectionnee.entree.condition.niveauMesure"
            :niveaux-options="entreeFiltreSelection ? niveauxOptions(entreeFiltreSelection) : []"
            :attribut-key="selectionnee.entree.condition.kind === 'attribut' ? selectionnee.entree.condition.attribut : null"
            :reference="reference"
            :valeurs="selectionnee.entree.condition.kind === 'attribut' ? selectionnee.entree.condition.valeurs : []"
            :territoire-focal="territoire"
            :etat-numerique="etatDetailNumerique"
            :texte-incomplet="texteIncomplet"
            :etendue-complete="etendueSelectionComplete"
            :bornes="bornesSelection"
            :texte-retenus="texteRetenuSelection"
            @niveau-change="surNiveau"
            @basculer-categorie="basculerCategorie"
            @commit-bornes="appliquerBornes"
            @basculer-mode-juge="surBasculerModeJuge"
          >
            <template #effet>{{ phraseEffet }}</template>
            <template #extra>
              <label class="filtre-editeur__nom">
                <span>{{ REGLE_CONDITION_NOM_LABEL }}</span>
                <input
                  type="text"
                  class="filtre-editeur__nom-input"
                  :value="selectionnee.entree.nom ?? ''"
                  @input="surNomCondition"
                />
              </label>
              <button
                type="button"
                class="filtre-editeur__liste-bouton"
                data-filtre-copie-figure
                @click="copierPourCetteFigure"
              >{{ FIGURE_FILTRE_COPIE_FIGURE_LABEL }}</button>
            </template>
            <template #personnalise>
              <EditeurRang
                v-if="selectionnee.entree.condition.kind === 'rang'"
                :condition="selectionnee.entree.condition"
                :liste="conditions"
                :territoire="territoire"
                :reference="reference"
                :cohorts="cohorts"
                :discovery="discovery"
                :chargement="chargement"
                @update:condition="surConditionRang"
              />
              <p v-else-if="selectionnee.entree.condition.kind === 'niveau'" class="filtre-editeur__vide">{{ FIGURE_FILTRE_CONDITION_NIVEAU_TEXT }}</p>
              <SelecteurTerritoiresCondition
                v-else-if="selectionnee.entree.condition.kind === 'territoire'"
                :reference="reference"
                :selection="selectionnee.entree.condition.territoires"
                @basculer="basculerTerritoire"
              />
            </template>
          </DetailCondition>

          <template v-if="selecteurOuvert">
            <SelecteurVariableCondition
              integre
              :discovery="discovery"
              :reference="reference"
              :kinds-supplementaires="kindsSupplementaires"
              @choisir-reference="choisirReference"
              @choisir-cellule="onChoisirCellule"
              @choisir-kind="onChoisirKind"
            />
            <div class="filtre-editeur__liste-pied">
              <button type="button" class="filtre-editeur__liste-bouton" data-filtre-selecteur-annuler @click="selecteurOuvert = null">{{ ANNULER_LABEL }}</button>
            </div>
          </template>
        </template>
      </section>
    </div>

    <div ref="barreExpression" class="filtre-editeur__expression">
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
          <p class="filtre-editeur__aide filtre-editeur__aide--toujours">{{ FIGURE_FILTRE_EXPRESSION_VIDE_AIDE_TEXT }}</p>
        </template>
      </ChampExpression>
    </div>
  </div>
</template>

<style scoped>
.filtre-editeur { display: grid; gap: var(--space-3); min-width: 0; max-width: 100%; color: var(--editorial-ink, var(--ink)); container-type: inline-size; }
/* Colonne étroite (section Population de l'Éditeur de figure, #1663) : les deux
   colonnes internes s'empilent, comme sur téléphone, au lieu d'être serrées
   côte à côte. La requête de conteneur juge la largeur réellement occupée,
   pas celle de la fenêtre (le panneau de Règle de Page reste large). */
@container (max-width: 640px) {
  .filtre-editeur__colonnes { grid-template-columns: 1fr; }
}
.filtre-editeur__entete { display: flex; }
.filtre-editeur__toutes { min-height: 2.2rem; padding: 0.35rem 0.8rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 600 0.9rem/1.3 var(--font-body); cursor: pointer; }
.filtre-editeur__toutes:hover { font-weight: 700; }
.filtre-editeur__toutes:focus-visible { outline: var(--focus-ring); outline-offset: 2px; font-weight: 700; }
.filtre-editeur__colonnes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-4); min-width: 0; max-width: 100%; align-items: start; }
.filtre-editeur__colonnes > * { min-width: 0; }
.filtre-editeur__droite { display: grid; gap: var(--space-3); min-width: 0; }
/* Le champ d'expression collant recouvre le bas de la zone qui défile : tout ce qui se révèle
   ou prend le focus (curseurs, champs de borne, boutons) s'arrête au-dessus de lui. */
.filtre-editeur__colonnes,
.filtre-editeur__colonnes :deep(input),
.filtre-editeur__colonnes :deep(select),
.filtre-editeur__colonnes :deep(button),
.filtre-editeur__colonnes :deep([data-filtre-detail]),
.filtre-editeur__colonnes :deep([data-filtre-etendue]) { scroll-margin-bottom: calc(var(--filtre-reserve, 0px) + var(--space-2)); }
.filtre-editeur__expression { position: sticky; bottom: 0; z-index: 1; background: var(--paper); display: grid; gap: 6px; padding-top: var(--space-2); padding-bottom: var(--space-2); border-top: 1px solid var(--red-soft); }
.filtre-editeur__label { display: block; color: var(--text-secondary); font: var(--type-figure-label); letter-spacing: var(--type-figure-label-tracking); margin: 0 0 4px; }
.filtre-editeur__vide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.filtre-editeur__aide { margin: 0; color: var(--text-secondary); font: var(--type-figure-legend); }
.filtre-editeur__erreur { margin: 0; color: var(--red); font: var(--type-figure-legend); }
.filtre-editeur__lettre { flex: 0 0 auto; font: 700 0.95rem/1.2 var(--font-body); color: var(--red); }
.filtre-editeur__condition-valeur { color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.filtre-editeur__liste { display: grid; gap: var(--space-3); min-width: 0; }
.filtre-editeur__liste-pied { display: flex; flex-wrap: wrap; gap: 8px; }
.filtre-editeur__liste-lignes { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.filtre-editeur__liste-ligne { display: flex; align-items: flex-start; gap: 8px; min-width: 0; padding: 0.35rem 0.25rem; border-bottom: 1px solid var(--red-soft); }
.filtre-editeur__liste-texte { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; font: 400 0.9rem/1.35 var(--font-body); }
.filtre-editeur__liste-actions { display: flex; flex-wrap: wrap; gap: 4px; flex: 0 0 auto; }
.filtre-editeur__liste-bouton { min-height: 2rem; padding: 0.25rem 0.6rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 500 0.85rem/1.3 var(--font-body); cursor: pointer; }
.filtre-editeur__liste-bouton:hover { font-weight: 600; }
.filtre-editeur__liste-bouton:focus-visible { outline: var(--focus-ring); outline-offset: 2px; font-weight: 600; }
.filtre-editeur__liste-bouton--supprimer { color: var(--red); }
.filtre-editeur__nom { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.filtre-editeur__nom-input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }

/* Bureau : le champ d'expression collant reste mince (étiquette + champ + aperçu) pour ne pas manger la
   zone qui défile ; les aides d'opérateurs et d'exemples restent lues par les lecteurs d'écran et se
   déplient dès que le champ a le focus. */
@media (min-width: 761px) {
  .filtre-editeur__expression:not(:focus-within) :deep(.filtre-editeur__aide:not(.filtre-editeur__aide--toujours)) {
    position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }
}
@media (max-width: 760px) {
  .filtre-editeur__colonnes { grid-template-columns: 1fr; }
  /* Téléphone : la zone visible est courte, le champ d'expression (aide et exemples compris)
     y prendrait près de la moitié — il suit donc le flux, sous les colonnes, sans rien recouvrir. */
  .filtre-editeur__expression { position: static; }
  .filtre-editeur__liste-ligne { flex-wrap: wrap; }
}
</style>
