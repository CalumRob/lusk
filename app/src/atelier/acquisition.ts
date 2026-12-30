/**
 * Figure-spec side of the Atelier acquisition: which Cellules a legacy
 * figure spec binds, and the Demand plan for a page. The reading itself is
 * the one shared Cellule acquisition (`@/cellules`).
 */

import { acquireCelluleRefs, planCelluleRefs } from '@/cellules'
import type { AcquisitionOptions, CelluleRefRead } from '@/cellules'
import { cahierFigures, LISTE_CONDITIONS_VIDE, pageFigures, type Cahier, type CahierPage, type ListeConditionsCahier } from '@/cahier/cahier'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { acquireFigureCohorts } from '@/cahier/figure/read'
import type { FigureLevel } from '@/cahier/figure/types'
import type { Territoire } from '@/payload/types'
import { cellulesLuesConditions } from '@/cahier/regles/registreConditions'
import { entreesReferenceesRegle } from '@/cahier/regles/evaluer'
import { lecturesConditionsChoixDoc, projeterDocumentChoix } from '@/cahier/regles/projectionChoix'
import { contexteEvaluationRegles, type FaitsRegles } from '@/cahier/regles/visibilitePage'
import { cohortKey, planifierLecturesFigures } from './figureReadPlan'
import type { AtelierState, CellRef, FigureSpec } from './state'
import type { AdmittedCohort, CelluleDemand } from './types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function isBinding(value: unknown): boolean {
  return isRecord(value) && ('cell' in value || 'formula' in value)
}

/** Every Cellule a legacy figure needs: variables, Formule operands and thresholds. */
function cellRefsOf(figure: FigureSpec): CellRef[] {
  const bindings: unknown[] = []
  for (const binding of Object.values(figure.variables)) if (isBinding(binding)) bindings.push(binding)
  for (const threshold of figure.population.values ?? []) bindings.push(threshold.variable)
  const refs: CellRef[] = []
  for (const binding of bindings) {
    if (!isRecord(binding)) continue
    if ('cell' in binding && isRecord(binding.cell) && typeof binding.cell.resource === 'string') {
      refs.push(binding.cell as unknown as CellRef)
    } else if ('formula' in binding && isRecord(binding.formula) && isRecord(binding.formula.operands)) {
      for (const operand of Object.values(binding.formula.operands)) {
        if (isRecord(operand) && typeof operand.resource === 'string') refs.push(operand as unknown as CellRef)
      }
    }
  }
  return refs
}

export function planCelluleDemand(state: AtelierState): CelluleDemand[] {
  const reads: CelluleRefRead[] = []
  for (const block of state.blocks) {
    if (block.kind !== 'figure') continue
    for (const cell of cellRefsOf(block.figure)) reads.push({ cell, level: block.figure.level })
  }
  return planCelluleRefs(reads)
}

/** Acquire every needed Cellule of a legacy page once. */
export async function acquireCellules(state: AtelierState, options: AcquisitionOptions = {}): Promise<AdmittedCohort[]> {
  const reads: CelluleRefRead[] = []
  for (const block of state.blocks) {
    if (block.kind !== 'figure') continue
    for (const cell of cellRefsOf(block.figure)) reads.push({ cell, level: block.figure.level })
  }
  return acquireCelluleRefs(reads, options)
}

/**
 * Per-page plan for an Atelier document page (#1544): which Cellules the page
 * still misses, from the figure-spec side's one planner
 * (`planifierLecturesFigures`, reading `figureReads`). The visible page plans
 * with this first; the other pages prefetch from the same plan.
 */
/**
 * Les Cellules lues par la Règle de Page (#1631) : l'évaluation d'une Page ne
 * peut être Oui/Non/Inconnu que si ses Conditions Valeur sont acquises — elles
 * entrent donc dans le plan de la Page au même titre que ses Figures, et un
 * contrôleur de lecture qui ne les chargerait pas jugerait sur du vent.
 * Exporté pour le chargement d'emblée de toutes les Pages (revue #1636).
 */
export function lecturesReglePage(page: CahierPage, liste: ListeConditionsCahier): CelluleRefRead[] {
  if (!page.regle) return []
  return cellulesLuesConditions(entreesReferenceesRegle(page.regle, liste), liste).map((lecture) => ({ cell: lecture.cell, level: lecture.level }))
}

/**
 * Les Cellules lues par la Règle de Modèle (#1655) : même plan que les
 * Règles de Page — l’Évaluation du Cahier les lit d’emblée, sinon le bandeau
 * et le message jugeraient sans données.
 */
export function lecturesRegleModele(cahier: Cahier, liste: ListeConditionsCahier): CelluleRefRead[] {
  if (!cahier.regle?.trim()) return []
  return cellulesLuesConditions(entreesReferenceesRegle(cahier.regle, liste), liste).map((lecture) => ({ cell: lecture.cell, level: lecture.level }))
}

/**
 * Les Cellules lues par les expressions des Branches des Choix d'une Page
 * (#1657) : elles entrent dans le plan comme celles des Règles de Page —
 * sans elles, la Branche qui s'applique ne peut pas être connue. Les
 * lectures de FIGURES, elles, ne se planifient que pour la Branche
 * appliquée (voir `planifierLecturesPage` avec projection) : l'Aperçu et
 * le publié ne lisent jamais les données d'une Branche qui ne s'applique pas.
 */
export function lecturesReglesChoix(page: CahierPage, liste: ListeConditionsCahier): CelluleRefRead[] {
  return lecturesConditionsChoixDoc(page.document, liste).map((lecture) => ({ cell: lecture.cell, level: lecture.level }))
}

/** La projection d'un territoire pour le plan de lecture des Choix (#1657). */
export interface ProjectionChoixPlan {
  territoire: Territoire | null
  reference: readonly Territoire[]
  faits?: FaitsRegles
}

export function planifierLecturesPage(
  page: CahierPage,
  cohorts: readonly AdmittedCohort[],
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
  liste?: ListeConditionsCahier,
  projection?: ProjectionChoixPlan,
): { missing: CelluleRefRead[] } {
  const listeEffective = liste ?? LISTE_CONDITIONS_VIDE
  // Avec projection (#1657) : les Figures planifiées sont celles de la
  // Branche appliquée au territoire — les autres Branches ne sont jamais
  // lues. Le contexte se construit sur les cohortes déjà acquises (celles
  // des Conditions, lues par le même plan) : tant qu'elles sont en vol, la
  // projection ne rend aucune Branche et le plan suivant reprend.
  const pagePlanifiee = projection
    ? {
        ...page,
        document: projeterDocumentChoix(
          page.document,
          projection.territoire,
          contexteEvaluationRegles({
            reference: projection.reference,
            cohorts,
            discovery: discovery ?? [],
            territoire: projection.territoire,
          }),
          listeEffective,
          projection.faits,
        ),
      }
    : page
  const { missing } = planifierLecturesFigures(pageFigures(pagePlanifiee, listeEffective), cohorts, niveauCahier, discovery)
  const have = new Set(cohorts.map((c) => cohortKey(c.cell, c.level)))
  const vues = new Set(missing.map((r) => cohortKey(r.cell, r.level)))
  const regleManquantes = [
    ...lecturesReglePage(page, listeEffective),
    ...lecturesReglesChoix(page, listeEffective),
  ].filter((r) => {
    const cle = cohortKey(r.cell, r.level)
    if (have.has(cle) || vues.has(cle)) return false
    vues.add(cle)
    return true
  })
  return { missing: [...missing, ...regleManquantes] }
}

/**
 * LE plan de lecture critique d'un Cahier (revue round 3 — un seul chemin) :
 * les Figures de la Page critique (ou de toutes les Pages sans id critique,
 * vue publiée) PLUS les lectures des Règles de TOUTES les Pages — une
 * évaluation de Règle ne peut pas attendre la précharge de fond. Dédupliqué
 * une fois, par Cellule et niveau, contre les cohortes déjà acquises ; un
 * échec d'acquisition ne marque rien comme fait (la cohorte absente reste
 * manquante au plan suivant, donc retentée à la tentative suivante).
 */
export function planifierLecturesCritiques(
  pages: readonly CahierPage[],
  pageCritiqueId: string | null,
  cohorts: readonly AdmittedCohort[],
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
  lecturesSupplementaires: readonly CelluleRefRead[] = [],
  liste?: ListeConditionsCahier,
  projection?: ProjectionChoixPlan,
): { missing: CelluleRefRead[] } {
  const have = new Set(cohorts.map((c) => cohortKey(c.cell, c.level)))
  const vues = new Set<string>()
  const missing: CelluleRefRead[] = []
  const ajoute = (reads: readonly CelluleRefRead[]): void => {
    for (const read of reads) {
      const cle = cohortKey(read.cell, read.level)
      if (have.has(cle) || vues.has(cle)) continue
      vues.add(cle)
      missing.push(read)
    }
  }
  for (const page of pages) {
    if (pageCritiqueId === null || page.id === pageCritiqueId) {
      ajoute(planifierLecturesPage(page, cohorts, niveauCahier, discovery, liste, projection).missing)
    } else {
      ajoute(lecturesReglePage(page, liste ?? LISTE_CONDITIONS_VIDE))
      ajoute(lecturesReglesChoix(page, liste ?? LISTE_CONDITIONS_VIDE))
    }
  }
  // Lectures supplémentaires du MÊME plan (revue round 9) : les Cellules des
  // Conditions en brouillon dans l’éditeur de Règle « S’applique si », pas
  // encore dans une Page stockée — dédupliquées contre les cohortes acquises
  // et entre elles exactement comme les lectures critiques.
  ajoute(lecturesSupplementaires)
  return { missing }
}

/**
 * Every page's Cellules for the PDF export (#1544): one deduplicated demand
 * across the document, waited to completion before the export starts.
 */
export function acquireDocumentCellules(
  cahier: Cahier,
  options: AcquisitionOptions = {},
  niveauCahier?: FigureLevel | null,
  discovery?: readonly FigureDiscoveryResource[],
): Promise<AdmittedCohort[]> {
  return acquireFigureCohorts(cahierFigures(cahier), options, niveauCahier, discovery)
}
