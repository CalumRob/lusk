import { isRecord } from '@/payload/semanticRows'

import { parserExpressionLettres } from '../figure/core/filtreNotions'
import { VALEUR_RELATIVE_TERRITOIRE } from '../figure/referencesCouleur'
import { resoudreRegle } from './evaluer'
import { descripteurCondition, validerCondition } from './registreConditions'
import type { ConditionRegleEntree, ConditionRegleStockee } from './types'

/**
 * Le validateur fermé de la Règle de Page stockée (#1631, ADR-0052) : la
 * même enveloppe que le Filtre de population (`conditions` par lettre,
 * `expression` verbatim, `auto`), les Conditions fermées par le registre
 * (`clesAutorisees` + `valider`, seul endroit qui regarde les kinds), et —
 * contrairement au Filtre, dont une expression tapée fautive se charge pour
 * montrer son erreur — une expression illisible REFUSE le fichier : une
 * Règle de Page ne doit jamais porter en silence une Page absente partout.
 * Les lettres inutilisées restent légitimes (sous-ensemble, #1630 revue) :
 * le panneau les signale, le schéma ne les refuse pas.
 */

const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean => {
  const permitted = new Set(allowed)
  return Object.keys(value).every((key) => permitted.has(key))
}

/** La forme fermée d'une Cellule / d'un seuil, partagée par les kinds qui les portent. */
function formeFermeeCondition(condition: Record<string, unknown>, lettrePath: string): string | null {
  if ('cellule' in condition) {
    const cellule = condition.cellule
    if (!isRecord(cellule) || !hasOnlyKeys(cellule, ['resource', 'coordinates'])) return `${lettrePath}.cellule`
    if (typeof cellule.resource !== 'string' || !cellule.resource) return `${lettrePath}.cellule.resource`
    if (!isRecord(cellule.coordinates)
      || Object.values(cellule.coordinates).some((v) => typeof v !== 'string')) return `${lettrePath}.cellule.coordinates`
  }
  if ('condition' in condition && isRecord(condition.condition)) {
    const seuil = condition.condition
    if (seuil.kind === 'au-moins' || seuil.kind === 'au-plus') {
      if (!hasOnlyKeys(seuil, ['kind', 'valeur'])) return `${lettrePath}.condition`
    } else if (seuil.kind === 'entre') {
      if (!hasOnlyKeys(seuil, ['kind', 'minimum', 'maximum'])) return `${lettrePath}.condition`
    }
  }
  if ('valeurs' in condition && Array.isArray(condition.valeurs)) {
    for (const valeur of condition.valeurs) {
      if (typeof valeur === 'string' && valeur.startsWith('@') && valeur !== VALEUR_RELATIVE_TERRITOIRE) {
        return `${lettrePath}.valeurs « ${valeur} »`
      }
    }
  }
  return null
}

/**
 * Le chemin du champ fautif d'une Règle de Page stockée, ou null si la forme
 * est exactement celle du schéma fermé. `path` est le préfixe du champ
 * (`pages[0].regle` depuis `parseCahier`).
 */
export function regleSpecInvalidePath(value: unknown, path: string): string | null {
  if (!isRecord(value)) return path
  if (!hasOnlyKeys(value, ['conditions', 'expression', 'auto'])) return path
  if (!isRecord(value.conditions)) return `${path}.conditions`
  const lettres = Object.keys(value.conditions)
  if (lettres.length === 0) return `${path}.conditions`
  for (const lettre of [...lettres].sort()) {
    const lettrePath = `${path}.conditions.${lettre}`
    if (!/^[A-Z]$/.test(lettre)) return lettrePath
    const entree = value.conditions[lettre]
    if (!isRecord(entree) || !hasOnlyKeys(entree, ['nom', 'condition'])) return lettrePath
    if (entree.nom !== undefined && entree.nom !== null && typeof entree.nom !== 'string') return `${lettrePath}.nom`
    const condition = entree.condition
    if (!isRecord(condition)) return `${lettrePath}.condition`
    if (!estConditionRegleStockee(condition)) {
      return `${lettrePath}.condition.kind « ${String(condition.kind)} »`
    }
    const descripteur = descripteurCondition(condition.kind)!
    if (!hasOnlyKeys(condition, descripteur.clesAutorisees)) return `${lettrePath}.condition`
    const formeErr = formeFermeeCondition(condition, `${lettrePath}.condition`)
    if (formeErr) return formeErr
    const erreurs = validerCondition(condition)
    if (erreurs.length) return `${lettrePath}.condition`
  }
  if (typeof value.expression !== 'string' || value.expression.length > 500) return `${path}.expression`
  if (typeof value.auto !== 'boolean') return `${path}.auto`
  // Une expression tapée doit se parser sur les Conditions définies ; en mode
  // auto le texte suit les Conditions à l'évaluation, sa forme suffit.
  if (!value.auto) {
    const conditions = estConditionsRegle(value.conditions) ? value.conditions : {}
    const { erreur } = resoudreRegle({ conditions, expression: value.expression, auto: value.auto })
    if (erreur) return `${path}.expression`
  }
  return null
}

function estConditionRegleStockee(value: unknown): value is ConditionRegleStockee {
  return isRecord(value) && typeof value.kind === 'string' && descripteurCondition(value.kind) !== undefined
}

/**
 * Valide la forme fermée d'un ensemble de Conditions lettrées (même schéma que RegleSpecData.conditions).
 * Attribut optionnel `nom` : absent ≡ `null` (règle unique documentée à `brancheChoixInvalidePath`).
 */
export function conditionsRegleInvalidesPath(value: unknown, path: string): string | null {
  if (!isRecord(value)) return path
  const lettres = Object.keys(value)
  if (lettres.length === 0) return path
  for (const lettre of [...lettres].sort()) {
    const lettrePath = `${path}.${lettre}`
    if (!/^[A-Z]$/.test(lettre)) return lettrePath
    const entree = value[lettre]
    if (!isRecord(entree) || !hasOnlyKeys(entree, ['nom', 'condition'])) return lettrePath
    if (entree.nom !== undefined && entree.nom !== null && typeof entree.nom !== 'string') return `${lettrePath}.nom`
    const condition = entree.condition
    if (!isRecord(condition)) return `${lettrePath}.condition`
    if (!estConditionRegleStockee(condition)) {
      return `${lettrePath}.condition.kind « ${String(condition.kind)} »`
    }
    const descripteur = descripteurCondition(condition.kind)!
    if (!hasOnlyKeys(condition, descripteur.clesAutorisees)) return `${lettrePath}.condition`
    const formeErr = formeFermeeCondition(condition, `${lettrePath}.condition`)
    if (formeErr) return formeErr
    const erreurs = validerCondition(condition)
    if (erreurs.length) return `${lettrePath}.condition`
  }
  return null
}

export function estConditionsRegle(value: unknown): value is Record<string, ConditionRegleEntree> {
  return conditionsRegleInvalidesPath(value, 'conditions') === null
}

/**
 * Valide les attributs d'un nœud Choix du document (#1632) : conditions
 * définies une fois, branches ordonnées (nom/expression) dont la dernière est
 * « Sinon » (sans expression). La structure des nœuds branche/contenu est
 * validée par le validateur du document ; ici on valide les métadonnées.
 */
export function choixAttrsInvalidePath(value: unknown, path: string): string | null {
  if (!isRecord(value)) return path
  if (!hasOnlyKeys(value, ['conditions'])) return path
  const conditionsErr = conditionsRegleInvalidesPath(value.conditions, `${path}.conditions`)
  if (conditionsErr) return conditionsErr
  return null
}

/**
 * Règle unique des attributs OPTIONNELS du Choix/de la Branche (#1632 revue) :
 * absent ≡ `null`. L’éditeur (ProseMirror) matérialise chaque attribut
 * déclaré avec sa valeur par défaut, donc un JSON d’éditeur porte
 * `nom: null` / `expression: null` là où le format stocké les omet — même loi
 * que `textAlign` des paragraphes/titres (`document.ts`), jamais une seconde
 * règle. Les attributs REQUIS (`conditions` du Choix, `expression` d’une
 * Branche hors « Sinon ») restent refusés à `null` : absent n’y vaut rien.
 * Une chaîne vide reste une chaîne présente (un nom effacé dans l’éditeur
 * s’écrit `null`, jamais `''`).
 */
/**
 * Le message du parseur partagé quand une expression de Branche ne se lit pas
 * sur les Conditions données (lettre absente, syntaxe) — UNE lecture, réutilisée
 * par le validateur fermé, le panneau des Conditions du Choix et l’écrivain de
 * la boîte à outils (#1632 item 5) : jamais une seconde copie de cette loi.
 */
export function messageExpressionBrancheInvalide(
  expression: string,
  conditions: Record<string, ConditionRegleEntree>,
): string | null {
  const resolu = parserExpressionLettres<ConditionRegleEntree, { kind: 'predicat'; lettre: string }>(
    expression,
    conditions,
    (lettre) => ({ kind: 'predicat', lettre }),
    { exigerToutesLesLettres: false },
  )
  return resolu.ok ? null : resolu.erreur.message
}

export function brancheChoixInvalidePath(
  value: unknown,
  path: string,
  options: { sinon: boolean; conditions: Record<string, ConditionRegleEntree> },
): string | null {
  if (!isRecord(value)) return path
  if (!hasOnlyKeys(value, ['nom', 'expression'])) return path
  if (value.nom !== undefined && value.nom !== null && typeof value.nom !== 'string') return `${path}.nom`
  if (options.sinon) {
    // « Sinon » : dernière branche, expression jamais évaluée — absente ou `null` (règle ci-dessus).
    if (value.expression !== undefined && value.expression !== null) return `${path}.expression`
    return null
  }
  if (typeof value.expression !== 'string' || value.expression.length > 500) return `${path}.expression`
  if (messageExpressionBrancheInvalide(value.expression, options.conditions)) return `${path}.expression`
  return null
}
