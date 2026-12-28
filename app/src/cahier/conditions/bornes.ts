import type { FiltreCondition } from '@/comparaison/loi'

/**
 * La conversion bornes ↔ seuil, UNE seule pour les deux éditeurs de
 * conditions (Filtre de population et Règle de Page — décision propriétaire
 * 2026-12-28) : les glissières et les champs Minimum/Maximum manipulent des
 * bornes sur l'étendue observée ; le seuil stocké est celui du Filtre
 * (`au-moins` / `au-plus` / `entre`, bornes incluses). Une poignée laissée au
 * bout de l'étendue ne pose pas de borne de ce côté-là — une valeur tapée
 * égale à l'extrémité de l'étendue vaut pareil. Les deux poignées aux
 * extrémités rendent « libre » (aucune borne) : c'est la même notion libre que
 * le Filtre (`libre` sur l'entrée/prédicat) — chaque éditeur la porte dans sa
 * forme : entrée libre inerte au Filtre, seuil `{ kind: 'libre' }` du brouillon
 * de Règle (jamais stocké, voir `regles/types.ts`). Aucun seuil littéral ne
 * tient lieu de « sans borne ».
 */
export interface EtendueBornes {
  minimum: number
  maximum: number
}

/** Le seuil produit par des bornes posées, ou « libre » quand aucune borne ne l'est. */
export type SeuilDepuisBornes =
  | Extract<FiltreCondition, { kind: 'au-moins' | 'au-plus' | 'entre' }>
  | { kind: 'libre' }

/**
 * Le pas des glissières numériques, UNE définition partagée (les sliders de
 * `DetailCondition` et la tolérance d'extrémité ci-dessous) : un centième de
 * l'étendue observée, repli 1 quand l'étendue est un point.
 */
export function pasGlissiere(etendue: EtendueBornes): number {
  return (etendue.maximum - etendue.minimum) / 100 || 1
}

/**
 * Les bornes affichées d'un seuil déjà posé : lecture (inchangée dans les
 * deux éditeurs) — « au moins » laisse le maximum au bout de l'étendue,
 * « au plus » le minimum, « libre »/« dans » l'étendue entière. Sans étendue
 * observée, un seuil simple retombe sur sa propre valeur ; libre sans
 * étendue n'affiche rien (null).
 */
export function bornesDepuisCondition(
  condition: FiltreCondition | { kind: 'libre' } | undefined,
  libre: boolean,
  etendue: EtendueBornes | null,
): EtendueBornes | null {
  if (!condition || libre) return etendue
  if (condition.kind === 'entre') return { minimum: condition.minimum, maximum: condition.maximum }
  if (condition.kind === 'au-moins') return { minimum: condition.valeur, maximum: etendue?.maximum ?? condition.valeur }
  if (condition.kind === 'au-plus') return { minimum: etendue?.minimum ?? condition.valeur, maximum: condition.valeur }
  return etendue
}

/**
 * Le seuil produit par des bornes posées sur l'étendue observée : borne
 * haute au maximum observé → pas de borne haute (« au moins ») ; borne basse
 * au minimum observé → pas de borne basse (« au plus ») ; les deux aux
 * extrémités → « libre ». « Au bout » se juge à un demi-pas de glissière près
 * (`pasGlissiere`), jamais à l'égalité flottante exacte : une borne posée à
 * un cheveu de l'extrémité est la position d'extrémité de la glissière. Le
 * maximum est relevé au minimum posé (garde historique des glissières) avant
 * comparaison aux extrémités.
 */
export function conditionDepuisBornes(
  minimum: number,
  maximum: number,
  etendue: EtendueBornes,
): SeuilDepuisBornes {
  const borneMax = Math.max(maximum, minimum)
  const tolerance = pasGlissiere(etendue) / 2
  const auMinimum = Math.abs(minimum - etendue.minimum) <= tolerance
  const auMaximum = Math.abs(borneMax - etendue.maximum) <= tolerance
  if (auMinimum && auMaximum) return { kind: 'libre' }
  if (auMinimum) return { kind: 'au-plus', valeur: borneMax }
  if (auMaximum) return { kind: 'au-moins', valeur: minimum }
  return { kind: 'entre', minimum, maximum: borneMax }
}
