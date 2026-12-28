import type { FiltreCondition } from '@/comparaison/loi'

import type { FigureCell, FigureLevel } from '../figure/types'
import type { FiltreSpecData } from '../figure/core/filtreNotions'

/**
 * Les formes stockées des Conditions d'une Règle (#1630, ADR-0059 décisions
 * 1–2). Module pur : aucune forme ne vit ailleurs — le validateur fermé du
 * document (#1631/#1632) et les éditeurs lisent ces types, le registre des
 * Conditions (`registreConditions.ts`) en déclare la loi par kind.
 */

/** Les kinds de Conditions du registre (#1630) : un ajout = une entrée de registre. */
export const CONDITION_KINDS = ['niveau', 'attribut', 'valeur', 'rang'] as const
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
 * Condition Valeur : la Cellule publiée du territoire mesuré (lui-même ou un
 * ancêtre, à `niveauMesure`) satisfait le seuil. Stocké : EXACTEMENT les
 * seuils du Filtre de population (`FiltreCondition` : au-moins / au-plus /
 * entre, bornes incluses — amendement ADR-0059 du 2026-12-28) : une seule loi
 * (`conditionTriFiltre`, `comparaison/loi.ts`), un seul vocabulaire.
 *
 * L'état d'édition est la forme du Filtre (`{ condition, libre? }`, revue
 * round 9) : `libre: true` = aucun seuil encore posé (Valeur fraîche ou
 * ramenée aux deux extrémités), le placeholder ne naissant que dans
 * `conditions/bornes.ts` (`etatLibre()`). BROUILLON seulement : le validateur
 * fermé refuse un `libre` stocké (une Règle enregistrée a toujours un seuil),
 * le panneau bloque l'application tant qu'il est présent, et l'évaluation
 * d'une Règle stockée ne le rencontre jamais (garde Inconnu dans le registre).
 */
export interface ConditionValeur {
  kind: 'valeur'
  cellule: FigureCell
  niveauMesure: FigureLevel
  condition: Extract<FiltreCondition, { kind: 'au-moins' | 'au-plus' | 'entre' }>
  /** Brouillon du panneau seulement : aucun seuil posé (« choisissez un seuil »). Jamais stocké. */
  libre?: boolean
}

/**
 * Comparaison d'une Condition Rang : top/bottom X % du groupe, ou rang <= n / >= n.
 * Rang 1 = valeur la plus haute (loi ADR-0053). Top X % = rang <= X % * effectif eligible.
 * Bottom X % compte depuis la valeur la plus basse.
 */
export type ConditionComparaisonRang =
  | { kind: 'top-pourcent'; pourcentage: number }
  | { kind: 'bottom-pourcent'; pourcentage: number }
  | { kind: 'rang-max'; rang: number }
  | { kind: 'rang-min'; rang: number }

/**
 * Condition Rang : rang du territoire mesure (lui-meme ou un ancetre) pour une Cellule
 * publiee, au sein d'un groupe defini comme une population de figure (Filtre de population).
 * Le rang suit la loi ADR-0053 (rangMembre/rangs).
 */
export interface ConditionRang {
  kind: 'rang'
  cellule: FigureCell
  niveauMesure: FigureLevel
  groupe: FiltreSpecData
  comparaison: ConditionComparaisonRang
}

export type ConditionRegleStockee = ConditionNiveau | ConditionAttribut | ConditionValeur | ConditionRang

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
