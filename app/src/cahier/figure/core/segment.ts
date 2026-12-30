/**
 * Le segment de Figure partagé par les Barres et l'Anneau (#1575) : une
 * Cellule, son rattachement territorial (Cahier, fixe ou générateur), son
 * filtre de population optionnel et son alpha.
 *
 * Une seule définition du rattachement et de sa copie : Barres et Anneau
 * importent d'ici, ils n'en portent pas une seconde.
 */
import type { FiltreSpecData } from './filtreNotions'
import type { FigureCell, FigureLevel } from '../types'

/**
 * La source territoriale d'un rattachement : le territoire du Cahier (défaut,
 * il le suit) ou un territoire fixé par l'auteur.
 */
export type FigureTerritorySource =
  | { kind: 'cahier' }
  | { kind: 'fixed'; type: FigureLevel; id: string }

/**
 * Le rattachement territorial d'un segment : le territoire du Cahier, un
 * territoire fixé, ou un GÉNÉRATEUR — source + niveau membre explicite
 * (toujours écrit, jamais dérivé).
 */
export type FigureTerritoryBinding =
  | FigureTerritorySource
  | { kind: 'generator'; source: FigureTerritorySource; level: FigureLevel }

/** Le segment partagé : ce que Barres empile et ce dont l'Anneau fait une part. */
export interface FigureSegment {
  cell: FigureCell
  territory: FigureTerritoryBinding
  /**
   * Filtre de population du SEGMENT (#1654) : une expression sur les lettres
   * de la liste des Conditions du Cahier, cumulée avec celle de la figure ;
   * absente ou vide = figure seule.
   */
  filtre?: string
  /** Alpha du SEGMENT : éclaircissement en % (0–100) ; absent = 100 (pleine couleur). */
  alpha?: number
}

/** La forme résolue du segment pour le moteur : son expression résolue sur la liste du Cahier. */
export type FigureSegmentResolu = Omit<FigureSegment, 'filtre'> & { filtre?: FiltreSpecData }

/** Le segment par défaut d'une Cellule : le territoire du Cahier. */
export function segmentDe(cell: FigureCell): FigureSegment {
  return { cell, territory: { kind: 'cahier' } }
}

/** Copie défensive d'une source de rattachement (jamais partagée entre deux écritures). */
export function copierSource(source: FigureTerritorySource): FigureTerritorySource {
  return source.kind === 'cahier'
    ? { kind: 'cahier' }
    : { kind: 'fixed', type: source.type, id: source.id }
}

/** La source d'un binding : celle du générateur, ou le binding lui-même. */
export function sourceDeBinding(binding: FigureTerritoryBinding): FigureTerritorySource {
  return binding.kind === 'generator' ? binding.source : binding
}

/** Deux sources désignent-elles le même territoire (Cahier, ou même type et même id) ? */
export function memeSourceTerritoire(a: FigureTerritorySource, b: FigureTerritorySource): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'cahier') return true
  return b.kind === 'fixed' && a.type === b.type && a.id === b.id
}

/** Deux rattachements désignent-ils le même territoire, générateurs compris ? */
export function memeTerritoireBinding(a: FigureTerritoryBinding, b: FigureTerritoryBinding): boolean {
  if (a.kind === 'generator' || b.kind === 'generator') {
    return a.kind === 'generator' && b.kind === 'generator'
      && a.level === b.level && memeSourceTerritoire(a.source, b.source)
  }
  return memeSourceTerritoire(a, b)
}

/** Copie défensive d'un rattachement (générateur ou source simple). */
export function copieBinding(binding: FigureTerritoryBinding): FigureTerritoryBinding {
  return binding.kind === 'generator'
    ? { kind: 'generator', source: copierSource(binding.source), level: binding.level }
    : copierSource(binding)
}
