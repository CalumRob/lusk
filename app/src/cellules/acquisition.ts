/**
 * One shared Cellule acquisition for the Atelier, the map and the cahiers
 * (#1366 Q6 amendment, #1540): the v2 data layer and the one law.
 *
 * A demand names a Cellule (resource + every declared coordinate), its level
 * and a scope:
 *
 * - `niveau` (whole level): every territory of that level in the living
 *   reference — the read comparing figures need (groups, ranks, map);
 * - `cibles` (named targets): only the named reference targets (`type:code`),
 *   read through `ressourcePourCibles` (#1521) — single-territory figures.
 *
 * Whether a read is whole or filtered is a contract fact, never an axis name:
 * the catalogue's `row_count` / `element_count` are compared with the API's
 * 32 MiB pre-flight estimate (`api/v2_reads.py`); an oversized read is filtered
 * on one declared axis whose key the demand's coordinates provide (the axis
 * with the most declared keys, so the reduction is the strongest). Demands
 * missing a declared coordinate, or with no declared axis to filter, are an
 * explicit `unsupported_shape` without any request.
 *
 * The reader returns per territory the law's value, its Statut de Cellule, the
 * sources of the positions actually contributing, and — as the Atelier's
 * `AdmittedCohort` does — composantes for a composable resource, its unit
 * scale, and the producer-declared Combinaison for a value resource. Group
 * statistics, Cohortes (AAV/UU/BV zoning included) and ranks are composed by
 * the one law, never by a surface.
 */

import {
  catalogue,
  cleTerritoire,
  ErreurIntrouvable,
  reference,
  ressource,
  ressourcePourCibles,
  type Descripteur,
  type EntreeCatalogue,
  type FiltreRessource,
  type LigneRessource,
  type MembreReference,
  type Reference,
  type RessourceLue,
} from '@/donnees'
import {
  combinaisonLigne,
  echelleUnite,
  lireValeurPropre,
  resoudreCohorte,
  statistiqueGroupeRessource,
  type CombinaisonValeur,
} from '@/comparaison/loi'
import { sourceDepuisDescripteur } from '@/contenu/decouverteV2'
import { cellKey } from './identite'
import type {
  AdmittedCohort,
  CelluleDemand,
  CelluleLevel,
  CelluleRefRead,
  CelluleScope,
  CohortSource,
  CohortValue,
} from './types'

export type { CelluleRefRead } from './types'

export interface AcquisitionOptions {
  /** Advisory cancellation; the shared v2 layer never aborts another caller's read. */
  signal?: AbortSignal
}

/* ---------------------------------------------------------- demand planning */

function clePortee(scope: CelluleScope): string {
  return scope.kind === 'niveau'
    ? ''
    : `|cibles=${scope.cibles.join(',')}`
}

function cleDemande(cell: CelluleRefRead['cell'], level: CelluleLevel, scope: CelluleScope): string {
  return `${cellKey(cell)}|${level}${clePortee(scope)}`
}

/**
 * One demand per distinct (Cellule, level, scope). A Cellule bound twice at
 * the same level and scope is one demand; the same Cellule at another level or
 * for other named targets is another read.
 */
export function planCelluleRefs(reads: readonly CelluleRefRead[]): CelluleDemand[] {
  const demand = new Map<string, CelluleDemand>()
  for (const { cell, level, scope } of reads) {
    const portee: CelluleScope = scope ?? { kind: 'niveau' }
    const key = cleDemande(cell, level, portee)
    if (demand.has(key)) continue
    demand.set(key, { key, cell, level, scope: portee })
  }
  return [...demand.values()]
}

/* ------------------------------------------------- filtering from the contract */

/**
 * The API v2 one-size limit and its pre-flight estimate (`api/v2_reads.py`):
 * a whole resource is estimated from the catalogue's `row_count` and
 * `element_count` before any cell is read, and refused over 32 MiB. The app
 * derives from the same published facts whether a read must filter an axis.
 */
const LIMITE_REPONSE_API_V2 = 32 * 1024 * 1024
const OCTETS_ENTETE_ESTIMES = 4096
const OCTETS_PAR_LIGNE_ESTIMES = 256
const OCTETS_PAR_ELEMENT_ESTIMES = 56

function estimationOctetsReponse(rowCount: number, elementCount: number): number {
  return OCTETS_ENTETE_ESTIMES
    + rowCount * OCTETS_PAR_LIGNE_ESTIMES
    + elementCount * OCTETS_PAR_ELEMENT_ESTIMES
}

type DecisionFiltre =
  | { readonly kind: 'entier' }
  | { readonly kind: 'filtre'; readonly filtre: FiltreRessource }
  | { readonly kind: 'coordonnee_absente' }
  | { readonly kind: 'filtre_impossible' }
  | { readonly kind: 'ligne_absente' }

function decisionFiltre(entree: EntreeCatalogue, coordinates: Readonly<Record<string, string>>): DecisionFiltre {
  const descripteur = entree.descripteur
  if (estimationOctetsReponse(entree.rowCount, entree.elementCount) <= LIMITE_REPONSE_API_V2) {
    return { kind: 'entier' }
  }
  const axes = descripteur.axes
  if (axes.length === 0) return { kind: 'filtre_impossible' }
  // A Cellule names every declared axis: without all coordinates no row can
  // match, and no axis filter can be chosen from the demand.
  if (axes.some((axe) => {
    const cle = coordinates[axe.name]
    return typeof cle !== 'string' || cle.length === 0
  })) {
    return { kind: 'coordonnee_absente' }
  }
  // Strongest reduction from the declared contract: the axis with the most
  // declared keys (descriptor order breaks a tie). Never chosen by axis name.
  let choisi = axes[0]!
  for (const axe of axes) {
    if (axe.keys.length > choisi.keys.length) choisi = axe
  }
  const cle = coordinates[choisi.name]!
  if (!choisi.keys.includes(cle)) return { kind: 'ligne_absente' }
  return { kind: 'filtre', filtre: { [choisi.name]: cle } }
}

/* ---------------------------------------------------------- reading helpers */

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
      sources.push(sourceDepuisDescripteur(source))
    }
  }
  return sources
}

function lignePour(ressourceLue: RessourceLue, coordinates: Readonly<Record<string, string>>): number {
  const axes = ressourceLue.descripteur.axes
  return ressourceLue.lignes.findIndex((ligne) =>
    axes.every((axe) => ligne.coordonnees[axe.name] === coordinates[axe.name]))
}

function attributDeZonage(level: CelluleLevel): 'aav' | 'uu' | 'bv' | null {
  return level === 'aav' || level === 'uu' || level === 'bv' ? level : null
}

interface LectureCohorte {
  /** Ordered cibles of a `ressourcePourCibles` read, else null (whole resource). */
  readonly cibles: readonly string[] | null
  /** The demand's named targets for a zoning Cohort, filtered in reference order. */
  readonly ciblesZonage: ReadonlySet<string> | null
}

function construireCohort(
  demand: CelluleDemand,
  ressourceLue: RessourceLue,
  ligneIndex: number,
  referenceV2: Reference,
  lecture: LectureCohorte,
): AdmittedCohort {
  const descripteur = ressourceLue.descripteur
  const ligne = ressourceLue.lignes[ligneIndex]!
  let combinaison: CombinaisonValeur | undefined
  if (!descripteur.composable) {
    combinaison = combinaisonLigne(descripteur, ligne.coordonnees)
  }
  const zonage = attributDeZonage(demand.level)
  const values: CohortValue[] = []

  const ajouterZonage = (membre: MembreReference): void => {
    // AAV/UU/BV are Cohortes selected and composed by the one law from published communes.
    const groupe = resoudreCohorte(
      {
        niveau: 'commune',
        criteres: [{ kind: 'appartenance', attribut: zonage!, valeurs: [membre.id] }],
      },
      { reference: referenceV2 },
    )
    const resultat = statistiqueGroupeRessource(ressourceLue, ligneIndex, groupe, { reference: referenceV2 })
    const contributing = groupe.filter((communePosition) => ligne.statuts[communePosition] === 'measured')
    const statut = resultat.valeur === null ? 'not_available' : 'measured'
    values.push({
      territory: membre.id,
      type: membre.type,
      nom: membre.nom,
      value: resultat.valeur,
      status: statut,
      sources: sourcesDePositions(descripteur, ligne, contributing),
    })
  }

  const ajouterPropre = (membre: MembreReference, position: number): void => {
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
  }

  if (lecture.cibles !== null) {
    // A `ressourcePourCibles` read aligns its arrays to the ordered cibles,
    // never to the reference: index = position in the cible list.
    lecture.cibles.forEach((cible, index) => {
      const membre = referenceV2.parCle.get(cible)
      if (!membre) return
      ajouterPropre(membre, index)
    })
  } else {
    referenceV2.membres.forEach((membre, position) => {
      if (membre.type !== demand.level) return
      if (lecture.ciblesZonage !== null
        && !lecture.ciblesZonage.has(cleTerritoire(membre.type, membre.id))) return
      if (zonage !== null) {
        ajouterZonage(membre)
        return
      }
      ajouterPropre(membre, position)
    })
  }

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

function cleChargement(
  id: string,
  cibles: readonly string[] | null,
  filtre: FiltreRessource | undefined,
): string {
  const entrees = filtre === undefined
    ? null
    : Object.entries(filtre).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return JSON.stringify([id, cibles, entrees])
}

/**
 * Acquire every requested Cellule once, through the v2 layer and the one law.
 * Concurrent and repeated asks share the layer's own promise and cache.
 */
export async function acquireCelluleRefs(
  reads: readonly CelluleRefRead[],
  _options: AcquisitionOptions = {},
): Promise<AdmittedCohort[]> {
  const demand = planCelluleRefs(reads)
  if (!demand.length) return []
  const [referenceV2, catalogueV2] = await Promise.all([reference(), catalogue()])

  const charges = new Map<string, Promise<RessourceChargee | null>>()
  const charger = (
    entree: EntreeCatalogue,
    filtre: FiltreRessource | undefined,
    cibles: readonly string[] | null,
  ): Promise<RessourceChargee | null> => {
    const key = cleChargement(entree.id, cibles, filtre)
    const existante = charges.get(key)
    if (existante) return existante
    const lecture = cibles === null
      ? ressource(entree.id, filtre)
      : ressourcePourCibles(entree.id, cibles, filtre)
    const promesse = lecture.then(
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

    let cibles: readonly string[] | null = null
    if (entry.scope.kind === 'cibles') {
      const demandees = entry.scope.cibles
      if (demandees.length === 0 || demandees.some((cible) => !referenceV2.parCle.has(cible))) {
        return { ...base, availability: { status: 'unsupported_shape', shape: 'cible_absente' } }
      }
      cibles = demandees
    }

    const decision = decisionFiltre(entree, entry.cell.coordinates)
    if (decision.kind === 'coordonnee_absente' || decision.kind === 'filtre_impossible'
      || decision.kind === 'ligne_absente') {
      const shape = decision.kind === 'coordonnee_absente'
        ? 'coordonnee_absente'
        : decision.kind === 'filtre_impossible'
          ? 'filtre_impossible'
          : 'ligne_absente'
      return { ...base, availability: { status: 'unsupported_shape', shape } }
    }
    const filtre = decision.kind === 'filtre' ? decision.filtre : undefined

    const zonage = attributDeZonage(entry.level)
    // A zoning read composes from the published communes of the whole
    // reference: it needs the reference-aligned arrays, never a cible slice.
    const lectureCibles = cibles !== null && zonage === null ? cibles : null
    const ciblesZonage = cibles !== null && zonage !== null ? new Set(cibles) : null

    const chargee = await charger(entree, filtre, lectureCibles)
    if (chargee === null) {
      return { ...base, availability: { status: 'publication_unavailable', reason: 'publication_absent', family: 'v2' } }
    }
    const ligneIndex = lignePour(chargee.ressource, entry.cell.coordinates)
    if (ligneIndex < 0) {
      return { ...base, availability: { status: 'unsupported_shape', shape: 'ligne_absente' } }
    }
    return construireCohort(entry, chargee.ressource, ligneIndex, referenceV2, {
      cibles: lectureCibles,
      ciblesZonage,
    })
  }))
  return resultats
}
