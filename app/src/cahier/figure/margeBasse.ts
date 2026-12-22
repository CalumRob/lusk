/**
 * La marge basse des Figures (#1613 round 3) : la géométrie du dessin
 * s'arrête juste sous les étiquettes d'axe, plus une garde — l'espace mort
 * fixe qui restait sous les graduations en toutes densités (18 px sous la
 * dernière ligne en Colonnes droites, planchers hérités ailleurs) est
 * supprimé. L'écart visible étiquettes → légende est alors produit par la
 * loi de densité elle-même : `--figure-gap` (8 px en Normal, 2 en Compact,
 * 20 en Aéré) entre le bas du dessin et la légende, et
 * `calc(var(--figure-gap-serre) * 2)` entre le bas du dessin et le titre
 * d'axe X quand il est écrit. Normal change donc sur ce seul écart
 * (26 px → ~11 px étiquettes → légende) ; tout le reste de Normal est
 * inchangé.
 *
 * Une seule loi pour toutes les marques dont les étiquettes vivent sous le
 * tracé : chaque marque calcule l'extension réelle de ses étiquettes sous
 * le bas du tracé (lignes droites, projection inclinée, longueur verticale,
 * spans HTML des graduations, traits seuls), cette fonction ajoute la
 * garde et plafonne à la réserve — elle-même normalisée sur la hauteur
 * totale résolue de la Figure (Hauteur + respir de densité, #1613 round 2),
 * jamais écrasante pour le tracé. L'Anneau n'a pas d'étiquettes d'axe :
 * inchangé. La géométrie partagée de la fiche (`CAHIER_FIGURE_GEOMETRY`)
 * n'est pas touchée : les Figures portent leur propre marge basse.
 *
 * Round 4 : le plafond ne doit jamais laisser déborder une étiquette. Les
 * marques qui ne tronquaient pas encore leurs libellés inclinés (Courbe,
 * Barres en Lignes) tronquent désormais à ce qui tient dans la réserve
 * (`caracteresInclinesMax`), comme les Barres en Colonnes le faisaient
 * déjà via leur place disponible — le plafond devient inaccessible par
 * construction, à toute hauteur × densité.
 *
 * Module pur : aucun Vue, aucune I/O.
 */
import { CAHIER_FIGURE_AXIS } from '@/fiche/cahierFigureGrammaire'

/** Garde sous le dernier glyphe d'étiquette : le dessin finit juste sous lui. */
export const GARDE_SOUS_ETIQUETTE = 3

/** Décalage de la première ligne d'étiquettes sous le tracé (baseline des marques). */
export const BASE_ETIQUETTE_BASSE = 18

/** Interligne des étiquettes droites sous le tracé (unités viewBox). */
export const INTERLIGNE_ETIQUETTE = 13

/** Descente des glyphes sous leur baseline (police d'étiquette 11 px). */
export const DESCENTE_ETIQUETTE = 3

/**
 * Décalage des noms de Barres en Lignes sous le centre de leur créneau
 * (leur baseline de départ) : leurs étiquettes tournées partent de là.
 */
export const DECALAGE_ETIQUETTE_LIGNE = 4

/** Hauteur de la boîte de ligne des spans de graduations (11 px × 1,2, arrondie). */
const HAUTEUR_BOITE_SPAN = 14

/** Extension des traits d'axe X sous le tracé quand aucune étiquette n'est dessinée. */
export function extensionTraitsAxe(): number {
  return CAHIER_FIGURE_AXIS.tickLength
}

/** Extension d'étiquettes droites de `lignes` lignes sous le tracé (0 = traits seuls). */
export function extensionEtiquettesDroites(lignes: number): number {
  if (lignes <= 0) return extensionTraitsAxe()
  return BASE_ETIQUETTE_BASSE + (lignes - 1) * INTERLIGNE_ETIQUETTE + DESCENTE_ETIQUETTE
}

/** Extension d'étiquettes inclinées à 45° (ancre en fin : projection verticale pleine). */
export function extensionEtiquettesInclinees(debordementPx: number): number {
  return BASE_ETIQUETTE_BASSE + debordementPx + DESCENTE_ETIQUETTE
}

/** Extension d'étiquettes verticales (ancre en fin : longueur pleine vers le bas). */
export function extensionEtiquettesVerticales(longueurPx: number): number {
  return BASE_ETIQUETTE_BASSE + longueurPx + DESCENTE_ETIQUETTE
}

/**
 * Extension des spans HTML de graduations sous l'axe (Nuage, Barres en
 * Lignes) : leur haut est décalé de `xLabelOffset` sous le tracé, leur
 * boîte de ligne s'ajoute en dessous.
 */
export function extensionEtiquettesSpanAxe(): number {
  return CAHIER_FIGURE_AXIS.xLabelOffset + HAUTEUR_BOITE_SPAN
}

/**
 * Extension d'étiquettes inclinées en Barres Lignes : le nom tourné part du
 * centre du dernier créneau (décalage `DECALAGE_ETIQUETTE_LIGNE` au-dessus
 * du bas du tracé au pire), sa projection verticale pleine s'ajoute en
 * dessous — même métrique que les inclinées verticales.
 */
export function extensionEtiquettesInclineesLignes(debordementPx: number): number {
  return DECALAGE_ETIQUETTE_LIGNE + debordementPx + DESCENTE_ETIQUETTE
}

/**
 * Combien de caractères inclinés tiennent dans la marge basse réservée,
 * pour un départ sous le tracé donné (BASE + descente en Colonnes/Courbe,
 * décalage + descente en Lignes) : les marques tronquent leurs libellés
 * à ce compte, ellipse comprise (round 4).
 */
export function caracteresInclinesMax(reserve: number, depart: number, largeurCaractere: number): number {
  return Math.max(1, Math.floor((reserve - depart - GARDE_SOUS_ETIQUETTE) / (largeurCaractere * Math.SQRT1_2)))
}

/**
 * La place maximale réservée aux étiquettes sous le tracé pour une hauteur
 * totale donnée : le bas de la Figure peut grandir jusqu'ici, jamais
 * écraser le tracé. Normalisée sur la hauteur résolue (Hauteur + densité).
 */
export function reserveMargeBasse(hauteurTotale: number, haut: number): number {
  return Math.max(96, hauteurTotale - haut - 64)
}

/**
 * La marge basse : l'extension réelle des étiquettes sous le tracé, plus la
 * garde, plafonnée à la réserve quand elle est fournie.
 */
export function margeBasseFigure(extension: number, reserve?: number): number {
  const besoin = Math.max(0, Math.ceil(extension)) + GARDE_SOUS_ETIQUETTE
  return reserve === undefined ? besoin : Math.min(besoin, reserve)
}
