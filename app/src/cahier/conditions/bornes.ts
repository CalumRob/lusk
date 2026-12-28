import type { FiltreCondition } from '@/comparaison/loi'

/**
 * La conversion bornes ↔ seuil, UNE seule pour les deux éditeurs de
 * conditions (Filtre de population et Règle de Page — décision propriétaire
 * 2026-12-28) : les glissières et les champs Minimum/Maximum manipulent des
 * bornes sur l'étendue observée ; le seuil stocké est celui du Filtre
 * (`au-moins` / `au-plus` / `entre`, bornes incluses). Une poignée laissée au
 * bout de l'étendue ne pose pas de borne de ce côté-là — une valeur tapée
 * égale à l'extrémité de l'étendue vaut pareil. Les deux poignées aux
 * extrémités rendent « libre » (aucune borne) : chaque éditeur la traduit
 * dans son vocabulaire (Filtre : condition libre inerte ; Règle : le seuil
 * par défaut du registre, « au moins 0 »).
 */
export interface EtendueBornes {
  minimum: number
  maximum: number
}

/** Le seuil produit par des bornes posées, ou « libre » quand aucune borne ne l'est. */
export type SeuilDepuisBornes = FiltreCondition | { kind: 'libre' }

/**
 * Les bornes affichées d'un seuil déjà posé : lecture (inchangée dans les
 * deux éditeurs) — « au moins » laisse le maximum au bout de l'étendue,
 * « au plus » le minimum, « libre »/« dans » l'étendue entière. Sans étendue
 * observée, un seuil simple retombe sur sa propre valeur ; libre sans
 * étendue n'affiche rien (null).
 */
export function bornesDepuisCondition(
  condition: FiltreCondition | undefined,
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
 * extrémités → « libre ». Le maximum est relevé au minimum posé (garde
 * historique des glissières) avant comparaison aux extrémités.
 */
export function conditionDepuisBornes(
  minimum: number,
  maximum: number,
  etendue: EtendueBornes,
): SeuilDepuisBornes {
  const borneMax = Math.max(maximum, minimum)
  const auMinimum = minimum === etendue.minimum
  const auMaximum = borneMax === etendue.maximum
  if (auMinimum && auMaximum) return { kind: 'libre' }
  if (auMinimum) return { kind: 'au-plus', valeur: borneMax }
  if (auMaximum) return { kind: 'au-moins', valeur: minimum }
  return { kind: 'entre', minimum, maximum: borneMax }
}
