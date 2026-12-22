/**
 * Les variantes de couleur rapides de la boîte à outils (#1614) : 3–4 choix
 * adaptés au mode de couleur de la Figure sélectionnée, résolus par la même
 * loi que la dimension Couleurs du dialogue Présentation
 * (`rangeesCouleursDisponibles`). Module pur, partagé par la boîte à outils
 * et ses tests ; aucune nouvelle palette — les couleurs viennent des atomes
 * (`couleurs/atomes`), des ensembles catégoriels et des chaînes d'arrêts
 * existants (`echellesCouleur`), et l'application passe par les mêmes
 * émissions que le dialogue (`setFigureMarkColor`, `setFigureColours`).
 */
import {
  FIGURE_ECHELLE_DIVERGENTE_LABEL,
  FIGURE_ECHELLE_SEQUENTIELLE_LABEL,
  figureVarianteCouleurAriaLabel,
  figureVarianteCouleurTitre,
} from '@/cahier/content'
import { FAMILLES_VARIANTES_MARQUE, valeurAtome } from '@/couleurs/atomes'
import type { CategorieFigureCouleur } from './couleurFigure'
import {
  PRESETS_PALETTES_CATEGORIELLES,
  categoriesPourPalette,
  echelleAvecKind,
  echelleEffective,
  paletteCategorielleAppliquee,
  type PresetPaletteCategorielle,
} from './echellesCouleur'
import type { ChangementCouleurs } from './operations'
import { couleurRepereFigure, rangeesCouleursDisponibles, type ContexteCouleursFigure } from './couleursPresentation'
import type { CahierFigureSpec } from './types'

export type VarianteCouleurFigure =
  | {
    id: string
    mode: 'marque'
    label: string
    ariaLabel: string
    title: string
    colors: readonly string[]
    active: boolean
    color: string
  }
  | {
    id: string
    mode: 'categoriel'
    label: string
    ariaLabel: string
    title: string
    colors: readonly string[]
    active: boolean
    change: ChangementCouleurs
  }
  | {
    id: string
    mode: 'numerique'
    label: string
    ariaLabel: string
    title: string
    colors: readonly string[]
    active: boolean
    change: ChangementCouleurs
  }

/** Quatre aperçus catégoriels en accès rapide ; le dialogue en montre les cinq. */
const NOMBRE_VARIANTES_CATEGORIELLES = 4

function varianteMarque(
  famille: { id: string; label: string },
  couleurRepere: string | null,
): VarianteCouleurFigure | null {
  const color = valeurAtome(famille.id, 'moyenne')
  if (!color) return null
  const libelle = famille.label
  return {
    id: famille.id,
    mode: 'marque',
    label: libelle,
    ariaLabel: figureVarianteCouleurAriaLabel(libelle, color),
    title: figureVarianteCouleurTitre(libelle, [color]),
    colors: [color],
    active: couleurRepere?.toLowerCase() === color.toLowerCase(),
    color,
  }
}

function varianteCategorielle(
  preset: PresetPaletteCategorielle,
  categories: readonly CategorieFigureCouleur[],
): VarianteCouleurFigure {
  return {
    id: preset.id,
    mode: 'categoriel',
    label: preset.label,
    ariaLabel: figureVarianteCouleurAriaLabel(preset.label),
    title: figureVarianteCouleurTitre(preset.label, preset.colors),
    colors: preset.colors,
    active: paletteCategorielleAppliquee(categories)?.id === preset.id,
    change: { scale: null, categories: categoriesPourPalette(categories, preset) },
  }
}

function variantesNumeriques(spec: CahierFigureSpec): VarianteCouleurFigure[] {
  const effective = echelleEffective(spec.colours?.scale)
  return (['sequentielle', 'divergente'] as const).map((kind) => {
    const scale = echelleAvecKind(kind, effective)
    const label = kind === 'sequentielle'
      ? FIGURE_ECHELLE_SEQUENTIELLE_LABEL
      : FIGURE_ECHELLE_DIVERGENTE_LABEL
    const colors = scale.colors ?? []
    return {
      id: kind,
      mode: 'numerique' as const,
      label,
      ariaLabel: figureVarianteCouleurAriaLabel(label),
      title: figureVarianteCouleurTitre(label, colors),
      colors,
      active: effective.kind === kind,
      change: { scale, categories: null },
    }
  })
}

/**
 * Les variantes de couleur de la Figure, ou rien quand aucune ne s'applique :
 * pas de Figure, une toile catégorielle sans catégorie réelle (aucune palette
 * ne peut s'appliquer), ou un type de Couleur inconnu de l'hôte — jamais une
 * variante devinée. Le type est celui de l'hôte (`typeCouleurFigure`, une
 * seule loi, défauts Barres/Courbe compris) : inconnu, aucune variante de
 * teintes n'est proposée ; seules les variantes du repère, qui n'en dépendent
 * pas, peuvent paraître.
 */
export function variantesCouleurFigure(
  spec: CahierFigureSpec | null | undefined,
  contexte: ContexteCouleursFigure,
): VarianteCouleurFigure[] {
  if (!spec) return []
  const rangees = rangeesCouleursDisponibles(spec, contexte)
  if (rangees.includes('mark')) {
    const couleurRepere = contexte.markColor !== undefined
      ? contexte.markColor
      : couleurRepereFigure(spec)
    return FAMILLES_VARIANTES_MARQUE
      .map((famille) => varianteMarque(famille, couleurRepere))
      .filter((variante): variante is VarianteCouleurFigure => variante !== null)
  }
  if (!rangees.includes('teintes')) return []
  const colourType = contexte.colourType
  if (colourType === 'categoriel') {
    if (!contexte.categories.length) return []
    return PRESETS_PALETTES_CATEGORIELLES
      .slice(0, NOMBRE_VARIANTES_CATEGORIELLES)
      .map((preset) => varianteCategorielle(preset, contexte.categories))
  }
  if (colourType === 'numerique') return variantesNumeriques(spec)
  return []
}
