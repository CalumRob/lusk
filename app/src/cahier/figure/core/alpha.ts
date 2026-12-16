/**
 * L'alpha d'une unité de Figure (#1489) : un éclaircissement en pourcentage
 * (0–100) stocké par segment de Barres ou par série de Courbe ; absent = 100
 * (pleine couleur). Remplace le booléen « Demi-teinte » (~45 %).
 *
 * Un seul propriétaire de la formule de teinte et de l'identité de légende :
 * l'alpha éclaircit la couleur résolue, jamais une seconde palette.
 */

export const FIGURE_ALPHA_DEFAUT = 100
/** Valeur écrite par la migration de l'ancien booléen « Demi-teinte » (#1489). */
export const FIGURE_ALPHA_DEMI_TEINTE_MIGRATION = 45

/** L'alpha effectif d'une valeur stockée : absent = 100. */
export function alphaEffectif(alpha: number | undefined): number {
  return alpha ?? FIGURE_ALPHA_DEFAUT
}

/** La valeur à stocker pour un alpha demandé : 100 s'écrit absent (défaut). */
export function alphaStockee(alpha: number): number | undefined {
  if (!Number.isFinite(alpha)) return undefined
  const borne = Math.max(0, Math.min(100, alpha))
  return borne === FIGURE_ALPHA_DEFAUT ? undefined : borne
}

/** L'alpha porté par le modèle : absent quand la couleur est pleine (100). */
export function alphaModele(alpha: number | undefined): number | undefined {
  const valeur = alphaEffectif(alpha)
  return valeur === FIGURE_ALPHA_DEFAUT ? undefined : valeur
}

/** Applique l'alpha à une couleur résolue : même teinte éclaircie, jamais une autre palette. */
export function couleurAvecAlpha(couleur: string, alpha: number | undefined): string {
  const valeur = alphaEffectif(alpha)
  return valeur >= FIGURE_ALPHA_DEFAUT ? couleur : `color-mix(in srgb, ${couleur} ${valeur}%, transparent)`
}

/** La clé d'identité d'une entrée de légende : le suffixe porte la valeur d'alpha, jamais un booléen. */
export function cleLegendeAlpha(cle: string, alpha: number | undefined): string {
  const valeur = alphaEffectif(alpha)
  return valeur >= FIGURE_ALPHA_DEFAUT ? cle : `${cle}#alpha-${valeur}`
}
