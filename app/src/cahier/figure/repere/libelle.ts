/** Valeur de départ d'un repère (#1369). Le libellé, lui, naît vide : sans
 * libellé écrit, la ligne seule se dessine (décision propriétaire). */

/**
 * La valeur d'un repère qui vient d'être allumé : le milieu de l'axe, à deux
 * chiffres significatifs. Un point de départ que l'auteur remplace, jamais
 * une statistique des données (ADR-0053).
 */
export function valeurRepereParDefaut(axe: { minimum: number; maximum: number } | null): number {
  if (!axe) return 1
  const milieu = (axe.minimum + axe.maximum) / 2
  return Number.isFinite(milieu) && milieu !== 0 ? Number(milieu.toPrecision(2)) : 1
}
