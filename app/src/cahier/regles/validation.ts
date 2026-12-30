import { isRecord } from '@/payload/semanticRows'

import { REGLE_CONDITION_RELATIVE_EXCLUE_TEXT } from '../content'
import { indiceLettre } from '../conditions/listeCahier'
import { VALEUR_RELATIVE_TERRITOIRE } from '../figure/referencesCouleur'
import { entreesReferenceesRegle, resoudreRegle } from './evaluer'
import {
  conditionRelativeAuTerritoire, descripteurCondition, parmiRenvoieALaCondition, validerCondition,
} from './registreConditions'
import type { ConditionRegleStockee } from './types'
import type { ListeConditionsCahier } from '../conditions/listeCahier'

/**
 * Le validateur fermé de la liste des Conditions du Cahier et de la Règle de
 * Page stockée (#1631, ADR-0052 ; forme #1654, ADR-0060) : les Conditions
 * vivent dans la liste du Cahier, fermées par le registre (`clesAutorisees` +
 * `valider`, seul endroit qui regarde les kinds) ; la Règle d'une Page n'est
 * qu'un texte d'expression sur les lettres de cette liste. Une expression
 * illisible ou nommant une lettre absente REFUSE le fichier : une Règle de
 * Page ne doit jamais porter en silence une Page absente partout. Les
 * lettres inutilisées restent légitimes (sous-ensemble, #1630 revue) : le
 * panneau les signale, le schéma ne les refuse pas.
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
  if ('territoires' in condition && Array.isArray(condition.territoires)) {
    for (const choisi of condition.territoires) {
      if (!isRecord(choisi) || !hasOnlyKeys(choisi, ['type', 'territoire'])
        || typeof choisi.type !== 'string' || typeof choisi.territoire !== 'string' || !choisi.territoire) {
        return `${lettrePath}.territoires`
      }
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

/** Le chemin du champ fautif d'une entrée de Condition (liste du Cahier ou Règle), ou null. `liste` (requise) résout les références internes (le « Parmi » d'un Rang, #1656). */
function entreeConditionInvalidePath(entree: Record<string, unknown>, path: string, liste: ListeConditionsCahier): string | null {
  if (!hasOnlyKeys(entree, ['nom', 'condition'])) return path
  if (entree.nom !== undefined && typeof entree.nom !== 'string') return `${path}.nom`
  const condition = entree.condition
  if (!isRecord(condition)) return `${path}.condition`
  if (typeof condition.kind !== 'string' || !descripteurCondition(condition.kind)) {
    return `${path}.condition.kind « ${String(condition.kind)} »`
  }
  const descripteur = descripteurCondition(condition.kind)!
  if (!hasOnlyKeys(condition, descripteur.clesAutorisees)) return `${path}.condition`
  // Borne historique du Filtre (#1089) : au plus 64 valeurs catégorielles choisies.
  if (Array.isArray(condition.valeurs) && condition.valeurs.length > 64) return `${path}.condition.valeurs`
  const formeErr = formeFermeeCondition(condition, `${path}.condition`)
  if (formeErr) return formeErr
  const erreurs = validerCondition(condition as unknown as ConditionRegleStockee, liste)
  if (erreurs.length) return `${path}.condition`
  return null
}

/**
 * Le validateur fermé de la liste des Conditions du Cahier stockée (#1654,
 * ADR-0060 décision 1) : entrées par lettre permanente, chacune fermée par
 * le registre des Conditions, et un compteur `allouees` qui ne peut jamais
 * réattribuer une lettre présente (ni une lettre supprimée — le compteur
 * est la seule mémoire des lettres mortes). `path` est le préfixe du champ
 * (`conditions` depuis `parseCahier`).
 */
export function listeConditionsInvalidePath(value: unknown, path: string): string | null {
  if (!isRecord(value)) return path
  if (!hasOnlyKeys(value, ['entrees', 'allouees'])) return path
  if (!isRecord(value.entrees)) return `${path}.entrees`
  if (typeof value.allouees !== 'number' || !Number.isInteger(value.allouees) || value.allouees < 0) {
    return `${path}.allouees`
  }
  // La liste brute sert de contexte aux références internes (le « Parmi »
  // d'un Rang se résout sur ses lettres, #1656). DEUX passes (revue 2) :
  // d'abord la forme fermée de CHAQUE entrée (gardes de type partout —
  // une forme hostile refuse le fichier, jamais une exception), ensuite
  // un seul passage de cycle sur des entrées déjà saines.
  const listeBrute = { entrees: value.entrees as ListeConditionsCahier['entrees'], allouees: value.allouees }
  const lettres = Object.keys(value.entrees).sort()
  for (const lettre of lettres) {
    const entreeErr = entreeListeInvalidePath(lettre, value.entrees[lettre], path, listeBrute)
    if (entreeErr) return entreeErr
    if (value.allouees <= indiceLettre(lettre)) return `${path}.allouees`
  }
  for (const lettre of lettres) {
    // Un « Parmi » qui renvoie à sa propre Condition (directement ou par une
    // chaîne de Rang) refuse le fichier (#1656) : il ne s'évaluerait jamais.
    const condition = (value.entrees[lettre] as { condition?: { kind?: unknown; parmi?: unknown } }).condition
    if (condition?.kind === 'rang' && typeof condition.parmi === 'string'
      && parmiRenvoieALaCondition(listeBrute, lettre)) {
      return `${path}.entrees.${lettre}.parmi`
    }
  }
  return null
}

/**
 * Le chemin du champ fautif d'une entrée de la liste sous sa lettre (clef en
 * lettres majuscules + forme fermée de l'entrée), ou null. Partagé par le
 * fichier du Cahier et par le presse-papiers d'une figure copiée : une seule
 * loi de ce qu'est une Condition de la liste (#1654 revue 2).
 */
export function entreeListeInvalidePath(lettre: string, entree: unknown, path: string, liste: ListeConditionsCahier): string | null {
  const lettrePath = `${path}.entrees.${lettre}`
  if (!/^[A-Z]+$/.test(lettre)) return lettrePath
  if (!isRecord(entree)) return lettrePath
  return entreeConditionInvalidePath(entree, lettrePath, liste)
}

/**
 * Le chemin du champ fautif d'une Règle de Page stockée (#1654) : un texte
 * d'expression sur les lettres de la liste du Cahier — forme fermée. Une
 * expression illisible REFUSE le fichier (une Règle ne doit jamais porter
 * en silence une Page absente partout) ; vide = pas de Règle, jamais écrit.
 * `path` est le préfixe du champ (`pages[0].regle` depuis `parseCahier`).
 */
export function regleSpecInvalidePath(
  value: unknown,
  path: string,
  liste: ListeConditionsCahier,
): string | null {
  if (typeof value !== 'string' || value.length > 500) return path
  if (value.trim()) {
    const { erreur } = resoudreRegle(value, liste)
    if (erreur) return `${path} « ${erreur.message} »`
    // Une Condition relative au territoire n’entre jamais dans une Règle
    // (#1655 revue, ADR-0060 décision 3) : le fichier stocké est refusé ici,
    // pas seulement l’éditeur dev — même prédicat partout.
    const relativeCite = Object.values(entreesReferenceesRegle(value, liste))
      .some((entree) => conditionRelativeAuTerritoire(entree.condition, liste))
    if (relativeCite) return `${path} « ${REGLE_CONDITION_RELATIVE_EXCLUE_TEXT} »`
  }
  return null
}
