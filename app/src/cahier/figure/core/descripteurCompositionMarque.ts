/**
 * Facette de composition d'une marque de Figure (ADR-0058, decision 5) :
 * ce que la composition/lecture partage entre les marques, sans branchement
 * `spec.bars` / `spec.courbe` / `mark` dans le code commun.
 *
 * Chaque marque en fournit une dans son dossier (`nuage/composition.ts`, ...),
 * enregistree par `mark`. Une seule facette par couche : l'edition a la sienne.
 */
import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import type { CelluleRefRead } from '@/cellules'

import type { FigureDiscoveryResource } from '../discovery'
import type { CahierFigureSpec, FigureCell, FigureLevel } from '../types'
import type { ComposeFigureInput, FigureModel } from './types'
import type { ContexteVerbalisationFiltre, FiltreSpecData } from './filtre'

export interface DescripteurCompositionMarque {
  readonly mark: CahierFigureSpec['mark']

  /** Les Cellules de base liees par la spec (hors Cellules de filtre). */
  cellulesBase(spec: CahierFigureSpec): FigureCell[]

  /** Les filtres portes par les unites de la spec (segments de barres, etc.), hors filtre de figure. */
  filtresUnits(spec: CahierFigureSpec): (FiltreSpecData | undefined)[]

  /** Les lectures (Cellule + niveau) a acquerir. */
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

  /** Compose le modele rendu. */
  composer(input: ComposeFigureInput): FigureModel

  /** Effet d'un predicat au meme niveau ou au-dessus de la cible (filtre). */
  effetPredicatHaut: 'inclusion' | 'aucun'

  /** Une ligne hors filtre est exclue de la population (Nuage seulement). */
  exclutHorsFiltre: boolean

  /** Verbalisation des filtres d'unites (segments/sous-barres) pour le sous-titre. */
  verbaliserFiltresUnits(
    spec: CahierFigureSpec,
    ctx: ContexteVerbalisationFiltre,
    libellesUnites?: ReadonlyMap<string, string>,
  ): string[]

  /** Texte d'apercu du filtre pour ce modele. */
  texteAppercuFiltre(modele: FigureModel): string | null

  /** Le texte de legende par defaut (null si la legende est geree autrement). */
  texteLegendeDefaut(modele: FigureModel): string | null

  /** Cle de segment pour le groupement du dialogue territoire (null = filtre figure seul). */
  cleFiltreSegmentDialogue(cibleKey: string): string | null
}
