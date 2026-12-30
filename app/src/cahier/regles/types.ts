import type { FiltreCondition } from '@/comparaison/loi'

import type { ListeConditionsCahier } from '../conditions/listeCahier'
import type { FigureCell, FigureLevel } from '../figure/types'

/**
 * Les formes stockées des Conditions d'une Règle (#1630, ADR-0059 décisions
 * 1–2). Module pur : aucune forme ne vit ailleurs — le validateur fermé du
 * document (#1631/#1632) et les éditeurs lisent ces types, le registre des
 * Conditions (`registreConditions.ts`) en déclare la loi par kind.
 */

/** Les kinds de Conditions du registre (#1630) : un ajout = une entrée de registre. */
export const CONDITION_KINDS = ['niveau', 'attribut', 'valeur', 'territoire', 'rang'] as const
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
 * Comparaison d'une Condition Rang (#1656, ADR-0060 décision 5) : N premiers /
 * N % premiers depuis la plus haute valeur, N derniers / N % derniers depuis
 * la plus basse — toujours la loi ADR-0053 (`comparaison/loi` : rang 1 = plus
 * haute valeur, ex æquo au meilleur rang, « N % » = rang ≤ N % × effectif
 * classé). `rang-min` (rang depuis le haut ≥ n) est conservé à l'évaluation
 * et à la validation pour compatibilité avec la forme historique (#1633) ;
 * l'éditeur n'offre que les quatre premières.
 */
export type ConditionComparaisonRang =
  | { kind: 'top-pourcent'; pourcentage: number }
  | { kind: 'bottom-pourcent'; pourcentage: number }
  | { kind: 'rang-max'; rang: number }
  | { kind: 'rang-bas-max'; rang: number }
  | { kind: 'rang-min'; rang: number }

/**
 * Condition Rang (#1656, ADR-0060 décision 5, Parmi territorial revue round 11) :
 * le rang du territoire mesuré (lui-même ou un ancêtre, à `niveauMesure`) pour
 * la Cellule classée (`cellule`, l'« Indicateur » de l'éditeur), au sein du
 * groupe `parmi` — les territoires DU MÊME NIVEAU MESURÉ qui partagent les
 * valeurs du territoire classé pour chacune des catégories `parmi` (ids des
 * Attributs de référence publiés) : vide = le niveau entier (toute la France).
 * Le groupe se définit donc PAR RAPPORT au territoire classé lui-même, jamais
 * par une expression sur les lettres ; un territoire sans valeur pour une
 * catégorie choisie est Inconnu.
 */
export interface ConditionRang {
  kind: 'rang'
  cellule: FigureCell
  niveauMesure: FigureLevel
  parmi: string[]
  comparaison: ConditionComparaisonRang
}

/**
 * Un territoire choisi d'une Condition Territoire : son identité dans la
 * Référence territoriale vivante (type + identifiant administratif), jamais
 * son nom — le nom se résout dans la référence chargée.
 */
export interface TerritoireChoisi {
  type: FigureLevel
  territoire: string
}

/**
 * Condition Territoire (#1665, ADR-0060) : le territoire mesuré EST l'un des
 * territoires choisis (recherche + sélection multiple dans l'éditeur
 * partagé). Aucun niveau mesuré, aucun ancêtre : l'identité du territoire
 * lui-même — la même loi sert les Filtres de population, les Règles et les
 * Contours, rien de propre à la carte. Liste vide = brouillon seulement
 * (rien choisi encore) : le validateur fermé la refuse en stocké, comme une
 * Condition Niveau sans niveau.
 */
export interface ConditionTerritoire {
  kind: 'territoire'
  territoires: TerritoireChoisi[]
}

export type ConditionRegleStockee = ConditionNiveau | ConditionAttribut | ConditionValeur | ConditionTerritoire | ConditionRang

/**
 * Une entrée de la liste des Conditions du Cahier (#1654), avec son nom
 * optionnel — la lettre est la clé dans `ListeConditionsCahier.entrees`.
 */
export interface ConditionRegleEntree {
  /** Nom libre donné par l'auteur ; absent = la lettre seule identifie la Condition. */
  nom?: string
  condition: ConditionRegleStockee
}

/** Ce que l’éditeur de Règle « S’applique si… » rend à son application (#1654, #1655) : l’expression (Page ou Modèle) et la liste éditée. */
export interface ApplicationReglePage {
  expression: string | undefined
  liste: ListeConditionsCahier
}

/**
 * Une Branche d'un Choix (#1630, évaluation seule — le contenu relève du
 * document, #1632) : nom optionnel et expression sur les lettres de la liste
 * des Conditions DU CAHIER (ADR-0060 décisions 1–2 — une seule liste, revue
 * round 3 : plus de Conditions locales au Choix). La dernière Branche est
 * « Sinon » : son expression n'est jamais évaluée.
 */
export interface BrancheChoixSpec {
  nom?: string
  expression?: string
}

/** Un Choix : ses Branches ordonnées, expressions sur la liste du Cahier. */
export interface ChoixSpecData {
  branches: readonly BrancheChoixSpec[]
}
