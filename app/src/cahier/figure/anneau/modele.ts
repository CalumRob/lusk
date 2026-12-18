/**
 * La composition d'une Figure Anneau (#1575) : des anneaux de parts, chacune
 * lue par l'unique évaluation de segment (`core/segmentEvaluation.ts`) et
 * colorée par la loi unique (`core/couleurComposition.ts`).
 *
 * Ce module possède les règles propres à l'Anneau : tour complet par anneau
 * (somme, 100 %, tout un indicateur, nombre), échelle « chacun le sien » ou
 * « commun », dépassement et absences honnêtes, arrangement (concentriques ou
 * côte à côte) et tri des parts. Aucune valeur n'est inventée : une part sans
 * valeur n'est jamais un zéro et un anneau qui ne peut pas être dessiné le dit.
 */
import { cellKey } from '@/atelier/state'
import { celluleTexte } from '@/atelier/celluleLabels'

import {
  FIGURE_ANNEAU_VIDE_TEXT, FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT, FIGURE_TITRE_VIDE,
  figureAnneauDepassementLabel, figureAnneauLabel, figureAnneauPartSansValeurLabel,
  figureAnneauTotalIndisponibleLabel,
} from '../../content'
import { alphaModele, cleLegendeAlpha, couleurAvecAlpha, dedupliquerEntreesLegende } from '../core/alpha'
import { composerCouleur, couleurChoixSource, type CibleCouleur } from '../core/couleurComposition'
import { indexCohorts, sourcesOfCells, sourcesOfReads } from '../core/cohortes'
import { estChoixSourceCouleur } from '../core/source'
import { compterMembresGenerateur, niveauLecteurBinding } from '../core/generateur'
import { combinerFiltresEt, lecturesFiltre, niveauxMembresFiltre, resolutionSousTitreFiltre, resoudreFiltre, verbaliserFiltre } from '../core/filtre'
import { prefixeCommun } from '../core/noms'
import { segmentDe } from '../core/segment'
import { evaluerSegmentFigure, type ContexteEvaluationSegment } from '../core/segmentEvaluation'
import { trierParValeur } from '../core/tri'
import { unitePremierSegment } from '../core/unite'
import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import type { ComposeFigureInput } from '../core/types'
import type { FigureModel } from '../core/types'
import type { FigureCell, FigureLevel } from '../types'
import type { FigureSegment } from '../core/segment'
import { FIGURE_ALIGNEMENT_DEFAUT } from '../types'
import { assurerIdsAnneau, idAnneau } from './brouillon'
import {
  type FigureAnneauLegendEntry, type FigureAnneauPartModel,
  type FigureAnneauRing, type FigureAnneauRingModel, type FigureAnneauSpec, type FigureAnneauTourComplet,
} from './types'

const nombreFr = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const EPSILON = 1e-9

function formatNombre(valeur: number): string {
  return nombreFr.format(valeur)
}

/** Les cellules d'un Anneau : parts et Cellule d'un tour complet. */
export function cellulesDesAnneaux(spec: FigureAnneauSpec): FigureCell[] {
  const out: FigureCell[] = []
  const seen = new Set<string>()
  const ajouter = (cell: FigureCell): void => {
    const key = `${cell.resource}|${JSON.stringify(cell.coordinates)}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(cell)
  }
  for (const anneau of spec.rings) {
    for (const part of anneau.parts) ajouter(part.cell)
    if (anneau.tourComplet.kind === 'cellule') ajouter(anneau.tourComplet.cell)
  }
  return out
}

/** Les sources servies d'une Figure Anneau, une fois chacune. */
export function sourcesDesAnneaux(spec: import('../types').CahierFigureSpec, cohorts: readonly AdmittedCohort[]): CohortSource[] {
  const byKey = new Map(cohorts.map((cohort) => [cohort.key, cohort]))
  const seen = new Set<string>()
  const sources: CohortSource[] = []
  const ajoute = (liste: CohortSource[]) => {
    for (const source of liste) {
      const key = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      sources.push(source)
    }
  }
  const couleur = spec.encodings.colour
  const couleurCellule = couleur && !('kind' in couleur) ? couleur : null
  for (const anneau of spec.anneau?.rings ?? []) {
    for (const part of anneau.parts) {
      const niveau = niveauLecteurBinding(part.territory, spec.rows.level)
      ajoute(sourcesOfCells([part.cell], niveau, byKey))
      if (couleurCellule) ajoute(sourcesOfCells([couleurCellule], niveau, byKey))
      ajoute(sourcesOfReads([
        ...lecturesFiltre(spec.filtre),
        ...lecturesFiltre(part.filtre),
        ...niveauxMembresFiltre(spec.filtre, niveau).map((niv) => ({ cell: part.cell, level: niv })),
        ...niveauxMembresFiltre(part.filtre, niveau).map((niv) => ({ cell: part.cell, level: niv })),
        ...(couleurCellule ? niveauxMembresFiltre(spec.filtre, niveau).map((niv) => ({ cell: couleurCellule, level: niv })) : []),
        ...(couleurCellule ? niveauxMembresFiltre(part.filtre, niveau).map((niv) => ({ cell: couleurCellule, level: niv })) : []),
      ], byKey))
    }
    if (anneau.tourComplet.kind === 'cellule') {
      const tour = anneau.tourComplet
      const niveau = niveauLecteurBinding(tour.territory, spec.rows.level)
      ajoute(sourcesOfCells([tour.cell], niveau, byKey))
      ajoute(sourcesOfReads([
        ...lecturesFiltre(spec.filtre),
        ...niveauxMembresFiltre(spec.filtre, niveau).map((niv) => ({ cell: tour.cell, level: niv })),
      ], byKey))
    }
  }
  return sources
}

interface PartEvaluee {
  part: FigureSegment
  ringId: string
  ringIndex: number
  writtenIndex: number
  occurrenceKey: string
  sourceKey: string
  sourceIndex: number
  evaluation: ReturnType<typeof evaluerSegmentFigure>
  key: string
  cellLabel: string
  legendKey: string
  label: string
  fill: string
  alpha?: number
  value: number | null
  reason: string | null
  unit: string | null
  missing: boolean
  occupyPart: FigureAnneauPartModel
}

/** Compose une Figure Anneau : anneaux, tours complets, échelle et couleurs. */
export function composeFigureAnneau(input: ComposeFigureInput): FigureModel {
  const { spec, reference, cohorts: admitted, discovery } = input
  const anneauSpec = assurerIdsAnneau(spec.anneau!)
  const cahier = input.cahierTerritory ?? null
  const index = indexCohorts(admitted)
  const parCle = new Map(admitted.map((cohort) => [cohort.key, cohort]))
  const sources: CohortSource[] = []
  const sourcesVues = new Set<string>()
  const contexteFiltre = { reference, cohorts: index, discovery, territoireFocal: cahier }
  const filtreResolu = resoudreFiltre(spec.filtre)
  const erreurFiltreGlobale = filtreResolu.erreur
  const contexteEvaluation: ContexteEvaluationSegment = {
    reference, discovery, index, parCle, cahier,
    filtreFigure: spec.filtre ?? { conditions: {}, expression: '', auto: true },
    filtreResolu, contexteFiltre, sources, sourcesVues,
  }

  // Couleur (#1539) : choix source géré ici, Cellule numérique / référence par la loi unique.
  const sourceCouleur = spec.encodings.colour ?? { kind: 'source' as const, par: 'cellule' as const }
  const choixSource = estChoixSourceCouleur(sourceCouleur) ? sourceCouleur.par : null
  const couleurEstLoi = !choixSource
  const modeCouleurSource = choixSource ?? (couleurEstLoi ? null : 'cellule')
  const ciblesCouleur: CibleCouleur[] = []
  const couleurCellule = new Map<string, number>()
  const couleurTerritoire = new Map<string, number>()

  // Unités des anneaux (une par anneau, lue sur la première part écrite).
  const unitesParAnneau = anneauSpec.rings.map((anneau) => unitePremierSegment(anneau.parts, discovery))
  const unitesAvecParts: Array<string | null> = []
  for (const [indexAnneau, anneau] of anneauSpec.rings.entries()) {
    if (anneau.parts.length) unitesAvecParts.push(unitesParAnneau[indexAnneau] ?? null)
  }
  const unitesPartagees = unitesAvecParts.length > 0
    && unitesAvecParts.every((unite) => unite === unitesAvecParts[0])
  const uniteFigure = unitesPartagees ? unitesAvecParts[0]! : null
  const echelleCommun = anneauSpec.echelle === 'commun' && (unitesAvecParts.length === 0 || unitesPartagees)

  const ringsEvalues: Array<{
    ring: FigureAnneauRing
    id: string
    index: number
    unit: string | null
    parts: PartEvaluee[]
    tourKind: FigureAnneauTourComplet['kind']
    tourCellule?: { value: number | null; reason: string | null; label: string }
    propreTour: number | null
    propreRaison: string | null
    missingParts: PartEvaluee[]
    missingLabels: string[]
    totalConnu: number
    aDesParts: boolean
  }> = []
  const toutesParts: PartEvaluee[] = []

  for (const [ringIndex, ring] of anneauSpec.rings.entries()) {
    const ringId = idAnneau(ring, ringIndex)
    const unit = unitesParAnneau[ringIndex] ?? null
    const parts: PartEvaluee[] = []
    let occurrenceOrdinal = 0
    for (const [writtenIndex, writtenPart] of ring.parts.entries()) {
      const sourceKey = `${ringId}::${writtenIndex}`
      const expanded: Array<{ segment: FigureSegment; suffixe: string }> = []
      if (writtenPart.territory.kind === 'generator') {
        const binding = writtenPart.territory
        const filtreSegment = resoudreFiltre(writtenPart.filtre)
        const arbreEffectif = combinerFiltresEt(filtreResolu.arbre, filtreSegment.arbre)
        if (!filtreResolu.erreur && !filtreSegment.erreur) {
          const compte = compterMembresGenerateur(binding.source, binding.level, arbreEffectif, reference, {
            cahier, cohorts: index, discovery, territoireFocal: cahier,
          })
          for (const membre of compte.retenus) {
            expanded.push({
              segment: {
                cell: writtenPart.cell,
                territory: { kind: 'fixed', type: binding.level, id: membre.territoire },
                ...(writtenPart.filtre ? { filtre: JSON.parse(JSON.stringify(writtenPart.filtre)) } : {}),
                ...(writtenPart.alpha !== undefined ? { alpha: writtenPart.alpha } : {}),
              },
              suffixe: `#${membre.territoire}`,
            })
          }
        }
      } else {
        expanded.push({ segment: writtenPart, suffixe: '' })
      }
      for (const { segment, suffixe } of expanded) {
        const evaluation = evaluerSegmentFigure(segment, contexteEvaluation, { mode: 'barres' })
        const value = evaluation.value
        const missing = value === null
        const alpha = alphaModele(segment.alpha)
        const cellLabel = celluleTexte(evaluation.resource, segment.cell)
        const key = cellKey(segment.cell)
        const occurrenceKey = suffixe ? `${sourceKey}${suffixe}` : sourceKey
        const sourceIndex = occurrenceOrdinal++
        let label: string
        let legendKey: string
        let fill = 'currentColor'
        if (couleurEstLoi) {
          ciblesCouleur.push({
            key: occurrenceKey,
            territory: evaluation.resolu?.territoire ?? null,
            level: evaluation.resolu?.niveau ?? spec.rows.level,
            analyseFiltre: evaluation.analyseFiltreCouleur,
          })
          label = evaluation.nomTerritoire ?? cellLabel
          legendKey = evaluation.resolu?.territoire.territoire ?? key
        } else {
          const par = choixSource ?? 'cellule'
          label = par === 'cellule' ? cellLabel : (evaluation.nomTerritoire ?? cellLabel)
          const source = couleurChoixSource({
            par,
            cell: segment.cell,
            territoireId: evaluation.resolu?.territoire.territoire,
            rangs: par === 'cellule' ? couleurCellule : couleurTerritoire,
            categories: spec.colours?.categories,
            alpha,
          })
          legendKey = source.key
          fill = source.fill
        }
        const partModel: FigureAnneauPartModel = {
          key, occurrenceKey, sourceKey, cellLabel, label, value, reason: evaluation.reason,
          unit: evaluation.uniteCellule, fill, ...(alpha !== undefined ? { alpha } : {}),
          fraction: null, share: null, missing,
          ...(evaluation.passingMembers !== undefined ? { passingMembers: evaluation.passingMembers, memberTotal: evaluation.memberTotal } : {}),
          ...(evaluation.memberLevel !== undefined ? { memberLevel: evaluation.memberLevel } : {}),
          ...(evaluation.membresRetenus !== undefined ? { membresRetenus: evaluation.membresRetenus, membresTotal: evaluation.membresTotal } : {}),
        }
        const evalee: PartEvaluee = {
          part: segment, ringId, ringIndex, writtenIndex, occurrenceKey, sourceKey, sourceIndex,
          evaluation, key, cellLabel, legendKey, label, fill, ...(alpha !== undefined ? { alpha } : {}),
          value, reason: evaluation.reason, unit: evaluation.uniteCellule, missing, occupyPart: partModel,
        }
        parts.push(evalee)
        toutesParts.push(evalee)
      }
    }

    const missingParts = parts.filter((p) => p.missing)
    const missingLabels = missingParts.map((p) => p.cellLabel || p.key)
    const totalConnu = parts.reduce((somme, p) => somme + (p.value ?? 0), 0)
    const propre = resoudreTourPropre(ring.tourComplet, parts, contexteEvaluation)
    ringsEvalues.push({
      ring, id: ringId, index: ringIndex, unit, parts, tourKind: ring.tourComplet.kind,
      tourCellule: propre.tourCellule, propreTour: propre.tour, propreRaison: propre.raison,
      missingParts, missingLabels, totalConnu, aDesParts: parts.length > 0,
    })
  }

  // Couleur variable / référence : la loi unique, évaluée par part à son territoire.
  let colourLegend: FigureModel['colourLegend'] | undefined
  let resultatCouleur: ReturnType<typeof composerCouleur> | undefined
  if (couleurEstLoi) {
    resultatCouleur = composerCouleur({ spec, reference, index, discovery, contexteFiltre, cibles: ciblesCouleur })
    for (const part of toutesParts) {
      const color = resultatCouleur.fillByKey.get(part.occurrenceKey)
      if (color) {
        part.fill = couleurAvecAlpha(color, alphaModele(part.alpha))
        part.occupyPart.fill = part.fill
      }
      const colourKey = resultatCouleur.colourKeyByKey.get(part.occurrenceKey)
      if (colourKey) {
        part.legendKey = colourKey
        const entry = resultatCouleur.legendEntries.find((e) => e.key === colourKey)
        if (entry) {
          part.label = entry.label
          part.occupyPart.label = entry.label
        }
      }
    }
    colourLegend = resultatCouleur.colourLegend
  }

  // Échelle « commun » : tous les anneaux se lisent contre le plus grand tour complet.
  const toursPropres = ringsEvalues.map((r) => r.propreTour).filter((t): t is number => t !== null && Number.isFinite(t) && t > 0)
  const tourCommun = echelleCommun && toursPropres.length ? Math.max(...toursPropres) : null

  const ringsModel: FigureAnneauRingModel[] = []
  for (const r of ringsEvalues) {
    const tourEffectif = echelleCommun
      ? (tourCommun ?? (r.propreTour !== null && Number.isFinite(r.propreTour) && r.propreTour > 0 ? r.propreTour : null))
      : (r.propreTour !== null && Number.isFinite(r.propreTour) && r.propreTour > 0 ? r.propreTour : null)
    const besoinSomme = r.tourKind === 'somme'
    let reason: string | null = null
    if (!r.aDesParts) {
      reason = null
    } else if (r.missingParts.length && besoinSomme) {
      const premiere = r.missingParts[0]!
      reason = figureAnneauPartSansValeurLabel(premiere.cellLabel || premiere.key, premiere.reason)
    } else if (r.tourKind === 'cellule' && r.tourCellule && r.tourCellule.value === null) {
      reason = figureAnneauTotalIndisponibleLabel(r.tourCellule.label, r.tourCellule.reason)
    } else if (r.propreRaison) {
      reason = r.propreRaison
    } else if (tourEffectif !== null && r.totalConnu > tourEffectif + EPSILON) {
      reason = figureAnneauDepassementLabel(formatNombre(r.totalConnu), formatNombre(tourEffectif))
    }
    const drawn = r.aDesParts && reason === null && tourEffectif !== null
    if (drawn && tourEffectif && tourEffectif > 0) {
      for (const part of r.parts) {
        if (part.value !== null) {
          const fraction = part.value / tourEffectif
          part.occupyPart.fraction = fraction
          part.occupyPart.share = fraction * 100
        } else {
          part.occupyPart.fraction = null
          part.occupyPart.share = null
        }
      }
    } else {
      for (const part of r.parts) {
        part.occupyPart.fraction = null
        part.occupyPart.share = null
      }
    }
    const partsTriees = trierParValeur(
      r.parts.map((p) => ({ element: p, cle: p.value, sourceIndex: p.sourceIndex })),
      anneauSpec.tri,
    ).map((p) => p.occupyPart)
    const covered = partsTriees.reduce((somme, part) => somme + (part.fraction ?? 0), 0)
    const remainder = drawn ? Math.max(0, 1 - covered) : 0
    const territoireUnique = (() => {
      const noms = [...new Set(r.parts.map((p) => p.evaluation.nomTerritoire).filter((n): n is string => Boolean(n)))]
      return noms.length === 1 ? noms[0]! : null
    })()
    const label = r.ring.label?.trim() || territoireUnique || figureAnneauLabel(r.index + 1)
    const ringModel: FigureAnneauRingModel = {
      id: r.id,
      label,
      unit: r.unit,
      parts: partsTriees,
      tourComplet: tourEffectif,
      total: r.parts.length ? r.totalConnu : null,
      drawn,
      reason,
      missing: !drawn,
      remainder,
      remainderInclutAbsence: Boolean(r.missingParts.length && r.tourKind !== 'somme'),
      missingPartLabels: r.missingLabels,
    }
    ringsModel.push(ringModel)
  }

  // Légende des parts : même règle que Barres (source ou référence), jamais pour une échelle numérique.
  let legend: FigureAnneauLegendEntry[] = []
  if (!couleurEstLoi) {
    const parCleLegende = new Map<string, FigureAnneauLegendEntry>()
    for (const ring of ringsEvalues) {
      for (const part of trierParValeur(
        ring.parts.map((p) => ({ element: p, cle: p.value, sourceIndex: p.sourceIndex })),
        anneauSpec.tri,
      )) {
        const cle = cleLegendeAlpha(part.legendKey, part.alpha)
        const existante = parCleLegende.get(cle)
        if (!existante) {
          const entree: FigureAnneauLegendEntry = {
            key: cle,
            categoryKey: part.legendKey,
            ...(part.alpha !== undefined ? { alpha: part.alpha } : {}),
            label: part.label,
            color: part.fill,
            missing: part.missing,
          }
          parCleLegende.set(cle, entree)
          legend.push(entree)
        } else if (part.missing) {
          existante.missing = true
        }
      }
    }
  } else if (!colourLegend && resultatCouleur) {
    // Référence : entrées dans l'ordre du registre, l'alpha d'une part porté par sa légende.
    for (const e of resultatCouleur.legendEntries) {
      const byAlpha = new Map<string, { color: string; alpha?: number; missing: boolean }>()
      const order: string[] = []
      for (const ring of ringsEvalues) {
        for (const part of trierParValeur(
          ring.parts.map((p) => ({ element: p, cle: p.value, sourceIndex: p.sourceIndex })),
          anneauSpec.tri,
        )) {
          if (part.legendKey !== e.key) continue
          const cle = cleLegendeAlpha(e.key, part.alpha)
          const current = byAlpha.get(cle)
          if (!current) {
            byAlpha.set(cle, {
              color: couleurAvecAlpha(e.color ?? 'currentColor', alphaModele(part.alpha)),
              ...(part.alpha !== undefined ? { alpha: part.alpha } : {}),
              missing: part.missing,
            })
            order.push(cle)
          } else if (part.missing) {
            current.missing = true
          }
        }
      }
      for (const cle of order) {
        const v = byAlpha.get(cle)!
        legend.push({
          key: cle,
          categoryKey: e.key,
          ...(v.alpha !== undefined ? { alpha: v.alpha } : {}),
          label: e.label,
          color: v.color,
          missing: v.missing,
        })
      }
    }
  }
  legend = dedupliquerEntreesLegende(legend)

  const partsToutes = ringsEvalues.flatMap((r) => r.parts)
  const toutesIndisponibles = partsToutes.length > 0 && partsToutes.every((p) => p.missing)
  const titre = prefixeCommun(partsToutes.map((p) => p.cellLabel)) || partsToutes[0]?.cellLabel || FIGURE_TITRE_VIDE
  const sousTitre = resolutionSousTitreFiltre(
    spec,
    { discovery, reference },
    new Map(partsToutes.map((p) => [p.sourceKey, p.occupyPart.label])),
  )
  const nonTracees = ringsModel
    .filter((ring) => !ring.drawn && (ring.parts.length > 0 || ring.reason))
    .map((ring) => ({
      territory: { id: '', type: spec.rows.level, nom: ring.label },
      reasons: ring.reason ? [ring.reason] : [],
    }))
  let verbalisationFiltre = verbaliserFiltre(spec.filtre, { discovery, reference })
  if (!verbalisationFiltre) {
    for (const ring of anneauSpec.rings) {
      for (const part of ring.parts) {
        const texte = verbaliserFiltre(part.filtre, { discovery, reference })
        if (texte) { verbalisationFiltre = texte; break }
      }
      if (verbalisationFiltre) break
    }
  }
  let membresRetenusTotal = 0
  let membresCandidatsTotal = 0
  let memberLevel: FigureLevel | null | undefined
  for (const part of partsToutes) {
    const evaluation = part.evaluation
    if (evaluation.effetMembres) {
      membresCandidatsTotal += evaluation.effetMembres.candidats
      membresRetenusTotal += evaluation.effetMembres.passants
      if (evaluation.memberLevel && memberLevel === undefined) memberLevel = evaluation.memberLevel
      else if (memberLevel !== undefined && memberLevel !== evaluation.memberLevel) memberLevel = null
    }
  }
  const emptyText = erreurFiltreGlobale
    ? erreurFiltreGlobale.message
    : (ringsModel.every((r) => r.parts.length === 0)
      ? FIGURE_ANNEAU_VIDE_TEXT
      : (toutesIndisponibles ? FIGURE_DONNEES_INDISPONIBLES_TERRITOIRE_TEXT : null))

  return {
    mark: spec.mark,
    level: spec.rows.level,
    title: spec.texts.title || titre,
    titleGenerated: !spec.texts.title,
    titleVisible: spec.display.title,
    subtitle: sousTitre.texte,
    subtitleVisible: sousTitre.visible,
    filterInfo: {
      verbalisation: verbalisationFiltre ?? null,
      retenues: membresRetenusTotal,
      total: membresCandidatsTotal,
      erreur: erreurFiltreGlobale?.message ?? null,
      ...(memberLevel !== undefined ? { memberLevel } : {}),
    },
    titleAlign: spec.alignments?.title ?? FIGURE_ALIGNEMENT_DEFAUT,
    subtitleAlign: spec.alignments?.subtitle ?? FIGURE_ALIGNEMENT_DEFAUT,
    axes: {},
    points: [],
    nonTracees: { count: nonTracees.length, rows: nonTracees },
    legend: {
      visible: spec.display.legend,
      entries: colourLegend
        ? colourLegend.bands.map((band) => ({ key: band.key, label: band.label, marker: 'dot' as const, color: band.color }))
        : legend.map((e) => ({ key: e.key, label: e.missing ? `${e.label} (non disponible)` : e.label, marker: 'square' as const, color: e.color, ...(e.alpha !== undefined ? { alpha: e.alpha } : {}) })),
    },
    ...(colourLegend ? { colourLegend } : {}),
    sources: { visible: spec.display.sources, entries: sources },
    emptyText,
    anneau: {
      disposition: anneauSpec.disposition,
      echelle: anneauSpec.echelle,
      tri: anneauSpec.tri,
      unit: uniteFigure,
      colourSource: modeCouleurSource,
      rings: ringsModel,
      legend,
      tourCommun,
      emptyText,
      toutesIndisponibles,
    },
  }
}

/** Le tour complet propre d'un anneau (avant échelle commune). */
function resoudreTourPropre(
  tour: FigureAnneauTourComplet,
  parts: readonly PartEvaluee[],
  evaluationCtx: ContexteEvaluationSegment,
): { tour: number | null; raison: string | null; tourCellule?: { value: number | null; reason: string | null; label: string } } {
  if (tour.kind === 'somme') {
    if (parts.some((p) => p.missing)) return { tour: null, raison: null }
    return { tour: parts.reduce((somme, p) => somme + (p.value ?? 0), 0), raison: null }
  }
  if (tour.kind === 'pour-cent') {
    return { tour: 100, raison: null }
  }
  if (tour.kind === 'nombre') {
    return { tour: Number.isFinite(tour.valeur) && tour.valeur > 0 ? tour.valeur : null, raison: null }
  }
  // Tout un indicateur : la Cellule lue à son propre rattachement, par la même évaluation de segment.
  const segmentTour = { ...segmentDe(tour.cell), territory: tour.territory }
  const evaluation = evaluerSegmentFigure(segmentTour, evaluationCtx, { mode: 'barres' })
  const label = celluleTexte(evaluation.resource, tour.cell) || tour.cell.resource
  const tourCellule = { value: evaluation.value, reason: evaluation.reason, label }
  return {
    tour: evaluation.value,
    raison: null,
    tourCellule,
  }
}

/** Le nombre de parts écrites d'un Anneau. */
export function nombrePartsAnneau(spec: FigureAnneauSpec): number {
  return spec.rings.reduce((somme, anneau) => somme + anneau.parts.length, 0)
}

export type { FigureAnneauRing, FigureAnneauSpec, FigureAnneauTourComplet }
