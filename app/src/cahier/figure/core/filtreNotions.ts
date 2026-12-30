/**
 * Le filtre de population d'une Figure (#1089, essai propriétaire) : le moteur
 * partagé des Figures (types de l'arbre sérialisé, évaluation à trois valeurs,
 * verbalisation, effets par niveau). Nuage et Barres déclarent chacun comment
 * cet arbre s'applique ; aucune règle propre à un type ne vit ici au-delà de
 * cette mécanique commune.
 *
 * Trois valeurs par territoire : Oui / Non / Inconnu. Une valeur de prédicat
 * absente (Cellule non publiée à ce niveau, Statut sans valeur, ligne absente)
 * est Inconnu. Logique de Kleene : NOT Inconnu = Inconnu, un ET exige chaque
 * enfant définitivement vrai, un OU passe sur un seul vrai définitif. Seul un
 * Oui au sommet inclut ; Non ≠ Inconnu à l'intérieur de l'arbre.
 *
 * Les agrégats filtrés se recalculent sur les membres passants par la loi
 * partagée ADR-0053 (`comparaison/loi.ts`) — jamais une seconde implémentation,
 * jamais un repli sur l'agrégat publié non filtré.
 */

import { celluleTexte, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import {
  combinerValeurs, conditionTriFiltre, evaluerFiltre as evaluerFiltreKleene,
  evaluerFiltreNeutre as evaluerFiltreNeutreKleene, moyennePoolee,
  type ExpressionKleene, type FiltreCondition, type PredicatKleeneBase, type ValeurFiltreCible, type ValeurTriFiltre,
} from '@/comparaison/loi'
import { developperMembresNiveau } from '@/fiche/comparisonContext'
import { TYPES_TERRITOIRE, type Territoire } from '@/payload/types'

import {
  FIGURE_FILTRE_ABSENT_SENTENCE,
  FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL, FIGURE_REASON_ABSENT, FIGURE_REASON_FILTRE_AUCUN_MEMBRE,
  FIGURE_REASON_FILTRE_NON_CALCULABLE, FIGURE_REASON_PUBLICATION, figureFiltreRetenusLabel,
} from '../../content'
import { VALEUR_RELATIVE_TERRITOIRE, attributReference, categoriesReference, indexReference, parTypeEtId } from '../referencesCouleur'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureCell, FigureLevel } from '../types'
import { cleIndexCohorte, resolveCohortValue, type CohortIndexMap } from './cohortes'
// Le registre des Conditions (#1656) : un prédicat Rang se juge et se verbalise
// par l'évaluateur partagé des Règles — import différé à l'usage (fonctions),
// jamais une seconde loi. Le registre importe ce module pour la résolution
// de prédicat : le cycle ne s'active qu'à l'appel.
import {
  REGISTRE_CONDITIONS, cellulesLuesCondition, evaluerCondition,
  verbaliserCondition as verbaliserConditionRang,
} from '../../regles/registreConditions'
import type { FigureModel } from './types'

export { conditionTriFiltre }
export type { FiltreCondition, ValeurFiltreCible, ValeurTriFiltre }

/** L'enveloppe typée du noyau Kleene partagé (`comparaison/loi.ts`) pour l'arbre du Cahier. */
export function evaluerFiltre(
  expr: FiltreExpression,
  resoudre: (predicat: FiltrePredicat) => ValeurTriFiltre,
): ValeurTriFiltre {
  return evaluerFiltreKleene(expr as ExpressionKleene<FiltrePredicat>, resoudre)
}

/** L'enveloppe typée du noyau Kleene/neutre partagé (`comparaison/loi.ts`). */
export function evaluerFiltreNeutre(
  expr: FiltreExpression,
  resoudre: (predicat: FiltrePredicat) => ValeurFiltreCible,
): ValeurFiltreCible {
  return evaluerFiltreNeutreKleene(expr as ExpressionKleene<FiltrePredicat>, resoudre)
}

/* ------------------------------------------------------------ types */

export type FiltreSource =
  | { kind: 'cellule'; cellule: FigureCell; niveau: FigureLevel }
  | { kind: 'reference'; attribut: string; niveau: FigureLevel }
  /**
   * Une Condition Rang du Cahier (#1656 portée propriétaire) : le prédicat
   * est le Rang lui-même, résolu par l'évaluateur du registre (une seule loi
   * Règles/Filtre). `liste` est l'instantané de la liste au moment de la
   * résolution (spec résolue en mémoire, jamais stockée) : le « Parmi » s'y
   * résout sans contexte supplémentaire.
   */
  | {
    kind: 'rang'
    rang: import('../../regles/types').ConditionRang
    lettre: string
    niveau: FigureLevel
    liste: import('../../conditions/listeCahier').ListeConditionsCahier
  }
  /**
   * Condition Territoire (#1665) : aucun niveau mesuré — le territoire est
   * jugé sur son identité propre, jamais sur un ancêtre ni ses membres. La
   * liste choisie voyage en valeurs « dans » (`type:identifiant`).
   */
  | { kind: 'territoire' }

export interface FiltrePredicat {
  kind: 'predicat'
  source: FiltreSource
  condition: FiltreCondition
  /** « ne pas » : la négation survit dans l'arbre sérialisé. */
  neg?: boolean
  /** Condition numérique fraîche, sans borne encore posée : inerte (neutre), jamais verbalisée. */
  libre?: boolean
}

export interface FiltreGroupe {
  kind: 'groupe'
  operateur: 'et' | 'ou'
  enfants: FiltreExpression[]
  neg?: boolean
}

export type FiltreExpression = FiltrePredicat | FiltreGroupe

/* ---------------------------------------------- stockage dans la spec (#1089 revue) */

/** Une condition nommée par sa lettre : source + condition, sans arbre. */
export interface FiltreConditionEntree {
  source: FiltreSource
  condition: FiltreCondition
  /** Numérique fraîche sans borne posée : inerte (« neutre »), hors expression automatique et verbalisation. */
  libre?: boolean
}

/**
 * Le filtre tel que la spec le stocke (#1089 revue) : les conditions par
 * lettre, le texte d'expression TAPÉ VERBATIM par l'auteur, et le drapeau
 * `auto` (vrai tant que l'auteur n'a rien tapé : l'expression suit alors
 * « A ET B ET C… »). L'arbre n'existe qu'au moment de l'évaluation, produit
 * par `resoudreFiltre` — jamais stocké.
 */
export interface FiltreSpecData {
  conditions: Record<string, FiltreConditionEntree>
  expression: string
  auto: boolean
  /**
   * Pourquoi ce filtre ne se résout pas, posé par la seule résolution sur la
   * liste du Cahier (`resoudreFiltreDepuisListe`) : la cause décide du
   * message de la figure (#1654 revue 2). Absent = le filtre est résoluble.
   */
  refus?: GenreRefusFiltre
}

/** Les trois causes d'un filtre irrésoluble : lettre absente de la liste, Condition de niveau, expression illisible. */
export type GenreRefusFiltre = 'lettre-absente' | 'niveau' | 'illisible'

/**
 * La cause pour laquelle un filtre ne se résout pas, ou null s'il se résout.
 * Elle est décidée une seule fois, par `resoudreFiltreDepuisListe`, qui pose
 * `refus` dans tous les cas d'échec : cette lecture ne devine rien.
 */
export function genreRefusFiltre(filtre: FiltreSpecData | undefined): GenreRefusFiltre | null {
  return filtre?.refus ?? null
}

interface ErreurExpressionFiltre {
  message: string
  /** Indice (0-based) dans le texte tapé où le problème se situe. */
  position: number
}

type ResultatParserFiltre =
  | { ok: true; arbre: FiltreExpression }
  | { ok: false; erreur: ErreurExpressionFiltre }

/** L'expression automatique : les lettres actives dans l'ordre, jointes par ET (les libres en sont absentes). */
export function expressionAutomatique(conditions: Record<string, FiltreConditionEntree>): string {
  return Object.keys(conditions)
    .filter((lettre) => !conditions[lettre]!.libre)
    .sort()
    .map((lettre) => lettre.toUpperCase())
    .join(' ET ')
}

interface JetouExpression {
  type: 'lettre' | 'et' | 'ou' | 'non' | 'paren-ouvrante' | 'paren-fermante'
  lettre?: string
  position: number
  /** Le mot tel que tapé (casse conservée pour les réécritures d'expression). */
  mot: string
}

/**
 * Le découpage en jetons d'une expression — l'UNIQUE tokeniseur des lettres
 * (#1654 revue : une seule implémentation, jamais un second balayage).
 * Strict (le parseur) : le premier caractère ou mot inconnu est une erreur
 * positionnée. Tolérant (réécritures sur un brouillon en cours de saisie) :
 * les caractères et mots inconnus sont sautés, les jetons déjà lus restent.
 */
export function decouperJetonsExpression(
  texte: string,
  options: { tolerant?: boolean } = {},
): { jetons: JetouExpression[]; erreur: ErreurExpressionFiltre | null } {
  const jetons: JetouExpression[] = []
  let i = 0
  while (i < texte.length) {
    const caractere = texte.charAt(i)
    if (/\s/.test(caractere)) { i += 1; continue }
    if (caractere === '(') { jetons.push({ type: 'paren-ouvrante', position: i, mot: '(' }); i += 1; continue }
    if (caractere === ')') { jetons.push({ type: 'paren-fermante', position: i, mot: ')' }); i += 1; continue }
    const mot = /^[A-Za-zÀ-ÿ]+/.exec(texte.slice(i))?.[0]
    if (!mot) {
      if (options.tolerant) { i += 1; continue }
      return { jetons, erreur: { message: `Caractère inattendu « ${caractere} » : seuls des lettres, des parenthèses et ET, OU, NON sont possibles.`, position: i } }
    }
    const motMaj = mot.toUpperCase()
    if (motMaj === 'ET' || motMaj === 'AND') jetons.push({ type: 'et', position: i, mot })
    else if (motMaj === 'OU' || motMaj === 'OR') jetons.push({ type: 'ou', position: i, mot })
    else if (motMaj === 'NON' || motMaj === 'NOT') jetons.push({ type: 'non', position: i, mot })
    else if (/^[A-Z]+$/.test(motMaj)) jetons.push({ type: 'lettre', lettre: motMaj, position: i, mot })
    else if (options.tolerant) { i += mot.length; continue }
    else return { jetons, erreur: { message: `Mot « ${mot} » inconnu : écrivez ET, OU, NON ou une lettre de condition.`, position: i } }
    i += mot.length
  }
  return { jetons, erreur: null }
}

/** Les lettres référencées par un texte d'expression, dans l'ordre, sans doublon (tolérant : un brouillon à moitié tapé garde ses lettres lues). */
export function lettresReferenceesExpression(texte: string): string[] {
  const { jetons } = decouperJetonsExpression(texte, { tolerant: true })
  const vues = new Set<string>()
  const out: string[] = []
  for (const jeton of jetons) {
    if (jeton.type !== 'lettre') continue
    const lettre = jeton.lettre ?? jeton.mot.toUpperCase()
    if (vues.has(lettre)) continue
    vues.add(lettre)
    out.push(lettre)
  }
  return out
}

const OPERATEURS_EXPRESSION = new Set(['ET', 'AND', 'OU', 'OR', 'NON', 'NOT'])

function joindreJetonsExpression(mots: readonly string[]): string {
  return mots.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')')
}

/**
 * Retire une lettre de l'expression et nettoie les opérateurs pendants — le
 * texte restant reste lisible. Tolérant (brouillon en cours de saisie).
 */
export function retirerLettreExpression(texte: string, lettre: string): string {
  const { jetons } = decouperJetonsExpression(texte, { tolerant: true })
  const mots = jetons
    .filter((jeton) => jeton.type !== 'lettre' || jeton.lettre !== lettre.toUpperCase())
    .map((jeton) => jeton.mot)
  let change = true
  while (change && mots.length) {
    change = false
    if (OPERATEURS_EXPRESSION.has(mots[0]?.toUpperCase() ?? '')) { mots.shift(); change = true; continue }
    if (OPERATEURS_EXPRESSION.has(mots[mots.length - 1]?.toUpperCase() ?? '')) { mots.pop(); change = true; continue }
    const vide = mots.findIndex((mot, index) => mot === '(' && mots[index + 1] === ')')
    if (vide >= 0) { mots.splice(vide, 2); change = true; continue }
    const contreOuvrante = mots.findIndex((mot, index) =>
      mot === '(' && OPERATEURS_EXPRESSION.has(mots[index + 1]?.toUpperCase() ?? ''))
    if (contreOuvrante >= 0) { mots.splice(contreOuvrante + 1, 1); change = true; continue }
    const contreFermante = mots.findIndex((mot, index) =>
      mot === ')' && OPERATEURS_EXPRESSION.has(mots[index - 1]?.toUpperCase() ?? ''))
    if (contreFermante > 0) { mots.splice(contreFermante - 1, 1); change = true; continue }
    const doubleOperateur = mots.findIndex((mot, index) =>
      index > 0 && OPERATEURS_EXPRESSION.has(mot.toUpperCase())
      && OPERATEURS_EXPRESSION.has(mots[index - 1]?.toUpperCase() ?? ''))
    if (doubleOperateur > 0) { mots.splice(doubleOperateur, 1); change = true; continue }
  }
  return joindreJetonsExpression(mots)
}

/**
 * Renomme des lettres dans l'expression en une seule passe sur les jetons
 * (jamais de réécriture en chaîne qui renommerait deux fois) ; les opérateurs
 * gardent leur casse tapée. Tolérant (brouillon en cours de saisie) : les
 * caractères et mots inconnus sont sautés, donc absents du texte renvoyé.
 */
export function renommerLettresExpression(texte: string, correspondance: ReadonlyMap<string, string>): string {
  const { jetons } = decouperJetonsExpression(texte, { tolerant: true })
  return joindreJetonsExpression(jetons.map((jeton) => {
    if (jeton.type !== 'lettre') return jeton.mot
    const lettre = jeton.lettre ?? jeton.mot.toUpperCase()
    return correspondance.get(lettre) ?? lettre
  }))
}

/** Ajoute une lettre à la fin de l'expression (« X ET L », ou la lettre seule si vide). */
export function ajouterLettreExpression(texte: string, lettre: string): string {
  const base = texte.trim()
  return base ? `${base} ET ${lettre}` : lettre
}

class InterruptionParseur extends Error {
  constructor(public readonly erreur: ErreurExpressionFiltre) { super(erreur.message) }
}

function erreurParseur(message: string, position: number): never {
  throw new InterruptionParseur({ message, position })
}

export interface OptionsParserExpressionLettres {
  /**
   * Vrai (défaut, loi du Filtre) : toute lettre définie non libre doit être
   * utilisée. Faux pour une Règle et une Branche de Choix (#1630, décision
   * propriétaire revue #1635), qui combinent librement un sous-ensemble de
   * leurs Conditions.
   */
  exigerToutesLesLettres?: boolean
}

export type ResultatParserLettres<T> =
  | { ok: true; arbre: T }
  | { ok: false; erreur: ErreurExpressionFiltre }

/**
 * Le parseur d'expression à lettres (#1089 revue), généralisé par #1630 en
 * noyau partagé : lettres de conditions, parenthèses, et les opérateurs
 * ET/AND, OU/OR, NON/NOT indifféremment en français ou en anglais, toute
 * casse. Précedence NON > ET > OU. Chaque refus est positionné dans le texte
 * tapé : parenthèse en trop ou manquante, lettre inconnue, condition
 * inutilisée (sauf option), expression vide, opérateur final. La fabrique
 * `feuille` donne le nœud de chaque lettre : le Filtre y met son prédicat,
 * la Règle sa lettre — un seul parseur, jamais un second.
 */
export function parserExpressionLettres<F, P extends PredicatKleeneBase>(
  texte: string,
  conditions: Record<string, F>,
  feuille: (lettre: string, entree: F) => P,
  options: OptionsParserExpressionLettres = {},
): ResultatParserLettres<ExpressionKleene<P>> {
  if (!texte.trim()) {
    return { ok: false, erreur: { message: 'Expression vide : écrivez au moins une lettre de condition.', position: 0 } }
  }
  try {
    const { jetons, erreur: erreurJetons } = decouperJetonsExpression(texte)
    if (erreurJetons) erreurParseur(erreurJetons.message, erreurJetons.position)

    let index = 0
    const utilisees = new Set<string>()
    const actuel = (): JetouExpression | undefined => jetons[index]

    // Borne de profondeur (#1089 revue S3) : au-delà, refus positionné — jamais
    // d'erreur de pile (RangeError) sur un texte tapé hostile ou maladroit.
    const PROFONDEUR_MAX_EXPRESSION = 100
    let profondeur = 0
    const aprofondir = (position: number): void => {
      profondeur += 1
      if (profondeur > PROFONDEUR_MAX_EXPRESSION) {
        erreurParseur('Expression trop imbriquée : simplifiez les parenthèses et les négations.', position)
      }
    }
    const retrecir = (): void => { profondeur -= 1 }

    const nie = (expr: ExpressionKleene<P>): ExpressionKleene<P> => {
      const copie = { ...expr }
      // `neg` est en lecture seule dans le type générique du noyau : la copie
      // de travail l’expose en mutable, sans changer le nœud rendu.
      const mutable = copie as { neg?: boolean }
      if (mutable.neg) delete mutable.neg
      else mutable.neg = true
      return copie
    }

    function parseOu(positionFin: number): ExpressionKleene<P> {
      const enfants = [parseEt(positionFin)]
      while (actuel()?.type === 'ou') {
        const operateur = jetons[index++]!
        enfants.push(parseEt(operateur.position))
      }
      return enfants.length === 1 ? enfants[0]! : { kind: 'groupe', operateur: 'ou', enfants }
    }
    function parseEt(positionFin: number): ExpressionKleene<P> {
      const enfants = [parseNon(positionFin)]
      while (actuel()?.type === 'et') {
        const operateur = jetons[index++]!
        enfants.push(parseNon(operateur.position))
      }
      return enfants.length === 1 ? enfants[0]! : { kind: 'groupe', operateur: 'et', enfants }
    }
    function parseNon(positionFin: number): ExpressionKleene<P> {
      const jeton = actuel()
      if (jeton?.type === 'non') {
        index += 1
        aprofondir(jeton.position)
        const interne = parseNon(jeton.position)
        retrecir()
        return nie(interne)
      }
      return parsePrimaire(positionFin)
    }
    function parsePrimaire(positionFin: number): ExpressionKleene<P> {
      const jeton = actuel()
      if (!jeton) erreurParseur('Expression incomplète : un opérateur attend une condition derrière lui.', positionFin)
      if (jeton.type === 'paren-ouvrante') {
        index += 1
        if (actuel()?.type === 'paren-fermante') {
          erreurParseur('Parenthèses vides : écrivez une condition entre elles.', actuel()!.position)
        }
        aprofondir(jeton.position)
        const interne = parseOu(jeton.position)
        retrecir()
        if (actuel()?.type !== 'paren-fermante') {
          erreurParseur('Parenthèse manquante : celle-ci n’est jamais fermée.', jeton.position)
        }
        index += 1
        return interne
      }
      if (jeton.type === 'paren-fermante') erreurParseur('Parenthèse fermante en trop.', jeton.position)
      if (jeton.type === 'lettre') {
        const lettre = jeton.lettre!
        const entree = conditions[lettre]
        if (!entree) erreurParseur(`Condition ${lettre} inconnue : elle n’est pas dans la liste des conditions.`, jeton.position)
        utilisees.add(lettre)
        index += 1
        return feuille(lettre, entree)
      }
      return erreurParseur('Un opérateur ne peut pas commencer une condition.', jeton.position)
    }

    const arbre = parseOu(0)
    const reste = actuel()
    if (reste) {
      if (reste.type === 'paren-fermante') erreurParseur('Parenthèse fermante en trop.', reste.position)
      erreurParseur('Opérateur manquant entre deux conditions.', reste.position)
    }
    const inutilisees = Object.keys(conditions)
      .filter((lettre) => !(conditions[lettre] as { libre?: boolean } | undefined)?.libre)
      .map((lettre) => lettre.toUpperCase())
      .filter((lettre) => !utilisees.has(lettre))
      .sort()
    if ((options.exigerToutesLesLettres ?? true) && inutilisees.length) {
      // La lettre manquante se pointe en fin du texte tapé (#1089 revue nits) :
      // c'est là qu'elle s'ajoute — jamais une position 0 arbitraire.
      erreurParseur(`Condition${inutilisees.length > 1 ? 's' : ''} inutilisée${inutilisees.length > 1 ? 's' : ''} dans l’expression : ${inutilisees.join(', ')}.`, texte.length)
    }
    return { ok: true, arbre }
  } catch (e) {
    if (e instanceof InterruptionParseur) return { ok: false, erreur: e.erreur }
    throw e
  }
}

/**
 * Le parseur du Filtre de population : le noyau partagé ci-dessus avec la
 * feuille « prédicat » du Filtre. Comportement et refus inchangés (#1630 :
 * extraction du noyau, jamais une seconde grammaire).
 */
export function parserExpressionFiltre(
  texte: string,
  conditions: Record<string, FiltreConditionEntree>,
  options: OptionsParserExpressionLettres = {},
): ResultatParserFiltre {
  const resolu = parserExpressionLettres(texte, conditions, (_lettre, entree) => ({
    kind: 'predicat' as const,
    source: entree.source,
    condition: entree.condition,
    ...(entree.libre ? { libre: true } : {}),
  }), options)
  return resolu.ok
    ? { ok: true, arbre: resolu.arbre as unknown as FiltreExpression }
    : resolu
}

/**
 * Résout le stockage de la spec en arbre évaluable : en mode auto,
 * l'expression suit les conditions ; tapée une fois (`auto: false`), le
 * texte verbatim fait foi. Aucune condition = aucun filtre, aucune erreur.
 */
export function resoudreFiltre(
  filtre: FiltreSpecData | null | undefined,
): { arbre: FiltreExpression | null; erreur: ErreurExpressionFiltre | null } {
  if (!filtre) return { arbre: null, erreur: null }
  const actives = Object.keys(filtre.conditions ?? {}).some((lettre) => !filtre.conditions[lettre]!.libre)
  if (!actives) {
    // Aucune condition active : aucun filtre — SAUF une expression tapée qui
    // nomme des lettres absentes des conditions résolues (#1654 revue) : elle
    // se résout en erreur nommée, jamais en population entière élargie.
    if (filtre.auto || !filtre.expression?.trim()) return { arbre: null, erreur: null }
  }
  const texte = filtre.auto ? expressionAutomatique(filtre.conditions) : (filtre.expression ?? '')
  const resolu = parserExpressionFiltre(texte, filtre.conditions)
  return resolu.ok ? { arbre: resolu.arbre, erreur: null } : { arbre: null, erreur: resolu.erreur }
}

/**
 * Le cumul des filtres de Barres (#1453) : l'effectif d'un segment est le
 * filtre de figure ET le filtre de sa sous-barre, combinés sous UN groupe « et »
 * synthétique — puis évalués par le même moteur Kleene/neutre qu'un arbre
 * unique. Aucun second évaluateur, aucune sémantique de remplacement : un
 * inconnu dans une couche rend le ET inconnu (exclu des retenus), un prédicat
 * sans effet pour la cible y vaut « neutre » chez son parent comme toujours.
 * Une couche absente, vide ou entièrement libre ne change rien à l'autre.
 */
export function combinerFiltresEt(
  arbreFigure: FiltreExpression | null | undefined,
  arbreBarre: FiltreExpression | null | undefined,
): FiltreExpression | null {
  const figure = arbreFigure && !filtreVide(arbreFigure) ? arbreFigure : null
  const barre = arbreBarre && !filtreVide(arbreBarre) ? arbreBarre : null
  if (!figure) return barre
  if (!barre) return figure
  return { kind: 'groupe', operateur: 'et', enfants: [figure, barre] }
}

/** Les prédicats des conditions stockées, dans l'ordre des lettres — jamais conditionnés par la validité de l'expression. */
function predicatsSpecFiltre(filtre: FiltreSpecData | null | undefined): FiltrePredicat[] {
  if (!filtre) return []
  return Object.keys(filtre.conditions).sort()
    .map((lettre) => {
      const entree = filtre.conditions[lettre]!
      return {
        kind: 'predicat' as const, source: entree.source, condition: entree.condition,
        ...(entree.libre ? { libre: true } : {}),
      }
    })
}

/** Rang des niveaux dans la chaîne territoriale : commune ⊂ EPCI ⊂ département ⊂ région. */
export function rangNiveau(niveau: FigureLevel): number { return TYPES_TERRITOIRE.indexOf(niveau) }

/* ------------------------------------------------------------ évaluation pure */

/** Une condition « dans » sans aucune valeur choisie : inerte comme une libre (#1089 revue S6). */
export function predicatDansVide(predicat: FiltrePredicat): boolean {
  return predicat.condition.kind === 'dans' && predicat.condition.valeurs.length === 0
}

/** Vrai quand l'arbre ne porte aucun prédicat actif (libres et « dans » vides compris) : absent = aucun filtre. */
export function filtreVide(expr: FiltreExpression | null | undefined): boolean {
  if (!expr) return true
  if (expr.kind === 'predicat') return expr.libre === true || predicatDansVide(expr)
  return expr.enfants.every((enfant) => filtreVide(enfant))
}

/** Tous les prédicats dans l'ordre de l'arbre. */
export function predicatsFiltre(expr: FiltreExpression | null | undefined): FiltrePredicat[] {
  if (!expr) return []
  if (expr.kind === 'predicat') return [expr]
  return expr.enfants.flatMap((enfant) => predicatsFiltre(enfant))
}

export function lecturesFiltre(filtre: FiltreSpecData | null | undefined): Array<{ cell: FigureCell; level: FigureLevel }> {
  const seen = new Set<string>()
  const out: Array<{ cell: FigureCell; level: FigureLevel }> = []
  const pousse = (cell: FigureCell, level: FigureLevel): void => {
    const key = cleIndexCohorte(cell, level)
    if (seen.has(key)) return
    seen.add(key)
    out.push({ cell, level })
  }
  for (const predicat of predicatsSpecFiltre(filtre)) {
    if (predicat.source.kind === 'cellule') {
      pousse(predicat.source.cellule, predicat.source.niveau)
    } else if (predicat.source.kind === 'rang') {
      // Le plan du Rang : son indicateur ET les Cellules de son « Parmi »
      // (même loi que les Règles, jamais une seconde énumération).
      for (const lecture of cellulesLuesCondition(predicat.source.rang, predicat.source.liste)) {
        pousse(lecture.cell, lecture.level)
      }
    }
  }
  return out
}

/** Les niveaux de conditions plus fins que la cible : les niveaux candidats d'un recalcul. */
export function niveauxMembresFiltre(filtre: FiltreSpecData | null | undefined, niveauCible: FigureLevel): FigureLevel[] {
  const niveaux = new Set<FigureLevel>()
  for (const predicat of predicatsSpecFiltre(filtre)) {
    // Territoire (#1665) : aucun niveau mesuré, il ne requiert aucun membre.
    if (predicat.source.kind === 'territoire') continue
    if (rangNiveau(predicat.source.niveau) < rangNiveau(niveauCible)) niveaux.add(predicat.source.niveau)
  }
  return [...niveaux]
}

/* ------------------------------------------------------------ effets */

export type EffetFiltre = 'inclusion' | 'membres' | 'aucun'

export interface ContexteFiltre {
  reference: readonly Territoire[]
  cohorts: CohortIndexMap
  discovery: readonly FigureDiscoveryResource[]
  /**
   * Le territoire focal du Cahier (#1463), TOUJOURS explicite (revue round 3 :
   * territoire ou null) : la catégorie relative d'un prédicat se résout sur
   * LUI (même résolveur du registre que les candidats). Null (Cahier sans
   * territoire) ⇒ la part relative est Inconnu — jamais un repli silencieux
   * sur le candidat.
   */
  territoireFocal: Territoire | null
  /**
   * La liste des Conditions du Cahier (#1656) : le « Parmi » d'une Condition
   * Rang est une expression sur ses lettres, résolue par l'évaluateur du
   * registre — threadé explicitement par le seul constructeur des contextes
   * de Règles (`contexteEvaluationRegles`). Absent = un Rang à Parmi non vide
   * est Inconnu, jamais résolu contre une autre liste.
   */
  conditionsCahier?: import('../../conditions/listeCahier').ListeConditionsCahier
}

/**
 * Index territorial construit UNE fois par référence (revue #1089 item 2) :
 * identités par type, chaînes d'ancêtres mémoïsées, expansions mémoïsées.
 * La chaîne suit les champs du territoire — commune → EPCI → département →
 * région quand la ligne département pointe sa région, et la région unique de
 * la référence quand il n'y en a qu'une (l'invariant produit actuel). Jamais
 * la première région de la liste rattachée à tous : sans lien porté par les
 * données, aucun ancêtre région n'est inventé.
 */
interface IndexTerritoiresFiltre {
  parTypeId: ReadonlyMap<string, Territoire>
  regions: readonly Territoire[]
  chaines: Map<string, Territoire[]>
  descendants: Map<string, Territoire[]>
}

const indexParReference = new WeakMap<readonly Territoire[], IndexTerritoiresFiltre>()

export function indexDe(reference: readonly Territoire[]): IndexTerritoiresFiltre {
  const existant = indexParReference.get(reference)
  if (existant) return existant
  const index: IndexTerritoiresFiltre = {
    parTypeId: new Map(reference.map((t) => [`${t.type}:${t.territoire}`, t])),
    regions: reference.filter((t) => t.type === 'region'),
    chaines: new Map(),
    descendants: new Map(),
  }
  indexParReference.set(reference, index)
  return index
}

function chaineDe(territoire: Territoire, index: IndexTerritoiresFiltre): Territoire[] {
  const cle = `${territoire.type}:${territoire.territoire}`
  const memo = index.chaines.get(cle)
  if (memo) return memo
  const chaine: Territoire[] = [territoire]
  const ajoute = (type: string, id: string | null | undefined): Territoire | null => {
    if (!id) return null
    const trouve = index.parTypeId.get(`${type}:${id}`)
    if (trouve && !chaine.includes(trouve)) chaine.push(trouve)
    return trouve ?? null
  }
  const regionViaDepartement = (departement: Territoire | null): void => {
    if (departement && departement.departement && departement.departement !== departement.territoire) {
      ajoute('region', departement.departement)
    }
  }
  if (territoire.type === 'commune') {
    ajoute('epci', territoire.epci)
    regionViaDepartement(ajoute('departement', territoire.departement))
  } else if (territoire.type === 'epci') {
    regionViaDepartement(ajoute('departement', territoire.departement))
  } else if (territoire.type === 'departement') {
    regionViaDepartement(territoire)
  }
  if (!chaine.some((t) => t.type === 'region') && index.regions.length === 1) {
    chaine.push(index.regions[0]!)
  }
  index.chaines.set(cle, chaine)
  return chaine
}

/** L'ancêtre (ou soi-même) d'un candidat au niveau demandé, ou null — voir `contrepartieAuNiveau`. */
export function ancetreAuNiveau(candidat: Territoire, niveau: FigureLevel, reference: readonly Territoire[]): Territoire | null {
  return contrepartieAuNiveau(candidat, niveau, reference)
}

function regionUniqueDeDepartement(
  departement: Territoire | null,
  index: IndexTerritoiresFiltre,
): Territoire | null {
  if (!departement) return null
  if (departement.departement && departement.departement !== departement.territoire) {
    const liee = index.parTypeId.get(`region:${departement.departement}`)
    if (liee) return liee
  }
  return index.regions.length === 1 ? index.regions[0]! : null
}

/**
 * L'UNIQUE résolution de relation du filtre (#1089 revue) : la contrepartie
 * d'un territoire au niveau mesuré, construite depuis l'index de la
 * référence — champs `epci`/`departement` des territoires, expansion
 * partagée `developperMembresNiveau` (via `descendantsAuNiveau`) pour les
 * portées. Même niveau = soi-même. Plus grossier = l'ancêtre unique porté
 * par les champs ; un EPCI à cheval sur plusieurs départements n'a pas
 * d'ancêtre département unique (mais peut garder une région unique quand
 * ses départements y pointent tous). Région : lien département → région
 * réel, ou l'unique région de la référence — jamais la première d'une
 * liste multi-régions. Plus fin que le territoire = pas d'ancêtre (les
 * membres relèvent du chemin d'expansion, pas d'ici). Introuvable ou
 * ambigu = null : l'appelant rend le prédicat `neutre` pour cette unité.
 */
export function contrepartieAuNiveau(
  territoire: Territoire,
  niveauMesure: FigureLevel,
  reference: readonly Territoire[],
): Territoire | null {
  const index = indexDe(reference)
  if (niveauMesure === territoire.type) {
    return index.parTypeId.get(`${territoire.type}:${territoire.territoire}`) ?? territoire
  }
  if (rangNiveau(niveauMesure) < rangNiveau(territoire.type as FigureLevel)) return null
  if (territoire.type === 'epci' && (niveauMesure === 'departement' || niveauMesure === 'region')) {
    const departements = new Set<string>()
    for (const commune of descendantsAuNiveau(territoire, 'commune', reference)) {
      if (commune.departement) departements.add(commune.departement)
    }
    if (departements.size > 1) {
      if (niveauMesure === 'departement') return null
      const regions = new Set<string>()
      for (const id of departements) {
        const region = regionUniqueDeDepartement(index.parTypeId.get(`departement:${id}`) ?? null, index)
        if (!region) return null
        regions.add(region.territoire)
      }
      return regions.size === 1 ? index.parTypeId.get(`region:${[...regions][0]!}`) ?? null : null
    }
    if (departements.size === 1 && niveauMesure === 'departement') {
      return index.parTypeId.get(`departement:${[...departements][0]!}`) ?? null
    }
  }
  const candidats = chaineDe(territoire, index).filter((t) => t.type === niveauMesure)
  const uniques = new Map(candidats.map((t) => [t.territoire, t]))
  return uniques.size === 1 ? [...uniques.values()][0]! : null
}

/**
 * Les territoires au niveau demandé qui appartiennent à la cible. Hors région,
 * l'expansion partagée de la fiche (`developperMembresNiveau`) fait foi — pas
 * de seconde implémentation. Pour une cible région, son cas spécial (« tous
 * les candidats ») suppose la référence mono-région et réattacherait la
 * première région à tous : l'appartenance suit alors la chaîne portée par les
 * données (département → région, repli mono-région ci-dessus).
 */
export function descendantsAuNiveau(cible: Territoire, niveau: FigureLevel, reference: readonly Territoire[]): Territoire[] {
  const index = indexDe(reference)
  const cle = `${cible.type}:${cible.territoire}|${niveau}`
  const memo = index.descendants.get(cle)
  if (memo) return memo
  let out: Territoire[]
  if (cible.type === 'region') {
    out = reference.filter((t) =>
      t.type === niveau && chaineDe(t, index).some((a) => a.type === 'region' && a.territoire === cible.territoire))
  } else {
    const ids = new Set(developperMembresNiveau(
      [{ territory_type: cible.type, territory_id: cible.territoire }], reference, niveau,
    ).map((membre) => membre.territory_id))
    out = reference.filter((t) => t.type === niveau && ids.has(t.territoire))
  }
  index.descendants.set(cle, out)
  return out
}

export function resoudrePredicatSurTerritoire(
  predicat: FiltrePredicat,
  territoire: Territoire,
  ctx: ContexteFiltre,
  parId: ReadonlyMap<string, Territoire>,
  /** Catégories focales relatives déjà résolues, par attribut (#1463) : résolues UNE fois par analyse/compte. */
  cacheRelatif?: Map<string, string | null>,
): ValeurTriFiltre {
  const { source, condition } = predicat
  if (source.kind === 'rang') {
    // Un Rang se juge par l'évaluateur du registre (même loi que les Règles) :
    // le territoire passé est déjà la mesure (soi-même ou l'ancêtre résolu par
    // l'appelant), le focal reste celui du contexte — le territoire du Cahier.
    return evaluerCondition(source.rang, territoire, ctx, source.liste, REGISTRE_CONDITIONS, source.lettre)
  }
  if (source.kind === 'territoire') {
    // Condition Territoire (#1665) : identité propre du territoire. Identité
    // inconnue (aucun identifiant porté, type inconnu) = Inconnu, jamais
    // Non — même garde que les autres kinds (valeur absente = Inconnu).
    if (condition.kind !== 'dans') return 'inconnu'
    if (!territoire.territoire || !(TYPES_TERRITOIRE as readonly string[]).includes(territoire.type)) return 'inconnu'
    return condition.valeurs.includes(parTypeEtId(territoire.type, territoire.territoire)) ? 'oui' : 'non'
  }
  if (source.kind === 'reference') {
    const attribut = attributReference(source.attribut)
    if (!attribut) return 'inconnu'
    const categorie = attribut.resolve(territoire, parId)
    if (!categorie) return 'inconnu'
    if (condition.kind !== 'dans' || !condition.valeurs.includes(VALEUR_RELATIVE_TERRITOIRE)) {
      return conditionTriFiltre(condition, categorie.key)
    }
    // Prédicat relatif (#1463) : un fixe qui matche passe toujours ; sinon la
    // part relative compare à la catégorie du territoire focal — focal absent
    // ou sans catégorie résolue ⇒ Inconnu, jamais Non.
    if (condition.valeurs.some((v) => v !== VALEUR_RELATIVE_TERRITOIRE && v === categorie.key)) return 'oui'
    const focal = ctx.territoireFocal
    if (!focal) return 'inconnu'
    let cleFocale = cacheRelatif?.get(attribut.key)
    if (cleFocale === undefined) {
      cleFocale = attribut.resolve(focal, parId)?.key ?? null
      cacheRelatif?.set(attribut.key, cleFocale)
    }
    if (cleFocale === null) return 'inconnu'
    return cleFocale === categorie.key ? 'oui' : 'non'
  }
  const lecture = resolveCohortValue(source.cellule, source.niveau, territoire.territoire, ctx.cohorts)
  if (lecture.value === null) return 'inconnu'
  return conditionTriFiltre(condition, lecture.value)
}

/**
 * Le compte retenu d'UNE condition seule (#1089 retour 5), au niveau mesuré,
 * sur les candidats fournis : la MÊME résolution de prédicat que la figure
 * (`resoudrePredicatSurTerritoire`), jamais un second compteur. Une condition
 * libre (inerte) ne retient rien à dire : null.
 */
export function compterRetenusCondition(
  entree: FiltreConditionEntree,
  candidats: readonly Territoire[],
  ctx: ContexteFiltre,
): { retenus: number; total: number } | null {
  const predicat: FiltrePredicat = { kind: 'predicat', source: entree.source, condition: entree.condition }
  if (entree.libre || predicatDansVide(predicat)) return null
  const parId = indexDe(ctx.reference).parTypeId
  const cacheRelatif = new Map<string, string | null>()
  let retenus = 0
  for (const candidat of candidats) {
    if (resoudrePredicatSurTerritoire(predicat, candidat, ctx, parId, cacheRelatif) === 'oui') retenus += 1
  }
  return { retenus, total: candidats.length }
}

export interface AnalyseFiltreCible {
  /** `aucun` : arbre absent, vide ou sans effet pour cette cible (valeurs publiées intactes). */
  effet: EffetFiltre
  /**
   * L'arbre évalué pour cette cible (complet, jamais élagué — les prédicats
   * sans effet y valent « neutre ») ; null quand l'effet est `aucun`.
   */
  exprElaguee: FiltreExpression | null
  /** Niveau des candidats membres ; null quand aucun effet. */
  niveauCandidats: FigureLevel | null
  candidats: readonly Territoire[]
  /** Les candidats dont l'évaluation est définitivement vraie. */
  passants: readonly Territoire[]
  /**
   * Nuage seulement : la ligne est hors population (cachée, jamais comptée
   * non tracée) — décidé par la MÊME évaluation que les passants : aucun
   * candidat définitivement Oui. Règle d'essai : Non comme Inconnu excluent
   * au sommet (NOT Inconnu = Inconnu n'inclut jamais) ; seule l'incomputabilité
   * du RECALCUL (passants présents) laisse une absence honnête.
   */
  exclus: boolean
}

export function membresAuNiveau(
  filtre: FiltreExpression | null | undefined,
  cible: Territoire,
  niveau: FigureLevel,
  ctx: ContexteFiltre,
): { candidats: Territoire[]; passants: Territoire[] } {
  const candidats = descendantsAuNiveau(cible, niveau, ctx.reference)
  if (!filtre || filtreVide(filtre)) return { candidats, passants: candidats }
  const parId = indexDe(ctx.reference).parTypeId
  const cacheRelatif = new Map<string, string | null>()
  const applicable = (predicat: FiltrePredicat) => !predicat.libre && !predicatDansVide(predicat)
  const resoudrePour = (candidat: Territoire) => (predicat: FiltrePredicat): ValeurFiltreCible => {
    if (!applicable(predicat)) return 'neutre'
    // Territoire (#1665) : aucun niveau mesuré — jugé sur le candidat lui-même.
    if (predicat.source.kind === 'territoire') {
      return resoudrePredicatSurTerritoire(predicat, candidat, ctx, parId, cacheRelatif)
    }
    const niveauPredicat = predicat.source.niveau
    if (niveauPredicat === candidat.type) {
      return resoudrePredicatSurTerritoire(predicat, candidat, ctx, parId, cacheRelatif)
    }
    if (rangNiveau(niveauPredicat) > rangNiveau(candidat.type as FigureLevel)) {
      const ancetre = contrepartieAuNiveau(candidat, niveauPredicat, ctx.reference)
      return ancetre
        ? resoudrePredicatSurTerritoire(predicat, ancetre, ctx, parId, cacheRelatif)
        : 'neutre'
    }
    // Plus fin que le membre : aucun effet d'appartenance, jamais une exclusion.
    return 'neutre'
  }
  const passants = candidats.filter((candidat) => {
    const evaluation = evaluerFiltreNeutre(filtre, resoudrePour(candidat))
    return evaluation === 'oui' || evaluation === 'neutre'
  })
  return { candidats, passants }
}

/**
 * Recalcule la valeur d'une Cellule sur les membres passants — décision
 * propriétaire (#1089 revue §1) : UNIQUEMENT par la Moyenne poolée de la loi
 * partagée, depuis les composantes servies. Si un passant MESURÉ ne les porte
 * pas, l'agrégat est ABSENT avec la raison honnête — jamais une moyenne
 * devinée, jamais la valeur publiée en repli ; un passant supprimé ou non
 * disponible est inéligible et écarté par la loi (S5).
 */
export function recalculerValeurSurPassants(
  cell: FigureCell,
  analyse: AnalyseFiltreCible,
  ctx: ContexteFiltre,
): { valeur: number | null; raison: string | null; eligibles: number } {
  if (!analyse.niveauCandidats || analyse.passants.length === 0) {
    return { valeur: null, raison: FIGURE_REASON_FILTRE_AUCUN_MEMBRE, eligibles: 0 }
  }
  const niveau = analyse.niveauCandidats
  const cohort = ctx.cohorts.get(cleIndexCohorte(cell, niveau))
  if (!cohort) {
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason, eligibles: 0 }
  }
  if (cohort.availability.status !== 'available') {
    // La Cellule n'est pas publiée au niveau membre (ou sa forme n'y est pas
    // prise en charge) : il n'y a rien à calculer du tout - la raison honnête
    // est celle de la lecture, jamais « non calculable pour un sous-ensemble ».
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason, eligibles: 0 }
  }
  // Ressource valeur (non composable) : la Combinaison déclarée par le
  // producteur, lue par la loi une seule fois sur les passants.
  if (cohort.combinaison) {
    const indices = new Map(analyse.candidats.map((candidat, index) => [candidat.territoire, index]))
    const valeurs = analyse.candidats.map((candidat) => {
      const ligne = cohort.rows.get(candidat.territoire)
      return ligne?.value ?? null
    })
    const statuts = analyse.candidats.map((candidat) =>
      cohort.rows.get(candidat.territoire)?.status ?? 'not_available')
    const groupe = analyse.passants
      .map((passant) => indices.get(passant.territoire))
      .filter((index): index is number => index !== undefined)
    const statistique = combinerValeurs(
      { valeurs, statuts }, groupe, cohort.combinaison,
    )
    if (statistique.valeur === null) {
      return { valeur: null, raison: FIGURE_REASON_ABSENT, eligibles: statistique.eligibles }
    }
    return { valeur: statistique.valeur, raison: null, eligibles: statistique.eligibles }
  }
  // Aligné sur la loi (#1089 revue S5) : seuls les passants MESURÉS doivent
  // porter leurs composantes ; un passant supprimé ou non disponible est
  // simplement inéligible - la poolée l'écarte, il ne voide pas l'agrégat.
  const toutesComposantes = analyse.passants.every((passant) => {
    const ligne = cohort.rows.get(passant.territoire)
    if ((ligne?.status ?? 'not_available') !== 'measured') return true
    return typeof ligne?.numerateur === 'number' && Number.isFinite(ligne.numerateur)
      && typeof ligne?.denominateur === 'number' && Number.isFinite(ligne.denominateur)
  })
  if (!toutesComposantes) {
    return { valeur: null, raison: FIGURE_REASON_FILTRE_NON_CALCULABLE, eligibles: 0 }
  }
  const groupe: number[] = []
  const numerateurs: (number | null)[] = []
  const denominateurs: (number | null)[] = []
  const statutsLus: Array<'measured' | 'suppressed' | 'not_available' | 'unsupported' | 'not_published'> = []
  const indicesPassants = new Set(analyse.passants.map((t) => t.territoire))
  analyse.candidats.forEach((candidat, index) => {
    const ligne = cohort.rows.get(candidat.territoire)
    statutsLus.push(ligne?.status ?? 'not_available')
    numerateurs.push(typeof ligne?.numerateur === 'number' ? ligne.numerateur : null)
    denominateurs.push(typeof ligne?.denominateur === 'number' ? ligne.denominateur : null)
    if (indicesPassants.has(candidat.territoire)) groupe.push(index)
  })
  const statistique = moyennePoolee(
    { numerateurs, denominateurs, statuts: statutsLus }, groupe, cohort.echelle ?? 1,
  )
  if (statistique.valeur === null) {
    const lecture = resolveCohortValue(cell, niveau, analyse.passants[0]!.territoire, ctx.cohorts)
    return { valeur: null, raison: lecture.reason ?? FIGURE_REASON_ABSENT, eligibles: statistique.eligibles }
  }
  return { valeur: statistique.valeur, raison: null, eligibles: statistique.eligibles }
}

export interface ContexteVerbalisationFiltre {
  discovery: readonly FigureDiscoveryResource[]
  reference: readonly Territoire[]
  /** La liste des Conditions du Cahier (#1656) : la verbalisation du « Parmi » d'un Rang nomme ses Conditions. */
  conditionsCahier?: import('../../conditions/listeCahier').ListeConditionsCahier
}

const FORMAT_NOMBRE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
function nombreTexte(valeur: number): string { return FORMAT_NOMBRE.format(valeur) }

function libellePredicatFiltre(predicat: FiltrePredicat, ctx: ContexteVerbalisationFiltre): string {
  const { source, condition } = predicat
  if (source.kind === 'rang') {
    // La verbalisation du registre (indicateur, comparaison, « Parmi »),
    // en fragment minuscule comme les autres prédicats du Filtre.
    return minuscule(verbaliserConditionRang(source.rang, { ...ctx, conditionsCahier: source.liste }))
  }
  if (source.kind === 'territoire') {
    // Condition Territoire (#1665) : les noms choisis, résolus dans la
    // référence chargée — jamais les identifiants bruts. Au-delà de trois,
    // le reste se compte (« et 2 autres territoires »), jamais énuméré.
    if (condition.kind !== 'dans') return FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
    const parCle = indexReference(ctx.reference)
    const noms = condition.valeurs
      .map((cle) => parCle.get(cle)?.nom)
      .filter((nom): nom is string => Boolean(nom))
    if (!noms.length) return FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
    const montres = noms.slice(0, 3)
    // Le reste se compte sur les noms RÉSOLUS montrés/non montrés, jamais sur
    // la liste brute (un identifiant absent de la référence n'est ni montré ni compté).
    const reste = noms.length - montres.length
    if (reste > 0) {
      return `${montres.join(', ')} et ${reste} autre${reste > 1 ? 's' : ''} territoire${reste > 1 ? 's' : ''}`
    }
    return montres.join(' ou ')
  }
  if (source.kind === 'reference') {
    const attribut = attributReference(source.attribut)
    // Repli générique honnête (revue item 6) : jamais le code brut dans le texte lecteur.
    const nom = attribut?.label ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
    if (condition.kind !== 'dans') return nom
    const parCle = new Map<string, string>()
    if (attribut) {
      for (const categorie of categoriesReference(attribut, ctx.reference, source.niveau)) parCle.set(categorie.key, categorie.label)
    }
    const labels = condition.valeurs.map((cle) =>
      cle === VALEUR_RELATIVE_TERRITOIRE
        // Prédicat relatif (#1463) : son libellé en toutes lettres, jamais le sentinelle ;
        // fragment minuscule quand il est joint aux autres catégories.
        ? minuscule(attribut?.libelleRelatif ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL)
        : parCle.get(cle) ?? ctx.reference.find((t) => t.territoire === cle)?.nom ?? FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL)
    // Relatif seul : le libellé relatif EST le fragment (« Même EPCI que le territoire »),
    // sans répéter le nom de l'attribut devant.
    if (condition.valeurs.length === 1 && condition.valeurs[0] === VALEUR_RELATIVE_TERRITOIRE) {
      return minuscule(attribut?.libelleRelatif ?? labels[0]!)
    }
    // Fragments en minuscule ; le sous-titre capitalise son seul début de phrase.
    if (attribut?.categoriesSeules) return minuscule(labels.join(' ou '))
    return minuscule(`${nom} : ${labels.join(' ou ')}`)
  }
  const ressource = resourceForCell(ctx.discovery, source.cellule.resource)
  const nom = celluleTexte(ressource, source.cellule) || ressource?.label?.trim() || FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL
  if (predicat.libre) return minuscule(nom)
  const unite = celluleUnit(ressource, source.cellule)
  const suffixe = unite ? ` ${unite}` : ''
  switch (condition.kind) {
    case 'au-moins': return `${minuscule(nom)} ≥ ${nombreTexte(condition.valeur)}${suffixe}`
    case 'au-plus': return `${minuscule(nom)} ≤ ${nombreTexte(condition.valeur)}${suffixe}`
    case 'entre': return `${minuscule(nom)} entre ${nombreTexte(condition.minimum)} et ${nombreTexte(condition.maximum)}${suffixe}`
    case 'dans': return `${minuscule(nom)} : ${FIGURE_FILTRE_VARIABLE_INDISPONIBLE_LABEL}`
  }
}

function minuscule(texte: string): string {
  if (!texte) return texte
  const deuxieme = texte.charAt(1)
  if (deuxieme && deuxieme === deuxieme.toLocaleUpperCase('fr-FR') && deuxieme !== deuxieme.toLocaleLowerCase('fr-FR')) return texte
  return texte.charAt(0).toLocaleLowerCase('fr-FR') + texte.slice(1)
}

function verbaliserNoeud(expr: FiltreExpression, imbrique: boolean, ctx: ContexteVerbalisationFiltre): string {
  if (expr.kind === 'predicat') {
    const texte = libellePredicatFiltre(expr, ctx)
    return expr.neg ? `hors ${texte}` : texte
  }
  const enfants = expr.enfants.filter((enfant) => !filtreVide(enfant))
  if (!enfants.length) return ''
  const jonction = expr.operateur === 'et' ? ' et ' : ' ou '
  const interne = enfants.map((enfant) => verbaliserNoeud(enfant, true, ctx)).filter(Boolean).join(jonction)
  if (expr.neg) return `hors (${interne})`
  return imbrique && enfants.length > 1 ? `(${interne})` : interne
}

/** La ligne pleine d'une condition pour l'auteur : son libellé, sans lettre. */
export function libelleConditionFiltre(
  entree: { source: FiltreSource; condition: FiltreCondition; libre?: boolean },
  ctx: ContexteVerbalisationFiltre,
): string {
  return libellePredicatFiltre(
    { kind: 'predicat', source: entree.source, condition: entree.condition, ...(entree.libre ? { libre: true } : {}) },
    ctx,
  )
}

/**
 * La verbalisation fidèle du filtre stocké pour le sous-titre auto : les
 * lettres sont remplacées par le libellé de leur condition, les opérateurs
 * toujours verbalés en français (« et » / « ou », « hors … » pour NON),
 * quelle que soit la langue tapée. Null sans filtre valide.
 * Aucun compte ici : il serait faux dans le contexte d'un autre lecteur.
 */
export function verbaliserFiltre(
  filtre: FiltreSpecData | null | undefined,
  ctx: ContexteVerbalisationFiltre,
): string | null {
  const { arbre, erreur } = resoudreFiltre(filtre)
  if (erreur || !arbre || filtreVide(arbre)) return null
  const texte = verbaliserNoeud(arbre, false, ctx)
  if (!texte) return null
  // Seul le début de phrase est capitalisé ; les fragments restent minuscules.
  return texte.charAt(0).toLocaleUpperCase('fr-FR') + texte.slice(1)
}

/** Les cellules de prédicat d'un filtre (récursif). */
export function cellulesFiltre(filtre: FiltreSpecData | null | undefined): FigureCell[] {
  const seen = new Set<string>()
  const out: FigureCell[] = []
  const pousse = (cell: FigureCell): void => {
    const key = cellKey(cell)
    if (seen.has(key)) return
    seen.add(key)
    out.push(cell)
  }
  for (const predicat of predicatsSpecFiltre(filtre)) {
    if (predicat.source.kind === 'cellule') {
      pousse(predicat.source.cellule)
    } else if (predicat.source.kind === 'rang') {
      for (const lecture of cellulesLuesCondition(predicat.source.rang, predicat.source.liste)) pousse(lecture.cell)
    }
  }
  return out
}


export function filtreActif(filtre: FiltreSpecData | null | undefined): boolean {
  if (!filtre) return false
  const { arbre, erreur } = resoudreFiltre(filtre)
  return !erreur && arbre !== null && !filtreVide(arbre)
}

/** Vrai quand la raison est une exclusion par filtre (compte 0 ou non calculable). */
function raisonExclusionFiltre(raison: string | null): raison is string {
  return raison === FIGURE_REASON_FILTRE_AUCUN_MEMBRE || raison === FIGURE_REASON_FILTRE_NON_CALCULABLE
}

interface ItemApercuFiltre {
  reason: string | null
  membresRetenus?: number
  membresTotal?: number
  memberLevel?: FigureLevel
}

/**
 * Texte d'aperçu pour une liste d'unités (barres/courbes/points) portant des
 * comptes de filtre. Factorise la logique partagée barres/courbe.
 */
export function texteApercuFiltreUnites(
  items: readonly ItemApercuFiltre[],
  modele: FigureModel,
  sansEffetText: string,
): string | null {
  const parties: string[] = []
  const raisonsExclusion = new Set<string>()
  let absent = false
  for (const item of items) {
    if (raisonExclusionFiltre(item.reason)) raisonsExclusion.add(item.reason)
    if (item.membresRetenus === undefined) continue
    // Compte 0/0 = placeholder d'une erreur locale de créneau (#1453 revue) :
    // jamais "0 retenue sur 0" dans l'aperçu — sa raison reste à l'item.
    if ((item.membresTotal ?? 0) === 0) continue
    parties.push(figureFiltreRetenusLabel(
      item.membresRetenus, item.membresTotal ?? 0, item.memberLevel ?? 'commune',
    ))
    if (item.reason === FIGURE_REASON_FILTRE_NON_CALCULABLE
      || item.reason === FIGURE_REASON_PUBLICATION) absent = true
  }
  // Aucun effet membres (#1089 revue S6) : le filtre ne change aucune valeur — dit en toutes lettres.
  if (!parties.length) {
    const info = modele.filterInfo
    if (info && info.total > 0) {
      return figureFiltreRetenusLabel(info.retenues, info.total, info.memberLevel ?? modele.level)
    }
    if (raisonsExclusion.size) return [...raisonsExclusion].join(' ; ')
    return sansEffetText
  }
  const texte = [...new Set(parties)].join(' · ')
  return absent ? `${texte}.\n${FIGURE_FILTRE_ABSENT_SENTENCE}` : texte
}
