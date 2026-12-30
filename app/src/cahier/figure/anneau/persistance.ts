/**
 * Facette de persistance de l'Anneau (#1575, groupes #1581) : la part `anneau`
 * (groupes d'anneaux, parts qui sont exactement les segments partagés, cercle
 * complet, échelle, tri) et sa normalisation à la lecture.
 *
 * Migration à la lecture (#1581) : une spec stockée de la forme #1575
 * (`rings` + `disposition`) devient des groupes — `concentriques` un groupe de
 * tous les anneaux, `côte à côte` un groupe par anneau. Un document Anneau ne
 * porte jamais `bars` ni `courbe`.
 */
import { FIGURE_SORTS } from '../core/tri'
import type { FigureDiscoveryResource } from '../discovery'
import type { ContexteNormalisationFigure, ContexteValidationFigure, DescripteurPersistanceMarque } from '../persistanceMarque'
import { assurerIdsAnneau, coherencerAnneau, nettoyerAnneauxVides } from './brouillon'
import {
  FIGURE_ANNEAU_DISPOSITIONS, FIGURE_ANNEAU_ECHELLES, FIGURE_ANNEAU_ECHELLE_DEFAUT,
  FIGURE_ANNEAU_MAX_CONCENTRIQUES, FIGURE_ANNEAU_TOURS,
  type FigureAnneauGroupe, type FigureAnneauRing, type FigureAnneauSpec,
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

function ringInvalidPath(value: unknown, path: string, ctx: ContexteValidationFigure, ids: string[]): string | null {
  if (!ctx.isRecord(value) || !ctx.hasOnlyKeys(value, ['id', 'label', 'parts', 'tourComplet'])) return path
  if (value.id !== undefined) {
    if (typeof value.id !== 'string' || value.id.trim() === '' || value.id.length > 120) return `${path}.id`
    ids.push(value.id)
  }
  if (value.label !== undefined
    && (typeof value.label !== 'string' || value.label.trim() === '' || value.label.length > 120)) {
    return `${path}.label`
  }
  if (!Array.isArray(value.parts)) return `${path}.parts`
  for (let indexPart = 0; indexPart < value.parts.length; indexPart++) {
    const part = value.parts[indexPart]
    const cheminPart = `${path}.parts[${indexPart}]`
    if (!ctx.isRecord(part) || !ctx.hasOnlyKeys(part, ['cell', 'territory', 'filtre', 'alpha'])) return cheminPart
    if (!ctx.isFigureCell(part.cell)) return `${cheminPart}.cell`
    if (!ctx.isTerritoryBinding(part.territory)) return `${cheminPart}.territory`
    if (part.filtre !== undefined) {
      const err = ctx.validateFiltreExpression(part.filtre, `${cheminPart}.filtre`)
      if (err) return err
    }
    if (part.alpha !== undefined && !ctx.isFigureAlpha(part.alpha)) return `${cheminPart}.alpha`
  }
  const errTour = tourCompletInvalidPath(value.tourComplet, `${path}.tourComplet`, ctx)
  if (errTour) return errTour
  return null
}

function anneauInvalidPathLegacy(value: Record<string, unknown>, ctx: ContexteValidationFigure): string | null {
  if (!ctx.hasOnlyKeys(value, ['rings', 'disposition', 'echelle', 'tri'])) return 'anneau'
  if (!Array.isArray(value.rings)) return 'anneau.rings'
  const ids: string[] = []
  for (let indexAnneau = 0; indexAnneau < value.rings.length; indexAnneau++) {
    const err = ringInvalidPath(value.rings[indexAnneau], `anneau.rings[${indexAnneau}]`, ctx, ids)
    if (err) return err
  }
  if (new Set(ids).size !== ids.length) return 'anneau.rings'
  if (typeof value.disposition !== 'string'
    || !(FIGURE_ANNEAU_DISPOSITIONS as readonly string[]).includes(value.disposition)) return 'anneau.disposition'
  if (typeof value.echelle !== 'string'
    || !(FIGURE_ANNEAU_ECHELLES as readonly string[]).includes(value.echelle)) return 'anneau.echelle'
  if (typeof value.tri !== 'string' || !(FIGURE_SORTS as readonly string[]).includes(value.tri)) return 'anneau.tri'
  return null
}

function anneauInvalidPath(value: unknown, ctx: ContexteValidationFigure): string | null {
  if (!ctx.isRecord(value)) return 'anneau'
  // Forme stockée d'avant #1581 (`rings` + `disposition`) : acceptée puis migrée à la lecture.
  if (!('groupes' in value) && 'rings' in value) return anneauInvalidPathLegacy(value, ctx)
  if (!ctx.hasOnlyKeys(value, ['groupes', 'echelle', 'tri'])) return 'anneau'
  if (!Array.isArray(value.groupes)) return 'anneau.groupes'
  const ids: string[] = []
  for (let indexGroupe = 0; indexGroupe < value.groupes.length; indexGroupe++) {
    const groupe = value.groupes[indexGroupe]
    const chemin = `anneau.groupes[${indexGroupe}]`
    if (!ctx.isRecord(groupe) || !ctx.hasOnlyKeys(groupe, ['id', 'libelle', 'rings'])) return chemin
    if (groupe.id !== undefined) {
      if (typeof groupe.id !== 'string' || groupe.id.trim() === '' || groupe.id.length > 120) return `${chemin}.id`
      ids.push(groupe.id)
    }
    if (groupe.libelle !== undefined
      && (typeof groupe.libelle !== 'string' || groupe.libelle.trim() === '' || groupe.libelle.length > 120)) {
      return `${chemin}.libelle`
    }
    if (!Array.isArray(groupe.rings)) return `${chemin}.rings`
    if (groupe.rings.length > FIGURE_ANNEAU_MAX_CONCENTRIQUES) return `${chemin}.rings`
    for (let indexAnneau = 0; indexAnneau < groupe.rings.length; indexAnneau++) {
      const err = ringInvalidPath(groupe.rings[indexAnneau], `${chemin}.rings[${indexAnneau}]`, ctx, ids)
      if (err) return err
    }
  }
  if (new Set(ids).size !== ids.length) return 'anneau.groupes'
  if (typeof value.echelle !== 'string'
    || !(FIGURE_ANNEAU_ECHELLES as readonly string[]).includes(value.echelle)) return 'anneau.echelle'
  if (typeof value.tri !== 'string' || !(FIGURE_SORTS as readonly string[]).includes(value.tri)) return 'anneau.tri'
  return null
}

/** Découpe une liste en groupes d'au plus 3 anneaux (migration d'une ancienne disposition concentrique). */
function decouperEnGroupes(rings: readonly FigureAnneauRing[]): FigureAnneauGroupe[] {
  if (!rings.length) return []
  if (rings.length <= FIGURE_ANNEAU_MAX_CONCENTRIQUES) return [{ rings: [...rings] }]
  const groupes: FigureAnneauGroupe[] = []
  for (let i = 0; i < rings.length; i += FIGURE_ANNEAU_MAX_CONCENTRIQUES) {
    groupes.push({ rings: rings.slice(i, i + FIGURE_ANNEAU_MAX_CONCENTRIQUES) })
  }
  return groupes
}

/** La migration #1581 : une spec stockée `rings` + `disposition` devient des groupes. */
export function migrerAnneauGroupes(brut: FigureAnneauSpec | Record<string, unknown>): FigureAnneauSpec {
  const value = brut as Record<string, unknown>
  if (Array.isArray(value.groupes)) {
    const groupes = value.groupes as FigureAnneauGroupe[]
    const propre: FigureAnneauSpec = {
      groupes,
      echelle: (value.echelle as FigureAnneauSpec['echelle']) ?? FIGURE_ANNEAU_ECHELLE_DEFAUT,
      tri: (value.tri as FigureAnneauSpec['tri']) ?? 'manuel',
    }
    return value.rings === undefined && value.disposition === undefined ? (brut as FigureAnneauSpec) : propre
  }
  const rings = Array.isArray(value.rings) ? (value.rings as FigureAnneauRing[]) : []
  const disposition = value.disposition
  const groupes: FigureAnneauGroupe[] = disposition === 'cote-a-cote'
    ? rings.map((ring) => ({ rings: [ring] }))
    : decouperEnGroupes(rings)
  return {
    groupes,
    echelle: (value.echelle as FigureAnneauSpec['echelle']) ?? FIGURE_ANNEAU_ECHELLE_DEFAUT,
    tri: (value.tri as FigureAnneauSpec['tri']) ?? 'manuel',
  }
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
  const brut = courant.anneau as unknown as Record<string, unknown>
  if (Array.isArray(brut.groupes) || Array.isArray(brut.rings)) {
    try {
      const migre = migrerAnneauGroupes(brut as unknown as FigureAnneauSpec)
      let normalise = nettoyerAnneauxVides(assurerIdsAnneau(migre))
      if (contexte.discovery) normalise = coherencerAnneau(normalise, contexte.discovery)
      if (normalise !== courant.anneau) courant = { ...courant, anneau: normalise }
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
 * Normalisation typée de la part Anneau via la facette de persistance (#1575,
 * migration des groupes #1581) : identifiants stables, encodage Couleur par
 * défaut, cercles complets cohérents avec l'unité (100 % seulement sur « % »),
 * échelle commune cohérente et groupes/anneaux vides retirés.
 */
export function normaliserPartieAnneau(
  spec: CahierFigureSpec,
  discovery?: readonly FigureDiscoveryResource[],
): CahierFigureSpec {
  return normaliserSpecAnneau(spec, { ...(discovery ? { discovery } : {}) })
}
