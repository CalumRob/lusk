/**
 * Chaque marque construit ses cibles de couleur elle-même (territoires résolus,
 * membres générés, filtres) : la LOI de composition est partagée ici, pas la
 * construction des cibles (#1539 revue 2).
 */
import { celluleTitreAxe, celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import { cellKey } from '@/atelier/state'
import type { Territoire } from '@/payload/types'

import type { FigureDiscoveryResource } from '../discovery'
import { ECHELLE_COULEUR_DEFAUT, paletteCategorielleParDefaut } from '../echellesCouleur'
import { attributReference, categoriesReference, indexReference, type CategorieReference } from '../referencesCouleur'
import type { CahierFigureSpecResolu, FigureCell, FigureLevel } from '../types'
import type { CohortIndexMap } from './cohortes'
import { resolveCohortValue } from './cohortes'
import { couleurAvecAlpha } from './alpha'
import { computeNumericColourScale } from './echelleNumerique'
import { recalculerValeurSurPassants, type AnalyseFiltreCible, type ContexteFiltre } from './filtre'
import { estChoixSourceCouleur, estReferenceCouleur } from './source'
import type { FigureColourLegend, FigureLegendEntry } from './types'

/** Cible de couleur : un point/segment/série à colorer (#1539). */
export interface CibleCouleur {
  /** Clé stable (clé de point/segment/série dans le modèle). */
  key: string
  /** Territoire résolu (pour référence / lecture au territoire). */
  territory: Territoire | null
  /** Niveau de lecture de la valeur de couleur. */
  level: FigureLevel
  /** Analyse du filtre de population (recalcul membres comme le Nuage). */
  analyseFiltre?: AnalyseFiltreCible | null
}

export interface ResultatCouleur {
  fillByKey: Map<string, string>
  colourValueByKey: Map<string, number>
  colourKeyByKey: Map<string, string>
  colourLegend?: FigureColourLegend
  legendEntries: FigureLegendEntry[]
}

/** Couleur d'un choix source (par territoire / par indicateur), partagée Barres/Courbe. */
export function couleurChoixSource(input: {
  par: 'territoire' | 'cellule'
  cell: FigureCell
  territoireId: string | null | undefined
  rangs: Map<string, number>
  categories?: Record<string, string>
  alpha: number | undefined
}): { key: string; fill: string } {
  const key = input.par === 'cellule'
    ? cellKey(input.cell)
    : (input.territoireId ?? cellKey(input.cell))
  if (!input.rangs.has(key)) input.rangs.set(key, input.rangs.size)
  const palette = paletteCategorielleParDefaut().colors
  const base = input.categories?.[key]
    ?? palette[input.rangs.get(key)! % Math.max(1, palette.length)]
    ?? 'currentColor'
  return { key, fill: couleurAvecAlpha(base, input.alpha) }
}

/**
 * Loi unique de couleur (#1539, revue PR 1559) — déplacée depuis le Nuage.
 * - Référence : ordre du registre (`categoriesReference`/`trierCles`), catégories
 *   présentes seulement ; catégorie absente/non résolue => non colorée (pas de clé fabriquée).
 * - Numérique (Cellule) : échelle (défaut ou choisie), recalcul sur membres filtrés
 *   comme le Nuage ; valeur manquante/non numérique => jamais colorée, jamais zéro.
 * - Les choix source (territoire/indicateur) sont gérés par les marques Barres/Courbe
 *   avant l'appel (hors loi Nuage).
 */
export function composerCouleur(input: {
  spec: CahierFigureSpecResolu
  reference: readonly Territoire[]
  index: CohortIndexMap
  discovery: readonly FigureDiscoveryResource[]
  contexteFiltre: ContexteFiltre
  cibles: readonly CibleCouleur[]
}): ResultatCouleur {
  const { spec, reference, index, discovery, contexteFiltre, cibles } = input
  const colourSource = spec.encodings.colour
  const colourReference = estReferenceCouleur(colourSource) ? attributReference(colourSource.attribute) : undefined
  const colourCell = colourSource && !estChoixSourceCouleur(colourSource) && !estReferenceCouleur(colourSource)
    ? (colourSource as FigureCell)
    : undefined
  const colourResource = colourCell ? resourceForCell(discovery, colourCell.resource) : undefined
  const colourUnit = colourCell ? celluleUnit(colourResource, colourCell) : null
  const referenceParId = colourReference ? indexReference(reference) : null

  // Une échelle de couleur existe dès que Couleur est posée : l'échelle
  // enregistrée, sinon le défaut (une palette catégorielle choisie l'emporte).
  // Des catégories stockées ne peuvent viser que la variable courante : éditer
  // la Couleur purge `colours` (#1369 r15, specApresEditionFigure).
  const categories = spec.colours?.categories
  const hasCategories = Boolean(categories && Object.keys(categories).length)
  const colourScale = colourCell
    ? (spec.colours?.scale ?? (hasCategories ? undefined : ECHELLE_COULEUR_DEFAUT))
    : undefined

  const colourValuesByKey = new Map<string, number>()
  const colourCategoryByKey = new Map<string, CategorieReference>()

  for (const cible of cibles) {
    const { territory, analyseFiltre } = cible
    const recalculMembres = analyseFiltre?.effet === 'membres'
    if (colourCell && colourScale) {
      if (recalculMembres && analyseFiltre && analyseFiltre.passants.length > 0) {
        const recalcule = recalculerValeurSurPassants(colourCell, analyseFiltre, contexteFiltre)
        if (recalcule.valeur !== null && Number.isFinite(recalcule.valeur)) {
          colourValuesByKey.set(cible.key, recalcule.valeur)
        }
      } else if (!recalculMembres && territory) {
        const resolved = resolveCohortValue(colourCell, cible.level, territory.territoire, index)
        if (resolved.value !== null && Number.isFinite(resolved.value)) {
          colourValuesByKey.set(cible.key, resolved.value)
        }
      }
      // Missing/non-numeric colour value must not exclude/zero the target (#1336).
    }
    if (colourReference && referenceParId && territory) {
      const categorie = colourReference.resolve(territory, referenceParId)
      if (categorie) colourCategoryByKey.set(cible.key, categorie)
      // Catégorie absente/non résolue => non colorée, pas de clé fabriquée.
    }
  }

  const fillByKey = new Map<string, string>()
  const colourKeyByKey = new Map<string, string>()
  let colourLegend: FigureColourLegend | undefined
  const legendEntries: FigureLegendEntry[] = []

  if (colourScale && colourCell) {
    const scaleTitle = celluleTitreAxe(colourResource, colourCell)
    const computed = computeNumericColourScale(colourValuesByKey, colourScale, scaleTitle, colourUnit)
    if (computed) {
      for (const cible of cibles) {
        const color = computed.pointColors.get(cible.key)
        if (color) fillByKey.set(cible.key, color)
      }
      colourLegend = computed.legend
      for (const band of computed.legend.bands) {
        legendEntries.push({ key: band.key, label: band.label, marker: 'dot', color: band.color })
      }
    }
  }
  if (colourReference && !colourLegend) {
    // Une branche, un mécanisme (#1369 r17) : catégories présentes dans l'ordre
    // du registre, palette catégorielle partagée par rang, couleurs choisies
    // par clé quand l'auteur les a nommées. Sans attribut résolu : pas de remplissage.
    // Union sur les niveaux distincts des cibles (une figure peut mêler des
    // niveaux, ex. région fixe sur une figure commune) : le premier niveau seul
    // perdait les catégories des autres (#1539 revue 2).
    const niveaux = [...new Set(cibles.map((c) => c.level))]
    const parCle = new Map<string, CategorieReference>()
    for (const niveau of (niveaux.length ? niveaux : [spec.rows.level])) {
      for (const cat of categoriesReference(colourReference, reference, niveau)) {
        if (!parCle.has(cat.key)) parCle.set(cat.key, cat)
      }
    }
    const cles = colourReference.trierCles ? colourReference.trierCles([...parCle.keys()]) : [...parCle.keys()]
    const presentes = cles.map((cle) => parCle.get(cle)!).filter(Boolean)
      .filter((categorie) => [...colourCategoryByKey.values()].some((v) => v.key === categorie.key))
    if (presentes.length) {
      const palette = paletteCategorielleParDefaut().colors
      const personnalisees = spec.colours?.categories ?? {}
      const couleurDe = new Map(presentes.map((categorie, rang) => [
        categorie.key,
        personnalisees[categorie.key] ?? palette[rang % Math.max(1, palette.length)] ?? '',
      ]))
      for (const cible of cibles) {
        const categorie = colourCategoryByKey.get(cible.key)
        if (!categorie) continue
        const couleur = couleurDe.get(categorie.key)
        if (couleur) {
          fillByKey.set(cible.key, couleur)
          colourKeyByKey.set(cible.key, categorie.key)
        }
      }
      for (const categorie of presentes) {
        const color = couleurDe.get(categorie.key)
        if (color) legendEntries.push({ key: categorie.key, label: categorie.label, marker: 'dot', color })
      }
    }
  }

  // Expose colour keys for reference-coloured targets (useful for model consumers).
  for (const [key, categorie] of colourCategoryByKey.entries()) {
    if (!colourKeyByKey.has(key)) colourKeyByKey.set(key, categorie.key)
  }

  return { fillByKey, colourValueByKey: colourValuesByKey, colourKeyByKey, colourLegend, legendEntries }
}
