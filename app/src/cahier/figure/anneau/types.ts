/**
 * L'Anneau (#1575) : une figure d'un ou plusieurs anneaux, chacun une liste
 * ordonnée de parts. Une part EST le segment partagé des Barres (`FigureSegment`) :
 * une Cellule, son rattachement territorial, un filtre de population optionnel
 * et un alpha.
 *
 * Aucun « Groupe comparé » : un anneau de comparaison est simplement un autre
 * anneau dont les parts portent un autre territoire ou un filtre, avec alpha.
 */
import type { FigureSegment, FigureTerritoryBinding } from '../core/segment'
import type { FigureBarSort } from '../barres/types'
import type { FigureCell, FigureLevel } from '../types'

export type FigureAnneauPart = FigureSegment

/** L'arrangement du dessin : anneaux concentriques (défaut) ou côte à côte. */
export const FIGURE_ANNEAU_DISPOSITIONS = ['concentriques', 'cote-a-cote'] as const
export type FigureAnneauDisposition = (typeof FIGURE_ANNEAU_DISPOSITIONS)[number]
export const FIGURE_ANNEAU_DISPOSITION_DEFAUT: FigureAnneauDisposition = 'concentriques'

/** Nombre maximal d'anneaux dessinés en concentrique ; au-delà, le panneau offre le côte à côte. */
export const FIGURE_ANNEAU_MAX_CONCENTRIQUES = 3

/**
 * L'échelle de la figure : « chacun le sien » (chaque anneau a son propre tour
 * complet), ou « commun » (tous se lisent contre le plus grand tour complet).
 */
export const FIGURE_ANNEAU_ECHELLES = ['chacun-le-sien', 'commun'] as const
export type FigureAnneauEchelle = (typeof FIGURE_ANNEAU_ECHELLES)[number]
export const FIGURE_ANNEAU_ECHELLE_DEFAUT: FigureAnneauEchelle = 'chacun-le-sien'

/** Ce que vaut le tour complet d'un anneau. */
export const FIGURE_ANNEAU_TOURS = ['somme', 'pour-cent', 'cellule', 'nombre'] as const
export type FigureAnneauTourKind = (typeof FIGURE_ANNEAU_TOURS)[number]

export type FigureAnneauTourComplet =
  | { kind: 'somme' }
  | { kind: 'pour-cent' }
  | { kind: 'cellule'; cell: FigureCell; territory: FigureTerritoryBinding }
  | { kind: 'nombre'; valeur: number }

export interface FigureAnneauRing {
  /** L'identité stable de l'anneau : la sélection et l'édition le nomment par cet id. */
  id?: string
  /** Le nom écrit de l'anneau ; absent, le nom automatique (territoire de ses parts ou « Anneau N »). */
  label?: string
  /** Les parts, dans l'ordre écrit (le tri s'applique à l'affichage). */
  parts: FigureAnneauPart[]
  /** Le tour complet de l'anneau (somme des parts par défaut). */
  tourComplet: FigureAnneauTourComplet
}

/** La part Anneau d'une Figure (`mark: 'arc'`). */
export interface FigureAnneauSpec {
  rings: FigureAnneauRing[]
  disposition: FigureAnneauDisposition
  echelle: FigureAnneauEchelle
  /** L'ordre affiché des parts dans chaque anneau (même loi que le tri des sous-barres). */
  tri: FigureBarSort
}

/* ------------------------------------------------------------ modèle rendu */

export interface FigureAnneauPartModel {
  /** La clé de la PART (identité de sa Cellule) : partagée entre anneaux pour l'emphase. */
  key: string
  /** La clé unique d'occurrence dans cet anneau : sélection de la toile. */
  occurrenceKey: string
  /** La clé écrite de la part (`anneauId::rang`), pour les opérations d'édition. */
  sourceKey: string
  cellLabel: string
  /** Le libellé de la part dans la légende des parts (indicateur ou territoire selon la source). */
  label: string
  value: number | null
  reason: string | null
  unit: string | null
  fill: string
  alpha?: number
  /** La part du tour complet dessinée (0–1), ou null quand la part n'est pas dessinée. */
  fraction: number | null
  /** La part du tour complet en pourcentage (0–100), pour l'infobulle. */
  share: number | null
  missing: boolean
  /** Comptes d'un filtre de population recalculé sur ce segment, pour l'aperçu du filtre. */
  passingMembers?: number
  memberTotal?: number
  memberLevel?: FigureLevel
  membresRetenus?: number
  membresTotal?: number
}

export interface FigureAnneauRingModel {
  id: string
  label: string
  unit: string | null
  /** Les parts dans l'ordre affiché (tri appliqué). */
  parts: FigureAnneauPartModel[]
  /** Le tour complet effectif (échelle commune comprise), en valeur de l'anneau. */
  tourComplet: number | null
  /** La somme des parts disponibles (null si aucune valeur). */
  total: number | null
  /** Vrai quand l'anneau est dessiné (dans ses limites). */
  drawn: boolean
  /** La raison lisible quand l'anneau n'est pas dessiné. */
  reason: string | null
  missing: boolean
  /** Le libellé du reste non couvert (0–1) quand il reste une part du tour. */
  remainder: number
  /** Vrai quand le reste inclut une part sans valeur (tour fixe). */
  remainderInclutAbsence: boolean
  /** Les libellés des parts sans valeur de cet anneau (pour la légende et l'infobulle). */
  missingPartLabels: string[]
}

export interface FigureAnneauLegendEntry {
  key: string
  categoryKey?: string
  label: string
  color: string
  alpha?: number
  missing: boolean
}

export interface FigureAnneauRingLegendEntry {
  key: string
  label: string
  color?: string
  missing?: boolean
}

export interface FigureAnneauModel {
  disposition: FigureAnneauDisposition
  echelle: FigureAnneauEchelle
  tri: FigureBarSort
  /** L'unité de la figure (commune à tous les anneaux) quand elle existe. */
  unit: string | null
  /** Source de la Couleur : par indicateur/territoire, ou null quand une variable pilote la couleur. */
  colourSource: 'cellule' | 'territoire' | null
  /** Tous les anneaux, dans l'ordre écrit (y compris non dessinés, avec leur raison). */
  rings: FigureAnneauRingModel[]
  /** Les entrées de légende des parts (une par clé de couleur, alpha et absence compris). */
  legend: FigureAnneauLegendEntry[]
  /** Le tour complet commun de l'échelle « commun », quand elle s'applique. */
  tourCommun: number | null
  emptyText: string | null
  toutesIndisponibles: boolean
}

/** Le niveau de lecture d'une part, pour les lectures et le filtre. */
export type FigureAnneauNiveau = FigureLevel
