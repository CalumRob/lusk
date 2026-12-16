/**
 * Géométrie des sous-barres d'un créneau (#1452, #1482).
 *
 * Une seule source pour les rectangles dessinés (épaisseur, écarts, bloc centré
 * au milieu du créneau), leurs zones de survol (rectangles étendus aux bords du
 * créneau, frontières aux milieux des écarts) et la conversion pointeur →
 * sous-barre. Colonnes : axe des catégories X ; Lignes : Y.
 */
import type { FigureBarWidth } from './types'

/** L'écart entre sous-barres d'un même créneau (#1452). */
export const ECART_SOUS_BARRES = 4

export interface SousBarreCreneau {
  /** Position dans le créneau (0..n-1). */
  readonly index: number
  /** Centre du rectangle dessiné sur l'axe des catégories (unités viewBox). */
  readonly centre: number
  /** Bornes du rectangle dessiné sur l'axe des catégories. */
  readonly debut: number
  readonly fin: number
  /** Bornes de la zone de survol : rectangle étendu aux bords du créneau, frontières aux milieux des écarts. */
  readonly debutZone: number
  readonly finZone: number
  readonly epaisseur: number
}

export interface DispositionSousBarres {
  readonly epaisseur: number
  readonly sousBarres: readonly SousBarreCreneau[]
}

/**
 * L'épaisseur d'une SOUS-BARRE (#1452) : l'épaisseur historique du créneau
 * (#1369, « moyenne » inchangée en singleton) partagée entre ses sous-barres,
 * resserrée pour que le groupe tienne dans son créneau avec ses écarts.
 */
export function epaisseurSousBarre(
  creneau: number,
  n: number,
  barWidth: FigureBarWidth,
  horizontale: boolean,
): number {
  const plafond = horizontale ? 26 : 44
  const moyenne = Math.min(plafond, Math.max(8, creneau * 0.55))
  let totale: number
  if (barWidth === 'fine') totale = Math.max(6, moyenne * 0.55)
  else if (barWidth === 'large') totale = Math.min(Math.max(8, creneau * 0.82), plafond * 1.6)
  else totale = moyenne
  const nombre = Math.max(1, n)
  const part = totale / nombre
  const ajustee = (creneau * 0.9 - (nombre - 1) * ECART_SOUS_BARRES) / nombre
  return Math.max(4, Math.min(part, ajustee))
}

/** Disposition complète d'un créneau : rectangles dessinés + zones de survol étendues. */
export function dispositionSousBarres(
  centreCreneau: number,
  creneau: number,
  n: number,
  barWidth: FigureBarWidth,
  horizontale: boolean,
): DispositionSousBarres {
  const nombre = Math.max(1, n)
  const epaisseur = epaisseurSousBarre(creneau, nombre, barWidth, horizontale)
  const pas = epaisseur + ECART_SOUS_BARRES
  const debutCreneau = centreCreneau - creneau / 2
  const finCreneau = centreCreneau + creneau / 2
  const rectangles = Array.from({ length: nombre }, (_, index) => {
    const centre = centreCreneau + (index - (nombre - 1) / 2) * pas
    return { index, centre, debut: centre - epaisseur / 2, fin: centre + epaisseur / 2, epaisseur }
  })
  const sousBarres = rectangles.map((sous, index) => ({
    ...sous,
    debutZone: index === 0 ? debutCreneau : (rectangles[index - 1]!.fin + sous.debut) / 2,
    finZone: index === nombre - 1 ? finCreneau : (sous.fin + rectangles[index + 1]!.debut) / 2,
  }))
  return { epaisseur, sousBarres }
}

/**
 * L'index de la sous-barre sous une position de l'axe des catégories :
 * les zones de survol (rectangles étendus aux bords du créneau, frontières aux
 * milieux des écarts) donnent la correspondance exacte, à tout n et toute
 * largeur de barre (#1482).
 */
export function indexSousBarreDepuisPosition(position: number, disposition: DispositionSousBarres): number {
  for (const sous of disposition.sousBarres) {
    if (position < sous.finZone) return sous.index
  }
  return disposition.sousBarres[disposition.sousBarres.length - 1]?.index ?? 0
}
