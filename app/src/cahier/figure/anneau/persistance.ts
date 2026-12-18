/**
 * Facette de persistance de l'Anneau (#1575) : la part `anneau` (anneaux,
 * parts qui sont exactement les segments partagés, tour complet, arrangement,
 * échelle, tri) et sa normalisation à la lecture. Un document Anneau ne porte
 * jamais `bars` ni `courbe`.
 */
import { FIGURE_SORTS } from '../core/tri'
import type { FigureDiscoveryResource } from '../discovery'
import type { ContexteNormalisationFigure, ContexteValidationFigure, DescripteurPersistanceMarque } from '../persistanceMarque'
import { assurerIdsAnneau, coherencerAnneau } from './brouillon'
import {
  FIGURE_ANNEAU_DISPOSITIONS, FIGURE_ANNEAU_ECHELLES, FIGURE_ANNEAU_TOURS,
} from './types'
import type { CahierFigureSpec } from '../types'

function tourCompletInvalidPath(value: unknown, path: string, ctx: ContexteValidationFigure): string | null {
  if (!ctx.isRecord(value)) return path
  if (typeof value.kind !== 'string' || !(FIGURE_ANNEAU_TOURS as readonly string[]).includes(value.kind)) return `${path}.kind`
  if (value.kind === 'somme' || value.kind === 'pour-cent') {
    return ctx.hasOnlyKeys(value, ['kind']) ? null : path
  }
  if (value.kind === 'nombre') {
    if (!ctx.hasOnlyKeys(value, ['kind', 'valeur'])) return path
    if (typeof value.valeur !== 'number' || !Number.isFinite(value.valeur) || value.valeur <= 0) return `${path}.valeur`
    return null
  }
  if (!ctx.hasOnlyKeys(value, ['kind', 'cell', 'territory'])) return path
  if (!ctx.isFigureCell(value.cell)) return `${path}.cell`
  if (!ctx.isTerritoryBinding(value.territory)) return `${path}.territory`
  return null
}

function anneauInvalidPath(value: unknown, ctx: ContexteValidationFigure): string | null {
  if (!ctx.isRecord(value) || !ctx.hasOnlyKeys(value, ['rings', 'disposition', 'echelle', 'tri'])) return 'anneau'
  if (!Array.isArray(value.rings)) return 'anneau.rings'
  const ids: string[] = []
  for (let indexAnneau = 0; indexAnneau < value.rings.length; indexAnneau++) {
    const anneau = value.rings[indexAnneau]
    const chemin = `anneau.rings[${indexAnneau}]`
    if (!ctx.isRecord(anneau) || !ctx.hasOnlyKeys(anneau, ['id', 'label', 'parts', 'tourComplet'])) return chemin
    if (anneau.id !== undefined) {
      if (typeof anneau.id !== 'string' || anneau.id.trim() === '' || anneau.id.length > 120) return `${chemin}.id`
      ids.push(anneau.id)
    }
    if (anneau.label !== undefined
      && (typeof anneau.label !== 'string' || anneau.label.trim() === '' || anneau.label.length > 120)) {
      return `${chemin}.label`
    }
    if (!Array.isArray(anneau.parts)) return `${chemin}.parts`
    for (let indexPart = 0; indexPart < anneau.parts.length; indexPart++) {
      const part = anneau.parts[indexPart]
      const cheminPart = `${chemin}.parts[${indexPart}]`
      if (!ctx.isRecord(part) || !ctx.hasOnlyKeys(part, ['cell', 'territory', 'filtre', 'alpha'])) return cheminPart
      if (!ctx.isFigureCell(part.cell)) return `${cheminPart}.cell`
      if (!ctx.isTerritoryBinding(part.territory)) return `${cheminPart}.territory`
      if (part.filtre !== undefined) {
        const err = ctx.validateFiltreSpec(part.filtre, `${cheminPart}.filtre`)
        if (err) return err
      }
      if (part.alpha !== undefined && !ctx.isFigureAlpha(part.alpha)) return `${cheminPart}.alpha`
    }
    const errTour = tourCompletInvalidPath(anneau.tourComplet, `${chemin}.tourComplet`, ctx)
    if (errTour) return errTour
  }
  if (new Set(ids).size !== ids.length) return 'anneau.rings'
  if (typeof value.disposition !== 'string'
    || !(FIGURE_ANNEAU_DISPOSITIONS as readonly string[]).includes(value.disposition)) return 'anneau.disposition'
  if (typeof value.echelle !== 'string'
    || !(FIGURE_ANNEAU_ECHELLES as readonly string[]).includes(value.echelle)) return 'anneau.echelle'
  if (typeof value.tri !== 'string' || !(FIGURE_SORTS as readonly string[]).includes(value.tri)) return 'anneau.tri'
  return null
}

/** Une normalisation typée de la spec Anneau, sans repasser par un dictionnaire non typé. */
function normaliserSpecAnneau(
  spec: CahierFigureSpec,
  contexte: ContexteNormalisationFigure,
): CahierFigureSpec {
  let courant = spec
  if (typeof courant.anneau !== 'object' || courant.anneau === null) return courant
  // Compatibilité #1539 : sans encodage couleur, défaut historique (source cellule).
  const enc = typeof courant.encodings === 'object' && courant.encodings !== null
    ? courant.encodings : null
  if (!enc || enc.colour === undefined) {
    courant = { ...courant, encodings: { ...(enc ?? {}), colour: { kind: 'source', par: 'cellule' } } }
  }
  if (courant.anneau !== undefined && Array.isArray(courant.anneau.rings)) {
    try {
      const brut = courant.anneau
      let normalise = assurerIdsAnneau(brut)
      if (contexte.discovery) normalise = coherencerAnneau(normalise, contexte.discovery)
      if (normalise !== brut) courant = { ...courant, anneau: normalise }
    } catch { /* laisse le validateur refuser la forme invalide */ }
  }
  return courant
}

/** Facette de persistance de l'Anneau (mark arc) : part `anneau`, sans repères d'axes. */
export const persistanceAnneau: DescripteurPersistanceMarque = {
  mark: 'arc',

  validerSpec(value, encodings, ctx) {
    if (value.bars !== undefined) return 'figure.bars'
    if (value.courbe !== undefined) return 'figure.courbe'
    if (value.anneau !== undefined) {
      // La Couleur vit dans encodings.colour (#1539) ; les autres encodages restent interdits.
      if (Object.keys(encodings).some((cle) => cle !== 'colour')) return 'figure.anneau'
      const err = anneauInvalidPath(value.anneau, ctx)
      if (err) return `figure.${err}`
    }
    if (value.reperes !== undefined) {
      if (value.anneau !== undefined) return 'figure.reperes'
      const err = ctx.validateReperesObject(value.reperes, 'figure.reperes')
      if (err) return err
    }
    return null
  },

  normaliserSpec(spec, contexte: ContexteNormalisationFigure = {}) {
    const brut = spec as unknown as CahierFigureSpec
    const normalise = normaliserSpecAnneau(brut, contexte)
    return normalise === brut ? spec : { ...normalise }
  },
}

/**
 * Normalisation typée de la part Anneau via la facette de persistance (#1575) :
 * identifiants stables, encodage Couleur par défaut, tours complets cohérents
 * avec l'unité (100 % seulement sur « % ») et échelle commune cohérente.
 */
export function normaliserPartieAnneau(
  spec: CahierFigureSpec,
  discovery?: readonly FigureDiscoveryResource[],
): CahierFigureSpec {
  return normaliserSpecAnneau(spec, { ...(discovery ? { discovery } : {}) })
}
