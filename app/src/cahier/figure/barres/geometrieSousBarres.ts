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
  /** L'écart effectif entre deux sous-barres voisines (0 quand le créneau est saturé). */
  readonly ecart: number
  readonly sousBarres: readonly SousBarreCreneau[]
}

interface DimensionsSousBarres {
  epaisseur: number
  ecart: number
}

/** La part utile du créneau visée tant que la place le permet (marge respiratoire). */
const PART_CRENEAU = 0.9
/** Plancher d'épaisseur d'une sous-barre, tant que le créneau peut le contenir. */
const EPAISSEUR_PLANCHER = 1

/**
 * Dimensions d'un créneau : l'épaisseur et l'écart effectifs. Les écarts
 * (4 px historiques) se resserrent d'abord vers 0 ; les barres s'amincissent
 * ensuite, avec un plancher ~1 px tant que le créneau le permet, et toujours
 * assez pour que N sous-barres tiennent dans le créneau sans déborder.
 */
function dimensionsSousBarres(
  creneau: number,
  n: number,
  barWidth: FigureBarWidth,
  horizontale: boolean,
): DimensionsSousBarres {
  const nombre = Math.max(1, n)
  const plafond = horizontale ? 26 : 44
  const moyenne = Math.min(plafond, Math.max(8, creneau * 0.55))
  let totale: number
  if (barWidth === 'fine') totale = Math.max(6, moyenne * 0.55)
  else if (barWidth === 'large') totale = Math.min(Math.max(8, creneau * 0.82), plafond * 1.6)
  else totale = moyenne
  const largeurCible = creneau * PART_CRENEAU
  let epaisseur = Math.max(EPAISSEUR_PLANCHER, totale / nombre)
  let ecart = 0
  if (nombre === 1) {
    epaisseur = Math.min(epaisseur, creneau)
    return { epaisseur, ecart }
  }
  if (nombre * epaisseur <= largeurCible) {
    ecart = Math.min(ECART_SOUS_BARRES, (largeurCible - nombre * epaisseur) / (nombre - 1))
  } else {
    ecart = 0
    const parBarre = largeurCible / nombre
    if (parBarre >= EPAISSEUR_PLANCHER) epaisseur = parBarre
    else if (creneau / nombre >= EPAISSEUR_PLANCHER) epaisseur = EPAISSEUR_PLANCHER
    else epaisseur = creneau / nombre
  }
  return { epaisseur, ecart }
}

/**
 * L'épaisseur d'une SOUS-BARRE (#1452) : l'épaisseur historique du créneau
 * (#1369, « moyenne » inchangée en singleton) partagée entre ses sous-barres,
 * resserrée pour que le groupe tienne toujours dans son créneau.
 */
export function epaisseurSousBarre(
  creneau: number,
  n: number,
  barWidth: FigureBarWidth,
  horizontale: boolean,
): number {
  return dimensionsSousBarres(creneau, n, barWidth, horizontale).epaisseur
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
  const { epaisseur, ecart } = dimensionsSousBarres(creneau, nombre, barWidth, horizontale)
  const pas = epaisseur + ecart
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
  return { epaisseur, ecart, sousBarres }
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
