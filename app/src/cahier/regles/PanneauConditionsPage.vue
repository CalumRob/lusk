<script setup lang="ts">
/**
 * L’éditeur de Règle « S’applique si… » (#1655, ADR-0060 décisions 2–4 ;
 * panneau « Conditions de la Page… » de #1631 reconstruit sur l’éditeur
 * partagé — amendement ADR-0059 du 2026-12-28) : UN éditeur pour les deux
 * portées, ouvert par l’étiquette « S’applique si : … » — près du titre de
 * la Page (`portee: 'page'`), dans l’en-tête du Modèle (`portee: 'modele'`) ;
 * seule la portée change le libellé d’entrée, l’aide et le retrait. Il ne
 * possède que ce qui est propre à la Règle — les kinds du registre (Niveau
 * offert dans le sélecteur partagé, défauts du registre), la valeur de
 * chaque Condition pour le territoire courant sur sa carte, la mesure sur
 * le territoire ou un ancêtre, le nom optionnel, le signalement des lettres
 * inutilisées et l’exclusion des Conditions relatives au territoire — et
 * rend les composants PARTAGÉS avec le Filtre de population
 * (`cahier/conditions/` : cartes lettrées, sélecteur de variable, détail,
 * expression). Le registre des Conditions reste la source des kinds ; les
 * composants partagés ne connaissent aucun kind.
 *
 * Serveur de développement seulement : chargé par
 * `chargerComposantConditionsPage.ts` derrière `import.meta.env.DEV`.
 * Brouillon local : rien n'est émis avant l'application, donc une expression
 * à moitié tapée ne peut jamais écrire un fichier refusé par le validateur
 * fermé. L’action vit sur l’étiquette et dans le dialogue ; rien n’est
 * dessiné sur le contenu de la Page.
 */
import { computed, nextTick, ref, useId, watch } from 'vue'

import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'

import type { AdmittedCohort } from '@/atelier/types'
import type { CelluleRefRead } from '@/cellules'
import {
  basculerModeJugeCondition, bornesDepuisCondition, conditionDepuisBornes, etatLibre,
  type ModeJugeCondition,
} from '../conditions/bornes'
import { coordonneesManquantes } from '../conditions/celluleIncomplet'
import CartesConditions, { type CarteCondition } from '../conditions/CartesConditions.vue'
import EditeurRang from '../conditions/EditeurRang.vue'
import { niveauxPublies } from '../conditions/niveauxPublies'
import ChampExpression from '../conditions/ChampExpression.vue'
import DetailCondition, { type EtendueComplete, type ModeDetailCondition } from '../conditions/DetailCondition.vue'
import SelecteurTerritoiresCondition from '../conditions/SelecteurTerritoiresCondition.vue'
import SelecteurVariableCondition, { type KindSupplementaire } from '../conditions/SelecteurVariableCondition.vue'
import {
  ANNULER_LABEL,
  FIGURE_FILTRE_CHOISIR_VARIABLE_LABEL,
  FIGURE_FILTRE_CONDITIONS_LABEL, FIGURE_FILTRE_EXPRESSION_AIDE_EXEMPLES, FIGURE_FILTRE_EXPRESSION_AIDE_OPERATEURS,
  FIGURE_FILTRE_EXPRESSION_LABEL, FIGURE_FILTRE_EXPRESSION_MAX_LENGTH,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL, figureFiltreCelluleIncompletText,
  NIVEAU_SINGULIER_LABELS,
  REGLE_NIVEAU_MESURE_ARTICULE, REGLE_RANG_INCOMPLET_LABEL, REGLE_VALEUR_LIBRE_LABEL,
  REGLE_APPLIQUER_LABEL,
  REGLE_AUCUNE_CONDITION_TEXT,
  REGLE_CONDITION_NOM_LABEL, REGLE_CONDITION_TERRITOIRE_LABEL,
  conditionEncoreUtiliseeLabel,
  REGLE_CONDITION_RETIRER_LABEL,
  REGLE_CONDITION_RELATIVE_EXCLUE_TEXT,
  REGLE_ERREURS_TITRE_LABEL,
  REGLE_INCONNU_LABEL,
  REGLE_MODELE_RETIRER_LABEL,
  REGLE_MODELE_UTILISATION_LABEL,
  REGLE_NON_LABEL,
  REGLE_NOUVELLE_CONDITION_LABEL,
  REGLE_OUI_LABEL,
  REGLE_PAGE_UTILISATION_LABEL,
  REGLE_BRANCHE_RETIRER_LABEL, REGLE_BRANCHE_UTILISATION_LABEL, REGLE_PANNEAU_AIDE_BRANCHE_TEXT,
  REGLE_PANNEAU_AIDE_MODELE_TEXT,
  REGLE_PANNEAU_AIDE_TEXT,
  REGLE_PANNEAU_TITRE_LABEL,
  REGLE_RETIRER_LABEL,
  REGLE_SANS_TERRITOIRE_LABEL,
  regleAppliqueSiLabel,
  regleConditionInutiliseeLabel,
} from '../content'
import { cleIndexCohorte } from '../figure/core/cohortes'
import type { FigureDiscoveryResource } from '../figure/discovery'
import { VALEUR_RELATIVE_TERRITOIRE, attributReference, categoriesReference } from '../figure/referencesCouleur'
import { FIGURE_LEVELS, type FigureLevel } from '../figure/types'
import { evaluerConditions, resoudreRegle } from './evaluer'
import {
  ajouterCondition, clonerListeConditions, conditionsIncompletes, lettresDeLaListe, premiereConditionIncomplete,
  LISTE_CONDITIONS_VIDE, modifierConditionDuCahier, retirerCondition as retirerDeLaListe,
  type ListeConditionsCahier, type UtilisationCondition,
} from '../conditions/listeCahier'
import { lettresReferenceesExpression } from '../figure/core/filtreNotions'
import {
  cellulesLuesConditions, conditionRelativeAuTerritoire, descripteurCondition, kindsOffertsDansSelecteur,
  rangAvecNiveau, validerCondition, valeurLueCondition, verbaliserCondition,
} from './registreConditions'
import { contexteEvaluationRegles, lettresInutiliseesRegle, verbaliserRegle } from './visibilitePage'
import type { ApplicationReglePage, ConditionRegleStockee, TerritoireChoisi } from './types'

const props = withDefaults(defineProps<{
  /** La portée de la Règle éditée (#1655, #1657) : Page (défaut), Modèle ou Branche d'un Choix — libellés d’entrée, d’aide et de retrait seulement. */
  portee?: 'page' | 'modele' | 'branche'
  /** Le texte du déclencheur quand l'appelant le compose (l'onglet d'une Branche, #1657) ; absent = l'étiquette « S'applique si… » de la portée. */
  etiquetteOuvrir?: string
  regle?: string | null
  /** La liste des Conditions du Cahier (#1654) : le panneau l'édite en brouillon partagé. */
  conditionsDuCahier?: ListeConditionsCahier
  /** Les utilisations stockées de chaque lettre, pour refuser une suppression encore utilisée. */
  utilisations?: Readonly<Record<string, readonly UtilisationCondition[]>>
  /** La portée de la Règle de cette Page (`${pageId}:regle`) : son usage stocké est remplacé par le brouillon (#1654 revue). */
  clefRegle?: string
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
  /** Le seul réchauffement des métadonnées au montage du panneau (revue round 7). */
  assurerMetadonnees?: () => Promise<void> | void
  /** Nouvel essai des métadonnées en échec, depuis le sélecteur (« Réessayer »). */
  reessayerMetadonnees?: () => void
  metadonneesEnChargement?: boolean
  erreurReference?: string | null
  erreurCatalogue?: string | null
}>(), { portee: 'page', regle: null, conditionsDuCahier: () => LISTE_CONDITIONS_VIDE, utilisations: () => ({}), territoire: null, reference: () => [], cohorts: () => [], discovery: () => [], chargement: false, erreurLecture: null, metadonneesEnChargement: false, erreurReference: null, erreurCatalogue: null })

const estModele = computed(() => props.portee === 'modele')
const estBranche = computed(() => props.portee === 'branche')
/** L’étiquette du déclencheur (#1655) : « S’applique si : <Règle verbalisée> », ou l’invitation sans Règle. */
const etiquetteRegle = computed(() => regleAppliqueSiLabel(
  props.regle ? verbaliserRegle(props.regle, props.conditionsDuCahier, ctxVerbalisation.value) || null : null,
))
const aideTexte = computed(() => (estBranche.value ? REGLE_PANNEAU_AIDE_BRANCHE_TEXT : estModele.value ? REGLE_PANNEAU_AIDE_MODELE_TEXT : REGLE_PANNEAU_AIDE_TEXT))
const retirerLabel = computed(() => (estBranche.value ? REGLE_BRANCHE_RETIRER_LABEL : estModele.value ? REGLE_MODELE_RETIRER_LABEL : REGLE_RETIRER_LABEL))
const utilisationLabel = computed(() => (estBranche.value ? REGLE_BRANCHE_UTILISATION_LABEL : estModele.value ? REGLE_MODELE_UTILISATION_LABEL : REGLE_PAGE_UTILISATION_LABEL))

const emit = defineEmits<{ appliquer: [application: ApplicationReglePage] }>()

/** Ids propres à cette instance du panneau (le bouton « Appliquer » décrit par le bloc d'erreurs). */
const erreursId = `regle-erreurs-${useId()}`
const erreursTitreId = `regle-erreurs-titre-${useId()}`

const ouvert = ref(false)
const brouillonListe = ref<ListeConditionsCahier>(clonerListeConditions(LISTE_CONDITIONS_VIDE))
const brouillonExpression = ref('')
const refusSuppression = ref<string | null>(null)
const lettreSelectionnee = ref<string | null>(null)
const selecteurOuvert = ref<null | { mode: 'ajout' } | { mode: 'remplacement'; lettre: string }>(null)

function ouvrir(): void {
  // Ouvrir l’éditeur réchauffe les métadonnées par LE seul seam partagé avec
  // les ouvreurs de figure (revue round 7) : sans référence/catalogue lancés,
  // le sélecteur ne montre que les kinds sans variable publiée — jamais les
  // Attributs ni les Cellules.
  void props.assurerMetadonnees?.()
  brouillonListe.value = clonerListeConditions(props.conditionsDuCahier)
  brouillonExpression.value = props.regle ?? ''
  refusSuppression.value = null
  selecteurOuvert.value = null
  lettreSelectionnee.value = lettresDeLaListe(brouillonListe.value)[0] ?? null
  ouvert.value = true
}
function fermer(): void { ouvert.value = false }

const lettres = computed(() => lettresDeLaListe(brouillonListe.value))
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
const ctxVerbalisation = computed(() => ({
  discovery: props.discovery, reference: props.reference,
}))

const selectionnee = computed(() => {
  const lettre = lettreSelectionnee.value
  if (!lettre) return null
  const entree = brouillonListe.value.entrees[lettre]
  return entree ? { lettre, entree } : null
})

/* ------------------------------------------------------------ cartes */

const valeursLettres = computed<Record<string, 'oui' | 'non' | 'inconnu'>>(() => {
  if (!props.territoire) return {}
  return evaluerConditions(brouillonListe.value.entrees, props.territoire, ctxFiltre.value, brouillonListe.value)
})

/** Les Conditions incomplètes du brouillon (borne manquante ou Rang sans champ, #1656) : une seule loi. */
const incompletesBrouillon = computed(() => conditionsIncompletes(brouillonListe.value))

function libelleValeur(lettre: string): string {
  // Valeur libre (brouillon, aucun seuil posé) : pas encore un test — la carte
  // le dit, et le validateur garde « Appliquer » désactivé tant qu'elle dure.
  // Même loi pour un Rang incomplet (#1656) : sa carte dit « Rang incomplet ».
  const condition = brouillonListe.value.entrees[lettre]!.condition
  if (condition.kind === 'valeur' && condition.libre) return REGLE_VALEUR_LIBRE_LABEL
  if (condition.kind === 'rang' && incompletesBrouillon.value.some((i) => i.lettre === lettre)) return REGLE_RANG_INCOMPLET_LABEL
  if (!props.territoire) return REGLE_SANS_TERRITOIRE_LABEL
  const valeur = valeursLettres.value[lettre] ?? 'inconnu'
  const libelle = valeur === 'oui' ? REGLE_OUI_LABEL : valeur === 'non' ? REGLE_NON_LABEL : REGLE_INCONNU_LABEL
  // La phrase du kind, jamais un niveau mesuré inventé (revue round 2) :
  // Niveau n’a pas de « mesurée sur » — sa ligne du registre (« Région »)
  // porte déjà le sens, le verdict suffit en queue de puce ; Territoire
  // non plus (#1665 : identité propre, aucun niveau mesuré). Attribut,
  // Valeur et Rang gardent la phrase articulaire (« Non sur son EPCI ·
  // <valeur lue> »), par le même suffixe que `ligneCondition` ; la lecture
  // du Rang (« rang n sur m ») exige la liste (`liste` requise, #1656).
  if (condition.kind === 'niveau' || condition.kind === 'territoire') return libelle
  const lue = valeurLueCondition(condition, props.territoire, ctxFiltre.value, brouillonListe.value)
  const mesure = REGLE_NIVEAU_MESURE_ARTICULE[condition.niveauMesure]
  return lue ? `${libelle} sur ${mesure} · ${lue}` : `${libelle} sur ${mesure}`
}

/** La ligne d'une Condition de Règle, dans le même vocabulaire que le Filtre. */
function ligneCondition(lettre: string): { ligne: string; nom: string } {
  const condition = brouillonListe.value.entrees[lettre]!.condition
  const nomCondition = brouillonListe.value.entrees[lettre]!.nom?.trim()
  const baseBrute = verbaliserCondition(condition, ctxVerbalisation.value)
  const base = nomCondition ? `${nomCondition} — ${baseBrute}` : baseBrute
  if (condition.kind === 'niveau') return { ligne: base, nom: base }
  if (condition.kind === 'territoire') return { ligne: base, nom: REGLE_CONDITION_TERRITOIRE_LABEL }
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
  // La verbalisation d'un Rang nomme déjà son niveau mesuré : ne pas l'ajouter deux fois.
  if (condition.kind === 'rang') return { ligne: base, nom }
  return { ligne: `${base}${suffixe}`, nom }
}

const entreesCartes = computed<CarteCondition[]>(() => lettres.value.map((lettre) => ({
  lettre,
  ...ligneCondition(lettre),
  valeurTexte: libelleValeur(lettre),
})))

/* ------------------------------------------------------------ mutations */

function remplacerCondition(lettre: string, condition: ConditionRegleStockee): void {
  brouillonListe.value = modifierConditionDuCahier(brouillonListe.value, lettre, { condition })
}
/** Le Rang édité dans le détail personnalisé (#1656) : sa lettre est celle de la sélection. */
function surConditionRang(nouvelle: ConditionRegleStockee): void {
  const sel = selectionnee.value
  if (sel) remplacerCondition(sel.lettre, nouvelle)
}

/** Le jugement courant de la sélection (décision UX #1656) : Valeur, Rang, ou aucun choix. */
const modeJugeSelection = computed<ModeJugeCondition | null>(() => {
  const kind = selectionnee.value?.entree.condition.kind
  return kind === 'valeur' ? 'valeur' : kind === 'rang' ? 'rang' : null
})
/** Bascule Valeur ↔ Rang : indicateur conservé, reste réinitialisé, même lettre (un pas). */
function surBasculerModeJuge(mode: ModeJugeCondition): void {
  const sel = selectionnee.value
  if (!sel) return
  const convertie = basculerModeJugeCondition(sel.entree.condition, mode)
  if (convertie) remplacerCondition(sel.lettre, convertie)
}
function fixerNom(lettre: string, nom: string): void {
  brouillonListe.value = modifierConditionDuCahier(brouillonListe.value, lettre, { nom: nom.trim() || null })
}
function retirerCondition(lettre: string): void {
  const usages: string[] = []
  if (lettresReferenceesExpression(brouillonExpression.value).includes(lettre)) usages.push(utilisationLabel.value)
  // Le « Parmi » territorial ne cite plus de lettres (revue round 11) : seul
  // l'usage par une expression compte ici.
  for (const usage of props.utilisations[lettre] ?? []) {
    if (usage.clef === props.clefRegle) continue
    if (!usages.includes(usage.libelle)) usages.push(usage.libelle)
  }
  if (usages.length) {
    refusSuppression.value = conditionEncoreUtiliseeLabel(lettre, usages)
    return
  }
  refusSuppression.value = null
  brouillonListe.value = retirerDeLaListe(brouillonListe.value, lettre)
  if (lettreSelectionnee.value === lettre) lettreSelectionnee.value = null
}
function revenirAuDetail(): void {
  void nextTick(() => {
    document.querySelector('[data-regle-detail]')?.scrollIntoView?.({ block: 'start', behavior: 'auto' })
  })
}
/**
 * Communique la condition choisie dans le sélecteur partagé : en ajout elle
 * rejoint la liste du Cahier sous une nouvelle lettre permanente ; en
 * remplacement elle modifie l'entrée choisie (nom conservé).
 */
function commettreCondition(condition: ConditionRegleStockee): void {
  const cible = selecteurOuvert.value
  if (!cible) return
  let lettre: string
  if (cible.mode === 'remplacement') {
    lettre = cible.lettre
    brouillonListe.value = modifierConditionDuCahier(brouillonListe.value, lettre, { condition })
  } else {
    const ajout = ajouterCondition(brouillonListe.value, condition)
    brouillonListe.value = ajout.liste
    lettre = ajout.lettre
  }
  refusSuppression.value = null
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
  // Remplacement d'un Rang via la carte : l'indicateur change, le mode Rang
  // (Parmi + Comparaison) est conservé (#1656 décision UX).
  const cible = selecteurOuvert.value
  const existante = cible?.mode === 'remplacement'
    ? brouillonListe.value.entrees[cible.lettre]?.condition
    : undefined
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
/** L'échec des métadonnées pour le sélecteur : la référence d'abord (Attributs), puis le catalogue (Cellules). */
const metadonneesEnEchec = computed(() => props.erreurReference ?? props.erreurCatalogue)
function surReessayerMetadonnees(): void { props.reessayerMetadonnees?.() }

/** Les kinds sans variable publiée offerts dans le sélecteur partagé : l'unique filtre du registre (`kindsOffertsDansSelecteur`). */
const kindsSupplementaires = computed<KindSupplementaire[]>(() =>
  kindsOffertsDansSelecteur().map((descripteur) => ({ id: descripteur.kind, label: descripteur.libelleKind })))

/* ------------------------------------------------------------ détail */

const modeDetail = computed<ModeDetailCondition>(() => {
  const kind = selectionnee.value?.entree.condition.kind
  if (kind === 'attribut') return 'categories'
  if (kind === 'valeur') return 'numerique'
  return 'personnalise'
})

function niveauxOptions(condition: ConditionRegleStockee): FigureLevel[] {
  if (condition.kind === 'niveau' || condition.kind === 'territoire') return []
  let options: FigureLevel[]
  if (condition.kind === 'attribut') {
    const attribut = attributReference(condition.attribut)
    options = attribut
      ? attribut.niveaux.filter((n) => categoriesReference(attribut, props.reference, n).length > 0)
      : []
  } else {
    const ressource = resourceForCell(props.discovery, condition.cellule.resource)
    options = ressource ? niveauxPublies(ressource) : [...FIGURE_LEVELS]
  }
  return options.includes(condition.niveauMesure) ? options : [condition.niveauMesure, ...options]
}

function surNiveau(niveau: FigureLevel): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind === 'niveau' || sel.entree.condition.kind === 'territoire') return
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
  // Rang : les catégories inapplicables au nouveau niveau tombent (revue round 12).
  if (condition.kind === 'rang') {
    remplacerCondition(sel.lettre, rangAvecNiveau(condition, niveau))
    return
  }
  remplacerCondition(sel.lettre, { ...condition, niveauMesure: niveau })
}

function basculerNiveau(lettre: string, niveau: string): void {
  const condition = brouillonListe.value.entrees[lettre]!.condition
  if (condition.kind !== 'niveau') return
  const arbre = TYPES_TERRITOIRE as unknown as string[]
  const suivants = condition.niveaux.includes(niveau as never)
    ? condition.niveaux.filter((n) => n !== niveau)
    : [...condition.niveaux, ...(arbre.includes(niveau) ? [niveau as never] : [])]
  // Ordre territorial stable, jamais l'ordre de clic.
  const ordonnes = arbre.flatMap((n) => (suivants.includes(n as never) ? [n as never] : []))
  remplacerCondition(lettre, { kind: 'niveau', niveaux: ordonnes })
}

/** Le sélecteur de territoires (#1665) : coche un territoire choisi, décoche le retire. */
function basculerTerritoire(choisi: TerritoireChoisi, coche: boolean): void {
  const sel = selectionnee.value
  if (!sel || sel.entree.condition.kind !== 'territoire') return
  const present = sel.entree.condition.territoires.some(
    (t) => t.type === choisi.type && t.territoire === choisi.territoire,
  )
  const territoires = coche
    ? (present ? sel.entree.condition.territoires : [...sel.entree.condition.territoires, choisi])
    : sel.entree.condition.territoires.filter(
      (t) => !(t.type === choisi.type && t.territoire === choisi.territoire),
    )
  remplacerCondition(sel.lettre, { ...sel.entree.condition, territoires })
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
  if (!condition || condition.kind !== 'valeur') return false
  return props.cohorts.some((c) => c.key === cleIndexCohorte(condition.cellule, condition.niveauMesure))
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
  () => cellulesLuesConditions(brouillonListe.value.entrees, brouillonListe.value),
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
  if (!condition || condition.kind !== 'valeur') return false
  return lecturesBrouillonEnCours.value.includes(cleIndexCohorte(condition.cellule, condition.niveauMesure))
})
/** Coordonnées requises manquantes de la sélection (#1654 revue) : permanentes, jamais « pour l'instant ». */
const coordonneesIncompletes = computed(() => {
  const condition = selectionnee.value?.entree.condition
  return condition?.kind === 'valeur' ? coordonneesManquantes(condition.cellule, props.discovery) : []
})
const texteIncomplet = computed(() => (coordonneesIncompletes.value.length
  ? figureFiltreCelluleIncompletText(coordonneesIncompletes.value)
  : null))
/** L'état numérique du détail : lecture de brouillon en vol, en échec, ou prête — jamais l'état de la Page. */
const etatDetailNumerique = computed<'pret' | 'chargement' | 'aucune-valeur' | 'erreur' | 'incomplet'>(() => {
  if (lectureBrouillonSelectionEnCours.value) return 'chargement'
  if (coordonneesIncompletes.value.length) return 'incomplet'
  // L'échec de LA lecture de la sélection prime sur le chargement global du
  // brouillon (#1654) : le brouillon hérite de toute la liste du Cahier, donc
  // une Condition héritée encore en lecture ne doit pas masquer l'échec de la
  // Condition ajoutée — son propre état est lu ci-dessus.
  if (props.erreurLecture && !cohortesPresente.value) return 'erreur'
  if (props.chargement && !cohortesPresente.value) return 'chargement'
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
  // Première Condition incomplète (valeur sans borne, territoire sans
  // territoire choisi, ou Rang sans champ) : une seule phrase qui nomme les
  // lettres (même loi unique et même texte que le dialogue de figure, revues
  // #1675/#1656), au lieu du message générique du validateur pour ces lettres.
  const incomplete = premiereConditionIncomplete(brouillonListe.value)
  if (incomplete) liste.push(incomplete.raison)
  for (const lettre of lettres.value) {
    if (incomplete?.lettres.includes(lettre)) continue
    liste.push(...validerCondition(brouillonListe.value.entrees[lettre]!.condition, brouillonListe.value))
  }
  if (refusSuppression.value) liste.push(refusSuppression.value)
  if (brouillonExpression.value.trim()) {
    const { erreur } = resoudreRegle(brouillonExpression.value, brouillonListe.value)
    if (erreur) liste.push(erreur.message)
    // Une Condition relative au territoire n’est jamais proposée dans une
    // Règle (#1655, ADR-0060 décision 3) : citée par l’expression, elle la
    // bloque — le Filtre garde son entrée relative, la Règle non. Même
    // prédicat que le validateur fermé (`conditionRelativeAuTerritoire`).
    const relativeCite = lettresReferenceesExpression(brouillonExpression.value)
      .some((lettre) => {
        const test = brouillonListe.value.entrees[lettre]?.condition
        return test ? conditionRelativeAuTerritoire(test) : false
      })
    if (relativeCite) liste.push(REGLE_CONDITION_RELATIVE_EXCLUE_TEXT)
  }
  return liste
})
const erreurExpression = computed(() => {
  if (!brouillonExpression.value.trim()) return null
  return resoudreRegle(brouillonExpression.value, brouillonListe.value).erreur
})
const lettresInutilisees = computed(() =>
  brouillonExpression.value.trim() ? lettresInutiliseesRegle(brouillonExpression.value, brouillonListe.value) : [])
const texteExpression = computed(() => brouillonExpression.value)

function fixerExpression(texte: string): void {
  brouillonExpression.value = texte
  refusSuppression.value = null
}
function appliquer(): void {
  if (erreurs.value.length) return
  const expression = brouillonExpression.value.trim()
  emit('appliquer', {
    expression: expression || undefined,
    liste: clonerListeConditions(brouillonListe.value),
  })
  fermer()
}
function retirerRegle(): void {
  emit('appliquer', {
    expression: undefined,
    liste: clonerListeConditions(props.conditionsDuCahier),
  })
  fermer()
}
</script>

<template>
  <span class="regle-panneau">
    <button
      type="button"
      class="regle-panneau__ouvrir"
      :data-conditions-page-ouvrir="!estModele && !estBranche ? '' : undefined"
      :data-regle-modele-ouvrir="estModele ? '' : undefined"
      :data-choix-regle-ouvrir="estBranche ? '' : undefined"
      @click="ouvrir"
    >{{ etiquetteOuvrir ?? etiquetteRegle }}</button>

    <CahierDialog
      v-if="ouvert"
      class="regle-panneau__dialogue"
      :open="ouvert"
      :title="REGLE_PANNEAU_TITRE_LABEL"
      labelled-by="regle-panneau-titre"
      @close="fermer"
    >
      <div class="regle-panneau__corps">
        <p class="regle-panneau__aide">{{ aideTexte }}</p>

        <div class="regle-panneau__colonnes">
          <CartesConditions
            :entrees="entreesCartes"
            :selectionnee="lettreSelectionnee"
            :label="FIGURE_FILTRE_CONDITIONS_LABEL"
            :vide-texte="REGLE_AUCUNE_CONDITION_TEXT"
            :ajouter-label="REGLE_NOUVELLE_CONDITION_LABEL"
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
              :mode-juge="modeJugeSelection"
              :avec-niveau="modeJugeSelection !== null"
              :niveau="selectionnee.entree.condition.kind === 'niveau' || selectionnee.entree.condition.kind === 'territoire' ? undefined : selectionnee.entree.condition.niveauMesure"
              :niveaux-options="niveauxOptions(selectionnee.entree.condition)"
              :libelles-niveaux="REGLE_NIVEAU_MESURE_ARTICULE"
              :attribut-key="selectionnee.entree.condition.kind === 'attribut' ? selectionnee.entree.condition.attribut : null"
              :reference="reference"
              :valeurs="selectionnee.entree.condition.kind === 'attribut' ? selectionnee.entree.condition.valeurs : []"
              :territoire-focal="territoire"
              :proposer-relatif="false"
              :etat-numerique="etatDetailNumerique"
              :texte-incomplet="texteIncomplet"
              :texte-erreur="erreurLecture"
              :etendue-complete="etendueSelection"
              :bornes="bornesSelection"
              @niveau-change="surNiveau"
              @basculer-categorie="basculerCategorie"
              @commit-bornes="appliquerBornes"
              @basculer-mode-juge="surBasculerModeJuge"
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
              <template #personnalise>
                <EditeurRang
                  v-if="selectionnee.entree.condition.kind === 'rang'"
                  :condition="selectionnee.entree.condition"
                  :liste="brouillonListe"
                  :territoire="territoire"
                  :reference="reference"
                  :cohorts="cohorts"
                  :discovery="discovery"
                  :chargement="chargement || lectureBrouillonSelectionEnCours"
                  @update:condition="surConditionRang"
                />
                <div v-else-if="selectionnee.entree.condition.kind === 'niveau'" class="regle-panneau__cases" role="group">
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
                <SelecteurTerritoiresCondition
                  v-else-if="selectionnee.entree.condition.kind === 'territoire'"
                  :reference="reference"
                  :selection="selectionnee.entree.condition.territoires"
                  @basculer="basculerTerritoire"
                />
              </template>
            </DetailCondition>

            <SelecteurVariableCondition
              v-if="selecteurOuvert"
              integre
              :discovery="discovery"
              :reference="reference"
              :kinds-supplementaires="kindsSupplementaires"
              :metadonnees-en-chargement="metadonneesEnChargement"
              :metadonnees-en-echec="metadonneesEnEchec"
              @choisir-reference="onChoisirReference"
              @choisir-cellule="onChoisirCellule"
              @choisir-kind="onChoisirKind"
              @reessayer-metadonnees="surReessayerMetadonnees"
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
          <button
            v-if="props.regle" type="button" class="regle-panneau__retirer-regle"
            :data-regle-modele-retirer="estModele ? '' : undefined"
            @click="retirerRegle"
          >
            {{ retirerLabel }}
          </button>
          <button type="button" class="regle-panneau__annuler" @click="fermer">{{ ANNULER_LABEL }}</button>
          <button
            type="button"
            class="regle-panneau__appliquer"
            :data-conditions-page-appliquer="!estModele && !estBranche ? '' : undefined"
            :data-regle-appliquer="estModele ? '' : undefined"
            :data-choix-regle-appliquer="estBranche ? '' : undefined"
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
  max-width: 100%;
  overflow-wrap: anywhere;
  text-align: left;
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
/* Boutons du Cahier (DESIGN.md §6) : repos papier normal, survol/focus
   papier profond ; rouge plein réservé au destructif — « Appliquer » ne
   l’est pas. Activé et désactivé se distinguent par le gras, la bordure
   pleine et l’opacité (désactivé : voilé, sans survol). */
.regle-panneau__appliquer {
  background: var(--editorial-paper, #f5f2eb);
  border-color: color-mix(in srgb, var(--ink, #1b1b1b) 45%, transparent);
  font-weight: 600;
}
.regle-panneau__appliquer:hover:not(:disabled),
.regle-panneau__appliquer:focus-visible:not(:disabled) { background: var(--editorial-paper-deep, #e6e1d7); }
.regle-panneau__appliquer:disabled { font-weight: inherit; opacity: .55; cursor: not-allowed; }
.regle-panneau__retirer-regle { margin-inline-end: auto; color: var(--red, #b3261e); }
@media (max-width: 760px) {
  .regle-panneau__colonnes { grid-template-columns: 1fr; }
  .regle-panneau__ouvrir { min-height: 44px; }
}
</style>
