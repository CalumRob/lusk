/**
 * Facette de composition d'une marque de Figure (ADR-0058, décision 5) :
 * ce que la composition/lecture partage entre les marques, sans branchement
 * `spec.bars` / `spec.courbe` / `mark` dans le code commun.
 *
 * Chaque marque en fournit une dans son dossier (`nuage/composition.ts`, ...),
 * enregistrée par `mark`. Une seule facette par couche : l'édition a la sienne.
 */
import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import type { CelluleRefRead } from '@/cellules'

import type { FigureDiscoveryResource } from '../discovery'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import type { ComposeFigureInput, FigureModel } from './types'
import type { ContexteVerbalisationFiltre, FiltreSpecData } from './filtreNotions'

export interface DescripteurCompositionMarque {
  readonly mark: CahierFigureSpec['mark']

  /** Les Cellules de base liées par la spec (hors Cellules de filtre). */
  cellulesBase(spec: CahierFigureSpec): FigureCell[]

  /** Les cibles de couleur déclarées par la spec (une par unité colorable, identité stable). */
  ciblesCouleur(spec: CahierFigureSpec): readonly { key: string; level: FigureLevel; territory?: unknown; cell?: FigureCell }[]

  /** Les filtres portés par les unités de la spec (segments de barres, etc.), hors filtre de figure. */
  filtresUnits(spec: CahierFigureSpec): (FiltreSpecData | undefined)[]

  /** Les lectures (Cellule + niveau) à acquérir. */
  lectures(
    spec: CahierFigureSpec,
    niveauCahier: FigureLevel | null | undefined,
    discovery: readonly FigureDiscoveryResource[] | undefined,
  ): CelluleRefRead[]

  /** Les sources servies (valeurs lues). */
  sourcesServies(
    spec: CahierFigureSpec,
    cohorts: readonly AdmittedCohort[],
    discovery: readonly FigureDiscoveryResource[],
  ): CohortSource[]

  /** Compose le modèle rendu. */
  composer(input: ComposeFigureInput): FigureModel

  /** Effet d'un prédicat au même niveau ou au-dessus de la cible (filtre). */
  effetPredicatHaut: 'inclusion' | 'aucun'

  /** Une ligne hors filtre est exclue de la population (Nuage seulement). */
  exclutHorsFiltre: boolean

  /** Verbalisation des filtres d'unités (segments/sous-barres) pour le sous-titre. */
  verbaliserFiltresUnits(
    spec: CahierFigureSpec,
    ctx: ContexteVerbalisationFiltre,
    libellesUnites?: ReadonlyMap<string, string>,
  ): string[]

  /** Texte d'aperçu du filtre pour ce modèle. */
  texteAppercuFiltre(modele: FigureModel): string | null

  /** Le texte de légende par défaut (null si la légende est gérée autrement). */
  texteLegendeDefaut(modele: FigureModel): string | null

  /** Clé de segment pour le groupement du dialogue territoire (null = filtre figure seul). */
  cleFiltreSegmentDialogue(cibleKey: string): string | null
}
