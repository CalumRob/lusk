/**
 * Cellule acquisition for the Atelier (#1504): the v2 layer and the one law.
 *
 * The Atelier no longer reads the v1 semantic client. Every figure Cellule is
 * read through the app's v2 data layer (`reference()`, `catalogue()`,
 * `ressource(id, filtre?)`) and its value comes from the one law
 * (`comparaison/loi.ts`): a territory's own published value (`lireValeurPropre`,
 * unit scale applied once), or for the AAV/UU/BV zoning levels a Cohorte
 * composed from their member communes by `statistiqueCohorteRessource`.
 *
 * The AEDAR resources are fetched one facility type (`?typequ=`) at a time;
 * only the types actually bound by cells are requested, and the layer's shared
 * promise deduplicates concurrent asks. Catalogue coordinates that include
 * `typequ` are fetched with that filter; every other resource is whole.
 */

import {
  catalogue,
  reference,
  ressource,
  ErreurIntrouvable,
  type Descripteur,
  type EntreeCatalogue,
  type LigneRessource,
  type Reference,
  type RessourceLue,
} from '@/donnees'
import {
  combinaisonLigne,
  echelleUnite,
  lireValeurPropre,
  statistiqueCohorteRessource,
  type CombinaisonValeur,
} from '@/comparaison/loi'
import type { CelluleStatus } from '@/payload/celluleStatus'
import { cellKey, type AtelierState, type CellRef, type FigureSpec } from './state'
import type {
  AdmittedCohort, CelluleDemand, CelluleLevel, CohortSource, CohortValue,
} from './types'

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

/**
 * One whole-level cohort per distinct Cellule at each level. The demand is
 * just identity + level; the layer owns the requests and their cache.
 */
export interface CelluleRefRead {
  cell: CellRef
  level: CelluleLevel
}

export function planCelluleRefs(reads: readonly CelluleRefRead[]): CelluleDemand[] {
  const demand = new Map<string, CelluleDemand>()
  for (const { cell, level } of reads) {
    const key = `${cellKey(cell)}|${level}`
    if (demand.has(key)) continue
    demand.set(key, { key, cell, level })
  }
  return [...demand.values()]
}

export function planCelluleDemand(state: AtelierState): CelluleDemand[] {
  const reads: CelluleRefRead[] = []
  for (const block of state.blocks) {
    if (block.kind !== 'figure') continue
    for (const cell of cellRefsOf(block.figure)) reads.push({ cell, level: block.figure.level })
  }
  return planCelluleRefs(reads)
}

export interface AcquisitionOptions {
  /** Advisory cancellation; the shared v2 layer never aborts another caller's read. */
  signal?: AbortSignal
}

function sourcesDePositions(
  descripteur: Descripteur,
  ligne: LigneRessource,
  positions: readonly number[],
): CohortSource[] {
  const vus = new Set<string>()
  const sources: CohortSource[] = []
  for (const position of positions) {
    const indexJeu = ligne.indexJeuxSources[position]
    const jeu = indexJeu === undefined ? undefined : descripteur.source_sets[indexJeu - 1]
    if (!jeu) continue
    for (const indexSource of jeu) {
      const source = descripteur.sources[indexSource - 1]
      if (!source) continue
      const key = `${source.source_id}|${source.vintage_id}|${source.observation_date ?? ''}|${source.publication_date ?? ''}`
      if (vus.has(key)) continue
      vus.add(key)
      const attribution = source.attribution?.trim()
      sources.push({
        sourceId: source.source_id,
        name: attribution || source.source_id,
        vintageId: source.vintage_id,
        version: source.vintage_id,
        ...(source.observation_date ? { referenceDate: source.observation_date } : {}),
        ...(source.publication_date ? { publicationDate: source.publication_date } : {}),
        ...(source.license ? { licence: source.license } : {}),
        ...(attribution ? { attribution } : {}),
      })
    }
  }
  return sources
}

function lignePour(ressource: RessourceLue, coordinates: Readonly<Record<string, string>>): number {
  const axes = ressource.descripteur.axes
  return ressource.lignes.findIndex((ligne) =>
    axes.every((axe) => ligne.coordonnees[axe.name] === coordinates[axe.name]))
}

function attributDeZonage(level: CelluleLevel): 'aav' | 'uu' | 'bv' | null {
  return level === 'aav' || level === 'uu' || level === 'bv' ? level : null
}

function positionsZonage(referenceV2: Reference, level: 'aav' | 'uu' | 'bv', id: string): number[] {
  const positions: number[] = []
  referenceV2.membres.forEach((membre, position) => {
    if (membre.type !== 'commune') return
    const portee = level === 'aav' ? membre.aavId : level === 'uu' ? membre.uuId : membre.bvId
    if (portee === id) positions.push(position)
  })
  return positions
}

function construireCohort(
  demand: CelluleDemand,
  ressourceLue: RessourceLue,
  ligneIndex: number,
  referenceV2: Reference,
): AdmittedCohort {
  const descripteur = ressourceLue.descripteur
  const ligne = ressourceLue.lignes[ligneIndex]!
  let combinaison: CombinaisonValeur | undefined
  if (!descripteur.composable) {
    combinaison = combinaisonLigne(descripteur, ligne.coordonnees)
  }
  const zonage = attributDeZonage(demand.level)
  const values: CohortValue[] = []

  referenceV2.membres.forEach((membre, position) => {
    if (membre.type !== demand.level) return
    if (zonage !== null) {
      // AAV/UU/BV are Cohortes composed by the one law from published communes.
      const resultat = statistiqueCohorteRessource(
        ressourceLue,
        ligneIndex,
        {
          niveau: 'commune',
          criteres: [{ kind: 'appartenance', attribut: zonage, valeurs: [membre.id] }],
        },
        { reference: referenceV2 },
      )
      const contributing = positionsZonage(referenceV2, zonage, membre.id)
        .filter((communePosition) => ligne.statuts[communePosition] === 'measured')
      const statut: CelluleStatus = resultat.valeur === null ? 'not_available' : 'measured'
      values.push({
        territory: membre.id,
        type: membre.type,
        nom: membre.nom,
        value: resultat.valeur,
        status: statut,
        sources: sourcesDePositions(descripteur, ligne, contributing),
      })
      return
    }
    const resultat = lireValeurPropre(ressourceLue, ligneIndex, position)
    const statut = ligne.statuts[position]!
    const composante = ligne.type === 'composantes' && statut === 'measured'
      ? {
          ...(typeof ligne.numerateurs[position] === 'number'
            ? { numerateur: ligne.numerateurs[position] as number }
            : {}),
          ...(typeof ligne.denominateurs[position] === 'number'
            ? { denominateur: ligne.denominateurs[position] as number }
            : {}),
        }
      : {}
    values.push({
      territory: membre.id,
      type: membre.type,
      nom: membre.nom,
      value: resultat.valeur,
      status: statut,
      sources: sourcesDePositions(descripteur, ligne, [position]),
      ...composante,
    })
  })

  return {
    key: demand.key,
    cell: demand.cell,
    level: demand.level,
    availability: { status: 'available' },
    values,
    // Les valeurs d'une ressource valeur sont déjà à l'échelle (lues par la
    // loi) ; seules les Composantes portent l'échelle pour la Moyenne poolée.
    ...(descripteur.composable ? { echelle: echelleUnite(descripteur.unit) } : {}),
    ...(combinaison ? { combinaison } : {}),
  }
}

interface RessourceChargee {
  readonly entree: EntreeCatalogue
  readonly ressource: RessourceLue
}

function filtreDe(entree: EntreeCatalogue, cell: CellRef): { typequ: string } | null | 'absent' {
  const axeTypequ = entree.descripteur.axes.find((axe) => axe.name === 'typequ')
  if (!axeTypequ) return null
  const typequ = cell.coordinates.typequ
  if (typeof typequ !== 'string' || !typequ) return 'absent'
  return { typequ }
}

/** Acquire every needed Cellule once, through the v2 layer and the one law. */
export async function acquireCelluleRefs(
  reads: readonly CelluleRefRead[],
  _options: AcquisitionOptions = {},
): Promise<AdmittedCohort[]> {
  const demand = planCelluleRefs(reads)
  if (!demand.length) return []
  const [referenceV2, catalogueV2] = await Promise.all([reference(), catalogue()])

  const charges = new Map<string, Promise<RessourceChargee | null>>()
  const charger = (entree: EntreeCatalogue, filtre: { typequ: string } | null): Promise<RessourceChargee | null> => {
    const key = `${entree.id}|${filtre?.typequ ?? ''}`
    const existante = charges.get(key)
    if (existante) return existante
    const promesse = (filtre === null
      ? ressource(entree.id)
      : ressource(entree.id, filtre)
    ).then(
      (ressourceLue) => ({ entree, ressource: ressourceLue }),
      (error: unknown) => {
        if (error instanceof ErreurIntrouvable) return null
        throw error
      },
    )
    charges.set(key, promesse)
    return promesse
  }

  const resultats = await Promise.all(demand.map(async (entry): Promise<AdmittedCohort> => {
    const base = { key: entry.key, cell: entry.cell, level: entry.level, values: [] as CohortValue[] }
    const entree = catalogueV2.parId.get(entry.cell.resource)
    if (!entree) {
      return { ...base, availability: { status: 'publication_unavailable', reason: 'publication_absent', family: 'v2' } }
    }
    const filtre = filtreDe(entree, entry.cell)
    if (filtre === 'absent') {
      return { ...base, availability: { status: 'unsupported_shape', shape: 'typequ_absent' } }
    }
    const chargee = await charger(entree, filtre)
    if (chargee === null) {
      return { ...base, availability: { status: 'publication_unavailable', reason: 'publication_absent', family: 'v2' } }
    }
    const ligneIndex = lignePour(chargee.ressource, entry.cell.coordinates)
    if (ligneIndex < 0) {
      return { ...base, availability: { status: 'unsupported_shape', shape: 'ligne_absente' } }
    }
    return construireCohort(entry, chargee.ressource, ligneIndex, referenceV2)
  }))
  return resultats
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
