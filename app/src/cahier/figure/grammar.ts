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
import { melangerOklab } from '@/couleurs/atomes'
import { celluleStatusReason } from '@/payload/celluleStatus'
import type { ThemeMetadata, Territoire } from '@/payload/types'
import { declaredSourceFrom, sourceIdentity, uniqueSources } from '@/fiche/content/sourceRegister'

import {
  FIGURE_AUCUN_POINT_TEXT, FIGURE_ENCODING_COURT_LABELS, FIGURE_REASON_ABSENT, FIGURE_REASON_MISSING_ROW,
  FIGURE_REASON_NOT_ACQUIRED, FIGURE_REASON_PUBLICATION, FIGURE_REASON_SHAPE,
  FIGURE_TITRE_VIDE, FIGURE_X_LABEL, FIGURE_Y_LABEL,
  PLURIELS_NIVEAUX, figureSeuilChoisiLabel,
} from '../content'
import type { FigureBarsModel } from './barres/types'
import type { FigureDiscoveryResource } from './discovery'
import { cellulesDesBarres, composeFigureBarres, sourcesDesBarres } from './barres/modele'
import type { FigureRepere, FigureRepereAxis } from './repere/types'
import { domaineIncluantZero, indexCohorts, resolveCohortValue, sourcesOfCells } from './modelePartage'
import type { CohortIndexMap } from './modelePartage'
export { indexCohorts } from './modelePartage'
export type { CohortIndexMap } from './modelePartage'
import {
  couleursEchelle,
  ECHELLE_COULEUR_DEFAUT,
  echelleEffective,
  milieuEchelle,
  paletteCategorielleParDefaut,
  typeEchelle,
} from './echellesCouleur'
import { attributReference, categoriesReference, indexReference, type CategorieReference } from './referencesCouleur'
import type {
  FigureAlignment, FigureColourScale, FigureColourScaleKind, FigureColourScaleMode,
  FigureLevel, FigureMark, CahierFigureSpec,
} from './types'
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
  /** Valeur numérique de Couleur (affichée) quand l'échelle numérique s'applique. */
  colourValue?: number
  /** Clé de catégorie quand la Couleur est catégorielle/référence (#1369 r18). */
  colourKey?: string
  fill?: string
}

export interface FigureNonTracee {
  territory: FigureTerritory
  reasons: readonly string[]
}

export interface FigureLegendEntry {
  key: string
  label: string
  marker: 'dot' | 'square'
  color?: string
}

export interface FigureColourBand {
  key: string
  label: string
  color: string
  from: number
  to: number
}

export interface FigureColourLegend {
  kind: FigureColourScaleKind
  mode: FigureColourScaleMode
  title: string
  /** L'unité de la variable de Couleur, pour le seuil choisi. */
  unit?: string | null
  bands: readonly FigureColourBand[]
  colors: readonly string[]
  ticks: readonly number[]
  tickLabels: readonly string[]
  /** Where each tick sits along the ramp (0–1) when the ticks are not evenly spread. */
  tickPositions?: readonly number[]
  note?: string
}



export interface FigureModel {
  mark: FigureMark
  level: FigureLevel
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
  colourLegend?: FigureColourLegend
  sources: { visible: boolean; entries: readonly CohortSource[] }
  emptyText: string | null
  /** La part Barres quand la Figure en est une (#1369) ; absente pour un Nuage. */
  bars?: FigureBarsModel
  /** Les repères résolus du Nuage, un par axe (#1369 r15) ; `label` absent = ligne seule. */
  reperes?: { x?: { value: number; label?: string; axis: FigureRepereAxis }; y?: { value: number; label?: string; axis: FigureRepereAxis } }
}

/** Une rangée d'infobulle de Nuage, partagée Modifier/Aperçu (#1391 retour). */
export interface LigneInfobulleNuage {
  label: string
  ariaLabel?: string
  value: string
  tone: 'neutral'
  marker?: 'dot' | 'slash'
  markerColor?: string
  markerRing?: string
}

const nombreInfobulle = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

/**
 * Les rangées d'infobulle d'un point de Nuage : X et Y compacts (nom complet
 * en aria), plus la valeur de Couleur quand un encodage Couleur est présent —
 * glyphe rempli de la couleur réelle du point (anneau focal conservé), sinon
 * l'absence honnête au glyphe non rempli. Un seul constructeur pour
 * l'éditeur et l'Aperçu.
 */
export function lignesInfobulleNuage(
  modele: FigureModel,
  avecCouleur: boolean,
  point: { key: string; x: number; y: number; fill: string; isFocal: boolean },
): LigneInfobulleNuage[] {
  const formater = (value: number, unite: string | null | undefined): string => {
    const texte = nombreInfobulle.format(value)
    return unite ? `${texte} ${unite}` : texte
  }
  const xTexte = formater(point.x, modele.axes.x?.unit)
  const yTexte = formater(point.y, modele.axes.y?.unit)
  const rows: LigneInfobulleNuage[] = [
    { label: FIGURE_ENCODING_COURT_LABELS.x, ariaLabel: `${FIGURE_X_LABEL} : ${xTexte}`, value: xTexte, tone: 'neutral' },
    { label: FIGURE_ENCODING_COURT_LABELS.y, ariaLabel: `${FIGURE_Y_LABEL} : ${yTexte}`, value: yTexte, tone: 'neutral' },
  ]
  if (!avecCouleur) return rows
  const mp = modele.points.find((p) => p.key === point.key)
  const legende = modele.colourLegend
  const titreCouleur = legende?.title ?? FIGURE_ENCODING_COURT_LABELS.colour
  const anneau = mp?.isFocal ? { markerRing: 'var(--accent-primary)' } : {}
  if (mp?.colourValue !== undefined && Number.isFinite(mp.colourValue)) {
    const texte = formater(mp.colourValue, legende?.unit)
    rows.push({
      label: '', ariaLabel: `${titreCouleur} : ${texte}`, value: texte, tone: 'neutral',
      marker: 'dot', markerColor: mp.fill ?? point.fill, ...anneau,
    })
  } else if (mp?.colourKey) {
    const entree = modele.legend.entries.find((e) => e.key === mp.colourKey)
    const libelle = entree?.label ?? mp.colourKey
    rows.push({
      label: '', ariaLabel: libelle, value: libelle, tone: 'neutral',
      marker: 'dot', markerColor: mp.fill ?? entree?.color ?? point.fill, ...anneau,
    })
  } else {
    rows.push({
      label: '', ariaLabel: `${titreCouleur} : ${FIGURE_REASON_ABSENT}`, value: FIGURE_REASON_ABSENT,
      tone: 'neutral', marker: 'slash',
    })
  }
  return rows
}

interface ColourResolution {
  value: number | null
  reason: string | null
}

function resolveColour(
  cell: NonNullable<CahierFigureSpec['encodings']['x']>,
  level: FigureLevel,
  territory: { territoire: string },
  cohorts: CohortIndexMap,
): ColourResolution {
  const cohort = cohorts.get(`${cellKey(cell)}|${level}`)
  if (!cohort) return { value: null, reason: FIGURE_REASON_NOT_ACQUIRED }
  if (cohort.availability.status === 'publication_unavailable') return { value: null, reason: FIGURE_REASON_PUBLICATION }
  if (cohort.availability.status === 'unsupported_shape') return { value: null, reason: FIGURE_REASON_SHAPE }
  const row = cohort.rows.get(territory.territoire)
  if (!row) return { value: null, reason: FIGURE_REASON_MISSING_ROW }
  if (row.value === null) return { value: null, reason: celluleStatusReason(row.status) ?? FIGURE_REASON_ABSENT }
  return { value: row.value, reason: null }
}

function clamp01(v: number): number { return Math.max(0, Math.min(1, v)) }

function hexToRgb(color: string): [number, number, number] | null {
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return null
  const h = m[1]
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mixColors(a: string, b: string, t: number): string {
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  if (!ca || !cb) return t < 0.5 ? a : b
  const p = clamp01(t)
  // Le mélange des jetons est en OKLab (DESIGN.md §2) : le même helper que la carte.
  return melangerOklab(normaliserHex(b), normaliserHex(a), p)
}

/** Un hex à 6 chiffres (le helper de la carte n'accepte que celui-là). */
function normaliserHex(color: string): string {
  const propre = color.trim().replace(/^#/, '')
  if (propre.length === 3) return '#' + propre.split('').map((c) => c + c).join('')
  return '#' + propre
}

function interpolateColors(colors: readonly string[], t: number): string {
  if (colors.length === 0) return '#888888'
  if (colors.length === 1) return colors[0]!
  const p = clamp01(t)
  const scaled = p * (colors.length - 1)
  const i = Math.min(colors.length - 2, Math.floor(scaled))
  const local = scaled - i
  const a = colors[i]!
  const b = colors[i + 1]!
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  if (!ca || !cb) {
    // Tokens/var() colors: keep as CSS color-mix for proportional interpolation.
    const pct = Math.round(local * 100)
    return `color-mix(in oklab, ${b} ${pct}%, ${a})`
  }
  return mixColors(a, b, local)
}

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

function formatBound(value: number): string {
  return nombre.format(value)
}

function equalIntervalBounds(min: number, max: number, classes: number): number[] {
  // Étendue nulle : une seule classe, à la valeur montrée (jamais des bornes inventées).
  if (max === min) return [min, min]
  if (classes <= 1) return [min, max]
  const step = (max - min) / classes
  return Array.from({ length: classes + 1 }, (_, i) => min + step * i)
}

/**
 * Class bounds. Sequential, or a diverging middle at/outside an end of the
 * shown range: equal intervals over min→max. A diverging middle strictly inside:
 * the middle is always a bound; the class count is split between the sides in
 * proportion to their extent (at least one class per side), equal intervals on
 * each side (owner decision 2026-12-08).
 */
export function classBounds(min: number, max: number, classes: number, center: number | null): number[] {
  if (center === null || center <= min || center >= max) return equalIntervalBounds(min, max, classes)
  const lo = center - min
  const hi = max - center
  const below = Math.max(1, Math.min(classes - 1, Math.round((classes * lo) / (lo + hi))))
  const lower = equalIntervalBounds(min, center, below)
  lower[below] = center
  return [...lower, ...equalIntervalBounds(center, max, classes - below).slice(1)]
}

export interface EchelleNumerique {
  kind: FigureColourScaleKind
  mode: FigureColourScaleMode
  min: number
  max: number
  /** Le milieu effectif d'une divergente, ou null. */
  center: number | null
  /** Position 0–1 du milieu sur la rampe, quand elle s'applique. */
  centerFraction: number | null
  bounds: number[]
  /** Une couleur par classe (classes), ou les arrêts de la rampe (continu). */
  colors: string[]
  /** La rampe complète, toujours : la barre continue la dessine. */
  ramp: string[]
  ticks: number[]
  tickLabels: string[]
  tickPositions?: number[]
  note?: string
}

/**
 * La couleur d'une valeur sur une chaîne d'arrêts (#1391).
 * `fraction` est la place du milieu (0–1) ; `t` la place de la valeur.
 * Séquentielle : les arrêts à places égales, de la première à la dernière.
 * Divergente (3 arrêts) : bas → milieu → haut, le milieu toujours à
 * `fraction` (un seul côté quand il est en bout). Sans kind explicite, la
 * lecture historique s'applique : 3 teintes = divergente, le reste =
 * séquentielle à places égales.
 */
export function couleurAuRang(
  palette: readonly string[],
  fraction: number,
  t: number,
  kind?: FigureColourScaleKind,
): string {
  if (palette.length === 0) return '#888888'
  const p = clamp01(t)
  if (palette.length === 1) return palette[0]!
  const divergente = kind ? kind === 'divergente' : palette.length === 3
  if (!divergente || palette.length === 2) return interpolateColors(palette, p)
  const f = clamp01(fraction)
  if (f <= 0) return interpolateColors([palette[1]!, palette[2]!], p)
  if (f >= 1) return interpolateColors([palette[0]!, palette[1]!], p)
  if (p <= f) return interpolateColors([palette[0]!, palette[1]!], p / f)
  return interpolateColors([palette[1]!, palette[2]!], (p - f) / (1 - f))
}

/** La rampe continu : 24 arrêts, le milieu exactement à sa place. */
function rampeContinu(palette: readonly string[], fraction: number | null): string[] {
  const total = 24
  if (fraction === null || palette.length < 3) {
    return Array.from({ length: total }, (_, i) => interpolateColors(palette, i / (total - 1)))
  }
  if (fraction <= 0) {
    return Array.from({ length: total }, (_, i) => interpolateColors([palette[1]!, palette[2]!], i / (total - 1)))
  }
  if (fraction >= 1) {
    return Array.from({ length: total }, (_, i) => interpolateColors([palette[0]!, palette[1]!], i / (total - 1)))
  }
  const below = Math.max(1, Math.min(total - 1, Math.round(total * fraction)))
  const above = total - below
  return [
    ...Array.from({ length: below }, (_, i) => interpolateColors([palette[0]!, palette[1]!], i / below)),
    ...Array.from({ length: above }, (_, i) => interpolateColors([palette[1]!, palette[2]!], above === 1 ? 0 : i / (above - 1))),
  ]
}

/**
 * L'échelle numérique d'une Figure, source UNIQUE des couleurs : la barre de la
 * boîte à outils, les cases de la légende et le remplissage des points lisent
 * ce résultat, jamais une copie locale.
 */
export function echelleNumerique(
  min: number,
  max: number,
  scaleIn: FigureColourScale | null | undefined,
): EchelleNumerique {
  const scale = echelleEffective(scaleIn)
  const kind = typeEchelle(scale)
  const palette = couleursEchelle(scale)
  const etendueNulle = max === min
  const center = etendueNulle ? null : milieuEchelle(scale, min, max)
  const centerFraction = center === null || max === min ? null : clamp01((center - min) / (max - min))
  const fraction = centerFraction ?? 0.5
  const classes = etendueNulle ? 1 : scale.classes
  const bounds = classBounds(min, max, classes, center)
  const ramp = rampeContinu(palette, kind === 'divergente' ? centerFraction : null)
  const colors = scale.mode === 'continu'
    ? ramp
    : Array.from({ length: classes }, (_, i) => couleurAuRang(palette, fraction, (i + 0.5) / classes, kind))
  const milieuInterieur = centerFraction !== null && centerFraction > 0 && centerFraction < 1
  const ticks = etendueNulle
    ? [min]
    : scale.mode === 'classes'
      ? bounds
      : milieuInterieur ? [min, center!, max] : [min, max]
  const tickPositions = etendueNulle
    ? [0.5]
    : scale.mode === 'classes'
      ? bounds.map((_, i) => i / classes)
      : milieuInterieur ? [0, centerFraction!, 1] : undefined
  const note = noteSeuil(scale)
  return {
    kind, mode: scale.mode, min, max, center, centerFraction, bounds, colors, ramp, ticks,
    tickLabels: ticks.map(formatBound),
    ...(tickPositions ? { tickPositions } : {}),
    ...(note ? { note } : {}),
  }
}

/** « Seuil choisi : … » pour un milieu saisi seulement (une seule formule). */
function noteSeuil(scale: FigureColourScale, unit?: string | null): string | undefined {
  if (scale.center?.kind !== 'value' || !Number.isFinite(scale.center.value)) return undefined
  const valeur = formatBound(scale.center.value)
  return figureSeuilChoisiLabel(unit ? `${valeur} ${unit}` : valeur)
}

export interface FigureColourScaleComputation {
  bounds: number[]
  colors: string[]
  pointColors: Map<string, string>
  legend: FigureColourLegend
}

export function computeNumericColourScale(
  valuesByKey: ReadonlyMap<string, number>,
  scale: FigureColourScale,
  title: string,
  unit?: string | null,
): FigureColourScaleComputation | null {
  const values = [...valuesByKey.values()].filter((v) => Number.isFinite(v))
  if (!values.length) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const echelle = echelleNumerique(min, max, scale)
  const palette = couleursEchelle(echelleEffective(scale))
  const colorFor = (value: number): string => couleurAuRang(
    palette, echelle.centerFraction ?? 0.5, max === min ? 0.5 : (value - min) / (max - min), echelle.kind,
  )

  // Classes: a point wears the colour of its class (the legend's swatch);
  // continu: the colour of its own value along the ramp.
  const classOf = (value: number): number => {
    if (max === min) return 0
    for (let i = echelle.colors.length - 1; i > 0; i -= 1) if (value >= echelle.bounds[i]!) return i
    return 0
  }
  const pointColors = new Map<string, string>()
  for (const [key, value] of valuesByKey.entries()) {
    pointColors.set(key, echelle.mode === 'continu' ? colorFor(value) : echelle.colors[classOf(value)]!)
  }
  const bands: FigureColourBand[] = echelle.mode === 'continu' ? [] : Array.from({ length: echelle.colors.length }, (_, i) => ({
    key: `band-${i}`,
    label: echelle.bounds[i] === echelle.bounds[i + 1]
      ? formatBound(echelle.bounds[i]!)
      : `${formatBound(echelle.bounds[i]!)} → ${formatBound(echelle.bounds[i + 1]!)}`,
    color: echelle.colors[i]!,
    from: echelle.bounds[i]!,
    to: echelle.bounds[i + 1]!,
  }))

  const note = noteSeuil(scale, unit)
  return {
    bounds: echelle.bounds,
    colors: echelle.colors,
    pointColors,
    legend: {
      kind: echelle.kind,
      mode: echelle.mode,
      title,
      unit: unit ?? null,
      bands,
      colors: echelle.colors,
      ticks: echelle.ticks,
      tickLabels: echelle.tickLabels,
      ...(echelle.tickPositions ? { tickPositions: echelle.tickPositions } : {}),
      note,
    },
  }
}


export interface ComposeFigureInput {
  spec: CahierFigureSpec
  reference: readonly Territoire[]
  cohorts: readonly AdmittedCohort[]
  discovery: readonly FigureDiscoveryResource[]
  focusTerritoryId?: string | null
  /** Identités du groupe de comparaison actif ; null garde la cohorte entière. */
  groupTerritoryIds?: ReadonlySet<string> | null
  /** Le territoire du Cahier : défaut des segments liés au Cahier (#1369). */
  cahierTerritory?: Territoire | null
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

/** Toutes les Cellules liées, dans un ordre stable, sans doublon. */
export function cellulesLiees(spec: CahierFigureSpec): NonNullable<CahierFigureSpec['encodings']['x']>[] {
  if (spec.bars) return cellulesDesBarres(spec.bars)
  const cells: NonNullable<CahierFigureSpec['encodings']['x']>[] = []
  const seen = new Set<string>()
  for (const encoding of ['x', 'y', 'size', 'colour'] as const) {
    const cell = spec.encodings[encoding]
    if (!cell) continue
    // Une Couleur référence ne se lit pas : aucune cohorte à planifier (#1369 r17).
    if ('kind' in cell) continue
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
  // Un seul point de dispatch par type de Figure : la composition Barres vit
  // dans son module (#1369).
  if (input.spec.mark === 'bar' && input.spec.bars) return composeFigureBarres(input)
  const { spec, reference, cohorts: admitted, discovery } = input
  const level = spec.rows.level
  const focusTerritoryId = input.focusTerritoryId ?? null
  const rows = reference
    .filter((territory) => territory.type === level)
    .filter((territory) => !input.groupTerritoryIds || input.groupTerritoryIds.has(territory.territoire))
  const cohorts = new Map(admitted.map((cohort) => [cohort.key, cohort]))
  const index = indexCohorts(admitted)
  const xCell = spec.encodings.x
  const yCell = spec.encodings.y
  const colourSource = spec.encodings.colour
  const colourReference = colourSource && 'kind' in colourSource ? attributReference(colourSource.attribute) : undefined
  const colourCell = colourSource && !('kind' in colourSource) ? colourSource : undefined
  const xResource = xCell ? resourceOf(discovery, xCell.resource) : undefined
  const yResource = yCell ? resourceOf(discovery, yCell.resource) : undefined
  const colourResource = colourCell ? resourceOf(discovery, colourCell.resource) : undefined
  const xUnit = xCell ? celluleUnit(xResource, xCell) : null
  const yUnit = yCell ? celluleUnit(yResource, yCell) : null
  const colourUnit = colourCell ? celluleUnit(colourResource, colourCell) : null
  const points: FigurePoint[] = []
  const nonTracees: FigureNonTracee[] = []
  const colourValuesByKey = new Map<string, number>()
  // Couleur référence (#1369 r17) : catégorie résolue par territoire, sans lecture.
  const referenceParId = colourReference ? indexReference(reference) : null
  const colourCategoryByKey = new Map<string, CategorieReference>()
  // Une échelle de couleur existe dès que Couleur est posée : l'échelle
  // enregistrée, sinon le défaut (une palette catégorielle choisie l'emporte).
  // Des catégories stockées ne peuvent viser que la variable courante : éditer
  // la Couleur purge `colours` (#1369 r15, specApresEditionFigure).
  const categories = spec.colours?.categories
  const hasCategories = Boolean(categories && Object.keys(categories).length)
  const colourScale = colourCell
    ? (spec.colours?.scale ?? (hasCategories ? undefined : ECHELLE_COULEUR_DEFAUT))
    : undefined

  for (const territory of rows) {
    const identity = territoryIdentity(territory)
    const reasons: string[] = []
    let x: number | null = null
    let y: number | null = null
    let colourValue: number | undefined
    if (xCell) {
      const resolved = resolveCohortValue(xCell, level, territory.territoire, index)
      x = resolved.value === null ? null : valeurAffichage(resolved.value, xUnit)
      if (resolved.reason) {
        reasons.push(`${celluleTexte(xResource, xCell)} : ${resolved.reason}`)
      }
    }
    if (yCell) {
      const resolved = resolveCohortValue(yCell, level, territory.territoire, index)
      y = resolved.value === null ? null : valeurAffichage(resolved.value, yUnit)
      if (resolved.reason) {
        reasons.push(`${celluleTexte(yResource, yCell)} : ${resolved.reason}`)
      }
    }
    if (colourCell && colourScale) {
      const resolved = resolveColour(colourCell, level, territory, index)
      if (resolved.value !== null && Number.isFinite(resolved.value)) {
        colourValue = valeurAffichage(resolved.value, colourUnit)
      }
      // Missing/non-numeric colour value must not exclude a plotted x/y point (#1336).
    }
    if (!reasons.length && x !== null && y !== null) {
      if (colourValue !== undefined && Number.isFinite(colourValue)) colourValuesByKey.set(territory.territoire, colourValue)
      if (colourReference && referenceParId) {
        const categorie = colourReference.resolve(territory, referenceParId)
        if (categorie) colourCategoryByKey.set(territory.territoire, categorie)
      }
      points.push({ key: territory.territoire, territory: identity, x, y,
        isFocal: focusTerritoryId === territory.territoire,
        ...(colourValue !== undefined && Number.isFinite(colourValue) ? { colourValue } : {}),
        ...(colourCategoryByKey.has(territory.territoire) ? { colourKey: colourCategoryByKey.get(territory.territoire)!.key } : {}) })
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

  let colourLegend: FigureColourLegend | undefined
  const legendEntries: FigureLegendEntry[] = []
  if (colourScale && colourCell) {
    const scaleTitle = celluleTitreAxe(colourResource, colourCell)
    const computed = computeNumericColourScale(colourValuesByKey, colourScale, scaleTitle, colourUnit)
    if (computed) {
      for (const point of points) {
        const color = computed.pointColors.get(point.key)
        if (color) point.fill = color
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
    const presentes = categoriesReference(colourReference, reference, level)
      .filter((categorie) => [...colourCategoryByKey.values()].some((v) => v.key === categorie.key))
    if (presentes.length) {
      const palette = paletteCategorielleParDefaut().colors
      const personnalisees = spec.colours?.categories ?? {}
      const couleurDe = new Map(presentes.map((categorie, rang) => [
        categorie.key,
        personnalisees[categorie.key] ?? palette[rang % Math.max(1, palette.length)] ?? '',
      ]))
      for (const point of points) {
        const categorie = colourCategoryByKey.get(point.key)
        const couleur = categorie ? couleurDe.get(categorie.key) : undefined
        if (couleur) point.fill = couleur
      }
      for (const categorie of presentes) {
        legendEntries.push({ key: categorie.key, label: categorie.label, marker: 'dot', color: couleurDe.get(categorie.key) })
      }
    }
  }
  if (!legendEntries.length) {
    legendEntries.push({ key: 'series', label: legende, marker: 'dot' })
  }

  // Les repères par axe (#1369 r15) : aucun libellé par défaut — sans libellé
  // écrit, seule la ligne se dessine ; l'emplacement fait foi pour l'axe.
  // Variable (#1369 r16) : lu sur le territoire du Cahier ; sans territoire ou
  // sans valeur servie, aucun repère — jamais une constante de repli.
  const resoudreRepere = (repere: FigureRepere | undefined, axe: FigureRepereAxis) => {
    if (!repere) return undefined
    const libelle = repere.label?.trim()
    let value: number
    if ('value' in repere) {
      value = repere.value
    } else {
      const focal = input.cahierTerritory ?? null
      if (!focal) return undefined
      const lecture = resolveCohortValue(repere.cellule, focal.type as FigureLevel, focal.territoire, index)
      if (lecture.value === null || !Number.isFinite(lecture.value)) return undefined
      const ressource = resourceOf(discovery, repere.cellule.resource)
      value = valeurAffichage(lecture.value, celluleUnit(ressource, repere.cellule))
    }
    return { value, ...(libelle ? { label: libelle } : {}), axis: axe }
  }
  const repereX = resoudreRepere(spec.reperes?.x, 'x')
  const repereY = resoudreRepere(spec.reperes?.y, 'y')
  const reperesResolus = (repereX || repereY)
    ? { ...(repereX ? { x: repereX } : {}), ...(repereY ? { y: repereY } : {}) }
    : undefined

  return {
    mark: spec.mark,
    level,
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
      entries: legendEntries,
    },
    ...(colourLegend ? { colourLegend } : {}),
    ...(reperesResolus ? { reperes: reperesResolus } : {}),
    sources: { visible: spec.display.sources, entries: sources },
    emptyText: points.length ? null : FIGURE_AUCUN_POINT_TEXT,
  }
}

/**
 * Recolore un modèle déjà composé (#1336) : une échelle change, pas les
 * données. Les valeurs de Couleur et la géométrie sont déjà sur les points ;
 * seule la couleur est recalculée. Null quand le chemin complet est requis
 * (plus d'échelle numérique, ou aucune valeur de Couleur).
 */
export function recolourFigure(model: FigureModel, spec: CahierFigureSpec): FigureModel | null {
  // Catégoriel/référence (#1369 r18) : les points portent leur clé de catégorie ;
  // seules les teintes changent — personnalisées par clé, sinon palette par rang
  // de légende, exactement comme à la composition. Le chemin numérique reste
  // celui d'origine, inchangé.
  const sourceCouleur = spec.encodings.colour
  if (sourceCouleur && 'kind' in sourceCouleur && model.points.some((p) => p.colourKey !== undefined)) {
    const palette = paletteCategorielleParDefaut().colors
    const personnalisees = spec.colours?.categories ?? {}
    const rangDe = new Map(model.legend.entries.filter((e) => e.key !== 'series').map((e, i) => [e.key, i]))
    const couleurDe = (key: string) => personnalisees[key] ?? palette[(rangDe.get(key) ?? 0) % Math.max(1, palette.length)]
    const points = model.points.map((point) => (point.colourKey ? { ...point, fill: couleurDe(point.colourKey) } : point))
    const entries = model.legend.entries.map((entree) => (entree.key === 'series' ? entree : { ...entree, color: couleurDe(entree.key) }))
    return { ...model, points, legend: { ...model.legend, entries } }
  }
  const scale = spec.colours?.scale
  const legend = model.colourLegend
  if (!scale || !legend) return null
  const values = new Map<string, number>()
  for (const point of model.points) {
    if (point.colourValue !== undefined && Number.isFinite(point.colourValue)) values.set(point.key, point.colourValue)
  }
  if (!values.size) return null
  const computed = computeNumericColourScale(values, scale, legend.title, legend.unit ?? null)
  if (!computed) return null
  const points = model.points.map((point) => {
    const fill = computed.pointColors.get(point.key)
    return fill ? { ...point, fill } : point
  })
  const entries = computed.legend.bands.map((band) => ({
    key: band.key, label: band.label, marker: 'dot' as const, color: band.color,
  }))
  return {
    ...model,
    points,
    legend: { ...model.legend, entries: entries.length ? entries : model.legend.entries },
    colourLegend: computed.legend,
  }
}

/** Les sources d'une Figure seule, pour la page Sources du Cahier. */
export function figureSources(
  spec: CahierFigureSpec,
  cohorts: readonly AdmittedCohort[],
): CohortSource[] {
  if (spec.bars) return sourcesDesBarres(spec, cohorts)
  const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  return sourcesOfCells(cellulesLiees(spec), spec.rows.level, byKey)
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
