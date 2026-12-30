import { celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import {
  evaluerFiltre as evaluerKleene, rangs,
  type ExpressionKleene, type FiltreCondition, type ValeurTriFiltre, type ValeursAlignees,
} from '@/comparaison/loi'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'

import {
  NIVEAU_SINGULIER_LABELS,
  REGLE_CONDITION_ATTRIBUT_LABEL, REGLE_CONDITION_NIVEAU_LABEL, REGLE_CONDITION_RANG_LABEL, REGLE_CONDITION_VALEUR_LABEL,
  REGLE_NIVEAU_MESURE_ARTICULE, REGLE_VALEUR_LIBRE_LABEL,
  rangIncompletLabel, regleRangComparaisonLabel, regleRangSurLabel, type MotifIncompletRang,
} from '../content'
import { etatLibre } from '../conditions/bornes'
import type { ListeConditionsCahier } from '../conditions/listeCahier'
import type { FigureCell, FigureLevel } from '../figure/types'
import type {
  ConditionAttribut, ConditionComparaisonRang, ConditionKind, ConditionNiveau, ConditionRang, ConditionRegleEntree, ConditionRegleStockee,
  ConditionValeur,
} from './types'

import type { ContexteVerbalisationFiltre } from '../figure/core/filtreNotions'
import {
  contrepartieAuNiveau, indexDe, lettresReferenceesExpression, libelleConditionFiltre, parserExpressionLettres, resoudrePredicatSurTerritoire,
  type ContexteFiltre, type FiltrePredicat,
} from '../figure/core/filtreNotions'
import { cleIndexCohorte, resolveCohortValue } from '../figure/core/cohortes'
import { attributReference } from '../figure/referencesCouleur'

export type { ContexteFiltre, ContexteVerbalisationFiltre }
export type { ValeurTriFiltre }

/**
 * Le contrat d'éditeur d'un kind (#1631, amendé 2026-12-28) : le panneau des
 * Conditions rend les composants PARTAGÉS avec le Filtre de population
 * (`cahier/conditions/`) ; ce contrat déclare seulement comment le kind
 * s'offre dans le sélecteur partagé, sa Condition par défaut et sa valeur
 * lue. Un nouvel éditeur de kind = une entrée ici et sa forme dans
 * `types.ts` ; l'évaluation et le validateur fermé ne changent pas. Aucun
 * composant Vue ne vit ici : l'entrée du registre reste importable par le
 * bundle de production (qui évalue les Règles), pendant que le panneau
 * lui-même n'existe que derrière le chargeur dev-only
 * (`chargerComposantConditionsPage.ts`).
 */

/**
 * Comment le kind s'offre dans le sélecteur de variable PARTAGÉ avec le
 * Filtre de population (amendement ADR-0059, 2026-12-28) : les attributs de
 * référence et les Cellules y ont déjà leur entrée ; un kind nouveau sans
 * variable publiée s'y ajoute comme entrée propre (« kind »).
 */
export type EntreeSelecteurCondition = 'kind' | 'attribut-reference' | 'cellule'

export interface EditeurCondition<C extends ConditionRegleStockee> {
  /** Une Condition neuve de ce kind, prête à régler dans le panneau. */
  defaut: () => C
  /** L'entrée du sélecteur de variable partagé par laquelle ce kind se choisit. */
  entreeSelecteur: EntreeSelecteurCondition
  /**
   * Vrai quand ce kind se crée depuis le sélecteur du Filtre de population
   * (le Rang, #1656 portée propriétaire) ; absent = kinds des Règles seuls.
   */
  offrirDansFiltre?: boolean
  /**
   * La valeur lue sur le territoire mesuré, pour le panneau (« Commune »,
   * « Rural dispersé », « 5 000 hab. ») ; null quand rien n'a pu être lu —
   * le panneau montre alors Oui/Non/Inconnu sans valeur inventée. `liste`
   * (requise, #1656 revue 4) résout les références internes (Parmi d'un Rang).
   */
  valeurLue: (condition: C, territoire: Territoire, ctx: ContexteFiltre, liste: ListeConditionsCahier) => string | null
}

/**
 * Le registre des Conditions d'une Règle (#1630, ADR-0059 décision 2) : un
 * kind = une entrée (forme stockée fermée, validateur, évaluateur, Cellules
 * lues, verbalisation, éditeur #1631). Ajouter un kind = ajouter une entrée
 * ici et sa forme dans `types.ts` — l'évaluation d'une Règle et d'un Choix ne
 * regardent jamais les kinds.
 */
export interface EntreeRegistreCondition<C extends ConditionRegleStockee = ConditionRegleStockee> {
  kind: ConditionKind
  /** Libellé du kind pour l'auteur (« Niveau », « Attribut », « Valeur »). */
  libelleKind: string
  /** Le contrat du panneau d'édition de ce kind (#1631), jamais un composant. */
  editeur: EditeurCondition<C>
  /** Les seules clés de la forme stockée fermée (ADR-0052, validateur #1631). */
  clesAutorisees: readonly string[]
  /** Erreurs de forme de la Condition stockée ; liste vide = valide. `liste` (requise) résout les références internes (Parmi d'un Rang). */
  valider: (condition: C, liste: ListeConditionsCahier) => string[]
  /**
   * Oui / Non / Inconnu de la Condition sur ce territoire — jamais un quatrième état.
   * `liste` (requise, #1656 revue 4) résout les références internes pour les
   * kinds qui lisent d'autres Conditions (Parmi d'un Rang) ; `lettrePropre`
   * nomme la Condition évaluée quand elle est connue (détection de cycle).
   */
  evaluer: (condition: C, territoire: Territoire, ctx: ContexteFiltre, registre: RegistreConditions, liste: ListeConditionsCahier, lettrePropre?: string) => ValeurTriFiltre
  /** Les Cellules publiées lues par la Condition, avec leur niveau mesuré. `liste` (requise) résout les références internes (Parmi d'un Rang). */
  cellulesLues: (condition: C, liste: ListeConditionsCahier) => Array<{ cell: FigureCell; level: FigureLevel }>
  /** La verbalisation de la Condition pour l'auteur. */
  verbaliser: (condition: C, ctx: ContexteVerbalisationFiltre) => string
}

const FORMAT_VALEUR_LUE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

export type RegistreConditions = {
  [K in ConditionKind]: EntreeRegistreCondition<Extract<ConditionRegleStockee, { kind: K }>>
}

const estNiveauTerritorial = (valeur: unknown): valeur is FigureLevel =>
  typeof valeur === 'string' && (TYPES_TERRITOIRE as readonly string[]).includes(valeur)

function validerNiveaux(niveaux: FigureLevel[]): string[] {
  const erreurs: string[] = []
  if (!Array.isArray(niveaux) || niveaux.length === 0) {
    erreurs.push('Une Condition Niveau nomme au moins un niveau.')
  }
  if (Array.isArray(niveaux)) {
    for (const niveau of niveaux) {
      if (!estNiveauTerritorial(niveau)) erreurs.push(`Niveau inconnu : « ${String(niveau)} ».`)
    }
    if (new Set(niveaux).size !== niveaux.length) erreurs.push('Niveau répété dans la Condition.')
  }
  return erreurs
}

const entreeNiveau: EntreeRegistreCondition<ConditionNiveau> = {
  kind: 'niveau',
  libelleKind: REGLE_CONDITION_NIVEAU_LABEL,
  editeur: {
    defaut: () => ({ kind: 'niveau', niveaux: ['commune'] }),
    entreeSelecteur: 'kind',
    valeurLue: (_condition, territoire) => {
      const texte = NIVEAU_SINGULIER_LABELS[territoire.type as FigureLevel] ?? null
      return texte ? texte.charAt(0).toLocaleUpperCase('fr-FR') + texte.slice(1) : null
    },
  },
  clesAutorisees: ['kind', 'niveaux'],
  valider: (condition) => validerNiveaux(condition.niveaux),
  evaluer: (condition, territoire) =>
    (Array.isArray(condition.niveaux) && condition.niveaux.includes(territoire.type) ? 'oui' : 'non'),
  cellulesLues: () => [],
  verbaliser: (condition) => {
    // La carte partagée des niveaux singuliers (`content.ts`), jamais une
    // seconde : seul le début du fragment est capitalisé (« Commune ou
    // EPCI »), l'acronyme reste intact.
    const texte = (Array.isArray(condition.niveaux) ? condition.niveaux : [])
      .filter(estNiveauTerritorial)
      .map((niveau) => NIVEAU_SINGULIER_LABELS[niveau])
      .join(' ou ')
    return texte ? texte.charAt(0).toLocaleUpperCase('fr-FR') + texte.slice(1) : texte
  },
}

/**
 * Le territoire effectivement mesuré : lui-même ou son ancêtre unique au
 * niveau demandé — la MÊME résolution que le Filtre (`contrepartieAuNiveau`).
 * Null = pas d'ancêtre à ce niveau : la Condition est Inconnu, jamais neutre
 * (une Règle ne connaît pas l'état neutre du Filtre, ADR-0059 décision 4).
 */
function territoireMesure(
  territoire: Territoire,
  niveauMesure: FigureLevel,
  ctx: ContexteFiltre,
): Territoire | null {
  return contrepartieAuNiveau(territoire, niveauMesure, ctx.reference)
}

export function predicatAttribut(condition: ConditionAttribut): FiltrePredicat {
  return {
    kind: 'predicat',
    source: { kind: 'reference', attribut: condition.attribut, niveau: condition.niveauMesure },
    condition: { kind: 'dans', valeurs: condition.valeurs },
  }
}

function validerAttribut(condition: ConditionAttribut): string[] {
  const erreurs: string[] = []
  if (typeof condition.attribut !== 'string' || !condition.attribut) {
    erreurs.push('Une Condition Attribut nomme un attribut de la référence territoriale.')
  } else if (!attributReference(condition.attribut)) {
    erreurs.push(`Attribut inconnu : « ${condition.attribut} ».`)
  }
  if (!estNiveauTerritorial(condition.niveauMesure)) {
    erreurs.push(`Niveau mesuré inconnu : « ${String(condition.niveauMesure)} ».`)
  }
  if (!Array.isArray(condition.valeurs) || condition.valeurs.length === 0
    || condition.valeurs.some((v) => typeof v !== 'string' || !v)) {
    erreurs.push('Une Condition Attribut nomme au moins une valeur possible.')
  }
  return erreurs
}

const entreeAttribut: EntreeRegistreCondition<ConditionAttribut> = {
  kind: 'attribut',
  libelleKind: REGLE_CONDITION_ATTRIBUT_LABEL,
  editeur: {
    defaut: () => ({ kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: [] }),
    entreeSelecteur: 'attribut-reference',
    valeurLue: (condition, territoire, ctx) => {
      const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
      if (!mesure) return null
      const attribut = attributReference(condition.attribut)
      if (!attribut) return null
      return attribut.resolve(mesure, indexDe(ctx.reference).parTypeId)?.label ?? null
    },
  },
  clesAutorisees: ['kind', 'attribut', 'niveauMesure', 'valeurs'],
  valider: validerAttribut,
  evaluer: (condition, territoire, ctx) => {
    if (!Array.isArray(condition.valeurs)) return 'inconnu'
    const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
    if (!mesure) return 'inconnu'
    // Même résolution de prédicat sur un territoire que le Filtre de population.
    return resoudrePredicatSurTerritoire(
      predicatAttribut(condition), mesure, ctx, indexDe(ctx.reference).parTypeId, new Map(),
    )
  },
  cellulesLues: () => [],
  verbaliser: (condition, ctx) => {
    const predicat = predicatAttribut(condition)
    return libelleConditionFiltre({ source: predicat.source, condition: predicat.condition }, ctx)
  },
}

export function predicatValeur(condition: ConditionValeur): FiltrePredicat {
  // Même forme d'édition que le Filtre (`{ condition, libre? }`) : le prédicat
  // porte le drapeau tel quel et la verbalisation du Filtre s'arrête au nom de
  // la Cellule en libre (jamais un seuil inventé). L'évaluation d'une Valeur
  // libre est gardée plus bas (Inconnu) ; une Règle stockée ne peut pas le
  // porter (validateur fermé).
  return {
    kind: 'predicat',
    source: { kind: 'cellule', cellule: condition.cellule, niveau: condition.niveauMesure },
    condition: condition.condition,
    ...(condition.libre ? { libre: true } : {}),
  }
}

const OPERATEURS_VALEUR = ['au-moins', 'au-plus', 'entre'] as const

function validerValeur(condition: ConditionValeur): string[] {
  const erreurs: string[] = []
  const cellule = condition.cellule as { resource?: unknown; coordinates?: unknown } | undefined
  if (!cellule || typeof cellule.resource !== 'string' || !cellule.resource) {
    erreurs.push('Une Condition Valeur nomme une Cellule publiée (ressource).')
  }
  if (!cellule || typeof cellule.coordinates !== 'object' || cellule.coordinates === null
    || Array.isArray(cellule.coordinates)
    || Object.values(cellule.coordinates as Record<string, unknown>).some((v) => typeof v !== 'string')) {
    erreurs.push('Les coordonnées de la Cellule d’une Condition Valeur sont toutes textuelles.')
  }
  if (!estNiveauTerritorial(condition.niveauMesure)) {
    erreurs.push(`Niveau mesuré inconnu : « ${String(condition.niveauMesure)} ».`)
  }
  const seuil = condition.condition as FiltreCondition | undefined
  if (condition.libre) {
    erreurs.push(`${REGLE_VALEUR_LIBRE_LABEL} pour la Condition Valeur.`)
  }
  if (!seuil || !(OPERATEURS_VALEUR as readonly string[]).includes(seuil.kind)) {
    erreurs.push('Une Condition Valeur compare par ≥, ≤ ou entre — les seuils du Filtre de population.')
  } else if (seuil.kind === 'entre') {
    if (!Number.isFinite(seuil.minimum) || !Number.isFinite(seuil.maximum)) {
      erreurs.push('Les bornes d’une Condition Valeur « entre » sont des nombres finis.')
    } else if (seuil.minimum > seuil.maximum) {
      erreurs.push('La borne basse d’une Condition Valeur « entre » ne dépasse pas la borne haute.')
    }
  } else if (seuil.kind === 'au-moins' || seuil.kind === 'au-plus') {
    if (!Number.isFinite(seuil.valeur)) {
      erreurs.push('Le seuil d’une Condition Valeur est un nombre fini.')
    }
  }
  return erreurs
}

const entreeValeur: EntreeRegistreCondition<ConditionValeur> = {
  kind: 'valeur',
  libelleKind: REGLE_CONDITION_VALEUR_LABEL,
  editeur: {
    defaut: () => ({
      kind: 'valeur',
      cellule: { resource: '', coordinates: {} },
      niveauMesure: 'commune',
      // Aucun seuil encore posé : l'état libre partagé (placeholder du helper seul).
      ...etatLibre(),
    }),
    entreeSelecteur: 'cellule',
    valeurLue: (condition, territoire, ctx) => {
      const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
      if (!mesure) return null
      const lecture = resolveCohortValue(condition.cellule, condition.niveauMesure, mesure.territoire, ctx.cohorts)
      if (lecture.value === null) return null
      const ressource = resourceForCell(ctx.discovery, condition.cellule.resource)
      const unite = celluleUnit(ressource, condition.cellule)
      return `${FORMAT_VALEUR_LUE.format(lecture.value)}${unite ? ` ${unite}` : ''}`
    },
  },
  clesAutorisees: ['kind', 'cellule', 'niveauMesure', 'condition'],
  valider: validerValeur,
  evaluer: (condition, territoire, ctx) => {
    // Brouillon libre (jamais stocké) : pas encore un test — Inconnu, jamais Oui.
    if (condition.libre) return 'inconnu'
    const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
    if (!mesure) return 'inconnu'
    // Même résolution de prédicat sur un territoire que le Filtre de population :
    // Cellule absente ou sans valeur = Inconnu, seuil de `comparaison/loi`.
    return resoudrePredicatSurTerritoire(
      predicatValeur(condition), mesure, ctx, indexDe(ctx.reference).parTypeId, new Map(),
    )
  },
  // Aucune Cellule choisie encore (brouillon frais) : rien à lire, jamais de clé creuse.
  cellulesLues: (condition) => (condition.cellule.resource
    ? [{ cell: condition.cellule, level: condition.niveauMesure }]
    : []),
  verbaliser: (condition, ctx) => {
    const predicat = predicatValeur(condition)
    // Le `libre` du prédicat traverse jusqu'à la verbalisation du Filtre (nom
    // de la Cellule seul) — pour un brouillon libre comme pour un seuil posé.
    return libelleConditionFiltre(
      { source: predicat.source, condition: predicat.condition, ...(predicat.libre ? { libre: true } : {}) },
      ctx,
    )
  },
}

/* ------------------------------------------------------------ Rang (#1656) */

/** La feuille d'une expression de « Parmi » : une lettre de la liste du Cahier. */
export interface FeuilleParmiRang {
  kind: 'predicat'
  lettre: string
  neg?: boolean
}

/**
 * Vrai quand le « Parmi » de la Condition `lettrePropre` la renvoie à
 * elle-même, directement ou par une chaîne de Conditions Rang (#1656) :
 * la marche ne suit que les Rang (les autres kinds sont des feuilles) et
 * mémorise les lettres visitées — un cycle est atteint, jamais bouclé.
 */
export function parmiRenvoieALaCondition(liste: ListeConditionsCahier, lettrePropre: string): boolean {
  const visitees = new Set<string>()
  const file = [lettrePropre]
  while (file.length) {
    const lettre = file.pop()!
    if (visitees.has(lettre)) continue
    visitees.add(lettre)
    const condition = liste.entrees[lettre]?.condition
    if (!condition || condition.kind !== 'rang') continue
    // Forme hostile (validateur sur entrées brutes, revue 2) : un « Parmi »
    // non textuel ne se parcourt jamais — la forme est refusée ailleurs.
    if (typeof condition.parmi !== 'string') continue
    for (const referencee of lettresReferenceesExpression(condition.parmi)) {
      if (referencee === lettrePropre) return true
      if (!visitees.has(referencee)) file.push(referencee)
    }
  }
  return false
}

/** Les erreurs d'une comparaison de Rang fermée (kind + son seul nombre). */
function erreursComparaisonRang(comparaison: unknown): string[] {
  if (!comparaison || typeof comparaison !== 'object' || Array.isArray(comparaison)) {
    return ['Une Condition Rang nomme une comparaison.']
  }
  const o = comparaison as Record<string, unknown>
  const cles = Object.keys(o).sort().join(',')
  if (o.kind === 'top-pourcent' || o.kind === 'bottom-pourcent') {
    if (cles !== 'kind,pourcentage') return ['La comparaison de rang a une forme fermée (kind, pourcentage).']
    if (typeof o.pourcentage !== 'number' || !Number.isFinite(o.pourcentage) || o.pourcentage <= 0 || o.pourcentage > 100) {
      return ['Le pourcentage d’une Condition Rang est un nombre entre 0 (exclu) et 100.']
    }
    return []
  }
  if (o.kind === 'rang-max' || o.kind === 'rang-bas-max' || o.kind === 'rang-min') {
    if (cles !== 'kind,rang') return ['La comparaison de rang a une forme fermée (kind, rang).']
    if (typeof o.rang !== 'number' || !Number.isInteger(o.rang) || o.rang < 1) {
      return ['Le rang d’une Condition Rang est un entier ≥ 1.']
    }
    return []
  }
  return ['Comparaison de rang inconnue.']
}

/**
 * Le premier champ manquant d'un Rang en brouillon, dans l'ordre de
 * l'éditeur (Indicateur → Parmi → Comparaison) — la MÊME loi que la borne
 * manquante d'une Valeur (`conditionsIncompletes` la consomme, #1656).
 * La `liste` (requise) résout le « Parmi » : analyse et cycle y sont vérifiés.
 */
export function motifIncompletRang(
  condition: ConditionRang,
  liste: ListeConditionsCahier,
  lettrePropre?: string,
): { motif: MotifIncompletRang; message?: string } | null {
  const cellule = condition.cellule as { resource?: unknown } | undefined
  if (!cellule || typeof cellule.resource !== 'string' || !cellule.resource) return { motif: 'indicateur' }
  const parmi = typeof condition.parmi === 'string' ? condition.parmi : ''
  if (!parmi.trim()) return { motif: 'parmi-vide' }
  const resolu = parserExpressionLettres<ConditionRegleEntree, FeuilleParmiRang>(
    parmi, liste.entrees, (lettre) => ({ kind: 'predicat', lettre }), { exigerToutesLesLettres: false },
  )
  if (!resolu.ok) return { motif: 'parmi-illisible', message: resolu.erreur.message }
  if (lettrePropre && parmiRenvoieALaCondition(liste, lettrePropre)) return { motif: 'parmi-cycle' }
  if (erreursComparaisonRang(condition.comparaison).length) return { motif: 'comparaison' }
  return null
}

/** Le groupe d'un Rang résolu : candidats au niveau mesuré, passants du « Parmi », erreur nommée. */
export interface GroupeRangResolu {
  candidats: Territoire[]
  passants: Territoire[]
  /** L'erreur du parseur partagé (ou du cycle) si le « Parmi » est refusé, sinon null. */
  erreur: { message: string; position: number } | null
}

export interface OptionsGroupeRang {
  /** La lettre de la Condition Rang elle-même : un « Parmi » qui y renvoie (directement ou par chaîne) est refusé. */
  lettrePropre?: string
  /** Le territoire du Modèle auquel le « Parmi » est évalué (défaut : celui du contexte). */
  territoireFocal?: Territoire | null
  registre?: RegistreConditions
}

/**
 * L'UNIQUE résolution du groupe d'un Rang (#1656, reprise nommée de
 * `resoudreGroupeRang` #1638 adaptée au format ADR-0060) : les candidats
 * (tous les territoires au niveau mesuré) filtrés par le « Parmi » — une
 * expression sur les lettres de la liste du Cahier, évaluée pour chaque
 * candidat sur le territoire focal du Modèle par l'évaluateur du registre
 * (jamais une seconde grammaire ni un second évaluateur). « Parmi » vide,
 * illisible, lettre absente ou cyclique = erreur nommée et aucun passant,
 * jamais le niveau entier élargi (revue 5 : vide est incomplet partout).
 * L'unique détection de cycle est le graphe de lettres
 * (`parmiRenvoieALaCondition`), partagée par validation, évaluation et
 * verbalisation (revue 3).
 */
function resoudreGroupeRangBrut(
  condition: ConditionRang,
  liste: ListeConditionsCahier,
  ctx: ContexteFiltre,
  options: OptionsGroupeRang,
): GroupeRangResolu {
  const candidats = ctx.reference.filter((t) => t.type === condition.niveauMesure)
  const texte = typeof condition.parmi === 'string' ? condition.parmi : ''
  if (!texte.trim()) {
    return {
      candidats, passants: [],
      erreur: {
        message: options.lettrePropre
          ? rangIncompletLabel(options.lettrePropre, 'parmi-vide')
          : 'Écrivez « Parmi » pour ce rang.',
        position: 0,
      },
    }
  }
  if (options.lettrePropre && parmiRenvoieALaCondition(liste, options.lettrePropre)) {
    const position = Math.max(0, texte.toUpperCase().indexOf(options.lettrePropre))
    return {
      candidats, passants: [],
      erreur: { message: rangIncompletLabel(options.lettrePropre, 'parmi-cycle'), position },
    }
  }
  const resolu = parserExpressionLettres<ConditionRegleEntree, FeuilleParmiRang>(
    texte, liste.entrees, (lettre) => ({ kind: 'predicat', lettre }), { exigerToutesLesLettres: false },
  )
  if (!resolu.ok) return { candidats, passants: [], erreur: resolu.erreur }
  const registre = options.registre ?? REGISTRE_CONDITIONS
  const ctxCandidat: ContexteFiltre = {
    ...ctx,
    // Focal explicite (y compris null, revue 3) prime sur celui du contexte.
    territoireFocal: options.territoireFocal !== undefined ? options.territoireFocal : ctx.territoireFocal,
    conditionsCahier: liste,
  }
  const passants = candidats.filter((candidat) => evaluerKleene<FeuilleParmiRang>(
    resolu.arbre,
    (feuille) => {
      const entree = liste.entrees[feuille.lettre]
      // La lettre de la feuille est son `lettrePropre` : un Rang imbriqué y
      // vérifie son propre cycle sur le graphe de lettres (revue 3).
      return entree ? evaluerCondition(entree.condition, candidat, ctxCandidat, liste, registre, feuille.lettre) : 'inconnu'
    },
  ) === 'oui')
  return { candidats, passants, erreur: null }
}

/**
 * Le mémo d'un groupe de Rang classé (revue bloquant O(n²)) : groupe résolu
 * et classement ENTIER calculés une fois par passe d'évaluation — les
 * candidats suivants répondent par lookup. La portée fait l'invalidation :
 * WeakMaps sur l'identité des cohortes, de la référence, de la liste, du
 * registre et de l'objet Condition — une Condition éditée (nouvel objet),
 * une liste remplacée ou des données rechargées (nouvelle cohorte indexée)
 * changent de clé, jamais de valeur périmée. Aucune entrée ne survit à ses
 * clés.
 */
interface MemoRang {
  groupe: GroupeRangResolu
  /** Les passants avec une valeur classée (loi ADR-0053). */
  eligibles: number
  /** Rang haut/bas par territoire classé (absent = hors groupe ou sans valeur). */
  parTerritoire: ReadonlyMap<string, {
    haut: { position: number; exAequo: number }
    bas: { position: number; exAequo: number }
  }>
}

type MemoRangNiveau = WeakMap<object, Map<string, MemoRang>>
const MEMOS_RANG: WeakMap<object, WeakMap<object, WeakMap<object, WeakMap<object, MemoRangNiveau>>>> = new WeakMap()

function memoRang(
  condition: ConditionRang,
  liste: ListeConditionsCahier,
  ctx: ContexteFiltre,
  registre: RegistreConditions,
  focal: Territoire | null,
  lettrePropre?: string,
): MemoRang {
  const cle = `${lettrePropre ?? ''}|${focal ? `${focal.type}:${focal.territoire}` : 'sans-focal'}`
  let parCohortes = MEMOS_RANG.get(ctx.cohorts as object)
  if (!parCohortes) { parCohortes = new WeakMap(); MEMOS_RANG.set(ctx.cohorts as object, parCohortes) }
  let parReference = parCohortes.get(ctx.reference as object)
  if (!parReference) { parReference = new WeakMap(); parCohortes.set(ctx.reference as object, parReference) }
  let parListe = parReference.get(liste as object)
  if (!parListe) { parListe = new WeakMap(); parReference.set(liste as object, parListe) }
  let parRegistre = parListe.get(registre as object)
  if (!parRegistre) { parRegistre = new WeakMap(); parListe.set(registre as object, parRegistre) }
  let parCondition = parRegistre.get(condition as object)
  if (!parCondition) { parCondition = new Map(); parRegistre.set(condition as object, parCondition) }
  const existant = parCondition.get(cle)
  if (existant) return existant

  const groupe = resoudreGroupeRangBrut(condition, liste, ctx, { territoireFocal: focal, registre, lettrePropre })
  const parTerritoire = new Map<string, MemoRang['parTerritoire'] extends ReadonlyMap<string, infer V> ? V : never>()
  let eligibles = 0
  if (!groupe.erreur && groupe.passants.length) {
    const cohort = ctx.cohorts.get(cleIndexCohorte(condition.cellule, condition.niveauMesure))
    const valeurs: (number | null)[] = []
    const statuts: ValeursAlignees['statuts'][number][] = []
    for (const t of groupe.passants) {
      const row = cohort?.rows.get(t.territoire)
      valeurs.push(row?.value ?? null)
      statuts.push(row?.status ?? 'not_available')
    }
    // Le classement du groupe entier, une fois (loi ADR-0053 : `rangs`) — le
    // bas est le même classement sur les valeurs négées (ordre inversé,
    // ex æquo préservés), jamais un second calcul par membre.
    const groupeIndex = groupe.passants.map((_, i) => i)
    const alignees = { valeurs, statuts }
    const haut = rangs(alignees, groupeIndex)
    const bas = rangs(
      { valeurs: valeurs.map((v) => (v === null ? null : -v)), statuts },
      groupeIndex,
    )
    eligibles = haut.eligibles
    groupe.passants.forEach((t, i) => {
      const h = haut.rangs[i]!
      const b = bas.rangs[i]!
      if (h.position !== null && b.position !== null) {
        parTerritoire.set(t.territoire, {
          haut: { position: h.position, exAequo: h.exAequo ?? 1 },
          bas: { position: b.position, exAequo: b.exAequo ?? 1 },
        })
      }
    })
  }
  const memo: MemoRang = { groupe, eligibles, parTerritoire }
  parCondition.set(cle, memo)
  return memo
}

/**
 * La résolution publique du groupe d'un Rang : même loi que l'évaluateur,
 * servie par le mémo de la passe (éditeur, résumé de groupe).
 */
export function resoudreGroupeRang(
  condition: ConditionRang,
  liste: ListeConditionsCahier,
  ctx: ContexteFiltre,
  options: OptionsGroupeRang = {},
): GroupeRangResolu {
  const registre = options.registre ?? REGISTRE_CONDITIONS
  const focal = options.territoireFocal !== undefined ? options.territoireFocal : (ctx.territoireFocal ?? null)
  return memoRang(condition, liste, ctx, registre, focal, options.lettrePropre).groupe
}

interface InfoRang {
  mesure: Territoire
  passants: Territoire[]
  /** Rang depuis le haut (1 = plus haute valeur) ; null sans valeur classée. */
  rangHaut: { position: number; exAequo: number; eligibles: number } | null
  /** Rang depuis le bas (1 = plus basse valeur) ; null sans valeur classée. */
  rangBas: { position: number; exAequo: number; eligibles: number } | null
}

function infoRang(
  condition: ConditionRang,
  territoire: Territoire,
  ctx: ContexteFiltre,
  registre: RegistreConditions,
  liste: ListeConditionsCahier,
  lettrePropre?: string,
): InfoRang | null {
  const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
  if (!mesure) return null
  // Le focal du « Parmi » (revue 3) : celui du contexte quand il est donné —
  // territoire explicite, ou null explicite (Cahier sans territoire : le
  // relatif est Inconnu, jamais « chaque candidat son propre focal ») ;
  // absent du contexte seulement, le territoire évalué sert de focal.
  const focal: Territoire | null = ctx.territoireFocal === undefined ? territoire : ctx.territoireFocal
  const memo = memoRang(condition, liste, ctx, registre, focal, lettrePropre)
  if (memo.groupe.erreur) return null
  const classe = memo.parTerritoire.get(mesure.territoire)
  return {
    mesure,
    passants: memo.groupe.passants,
    rangHaut: classe ? { ...classe.haut, eligibles: memo.eligibles } : null,
    rangBas: classe ? { ...classe.bas, eligibles: memo.eligibles } : null,
  }
}

/**
 * La lecture publique du rang d'un territoire (« rang n sur m » de l'éditeur
 * et de la carte de Condition) : null = Inconnu — pas de mesure, groupe
 * refusé, territoire absent du groupe, sans valeur, ou moins de 2 valeurs
 * classées (loi ADR-0053, jamais « rang 1 sur 1 »).
 */
export function rangDuTerritoire(
  condition: ConditionRang,
  territoire: Territoire,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
): { rang: number; total: number } | null {
  if (!condition.cellule?.resource) return null
  const info = infoRang(condition, territoire, ctx, REGISTRE_CONDITIONS, liste)
  if (!info?.rangHaut || info.rangHaut.eligibles < 2) return null
  return { rang: info.rangHaut.position, total: info.rangHaut.eligibles }
}

function comparaisonRangOk(
  comparaison: ConditionComparaisonRang,
  rangHaut: { position: number; eligibles: number },
  rangBas: { position: number; eligibles: number } | null,
): boolean {
  if (comparaison.kind === 'top-pourcent') return rangHaut.position <= (comparaison.pourcentage / 100) * rangHaut.eligibles
  if (comparaison.kind === 'bottom-pourcent') return !!rangBas && rangBas.position <= (comparaison.pourcentage / 100) * rangBas.eligibles
  if (comparaison.kind === 'rang-max') return rangHaut.position <= comparaison.rang
  if (comparaison.kind === 'rang-bas-max') return !!rangBas && rangBas.position <= comparaison.rang
  if (comparaison.kind === 'rang-min') return rangHaut.position >= comparaison.rang
  return false
}

function validerRang(condition: ConditionRang, liste: ListeConditionsCahier): string[] {
  const erreurs: string[] = []
  const cellule = condition.cellule as { resource?: unknown; coordinates?: unknown } | undefined
  if (!cellule || typeof cellule.resource !== 'string' || !cellule.resource) {
    erreurs.push('Une Condition Rang nomme une Cellule publiée (ressource).')
  }
  if (!cellule || typeof cellule.coordinates !== 'object' || cellule.coordinates === null
    || Array.isArray(cellule.coordinates)
    || Object.values(cellule.coordinates as Record<string, unknown>).some((v) => typeof v !== 'string')) {
    erreurs.push('Les coordonnées de la Cellule d’une Condition Rang sont toutes textuelles.')
  }
  if (!estNiveauTerritorial(condition.niveauMesure)) {
    erreurs.push(`Niveau mesuré inconnu : « ${String(condition.niveauMesure)} ».`)
  }
  const parmi = condition.parmi
  if (typeof parmi !== 'string' || !parmi.trim()) {
    erreurs.push('Une Condition Rang écrit son groupe « Parmi ».')
  } else {
    // Même refus que l'expression d'une Règle : un « Parmi » illisible ou
    // nommant une lettre absente ne se stocke jamais — le parseur partagé
    // tranche, jamais un second parseur.
    const resolu = parserExpressionLettres<ConditionRegleEntree, FeuilleParmiRang>(
      parmi, liste.entrees, (lettre) => ({ kind: 'predicat', lettre }), { exigerToutesLesLettres: false },
    )
    if (!resolu.ok) erreurs.push(resolu.erreur.message)
  }
  erreurs.push(...erreursComparaisonRang(condition.comparaison))
  return erreurs
}

/** La verbalisation d'un arbre de lettres (Règle, « Parmi ») : les feuilles par le fournisseur, ET/OU/NON en français. */
export function verbaliserArbreLettres(
  expr: ExpressionKleene<FeuilleParmiRang>,
  feuilleTexte: (lettre: string) => string,
  imbrique = false,
): string {
  if (expr.kind === 'predicat') {
    const texte = feuilleTexte(expr.lettre)
    return expr.neg ? `hors ${texte}` : texte
  }
  const jonction = expr.operateur === 'et' ? ' et ' : ' ou '
  const interne = expr.enfants
    .map((enfant) => verbaliserArbreLettres(enfant, feuilleTexte, true))
    .filter(Boolean)
    .join(jonction)
  if (expr.neg) return `hors (${interne})`
  return imbrique && expr.enfants.length > 1 ? `(${interne})` : interne
}

function minusculeFragment(texte: string): string {
  if (!texte) return texte
  const deuxieme = texte.charAt(1)
  if (deuxieme && deuxieme === deuxieme.toLocaleUpperCase('fr-FR') && deuxieme !== deuxieme.toLocaleLowerCase('fr-FR')) return texte
  return texte.charAt(0).toLocaleLowerCase('fr-FR') + texte.slice(1)
}

function verbaliserParmi(parmi: string, ctx: ContexteVerbalisationFiltre): string {
  const liste = ctx.conditionsCahier
  if (!liste || !parmi?.trim()) return ''
  const resolu = parserExpressionLettres<ConditionRegleEntree, FeuilleParmiRang>(
    parmi, liste.entrees, (lettre) => ({ kind: 'predicat', lettre }), { exigerToutesLesLettres: false },
  )
  if (!resolu.ok) return ''
  return verbaliserArbreLettres(resolu.arbre, (lettre) => {
    const entree = liste.entrees[lettre]
    if (!entree) return lettre
    const nom = entree.nom?.trim()
    if (nom) return `${lettre} · ${nom}`
    // Un Rang cyclique ne se développe pas : sa lettre suffit — l'unique
    // détection est le graphe de lettres (revue 3), jamais un ensemble local.
    if (entree.condition.kind === 'rang' && parmiRenvoieALaCondition(liste, lettre)) return lettre
    return verbaliserCondition(entree.condition, ctx) || lettre
  })
}

function cellulesLuesRang(
  condition: ConditionRang,
  liste: ListeConditionsCahier,
  visitees: Set<ConditionRang>,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  if (visitees.has(condition)) return []
  visitees.add(condition)
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  const vues = new Set<string>()
  const pousse = (lecture: { cell: FigureCell; level: FigureLevel }): void => {
    const cle = cleIndexCohorte(lecture.cell, lecture.level)
    if (vues.has(cle)) return
    vues.add(cle)
    out.push(lecture)
  }
  if (condition.cellule?.resource) pousse({ cell: condition.cellule, level: condition.niveauMesure })
  if (typeof condition.parmi === 'string') {
    for (const lettre of lettresReferenceesExpression(condition.parmi)) {
      const entree = liste.entrees[lettre]
      if (!entree) continue
      if (entree.condition.kind === 'rang') {
        for (const lecture of cellulesLuesRang(entree.condition, liste, visitees)) pousse(lecture)
      } else {
        const descripteur = entreePour(entree.condition, REGISTRE_CONDITIONS)
        for (const lecture of descripteur?.cellulesLues(entree.condition, liste) ?? []) pousse(lecture)
      }
    }
  }
  return out
}

const entreeRang: EntreeRegistreCondition<ConditionRang> = {
  kind: 'rang',
  libelleKind: REGLE_CONDITION_RANG_LABEL,
  editeur: {
    defaut: () => ({
      kind: 'rang',
      cellule: { resource: '', coordinates: {} },
      niveauMesure: 'commune',
      parmi: '',
      comparaison: { kind: 'top-pourcent', pourcentage: 10 },
    }),
    entreeSelecteur: 'kind',
    offrirDansFiltre: true,
    valeurLue: (condition, territoire, ctx, liste) => {
      const lecture = rangDuTerritoire(condition, territoire, ctx, liste)
      return lecture ? regleRangSurLabel(lecture.rang, lecture.total) : null
    },
  },
  clesAutorisees: ['kind', 'cellule', 'niveauMesure', 'parmi', 'comparaison'],
  valider: validerRang,
  evaluer: (condition, territoire, ctx, registre, liste, lettrePropre) => {
    if (!condition.cellule?.resource) return 'inconnu'
    const info = infoRang(condition, territoire, ctx, registre, liste, lettrePropre)
    // Même seuil que la lecture : moins de 2 valeurs classées = Inconnu.
    if (!info?.rangHaut || info.rangHaut.eligibles < 2) return 'inconnu'
    return comparaisonRangOk(condition.comparaison, info.rangHaut, info.rangBas) ? 'oui' : 'non'
  },
  cellulesLues: (condition, liste) => cellulesLuesRang(condition, liste, new Set()),
  verbaliser: (condition, ctx) => {
    const ressource = resourceForCell(ctx.discovery, condition.cellule?.resource ?? '')
    const nom = (ressource ? celluleTexte(ressource, condition.cellule) : '')
      || ressource?.label?.trim() || condition.cellule?.resource || ''
    const comparaison = condition.comparaison && typeof condition.comparaison === 'object'
      ? regleRangComparaisonLabel(condition.comparaison as ConditionComparaisonRang)
      : ''
    const tete = nom ? (comparaison ? `${nom} : ${comparaison}` : nom) : comparaison
    // Le groupe (« Parmi ») et le niveau mesuré sont nommés, comme les autres
    // kinds nomment leur variable et leur seuil — sans eux, « dans les
    // 10 premiers % » ne dit ni de qui ni mesuré où (ADR-0057 : aucun groupe de Page).
    const groupeTexte = verbaliserParmi(condition.parmi, ctx)
    const avecGroupe = groupeTexte
      ? (tete ? `${tete} parmi ${minusculeFragment(groupeTexte)}` : minusculeFragment(groupeTexte))
      : tete
    if (!avecGroupe) return ''
    const articule = REGLE_NIVEAU_MESURE_ARTICULE[condition.niveauMesure]
    return articule ? `${avecGroupe} — mesurée sur ${articule}` : avecGroupe
  },
}

export const REGISTRE_CONDITIONS: RegistreConditions = {
  niveau: entreeNiveau,
  attribut: entreeAttribut,
  valeur: entreeValeur,
  rang: entreeRang,
}

/* ------------------------------------------------------------ dispatch */

function entreePour(
  condition: ConditionRegleStockee,
  registre: RegistreConditions,
): EntreeRegistreCondition | undefined {
  // Le SEUL endroit où un kind est regardé : tout le reste passe par le registre.
  return registre[condition.kind as ConditionKind] as EntreeRegistreCondition | undefined
}

/** L'entrée du registre pour un kind, ou undefined si le kind n'y est pas déclaré. */
export function descripteurCondition(
  kind: string,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): EntreeRegistreCondition | undefined {
  return registre[kind as ConditionKind] as EntreeRegistreCondition | undefined
}

/**
 * Oui / Non / Inconnu d'une Condition stockée sur un territoire ; kind inconnu = Inconnu, jamais Oui.
 * `liste` est REQUISE (#1656 revue 4) : elle résout les références internes —
 * le « Parmi » d'un Rang — jamais synthétisée en silence. `lettrePropre`
 * nomme la Condition quand l'appelant la connaît (cycle du graphe de lettres).
 */
export function evaluerCondition(
  condition: ConditionRegleStockee,
  territoire: Territoire,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
  lettrePropre?: string,
): ValeurTriFiltre {
  const entree = entreePour(condition, registre)
  return entree ? entree.evaluer(condition, territoire, ctx, registre, liste, lettrePropre) : 'inconnu'
}

/** Les erreurs de forme d'une Condition stockée ; kind inconnu = une erreur nommée. `liste` est requise. */
export function validerCondition(
  condition: ConditionRegleStockee,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): string[] {
  const entree = entreePour(condition, registre)
  return entree ? entree.valider(condition, liste) : [`Kind de Condition inconnu : « ${String(condition.kind)} ».`]
}

/** Les Cellules lues par une Condition stockée ; kind inconnu = aucune. `liste` est requise. */
export function cellulesLuesCondition(
  condition: ConditionRegleStockee,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  const entree = entreePour(condition, registre)
  return entree ? entree.cellulesLues(condition, liste) : []
}

/** La valeur lue d'une Condition stockée sur le territoire mesuré ; kind inconnu = aucune. `liste` est requise. */
export function valeurLueCondition(
  condition: ConditionRegleStockee,
  territoire: Territoire,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): string | null {
  const entree = entreePour(condition, registre)
  return entree ? entree.editeur.valeurLue(condition, territoire, ctx, liste) : null
}

/** La verbalisation d'une Condition stockée ; kind inconnu = texte vide. */
export function verbaliserCondition(
  condition: ConditionRegleStockee,
  ctx: ContexteVerbalisationFiltre,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): string {
  const entree = entreePour(condition, registre)
  return entree ? entree.verbaliser(condition, ctx) : ''
}

/**
 * Vrai quand l'évaluation de la Condition exige la référence territoriale
 * (#1653, #1645) : Attribut lit la référence ; Valeur résout le territoire
 * mesuré (lui-même ou un ancêtre) dans la référence. Niveau ne lit que le
 * type du territoire focal — jamais la référence.
 */
export function conditionDependDeLaReference(condition: ConditionRegleStockee): boolean {
  return condition.kind === 'attribut' || condition.kind === 'valeur' || condition.kind === 'rang'
}

/**
 * Les Cellules lues par les Conditions d'une Règle, sans doublon, par lettre.
 * `liste` est REQUISE (#1656 revue 4) : elle résout le « Parmi » des Rang —
 * ses Conditions référencées sont lues aussi, jamais sous-lues en silence.
 */
export function cellulesLuesConditions(
  conditions: Record<string, ConditionRegleEntree>,
  liste: ListeConditionsCahier,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  const seen = new Set<string>()
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  for (const lettre of Object.keys(conditions).sort()) {
    for (const lecture of cellulesLuesCondition(conditions[lettre]!.condition, liste, registre)) {
      const key = cleIndexCohorte(lecture.cell, lecture.level)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(lecture)
    }
  }
  return out
}
