/**
 * L'Anneau (#1575, groupes #1581) : une figure de groupes d'anneaux côte à
 * côte ; chaque groupe porte un nom affiché et des anneaux concentriques (3 au
 * plus), chacun une liste ordonnée de parts. Une part EST le segment partagé
 * des Barres (`FigureSegment`) : une Cellule, son rattachement territorial, un
 * filtre de population optionnel et un alpha.
 *
 * Aucun « Groupe comparé » : un anneau de comparaison est simplement un autre
 * anneau dont les parts portent un autre territoire ou un filtre, avec alpha.
 */
import type { FigureSegment, FigureSegmentResolu, FigureTerritoryBinding } from '../core/segment'
import type { FigureSort } from '../core/tri'
import type { FigureCell, FigureLevel } from '../types'

export type FigureAnneauPart = FigureSegment

/**
 * Les dispositions de la forme stockée d'avant #1581 (`rings` + `disposition`),
 * conservées pour la migration à la lecture : `concentriques` devient un groupe
 * de tous les anneaux, `cote-a-cote` un groupe par anneau.
 */
export const FIGURE_ANNEAU_DISPOSITIONS = ['concentriques', 'cote-a-cote'] as const
export type FigureAnneauDisposition = (typeof FIGURE_ANNEAU_DISPOSITIONS)[number]

/** Nombre maximal d'anneaux concentriques dans un groupe ; au-delà, le panneau offre un nouveau groupe. */
export const FIGURE_ANNEAU_MAX_CONCENTRIQUES = 3

/**
 * L'échelle de la figure : « chacun le sien » (chaque anneau a son propre tour
 * complet), ou « commun » (tous se lisent contre le plus grand tour complet).
 */
export const FIGURE_ANNEAU_ECHELLES = ['chacun-le-sien', 'commun'] as const
export type FigureAnneauEchelle = (typeof FIGURE_ANNEAU_ECHELLES)[number]
export const FIGURE_ANNEAU_ECHELLE_DEFAUT: FigureAnneauEchelle = 'chacun-le-sien'

/** Ce que vaut le cercle complet d'un anneau. */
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
  /** Le nom écrit de l'anneau (infobulle, aria) ; absent, le nom automatique (territoire de ses parts ou « Anneau N »). */
  label?: string
  /** Les parts, dans l'ordre écrit (le tri s'applique à l'affichage). */
  parts: FigureAnneauPart[]
  /** Le cercle complet de l'anneau (somme des parts par défaut). */
  tourComplet: FigureAnneauTourComplet
}

/**
 * Un groupe d'anneaux (#1581), comme un groupe de barres : les groupes sont
 * côte à côte, les anneaux d'un même groupe concentriques. Le nom écrit du
 * groupe est un texte du document de la Figure (#1600) ; le modèle le nomme
 * automatiquement par son premier anneau / son territoire.
 */
export interface FigureAnneauGroupe {
  /** L'identité stable du groupe : la cible d'ajout et l'édition le nomment par cet id. */
  id?: string
  /**
   * Ancienne valeur écrite du nom (#1598), tolérée à la lecture pour migrer
   * vers le nœud `figureGroupName` et portée en mémoire par la spec dérivée du
   * dialogue pour le champ « Nom du groupe » ; jamais persistée (#1600).
   */
  libelle?: string
  /** Les anneaux du groupe, dans l'ordre écrit (3 au plus en dessin). */
  rings: FigureAnneauRing[]
}

/** La part Anneau d'une Figure (`mark: 'arc'`). */
export interface FigureAnneauSpec {
  groupes: FigureAnneauGroupe[]
  echelle: FigureAnneauEchelle
  /** L'ordre affiché des parts dans chaque anneau (même loi que le tri des sous-barres). */
  tri: FigureSort
}

/** La forme résolue d'un anneau pour le moteur : parts au filtre résolu. */
export type FigureAnneauRingResolu = Omit<FigureAnneauRing, 'parts'> & { parts: FigureSegmentResolu[] }

/** La forme résolue d'un groupe d'anneaux pour le moteur. */
export type FigureAnneauGroupeResolu = Omit<FigureAnneauGroupe, 'rings'> & { rings: FigureAnneauRingResolu[] }

/** La part Anneau résolue pour le moteur (aucune écriture ne part de cette forme). */
export type FigureAnneauSpecResolu = Omit<FigureAnneauSpec, 'groupes'> & { groupes: FigureAnneauGroupeResolu[] }

/** Un anneau quelconque (stocké ou résolu) : seule la forme de la part change (#1654). */
export type FigureAnneauRingLike<Part> = Omit<FigureAnneauRing, 'parts'> & { parts: Part[] }

/** Un groupe d'anneaux quelconque, à la part près (voir `FigureAnneauRingLike`). */
export type FigureAnneauGroupeLike<Part> = Omit<FigureAnneauGroupe, 'rings'> & { rings: Array<FigureAnneauRingLike<Part>> }

/** Une part Anneau quelconque (stockée ou résolue), structure complète. */
export type FigureAnneauSpecLike<Part> = Omit<FigureAnneauSpec, 'groupes'> & { groupes: Array<FigureAnneauGroupeLike<Part>> }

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
  /** Le groupe auquel l'anneau appartient, par son id stable. */
  groupeId: string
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
  /** Les libellés des parts sans valeur de cet anneau (pour l'infobulle). */
  missingPartLabels: string[]
}

/** Un groupe rendu : son nom automatique et ses anneaux concentriques. */
export interface FigureAnneauGroupeModel {
  id: string
  /** Le nom automatique du groupe (premier anneau / territoire, sinon « Groupe N »). */
  name: string
  rings: FigureAnneauRingModel[]
}

export interface FigureAnneauLegendEntry {
  key: string
  categoryKey?: string
  label: string
  color: string
  alpha?: number
  missing: boolean
}

export interface FigureAnneauModel {
  echelle: FigureAnneauEchelle
  tri: FigureSort
  /** L'unité de la figure (commune à tous les anneaux) quand elle existe. */
  unit: string | null
  /** Source de la Couleur : par indicateur/territoire, ou null quand une variable pilote la couleur. */
  colourSource: 'cellule' | 'territoire' | null
  /** Les groupes d'anneaux, dans l'ordre écrit (y compris non dessinés, avec leur raison). */
  groupes: FigureAnneauGroupeModel[]
  /** Tous les anneaux à plat, dans l'ordre écrit (raccourci de lecture, dérivé des groupes). */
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
