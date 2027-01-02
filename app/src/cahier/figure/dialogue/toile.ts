import { FORMATS, type ChoixFormat, type IdFormat } from '../../content'
import { fractionLargeurFigure, margesAlignementFigure, type AlignementFigure, type LargeurFigure } from '../../document'

/**
 * La taille de la toile de l'Éditeur de figure (#1663 revue round 6, absorbe la
 * partie toile de #1667, ADR-0062 §5) : la figure se rend à sa taille RÉELLE
 * dans le Format courant — largeur réelle = fraction de sa catégorie (`full`,
 * `two-thirds`, `half`, `third`, loi unique `fractionLargeurFigure`) appliquée
 * à la colonne du Format (`FORMATS`, entrée Web) — puis réduite UNIFORMÉMENT
 * (`echellePourTenir`) pour tenir dans la zone de gauche. Jamais reflowée à la
 * colonne : les largeurs relatives et les retours d'étiquettes restent ceux de
 * la page, seule l'échelle change. Le sélecteur de Format d'aperçu (#1667,
 * décision propriétaire 2026-12-30) liste les seuls Formats disponibles de
 * `FORMATS` — Web et Téléphone aujourd'hui ; A4 et Diapositives y entreront
 * d'eux-mêmes quand `FORMATS` les marquera disponibles avec leur colonne —
 * et fournit la colonne du Format choisi à ce même calcul, sans jamais
 * être stocké ni changer le Format du Cahier.
 */

/**
 * Les Formats d'aperçu proposés sur la toile (#1667) : dérivés de `FORMATS`,
 * jamais d'une liste recopiée — disponibles et porteurs de leur colonne.
 */
export function formatsApercuDisponibles(): readonly ChoixFormat[] {
  return FORMATS.filter((format) => format.disponible && (format.largeurColonnePx ?? 0) > 0)
}

/** Le Format d'aperçu par défaut : le Format courant du Cahier (premier Format du Cahier disponible). */
export function formatApercuParDefaut(): IdFormat {
  const formats = formatsApercuDisponibles()
  return formats.find((format) => !format.apercuSeul)?.id ?? formats[0]?.id ?? 'web'
}

/** La largeur en px de la colonne du Format, 0 tant qu'il n'est pas disponible avec sa colonne. */
export function largeurColonneFormatPx(idFormat: IdFormat): number {
  const format = FORMATS.find((entree) => entree.id === idFormat)
  return format?.disponible ? (format.largeurColonnePx ?? 0) : 0
}

/** La largeur en px de la colonne du Format courant (Web, seul Format du Cahier disponible aujourd'hui). */
export function largeurColonneFormatCourantPx(): number {
  return largeurColonneFormatPx('web')
}

/**
 * La largeur en px de la Figure dans le Format donné, avant réduction pour la
 * toile : la fraction de sa catégorie appliquée à la colonne du Format —
 * la même loi pour le Web (taille réelle) et pour le Téléphone en aperçu
 * (la colonne téléphone, comme la page et la toile sur téléphone).
 */
export function largeurFigurePourFormat(idFormat: IdFormat, largeur: LargeurFigure): number {
  const colonnePx = largeurColonneFormatPx(idFormat)
  if (!(colonnePx > 0)) return 0
  return Math.round(colonnePx * fractionLargeurFigure(largeur))
}

/** La largeur en px de la Figure dans le Format courant, avant réduction pour la toile. */
export function largeurReelleFigure(largeur: LargeurFigure): number {
  return largeurFigurePourFormat('web', largeur)
}

/**
 * La largeur de DISPOSITION de la figure (#1663 revue round 12, décision
 * propriétaire téléphone) : sur bureau, la taille réelle du Format ; sur
 * téléphone, la colonne disponible appliquée à la fraction de la catégorie —
 * comme la page sur téléphone, jamais la taille réelle réduite au tiers.
 * La hauteur reste plafonnée par `echellePourTenir` des deux côtés.
 */
export function largeurDispositionFigure(telephone: boolean, colonnePx: number, largeur: LargeurFigure): number {
  if (!telephone) return largeurReelleFigure(largeur)
  if (!Number.isFinite(colonnePx) || colonnePx <= 0) return 0
  return Math.floor(colonnePx * fractionLargeurFigure(largeur))
}

/**
 * Le facteur de réduction uniforme pour tenir dans la zone : le plus
 * contraignant de la largeur (colonne disponible / largeur réelle) et de la
 * hauteur (hauteur disponible / hauteur du contenu), borné à 1 (jamais
 * d'agrandissement). Une dimension non mesurée (≤ 0 ou non finie) ne contraint
 * pas — repli à 1, le CSS prend le relais.
 */
/** Le minimum sensible de la colonne de toile, en px (revue round 9 : une seule place). */
export const LARGEUR_MIN_COLONNE_TOILE_PX = 260

/**
 * La largeur de la colonne de toile (#1663 revue round 9) : celle de la figure
 * RÉDUITE (`largeurReelle × échelle`), jamais plus que la moitié du corps ni
 * moins que le minimum sensible. 0 quand le corps ou la figure n'est pas
 * mesuré (repli CSS du squelette). Les sections prennent le reste du corps.
 */
export function largeurColonneToileFigure(corpsPx: number, largeurReduitePx: number): number {
  if (!Number.isFinite(corpsPx) || corpsPx <= 0 || !Number.isFinite(largeurReduitePx) || largeurReduitePx <= 0) return 0
  return Math.max(LARGEUR_MIN_COLONNE_TOILE_PX, Math.min(largeurReduitePx, Math.floor(corpsPx / 2)))
}

/**
 * Le plafond de la colonne de toile sur bureau (#1667 revue) : la moitié du
 * corps, minimum sensible compris — la plus large place que la colonne peut
 * prendre, indépendamment de sa largeur COURANTE. C'est lui, et non la
 * colonne mesurée du moment, qui borne l'échelle de largeur ci-dessous :
 * juger l'échelle à la colonne courante piège la toile — la colonne dérivant
 * de la figure réduite, toute largeur est alors un point fixe, et la colonne
 * téléphone (358 px) traversée en aperçu ne laisserait jamais la figure Web
 * regagner sa place (mesuré : échelle 0,354 collée, colonne effondrée).
 */
export function plafondColonneToileFigure(corpsPx: number): number {
  if (!Number.isFinite(corpsPx) || corpsPx <= 0) return 0
  return Math.max(LARGEUR_MIN_COLONNE_TOILE_PX, Math.floor(corpsPx / 2))
}

export interface ColonneEtEchelleToileFigure {
  echelle: number
  largeurColonnePx: number
}

/**
 * La disposition conjointe de la toile (#1667 revue) : UNE loi pour l'échelle
 * et la colonne, calculées ensemble depuis des entrées indépendantes de la
 * colonne courante — corps, hauteur de zone (bureau : la colonne de gauche
 * entre en-tête et pied, moins barre d'outils et sélecteur d'aperçu ; les
 * éditeurs sous la figure défilent dans la colonne et n'entrent ni dans la
 * hauteur disponible ni dans la hauteur du contenu, qui ne mesure que le
 * dessin) et hauteur du dessin. Sur bureau, l'échelle de largeur se juge au
 * plafond du corps (`plafondColonneToileFigure`) ; sur téléphone, la
 * disposition épouse déjà la largeur et seule la hauteur épinglable réduit.
 * Corps non mesuré : colonne 0 (repli CSS du squelette), échelle par la
 * hauteur seule.
 */
export function colonneEtEchelleToileFigure(entree: {
  telephone: boolean
  largeurCorpsPx: number
  hauteurCorpsPx: number
  hauteurZonePx: number
  hauteurOutilsPx: number
  largeurDispositionPx: number
  hauteurContenuPx: number
}): ColonneEtEchelleToileFigure {
  const { telephone, largeurCorpsPx, hauteurCorpsPx, hauteurZonePx, hauteurOutilsPx, largeurDispositionPx, hauteurContenuPx } = entree
  const hauteurDisponiblePx = Math.max(0, (telephone ? plafondEpinglePx(hauteurCorpsPx) : hauteurZonePx) - hauteurOutilsPx)
  const echelle = telephone
    ? echellePourTenir(largeurDispositionPx, hauteurDisponiblePx, largeurDispositionPx, hauteurContenuPx)
    : echellePourTenir(plafondColonneToileFigure(largeurCorpsPx), hauteurDisponiblePx, largeurDispositionPx, hauteurContenuPx)
  return {
    echelle,
    largeurColonnePx: largeurColonneToileFigure(largeurCorpsPx, Math.round(largeurDispositionPx * echelle)),
  }
}

export interface StylesFigureReduite {
  /** La boîte extérieure : la place exacte de la figure réduite dans la colonne. */
  boite: Record<string, string> | undefined
  /** Le contenu disposé à la taille réelle, réduit par transform s'il ne tient pas. */
  contenu: Record<string, string> | undefined
}

/**
 * Les styles de la figure réduite (#1663 revue round 10) : SEULE la figure (le
 * dessin de la marque) est disposée à taille réelle puis réduite uniformément ;
 * la barre d'outils au-dessus et les éditeurs par ligne au-dessous restent hors
 * du transform, à taille 1:1 dans la colonne. Sans taille réelle mesurée
 * (montages isolés, tests), aucun style : le dessin prend la largeur du conteneur.
 */
export function stylesFigureReduite(entree: {
  largeurReellePx: number
  largeurReduitePx: number
  hauteurReduitePx: number
  echelle: number
  /** L'alignement du Brouillon (#1666) : les marges de la page sur la boîte, loi unique (`margesAlignementFigure`). */
  alignement?: AlignementFigure
}): StylesFigureReduite {
  const { largeurReellePx, largeurReduitePx, hauteurReduitePx, echelle, alignement } = entree
  const marges = alignement ? margesAlignementFigure(alignement) : undefined
  if (!(largeurReellePx > 0) || !(largeurReduitePx > 0)) return { boite: marges, contenu: undefined }
  const boite: Record<string, string> = { width: `${largeurReduitePx}px`, ...(marges ?? {}) }
  if (hauteurReduitePx > 0) boite.height = `${hauteurReduitePx}px`
  const contenu: Record<string, string> = { width: `${largeurReellePx}px` }
  if (echelle < 1) {
    contenu.transform = `scale(${echelle})`
    contenu.transformOrigin = 'top left'
  }
  return { boite, contenu }
}

/**
 * La part du corps défilant que l'ensemble épinglable (barre d'outils + figure)
 * peut occuper sur téléphone (#1663 revue round 13) : l'ancien budget de la
 * zone épinglée (~38 %), en une seule valeur — rien de ce qui défile ne doit
 * passer caché dessous (barre Expression de FiltreEditor comprise).
 */
export const PART_BUDGET_EPINGLE = 0.39

/** Le plafond en px de l'ensemble épinglable, pour une hauteur de corps donnée. */
export function plafondEpinglePx(corpsPx: number): number {
  if (!Number.isFinite(corpsPx) || corpsPx <= 0) return 0
  return Math.floor(corpsPx * PART_BUDGET_EPINGLE)
}

export function echellePourTenir(
  colonnePx: number,
  hauteurPx: number,
  largeurReellePx: number,
  hauteurContenuPx: number,
): number {
  let echelle = 1
  if (Number.isFinite(colonnePx) && colonnePx > 0 && Number.isFinite(largeurReellePx) && largeurReellePx > 0) {
    echelle = Math.min(echelle, colonnePx / largeurReellePx)
  }
  if (Number.isFinite(hauteurPx) && hauteurPx > 0 && Number.isFinite(hauteurContenuPx) && hauteurContenuPx > 0) {
    echelle = Math.min(echelle, hauteurPx / hauteurContenuPx)
  }
  return echelle
}
