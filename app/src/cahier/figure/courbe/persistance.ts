import { FIGURE_BAR_NAME_SOURCES } from '../barres/types'
import { normaliserPartCourbe } from './types'
import type { FigureCourbeSpecBrute } from './types'
import type { ContexteValidationFigure, DescripteurPersistanceMarque } from '../persistanceMarque'

function figureCourbeInvalidPath(value: unknown, ctx: ContexteValidationFigure): string | null {
  if (!ctx.isRecord(value) ||
      !ctx.hasOnlyKeys(value, ['series', 'axe', 'nameSource', 'labels', 'inclineLabels', 'reperes'])) return 'courbe'
  if (!Array.isArray(value.series)) return 'courbe.series'
  const ids: string[] = []
  for (let index = 0; index < value.series.length; index++) {
    const serie = value.series[index]
    const path = `courbe.series[${index}]`
    if (!ctx.isRecord(serie) || !ctx.hasOnlyKeys(serie, ['id', 'cell', 'territory', 'alpha'])) return path
    if (serie.id !== undefined) {
      if (typeof serie.id !== 'string' || serie.id.trim() === '' || serie.id.length > 120) return `${path}.id`
      ids.push(serie.id)
    }
    if (!ctx.isFigureCell(serie.cell)) return `${path}.cell`
    if (!ctx.isTerritoryBinding(serie.territory)) return `${path}.territory`
    if (serie.alpha !== undefined && !ctx.isFigureAlpha(serie.alpha)) return `${path}.alpha`
  }
  if (new Set(ids).size !== ids.length) return 'courbe.series'
  // L'axe est un NOM de coordonnée déclarée, jamais une position.
  if (value.axe !== undefined) {
    if (typeof value.axe !== 'string' || value.axe.trim() === '' || value.axe.length > 120) return 'courbe.axe'
  }
  if (typeof value.nameSource !== 'string' || !(FIGURE_BAR_NAME_SOURCES as readonly string[]).includes(value.nameSource)) return 'courbe.nameSource'
  if (value.labels !== undefined) {
    if (!ctx.isRecord(value.labels)) return 'courbe.labels'
    for (const [cle, libelle] of Object.entries(value.labels)) {
      if (!cle || typeof libelle !== 'string' || libelle.trim() === '' || libelle.length > 120) return 'courbe.labels'
    }
  }
  if (value.inclineLabels !== undefined && typeof value.inclineLabels !== 'boolean') return 'courbe.inclineLabels'
  if (value.reperes !== undefined) {
    // La Courbe n'a qu'un axe de mesure (y) : l'emplacement x est refusé par nom.
    if (!ctx.isRecord(value.reperes) || !ctx.hasOnlyKeys(value.reperes, ['y'])) return 'courbe.reperes'
    if (value.reperes.y !== undefined) {
      const err = ctx.validateRepereObject(value.reperes.y, 'courbe.reperes.y')
      if (err) return err
    }
  }
  return null
}

/** Facette de persistance de la Courbe (mark line) : part `courbe`, repères dans la part. */
export const persistanceCourbe: DescripteurPersistanceMarque = {
  mark: 'line',

  validerSpec(value, encodings, ctx) {
    if (value.bars !== undefined) return 'figure.bars'
    if (value.courbe !== undefined) {
      // La Couleur vit dans encodings.colour (#1539) ; les autres encodages restent interdits.
      const clesEncodages = Object.keys(encodings)
      if (clesEncodages.some((k) => k !== 'colour')) return 'figure.courbe'
      const courbeErr = figureCourbeInvalidPath(value.courbe, ctx)
      if (courbeErr) return `figure.${courbeErr}`
    }
    // Les repères top-level sont ceux du Nuage ; la Courbe porte les siens dans `courbe`.
    if (value.reperes !== undefined) {
      if (value.bars !== undefined || value.courbe !== undefined) return 'figure.reperes'
      const err = ctx.validateReperesObject(value.reperes, 'figure.reperes')
      if (err) return err
    }
    return null
  },

  normaliserSpec(spec) {
    let courant = spec
    if (courant.courbe !== undefined && typeof courant.courbe === 'object' && courant.courbe !== null) {
      const courbe = courant.courbe as Record<string, unknown>
      // Migration #1539 : colourSource (part Courbe) -> encodings.colour (spec),
      // au seul chemin de normalisation, puis jamais réécrit.
      if (typeof courbe.colourSource === 'string' && (courbe.colourSource === 'territoire' || courbe.colourSource === 'cellule')) {
        const encodings = (typeof courant.encodings === 'object' && courant.encodings !== null)
          ? { ...(courant.encodings as Record<string, unknown>) }
          : {}
        if (encodings.colour === undefined) {
          encodings.colour = { kind: 'source', par: courbe.colourSource }
        }
        const { colourSource: _ancien, ...reste } = courbe
        courant = { ...courant, encodings, courbe: reste }
      }
      // Retire toujours colourSource hérité (ne jamais réécrire).
      if ('colourSource' in (courant.courbe as Record<string, unknown>)) {
        const { colourSource: _ancien2, ...reste2 } = courant.courbe as Record<string, unknown>
        courant = { ...courant, courbe: reste2 }
      }
      // #1539 compat: absence d'encodage couleur sur une Figure Courbe = défaut historique (source cellule).
      {
        const enc = (typeof courant.encodings === 'object' && courant.encodings !== null)
          ? (courant.encodings as Record<string, unknown>) : null
        if (!enc || enc.colour === undefined) {
          courant = { ...courant, encodings: { ...(enc ?? {}), colour: { kind: 'source', par: 'cellule' } } }
        }
      }
      const courbeCourant = courant.courbe as Record<string, unknown>
      if (Array.isArray(courbeCourant.series)) {
        try {
          const brut = courant.courbe as unknown as FigureCourbeSpecBrute
          const normalise = normaliserPartCourbe(brut)
          if (normalise !== brut) courant = { ...courant, courbe: normalise }
        } catch { /* laisse le validateur refuser la forme invalide */ }
      }
    }
    return courant
  },
}
