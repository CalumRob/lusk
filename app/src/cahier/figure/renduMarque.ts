import type { Component } from 'vue'

import type { HauteurFigure } from '../document'
import type { CahierScatterPoint, CahierScatterTooltipContent, ScatterTitleBox } from './marks/cahierScatterGeometry'
import type { FigureModel } from './core/types'
import type { CahierFigureSpecResolu, FigureMark, FigureSpacing } from './types'
import { renduNuage } from './nuage/rendu'
import { renduBarres } from './barres/rendu'
import { renduCourbe } from './courbe/rendu'
import { renduAnneau } from './anneau/rendu'

/** Contexte de rendu dans l'éditeur (FigureNodeView). */
export interface ContexteRenduEditeur {
  uid: string
  spec: CahierFigureSpecResolu
  modele: FigureModel
  axisYText: string
  height: HauteurFigure
  /** La densité résolue (#1613) : elle porte le respir du dessin, la Hauteur reste la base. */
  espacement: FigureSpacing
  plotLabel: string
  loading: boolean
  erreur: string | null
  /** Relance les lectures en échec (« Réessayer » porté par la marque, round 3). */
  surReessayer?: () => void
  editable: boolean
  domainKey: string
  scatterPoints: CahierScatterPoint[]
  describe: (point: CahierScatterPoint) => CahierScatterTooltipContent
  onGeometry: (box: ScatterTitleBox) => void
  onEditBarLabel: (barId: string, libelle: string | null) => void
  onEditGroupLabel: (groupeId: string, libelle: string | null) => void
}

/** Contexte de rendu en lecture seule (DocumentRenderer). */
export interface ContexteRenduLecteur {
  uid: string
  spec: CahierFigureSpecResolu
  modele: FigureModel
  axisYText: string
  height: HauteurFigure
  /** La densité résolue (#1613) : elle porte le respir du dessin, la Hauteur reste la base. */
  espacement: FigureSpacing
  plotLabel: string
  loading: boolean
  erreur: string | null
  /** Relance les lectures en échec (« Réessayer » porté par la marque, round 3). */
  surReessayer?: () => void
  domainKey: string
  scatterPoints: CahierScatterPoint[]
  describe: (point: CahierScatterPoint) => CahierScatterTooltipContent
  onGeometry: (box: ScatterTitleBox) => void
}

/** Entrée de légende documentaire (couleur par clé). */
export interface EntreeLegendeRendu {
  key: string
  color?: string
}

/** Données de la légende documentaire d'une marque. */
export interface LegendeDocumentaireRendu {
  /** Entrées du modèle avec leur couleur (pour glyphe + clé). */
  entrees: readonly EntreeLegendeRendu[]
  /** Glyphe de chaque entrée. */
  formeGlyphe: 'square' | 'line'
  /** Entrées de repli quand le document n'a pas encore de nœuds d'entrée. */
  repli: readonly { key: string; label: string }[]
  /** Source de couleur nommant le titre de légende, ou null. */
  sourceCouleur: 'cellule' | 'territoire' | null
}

/**
 * Facette de rendu d'une marque (ADR-0058 décision 5) : choisit le composant
 * de graphique et ses props, et décrit la légende documentaire. Les vues
 * partagées dispatchent par là, sans branchement sur `spec.bars` / `spec.courbe`.
 */
export interface DescripteurRenduMarque {
  readonly mark: FigureMark
  readonly composant: Component
  /** La marque peut rendre ce modèle (garde la condition v-if). */
  peutRendre(modele: FigureModel): boolean
  propsEditeur(ctx: ContexteRenduEditeur): Record<string, unknown>
  propsLecteur(ctx: ContexteRenduLecteur): Record<string, unknown>
  /** Le graphique réserve le rail du titre Y via un slot (Nuage). */
  readonly slotTitreY: boolean
  /** Légende documentaire du bloc figureLegend ; null si absente. */
  legendeDocumentaire(spec: CahierFigureSpecResolu, modele: FigureModel): LegendeDocumentaireRendu | null
}

/** Registre des facettes de rendu, clé = mark. */
export const REGISTRE_RENDU_MARQUES: Partial<Record<FigureMark, DescripteurRenduMarque>> = {
  point: renduNuage,
  bar: renduBarres,
  line: renduCourbe,
  arc: renduAnneau,
}

/** Facette de rendu d'une marque, ou undefined si la marque n'en a pas. */
export function descripteurRenduOptionnel(mark: FigureMark): DescripteurRenduMarque | undefined {
  return REGISTRE_RENDU_MARQUES[mark]
}

/** Facette de rendu d'une marque ; erreur si absente. Réservé aux contrôles d'enregistrement/contrat. */
export function descripteurRendu(mark: FigureMark): DescripteurRenduMarque {
  const d = descripteurRenduOptionnel(mark)
  if (!d) throw new Error(`Aucun descripteur de rendu pour la marque « ${mark} ».`)
  return d
}

/** Variables CSS des glyphes d'entrée de légende (--figure-legend-entry-N), pilotées par la facette de rendu. */
export function styleVariablesGlyphesLegende(spec: CahierFigureSpecResolu, modele: FigureModel): Record<string, string> {
  const style: Record<string, string> = {}
  const entrees = descripteurRenduOptionnel(spec.mark)?.legendeDocumentaire(spec, modele)?.entrees ?? []
  entrees.forEach((entree, i) => {
    if (entree.color) style[`--figure-legend-entry-${i}`] = entree.color
  })
  return style
}
