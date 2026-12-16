/**
 * L'onglet Territoire(s) des Barres et des Courbes (#1488) : logique pure de
 * sélection, d'éligibilité, de comptage de l'aperçu et d'écritures collectives.
 *
 * Un segment de Barres se désigne par (barId, segmentIndex) ; une série de
 * Courbe par son id stable. Les écritures passent par les ops du brouillon
 * existantes — aucune seconde implémentation des règles.
 */

import type { Territoire } from '@/payload/types'
import { TYPES_TERRITOIRE } from '@/payload/types'

import { celluleTexte, resourceForCell } from '@/atelier/celluleLabels'
import {
  FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT,
} from '../../content'
import type { FigureDiscoveryResource } from '../discovery'
import { definirAlphaSegment, definirTerritoire, developperSegment, replierSegment } from '../barres/brouillon'
import type {
  FigureBarPlacement, FigureBarsModel, FigureBarsSpec, FigureTerritoryBinding, FigureTerritorySource,
} from '../barres/types'
import {
  FIGURE_BAR_PLACEMENT_DEFAUT, cleCibleSegment, idBarre, sousBarres,
} from '../barres/types'
export { cleCibleSegment, parserCibleSegment } from '../barres/types'
import { definirAlphaSerie, definirTerritoireSerie, developperSerie, replierSerie } from '../courbe/brouillon'
import type { FigureCourbeModel, FigureCourbeSpec } from '../courbe/types'
import { idSerie } from '../courbe/types'
import type { FigureLevel } from '../types'
import type { CohortIndexMap } from './cohortes'
import type { FiltreExpression, FiltreSpecData } from './filtre'
import { combinerFiltresEt, rangNiveau, resoudreFiltre } from './filtre'
import { compositionMarqueOuNuage, markPourModeFiltre } from './registreCompositions'
import {
  compterMembresGenerateur, copierSource, idParentModele, resoudreTerritoire, sourceDeBinding,
} from './generateur'

/* --------------------------------------------------- éligibilité et niveaux */

/**
 * Le rattachement résout-il au-dessus de la commune ? Un fixe EPCI,
 * département ou région, ou un Cahier dont le territoire du Cahier est
 * au-dessus de la commune. Jamais un fixe commune ni un Cahier commune.
 */
export function sourceResolueAuDessusCommune(
  binding: FigureTerritoryBinding,
  cahier: Territoire | null,
  reference: readonly Territoire[],
): boolean {
  const resolu = resoudreTerritoire(sourceDeBinding(binding), cahier, reference)
  return Boolean(resolu && rangNiveau(resolu.niveau) > rangNiveau('commune'))
}

/** Le nom lisible du territoire source d'un rattachement, ou null s'il ne résout pas. */
export function nomTerritoireSource(
  source: FigureTerritorySource,
  cahier: Territoire | null,
  reference: readonly Territoire[],
): string | null {
  const resolu = resoudreTerritoire(source, cahier, reference)
  return resolu?.territoire.nom ?? null
}

/**
 * Les niveaux strictement sous le territoire source, du plus proche au plus
 * lointain : l'immédiat enfant du source est le premier (présélection).
 */
export function niveauxSousSource(
  binding: FigureTerritoryBinding,
  cahier: Territoire | null,
  reference: readonly Territoire[],
): FigureLevel[] {
  const resolu = resoudreTerritoire(sourceDeBinding(binding), cahier, reference)
  if (!resolu) return []
  const rangSource = rangNiveau(resolu.niveau)
  return TYPES_TERRITOIRE
    .filter((niveau) => rangNiveau(niveau) < rangSource)
    .slice()
    .sort((a, b) => rangNiveau(b) - rangNiveau(a))
}

/**
 * Le niveau actuel commun des cibles quand toutes sont des générateurs du
 * même niveau (redévelopper un générateur le présélectionne) ; sinon null.
 */
export function niveauCourantGenerateurs(cibles: readonly CibleTerritoire[]): FigureLevel | null {
  if (!cibles.length) return null
  const niveaux = new Set<FigureLevel>()
  for (const cible of cibles) {
    if (cible.binding.kind !== 'generator') return null
    niveaux.add(cible.binding.level)
  }
  return niveaux.size === 1 ? [...niveaux][0]! : null
}

/**
 * Le placement actuel commun des cibles génératrices de Barres ; sinon null.
 * Un générateur sans placement explicite vit dans son créneau (défaut).
 */
export function placementCourantGenerateurs(cibles: readonly CibleTerritoire[]): FigureBarPlacement | null {
  if (!cibles.length) return null
  const placements = new Set<FigureBarPlacement>()
  for (const cible of cibles) {
    if (cible.binding.kind !== 'generator') return null
    placements.add(cible.placement ?? FIGURE_BAR_PLACEMENT_DEFAUT)
  }
  return placements.size === 1 ? [...placements][0]! : null
}

/* --------------------------------------------------- sélection des unités */

export interface CibleSegment {
  barId: string
  segmentIndex: number
  key: string
}

export interface CibleTerritoire {
  key: string
  label: string
  binding: FigureTerritoryBinding
  /** Placement d'un segment générateur de Barres (jamais porté par une série). */
  placement?: FigureBarPlacement
  /** Alpha stocké de l'unité (#1489) : absent = 100 (pleine couleur). */
  alpha?: number
}

export interface CibleSegmentAffichee extends CibleTerritoire, CibleSegment {}

/** Les segments écrits des Barres, dans l'ordre d'écriture. */
export function listerCiblesSegments(
  spec: FigureBarsSpec,
  discovery: readonly FigureDiscoveryResource[],
): CibleSegmentAffichee[] {
  const out: CibleSegmentAffichee[] = []
  for (const sous of sousBarres(spec)) {
    const barId = idBarre(sous.barre, sous.indexPlat)
    sous.barre.segments.forEach((segment, segmentIndex) => {
      const resource = resourceForCell(discovery, segment.cell.resource)
      out.push({
        barId,
        segmentIndex,
        key: cleCibleSegment(barId, segmentIndex),
        label: celluleTexte(resource, segment.cell),
        binding: segment.territory,
        ...(segment.placement ? { placement: segment.placement } : {}),
        ...(segment.alpha !== undefined ? { alpha: segment.alpha } : {}),
      })
    })
  }
  return out
}

/** Les séries écrites d'une Courbe, dans l'ordre d'écriture. */
export function listerCiblesSeries(
  spec: FigureCourbeSpec,
  discovery: readonly FigureDiscoveryResource[],
  modele?: FigureCourbeModel | null,
): CibleTerritoire[] {
  return spec.series.map((serie, index) => {
    const key = idSerie(serie, index)
    const nomModele = modele?.series.find((candidate) => candidate.id === key)?.name
    const resource = resourceForCell(discovery, serie.cell.resource)
    return {
      key,
      label: nomModele ?? celluleTexte(resource, serie.cell),
      binding: serie.territory,
      ...(serie.alpha !== undefined ? { alpha: serie.alpha } : {}),
    }
  })
}

/**
 * La cible écrite désignée par un clic sur le dessin des Barres : un membre
 * généré (#1487) désigne le segment générateur de sa sous-barre parente ;
 * un segment ordinaire garde son rang parmi les segments non générateurs.
 */
export function cibleModeleDepuisSegment(
  spec: FigureBarsSpec,
  modele: FigureBarsModel | null | undefined,
  modelBarId: string,
  modelSegmentIndex: number,
): CibleSegment | null {
  const parentId = idParentModele(modele?.bars, modelBarId)
  const sous = sousBarres(spec).find((entree) => idBarre(entree.barre, entree.indexPlat) === parentId)
  if (!sous) return null
  if (parentId !== modelBarId) {
    const segmentIndex = sous.barre.segments.findIndex((segment) => segment.territory.kind === 'generator')
    if (segmentIndex < 0) return null
    return { barId: parentId, segmentIndex, key: cleCibleSegment(parentId, segmentIndex) }
  }
  const ordinaires = sous.barre.segments
    .map((segment, segmentIndex) => ({ segment, segmentIndex }))
    .filter(({ segment }) => segment.territory.kind !== 'generator')
  const cible = ordinaires[modelSegmentIndex]
  if (!cible) return null
  return { barId: parentId, segmentIndex: cible.segmentIndex, key: cleCibleSegment(parentId, cible.segmentIndex) }
}

/** Les clés de segments du modèle à surligner pour les cibles écrites choisies. */
export function selectionModeleDepuisSegments(
  spec: FigureBarsSpec,
  modele: FigureBarsModel | null | undefined,
  cibles: readonly CibleSegment[],
): string[] {
  if (!modele) return []
  const selection: string[] = []
  const ajoute = (cle: string): void => { if (!selection.includes(cle)) selection.push(cle) }
  const plats = sousBarres(spec)
  for (const cible of cibles) {
    const sous = plats.find((entree) => idBarre(entree.barre, entree.indexPlat) === cible.barId)
    const segment = sous?.barre.segments[cible.segmentIndex]
    if (!sous || !segment) continue
    if (segment.territory.kind === 'generator') {
      for (const barre of modele.bars) {
        if (barre.generatedBy !== cible.barId) continue
        barre.segments.forEach((_, index) => ajoute(cleCibleSegment(barre.id ?? barre.key, index)))
      }
      continue
    }
    const ordinaires = sous.barre.segments
      .map((candidate, segmentIndex) => ({ candidate, segmentIndex }))
      .filter(({ candidate }) => candidate.territory.kind !== 'generator')
    const rang = ordinaires.findIndex(({ segmentIndex }) => segmentIndex === cible.segmentIndex)
    if (rang < 0) continue
    const barre = modele.bars.find((candidate) => candidate.id === cible.barId)
    if (barre && rang < barre.segments.length) ajoute(cleCibleSegment(barre.id ?? barre.key, rang))
  }
  return selection
}

/** La série écrite désignée par un clic sur le dessin d'une Courbe. */
export function cibleSerieDepuisModele(
  modele: FigureCourbeModel | null | undefined,
  modelSerieId: string,
): string | null {
  if (!modele?.series.some((candidate) => candidate.id === modelSerieId)) return null
  return idParentModele(modele.series, modelSerieId)
}

/** Les ids de séries du modèle à surligner pour les séries écrites choisies. */
export function selectionModeleDepuisSeries(
  spec: FigureCourbeSpec,
  modele: FigureCourbeModel | null | undefined,
  serieIds: readonly string[],
): string[] {
  if (!modele) return []
  const selection: string[] = []
  const ajoute = (id: string): void => { if (!selection.includes(id)) selection.push(id) }
  for (const id of serieIds) {
    const serie = spec.series.find((candidate, index) => idSerie(candidate, index) === id)
    if (!serie) continue
    if (serie.territory.kind === 'generator') {
      for (const modeleSerie of modele.series) {
        if (modeleSerie.generatedBy === id) ajoute(modeleSerie.id)
      }
    } else if (modele.series.some((modeleSerie) => modeleSerie.id === id)) {
      ajoute(id)
    }
  }
  return selection
}

/* --------------------------------------------------- écritures collectives */

function copieBinding(binding: FigureTerritoryBinding): FigureTerritoryBinding {
  return binding.kind === 'generator'
    ? { kind: 'generator', source: copierSource(binding.source), level: binding.level }
    : copierSource(binding)
}

/** Assigne le même rattachement à chaque segment choisi, en une seule écriture. */
export function assignerTerritoireSegments(
  spec: FigureBarsSpec,
  cibles: readonly CibleSegment[],
  binding: FigureTerritoryBinding,
): FigureBarsSpec {
  let next = spec
  for (const cible of cibles) {
    next = definirTerritoire(next, cible.barId, cible.segmentIndex, copieBinding(binding))
  }
  return next
}

export interface OptionsDevelopperSegments {
  level: FigureLevel
  placement?: FigureBarPlacement
}

/** Assigne le même alpha (%) à chaque segment choisi, en une seule écriture (#1489). */
export function assignerAlphaSegments(
  spec: FigureBarsSpec,
  cibles: readonly CibleSegment[],
  alpha: number,
): FigureBarsSpec {
  let next = spec
  for (const cible of cibles) {
    next = definirAlphaSegment(next, cible.barId, cible.segmentIndex, alpha)
  }
  return next
}

/** Développe chaque segment choisi avec le même niveau explicite et placement. */
export function developperSegments(
  spec: FigureBarsSpec,
  cibles: readonly CibleSegment[],
  options: OptionsDevelopperSegments,
): FigureBarsSpec {
  let next = spec
  for (const cible of cibles) {
    next = developperSegment(next, cible.barId, cible.segmentIndex, {
      level: options.level,
      ...(options.placement ? { placement: options.placement } : {}),
    })
  }
  return next
}

/** Replie chaque segment générateur choisi sur son rattachement source unique. */
export function replierSegments(
  spec: FigureBarsSpec,
  cibles: readonly CibleSegment[],
): FigureBarsSpec {
  let next = spec
  for (const cible of cibles) {
    next = replierSegment(next, cible.barId, cible.segmentIndex)
  }
  return next
}

/** Assigne le même rattachement à chaque série choisie, en une seule écriture. */
export function assignerTerritoireSeries(
  spec: FigureCourbeSpec,
  serieIds: readonly string[],
  binding: FigureTerritoryBinding,
): FigureCourbeSpec {
  let next = spec
  for (const id of serieIds) {
    next = definirTerritoireSerie(next, id, copieBinding(binding))
  }
  return next
}

/** Assigne le même alpha (%) à chaque série choisie, en une seule écriture (#1489). */
export function assignerAlphaSeries(
  spec: FigureCourbeSpec,
  serieIds: readonly string[],
  alpha: number,
): FigureCourbeSpec {
  let next = spec
  for (const id of serieIds) {
    next = definirAlphaSerie(next, id, alpha)
  }
  return next
}

/** Développe chaque série choisie avec le même niveau explicite. */
export function developperSeries(
  spec: FigureCourbeSpec,
  serieIds: readonly string[],
  options: { level: FigureLevel },
): FigureCourbeSpec {
  let next = spec
  for (const id of serieIds) {
    next = developperSerie(next, id, { level: options.level })
  }
  return next
}

/** Replie chaque série génératrice choisie sur son rattachement source unique. */
export function replierSeries(
  spec: FigureCourbeSpec,
  serieIds: readonly string[],
): FigureCourbeSpec {
  let next = spec
  for (const id of serieIds) {
    next = replierSerie(next, id)
  }
  return next
}

/* --------------------------------------------------- filtre effectif et comptes */

export interface FiltreEffectif {
  arbre: FiltreExpression | null
  erreur: string | null
}

/** Le filtre effectif : figure seule (Courbe), ou figure ET filtre du segment (Barres, #1488). */
export function filtreEffectif(
  filtreFigure: FiltreSpecData | null | undefined,
  filtreSegment?: FiltreSpecData | null,
): FiltreEffectif {
  const figure = resoudreFiltre(filtreFigure)
  const segment = filtreSegment ? resoudreFiltre(filtreSegment) : { arbre: null, erreur: null }
  return {
    arbre: combinerFiltresEt(figure.arbre, segment.arbre),
    erreur: figure.erreur?.message ?? segment.erreur?.message ?? null,
  }
}

export interface GroupeDialogue {
  key: string
  source: FigureTerritorySource
  /** Segment propriétaire du filtre effectif (Barres, clé `barId::rang`), ou null pour la figure (Courbe). */
  segmentKey: string | null
  filtre: FiltreEffectif
}

/**
 * Regroupe les cibles du dialogue Développer par (source, filtre du SEGMENT)
 * pour les Barres (#1488), ou (source, figure) pour la Courbe. Deux segments de
 * même source et même filtre effectif comptent une seule fois ; deux filtres
 * distincts gardent chacun leur compte, jamais un cumul.
 */
export function grouperCiblesDialogue(
  cibles: readonly CibleTerritoire[],
  mode: 'barres' | 'courbe',
  filtreFigure: FiltreSpecData | null | undefined,
  filtresSegments: Readonly<Record<string, FiltreSpecData>>,
): GroupeDialogue[] {
  const groupes: GroupeDialogue[] = []
  const vus = new Set<string>()
  for (const cible of cibles) {
    const source = sourceDeBinding(cible.binding)
    const segmentKey = compositionMarqueOuNuage(markPourModeFiltre(mode)).cleFiltreSegmentDialogue(cible.key)
    const filtreSegment = segmentKey ? filtresSegments[segmentKey] ?? null : null
    const cle = `${JSON.stringify(source)}|${JSON.stringify(filtreSegment)}`
    if (vus.has(cle)) continue
    vus.add(cle)
    groupes.push({
      key: cle,
      source,
      segmentKey,
      filtre: filtreEffectif(filtreFigure, filtreSegment),
    })
  }
  return groupes
}

export interface ComptesNiveauGenerateur {
  retenus: number
  eligibles: number
  motif: string | null
}

/** Retenus / éligibles au niveau choisi pour une source, après le filtre effectif. */
export function compterNiveauGenerateur(
  source: FigureTerritorySource,
  niveau: FigureLevel,
  filtre: FiltreEffectif,
  reference: readonly Territoire[],
  options: {
    cahier: Territoire | null
    cohorts?: CohortIndexMap
    discovery?: readonly FigureDiscoveryResource[]
  },
): ComptesNiveauGenerateur {
  const membres = compterMembresGenerateur(source, niveau, filtre.arbre, reference, {
    cahier: options.cahier,
    cohorts: options.cohorts,
    discovery: options.discovery,
    territoireFocal: options.cahier,
  })
  const eligibles = membres.eligibles.length
  if (filtre.erreur) return { retenus: 0, eligibles, motif: filtre.erreur }
  const retenus = membres.retenus.length
  return {
    retenus,
    eligibles,
    motif: retenus === 0 ? FIGURE_TERRITOIRE_AUCUN_RETENU_TEXT : null,
  }
}
