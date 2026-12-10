/**
 * Le type d'une Couleur de Figure et ses catégories réelles (#1336).
 *
 * Une Couleur est numérique quand la grammaire a pu calculer une échelle sur ses
 * valeurs ; elle est catégorielle quand le modèle ne porte que des catégories
 * nommées. Jamais de catégorie inventée depuis la légende de série.
 *
 * Les deux écritures de `colours` (échelle, catégories) et le retrait d'un
 * encodage vivent ici, pures, pour que la boîte à outils et ses tests lisent la
 * même règle.
 */

import type { FigureModel } from './grammar'
import { PRESETS_PALETTES_CATEGORIELLES } from './echellesCouleur'
import type { CahierFigureSpec, FigureColours, FigureEncoding } from './types'

export type TypeCouleurFigure = 'numerique' | 'categoriel'

export interface CategorieCouleur {
  key: string
  label: string
  color: string
}

/** La palette catégorielle par défaut : celle du Nuage, partagée (#1336, #1369). */
export function paletteCategorielleFigure(): readonly string[] {
  return PRESETS_PALETTES_CATEGORIELLES.flatMap((preset) => preset.colors)
}

/**
 * Les catégories réelles d'une Couleur : celles que l'auteur a nommées, sinon
 * les entrées catégorielles du modèle composé (jamais l'entrée de série).
 */
export function categoriesFigure(spec: CahierFigureSpec | null, modele: FigureModel | null): CategorieCouleur[] {
  if (!spec) return []
  const estBarres = Boolean(spec.bars)
  if (!spec.encodings.colour && !estBarres) return []
  if (estBarres) {
    // Barres (#1369) : les catégories sont les clés de couleur de sa légende
    // (Cellule ou territoire selon « Couleur des barres ») ; une couleur
    // enregistrée par clé l'emporte, la palette par défaut du Nuage sinon.
    const stored = spec.colours?.categories ?? {}
    const entrees: CategorieCouleur[] = (modele?.bars?.legend ?? []).map((entree) => ({
      key: entree.key,
      label: entree.label,
      color: stored[entree.key] ?? entree.color,
    }))
    const vues = new Set(entrees.map((entree) => entree.key))
    for (const [key, color] of Object.entries(stored)) {
      if (!vues.has(key)) entrees.push({ key, label: key, color })
    }
    return entrees
  }
  const stored = spec.colours?.categories
  if (stored && Object.keys(stored).length) {
    return Object.entries(stored).map(([key, color]) => ({ key, label: key, color }))
  }
  if (spec.colours?.scale || modele?.colourLegend) return []
  const palette = paletteCategorielleFigure()
  return (modele?.legend.entries ?? [])
    .filter((entry) => entry.key !== 'series')
    .map((entry, index) => ({
      key: entry.key,
      label: entry.label,
      color: entry.color ?? palette[index % Math.max(1, palette.length)] ?? 'currentColor',
    }))
}

/** Numérique si la Couleur porte des valeurs ou une échelle ; catégorielle sinon. */
export function typeCouleurFigure(spec: CahierFigureSpec | null, modele: FigureModel | null): TypeCouleurFigure | null {
  if (!spec || (!spec.encodings.colour && !spec.bars)) return null
  // Une Figure de Barres n'a que des catégories de couleur (#1369).
  if (spec.bars) return 'categoriel'
  if (spec.colours?.scale) return 'numerique'
  if (modele?.colourLegend) return 'numerique'
  if (categoriesFigure(spec, modele).length) return 'categoriel'
  return 'numerique'
}

/** Écrit (ou retire) l'échelle et les catégories d'une Couleur. */
export function specAvecCouleurs(
  spec: CahierFigureSpec,
  change: { scale?: FigureColours['scale'] | null; categories?: Record<string, string> | null },
): CahierFigureSpec {
  const colours: FigureColours = { ...(spec.colours ?? {}) }
  if (change.scale !== undefined) {
    if (change.scale) colours.scale = change.scale
    else delete colours.scale
  }
  if (change.categories !== undefined) {
    if (change.categories && Object.keys(change.categories).length) colours.categories = change.categories
    else delete colours.categories
  }
  const next: CahierFigureSpec = { ...spec }
  if (Object.keys(colours).length) next.colours = colours
  else delete next.colours
  return next
}

/** Retire une variable ; pour Couleur, l'échelle qui la décrit part avec elle. */
export function specSansEncodage(spec: CahierFigureSpec, encoding: FigureEncoding): CahierFigureSpec {
  const encodings = { ...spec.encodings }
  delete encodings[encoding]
  const next: CahierFigureSpec = { ...spec, encodings }
  if (encoding === 'colour' && next.colours?.scale) {
    const colours: FigureColours = { ...next.colours }
    delete colours.scale
    if (Object.keys(colours).length) next.colours = colours
    else delete next.colours
  }
  return next
}
