/** Formatage du libellé par défaut d'un repère et valeur de départ (#1369). */

const nombreFr = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

/**
 * Le libellé par défaut d'un repère : sa valeur formatée comme les valeurs de
 * la Figure, avec son unité quand il y en a une (« 60 % », « 30 000 km »,
 * « 60 » sans unité). Le libellé écrit par l'auteur le remplace.
 */
export function libelleRepereParDefaut(value: number, unite: string | null): string {
  const texte = nombreFr.format(value)
  return unite ? `${texte} ${unite}` : texte
}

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
