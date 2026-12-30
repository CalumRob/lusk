import { evaluerFiltre as evaluerKleene, type ExpressionKleene, type ValeurTriFiltre } from '@/comparaison/loi'
import type { Territoire } from '@/payload/types'

import {
  lettresReferenceesExpression, parserExpressionLettres,
  type ContexteFiltre,
} from '../figure/core/filtreNotions'
import {
  evaluerCondition,
  type RegistreConditions,
} from './registreConditions'
import type { ChoixSpecData, ConditionRegleEntree } from './types'
import type { ListeConditionsCahier } from '../conditions/listeCahier'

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

/**
 * Les entrées de la liste que l'expression nomme, dans l'ordre référencé :
 * les seules Conditions qu'une Règle lit, attend et verbalise (#1654).
 */
export function entreesReferenceesRegle(
  expression: string,
  liste: ListeConditionsCahier,
): Record<string, ConditionRegleEntree> {
  const out: Record<string, ConditionRegleEntree> = {}
  for (const lettre of lettresReferenceesExpression(expression)) {
    const entree = liste.entrees[lettre]
    if (entree) out[lettre] = entree
  }
  return out
}

/**
 * Résout l'expression d'une Règle de Page sur la liste des Conditions du
 * Cahier (#1654, ADR-0060 décision 2) : vide = aucun arbre, aucune erreur ;
 * une lettre inconnue ou une syntaxe illisible = erreur nommée du parseur
 * partagé. Un sous-ensemble de la liste est légitime (revue #1635).
 */
export function resoudreRegle(
  expression: string | null | undefined,
  liste: ListeConditionsCahier,
): ResultatResolutionRegle {
  const texte = expression ?? ''
  if (!texte.trim()) return { arbre: null, erreur: null }
  const resolu = parserExpressionLettres<ConditionRegleEntree, FeuilleExpressionRegle>(
    texte,
    liste.entrees,
    (lettre) => ({ kind: 'predicat', lettre }),
    { exigerToutesLesLettres: false },
  )
  return resolu.ok ? { arbre: resolu.arbre, erreur: null } : { arbre: null, erreur: resolu.erreur }
}

/**
 * La valeur (Oui / Non / Inconnu) de chaque Condition lettrée sur ce territoire.
 * `liste` est REQUISE (#1656 revue 4) : elle résout le « Parmi » des Rang —
 * une seule liste threadée, jamais synthétisée depuis le record.
 */
export function evaluerConditions(
  conditions: Record<string, ConditionRegleEntree>,
  territoire: Territoire,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  registre?: RegistreConditions,
): Record<string, ValeurTriFiltre> {
  const ctxEffectif = ctx.conditionsCahier === liste ? ctx : { ...ctx, conditionsCahier: liste }
  const valeurs: Record<string, ValeurTriFiltre> = {}
  for (const lettre of Object.keys(conditions).sort()) {
    valeurs[lettre] = evaluerCondition(conditions[lettre]!.condition, territoire, ctxEffectif, liste, registre, lettre)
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
 * Évalue une Règle sur un territoire : valeur des Conditions nommées par
 * l'expression, valeur globale en logique de Kleene, correspondance (Oui
 * seul). Sans territoire : `{ kind: 'sans-territoire' }`, rien n'est évalué.
 * Expression illisible ou vide : Inconnu qui ne correspond jamais.
 */
export function evaluerRegle(
  expression: string | null | undefined,
  liste: ListeConditionsCahier,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  registre?: RegistreConditions,
): ResultatRegle {
  if (!territoire) return { kind: 'sans-territoire' }
  const conditions = evaluerConditions(entreesReferenceesRegle(expression ?? '', liste), territoire, ctx, liste, registre)
  const { arbre, erreur } = resoudreRegle(expression, liste)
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
 * `liste` est la liste RÉELLE du Cahier (requise, revue 2) : un Rang de
 * Branche résout son « Parmi » contre elle, et les Branches se parsient sur
 * ses lettres — jamais une liste synthétique du seul record du Choix.
 */
export function evaluerChoix(
  choix: ChoixSpecData,
  territoire: Territoire | null | undefined,
  ctx: ContexteFiltre,
  liste: ListeConditionsCahier,
  registre?: RegistreConditions,
): ResultatChoix {
  const branches = choix.branches ?? []
  const indexSinon = branches.length ? branches.length - 1 : null
  if (!territoire) {
    return { kind: 'sans-territoire', brancheIndex: indexSinon, indexSinon, conditions: {} }
  }
  // Une seule liste (ADR-0060 décisions 1–2) : les Conditions évaluées sont
  // le sous-ensemble des lettres DU CAHIER que les Branches citent — jamais
  // un record local au Choix (revue round 3).
  const conditionsCiteesParLesBranches: Record<string, ConditionRegleEntree> = {}
  for (const branche of branches) {
    for (const lettre of lettresReferenceesExpression(branche.expression ?? '')) {
      if (!conditionsCiteesParLesBranches[lettre] && liste.entrees[lettre]) {
        conditionsCiteesParLesBranches[lettre] = liste.entrees[lettre]
      }
    }
  }
  const conditions = evaluerConditions(conditionsCiteesParLesBranches, territoire, ctx, liste, registre)
  const valeurs: ValeurTriFiltre[] = []
  const erreursExpressions: Record<number, string> = {}
  for (let index = 0; index < branches.length - 1; index += 1) {
    const branche = branches[index]
    if (!branche) { valeurs.push('inconnu'); continue }
    const resolu = parserExpressionLettres<ConditionRegleEntree, FeuilleExpressionRegle>(
      branche.expression ?? '',
      liste.entrees,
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
