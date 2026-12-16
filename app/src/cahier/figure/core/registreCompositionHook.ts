import type { FigureMark } from '../types'
import type { CahierFigureSpec } from '../types'
import type { FigureModel } from './types'
import type { ContexteVerbalisationFiltre, FiltreSpecData } from './filtre'

export type ResolveurCompositionFiltre = (mark: FigureMark) => {
  effetPredicatHaut: 'inclusion' | 'aucun'
  exclutHorsFiltre: boolean
  filtresUnits: (spec: CahierFigureSpec) => (FiltreSpecData | undefined)[]
  verbaliserFiltresUnits: (spec: CahierFigureSpec, ctx: ContexteVerbalisationFiltre, libellesUnites?: ReadonlyMap<string, string>) => string[]
  texteAppercuFiltre: (modele: FigureModel) => string | null
}

let _resolveur: ResolveurCompositionFiltre | null = null

export function enregistrerResolveurCompositionFiltre(fn: ResolveurCompositionFiltre): void {
  _resolveur = fn
}

export function resolveurCompositionFiltre(): ResolveurCompositionFiltre | null {
  return _resolveur
}
