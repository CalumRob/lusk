import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import type { FigureModel } from '../grammar'
import type { FigureDiscoveryResource } from '../discovery'
import type { FiltreSpecData } from '../core/filtre'
import type { CahierFigureSpec, FigureEncoding, FigureLevel } from '../types'

export type ChoixRessource = { resource: FigureDiscoveryResource; preselect?: { coordinate: string; value: string } }

export type ResultatChoixRessource = {
  draftCoords: Record<string, string>
  draftMultiCourbe?: Record<string, string[]>
  mobileDetails?: boolean
  /** La ressource a été appliquée sans écran de détails (commit immédiat / navigation). */
  appliqueSansDetails?: boolean
}

export type ContextePanneau = {
  spec: CahierFigureSpec
  discovery: readonly FigureDiscoveryResource[]
  niveauActif: FigureLevel
  reference: readonly Territoire[]
  territoire: Territoire | null
  modeleBrouillon: FigureModel | null
  valeursChargement: boolean
  cohorts: AdmittedCohort[]
  activeEncoding: FigureEncoding | null
  selectedResource: FigureDiscoveryResource | null
  draftCoords: Record<string, string>
  draftMultiCourbe: Record<string, string[]>
  draftFiltre: FiltreSpecData
  appliquer: (operation: (spec: CahierFigureSpec) => CahierFigureSpec) => void
  resetDetail: () => void
  selectEncoding: (enc: FigureEncoding) => void
  nextRequiredEmpty: (enc: FigureEncoding | null) => FigureEncoding | null
  applyCurrentToEncoding: () => boolean
  isPhone: () => boolean
}

export interface PanneauMarqueExpose {
  choisirRessource(hit: ChoixRessource, ctx: ContextePanneau): ResultatChoixRessource
  confirmer(ctx: ContextePanneau): 'valider' | 'continue' | 'handled'
  commettreAvantValider(ctx: ContextePanneau): void
  selectionPendanteComplete(ctx: ContextePanneau): boolean
  raisonBlocage(ctx: ContextePanneau): string | null
  libelleAction(ctx: ContextePanneau): string | null
  reinitialiser(): void
  onCoordChange(name: string, value: string, ctx: ContextePanneau): { draftCoords: Record<string, string>; draftMultiCourbe?: Record<string, string[]> } | null
  aDesValeursMultiples(ctx: ContextePanneau): boolean
  valeursChoisies(coordName: string, ctx: ContextePanneau): string[]
}
