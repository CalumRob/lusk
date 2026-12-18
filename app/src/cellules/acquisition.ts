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
 *   Every cible must be of the demanded level.
 *
 * A read is always tried whole (the API is the authority on its own size
 * limit): no server estimate is copied into the app. On `413 response_too_large`
 * the acquisition retries once, filtered on the declared axis with the most
 * declared keys whose key the demand's coordinates provide — never chosen by
 * axis name. The resource is then remembered as filtered for the session (one
 * refused whole request per resource per session). A demand whose coordinates
 * cannot name that axis is an explicit `unsupported_shape`
 * (`coordonnee_absente` / `filtre_impossible` / `ligne_absente`); a filtered
 * read refused as too large is the typed `lecture_trop_grande` shape.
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
  ErreurReponseTropGrande,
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

/** Clé stable d'une demande de Cellule : identité, niveau et portée. */
export function cleDemandeCellule(
  cell: CelluleRefRead['cell'],
  level: CelluleLevel,
  scope: CelluleScope = { kind: 'niveau' },
): string {
  return cleDemande(cell, level, scope)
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

/* ------------------------------------------------------------ 413 filter retry */

/**
 * Resources whose whole read the API refused as too large, per fetch identity
 * (the layer's own session key): the next demand reads them filtered directly,
 * never paying a second refused whole request.
 */
const memoRessourcesFiltrees = new WeakMap<typeof fetch, Set<string>>()

function memoRessourcesFiltreesSession(): Set<string> {
  const fetchImpl = globalThis.fetch
  const existante = memoRessourcesFiltrees.get(fetchImpl)
  if (existante) return existante
  const cree = new Set<string>()
  memoRessourcesFiltrees.set(fetchImpl, cree)
  return cree
}

type DecisionFiltre =
  | { readonly kind: 'filtre'; readonly filtre: FiltreRessource }
  | { readonly kind: 'coordonnee_absente' }
  | { readonly kind: 'filtre_impossible' }
  | { readonly kind: 'ligne_absente' }

function decisionFiltre(
  descripteur: Descripteur,
  coordinates: Readonly<Record<string, string>>,
): DecisionFiltre {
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

function shapeDeRefus(decision: Exclude<DecisionFiltre, { kind: 'filtre' }>): string {
  if (decision.kind === 'coordonnee_absente') return 'coordonnee_absente'
  if (decision.kind === 'filtre_impossible') return 'filtre_impossible'
  return 'ligne_absente'
}

/* ---------------------------------------------------------- reading helpers */

const sourcesParJeu = new WeakMap<Descripteur, Map<number, CohortSource[]>>()

/** Sources of one declared source set, resolved once per descriptor and set. */
function sourcesDeJeu(descripteur: Descripteur, indexJeu: number): CohortSource[] {
  if (!Number.isInteger(indexJeu) || indexJeu < 1) return []
  let parJeu = sourcesParJeu.get(descripteur)
  if (parJeu === undefined) {
    parJeu = new Map()
    sourcesParJeu.set(descripteur, parJeu)
  }
  const existantes = parJeu.get(indexJeu)
  if (existantes !== undefined) return existantes
  const jeu = descripteur.source_sets[indexJeu - 1]
  const sources: CohortSource[] = []
  if (jeu !== undefined) {
    const vus = new Set<string>()
    for (const indexSource of jeu) {
      const source = descripteur.sources[indexSource - 1]
      if (!source) continue
      const key = `${source.source_id}|${source.vintage_id}|${source.observation_date ?? ''}|${source.publication_date ?? ''}`
      if (vus.has(key)) continue
      vus.add(key)
      sources.push(sourceDepuisDescripteur(source))
    }
  }
  parJeu.set(indexJeu, sources)
  return sources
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
    if (indexJeu === undefined) continue
    for (const source of sourcesDeJeu(descripteur, indexJeu)) {
      const key = `${source.sourceId}|${source.vintageId}|${source.referenceDate ?? ''}|${source.publicationDate ?? ''}`
      if (vus.has(key)) continue
      vus.add(key)
      sources.push(source)
    }
  }
  return sources
}

const indexLignesParRessource = new WeakMap<RessourceLue, ReadonlyMap<string, number>>()

function cleLigne(
  axes: readonly { readonly name: string }[],
  coordinates: Readonly<Record<string, string>>,
): string {
  let cle = ''
  for (const axe of axes) cle += `${coordinates[axe.name] ?? ''}\u0001`
  return cle
}

/**
 * Row lookup by declared coordinates, indexed once per decoded resource read
 * (#1561): a multi-demand acquisition (waffle shares, horizons) no longer scans
 * every line per demand on each comparison or horizon change.
 */
function indexLignes(ressourceLue: RessourceLue): ReadonlyMap<string, number> {
  const existant = indexLignesParRessource.get(ressourceLue)
  if (existant !== undefined) return existant
  const axes = ressourceLue.descripteur.axes
  const index = new Map<string, number>()
  ressourceLue.lignes.forEach((ligne, position) => {
    const cle = cleLigne(axes, ligne.coordonnees)
    if (!index.has(cle)) index.set(cle, position)
  })
  indexLignesParRessource.set(ressourceLue, index)
  return index
}

function lignePour(ressourceLue: RessourceLue, coordinates: Readonly<Record<string, string>>): number {
  return indexLignes(ressourceLue).get(cleLigne(ressourceLue.descripteur.axes, coordinates)) ?? -1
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

/**
 * Decoded rows carry the whole living reference; building the per-member
 * CohortValues/sources for every requested Cellule is pure and deterministic.
 * Memoised by resource read + reference version + demand + row, and built only
 * when a consumer reads `values`, so a comparison or horizon change never
 * rebuilds unchanged values and an unused prefetch costs no cohort loop.
 */
const cacheValeursCohort = new WeakMap<RessourceLue, Map<string, CohortValue[]>>()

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
  const cleCache = `${referenceV2.version}|${demand.key}|${ligneIndex}`
  let cacheRessource = cacheValeursCohort.get(ressourceLue)
  if (cacheRessource === undefined) {
    cacheRessource = new Map()
    cacheValeursCohort.set(ressourceLue, cacheRessource)
  }
  const construireValeurs = (): CohortValue[] => {
    const deja = cacheRessource.get(cleCache)
    if (deja !== undefined) return deja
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
      const indexJeu = ligne.indexJeuxSources[position]
      values.push({
        territory: membre.id,
        type: membre.type,
        nom: membre.nom,
        value: resultat.valeur,
        status: statut,
        sources: indexJeu === undefined ? [] : sourcesDeJeu(descripteur, indexJeu),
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
    cacheRessource.set(cleCache, values)
    return values
  }

  const cohorte: AdmittedCohort = {
    key: demand.key,
    cell: demand.cell,
    level: demand.level,
    availability: { status: 'available' },
    values: [],
    // Les valeurs d'une ressource valeur sont déjà à l'échelle (lues par la
    // loi) ; seules les Composantes portent l'échelle pour la Moyenne poolée.
    ...(descripteur.composable ? { echelle: echelleUnite(descripteur.unit) } : {}),
    ...(combinaison ? { combinaison } : {}),
  }
  Object.defineProperty(cohorte, 'values', {
    enumerable: true,
    configurable: true,
    get(): CohortValue[] {
      const values = construireValeurs()
      Object.defineProperty(cohorte, 'values', {
        value: values, enumerable: true, configurable: true, writable: true,
      })
      return values
    },
  })
  return cohorte
}

interface RessourceChargee {
  readonly entree: EntreeCatalogue
  readonly ressource: RessourceLue
}

interface EchecIntrouvable {
  readonly echec: 'introuvable'
  readonly erreur: ErreurIntrouvable
}

type ResultatChargement = RessourceChargee | EchecIntrouvable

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
 * Warm the shared cache with a set of Cellules without blocking the caller
 * (#1544). It runs the same acquisition — same dedup, same session pinning,
 * same 413 retry — but never rejects: a failed prefetch stays silent until a
 * page actually needs that read, whose awaited acquire then gets the normal
 * typed error.
 */
export function prefetchCelluleRefs(
  reads: readonly CelluleRefRead[],
  options: AcquisitionOptions = {},
): Promise<void> {
  if (!reads.length) return Promise.resolve()
  return acquireCelluleRefs(reads, options).then(
    () => undefined,
    () => undefined,
  )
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
  const memo = memoRessourcesFiltreesSession()

  // Une portée `cibles` lit toute la ressource pour les cibles ; si tous les
  // demandes d'un même lot sur cette ressource partagent la même clé sur un
  // axe déclaré, on filtre la lecture sur cet axe — règle générique, jamais un
  // nom d'axe (la gaufre lit le territoire focal + l'horizon choisi).
  const cleLotCibles = (entry: CelluleDemand, cibles: readonly string[]): string =>
    `${entry.cell.resource}\u0000${cibles.join(',')}`
  const lotCibles = new Map<string, { resource: string; entries: CelluleDemand[] }>()
  for (const entry of demand) {
    if (entry.scope.kind !== 'cibles' || attributDeZonage(entry.level) !== null) continue
    const cle = cleLotCibles(entry, entry.scope.cibles)
    const lot = lotCibles.get(cle) ?? { resource: entry.cell.resource, entries: [] }
    lot.entries.push(entry)
    lotCibles.set(cle, lot)
  }
  const filtresCibles = new Map<string, FiltreRessource>()
  for (const [cle, lot] of lotCibles) {
    // Un lot d'une seule demande lit la ressource entière : filtrer tous ses
    // axes fragmenterait la clé de cache selon la forme du lot. Seuls les axes
    // communs à au moins deux demandes sont filtrés ; le 413 garde son retry
    // filtré par `decisionFiltre`.
    if (lot.entries.length < 2) continue
    const descripteur = catalogueV2.parId.get(lot.resource)?.descripteur
    if (!descripteur) continue
    const filtre: Record<string, string> = {}
    for (const axe of descripteur.axes) {
      const premiere = lot.entries[0]!.cell.coordinates[axe.name]
      if (typeof premiere !== 'string' || premiere.length === 0) continue
      if (!lot.entries.every((entry) => entry.cell.coordinates[axe.name] === premiere)) continue
      filtre[axe.name] = premiere
    }
    if (Object.keys(filtre).length > 0) filtresCibles.set(cle, filtre)
  }

  const charges = new Map<string, Promise<ResultatChargement>>()
  const charger = (
    entree: EntreeCatalogue,
    filtre: FiltreRessource | undefined,
    cibles: readonly string[] | null,
  ): Promise<ResultatChargement> => {
    const key = cleChargement(entree.id, cibles, filtre)
    const existante = charges.get(key)
    if (existante) return existante
    const lecture = cibles === null
      ? ressource(entree.id, filtre)
      : ressourcePourCibles(entree.id, cibles, filtre)
    const promesse = lecture.then(
      (ressourceLue) => ({ entree, ressource: ressourceLue }),
      (error: unknown) => {
        if (error instanceof ErreurIntrouvable) return { echec: 'introuvable', erreur: error } as const
        throw error
      },
    )
    charges.set(key, promesse)
    return promesse
  }

  const chargerEtClasser = async (
    entree: EntreeCatalogue,
    filtre: FiltreRessource | undefined,
    cibles: readonly string[] | null,
  ): Promise<ResultatChargement | ErreurReponseTropGrande> => {
    try {
      return await charger(entree, filtre, cibles)
    } catch (error) {
      if (error instanceof ErreurReponseTropGrande) return error
      throw error
    }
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
      if (demandees.length === 0) {
        return { ...base, availability: { status: 'unsupported_shape', shape: 'cible_absente' } }
      }
      for (const cible of demandees) {
        const membre = referenceV2.parCle.get(cible)
        if (!membre) {
          return { ...base, availability: { status: 'unsupported_shape', shape: 'cible_absente' } }
        }
        if (membre.type !== entry.level) {
          return { ...base, availability: { status: 'unsupported_shape', shape: 'cible_hors_niveau' } }
        }
      }
      cibles = demandees
    }

    const zonage = attributDeZonage(entry.level)
    // A zoning read composes from the published communes of the whole
    // reference: it needs the reference-aligned arrays, never a cible slice.
    const lectureCibles = cibles !== null && zonage === null ? cibles : null
    const ciblesZonage = cibles !== null && zonage !== null ? new Set(cibles) : null
    const filtreCommun = entry.scope.kind === 'cibles' && zonage === null
      ? filtresCibles.get(cleLotCibles(entry, entry.scope.cibles))
      : undefined

    let resultat: ResultatChargement | ErreurReponseTropGrande
    if (memo.has(entree.id)) {
      const decision = decisionFiltre(entree.descripteur, entry.cell.coordinates)
      if (decision.kind !== 'filtre') {
        return { ...base, availability: { status: 'unsupported_shape', shape: shapeDeRefus(decision) } }
      }
      const filtre = filtreCommun ? { ...filtreCommun, ...decision.filtre } : decision.filtre
      resultat = await chargerEtClasser(entree, filtre, lectureCibles)
      if (resultat instanceof ErreurReponseTropGrande) {
        return { ...base, availability: { status: 'unsupported_shape', shape: 'lecture_trop_grande' } }
      }
    } else {
      resultat = await chargerEtClasser(entree, filtreCommun, lectureCibles)
      if (resultat instanceof ErreurReponseTropGrande) {
        // One refused whole request per resource per session: remember it
        // before retrying, even if this demand cannot name a filter axis.
        memo.add(entree.id)
        const decision = decisionFiltre(entree.descripteur, entry.cell.coordinates)
        if (decision.kind !== 'filtre') {
          return { ...base, availability: { status: 'unsupported_shape', shape: shapeDeRefus(decision) } }
        }
        const filtre = filtreCommun ? { ...filtreCommun, ...decision.filtre } : decision.filtre
        resultat = await chargerEtClasser(entree, filtre, lectureCibles)
        if (resultat instanceof ErreurReponseTropGrande) {
          return { ...base, availability: { status: 'unsupported_shape', shape: 'lecture_trop_grande' } }
        }
      }
    }

    if ('echec' in resultat) {
      if (cibles !== null && resultat.erreur.codeApi === 'target_not_found') {
        return { ...base, availability: { status: 'unsupported_shape', shape: 'cible_absente' } }
      }
      return { ...base, availability: { status: 'publication_unavailable', reason: 'publication_absent', family: 'v2' } }
    }
    const ligneIndex = lignePour(resultat.ressource, entry.cell.coordinates)
    if (ligneIndex < 0) {
      return { ...base, availability: { status: 'unsupported_shape', shape: 'ligne_absente' } }
    }
    return construireCohort(entry, resultat.ressource, ligneIndex, referenceV2, {
      cibles: lectureCibles,
      ciblesZonage,
    })
  }))
  return resultats
}
