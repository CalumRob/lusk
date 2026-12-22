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
  figureVarianteCouleurLabel,
} from '@/cahier/content'
import { FAMILLES_ATOMES, valeurAtome } from '@/couleurs/atomes'
import type { CategorieFigureCouleur } from './couleurFigure'
import {
  PRESETS_PALETTES_CATEGORIELLES,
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

/** Les familles de thème offertes pour la couleur du repère, dans l'ordre de l'aperçu. */
const FAMILLES_VARIANTES_MARQUE = ['marque', 'mobilite', 'demographie', 'habitat'] as const

/** Quatre aperçus catégoriels en accès rapide ; le dialogue en montre les cinq. */
const NOMBRE_VARIANTES_CATEGORIELLES = 4

function varianteMarque(
  familleId: string,
  couleurRepere: string | null,
): VarianteCouleurFigure | null {
  const famille = FAMILLES_ATOMES.find((f) => f.id === familleId)
  const color = valeurAtome(familleId, 'moyenne')
  if (!famille || !color) return null
  const libelle = famille.label
  return {
    id: familleId,
    mode: 'marque',
    label: libelle,
    ariaLabel: `${figureVarianteCouleurLabel(libelle)} — ${color}`,
    title: `${libelle} — ${color}`,
    colors: [color],
    active: couleurRepere?.toLowerCase() === color.toLowerCase(),
    color,
  }
}

function varianteCategorielle(
  preset: PresetPaletteCategorielle,
  categories: readonly CategorieFigureCouleur[],
): VarianteCouleurFigure {
  const categoriesColors: Record<string, string> = {}
  categories.forEach((categorie, index) => {
    categoriesColors[categorie.key] = preset.colors[index % preset.colors.length]!
  })
  return {
    id: preset.id,
    mode: 'categoriel',
    label: preset.label,
    ariaLabel: figureVarianteCouleurLabel(preset.label),
    title: `${preset.label} — ${preset.colors.join(' ')}`,
    colors: preset.colors,
    active: paletteCategorielleAppliquee(categories)?.id === preset.id,
    change: { scale: null, categories: categoriesColors },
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
      ariaLabel: figureVarianteCouleurLabel(label),
      title: `${label} — ${colors.join(' ')}`,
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
 * variante devinée. Le type inconnu retombe sur la présence d'une échelle
 * portée par la spec, comme le résumé de la dimension Couleurs.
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
      .map((familleId) => varianteMarque(familleId, couleurRepere))
      .filter((variante): variante is VarianteCouleurFigure => variante !== null)
  }
  if (!rangees.includes('teintes')) return []
  const colourType = contexte.colourType ?? (spec.colours?.scale ? 'numerique' : null)
  if (colourType === 'categoriel') {
    if (!contexte.categories.length) return []
    return PRESETS_PALETTES_CATEGORIELLES
      .slice(0, NOMBRE_VARIANTES_CATEGORIELLES)
      .map((preset) => varianteCategorielle(preset, contexte.categories))
  }
  if (colourType === 'numerique') return variantesNumeriques(spec)
  return []
}
