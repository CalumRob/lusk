import type { FigureTerritoryBinding } from '../core/segment'

/** Un segment (Barres) ou une part (Anneau) dans une ligne Territoire(s) partagée (#1581). */
export interface LigneTerritoireItem {
  /** La clé écrite de la cible (`barId::rang` ou `anneauId::rang`). */
  key: string
  /** Le libellé lecteur (Cellule). */
  label: string
  binding: FigureTerritoryBinding
  alpha?: number
}
