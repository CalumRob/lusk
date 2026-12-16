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

/** La part d'une entrée de légende qui la distingue à l'œil : libellé, couleur résolue, alpha effectif. */
export interface IdentiteEntreeLegende {
  label: string
  color: string
  alpha?: number
  missing?: boolean
}

/**
 * Effondre les entrées de légende visuellement identiques en UNE entrée, la
 * première occurrence gardée (ordre et clé compris) (#1489 ronde 2).
 *
 * Une série générée déployée produit un membre par territoire portant le nom
 * écrit de sa génératrice, sa couleur de catégorie et son alpha : 43 lignes
 * identiques ne font pas 43 entrées. Même nom mais couleur ou alpha différent
 * = entrées distinctes, jamais fusionnées. L'absence fait partie de
 * l'identité : le libellé rendu en porte le suffixe, deux entrées dont l'une
 * seulement est indisponible ne s'affichent pas pareil.
 *
 * Propriétaire unique de l'identité visuelle d'une entrée, appliqué à la
 * construction de la légende de chaque marque (Courbe, Barres) : le modèle
 * détaillé, le modèle rendu, l'écran et l'impression/PDF qui héritent de ces
 * entrées ne peuvent pas diverger.
 */
export function dedupliquerEntreesLegende<T extends IdentiteEntreeLegende>(entrees: readonly T[]): T[] {
  const vues = new Set<string>()
  const out: T[] = []
  for (const entree of entrees) {
    const cle = JSON.stringify([entree.label, entree.color, alphaEffectif(entree.alpha), entree.missing === true])
    if (vues.has(cle)) continue
    vues.add(cle)
    out.push(entree)
  }
  return out
}
