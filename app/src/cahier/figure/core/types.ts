/**
 * Le noyau commun des Figures (#1375) : les types du modèle rendu, partagés
 * par tous les types de Figure, et l'entrée de composition.
 *
 * Aucune règle propre à un type ici : le Nuage et les Barres composent chacun
 * leur modèle dans leur module et importent ces formes. Le dispatch par type
 * vit dans ../grammar.ts.
 */

import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import type { Territoire } from '@/payload/types'

import type { FigureBarsModel } from '../barres/types'
import type { FigureAnneauModel } from '../anneau/types'
import type { FigureCourbeModel } from '../courbe/types'
import type { FigureDiscoveryResource } from '../discovery'
import type { FigureRepereAxis } from '../repere/types'
import type {
  CahierFigureSpec, CahierFigureSpecResolu, FigureAlignment, FigureAxisPresentationResolue, FigureColourScaleKind,
  FigureColourScaleMode, FigureLevel, FigureMark,
} from '../types'

export interface FigureTerritory {
  id: string
  type: string
  nom: string
}

export interface FigureAxis {
  encoding: 'x' | 'y'
  cell: CahierFigureSpec['encodings']['x']
  /** Le titre montré : la surcharge de l'auteur, ou le défaut. */
  title: string
  defaultTitle: string
  /** Vrai quand le titre vient encore des variables. */
  generated: boolean
  visible: boolean
  /** L'unité déclarée par le producteur, ou null. */
  unit: string | null
  /** Domaine DESSINÉ : naturel borné par l'Étendue auteur quand elle est écrite (#1612). */
  minimum: number
  maximum: number
  /** Le domaine naturel dérivé de la marque, avant Étendue (#1612 : indications du dialogue). */
  naturelMinimum?: number
  naturelMaximum?: number
  /**
   * Valeurs tombant hors du domaine dessiné, par côté (#1612) : présent
   * seulement quand des valeurs sont exclues du dessin par l'Étendue.
   */
  horsEtendue?: { bas: number; haut: number }
  /**
   * L'Étendue écrite ne laisse aucun domaine dessiné avec les données
   * actuelles (#1612 retour) : le domaine naturel ci-dessus est celui qui
   * s'applique réellement — le dialogue le dit au lieu de prétendre la borne.
   */
  etendueIgnoree?: boolean
  /** Présentation résolue de l'axe (#1611) : graduations, étiquettes, format. */
  presentation?: FigureAxisPresentationResolue
}

export interface FigurePoint {
  key: string
  territory: FigureTerritory
  x: number
  y: number
  isFocal: boolean
  /** Valeur numérique de Couleur (affichée) quand l'échelle numérique s'applique. */
  colourValue?: number
  /** Clé de catégorie quand la Couleur est catégorielle/référence (#1369 r18). */
  colourKey?: string
  fill?: string
  /**
   * Le point tombe hors du domaine dessiné (Étendue auteur sur x ou y,
   * #1612 retour) : le modèle décide, le tracé ne recalcule pas — le point
   * n'est pas dessiné, la flèche vient du compte `horsEtendue` des axes.
   */
  horsEtendue?: boolean
}

export interface FigureNonTracee {
  territory: FigureTerritory
  reasons: readonly string[]
}

export interface FigureLegendEntry {
  key: string
  label: string
  marker: 'dot' | 'square' | 'line'
  color?: string
  /** Alpha effectif porté par l'entrée (#1489, #1539) ; absent = pleine couleur. */
  alpha?: number
}

export interface FigureColourBand {
  key: string
  label: string
  color: string
  from: number
  to: number
}

export interface FigureColourLegend {
  kind: FigureColourScaleKind
  mode: FigureColourScaleMode
  title: string
  /** L'unité de la variable de Couleur, pour le seuil choisi. */
  unit?: string | null
  bands: readonly FigureColourBand[]
  colors: readonly string[]
  ticks: readonly number[]
  tickLabels: readonly string[]
  /** Where each tick sits along the ramp (0–1) when the ticks are not evenly spread. */
  tickPositions?: readonly number[]
  note?: string
}



export interface FigureModel {
  mark: FigureMark
  level: FigureLevel
  title: string
  titleGenerated: boolean
  titleVisible: boolean
  subtitle: string | null
  subtitleVisible: boolean
  titleAlign: FigureAlignment
  subtitleAlign: FigureAlignment
  axes: { x?: FigureAxis; y?: FigureAxis }
  points: readonly FigurePoint[]
  nonTracees: { count: number; rows: readonly FigureNonTracee[] }
  legend: { visible: boolean; entries: readonly FigureLegendEntry[] }
  colourLegend?: FigureColourLegend
  sources: { visible: boolean; entries: readonly CohortSource[] }
  emptyText: string | null
  /** La part Barres quand la Figure en est une (#1369) ; absente pour un Nuage. */
  bars?: FigureBarsModel
  /** La part Courbe quand la Figure en est une (#1471) ; absente pour les autres. */
  courbe?: FigureCourbeModel
  /** La part Anneau quand la Figure en est une (#1575) ; absente pour les autres. */
  anneau?: FigureAnneauModel
  /** Les repères résolus du Nuage, un par axe (#1369 r15) ; `label` absent = ligne seule. */
  reperes?: { x?: { value: number; label?: string; axis: FigureRepereAxis }; y?: { value: number; label?: string; axis: FigureRepereAxis } }
  /**
   * Le filtre de population (#1089) : sa verbalisation et le compte retenu
   * dans le contexte de composition courant (jamais dans le sous-titre lecteur).
   */
  filterInfo?: {
    verbalisation: string | null; retenues: number; total: number; erreur?: string | null
    /** Niveau des membres comptés (générateur déployé, #1488) : repli de l'aperçu sans segment. */
    memberLevel?: FigureLevel | null
  }
}

export interface ComposeFigureInput {
  /** La spec résolue sur la liste des Conditions du Cahier (#1654) — jamais la forme stockée. */
  spec: CahierFigureSpecResolu
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  focusTerritoryId?: string | null
  /** Le territoire du Cahier : défaut des segments liés au Cahier (#1369). */
  cahierTerritory?: Territoire | null
}
