import type { FiltreConditionElargie } from '@/comparaison/loi'

import type { FigureCell, FigureLevel } from '../figure/types'

/**
 * Les formes stockées des Conditions d'une Règle (#1630, ADR-0059 décisions
 * 1–2). Module pur : aucune forme ne vit ailleurs — le validateur fermé du
 * document (#1631/#1632) et les éditeurs lisent ces types, le registre des
 * Conditions (`registreConditions.ts`) en déclare la loi par kind.
 */

/** Les kinds de Conditions du registre (#1630) : un ajout = une entrée de registre. */
export const CONDITION_KINDS = ['niveau', 'attribut', 'valeur'] as const
export type ConditionKind = (typeof CONDITION_KINDS)[number]

/** Condition Niveau : le territoire est de l'un des niveaux nommés. */
export interface ConditionNiveau {
  kind: 'niveau'
  niveaux: FigureLevel[]
}

/**
 * Condition Attribut : un attribut de la référence territoriale (clé du
 * registre `ATTRIBUTS_REFERENCE` — Catégories territoriales `classe-densite`
 * et `littoral`, Appartenances `epci` et `departement`) du territoire mesuré
 * est dans `valeurs`. `niveauMesure` choisit le territoire mesuré : le
 * territoire lui-même ou l'un de ses ancêtres.
 */
export interface ConditionAttribut {
  kind: 'attribut'
  attribut: string
  niveauMesure: FigureLevel
  valeurs: string[]
}

/**
 * Le seuil d'une Condition Valeur : ≥, < strict, ou entre (bornes incluses).
 * Forme élargie du noyau (`FiltreConditionElargie`) — le strict « au-dessous »
 * n'existe QUE ici, jamais dans le type stocké du Filtre (revue #1635).
 */
export type FiltreConditionValeur = Extract<
  FiltreConditionElargie,
  { kind: 'au-moins' | 'au-dessous' | 'entre' }
>

/**
 * Condition Valeur : la Cellule publiée du territoire mesuré (lui-même ou un
 * ancêtre, à `niveauMesure`) satisfait le seuil. Même loi de seuil que le
 * Filtre de population (`conditionTriFiltre`, `comparaison/loi.ts`).
 */
export interface ConditionValeur {
  kind: 'valeur'
  cellule: FigureCell
  niveauMesure: FigureLevel
  condition: FiltreConditionValeur
}

export type ConditionRegleStockee = ConditionNiveau | ConditionAttribut | ConditionValeur

/** Une Condition lettrée d'une Règle, avec son nom optionnel. */
export interface ConditionRegleEntree {
  /** Nom libre donné par l'auteur ; absent = la lettre seule identifie la Condition. */
  nom?: string
  condition: ConditionRegleStockee
}

/**
 * Une Règle stockée : Conditions lettrées + un texte d'expression tapé
 * verbatim + `auto` (vrai tant que l'auteur n'a rien tapé). Même enveloppe
 * que le stockage du Filtre de population (`FiltreSpecData`) — l'arbre
 * n'existe qu'à l'évaluation.
 */
export interface RegleSpecData {
  conditions: Record<string, ConditionRegleEntree>
  expression: string
  auto: boolean
}

/**
 * Une Branche d'un Choix (#1630, évaluation seule — le contenu relève du
 * document, #1632) : nom optionnel et expression sur les Conditions
 * partagées du Choix. La dernière Branche est « Sinon » : son expression
 * n'est jamais évaluée.
 */
export interface BrancheChoixSpec {
  nom?: string
  expression?: string
}

/** Un Choix : ses Conditions définies une fois et ses Branches ordonnées. */
export interface ChoixSpecData {
  conditions: Record<string, ConditionRegleEntree>
  branches: readonly BrancheChoixSpec[]
}
