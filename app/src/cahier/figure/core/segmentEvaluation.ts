/**
 * L'évaluation d'un segment de Figure, partagée par les Barres et l'Anneau
 * (#1575) : une Cellule se lit au territoire de son rattachement, à son niveau
 * ; le filtre de figure et celui du segment se cumulent par le même moteur,
 * un agrégat appelé à se recalculer sur ses passants se recalcule, et une
 * valeur absente reste absente avec sa raison — jamais un zéro inventé.
 *
 * Aucune marque n'a sa seconde lecture de segment : Barres et Anneau appellent
 * ce module et ne gardent que leur mise en forme propre.
 */
import { cellKey } from '@/atelier/state'
import { celluleUnit, resourceForCell } from '@/atelier/celluleLabels'
import type { AdmittedCohort, CohortSource } from '@/atelier/types'
import type { Territoire } from '@/payload/types'

import type { FigureDiscoveryResource } from '../discovery'
import type { FigureLevel } from '../types'
import { FIGURE_REASON_FILTRE_AUCUN_MEMBRE, FIGURE_REASON_MISSING_ROW } from '../../content'
import type { CohortIndexMap } from './cohortes'
import { resolveCohortValue } from './cohortes'
import {
  analyserFiltrePourCible, combinerFiltresEt, recalculerValeurSurPassants, resoudreFiltre,
  type AnalyseFiltreCible, type ContexteFiltre, type FiltreSpecData,
} from './filtre'
import { niveauLecteurBinding, resoudreTerritoire } from './generateur'
import type { FigureSegment } from './segment'

export interface ContexteEvaluationSegment {
  reference: readonly Territoire[]
  discovery: readonly FigureDiscoveryResource[]
  index: CohortIndexMap
  parCle: ReadonlyMap<string, AdmittedCohort>
  cahier: Territoire | null
  filtreFigure: FiltreSpecData
  /** Le filtre de figure déjà résolu (calculé une seule fois par composition). */
  filtreResolu?: ReturnType<typeof resoudreFiltre>
  contexteFiltre: ContexteFiltre
  sources: CohortSource[]
  sourcesVues: Set<string>
}

export interface CompteGenereSegment {
  readonly retenus: number
  readonly total: number
  readonly level: FigureLevel
}

export interface ResultatEvaluationSegment {
  readonly resolu: ReturnType<typeof resoudreTerritoire>
  readonly resource: FigureDiscoveryResource | undefined
  readonly uniteCellule: string | null
  readonly value: number | null
  readonly reason: string | null
  readonly nomTerritoire: string | null
  readonly analyseFiltreCouleur: AnalyseFiltreCible | null
  readonly passingMembers?: number
  readonly memberTotal?: number
  readonly memberLevel?: FigureLevel
  readonly membresRetenus?: number
  readonly membresTotal?: number
  /** Compte d'un filtre « membres » effectivement analysé (pour les totaux de la figure). */
  readonly effetMembres: { readonly candidats: number; readonly passants: number } | null
}

/** Les sources servies d'une cohorte lue, ajoutées une seule fois par clé. */
function ajouterSourcesLecture(
  cohort: AdmittedCohort | undefined,
  sources: CohortSource[],
  sourcesVues: Set<string>,
): void {
  if (!cohort || cohort.availability.status !== 'available') return
  for (const ligne of cohort.values) {
    for (const source of ligne.sources) {
      const key = `${source.sourceId}|${source.vintageId ?? ''}|${source.version ?? ''}`
      if (sourcesVues.has(key)) continue
      sourcesVues.add(key)
      sources.push(source)
    }
  }
}

/**
 * Lit un segment : rattachement résolu, valeur ou raison, comptes de filtre et
 * l'analyse de filtre pour la Couleur. `mode` reste la loi de lecture des
 * marques (`barres` pour les Barres et l'Anneau, `courbe` pour la Courbe).
 */
export function evaluerSegmentFigure(
  segment: FigureSegment,
  ctx: ContexteEvaluationSegment,
  options: { mode?: 'barres' | 'courbe'; compteGenere?: CompteGenereSegment } = {},
): ResultatEvaluationSegment {
  const mode = options.mode ?? 'barres'
  const resource = resourceForCell(ctx.discovery, segment.cell.resource)
  const uniteCellule = celluleUnit(resource, segment.cell)
  const resolu = resoudreTerritoire(segment.territory, ctx.cahier, ctx.reference)
  let value: number | null = null
  let reason: string | null = null
  let passingMembers: number | undefined
  let memberTotal: number | undefined
  let memberLevel: FigureLevel | undefined = options.compteGenere?.level
  let membresRetenus: number | undefined = options.compteGenere?.retenus
  let membresTotal: number | undefined = options.compteGenere?.total
  let analyseFiltreCouleur: AnalyseFiltreCible | null = null
  let effetMembres: { candidats: number; passants: number } | null = null
  let nomTerritoire: string | null = null

  if (!resolu) {
    reason = FIGURE_REASON_MISSING_ROW
  } else {
    const { territoire } = resolu
    const nomReel = territoire.nom !== territoire.territoire
      ? territoire.nom
      : ctx.reference.find((candidat) => candidat.territoire === territoire.territoire)?.nom ?? territoire.nom
    nomTerritoire = nomReel
    // Cumul : filtre de figure ET filtre de CE segment, un seul arbre évalué
    // par le moteur existant ; libre/vide d'un côté = l'autre seul.
    const filtreFigureResolu = ctx.filtreResolu ?? resoudreFiltre(ctx.filtreFigure)
    const filtreSegmentResolu = resoudreFiltre(segment.filtre)
    const erreurEffective = filtreFigureResolu.erreur ?? filtreSegmentResolu.erreur
    const arbreEffectif = combinerFiltresEt(filtreFigureResolu.arbre, filtreSegmentResolu.arbre)
    const analyseFiltre = analyserFiltrePourCible(arbreEffectif, territoire, mode, ctx.contexteFiltre)
    analyseFiltreCouleur = analyseFiltre
    if (erreurEffective) {
      passingMembers = 0
      memberTotal = 0
      membresRetenus = 0
      membresTotal = 0
      reason = erreurEffective.message
    } else if (analyseFiltre.effet === 'membres') {
      effetMembres = { candidats: analyseFiltre.candidats.length, passants: analyseFiltre.passants.length }
      memberTotal = analyseFiltre.candidats.length
      membresRetenus = analyseFiltre.passants.length
      membresTotal = analyseFiltre.candidats.length
      memberLevel = analyseFiltre.niveauCandidats ?? undefined
      if (analyseFiltre.passants.length === 0) {
        passingMembers = 0
        reason = FIGURE_REASON_FILTRE_AUCUN_MEMBRE
      } else {
        const recalcule = recalculerValeurSurPassants(segment.cell, analyseFiltre, ctx.contexteFiltre)
        passingMembers = recalcule.eligibles
        reason = recalcule.raison
        if (recalcule.valeur !== null) { value = recalcule.valeur; reason = null }
      }
    } else {
      const lecture = resolveCohortValue(segment.cell, resolu.niveau, resolu.territoire.territoire, ctx.index)
      reason = lecture.reason
      if (lecture.value !== null) { value = lecture.value; reason = null }
    }
    const cohort = ctx.parCle.get(`${cellKey(segment.cell)}|${resolu.niveau}`)
    ajouterSourcesLecture(cohort, ctx.sources, ctx.sourcesVues)
  }

  return {
    resolu, resource, uniteCellule, value, reason, nomTerritoire, analyseFiltreCouleur,
    ...(passingMembers !== undefined ? { passingMembers, memberTotal } : {}),
    ...(memberLevel !== undefined ? { memberLevel } : {}),
    ...(membresRetenus !== undefined ? { membresRetenus, membresTotal } : {}),
    effetMembres,
  }
}

/** Le niveau de lecture d'un segment (pour les lectures et les filtres). */
export function niveauSegment(segment: FigureSegment, niveauCahier: FigureLevel): FigureLevel {
  return niveauLecteurBinding(segment.territory, niveauCahier)
}
