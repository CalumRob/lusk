import { FIGURE_BAR_NAME_SOURCES, FIGURE_BAR_ORIENTATIONS, FIGURE_BAR_PLACEMENTS, FIGURE_BAR_SORTS, normaliserPartBarres } from './types'
import type { FigureBarsSpecBrute } from './types'
import type { ContexteValidationFigure, DescripteurPersistanceMarque } from '../persistanceMarque'

function figureBarInvalidPath(value: unknown, path: string, ctx: ContexteValidationFigure): string | null {
  if (!ctx.isRecord(value)) return path
  // Le filtre vit sur chaque SEGMENT (#1488) : une clé `filtre` sur la barre
  // est refusée en nommant son chemin (les anciens documents la migrent via
  // `normaliserPartBarres` avant validation).
  if ('filtre' in value) return `${path}.filtre`
  if (!ctx.hasOnlyKeys(value, ['id', 'segments', 'showName'])) return path
  if (value.id !== undefined && (typeof value.id !== 'string' || value.id.trim() === '' || value.id.length > 120)) return path
  if (value.showName !== undefined && typeof value.showName !== 'boolean') return `${path}.showName`
  if (!Array.isArray(value.segments) || value.segments.length === 0) return path
  for (const [segmentIndex, segment] of value.segments.entries()) {
    const segmentPath = `${path}.segments[${segmentIndex}]`
    if (!ctx.isRecord(segment) || !ctx.hasOnlyKeys(segment, ['cell', 'territory', 'placement', 'filtre', 'alpha'])) return path
    if (!ctx.isFigureCell(segment.cell)) return path
    if (!ctx.isTerritoryBinding(segment.territory)) return path
    if (segment.filtre !== undefined) {
      const filtreErr = ctx.validateFiltreExpression(segment.filtre, `${segmentPath}.filtre`)
      if (filtreErr) return filtreErr
    }
    if (segment.alpha !== undefined && !ctx.isFigureAlpha(segment.alpha)) return `${segmentPath}.alpha`
    if (segment.placement !== undefined) {
      // Le placement n'a de sens que sur un segment générateur (#1487).
      if (!(FIGURE_BAR_PLACEMENTS as readonly string[]).includes(segment.placement as string)) return path
      if (!ctx.isRecord(segment.territory) || segment.territory.kind !== 'generator') return path
    }
  }
  return null
}

function figureBarsInvalidPath(value: unknown, ctx: ContexteValidationFigure): string | null {
  if (!ctx.isRecord(value) ||
      !ctx.hasOnlyKeys(value, ['bars', 'orientation', 'sort', 'sortSousBarres', 'percentScale', 'nameSource', 'reperes', 'labels', 'inclineLabels', 'barWidth'])) return 'bars'
  if (!Array.isArray(value.bars)) return 'bars.bars'
  const idsBarres: string[] = []
  const idsGroupes: string[] = []
  for (let indexEntree = 0; indexEntree < value.bars.length; indexEntree++) {
    const entree = value.bars[indexEntree]
    if (!ctx.isRecord(entree)) return 'bars.bars'
    if ('barres' in entree) {
      if ('filtre' in entree) return `bars.bars[${indexEntree}].filtre`
      if (!ctx.hasOnlyKeys(entree, ['id', 'libelle', 'barres', 'showName'])) return 'bars.bars'
      if (entree.id !== undefined && (typeof entree.id !== 'string' || entree.id.trim() === '' || entree.id.length > 120)) return 'bars.bars'
      if (entree.libelle !== undefined && (typeof entree.libelle !== 'string' || entree.libelle.trim() === '' || entree.libelle.length > 120)) return 'bars.bars'
      if (entree.showName !== undefined && typeof entree.showName !== 'boolean') return 'bars.bars'
      if (!Array.isArray(entree.barres) || entree.barres.length === 0) return 'bars.bars'
      if (typeof entree.id === 'string') idsGroupes.push(entree.id)
      for (let indexBarre = 0; indexBarre < entree.barres.length; indexBarre++) {
        const barre = entree.barres[indexBarre]
        const err = figureBarInvalidPath(barre, `bars.bars[${indexEntree}].barres[${indexBarre}]`, ctx)
        if (err) return err
        const id = (barre as { id?: unknown }).id
        if (typeof id === 'string') idsBarres.push(id)
      }
    } else {
      const err = figureBarInvalidPath(entree, `bars.bars[${indexEntree}]`, ctx)
      if (err) return err
      const id = (entree as { id?: unknown }).id
      if (typeof id === 'string') idsBarres.push(id)
    }
  }
  if (new Set(idsBarres).size !== idsBarres.length) return 'bars.bars'
  if (new Set(idsGroupes).size !== idsGroupes.length) return 'bars.bars'
  if (idsGroupes.some((id) => idsBarres.includes(id))) return 'bars.bars'
  if (typeof value.orientation !== 'string' || !(FIGURE_BAR_ORIENTATIONS as readonly string[]).includes(value.orientation)) return 'bars.orientation'
  if (typeof value.sort !== 'string' || !(FIGURE_BAR_SORTS as readonly string[]).includes(value.sort)) return 'bars.sort'
  if (value.sortSousBarres !== undefined
    && (typeof value.sortSousBarres !== 'string' || !(FIGURE_BAR_SORTS as readonly string[]).includes(value.sortSousBarres))) return 'bars.sortSousBarres'
  if (typeof value.percentScale !== 'boolean') return 'bars.percentScale'
  if (typeof value.nameSource !== 'string' || !(FIGURE_BAR_NAME_SOURCES as readonly string[]).includes(value.nameSource)) return 'bars.nameSource'
  if (value.reperes !== undefined) {
    const err = ctx.validateReperesObject(value.reperes, 'bars.reperes')
    if (err) return err
  }
  if (value.labels !== undefined) {
    if (!ctx.isRecord(value.labels)) return 'bars.labels'
    for (const [cle, libelle] of Object.entries(value.labels)) {
      if (!cle || typeof libelle !== 'string' || libelle.trim() === '' || libelle.length > 120) return 'bars.labels'
    }
  }
  if (value.inclineLabels !== undefined && typeof value.inclineLabels !== 'boolean') return 'bars.inclineLabels'
  if (value.barWidth !== undefined && value.barWidth !== 'fine' && value.barWidth !== 'moyenne' && value.barWidth !== 'large') return 'bars.barWidth'
  return null
}

/** Facette de persistance des Barres (mark bar) : part `bars`, repères dans la part. */
export const persistanceBarres: DescripteurPersistanceMarque = {
  mark: 'bar',

  validerSpec(value, encodings, ctx) {
    if (value.bars !== undefined) {
      // La Couleur vit dans encodings.colour (#1539) ; les autres encodages restent interdits.
      const clesEncodages = Object.keys(encodings)
      if (clesEncodages.some((k) => k !== 'colour')) return 'figure.bars'
      const barErr = figureBarsInvalidPath(value.bars, ctx)
      if (barErr) return `figure.${barErr}`
    }
    if (value.courbe !== undefined) return 'figure.courbe'
    // Les repères top-level sont ceux du Nuage ; les Barres portent les leurs dans `bars`.
    if (value.reperes !== undefined) {
      if (value.bars !== undefined || value.courbe !== undefined) return 'figure.reperes'
      const err = ctx.validateReperesObject(value.reperes, 'figure.reperes')
      if (err) return err
    }
    return null
  },

  normaliserSpec(spec) {
    let courant = spec
    if (courant.bars !== undefined && typeof courant.bars === 'object' && courant.bars !== null) {
      const bars = courant.bars as Record<string, unknown>
      // Migration #1539 : colourSource (part Barres) -> encodings.colour (spec),
      // au seul chemin de normalisation, puis jamais réécrit.
      if (typeof bars.colourSource === 'string' && (bars.colourSource === 'territoire' || bars.colourSource === 'cellule')) {
        const encodings = (typeof courant.encodings === 'object' && courant.encodings !== null)
          ? { ...(courant.encodings as Record<string, unknown>) }
          : {}
        if (encodings.colour === undefined) {
          encodings.colour = { kind: 'source', par: bars.colourSource }
        }
        const { colourSource: _ancien, ...reste } = bars
        courant = { ...courant, encodings, bars: reste }
      }
      // #1539 compat: absence d'encodage couleur sur une Figure Barres = défaut historique (source cellule).
      {
        const enc = (typeof courant.encodings === 'object' && courant.encodings !== null)
          ? (courant.encodings as Record<string, unknown>) : null
        if (!enc || enc.colour === undefined) {
          courant = { ...courant, encodings: { ...(enc ?? {}), colour: { kind: 'source', par: 'cellule' } } }
        }
      }
      // Retire toujours colourSource hérité (ne jamais réécrire).
      if (courant.bars && typeof courant.bars === 'object' && 'colourSource' in (courant.bars as Record<string, unknown>)) {
        const { colourSource: _ancien2, ...reste2 } = courant.bars as Record<string, unknown>
        courant = { ...courant, bars: reste2 }
      }
      const barsCourant = courant.bars as Record<string, unknown>
      if (Array.isArray(barsCourant.bars)) {
        try {
          const brut = courant.bars as unknown as FigureBarsSpecBrute
          const normalise = normaliserPartBarres(brut)
          if (normalise !== brut) courant = { ...courant, bars: normalise }
        } catch { /* laisse le validateur refuser la forme invalide */ }
      }
    }
    return courant
  },
}
