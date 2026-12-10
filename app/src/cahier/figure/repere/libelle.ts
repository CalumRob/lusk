/** Valeur de départ d'un repère (#1369). Le libellé, lui, naît vide : sans
 * libellé écrit, la ligne seule se dessine (décision propriétaire). */

/** Affichage du champ Valeur : nombre fr-FR (espaces de milliers, virgule). */
const nombreFrSaisie = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 10 })

export function formaterValeurRepere(value: number): string {
  return nombreFrSaisie.format(value)
}

/**
 * Saisie libre du champ Valeur (#1369) : texte brut accepté en fr-FR —
 * espaces de milliers ignorés, virgule décimale. `null` = entrée invalide,
 * l'appelant restaure la valeur précédente.
 */
export function analyserSaisieValeurRepere(texte: string): number | null {
  const nettoye = texte.replace(/\s/g, '').replace(',', '.')
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(nettoye)) return null
  const value = Number(nettoye)
  return Number.isFinite(value) ? value : null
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
