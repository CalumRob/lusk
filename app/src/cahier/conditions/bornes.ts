import type { FiltreCondition } from '@/comparaison/loi'

import { descripteurCondition } from '../regles/registreConditions'
import type { ConditionRegleStockee, ConditionValeur } from '../regles/types'

/**
 * La conversion bornes ↔ seuil, UNE seule pour les deux éditeurs de
 * conditions (Filtre de population et Règle de Page — décisions propriétaire
 * 2026-12-28, revues rounds 7–9) : les glissières et les champs
 * Minimum/Maximum manipulent des bornes sur l'étendue observée ; le seuil
 * stocké est celui du Filtre (`au-moins` / `au-plus` / `entre`, bornes
 * incluses). Une poignée laissée au bout de l'étendue ne pose pas de borne de
 * ce côté-là — une valeur tapée égale à l'extrémité de l'étendue vaut pareil.
 *
 * UNE forme d'édition pour les deux éditeurs (revue round 9) : celle que le
 * Filtre stocke déjà, `{ condition, libre? }` — `libre: true` quand aucune
 * borne n'est posée (les deux poignées aux extrémités). Le placeholder
 * `au-moins 0` que le format stocké du Filtre exige sous `libre: true` ne
 * naît QUE dans `etatLibre()` ci-dessous ; aucun autre code ne l'écrit, et il
 * ne signifie jamais un seuil. Pour la Règle, cette même forme vit dans le
 * brouillon du panneau (`ConditionValeur.condition` + `libre`) : le validateur
 * fermé refuse un `libre` stocké, donc une Règle enregistrée a toujours un
 * vrai seuil.
 */
export interface EtendueBornes {
  minimum: number
  maximum: number
}



/** Seuil numérique du Filtre (au-moins / au-plus / entre), jamais la condition catégorielle « dans ». */
export type ConditionSeuil = Extract<FiltreCondition, { kind: 'au-moins' | 'au-plus' | 'entre' }>

/** L'état d'édition partagé d'un seuil numérique : condition seuil + drapeau libre du Filtre. */
export interface SeuilEditeur {
  condition: ConditionSeuil
  libre?: boolean
}

/** État d'édition lu depuis une entrée (la condition peut aussi être catégorielle « dans »). */
export type EtatConditionEditeur = { condition: FiltreCondition; libre?: boolean }

/**
 * L'état libre (aucune borne posée), produit en UN seul endroit : le
 * placeholder du format stocké du Filtre (`au-moins 0`) vit ici et nulle part
 * ailleurs. Il ne se lit jamais comme un seuil — `libre: true` le court-circuite
 * partout (verbalisation, évaluation, expression automatique du Filtre).
 */
export function etatLibre(): SeuilEditeur {
  return { condition: { kind: 'au-moins', valeur: 0 }, libre: true }
}

/**
 * Le pas des glissières numériques, UNE définition partagée (les sliders de
 * `DetailCondition` et la tolérance d'extrémité ci-dessous) : un centième de
 * l'étendue observée, repli 1 quand l'étendue est un point.
 */
export function pasGlissiere(etendue: EtendueBornes): number {
  return (etendue.maximum - etendue.minimum) / 100 || 1
}

/**
 * Les bornes affichées d'un état d'édition déjà posé : lecture (inchangée dans
 * les deux éditeurs) — « au moins » laisse le maximum au bout de l'étendue,
 * « au plus » le minimum, libre/« dans » l'étendue entière. Sans étendue
 * observée, un seuil simple retombe sur sa propre valeur ; libre sans étendue
 * n'affiche rien (null). L'état arrive dans sa forme d'édition complète
 * (`{ condition, libre? }` d'une entrée du Filtre ou d'une Valeur de Règle) :
 * aucun appelant ne passe un `libre` séparé.
 */
export function bornesDepuisCondition(
  editeur: EtatConditionEditeur | undefined,
  etendue: EtendueBornes | null,
): EtendueBornes | null {
  if (!editeur || editeur.libre) return etendue
  const condition = editeur.condition
  if (condition.kind === 'entre') return { minimum: condition.minimum, maximum: condition.maximum }
  if (condition.kind === 'au-moins') return { minimum: condition.valeur, maximum: etendue?.maximum ?? condition.valeur }
  if (condition.kind === 'au-plus') return { minimum: etendue?.minimum ?? condition.valeur, maximum: condition.valeur }
  return etendue
}

/** Les deux façons de juger un indicateur (décision UX propriétaire) : par ses bornes, ou par son rang. */
export type ModeJugeCondition = 'valeur' | 'rang'

/**
 * La bascule Valeur ↔ Rang d'une Condition d'indicateur (#1656, décision UX
 * propriétaire) : l'indicateur et son niveau mesuré sont CONSERVÉS, tout le
 * reste est RÉINITIALISÉ (aucune borne ni comparaison cachée ne survit au
 * switch) — même lettre, un seul pas d'édition chez l'hôte. Vers Valeur :
 * seuil libre (`etatLibre()`, incomplet tant qu'aucune borne n'est posée).
 * Vers Rang : le défaut frais du registre (Parmi vide, comparaison par défaut).
 * Null si la Condition n'est pas un jugement d'indicateur (mode déjà actif,
 * ou kind sans Cellule).
 */
export function basculerModeJugeCondition(
  condition: ConditionRegleStockee,
  mode: ModeJugeCondition,
): ConditionRegleStockee | null {
  if (mode === 'rang' && condition.kind === 'valeur') {
    // Source unique du Rang frais (Parmi vide, comparaison par défaut) : le
    // défaut du registre — jamais une seconde copie ici. Seuls l'indicateur
    // et son niveau mesuré viennent de la Condition courante.
    const defaut = descripteurCondition('rang')?.editeur.defaut()
    if (!defaut || defaut.kind !== 'rang') return null
    return { ...defaut, cellule: condition.cellule, niveauMesure: condition.niveauMesure }
  }
  if (mode === 'valeur' && condition.kind === 'rang') {
    const valeur: ConditionValeur = {
      kind: 'valeur',
      cellule: condition.cellule,
      niveauMesure: condition.niveauMesure,
      ...etatLibre(),
    }
    return valeur
  }
  return null
}

/**
 * L'état d'édition produit par des bornes posées sur l'étendue observée :
 * borne haute au maximum observé → pas de borne haute (au moins) ; borne
 * basse au minimum observé → pas de borne basse (au plus) ; les deux aux
 * extrémités → libre (etatLibre()). Le bout se juge à un demi-pas de
 * glissière près (pasGlissiere), jamais à l'égalité flottante exacte : une
 * borne posée à un cheveu de l'extrémité est la position d'extrémité de la
 * glissière. Le maximum est relevé au minimum posé (garde historique des
 * glissières) avant comparaison aux extrémités.
 */
export function conditionDepuisBornes(
  minimum: number,
  maximum: number,
  etendue: EtendueBornes,
): SeuilEditeur {
  const borneMax = Math.max(maximum, minimum)
  const tolerance = pasGlissiere(etendue) / 2
  const auMinimum = Math.abs(minimum - etendue.minimum) <= tolerance
  const auMaximum = Math.abs(borneMax - etendue.maximum) <= tolerance
  if (auMinimum && auMaximum) return etatLibre()
  if (auMinimum) return { condition: { kind: 'au-plus', valeur: borneMax } }
  if (auMaximum) return { condition: { kind: 'au-moins', valeur: minimum } }
  return { condition: { kind: 'entre', minimum, maximum: borneMax } }
}
