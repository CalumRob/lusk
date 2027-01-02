/**
 * La grammaire d'une Figure de Cahier (ADR-0051 §6, #1272).
 *
 * Rows × mark × encodings, en données pures : aucun Vue, aucune I/O, aucun
 * libellé. Une Figure nomme ses Cellules par l'identité producteur (ressource
 * + toutes ses coordonnées déclarées), jamais par un texte. Les valeurs, unités
 * et intitulés viennent de la découverte producteur ; ce module ne possède que
 * la forme.
 */

import type { TerritoireType } from '@/payload/types'
import { TYPES_TERRITOIRE } from '@/payload/types'

/** Le niveau des territoires d'une Figure : les lignes de cette tranche. */
export type FigureLevel = TerritoireType

/** Les niveaux d'une Figure sont les niveaux territoriaux, un seul owner. */
export const FIGURE_LEVELS = TYPES_TERRITOIRE

/** L'ensemble fermé des marques (CONTEXT.md « Figure »). */
export const FIGURE_MARKS = [
  'point', 'bar', 'line', 'area', 'arc', 'cell', 'number', 'map',
] as const
export type FigureMark = (typeof FIGURE_MARKS)[number]

export const FIGURE_ENCODINGS = ['x', 'y', 'size', 'colour'] as const
export type FigureEncoding = (typeof FIGURE_ENCODINGS)[number]

/** Une Cellule publiée : identité producteur + toutes ses coordonnées. */
export interface FigureCell {
  resource: string
  coordinates: Record<string, string>
}

/**
 * Une couleur par attribut de la référence territoriale (#1369 r17) : jamais
 * de Cellule, jamais de lecture — la catégorie vient du territoire lui-même.
 */
export interface FigureColourReference {
  kind: 'reference'
  attribute: string
}

/** La source de Couleur : une Cellule, un attribut de référence, ou le choix
 * par territoire / par indicateur (Barres, Courbe, #1539). */
export type FigureColourSource = FigureCell | FigureColourReference | FigureColourSourceChoice

/** La source de Couleur « par territoire / par indicateur » (#1539) : l'ancienne
 * bascule `colourSource` des Barres/Courbe, portée désormais par l'encodage. */
export const FIGURE_COULEUR_SOURCE_PARS = ['territoire', 'cellule'] as const
export type FigureCouleurSourcePar = (typeof FIGURE_COULEUR_SOURCE_PARS)[number]

export interface FigureColourSourceChoice {
  kind: 'source'
  par: FigureCouleurSourcePar
}

/** Les lignes d'une Figure : une cohorte de niveau. */
export type FigureRows = { kind: 'level'; level: FigureLevel }

/** L'alignement d'un texte de Figure : à gauche ou au centre. */
export const FIGURE_ALIGNMENTS = ['gauche', 'centre'] as const
export type FigureAlignment = (typeof FIGURE_ALIGNMENTS)[number]

/** L'alignement appliqué quand l'auteur n'en a pas choisi. */
export const FIGURE_ALIGNEMENT_DEFAUT: FigureAlignment = FIGURE_ALIGNMENTS[0]

/**
 * Les drapeaux d'affichage qui restent dans la spec : uniquement les drapeaux
 * de dessin (Points d'une Courbe, Noms des barres). Les éléments de texte
 * partagés (titre, sous-titre, titres d'axes, légende, sources) sont des nœuds
 * de texte du document : leur **présence** est la vérité (#1607).
 */
export interface FigureDisplay {
  /** Marqueurs de points d'une Courbe (#1471) : absent = masqués (défaut). */
  points?: boolean
  /** Noms des barres sur le dessin (#1564) : absent = affichés (défaut). */
  names?: boolean
}

/**
 * La présentation portée par le Brouillon de figure (#1666) qui ne vit pas
 * dans la spec : la présence des éléments de texte (des nœuds du document,
 * leur présence est la vérité, #1607) et la Mise en page portée par les
 * attributs du nœud Figure (largeur, hauteur, alignement). Tout le reste de
 * la présentation (espacement, axes, couleurs, style, repères, drapeaux de
 * toile) est dans la spec et passe par les opérations de figure.
 */
export interface PresentationFigureBrouillon {
  /** Les types de nœuds de texte présents dans la figure commise (ordre libre). */
  elements?: readonly string[]
  largeur?: import('@/cahier/document').LargeurFigure
  hauteur?: import('@/cahier/document').HauteurFigure
  alignement?: import('@/cahier/document').AlignementFigure
}

/** Options de l'insertion d'une Figure (« Nue » = aucun nœud de texte, #1607). */
export interface OptionsInsertionFigure {
  nue?: boolean
  /** La présentation du Brouillon, commise dans le même pas que la spec (#1666). */
  presentation?: PresentationFigureBrouillon
}

/** Les textes de l'auteur ; absents, l'élément est généré depuis ses variables. */
export interface FigureTexts {
  title?: string
  subtitle?: string
  x?: string
  y?: string
  /** Le libellé de l'entrée de légende ; absent, il vient du niveau. */
  legend?: string
  /** Libellé de sources écrit par l'auteur ; absent, le texte dérivé est montré. */
  source?: string
}

/** Échelle de couleur numérique pour l'encodage Couleur (#1336). */
export const FIGURE_COLOUR_SCALE_KINDS = ['sequentielle', 'divergente'] as const
export type FigureColourScaleKind = (typeof FIGURE_COLOUR_SCALE_KINDS)[number]

export const FIGURE_COLOUR_SCALE_MODES = ['classes', 'continu'] as const
export type FigureColourScaleMode = (typeof FIGURE_COLOUR_SCALE_MODES)[number]

/** Les classes offertes : un choix fermé de 3 à 10 (#1391 retour), jamais un nombre libre hors bornes. */
export const FIGURE_COLOUR_SCALE_CLASSES = [3, 4, 5, 6, 7, 8, 9, 10] as const
export type FigureColourScaleClasses = (typeof FIGURE_COLOUR_SCALE_CLASSES)[number]

export type FigureColourScaleCenter =
  | { kind: 'milieu' }
  | { kind: 'zero' }
  | { kind: 'value'; value: number }

export interface FigureColourScale {
  /**
   * Identifiant du module des échelles : « chaine » pour une chaîne d'arrêts
   * explicite (#1391), « personnalise » et les préréglages historiques
   * (`terracotta`, `corail-indigo`…) lus en migration, résolus en chaînes.
   */
  preset: string
  /** Le kind d'une chaîne explicite ; absent = déduit du préréglage historique. */
  kind?: FigureColourScaleKind
  mode: FigureColourScaleMode
  /** Nombre de classes (bornes inclusives) ; utilisé en mode classes. */
  classes: FigureColourScaleClasses
  /**
   * Les arrêts ordonnés de la chaîne : ≥ 2 en séquentielle (au plus 5),
   * exactement 3 en divergente (bas, centre, haut). Absent seulement pour
   * les préréglages historiques, résolus à la lecture.
   */
  colors?: string[]
  /** Centre d'une divergente ; absent = milieu de l'étendue montrée. */
  center?: FigureColourScaleCenter
}

/** Couleurs choisies par l'auteur ; absentes, les couleurs par défaut s'appliquent. */
export interface FigureColours {
  /** Couleur de la figure (série unique). */
  mark?: string
  /** Couleurs par catégorie (clé = libellé/valeur de catégorie). */
  categories?: Record<string, string>
  /** Échelle numérique quand Couleur porte une valeur numérique. */
  scale?: FigureColourScale
}

/** Les alignements choisis par l'auteur ; absents, tout est à gauche. */
export interface FigureAlignments {
  title?: FigureAlignment
  subtitle?: FigureAlignment
}

/* ------------------------------------------------------- Axes (#1611) */

/** Les formats d'étiquettes d'un axe numérique : présentation des valeurs publiées. */
export const FIGURE_AXIS_FORMATS = ['auto', 'milliers', 'decimales1', 'pourcentage'] as const
export type FigureAxisFormat = (typeof FIGURE_AXIS_FORMATS)[number]

export type FigureAxisKey = 'x' | 'y'

/** La nature d'un axe pour une marque : valeurs continues ou catégories. */
export type FigureAxisKind = 'numerique' | 'categorie'

/**
 * La présentation d'UN axe, écrite par l'auteur dans la spec de la Figure.
 * Les champs numériques et catégoriels coexistent : la composition de chaque
 * marque ne lit que ceux de la nature de l'axe (un réglage orphelin est ignoré).
 */
export interface FigureAxisPresentation {
  /** Graduations (traits de l'axe des valeurs) affichées ? Absent = oui. */
  ticks?: boolean
  /** Étiquettes de l'axe affichées ? Absent = oui. */
  labels?: boolean
  /** Format des étiquettes d'un axe numérique ; absent = auto. */
  format?: FigureAxisFormat
  /** Étiquettes d'un axe de catégories inclinées à 45° ? Absent = non. */
  inclineLabels?: boolean
  /**
   * Renommages des libellés d'un axe de catégories, par clé de catégorie :
   * valeur d'axe (Courbe) ou id de créneau / barre (Barres). Absent = aucun.
   */
  labelOverrides?: Record<string, string>
  /**
   * L'Étendue d'un axe numérique (#1612 : CONTEXT.md « Étendue (d'axe) ») :
   * borne basse / haute dessinée par l'auteur. Absente, le domaine naturel
   * dérivé de la marque s'applique. Un axe de catégories n'a jamais d'étendue.
   */
  minimum?: number
  maximum?: number
}

/** La présentation des deux axes d'une Figure ; absente = défauts d'aujourd'hui. */
export interface FigureAxesPresentation {
  x?: FigureAxisPresentation
  y?: FigureAxisPresentation
}

/** La présentation résolue d'un axe pour le rendu. */
export interface FigureAxisPresentationResolue {
  ticksVisible: boolean
  labelsVisible: boolean
  format: FigureAxisFormat
  inclineLabels: boolean
  /** Borne basse de l'Étendue auteur (#1612), si elle est écrite et finie. */
  minimum?: number
  /** Borne haute de l'Étendue auteur (#1612), si elle est écrite et finie. */
  maximum?: number
}

/** La présentation résolue par défaut d'un axe : tout ce que le rendu fait aujourd'hui. */
export function presentationAxeParDefaut(): FigureAxisPresentationResolue {
  return { ticksVisible: true, labelsVisible: true, format: 'auto', inclineLabels: false }
}

/* --------------------------------------------------- Espacement (#1613) */

/** Les densités d'espacement interne d'une Figure : une seule loi, aucun réglage par écart. */
export const FIGURE_SPACINGS = ['compact', 'normal', 'aere'] as const
export type FigureSpacing = (typeof FIGURE_SPACINGS)[number]

/** La densité appliquée quand l'auteur n'en a pas choisi : l'espacement d'aujourd'hui. */
export const ESPACEMENT_FIGURE_DEFAUT: FigureSpacing = 'normal'

/* ------------------------------------------------------- Barres (#1369) */

// La part Barres vit dans son module ; la spec de Figure ne fait que la nommer.

import type { FigureAnneauSpec, FigureAnneauSpecResolu } from './anneau/types'

export type { FigureBar, FigureBarGroup, FigureBarsSpec, FigureBarGroupResolu, FigureBarResolu, FigureBarsSpecResolu } from './barres/types'

export type { FigureReperes } from './repere/types'
/* ------------------------------------------------------ Courbe (#1471) */

// La part Courbe vit dans son module ; la spec de Figure ne fait que la nommer.
export type { FigureCourbeSpec } from './courbe/types'

import type { FigureBarsSpec, FigureBarsSpecResolu } from './barres/types'
import type { FigureCourbeSpec } from './courbe/types'
import type { FiltreSpecData } from './core/filtreNotions'
import type { FigureReperes } from './repere/types'

/** Une Figure de Cahier : le nom qui la distingue de la Figure legacy de l'Atelier. */
export interface CahierFigureSpec {
  /** Le Préréglage de départ, conservé comme donnée : la grammaire ne le lit pas. */
  prereglage: string
  mark: FigureMark
  rows: FigureRows
  encodings: {
    x?: FigureCell
    y?: FigureCell
    size?: FigureCell
    colour?: FigureColourSource
  }
  display: FigureDisplay
  texts: FigureTexts
  /** Facultatif : les Figures enregistrées avant #1306 n'en portent pas. */
  alignments?: FigureAlignments
  /** Facultatif : couleurs choisies par l'auteur. */
  colours?: FigureColours
  /** Facultatif : présentation des axes (graduations, étiquettes, format, renommages). */
  axes?: FigureAxesPresentation
  /** Facultatif : densité d'espacement interne (#1613) ; absent = Normal, l'espacement d'aujourd'hui. */
  spacing?: FigureSpacing
  /** La part Barres : présente seulement quand `mark` vaut « bar » (#1369). */
  bars?: FigureBarsSpec
  /** La part Courbe : présente seulement quand `mark` vaut « line » (#1471). */
  courbe?: FigureCourbeSpec
  /** La part Anneau : présente seulement quand `mark` vaut « arc » (#1575). */
  anneau?: FigureAnneauSpec
  /** Les repères par axe du Nuage (#1369 r15) ; les Barres portent les leurs dans `bars`. */
  reperes?: FigureReperes
  /**
   * Le filtre de population de l'auteur (#1654, ADR-0060 décision 2) : une
   * expression sur les lettres de la liste des Conditions du Cahier, vide
   * (absente) = aucune restriction. Les Conditions elles-mêmes vivent au
   * niveau du Cahier (`Cahier.conditions`), jamais ici.
   */
  filtre?: string
}

/**
 * L'échec propre à UNE figure (#1654 revue 2) : le message à montrer et si
 * relire peut le réparer. Une erreur de lecture se répare en relisant
 * (« Réessayer ») ; une erreur de définition du filtre — lettre absente,
 * Condition de niveau, expression illisible — est déterministe : l'auteur
 * ouvre le filtre, aucun « Réessayer » n'est offert.
 */
export interface ErreurFigure {
  message: string
  reessayable: boolean
}

/**
 * La spec résolue pour le moteur (#1654) : même forme, mais chaque
 * expression de filtre remplacée par son arbre résolu sur la liste du
 * Cahier. Produite par `resoudreSpecFigure` aux frontières du document —
 * jamais stockée, jamais écrite dans un nœud.
 */
export type CahierFigureSpecResolu = Omit<CahierFigureSpec, 'filtre' | 'bars' | 'anneau'> & {
  filtre?: FiltreSpecData
  bars?: FigureBarsSpecResolu
  anneau?: FigureAnneauSpecResolu
}

/** Les valeurs d'affichage par défaut : les drapeaux de dessin seuls. */
export function displayedByDefault(): FigureDisplay {
  return { points: false }
}
