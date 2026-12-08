/**
 * La grammaire d'une Figure (#1272) : rows × mark × encodings → un modèle
 * rendable. Fonction pure, testée depuis ses entrées.
 *
 * Elle possède la mise en forme visuelle (domaines d'axes depuis les valeurs
 * réellement tracées, titre engendré depuis ses variables, légende, comptes)
 * mais aucun fait : un point est une valeur de Cellule portée telle quelle,
 * les unités et intitulés viennent de la découverte producteur, et une valeur
 * absente ou masquée est comptée « non tracée », jamais tracée comme zéro.
 */

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import { celluleTexte, celluleTitreAxe, celluleTitreFigure, celluleUnit } from '@/atelier/celluleLabels'
import { valeurAffichage } from '@/payload/selectors'
import { celluleStatusReason } from '@/payload/celluleStatus'
import type { ThemeMetadata, Territoire } from '@/payload/types'
import { declaredSourceFrom, sourceIdentity, uniqueSources } from '@/fiche/content/sourceRegister'

import {
  FIGURE_AUCUN_POINT_TEXT, FIGURE_REASON_ABSENT, FIGURE_REASON_MISSING_ROW,
  FIGURE_REASON_NOT_ACQUIRED, FIGURE_REASON_PUBLICATION, FIGURE_REASON_SHAPE,
  FIGURE_TITRE_VIDE, PLURIELS_NIVEAUX,
} from '../content'
import type { FigureDiscoveryResource } from './discovery'
import type { FigureAlignment, FigureEncoding, FigureLevel, FigureMark, CahierFigureSpec } from './types'
import { FIGURE_ALIGNEMENT_DEFAUT } from './types'

export interface FigureTerritory {
  id: string
  type: string
  nom: string
}

export interface FigureAxis {
  encoding: 'x' | 'y'
  cell: CahierFigureSpec['encodings']['x']
  /** Le titre montré : la surcharge de l'auteur, ou le défaut. */
  title: string
  defaultTitle: string
  /** Vrai quand le titre vient encore des variables. */
  generated: boolean
  visible: boolean
  /** L'unité déclarée par le producteur, ou null. */
  unit: string | null
  minimum: number
  maximum: number
}

export interface FigurePoint {
  key: string
  territory: FigureTerritory
  x: number
  y: number
  isFocal: boolean
}

export interface FigureNonTracee {
  territory: FigureTerritory
  reasons: readonly string[]
}

export interface FigureLegendEntry {
  key: string
  label: string
  marker: 'dot'
}

export interface FigureComparison {
  reference: { kind: 'mean' | 'median'; value: number } | null
  rank: { position: number; size: number; ties?: number | null } | null
  direction: 'plus-est-mieux' | 'moins-est-mieux' | null
  scopeLabel: string | null
  status: 'idle' | 'loading' | 'ready' | 'unavailable' | 'error' | 'none'
  error?: string
}

export type FigureComparisonStatus = FigureComparison['status']

export interface FigurePrimary {
  cell: CahierFigureSpec['encodings']['y']
  territory: FigureTerritory
  value: number | null
  formatted: string | null
  unit: string | null
  reason: string | null
  comparison: FigureComparison | null
  comparisonState?: FigureComparisonStatus
  comparisonError?: string
}

export interface FigureModel {
  mark: FigureMark
  level: FigureLevel
  rowsKind: CahierFigureSpec['rows']['kind']
  title: string
  titleGenerated: boolean
  titleVisible: boolean
  subtitle: string | null
  subtitleVisible: boolean
  titleAlign: FigureAlignment
  subtitleAlign: FigureAlignment
  axes: { x?: FigureAxis; y?: FigureAxis }
  points: readonly FigurePoint[]
  nonTracees: { count: number; rows: readonly FigureNonTracee[] }
  legend: { visible: boolean; entries: readonly FigureLegendEntry[] }
  sources: { visible: boolean; entries: readonly CohortSource[] }
  emptyText: string | null
  focusTerritoryId: string | null
  primary: FigurePrimary | null
  /** Le niveau du territoire ne publie pas la Cellule : l'ǸlǸment de donnǸes est absent. */
  primaryAbsent?: boolean
  comparisonError?: string
}

export interface ComposeFigureInput {
  spec: CahierFigureSpec
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  territory?: Territoire | null
  focusTerritoryId?: string | null
  comparison?: FigureComparison | null
  comparisonState?: FigureComparisonStatus
  comparisonError?: string
}

function resourceOf(
  discovery: readonly FigureDiscoveryResource[],
  resourceId: string,
): FigureDiscoveryResource | undefined {
  return discovery.find((resource) => resource.resource_id === resourceId)
}

function territoryIdentity(territory: Territoire): FigureTerritory {
  return { id: territory.territoire, type: territory.type, nom: territory.nom }
}

/** Un pas « rond » (1, 2, 2,5, 5 ou 10 × une puissance de dix). */
function pasRond(rough: number): number {
  const exponent = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10]
    .map((multiple) => multiple * exponent)
    .find((step) => step >= rough) ?? 10 * exponent
}

/**
 * Le domaine d'un axe depuis les valeurs réellement tracées, zéro compris.
 * Une valeur absente n'élargit jamais l'axe : elle n'est pas tracée.
 */
function domaineIncluantZero(values: readonly number[]): { minimum: number; maximum: number } {
  const finies = values.filter((value) => Number.isFinite(value))
  if (!finies.length) return { minimum: 0, maximum: 1 }
  const low = Math.min(0, ...finies)
  const high = Math.max(0, ...finies)
  if (high === low) return { minimum: low, maximum: low + 1 }
  const step = pasRond((high - low) / 4)
  const minimum = Math.floor(low / step) * step
  let maximum = Math.ceil(high / step) * step
  if (maximum <= minimum) maximum = minimum + step
  return { minimum: Number(minimum.toFixed(10)), maximum: Number(maximum.toFixed(10)) }
}

interface Resolution {
  value: number | null
  reason: string | null
}

function resolve(
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  level: FigureLevel,
  territory: Territoire,
  cohorts: ReadonlyMap<string, AdmittedCohort>,
): Resolution {
  const cohort = cohorts.get(`${cellKey(cell)}|${level}`)
  if (!cohort) return { value: null, reason: FIGURE_REASON_NOT_ACQUIRED }
  if (cohort.availability.status === 'publication_unavailable') {
    return { value: null, reason: FIGURE_REASON_PUBLICATION }
  }
  if (cohort.availability.status === 'unsupported_shape') {
    return { value: null, reason: FIGURE_REASON_SHAPE }
  }
  const row = cohort.values.find((value) => value.territory === territory.territoire)
  if (!row) return { value: null, reason: FIGURE_REASON_MISSING_ROW }
  if (row.value === null) {
    return { value: null, reason: celluleStatusReason(row.status) ?? FIGURE_REASON_ABSENT }
  }
  return { value: row.value, reason: null }
}

function sourcesOfCells(
  cells: readonly NonNullable<CahierFigureSpec['encodings'][FigureEncoding]>[],
  level: FigureLevel,
  cohorts: ReadonlyMap<string, AdmittedCohort>,
): CohortSource[] {
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  for (const cell of cells) {
    const cohort = cohorts.get(`${cellKey(cell)}|${level}`)
    if (!cohort || cohort.availability.status !== 'available') continue
    for (const value of cohort.values) {
      for (const source of value.sources) {
        const key = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)
        sources.push(source)
      }
    }
  }
  return sources
}

/** Toutes les Cellules liées, dans un ordre stable, sans doublon. */
export function cellulesLiees(spec: CahierFigureSpec): NonNullable<CahierFigureSpec['encodings']['x']>[] {
  const cells: NonNullable<CahierFigureSpec['encodings']['x']>[] = []
  const seen = new Set<string>()
  for (const encoding of ['x', 'y', 'size', 'colour'] as const) {
    const cell = spec.encodings[encoding]
    if (!cell) continue
    const key = cellKey(cell)
    if (seen.has(key)) continue
    seen.add(key)
    cells.push(cell)
  }
  return cells
}

function axis(
  encoding: 'x' | 'y',
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  spec: CahierFigureSpec,
  discovery: readonly FigureDiscoveryResource[],
  values: readonly number[],
): FigureAxis {
  const resource = resourceOf(discovery, cell.resource)
  const defaultTitle = celluleTitreAxe(resource, cell)
  const override = spec.texts[encoding]
  const domain = domaineIncluantZero(values)
  return {
    encoding,
    cell,
    title: override || defaultTitle,
    defaultTitle,
    generated: !override,
    visible: spec.display.axisTitles,
    unit: celluleUnit(resource, cell),
    minimum: domain.minimum,
    maximum: domain.maximum,
  }
}

/** Starts a generated title's second clause in lower case, unless it is an acronym. */
function minusculeInitiale(text: string): string {
  if (!text) return text
  const first = text.charAt(0)
  const second = text.charAt(1)
  if (second && second === second.toLocaleUpperCase('fr-FR') && second !== second.toLocaleLowerCase('fr-FR')) {
    return text
  }
  return first.toLocaleLowerCase('fr-FR') + text.slice(1)
}

/**
 * Compose le modèle d'une Figure. Le Préréglage n'est pas lu : seuls les
 * `mark` et `encodings` décident du rendu, ce qui garde les Préréglages en
 * données au-dessus de la grammaire.
 */
export function composeFigure(input: ComposeFigureInput): FigureModel {
  const { spec, reference, cohorts: admitted, discovery } = input
  const level = spec.rows.kind === 'level' ? spec.rows.level : (input.territory?.type as FigureLevel | undefined) ?? 'commune'
  const focusTerritoryId = input.focusTerritoryId ?? (spec.rows.kind === 'territoire' ? input.territory?.territoire ?? null : null)
  const rows = spec.rows.kind === 'level'
    ? reference.filter((territory) => territory.type === level)
    : (input.territory ? [input.territory] : [])
  const cohorts = new Map(admitted.map((cohort) => [cohort.key, cohort]))
  const xCell = spec.encodings.x
  const yCell = spec.encodings.y
  const xResource = xCell ? resourceOf(discovery, xCell.resource) : undefined
  const yResource = yCell ? resourceOf(discovery, yCell.resource) : undefined
  const xUnit = xCell ? celluleUnit(xResource, xCell) : null
  const yUnit = yCell ? celluleUnit(yResource, yCell) : null
  const points: FigurePoint[] = []
  const nonTracees: FigureNonTracee[] = []

  for (const territory of rows) {
    const identity = territoryIdentity(territory)
    const reasons: string[] = []
    let x: number | null = null
    let y: number | null = null
    if (xCell) {
      const resolved = resolve(xCell, level, territory, cohorts)
      x = resolved.value === null ? null : valeurAffichage(resolved.value, xUnit)
      if (resolved.reason) {
        reasons.push(`${celluleTexte(xResource, xCell)} : ${resolved.reason}`)
      }
    }
    if (yCell) {
      const resolved = resolve(yCell, level, territory, cohorts)
      y = resolved.value === null ? null : valeurAffichage(resolved.value, yUnit)
      if (resolved.reason) {
        reasons.push(`${celluleTexte(yResource, yCell)} : ${resolved.reason}`)
      }
    }
    if (!reasons.length && x !== null && y !== null) {
      points.push({ key: territory.territoire, territory: identity, x, y, isFocal: focusTerritoryId === territory.territoire })
    } else {
      nonTracees.push({ territory: identity, reasons })
    }
  }

  const axes: FigureModel['axes'] = {}
  if (xCell) axes.x = axis('x', xCell, spec, discovery, points.map((point) => point.x))
  if (yCell) axes.y = axis('y', yCell, spec, discovery, points.map((point) => point.y))

  const xText = xCell ? celluleTitreFigure(xResource, xCell) : null
  const yText = yCell ? celluleTitreFigure(yResource, yCell) : null
  const generatedTitle = yText && xText
    ? `${yText} selon ${minusculeInitiale(xText)}`
    : yText ?? xText ?? FIGURE_TITRE_VIDE
  const titleOverride = spec.texts.title
  const subtitleTexte = spec.texts.subtitle?.trim() || null
  const legende = spec.texts.legend?.trim() || PLURIELS_NIVEAUX[level]
  const sources = sourcesOfCells(cellulesLiees(spec), level, cohorts)

  const primaryCell = spec.encodings.y
  const primaryResource = primaryCell ? resourceOf(discovery, primaryCell.resource) : undefined
  const primaryPublishedAtLevel = !primaryResource || !Array.isArray(primaryResource.allowed_levels) ||
    primaryResource.allowed_levels.includes(level)
  let primary: FigurePrimary | null = null
  if (spec.rows.kind === 'territoire' && primaryCell && input.territory && !primaryPublishedAtLevel) {
    // DǸcision propriǸtaire (#1280) : un ǸlǸment liǸ aux donnǸes est ABSENT l��
    // o�� sa donnǸe n'est pas publiǸe au niveau du territoire, jamais un
    // �� non acquis �� qui laisserait croire �� une lecture manquǸe.
  } else if (spec.rows.kind === 'territoire' && primaryCell && input.territory) {
    const resolved = resolve(primaryCell, level, input.territory, cohorts)
    const value = resolved.value === null ? null : valeurAffichage(resolved.value, yUnit)
    const fmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
    primary = {
      cell: primaryCell,
      territory: territoryIdentity(input.territory),
      value,
      formatted: value === null ? null : (yUnit ? fmt.format(value) + ' ' + yUnit : fmt.format(value)),
      unit: yUnit,
      reason: resolved.reason,
      comparison: input.comparison ?? null,
      comparisonState: input.comparisonState ?? (input.comparison ? input.comparison.status : 'idle'),
    }
  }
  return {
    mark: spec.mark,
    level,
    rowsKind: spec.rows.kind,
    title: titleOverride || generatedTitle,
    titleGenerated: !titleOverride,
    titleVisible: spec.display.title,
    subtitle: subtitleTexte,
    subtitleVisible: spec.display.subtitle === true,
    titleAlign: spec.alignments?.title ?? FIGURE_ALIGNEMENT_DEFAUT,
    subtitleAlign: spec.alignments?.subtitle ?? FIGURE_ALIGNEMENT_DEFAUT,
    axes,
    points,
    nonTracees: { count: nonTracees.length, rows: nonTracees },
    legend: {
      visible: spec.display.legend,
      entries: [{ key: 'series', label: legende, marker: 'dot' }],
    },
    sources: { visible: spec.display.sources, entries: sources },
    emptyText: points.length ? null : FIGURE_AUCUN_POINT_TEXT,
    focusTerritoryId,
    primary,
    ...(primaryCell && input.territory && !primaryPublishedAtLevel ? { primaryAbsent: true } : {}),
    ...(input.comparisonError ? { comparisonError: input.comparisonError } : {}),
  }
}

/** Les sources d'une Figure seule, pour la page Sources du Cahier. */
export function figureSources(
  spec: CahierFigureSpec,
  cohorts: readonly AdmittedCohort[],
): CohortSource[] {
  const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  const level = spec.rows.kind === 'level' ? spec.rows.level : 'commune'
  return sourcesOfCells(cellulesLiees(spec), level, byKey)
}

/**
 * #1305 — les sources DÉCLARÉES d'une Figure : les sources que chacun de ses
 * Blocs de Cellules déclare dans la découverte producteur, résolues par le
 * même résolveur que la fiche. Elles existent avant toute valeur.
 */
export function declaredFigureSources(
  spec: CahierFigureSpec,
  discovery: readonly FigureDiscoveryResource[],
  metadata: Readonly<Record<string, ThemeMetadata | undefined>>,
): CohortSource[] {
  const resources = new Map(discovery.map((resource) => [resource.resource_id, resource]))
  const sources: CohortSource[] = []
  for (const cell of cellulesLiees(spec)) {
    const resource = resources.get(cell.resource)
    if (!resource) continue
    const themeMetadata = resource.theme_id ? metadata[resource.theme_id] : undefined
    for (const sourceId of resource.sources ?? []) {
      const declared = declaredSourceFrom(sourceId, themeMetadata)
      if (declared) sources.push(declared)
    }
  }
  return uniqueSources(sources)
}

/**
 * L'union des sources des Figures d'un Cahier, dans l'ordre des DÉCLARATIONS :
 * une source déclarée garde sa place et son libellé quand ses valeurs arrivent ;
 * une source servie qui n'est déclarée nulle part (AEDAR) vient après.
 */
export function cahierSources(
  specs: readonly CahierFigureSpec[],
  cohorts: readonly AdmittedCohort[],
  discovery: readonly FigureDiscoveryResource[],
  metadata: Readonly<Record<string, ThemeMetadata | undefined>>,
): CohortSource[] {
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  const add = (source: CohortSource): void => {
    const key = sourceIdentity(source)
    if (seen.has(key)) return
    seen.add(key)
    sources.push(source)
  }
  for (const spec of specs) {
    const declared = declaredFigureSources(spec, discovery, metadata)
    const declaredIds = new Set(declared.map((source) => source.sourceId))
    for (const source of declared) add(source)
    for (const source of figureSources(spec, cohorts)) {
      if (!declaredIds.has(source.sourceId)) add(source)
    }
  }
  return sources
}
