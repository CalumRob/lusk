import { evaluerFiltre as evaluerKleene, type ExpressionKleene, type ValeurTriFiltre } from '@/comparaison/loi'
import type { Territoire } from '@/payload/types'

import {
  parserExpressionLettres,
  type ContexteFiltre,
} from '../figure/core/filtreNotions'
import {
  evaluerCondition,
  type RegistreConditions,
} from './registreConditions'
import type { ChoixSpecData, ConditionRegleEntree, RegleSpecData } from './types'

export type { ContexteFiltre, ValeurTriFiltre }

/**
 * L'évaluation d'une Règle et d'un Choix (#1630, ADR-0059 décisions 1–5) :
 * Conditions lettrées résolues par le registre, expressions parsées par le
 * parseur partagé du Filtre de population (`parserExpressionLettres`),
 * combinées par le seul évaluateur de Kleene (`comparaison/loi`). Seul un
 * Oui définitif correspond — Inconnu ne correspond jamais. Sans territoire,
 * rien n'est évalué : le résultat est distinct, jamais Inconnu.
 */

/** La feuille d'une expression de Règle : une lettre, résolue par le registre. */
export interface FeuilleExpressionRegle {
  kind: 'predicat'
  lettre: string
  neg?: boolean
}

export interface ResultatResolutionRegle {
  arbre: ExpressionKleene<FeuilleExpressionRegle> | null
  erreur: { message: string; position: number } | null
}

/** L'expression automatique d'une Règle : les lettres dans l'ordre, jointes par ET. */
export function expressionAutomatiqueRegle(conditions: Record<string, ConditionRegleEntree>): string {
  return Object.keys(conditions).sort().join(' ET ')
}

/**
 * Résout le stockage d'une Règle en arbre évaluable : en mode auto,
 * l'expression suit les Conditions ; tapée une fois (`auto: false`), le
 * texte verbatim fait foi. Aucune Condition = aucun arbre, aucune erreur.
 */
export function resoudreRegle(regle: RegleSpecData): ResultatResolutionRegle {
  if (!Object.keys(regle.conditions ?? {}).length) return { arbre: null, erreur: null }
  const texte = regle.auto ? expressionAutomatiqueRegle(regle.conditions) : (regle.expression ?? '')
  // Une Règle peut combiner un sous-ensemble de ses Conditions (décision
  // propriétaire, revue #1635) : les lettres inutilisées sont lues et
  // rapportées par Condition, elles ne refusent pas l’expression — le
  // panneau les signalera (#1631). Le Filtre garde sa loi « toutes les lettres ».
  const resolu = parserExpressionLettres<ConditionRegleEntree, FeuilleExpressionRegle>(
    texte,
    regle.conditions,
    (lettre) => ({ kind: 'predicat', lettre }),
    { exigerToutesLesLettres: false },
  )
  return resolu.ok ? { arbre: resolu.arbre, erreur: null } : { arbre: null, erreur: resolu.erreur }
}

/** La valeur (Oui / Non / Inconnu) de chaque Condition lettrée sur ce territoire. */
export function evaluerConditions(
  conditions: Record<string, ConditionRegleEntree>,
  territoire: Territoire,
  ctx: ContexteFiltre,
  registre?: RegistreConditions,
): Record<string, ValeurTriFiltre> {
  const valeurs: Record<string, ValeurTriFiltre> = {}
  for (const lettre of Object.keys(conditions).sort()) {
    valeurs[lettre] = evaluerCondition(conditions[lettre]!.condition, territoire, ctx, registre)
  }
  return valeurs
}

export type ResultatRegle =
  | { kind: 'sans-territoire' }
  | {
      kind: 'evaluee'
      valeur: ValeurTriFiltre
      /** Vrai seulement si `valeur` est un Oui définitif — jamais sur Inconnu. */
      correspond: boolean
      conditions: Record<string, ValeurTriFiltre>
      /** Erreur d'expression du parseur partagé, si l'arbre n'a pu être construit. */
      erreurExpression: string | null
    }

/**
 * Évalue une Règle sur un territoire : valeur de chaque Condition, valeur
 * globale de l'expression en logique de Kleene, correspondance (Oui seul).
 * Sans territoire : `{ kind: 'sans-territoire' }`, rien n'est évalué.
 * Expression illisible ou Règle vide : Inconnu qui ne correspond jamais —
 * les Conditions restent lues pour le panneau de l'auteur.
 */
export function evaluerRegle(
  regle: RegleSpecData,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  registre?: RegistreConditions,
): ResultatRegle {
  if (!territoire) return { kind: 'sans-territoire' }
  const conditions = evaluerConditions(regle.conditions, territoire, ctx, registre)
  const { arbre, erreur } = resoudreRegle(regle)
  if (!arbre) {
    return {
      kind: 'evaluee',
      valeur: 'inconnu',
      correspond: false,
      conditions,
      erreurExpression: erreur?.message ?? null,
    }
  }
  const valeur = evaluerKleene<FeuilleExpressionRegle>(
    arbre,
    (feuille) => conditions[feuille.lettre] ?? 'inconnu',
  )
  return {
    kind: 'evaluee',
    valeur,
    correspond: valeur === 'oui',
    conditions,
    erreurExpression: null,
  }
}

/* ------------------------------------------------------------ Choix */

export type ResultatChoix =
  | {
      kind: 'sans-territoire'
      /** Index de la Branche « Sinon » (dernière) — celle que l'Aperçu montre ; aucune Branche marquée en Modifier. */
      brancheIndex: number | null
      indexSinon: number | null
      conditions: Record<string, ValeurTriFiltre>
    }
  | {
      kind: 'evaluee'
      /** Première Branche Oui, sinon l'index de « Sinon » ; null sans aucune Branche. */
      brancheIndex: number | null
      indexSinon: number | null
      conditions: Record<string, ValeurTriFiltre>
      /** Valeur de chaque Branche hors « Sinon », dans l'ordre des Branches. */
      branches: ValeurTriFiltre[]
      /** Erreur d'expression par index de Branche, quand elle n'a pu être parsée (valeur Inconnu). */
      erreursExpressions: Record<number, string>
    }

/**
 * Évalue un Choix sur un territoire : Conditions partagées résolues une fois,
 * Branches ordonnées en logique de Kleene sur le parseur partagé (un
 * sous-ensemble de lettres par Branche est légitime), première Branche Oui
 * gagnante, « Sinon » (la dernière Branche, son expression n'est jamais
 * évaluée) sinon. Sans territoire : rien n'est évalué, « Sinon » est
 * désignée pour l'Aperçu — résultat distinct, jamais Inconnu.
 */
export function evaluerChoix(
  choix: ChoixSpecData,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  registre?: RegistreConditions,
): ResultatChoix {
  const branches = choix.branches ?? []
  const indexSinon = branches.length ? branches.length - 1 : null
  if (!territoire) {
    return { kind: 'sans-territoire', brancheIndex: indexSinon, indexSinon, conditions: {} }
  }
  const conditions = evaluerConditions(choix.conditions, territoire, ctx, registre)
  const valeurs: ValeurTriFiltre[] = []
  const erreursExpressions: Record<number, string> = {}
  for (let index = 0; index < branches.length - 1; index += 1) {
    const resolu = parserExpressionLettres<ConditionRegleEntree, FeuilleExpressionRegle>(
      branches[index]!.expression ?? '',
      choix.conditions,
      (lettre) => ({ kind: 'predicat', lettre }),
      { exigerToutesLesLettres: false },
    )
    if (!resolu.ok) {
      erreursExpressions[index] = resolu.erreur.message
      valeurs.push('inconnu')
      continue
    }
    valeurs.push(evaluerKleene<FeuilleExpressionRegle>(
      resolu.arbre,
      (feuille) => conditions[feuille.lettre] ?? 'inconnu',
    ))
  }
  const gagnante = valeurs.findIndex((valeur) => valeur === 'oui')
  return {
    kind: 'evaluee',
    brancheIndex: gagnante >= 0 ? gagnante : indexSinon,
    indexSinon,
    conditions,
    branches: valeurs,
    erreursExpressions,
  }
}
