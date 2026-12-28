<script setup lang="ts">
/**
 * Le panneau « Conditions de la Page… » (#1631, reconstruit sur l'éditeur
 * partagé — amendement ADR-0059 du 2026-12-28) : l'Atelier écrit une
 * condition d'une seule façon. Ce panneau ne possède que ce qui est propre à
 * la Règle — les kinds du registre (Niveau offert dans le sélecteur partagé,
 * défauts du registre), la valeur de chaque Condition pour le territoire
 * courant sur sa carte, la mesure sur le territoire ou un ancêtre, le nom
 * optionnel et le signalement des lettres inutilisées — et rend les
 * composants PARTAGÉS avec le Filtre de population (`cahier/conditions/` :
 * cartes lettrées, sélecteur de variable, détail, expression). Le registre
 * des Conditions reste la source des kinds ; les composants partagés ne
 * connaissent aucun kind.
 *
 * Serveur de développement seulement : chargé par
 * `chargerComposantConditionsPage.ts` derrière `import.meta.env.DEV`.
 * Brouillon local : rien n'est émis avant l'application, donc une expression
 * à moitié tapée ne peut jamais écrire un fichier refusé par le validateur
 * fermé. Toutes les actions vivent dans la boîte à outils (ADR-0051 amend.
 * 2026-12-05) : ici, sur le bouton du panneau ; rien n'est dessiné sur le
 * contenu de la Page.
 */
import { computed, nextTick, ref, useId, watch } from 'vue'

import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'

import type { AdmittedCohort } from '@/atelier/types'
import type { CelluleRefRead } from '@/cellules'
import { bornesDepuisCondition, conditionDepuisBornes, etatLibre } from '../conditions/bornes'
import FiltreEditor from '../figure/filtre/FiltreEditor.vue'
import CartesConditions, { type CarteCondition } from '../conditions/CartesConditions.vue'
import ChampExpression from '../conditions/ChampExpression.vue'
import DetailCondition, { type EtendueComplete, type ModeDetailCondition } from '../conditions/DetailCondition.vue'
import SelecteurVariableCondition, { type KindSupplementaire } from '../conditions/SelecteurVariableCondition.vue'
import {
  ANNULER_LABEL,
  FIGURE_FILTRE_AJOUTER_CONDITION_LABEL, FIGURE_FILTRE_AUCUNE_CONDITION_TEXT, FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL,
  FIGURE_FILTRE_LECTURE_EN_COURS_TEXT,
  FIGURE_FILTRE_CONDITIONS_LABEL, FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES, FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS,
  FIGURE_FILTRE_EXPRESSION_LABEL, FIGURE_FILTRE_EXPRESSION_MAX_LENGTH,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL,
  NIVEAU_SINGULIER_LABELS,
  REGLE_NIVEAU_MESURE_ARTICULE, REGLE_VALEUR_LIBRE_LABEL,
  REGLE_RANG_BOTTOM_POURCENT_LABEL, REGLE_RANG_COMPARAISON_LABEL, REGLE_RANG_GROUPE_DIALOGUE_LABEL, REGLE_RANG_GROUPE_LABEL,
  REGLE_RANG_MAX_LABEL, REGLE_RANG_MIN_LABEL, REGLE_RANG_MODIFIER_GROUPE_LABEL, REGLE_RANG_POURCENTAGE_LABEL, REGLE_RANG_TOP_POURCENT_LABEL, REGLE_RANG_VALEUR_LABEL,
  REGLE_APPLIQUER_LABEL,
  REGLE_AUCUNE_CONDITION_TEXT,
  REGLE_CONDITION_NOM_LABEL,
  REGLE_CONDITION_RETIRER_LABEL,
  REGLE_CONDITIONS_PAGE_LABEL,
  REGLE_CONDITIONS_PAGE_TITRE_LABEL,
  REGLE_ERREURS_TITRE_LABEL,
  REGLE_INCONNU_LABEL,
  REGLE_NON_LABEL,
  REGLE_OUI_LABEL,
  REGLE_PANNEAU_AIDE_TEXT,
  REGLE_RETIRER_LABEL,
  REGLE_SANS_TERRITOIRE_LABEL,
  regleConditionInutiliseeLabel,
} from '../content'
import { cleIndexCohorte } from '../figure/core/cohortes'
import type { FigureDiscoveryResource } from '../figure/discovery'
import { filtrerTerritoiresParFiltre, resoudreFiltre, verbaliserFiltre } from '../figure/core/filtreNotions'
import { VALEUR_RELATIVE_TERRITOIRE, attributReference, categoriesReference } from '../figure/referencesCouleur'
import { FIGURE_LEVELS, type FigureLevel } from '../figure/types'
import { evaluerRegle, expressionAutomatiqueRegle, resoudreRegle } from './evaluer'
import {
  cellulesLuesCondition, cellulesLuesConditions, descripteurCondition, validerCondition, valeurLueCondition, verbaliserCondition,
} from './registreConditions'
import { contexteEvaluationRegles, lettresInutiliseesRegle } from './visibilitePage'
import { CONDITION_KINDS, type ConditionComparaisonRang, type ConditionRang, type ConditionRegleStockee, type RegleSpecData } from './types'

const props = withDefaults(defineProps<{
  regle?: RegleSpecData | null
  territoire?: Territoire | null
  reference?: readonly Territoire[]
  cohorts?: readonly AdmittedCohort[]
  discovery?: readonly FigureDiscoveryResource[]
  chargement?: boolean
  /**
   * La lecture des Cellules du brouillon par le plan partagé de la vue
   * (revue round 9) : absente, le panneau garde les cohortes fournies telles
   * quelles (montages de test sans acquisition).
   */
  demanderLectures?: (reads: readonly CelluleRefRead[]) => Promise<void> | void
  /** L'erreur des lectures de brouillon, propre au panneau (jamais celle de la Page). */
  erreurLecture?: string | null
}>(), { regle: null, territoire: null, reference: () => [], cohorts: () => [], discovery: () => [], chargement: false, erreurLecture: null })

const emit = defineEmits<{ appliquer: [regle: RegleSpecData | undefined] }>()

/** Ids propres à cette instance du panneau (le bouton « Appliquer » décrit par le bloc d'erreurs). */
const erreursId = `regle-erreurs-${useId()}`
const erreursTitreId = `regle-erreurs-titre-${useId()}`

const ouvert = ref(false)
const brouillon = ref<RegleSpecData>({ conditions: {}, expression: '', auto: true })
const lettreSelectionnee = ref<string | null>(null)
const selecteurOuvert = ref<null | { mode: 'ajout' } | { mode: 'remplacement'; lettre: string }>(null)

const cloner = (regle: RegleSpecData): RegleSpecData => JSON.parse(JSON.stringify(regle)) as RegleSpecData

function ouvrir(): void {
  brouillon.value = props.regle ? cloner(props.regle) : { conditions: {}, expression: '', auto: true }
  selecteurOuvert.value = null
  lettreSelectionnee.value = Object.keys(brouillon.value.conditions).sort()[0] ?? null
  ouvert.value = true
}
function fermer(): void { ouvert.value = false }

const lettres = computed(() => Object.keys(brouillon.value.conditions).sort())
watch(lettres, (nouvelles) => {
  if (!lettreSelectionnee.value || !nouvelles.includes(lettreSelectionnee.value)) {
    lettreSelectionnee.value = nouvelles[0] ?? null
  }
})

const ctxFiltre = computed(() => contexteEvaluationRegles({
  reference: props.reference,
  cohorts: props.cohorts,
  discovery: props.discovery,
  territoire: props.territoire,
}))
const ctxVerbalisation = computed(() => ({ discovery: props.discovery, reference: props.reference }))

const selectionnee = computed(() => {
  const lettre = lettreSelectionnee.value
  if (!lettre) return null
  const entree = brouillon.value.conditions[lettre]
  return entree ? { lettre, entree } : null
})

/* ------------------------------------------------------------ cartes */

const valeursLettres = computed<Record<string, 'oui' | 'non' | 'inconnu'>>(() => {
  if (!props.territoire) return {}
  const resultat = evaluerRegle(brouillon.value, props.territoire, ctxFiltre.value)
  return resultat.kind === 'evaluee' ? resultat.conditions : {}
})

function libelleValeur(lettre: string): string {
  // Valeur libre (brouillon, aucun seuil posé) : pas encore un test — la carte
  // le dit, et le validateur garde « Appliquer » désactivé tant qu'elle dure.
  const condition = brouillon.value.conditions[lettre]!.condition
  if (condition.kind === 'valeur' && condition.libre) return REGLE_VALEUR_LIBRE_LABEL
  if (!props.territoire) return REGLE_SANS_TERRITOIRE_LABEL
  const valeur = valeursLettres.value[lettre] ?? 'inconnu'
  const libelle = valeur === 'oui' ? REGLE_OUI_LABEL : valeur === 'non' ? REGLE_NON_LABEL : REGLE_INCONNU_LABEL
  const lue = valeurLueCondition(brouillon.value.conditions[lettre]!.condition, props.territoire, ctxFiltre.value)
  return lue ? `${libelle} · ${lue}` : libelle
}

/** La ligne d'une Condition de Règle, dans le même vocabulaire que le Filtre. */
function ligneCondition(lettre: string): { ligne: string; nom: string } {
  const condition = brouillon.value.conditions[lettre]!.condition
  const base = verbaliserCondition(condition, ctxVerbalisation.value)
  if (condition.kind === 'niveau') return { ligne: base, nom: base }
  // L'ancêtre du territoire lui-même (« son EPCI »), jamais le pluriel du Filtre.
  const suffixe = ` — mesurée sur ${REGLE_NIVEAU_MESURE_ARTICULE[condition.niveauMesure]}`
  if (condition.kind === 'attribut') {
    return {
      ligne: `${base}${suffixe}`,
      nom: attributReference(condition.attribut)?.label ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL,
    }
  }
  const ressource = resourceForCell(props.discovery, condition.cellule.resource)
  const nom = (ressource ? celluleTexte(ressource, condition.cellule) : '')
    || ressource?.label?.trim()
    || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
  return { ligne: `${base}${suffixe}`, nom }
}

const entreesCartes = computed<CarteCondition[]>(() => lettres.value.map((lettre) => ({
  lettre,
  ...ligneCondition(lettre),
  valeurTexte: libelleValeur(lettre),
})))

/* ------------------------------------------------------------ mutations */

function remplacerCondition(lettre: string, condition: ConditionRegleStockee): void {
  brouillon.value = {
    ...brouillon.value,
    conditions: { ...brouillon.value.conditions, [lettre]: { ...brouillon.value.conditions[lettre], condition } },
  }
}
function fixerNom(lettre: string, nom: string): void {
  const entree = brouillon.value.conditions[lettre]!
  const sansNom = nom.trim() === ''
  brouillon.value = {
    ...brouillon.value,
    conditions: {
      ...brouillon.value.conditions,
      [lettre]: { condition: entree.condition, ...(sansNom ? {} : { nom }) },
    },
  }
}
function retirerCondition(lettre: string): void {
  const conditions = { ...brouillon.value.conditions }
  delete conditions[lettre]
  brouillon.value = { ...brouillon.value, conditions }
  if (lettreSelectionnee.value === lettre) lettreSelectionnee.value = null
}
function lettreLibre(): string | null {
  for (const code of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (!brouillon.value.conditions[code]) return code
  }
  return null
}
function revenirAuDetail(): void {
  void nextTick(() => {
    document.querySelector('[data-regle-detail]')?.scrollIntoView?.({ block: 'start', behavior: 'auto' })
  })
}
/** Communique la condition choisie dans le sélecteur partagé (ajout ou remplacement, nom conservé). */
function commettreCondition(condition: ConditionRegleStockee): void {
  const cible = selecteurOuvert.value
  if (!cible) return
  const lettre = cible.mode === 'remplacement' ? cible.lettre : lettreLibre()
  if (!lettre) return
  const nomExistant = cible.mode === 'remplacement' ? brouillon.value.conditions[lettre]?.nom : undefined
  brouillon.value = {
    ...brouillon.value,
    conditions: {
      ...brouillon.value.conditions,
      [lettre]: { condition, ...(nomExistant ? { nom: nomExistant } : {}) },
    },
  }
  lettreSelectionnee.value = lettre
  selecteurOuvert.value = null
  revenirAuDetail()
}
function ouvrirPourLettre(lettre: string): void {
  lettreSelectionnee.value = lettre
  selecteurOuvert.value = { mode: 'remplacement', lettre }
}
function niveauPourAttribut(attributKey: string): FigureLevel {
  const attribut = attributReference(attributKey)
  if (!attribut) return 'commune'
  const niveaux = attribut.niveaux.filter((n) => categoriesReference(attribut, props.reference, n).length > 0)
  const typeTerritoire = props.territoire?.type as FigureLevel | undefined
  return (typeTerritoire && niveaux.includes(typeTerritoire) ? typeTerritoire : niveaux[0] ?? attribut.niveaux[0]) ?? 'commune'
}
function niveauxPublies(ressource: FigureDiscoveryResource): FigureLevel[] {
  const autorises = ressource.allowed_levels
    ? FIGURE_LEVELS.filter((niveau) => ressource.allowed_levels!.includes(niveau))
    : [...FIGURE_LEVELS]
  return autorises.length ? autorises : [...FIGURE_LEVELS]
}
function onChoisirKind(id: string): void {
  const entree = descripteurCondition(id)
  if (!entree) return
  commettreCondition(entree.editeur.defaut())
}
function onChoisirReference(attributKey: string): void {
  if (!attributReference(attributKey)) return
  commettreCondition({ kind: 'attribut', attribut: attributKey, niveauMesure: niveauPourAttribut(attributKey), valeurs: [] })
}
function onChoisirCellule(ressource: FigureDiscoveryResource, coordinates: Record<string, string>): void {
  const publies = niveauxPublies(ressource)
  const typeTerritoire = props.territoire?.type as FigureLevel | undefined
  const niveauMesure = (typeTerritoire && publies.includes(typeTerritoire) ? typeTerritoire : publies[0]) ?? 'commune'
  const cellule = { resource: ressource.resource_id, coordinates: { ...coordinates } }
  // Remplacement d'une Condition rang : on change sa Cellule, pas son kind.
  const cible = selecteurOuvert.value
  const existante = cible?.mode === 'remplacement' ? brouillon.value.conditions[cible.lettre]?.condition : null
  if (existante?.kind === 'rang') {
    commettreCondition({ ...existante, cellule, niveauMesure })
    return
  }
  commettreCondition({
    kind: 'valeur',
    cellule,
    niveauMesure,
    // Valeur neuve = libre (aucun seuil encore posé), comme une condition
    // fraîche du Filtre — l'état partagé du helper seul.
    ...etatLibre(),
  })
}
/** Les kinds sans variable publiée, offerts dans le sélecteur partagé (source : le registre). */
const kindsSupplementaires = computed<KindSupplementaire[]>(() =>
  CONDITION_KINDS
    .filter((kind) => descripteurCondition(kind)?.editeur.entreeSelecteur === 'kind')
    .map((kind) => ({ id: kind, label: descripteurCondition(kind)!.libelleKind })))

/* ------------------------------------------------------------ détail */

const modeDetail = computed<ModeDetailCondition>(() => {
  const kind = selectionnee.value?.entree.condition.kind
  if (kind === 'attribut') return 'categories'
  if (kind === 'valeur') return 'numerique'
  return 'personnalise'
})

function niveauxOptions(condition: ConditionRegleStockee): FigureLevel[] {
  if (condition.kind === 'niveau') return []
  let options: FigureLevel[]
  if (condition.kind === 'attribut') {
    const attribut = attributReference(condition.attribut)
    options = attribut
      ? attribut.niveaux.filter((n) => categoriesReference(attribut, props.reference, n).length > 0)
      : []
  } else {
    const ressource = resourceForCell(props.discovery, (condition as { cellule: { resource: string } }).cellule.resource)
    options = ressource ? niveauxPublies(ressource) : [...FIGURE_LEVELS]
  }
  return options.includes(condition.niveauMesure) ? options : [condition.niveauMesure, ...options]
}

function surNiveau(niveau: FigureLevel): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind === 'niveau') return
  const condition = sel.entree.condition
  if (condition.kind === 'attribut') {
    const attribut = attributReference(condition.attribut)
    const cles = attribut
      ? new Set(categoriesReference(attribut, props.reference, niveau).map((c) => c.key))
      : new Set<string>()
    // Le sentinelle relatif survit au changement, comme dans le Filtre.
    remplacerCondition(sel.lettre, {
      ...condition,
      niveauMesure: niveau,
      valeurs: condition.valeurs.filter((v) => v === VALEUR_RELATIVE_TERRITOIRE || cles.has(v)),
    })
    return
  }
  remplacerCondition(sel.lettre, { ...condition, niveauMesure: niveau })
}

function surComparaisonRang(patch: Partial<{ kind: ConditionComparaisonRang['kind']; pourcentage: number; rang: number }>): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind !== 'rang') return
  const actuel = sel.entree.condition.comparaison
  const kind = patch.kind ?? actuel.kind
  let comparaison: ConditionComparaisonRang
  if (kind === 'top-pourcent' || kind === 'bottom-pourcent') {
    const pourcentage = patch.pourcentage ?? ('pourcentage' in actuel ? actuel.pourcentage : 10)
    comparaison = { kind, pourcentage }
  } else {
    const rang = patch.rang ?? ('rang' in actuel ? actuel.rang : 1)
    comparaison = { kind, rang }
  }
  remplacerCondition(sel.lettre, { ...sel.entree.condition, comparaison })
}
function surGroupeRang(groupe: import('../figure/core/filtreNotions').FiltreSpecData): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind !== 'rang') return
  remplacerCondition(sel.lettre, { ...sel.entree.condition, groupe })
}

const groupeOuvert = ref(false)
function resumeGroupeRang(): string {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind !== 'rang') return ''
  const condition = sel.entree.condition as ConditionRang
  const texte = verbaliserFiltre(condition.groupe, { discovery: props.discovery, reference: props.reference })
  const candidats = props.reference.filter((t) => t.type === condition.niveauMesure)
  const { arbre } = resoudreFiltre(condition.groupe)
  const passants = filtrerTerritoiresParFiltre(candidats, arbre, { reference: props.reference, cohorts: ctxFiltre.value.cohorts, discovery: props.discovery, territoireFocal: props.territoire ?? undefined })
  const compte = passants.length + ' / ' + candidats.length
  return (texte || REGLE_AUCUNE_CONDITION_TEXT) + ' (' + compte + ')'
}

function basculerNiveau(lettre: string, niveau: string): void {
  const condition = brouillon.value.conditions[lettre]!.condition
  if (condition.kind !== 'niveau') return
  const arbre = TYPES_TERRITOIRE as unknown as string[]
  const suivants = condition.niveaux.includes(niveau as never)
    ? condition.niveaux.filter((n) => n !== niveau)
    : [...condition.niveaux, ...(arbre.includes(niveau) ? [niveau as never] : [])]
  // Ordre territorial stable, jamais l'ordre de clic.
  const ordonnes = arbre.flatMap((n) => (suivants.includes(n as never) ? [n as never] : []))
  remplacerCondition(lettre, { kind: 'niveau', niveaux: ordonnes })
}

function basculerCategorie(cle: string, coche: boolean): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind !== 'attribut') return
  const valeurs = coche
    ? [...sel.entree.condition.valeurs, cle]
    : sel.entree.condition.valeurs.filter((v) => v !== cle)
  remplacerCondition(sel.lettre, { ...sel.entree.condition, valeurs })
}

/** L'étendue observée de la Cellule de la Condition Valeur choisie, sur son niveau mesuré. */
const etendueSelection = computed<EtendueComplete | null>(() => {
  const condition = selectionnee.value?.entree.condition
  if (!condition || condition.kind !== 'valeur') return null
  const cohort = props.cohorts.find((c) => c.key === cleIndexCohorte(condition.cellule, condition.niveauMesure))
  const valeurs = (cohort?.values ?? [])
    .filter((ligne) => ligne.type === condition.niveauMesure && ligne.value !== null && Number.isFinite(ligne.value))
    .map((ligne) => ligne.value as number)
    .sort((a, b) => a - b)
  if (!valeurs.length) return null
  return {
    minimum: valeurs[0]!,
    maximum: valeurs[valeurs.length - 1]!,
    mediane: valeurs[Math.floor(valeurs.length / 2)]!,
    nombre: valeurs.length,
  }
})
const cohortesPresente = computed(() => {
  const condition = selectionnee.value?.entree.condition
  if (!condition) return false
  const lues = cellulesLuesCondition(condition)
  if (!lues.length) return false
  return lues.every((l) => props.cohorts.some((c) => c.key === cleIndexCohorte(l.cell, l.level)))
})

/**
 * Les lectures du brouillon (revue round 9) : une Condition Valeur du panneau
 * — fraîche, ou dont le niveau mesuré vient de changer — lit sa Cellule à son
 * niveau mesuré par le plan partagé de la vue (`demanderLectures` : même
 * planificateur, même acquisition, cohortes fusionnées au contexte), une
 * seule fois tant qu'elle est en vol ou déjà acquise. Sans ce chemin, une
 * Valeur fraîche n'aurait aucune étendue à régler. En vol, le détail montre
 * le « lecture en cours » du Filtre ; la cohorte arrivée fait apparaître
 * étendue, glissières et champs.
 */
const lecturesBrouillonEnCours = ref<string[]>([])
const lecturesBrouillonDemandees = new Set<string>()
watch(
  () => cellulesLuesConditions(brouillon.value.conditions),
  (lectures) => {
    if (!props.demanderLectures) return
    const demande = lectures.filter((lecture) => {
      const cle = cleIndexCohorte(lecture.cell, lecture.level)
      return !lecturesBrouillonDemandees.has(cle)
        && !props.cohorts.some((c) => c.key === cle)
    })
    if (!demande.length) return
    const cles = demande.map((lecture) => cleIndexCohorte(lecture.cell, lecture.level))
    for (const cle of cles) lecturesBrouillonDemandees.add(cle)
    lecturesBrouillonEnCours.value = [...lecturesBrouillonEnCours.value, ...cles]
    Promise.resolve(props.demanderLectures(demande))
      .catch(() => undefined)
      .finally(() => {
        for (const cle of cles) lecturesBrouillonDemandees.delete(cle)
        lecturesBrouillonEnCours.value = lecturesBrouillonEnCours.value.filter((cle) => !cles.includes(cle))
      })
  },
  { deep: true },
)
const lectureBrouillonSelectionEnCours = computed(() => {
  const condition = selectionnee.value?.entree.condition
  if (!condition) return false
  const lues = cellulesLuesCondition(condition)
  if (!lues.length) return false
  return lues.some((l) => lecturesBrouillonEnCours.value.includes(cleIndexCohorte(l.cell, l.level)))
})
/** L'état numérique du détail : lecture de brouillon en vol, en échec, ou prête — jamais l'état de la Page. */
const etatDetailNumerique = computed<'pret' | 'chargement' | 'aucune-valeur' | 'erreur'>(() => {
  if (lectureBrouillonSelectionEnCours.value || (props.chargement && !cohortesPresente.value)) return 'chargement'
  if (props.erreurLecture && !cohortesPresente.value) return 'erreur'
  return etendueSelection.value ? 'pret' : 'aucune-valeur'
})
const bornesSelection = computed(() => {
  const condition = selectionnee.value?.entree.condition
  if (!condition || condition.kind !== 'valeur') return null
  const etendue = etendueSelection.value
  // La Valeur elle-même est l'état d'édition partagé (`{ condition, libre? }`).
  return bornesDepuisCondition(condition, etendue ? { minimum: etendue.minimum, maximum: etendue.maximum } : null)
})
function appliquerBornes(minimum: number, maximum: number): void {
  const sel = selectionnee.value
  const etendue = etendueSelection.value
  if (!sel || sel.entree.condition.kind !== 'valeur' || !etendue) return
  // Conversion partagée (`conditions/bornes.ts`), comme le Filtre : une
  // poignée au bout de l'étendue ne pose pas de borne de ce côté-là. Les deux
  // aux extrémités rendent l'état libre partagé (brouillon) : la carte dit
  // « Choisissez un seuil » et le validateur garde « Appliquer » désactivé.
  const seuil = conditionDepuisBornes(minimum, maximum, { minimum: etendue.minimum, maximum: etendue.maximum })
  const nouvelle = {
    ...sel.entree.condition,
    // La conversion ne produit jamais « dans » : le seuil est un seuil de Valeur.
    condition: seuil.condition as (typeof sel.entree.condition)['condition'],
  }
  if (seuil.libre) nouvelle.libre = true
  else delete nouvelle.libre
  remplacerCondition(sel.lettre, nouvelle)
}

/* ------------------------------------------------------------ expression */

const erreurs = computed<string[]>(() => {
  const liste: string[] = []
  if (!lettres.value.length) liste.push(REGLE_AUCUNE_CONDITION_TEXT)
  for (const lettre of lettres.value) {
    liste.push(...validerCondition(brouillon.value.conditions[lettre]!.condition))
  }
  if (!brouillon.value.auto && lettres.value.length) {
    const { erreur } = resoudreRegle(brouillon.value)
    if (erreur) liste.push(erreur.message)
  }
  return liste
})
const erreurExpression = computed(() => {
  if (brouillon.value.auto || !lettres.value.length) return null
  return resoudreRegle(brouillon.value).erreur
})
const lettresInutilisees = computed(() => lettresInutiliseesRegle(brouillon.value))
const texteExpression = computed(() =>
  brouillon.value.auto ? expressionAutomatiqueRegle(brouillon.value.conditions) : brouillon.value.expression)

function fixerExpression(texte: string): void {
  brouillon.value = { ...brouillon.value, expression: texte, auto: false }
}
function appliquer(): void {
  if (erreurs.value.length) return
  const conditions = cloner(brouillon.value).conditions
  const regle: RegleSpecData = {
    conditions,
    expression: brouillon.value.auto
      ? expressionAutomatiqueRegle(conditions)
      : (brouillon.value.expression ?? '').trim(),
    auto: brouillon.value.auto,
  }
  emit('appliquer', regle)
  fermer()
}
function retirerRegle(): void {
  emit('appliquer', undefined)
  fermer()
}
</script>

<template>
  <span class="regle-panneau">
    <button
      type="button"
      class="regle-panneau__ouvrir"
      data-conditions-page-ouvrir
      @click="ouvrir"
    >{{ REGLE_CONDITIONS_PAGE_LABEL }}</button>

    <CahierDialog
      v-if="ouvert"
      class="regle-panneau__dialogue"
      :open="ouvert"
      :title="REGLE_CONDITIONS_PAGE_TITRE_LABEL"
      labelled-by="regle-panneau-titre"
      @close="fermer"
    >
      <div class="regle-panneau__corps">
        <p class="regle-panneau__aide">{{ REGLE_PANNEAU_AIDE_TEXT }}</p>

        <div class="regle-panneau__colonnes">
          <CartesConditions
            :entrees="entreesCartes"
            :selectionnee="lettreSelectionnee"
            :label="FIGURE_FILTRE_CONDITIONS_LABEL"
            :vide-texte="REGLE_AUCUNE_CONDITION_TEXT"
            :ajouter-label="FIGURE_FILTRE_AJOUTER_CONDITION_LABEL"
            :retirer-label="REGLE_CONDITION_RETIRER_LABEL"
            :choisir-variable-label="FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL"
            @selectionner="(lettre) => (lettreSelectionnee = lettre)"
            @choisir-variable="ouvrirPourLettre"
            @retirer="retirerCondition"
            @ajouter="selecteurOuvert = { mode: 'ajout' }"
          />

          <section v-if="selectionnee || selecteurOuvert" class="regle-panneau__droite" data-regle-detail>
            <DetailCondition
              v-if="selectionnee && !selecteurOuvert"
              :lettre="selectionnee.lettre"
              :titre-ligne="ligneCondition(selectionnee.lettre).ligne"
              :mode-detail="modeDetail"
              :niveau="selectionnee.entree.condition.kind === 'niveau' ? undefined : selectionnee.entree.condition.niveauMesure"
              :niveaux-options="niveauxOptions(selectionnee.entree.condition)"
              :libelles-niveaux="REGLE_NIVEAU_MESURE_ARTICULE"
              :attribut-key="selectionnee.entree.condition.kind === 'attribut' ? selectionnee.entree.condition.attribut : null"
              :reference="reference"
              :valeurs="selectionnee.entree.condition.kind === 'attribut' ? selectionnee.entree.condition.valeurs : []"
              :territoire-focal="territoire"
              :etat-numerique="etatDetailNumerique"
              :etendue-complete="etendueSelection"
              :bornes="bornesSelection"
              @niveau-change="surNiveau"
              @basculer-categorie="basculerCategorie"
              @commit-bornes="appliquerBornes"
            >
              <template #extra>
                <label class="regle-panneau__nom">
                  <span>{{ REGLE_CONDITION_NOM_LABEL }}</span>
                  <input
                    type="text"
                    class="regle-panneau__nom-input"
                    :value="selectionnee.entree.nom ?? ''"
                    @input="fixerNom(selectionnee.lettre, ($event.target as HTMLInputElement).value)"
                  />
                </label>
              </template>
              <template v-if="selectionnee.entree.condition.kind === 'niveau'" #personnalise>
                <div class="regle-panneau__cases" role="group">
                  <label
                    v-for="niveau in TYPES_TERRITOIRE"
                    :key="niveau"
                    class="regle-panneau__case"
                  >
                    <input
                      type="checkbox"
                      :checked="(selectionnee.entree.condition as { niveaux: string[] }).niveaux.includes(niveau)"
                      @change="basculerNiveau(selectionnee.lettre, niveau)"
                    />
                    {{ NIVEAU_SINGULIER_LABELS[niveau] }}
                  </label>
                </div>
              </template>
              <template v-else-if="selectionnee.entree.condition.kind === 'rang'" #personnalise>
                <div class="regle-panneau__rang">
                  <label class="regle-panneau__nom">
                    <span>{{ REGLE_NIVEAU_MESURE_LABEL }}</span>
                    <select class="regle-panneau__nom-input" :value="(selectionnee.entree.condition as ConditionRang).niveauMesure" @change="surNiveau(($event.target as HTMLSelectElement).value as FigureLevel)">
                      <option v-for="n in niveauxOptions(selectionnee.entree.condition)" :key="n" :value="n">{{ REGLE_NIVEAU_MESURE_ARTICULE[n] }}</option>
                    </select>
                  </label>
                  <label class="regle-panneau__nom">
                    <span>{{ REGLE_RANG_COMPARAISON_LABEL }}</span>
                    <select class="regle-panneau__nom-input" :value="(selectionnee.entree.condition as ConditionRang).comparaison.kind" @change="surComparaisonRang({ kind: ($event.target as HTMLSelectElement).value as ConditionComparaisonRang['kind'] })">
                      <option value="top-pourcent">{{ REGLE_RANG_TOP_POURCENT_LABEL }}</option>
                      <option value="bottom-pourcent">{{ REGLE_RANG_BOTTOM_POURCENT_LABEL }}</option>
                      <option value="rang-max">{{ REGLE_RANG_MAX_LABEL }}</option>
                      <option value="rang-min">{{ REGLE_RANG_MIN_LABEL }}</option>
                    </select>
                  </label>
                  <label class="regle-panneau__nom">
                    <span>{{ ((selectionnee.entree.condition as ConditionRang).comparaison.kind === 'top-pourcent' || (selectionnee.entree.condition as ConditionRang).comparaison.kind === 'bottom-pourcent') ? REGLE_RANG_POURCENTAGE_LABEL : REGLE_RANG_VALEUR_LABEL }}</span>
                    <input class="regle-panneau__nom-input" type="number" min="1" :step="1" :max="((selectionnee.entree.condition as ConditionRang).comparaison.kind === 'top-pourcent' || (selectionnee.entree.condition as ConditionRang).comparaison.kind === 'bottom-pourcent') ? 100 : undefined" :value="((selectionnee.entree.condition as ConditionRang).comparaison.kind === 'top-pourcent' || (selectionnee.entree.condition as ConditionRang).comparaison.kind === 'bottom-pourcent') ? (selectionnee.entree.condition as any).comparaison.pourcentage : (selectionnee.entree.condition as any).comparaison.rang" @input="((selectionnee.entree.condition as ConditionRang).comparaison.kind === 'top-pourcent' || (selectionnee.entree.condition as ConditionRang).comparaison.kind === 'bottom-pourcent') ? surComparaisonRang({ pourcentage: Number(($event.target as HTMLInputElement).value) }) : surComparaisonRang({ rang: Number(($event.target as HTMLInputElement).value) })" />
                  </label>
                  <p v-if="lectureBrouillonSelectionEnCours" class="regle-panneau__aide">{{ FIGURE_FILTRE_LECTURE_EN_COURS_TEXT }}</p>
                  <div class="regle-panneau__rang-groupe">
                    <p class="regle-panneau__nom"><span>{{ REGLE_RANG_GROUPE_LABEL }}</span></p>
                    <p class="regle-panneau__aide">{{ resumeGroupeRang() }}</p>
                    <button type="button" class="regle-panneau__ouvrir" data-rang-modifier-groupe @click="groupeOuvert = true">{{ REGLE_RANG_MODIFIER_GROUPE_LABEL }}</button>
                  </div>
                  <CahierDialog
                    v-if="groupeOuvert"
                    class="regle-panneau__dialogue"
                    :open="groupeOuvert"
                    :title="REGLE_RANG_GROUPE_DIALOGUE_LABEL"
                    labelled-by="regle-rang-groupe-titre"
                    @close="groupeOuvert = false"
                  >
                    <div class="regle-panneau__corps">
                      <FiltreEditor
                        :model-value="(selectionnee.entree.condition as ConditionRang).groupe"
                        :niveau-lignes="(selectionnee.entree.condition as ConditionRang).niveauMesure"
                        mode="nuage"
                        :discovery="discovery"
                        :reference="reference"
                        :cohorts="cohorts"
                        :territoire="territoire"
                        @update:model-value="surGroupeRang"
                      />
                    </div>
                  </CahierDialog>
                </div>
              </template>
            </DetailCondition>

            <SelecteurVariableCondition
              v-if="selecteurOuvert"
              :discovery="discovery"
              :reference="reference"
              :kinds-supplementaires="kindsSupplementaires"
              @choisir-reference="onChoisirReference"
              @choisir-cellule="onChoisirCellule"
              @choisir-kind="onChoisirKind"
            />
          </section>
        </div>

        <div class="regle-panneau__expression">
          <ChampExpression
            :label="FIGURE_FILTRE_EXPRESSION_LABEL"
            :texte="texteExpression"
            :erreur="erreurExpression"
            :aide-operateurs="FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS"
            :aide-exemples="FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES"
            :maxlength="FIGURE_FILTRE_EXPRESSION_MAX_LENGTH"
            @update:texte="fixerExpression"
          >
            <template #apres>
              <p v-if="lettresInutilisees.length" class="regle-panneau__inutilisee" role="status">
                {{ regleConditionInutiliseeLabel(lettresInutilisees) }}
              </p>
            </template>
          </ChampExpression>
        </div>

        <section v-if="erreurs.length" :id="erreursId" class="regle-panneau__erreurs" :aria-labelledby="erreursTitreId">
          <h3 :id="erreursTitreId" class="regle-panneau__sous-titre">{{ REGLE_ERREURS_TITRE_LABEL }}</h3>
          <ul>
            <li v-for="(erreur, indexErreur) in erreurs" :key="indexErreur">{{ erreur }}</li>
          </ul>
        </section>

        <div class="regle-panneau__actions">
          <button v-if="props.regle" type="button" class="regle-panneau__retirer-regle" @click="retirerRegle">
            {{ REGLE_RETIRER_LABEL }}
          </button>
          <button type="button" class="regle-panneau__annuler" @click="fermer">{{ ANNULER_LABEL }}</button>
          <button
            type="button"
            class="regle-panneau__appliquer"
            data-conditions-page-appliquer
            :disabled="erreurs.length > 0"
            :aria-describedby="erreurs.length ? erreursId : undefined"
            @click="appliquer"
          >{{ REGLE_APPLIQUER_LABEL }}</button>
        </div>
      </div>
    </CahierDialog>
  </span>
</template>

<style scoped>
.regle-panneau { display: inline-flex; min-width: 0; }
.regle-panneau__ouvrir {
  padding: 6px 10px;
  border: 1px solid var(--editorial-page-border-color, #ddd);
  border-radius: 0;
  background: var(--editorial-paper-deep, #e6e1d7);
  color: var(--editorial-ink, var(--ink, #1b1b1b));
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.regle-panneau__ouvrir:hover,
.regle-panneau__ouvrir:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
.regle-panneau__dialogue { max-width: min(1020px, 96vw); width: min(1020px, 96vw); }
.regle-panneau__dialogue :deep(.cahier-dialog__content) { max-height: calc(100dvh - 48px); overflow-y: auto; }
.regle-panneau__corps { display: grid; gap: var(--space-4, 16px); min-width: 0; }
.regle-panneau__aide { margin: 0; color: var(--editorial-muted, var(--muted, #666)); font-size: 13px; }
.regle-panneau__colonnes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-4); min-width: 0; max-width: 100%; align-items: start; }
.regle-panneau__colonnes > * { min-width: 0; }
.regle-panneau__droite { display: grid; gap: var(--space-3); min-width: 0; }
.regle-panneau__nom { display: grid; gap: 2px; font: var(--type-figure-label); color: var(--text-secondary); min-width: 0; }
.regle-panneau__nom-input { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; min-height: 2.2rem; padding: 0.4rem 0.55rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 30%, transparent); background: transparent; color: inherit; font: 400 0.95rem/1.35 var(--font-body); }
.regle-panneau__cases { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.regle-panneau__case { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.regle-panneau__expression { display: grid; gap: 6px; border-top: 1px solid var(--red-soft); padding-top: var(--space-2); }
.regle-panneau__inutilisee { margin: 0; font: var(--type-figure-legend); color: var(--text-secondary); }
.regle-panneau__erreurs { display: grid; gap: 8px; }
.regle-panneau__erreurs ul { margin: 0; padding-inline-start: 18px; font-size: 13px; }
.regle-panneau__sous-titre { margin: 0; font-size: 14px; }
.regle-panneau__actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.regle-panneau__annuler,
.regle-panneau__appliquer,
.regle-panneau__retirer-regle {
  padding: 6px 10px;
  border: 1px solid var(--editorial-page-border-color, #ddd);
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.regle-panneau__appliquer { background: var(--editorial-paper-deep, #e6e1d7); }
.regle-panneau__appliquer:disabled { opacity: .5; cursor: not-allowed; }
.regle-panneau__retirer-regle { margin-inline-end: auto; color: var(--red, #b3261e); }
@media (max-width: 760px) {
  .regle-panneau__colonnes { grid-template-columns: 1fr; }
  .regle-panneau__ouvrir { min-height: 44px; }
}
</style>
