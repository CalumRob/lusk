/**
 * Cahier scatter cloud — pure, domain-neutral geometry and point types.
 *
 * The frame geometry and its margins are the shared Cahier figure geometry, so
 * the cloud cannot drift from the frame it is drawn in.
 */

import { CAHIER_FIGURE_GEOMETRY, type CahierFigureGeometry } from '@/fiche/cahierFigureGrammaire'
import type { HauteurFigure } from '../../document'
import { ecartHauteurDessinFigure } from '../espacement'
import type { FigureSpacing } from '../types'

type CahierScatterGeometry = CahierFigureGeometry

/** One plotted point. `fill` and `ring` are CSS colours chosen by the caller. */
export interface CahierScatterPoint {
  readonly key: string
  readonly x: number
  readonly y: number
  readonly isFocal: boolean
  readonly fill: string
  /** Stroke colour for a ringed point; null draws none. */
  readonly ring?: string | null
  /** Full opacity instead of the muted default. */
  readonly solid?: boolean
  /**
   * Hors du domaine dessiné selon le modèle (#1612 retour) : l'hôte le décide
   * (même loi que le compte du dialogue), le nuage ne recalcule rien — le
   * point n'est pas dessiné.
   */
  readonly horsEtendue?: boolean
}

/** A vertical (`x`) or horizontal (`y`) reference line at a data value. */
export interface CahierScatterReference {
  readonly axis: 'x' | 'y'
  readonly value: number
}

export interface CahierScatterTooltipContent {
  readonly title: string
  readonly subtitle?: string
  readonly rows: readonly {
    readonly label: string
    readonly value: string
    readonly tone: 'neutral'
    readonly ariaLabel?: string
    readonly marker?: 'dot' | 'slash'
    readonly markerColor?: string
    readonly markerRing?: string
  }[]
}

interface CahierScatterTooltipAnchor {
  readonly x: string
  readonly y: string
  readonly above: boolean
}

const TOOLTIP_MAX_WIDTH = 300
const TOOLTIP_EDGE_GAP = 12
const TOOLTIP_POINT_GAP = 10

/** Plot geometry for a rendered width: the height steps down on narrow plots. */
export const CAHIER_SCATTER_HEIGHTS = { compact: 240, normal: 340, tall: 480 } as const

/**
 * La hauteur du dessin d'une Figure, en unités viewBox : le palier de hauteur
 * de la Figure plus l'écart de sa densité — UNE seule loi (#1663 revue round 6),
 * lue par les facettes de rendu (page, lecteur, éditeur) et les toiles
 * d'édition, jamais recopiée par site.
 */
export function hauteurDessinFigurePx(hauteur: HauteurFigure, espacement?: FigureSpacing): number {
  return CAHIER_SCATTER_HEIGHTS[hauteur] + ecartHauteurDessinFigure(espacement)
}

/**
 * La géométrie du nuage, avec sa marge basse propre quand la Figure la
 * fournit (#1613 round 3) : sans paramètre, la marge partagée de la fiche
 * s'applique telle quelle.
 */
export function scatterGeometry(
  renderedWidth: number,
  heightOverride?: number,
  bottomMargin?: number,
): CahierScatterGeometry {
  return {
    width: renderedWidth,
    height: heightOverride ?? (renderedWidth < 500 ? 300 : 340),
    margin: bottomMargin === undefined
      ? CAHIER_FIGURE_GEOMETRY.margin
      : { ...CAHIER_FIGURE_GEOMETRY.margin, bottom: bottomMargin },
  }
}

/* ------------------------------------------------ pointeur → viewBox (partagé #1482) */

/** Valeur SVG `preserveAspectRatio` par défaut quand l'élément n'en porte pas. */
export const DEFAULT_PRESERVE_ASPECT_RATIO = 'xMidYMid meet'

/** Boîte rendue d'un élément (celle de `getBoundingClientRect()`, en pixels CSS). */
export interface CahierPointerBox {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

interface CahierViewBoxSize {
  readonly width: number
  readonly height: number
}

/** Passage affine des unités utilisateur du viewBox aux pixels CSS de l'élément. */
interface CahierViewBoxTransform {
  readonly scaleX: number
  readonly scaleY: number
  readonly offsetX: number
  readonly offsetY: number
}

/**
 * Transformation appliquée par le SVG entre son viewBox (`0 0 width height`) et
 * sa boîte rendue, selon `preserveAspectRatio` : échelle uniforme meet/slice
 * (ou par axe pour `none`) et marges d'alignement xMin/xMid/xMax, YMin/YMid/YMax.
 */
export function viewBoxTransform(
  rendered: Pick<CahierViewBoxSize, 'width' | 'height'>,
  viewBox: CahierViewBoxSize,
  preserveAspectRatio: string = DEFAULT_PRESERVE_ASPECT_RATIO,
): CahierViewBoxTransform {
  if (!(rendered.width > 0) || !(rendered.height > 0) || !(viewBox.width > 0) || !(viewBox.height > 0)) {
    return { scaleX: 0, scaleY: 0, offsetX: 0, offsetY: 0 }
  }
  const tokens = preserveAspectRatio.trim().split(/\s+/).filter(Boolean)
  if (tokens[0] === 'defer') tokens.shift()
  if (tokens[0] === 'none') {
    return {
      scaleX: rendered.width / viewBox.width,
      scaleY: rendered.height / viewBox.height,
      offsetX: 0,
      offsetY: 0,
    }
  }
  const align = tokens[0] && /^x(Min|Mid|Max)Y(Min|Mid|Max)$/.test(tokens[0]) ? tokens[0] : 'xMidYMid'
  const mode = tokens.slice(1).includes('slice') ? 'slice' : 'meet'
  const sx = rendered.width / viewBox.width
  const sy = rendered.height / viewBox.height
  const scale = mode === 'slice' ? Math.max(sx, sy) : Math.min(sx, sy)
  const freeX = rendered.width - viewBox.width * scale
  const freeY = rendered.height - viewBox.height * scale
  return {
    scaleX: scale,
    scaleY: scale,
    offsetX: align.startsWith('xMin') ? 0 : align.startsWith('xMax') ? freeX : freeX / 2,
    offsetY: align.endsWith('YMin') ? 0 : align.endsWith('YMax') ? freeY : freeY / 2,
  }
}

/**
 * Position du pointeur dans les unités utilisateur du viewBox, en lisant la
 * boîte réelle de l'élément : marges de letterboxing et échelle du SVG comprises.
 * Renvoie null sur une boîte ou un viewBox dégénéré.
 */
export function pointerToViewBox(
  pointer: { readonly clientX: number; readonly clientY: number },
  box: CahierPointerBox,
  viewBox: CahierViewBoxSize,
  preserveAspectRatio: string = DEFAULT_PRESERVE_ASPECT_RATIO,
): { x: number; y: number } | null {
  const transform = viewBoxTransform(box, viewBox, preserveAspectRatio)
  if (!transform.scaleX || !transform.scaleY) return null
  return {
    x: (pointer.clientX - box.left - transform.offsetX) / transform.scaleX,
    y: (pointer.clientY - box.top - transform.offsetY) / transform.scaleY,
  }
}

/** La boîte du titre d'axe Y, issue de la géométrie du nuage (#1325). */
export interface ScatterTitleBox {
  plotHeight: number
  bottomMargin: number
  centreFromTop: number
}

export function scatterAxisTitleGeometry(height: number, bottomMargin?: number): ScatterTitleBox {
  const geometry = scatterGeometry(0, height, bottomMargin)
  const plotHeight = geometry.height - geometry.margin.top - geometry.margin.bottom
  return {
    plotHeight,
    bottomMargin: geometry.margin.bottom,
    centreFromTop: geometry.margin.top + plotHeight / 2,
  }
}

/** Nearest point in SVG user units, or null beyond the tolerance. */
export function nearestScatterPoint<T extends { x: number; y: number }>(
  points: readonly T[],
  x: number,
  y: number,
  maximumDistance: number,
): T | null {
  let nearest: T | null = null
  let distance = maximumDistance
  for (const point of points) {
    const candidate = Math.hypot(point.x - x, point.y - y)
    if (candidate <= distance) {
      nearest = point
      distance = candidate
    }
  }
  return nearest
}

/** Boîte rendue du SVG pour l'ancrage de l'infobulle (letterboxing, #1482). */
interface CahierTooltipRenderedBox {
  /** Largeur réelle de la boîte en CSS px ; par défaut celle du viewBox. */
  readonly width?: number
  /** Hauteur réelle de la boîte en CSS px ; par défaut celle du viewBox. */
  readonly height?: number
  readonly preserveAspectRatio?: string
}

/**
 * Clamp the tooltip horizontally inside the rendered plot and flip it above or
 * below the point so it never covers the inspected point. The point is placed
 * at its rendered position — the SVG's own preserveAspectRatio letterboxing
 * (offsets and uniform scale) is included before clamping (#1482).
 */
export function scatterTooltipAnchor(
  point: { x: number; y: number },
  geometry: Pick<CahierScatterGeometry, 'width' | 'height'>,
  renderedWidth: number,
  scrollLeft = 0,
  rendered?: CahierTooltipRenderedBox,
): CahierScatterTooltipAnchor {
  const boxWidth = rendered?.width && rendered.width > 0 ? rendered.width : geometry.width
  const boxHeight = rendered?.height && rendered.height > 0 ? rendered.height : geometry.height
  const transform = viewBoxTransform(
    { width: boxWidth, height: boxHeight },
    geometry,
    rendered?.preserveAspectRatio,
  )
  const tooltipWidth = Math.min(TOOLTIP_MAX_WIDTH, Math.max(0, renderedWidth - TOOLTIP_EDGE_GAP * 2))
  const inset = tooltipWidth / 2 + TOOLTIP_EDGE_GAP
  const anchorX = transform.offsetX + point.x * transform.scaleX
  const clamped = renderedWidth > 0 && boxWidth > 0
    ? Math.max(scrollLeft + inset, Math.min(scrollLeft + renderedWidth - inset, anchorX)) / boxWidth
    : 0.5
  const anchorY = transform.offsetY + point.y * transform.scaleY
  const yPercent = boxHeight > 0 ? anchorY / boxHeight : 0
  const above = yPercent > 0.45
  return {
    x: `${(clamped * 100).toFixed(3)}%`,
    y: `calc(${(yPercent * 100).toFixed(3)}% ${above ? '-' : '+'} ${TOOLTIP_POINT_GAP}px)`,
    above,
  }
}
