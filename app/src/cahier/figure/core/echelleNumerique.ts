/**
 * L'échelle numérique d'une Figure (#1336, #1391), noyau commun (#1375) :
 * bornes de classes, rampe, couleur d'une valeur ou d'une classe.
 *
 * Source UNIQUE des couleurs numériques : la barre de la boîte à outils, les
 * cases de la légende et le remplissage des points lisent ce résultat, jamais
 * une copie locale. Type-agnostic : elle ne connaît ni le Nuage ni les Barres.
 */

import { melangerOklab } from '@/couleurs/atomes'

import { figureSeuilChoisiLabel } from '../../content'
import {
  couleursEchelle, echelleEffective, milieuEchelle, typeEchelle,
} from '../echellesCouleur'
import type { FigureColourBand, FigureColourLegend } from './types'
import type { FigureColourScale, FigureColourScaleKind, FigureColourScaleMode } from '../types'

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
