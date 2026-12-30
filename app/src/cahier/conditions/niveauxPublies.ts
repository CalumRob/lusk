import { FIGURE_LEVELS, type FigureLevel } from '../figure/types'
import type { FigureDiscoveryResource } from '../figure/discovery'

/**
 * Les niveaux publiés d'une ressource (les « Mesurée sur » offerts pour une
 * Cellule) : `allowed_levels` du catalogue intersecté avec les niveaux
 * territoriaux — l'UNIQUE copie (#1656 revue nit), partagée par le Filtre,
 * le panneau de Règle et l'éditeur du Rang.
 */
export function niveauxPublies(ressource: FigureDiscoveryResource): FigureLevel[] {
  const niveauxAutorises = ressource.allowed_levels
  const autorises = niveauxAutorises
    ? FIGURE_LEVELS.filter((niveau) => niveauxAutorises.includes(niveau))
    : [...FIGURE_LEVELS]
  return autorises.length ? autorises : [...FIGURE_LEVELS]
}
