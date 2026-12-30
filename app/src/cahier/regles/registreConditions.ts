import { celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import {
  evaluerFiltre as evaluerKleene, rangMembre, rangMembreDepuisBas,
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
   * La valeur lue sur le territoire mesuré, pour le panneau (« Commune »,
   * « Rural dispersé », « 5 000 hab. ») ; null quand rien n'a pu être lu —
   * le panneau montre alors Oui/Non/Inconnu sans valeur inventée.
   */
  valeurLue: (condition: C, territoire: Territoire, ctx: ContexteFiltre) => string | null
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
  /** Erreurs de forme de la Condition stockée ; liste vide = valide. `liste` (quand fournie) résout les références internes (Parmi d'un Rang). */
  valider: (condition: C, liste?: ListeConditionsCahier) => string[]
  /**
   * Oui / Non / Inconnu de la Condition sur ce territoire — jamais un quatrième état.
   * `registre`/`liste`/`rangEnCours` sont threadés par le dispatch pour les kinds
   * qui résolvent d'autres Conditions (Parmi d'un Rang, #1656) ; les autres les ignorent.
   */
  evaluer: (condition: C, territoire: Territoire, ctx: ContexteFiltre, registre: RegistreConditions, liste?: ListeConditionsCahier, rangEnCours?: ReadonlySet<ConditionRang>) => ValeurTriFiltre
  /** Les Cellules publiées lues par la Condition, avec leur niveau mesuré. `liste` résout les références internes (Parmi d'un Rang). */
  cellulesLues: (condition: C, liste?: ListeConditionsCahier) => Array<{ cell: FigureCell; level: FigureLevel }>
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
    for (const referencee of lettresReferenceesExpression(condition.parmi ?? '')) {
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
 * Sans `liste`, le Parmi ne peut être ni analysé ni vérifié cyclique : ces
 * motifs restent alors non constatés (l'évaluation rendra Inconnu).
 */
export function motifIncompletRang(
  condition: ConditionRang,
  liste?: ListeConditionsCahier,
  lettrePropre?: string,
): { motif: MotifIncompletRang; message?: string } | null {
  const cellule = condition.cellule as { resource?: unknown } | undefined
  if (!cellule || typeof cellule.resource !== 'string' || !cellule.resource) return { motif: 'indicateur' }
  const parmi = typeof condition.parmi === 'string' ? condition.parmi : ''
  if (!parmi.trim()) return { motif: 'parmi-vide' }
  if (liste) {
    const resolu = parserExpressionLettres<ConditionRegleEntree, FeuilleParmiRang>(
      parmi, liste.entrees, (lettre) => ({ kind: 'predicat', lettre }), { exigerToutesLesLettres: false },
    )
    if (!resolu.ok) return { motif: 'parmi-illisible', message: resolu.erreur.message }
    if (lettrePropre && parmiRenvoieALaCondition(liste, lettrePropre)) return { motif: 'parmi-cycle' }
  }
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
  /** Les Rang en cours de résolution (garde anti-cycle à l'exécution, threadée par l'évaluateur). */
  rangEnCours?: ReadonlySet<ConditionRang>
  registre?: RegistreConditions
}

/**
 * L'UNIQUE résolution du groupe d'un Rang (#1656, reprise nommée de
 * `resoudreGroupeRang` #1638 adaptée au format ADR-0060) : les candidats
 * (tous les territoires au niveau mesuré) filtrés par le « Parmi » — une
 * expression sur les lettres de la liste du Cahier, évaluée pour chaque
 * candidat sur le territoire focal du Modèle par l'évaluateur du registre
 * (jamais une seconde grammaire ni un second évaluateur). « Parmi » vide =
 * aucun filtre ; illisible, lettre absente ou cyclique = erreur nommée et
 * aucun passant, jamais le niveau entier élargi.
 */
export function resoudreGroupeRang(
  condition: ConditionRang,
  liste: ListeConditionsCahier | undefined,
  ctx: ContexteFiltre,
  options: OptionsGroupeRang = {},
): GroupeRangResolu {
  const candidats = ctx.reference.filter((t) => t.type === condition.niveauMesure)
  const texte = typeof condition.parmi === 'string' ? condition.parmi : ''
  if (!texte.trim()) return { candidats, passants: candidats, erreur: null }
  if (!liste) {
    return {
      candidats, passants: [],
      erreur: { message: 'Le groupe « Parmi » du rang ne peut pas être résolu sans la liste des conditions du Cahier.', position: 0 },
    }
  }
  if (options.rangEnCours?.has(condition)) {
    const lettre = options.lettrePropre ?? ''
    return {
      candidats, passants: [],
      erreur: { message: lettre ? rangIncompletLabel(lettre, 'parmi-cycle') : 'Le « Parmi » du rang renvoie au rang lui-même.', position: 0 },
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
  const enCours = new Set<ConditionRang>(options.rangEnCours)
  enCours.add(condition)
  const ctxCandidat: ContexteFiltre = {
    ...ctx,
    territoireFocal: options.territoireFocal ?? ctx.territoireFocal,
    conditionsCahier: liste,
  }
  const passants = candidats.filter((candidat) => evaluerKleene<FeuilleParmiRang>(
    resolu.arbre,
    (feuille) => {
      const entree = liste.entrees[feuille.lettre]
      return entree ? evaluerCondition(entree.condition, candidat, ctxCandidat, registre, liste, enCours) : 'inconnu'
    },
  ) === 'oui')
  return { candidats, passants, erreur: null }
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
  liste?: ListeConditionsCahier,
  rangEnCours?: ReadonlySet<ConditionRang>,
  lettrePropre?: string,
): InfoRang | null {
  const mesure = territoireMesure(territoire, condition.niveauMesure, ctx)
  if (!mesure) return null
  const resolu = resoudreGroupeRang(condition, liste, ctx, {
    territoireFocal: territoire, rangEnCours, registre, lettrePropre,
  })
  if (resolu.erreur) return null
  const passants = resolu.passants
  const indexMesure = passants.findIndex((t) => t.territoire === mesure.territoire)
  if (indexMesure < 0) return { mesure, passants, rangHaut: null, rangBas: null }
  const cohort = ctx.cohorts.get(cleIndexCohorte(condition.cellule, condition.niveauMesure))
  const valeurs: (number | null)[] = []
  const statuts: ValeursAlignees['statuts'][number][] = []
  for (const t of passants) {
    const row = cohort?.rows.get(t.territoire)
    valeurs.push(row?.value ?? null)
    statuts.push(row?.status ?? 'not_available')
  }
  const groupe = passants.map((_, i) => i)
  const alignees = { valeurs, statuts }
  return {
    mesure,
    passants,
    rangHaut: rangMembre(alignees, groupe, indexMesure),
    rangBas: rangMembreDepuisBas(alignees, groupe, indexMesure),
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
  liste?: ListeConditionsCahier,
): { rang: number; total: number } | null {
  if (!condition.cellule?.resource) return null
  const info = infoRang(condition, territoire, ctx, REGISTRE_CONDITIONS, liste ?? ctx.conditionsCahier)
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

function validerRang(condition: ConditionRang, liste?: ListeConditionsCahier): string[] {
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
  } else if (liste) {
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

/** Garde anti-cycle de la verbalisation d'un « Parmi » (#1656) : les lettres de Rang déjà en cours de verbalisation ne se développent pas une seconde fois. */
type ContexteVerbalisationInterne = ContexteVerbalisationFiltre & { rangEnCoursVerbalisation?: ReadonlySet<string> }

function verbaliserParmi(parmi: string, ctx: ContexteVerbalisationFiltre, visitees: ReadonlySet<string>): string {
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
    // Un Rang cyclique ne se verbalise pas en boucle : sa lettre suffit.
    if (entree.condition.kind === 'rang' && visitees.has(lettre)) return lettre
    const prochaines = new Set(visitees)
    if (entree.condition.kind === 'rang') prochaines.add(lettre)
    const sousContexte: ContexteVerbalisationInterne = { ...ctx, rangEnCoursVerbalisation: prochaines }
    return verbaliserCondition(entree.condition, sousContexte) || lettre
  })
}

function cellulesLuesRang(
  condition: ConditionRang,
  liste: ListeConditionsCahier | undefined,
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
  if (liste && typeof condition.parmi === 'string') {
    for (const lettre of lettresReferenceesExpression(condition.parmi)) {
      const entree = liste.entrees[lettre]
      if (!entree) continue
      if (entree.condition.kind === 'rang') {
        for (const lecture of cellulesLuesRang(entree.condition, liste, visitees)) pousse(lecture)
      } else {
        for (const lecture of cellulesLues(entree.condition, liste, visitees)) pousse(lecture)
      }
    }
  }
  return out
}

function cellulesLues(
  condition: ConditionRegleStockee,
  liste: ListeConditionsCahier | undefined,
  visitees: Set<ConditionRang>,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  if (condition.kind === 'rang') return cellulesLuesRang(condition, liste, visitees)
  const entree = entreePour(condition, REGISTRE_CONDITIONS)
  return entree ? entree.cellulesLues(condition, liste) : []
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
    valeurLue: (condition, territoire, ctx) => {
      const lecture = rangDuTerritoire(condition, territoire, ctx)
      return lecture ? regleRangSurLabel(lecture.rang, lecture.total) : null
    },
  },
  clesAutorisees: ['kind', 'cellule', 'niveauMesure', 'parmi', 'comparaison'],
  valider: validerRang,
  evaluer: (condition, territoire, ctx, registre, liste, rangEnCours) => {
    if (!condition.cellule?.resource) return 'inconnu'
    const info = infoRang(condition, territoire, ctx, registre, liste ?? ctx.conditionsCahier, rangEnCours)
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
    const visitees = (ctx as ContexteVerbalisationInterne).rangEnCoursVerbalisation ?? new Set<string>()
    const groupeTexte = verbaliserParmi(condition.parmi, ctx, visitees)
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
 * `liste` (défaut : celle du contexte) résout les références internes — le
 * « Parmi » d'un Rang (#1656) ; `rangEnCours` est la garde anti-cycle
 * threadée par la résolution des groupes.
 */
export function evaluerCondition(
  condition: ConditionRegleStockee,
  territoire: Territoire,
  ctx: ContexteFiltre,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
  liste?: ListeConditionsCahier,
  rangEnCours?: ReadonlySet<ConditionRang>,
): ValeurTriFiltre {
  const entree = entreePour(condition, registre)
  return entree ? entree.evaluer(condition, territoire, ctx, registre, liste ?? ctx.conditionsCahier, rangEnCours) : 'inconnu'
}

/** Les erreurs de forme d'une Condition stockée ; kind inconnu = une erreur nommée. */
export function validerCondition(
  condition: ConditionRegleStockee,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
  liste?: ListeConditionsCahier,
): string[] {
  const entree = entreePour(condition, registre)
  return entree ? entree.valider(condition, liste) : [`Kind de Condition inconnu : « ${String(condition.kind)} ».`]
}

/** Les Cellules lues par une Condition stockée ; kind inconnu = aucune. */
export function cellulesLuesCondition(
  condition: ConditionRegleStockee,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
  liste?: ListeConditionsCahier,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  if (condition.kind === 'rang') return cellulesLuesRang(condition, liste, new Set())
  const entree = entreePour(condition, registre)
  return entree ? entree.cellulesLues(condition, liste) : []
}

/** La valeur lue d'une Condition stockée sur le territoire mesuré ; kind inconnu = aucune. */
export function valeurLueCondition(
  condition: ConditionRegleStockee,
  territoire: Territoire,
  ctx: ContexteFiltre,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
): string | null {
  const entree = entreePour(condition, registre)
  return entree ? entree.editeur.valeurLue(condition, territoire, ctx) : null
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
 * `liste` (défaut : le record lui-même reconverti en liste) résout le
 * « Parmi » des Rang (#1656) : ses Conditions référencées sont lues aussi.
 */
export function cellulesLuesConditions(
  conditions: Record<string, ConditionRegleEntree>,
  registre: RegistreConditions = REGISTRE_CONDITIONS,
  liste?: ListeConditionsCahier,
): Array<{ cell: FigureCell; level: FigureLevel }> {
  const listeEffective = liste ?? { entrees: conditions, allouees: 0 }
  const seen = new Set<string>()
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  for (const lettre of Object.keys(conditions).sort()) {
    for (const lecture of cellulesLuesCondition(conditions[lettre]!.condition, registre, listeEffective)) {
      const key = cleIndexCohorte(lecture.cell, lecture.level)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(lecture)
    }
  }
  return out
}
