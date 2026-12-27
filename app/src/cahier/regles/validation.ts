import { isRecord } from '@/payload/semanticRows'

import { VALEUR_RELATIVE_TERRITOIRE } from '../figure/referencesCouleur'
import { resoudreRegle } from './evaluer'
import { descripteurCondition, validerCondition } from './registreConditions'
import type { ConditionRegleStockee, RegleSpecData } from './types'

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
    if (seuil.kind === 'au-moins' || seuil.kind === 'au-dessous') {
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
    if (entree.nom !== undefined && typeof entree.nom !== 'string') return `${lettrePath}.nom`
    const condition = entree.condition
    if (!isRecord(condition)) return `${lettrePath}.condition`
    if (typeof condition.kind !== 'string' || !descripteurCondition(condition.kind)) {
      return `${lettrePath}.condition.kind « ${String(condition.kind)} »`
    }
    const descripteur = descripteurCondition(condition.kind)!
    if (!hasOnlyKeys(condition, descripteur.clesAutorisees)) return `${lettrePath}.condition`
    const formeErr = formeFermeeCondition(condition, `${lettrePath}.condition`)
    if (formeErr) return formeErr
    const erreurs = validerCondition(condition as unknown as ConditionRegleStockee)
    if (erreurs.length) return `${lettrePath}.condition`
  }
  if (typeof value.expression !== 'string' || value.expression.length > 500) return `${path}.expression`
  if (typeof value.auto !== 'boolean') return `${path}.auto`
  // Une expression tapée doit se parser sur les Conditions définies ; en mode
  // auto le texte suit les Conditions à l'évaluation, sa forme suffit.
  if (!value.auto) {
    const { erreur } = resoudreRegle(value as unknown as RegleSpecData)
    if (erreur) return `${path}.expression`
  }
  return null
}
