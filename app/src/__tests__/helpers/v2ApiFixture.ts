/**
 * Fixtures de l'API v2 pour les specs de l'Atelier (#1504).
 *
 * Un faux `fetch` qui sert les trois routes de la couche de données v2
 * (`/api/v2/targets/tous_territoires`, `/api/v2/catalogue`, `/api/v2/values/...`)
 * à partir de la référence territoriale et des descripteurs déclarés. Les
 * tableaux sont alignés sur l'ordre de la référence, les statuts et les
 * Composantes respectent le contrat de lecture v2.
 */
import { vi } from 'vitest'

import { TYPES_TERRITOIRE, type MembreReference, type SourceDescripteur, type TypeTerritoire } from '@/donnees'
import type { CelluleStatus } from '@/payload/celluleStatus'
import type { Territoire } from '@/payload/types'

export const REFERENCE_V2_FIXTURE = 'ref-v2-test'

export type ValeurCelluleV2 =
  | number
  | null
  | {
    readonly valeur?: number | null
    readonly statut?: CelluleStatus
    readonly numerateur?: number | null
    readonly denominateur?: number | null
  }

export interface RessourceV2Fixture {
  readonly id: string
  readonly unit?: string
  readonly composable?: boolean
  /** Axe déclaré -> clés autorisées, dans l'ordre déclaré. */
  readonly axes?: Readonly<Record<string, readonly string[]>>
  readonly validCombinations?: ReadonlyArray<Readonly<Record<string, readonly string[]>>> | null
  readonly combinaison?: unknown
  /** L'API refuse 413 toute lecture entière (pre-flight) de cette ressource. */
  readonly refuseEntier?: boolean
  /** L'API refuse aussi 413 une lecture filtrée de cette ressource. */
  readonly refuseFiltre?: boolean
  /** Cibles de la référence absentes de l'ensemble de cibles de cette ressource. */
  readonly ciblesAbsentes?: readonly string[]
  /** Valeurs par niveau : territoire -> valeur. */
  readonly parNiveau?: Partial<Record<TypeTerritoire, ReadonlyArray<readonly [string, ValeurCelluleV2]>>>
  /** Valeurs globales : `id` ou `type:id` -> valeur. */
  readonly parTerritoire?: ReadonlyArray<readonly [string, ValeurCelluleV2]>
  readonly valeurParDefaut?: ValeurCelluleV2
  readonly valeurs?: (membre: MembreReference, coordonnees: Readonly<Record<string, string>>) => ValeurCelluleV2 | undefined
  readonly sources?: ReadonlyArray<Partial<SourceDescripteur> & { readonly source_id: string }>
  /** Jeux de sources déclarés (1-based) ; par défaut une source par jeu. */
  readonly sourceSets?: ReadonlyArray<readonly number[]>
}

const SOURCE_DEFAUT: SourceDescripteur = {
  source_id: 'insee_rp',
  vintage_id: '2023',
  observation_date: '2023-01-01',
  publication_date: '2026-06-30',
  license: null,
  attribution: 'INSEE - Recensement',
  url: 'https://example.test/insee-rp',
}

function sourceComplete(source: Partial<SourceDescripteur> & { source_id: string }): SourceDescripteur {
  return {
    source_id: source.source_id,
    vintage_id: source.vintage_id ?? '2023',
    observation_date: 'observation_date' in source ? source.observation_date ?? null : '2023-01-01',
    publication_date: 'publication_date' in source ? source.publication_date ?? null : '2026-06-30',
    license: 'license' in source ? source.license ?? null : null,
    attribution: 'attribution' in source ? source.attribution ?? null : null,
    url: 'url' in source ? source.url ?? null : SOURCE_DEFAUT.url,
  }
}

/** Une unité v2 valide (table fermée) gardant l'échelle de l'ancienne unité de fixture. */
export function uniteV2DepuisFixture(unite: string | undefined): string {
  const texte = (unite ?? '').trim()
  if (texte === '') return 'stations'
  if (texte === '%') return '%'
  if (texte.includes('km')) return 'km'
  if (texte === 'hab.' || texte === 'salariés' || texte === 'stations' || texte === 'ha') return texte
  if (texte === 'hab/km²' || texte === 'hab/km2' || texte === 'hab/km�') return 'hab/km²'
  if (texte === 'm²/hab' || texte === 'm�/hab') return 'm²/hab'
  if (texte === '€' || texte === '€/m²' || texte === '?/m²' || texte === '?/m�' || texte === '?') return '€/m²'
  if (texte === 'adhésion' || texte === 'adh�sion') return 'adhésion'
  if (texte === 'bornes') return 'bornes'
  if (texte === 'pers./ménage' || texte === 'pers./m�nage') return 'pers./ménage'
  if (texte === 'équipements' || texte === '�quipements') return 'équipements'
  if (texte === '‰/an') return '‰/an'
  if (texte.includes('%')) return '%'
  return 'stations'
}

export function membreDepuisTerritoire(t: Territoire): MembreReference {
  const type = t.type as TypeTerritoire
  return {
    type,
    id: t.territoire,
    nom: t.nom,
    departementId: t.departement ?? (type === 'departement' ? t.territoire : null),
    epciId: type === 'commune' ? t.epci : null,
    classeDensiteCode: t.classe_densite_code ?? null,
    littoralCode: t.littoral_code ?? null,
    aavId: t.aav ?? null,
    aavCategorieCode: t.aav_categorie_code ?? null,
    uuId: t.uu ?? null,
    uuCategorieCode: t.uu_categorie_code ?? null,
    bvId: t.bv ?? null,
    bvCategorieCode: t.bv_categorie_code ?? null,
    zeId: t.ze ?? null,
  }
}

export function membresDepuisReference(reference: readonly Territoire[]): MembreReference[] {
  return reference.map(membreDepuisTerritoire)
}

function coordonneesDesLignes(axes: Readonly<Record<string, readonly string[]>>): Array<Record<string, string>> {
  const noms = Object.keys(axes)
  let lignes: Array<Record<string, string>> = [{}]
  for (const nom of noms) {
    const cles = axes[nom] ?? []
    lignes = lignes.flatMap((ligne) => cles.map((cle) => ({ ...ligne, [nom]: cle })))
  }
  return lignes
}

function valeurPour(
  def: RessourceV2Fixture,
  membre: MembreReference,
  coordonnees: Record<string, string>,
): ValeurCelluleV2 | undefined {
  if (def.valeurs) {
    const calculee = def.valeurs(membre, coordonnees)
    if (calculee !== undefined) return calculee
  }
  const parNiveau = def.parNiveau?.[membre.type]
  if (parNiveau) {
    const entree = parNiveau.find(([id]) => id === membre.id)
    if (entree) return entree[1]
  }
  if (def.parTerritoire) {
    const cleComplete = `${membre.type}:${membre.id}`
    const entree = def.parTerritoire.find(([cle]) => cle === cleComplete || cle === membre.id)
    if (entree) return entree[1]
  }
  return def.valeurParDefaut
}

interface CelluleResolue {
  readonly valeur: number | null
  readonly statut: CelluleStatus
  readonly numerateur: number | null
  readonly denominateur: number | null
}

function resoudreCellule(brut: ValeurCelluleV2 | undefined, composable: boolean): CelluleResolue {
  if (brut === undefined || brut === null) {
    return { valeur: null, statut: 'not_available', numerateur: null, denominateur: null }
  }
  if (typeof brut === 'number') {
    if (!Number.isFinite(brut)) return { valeur: null, statut: 'not_available', numerateur: null, denominateur: null }
    if (composable) return { valeur: brut, statut: 'measured', numerateur: brut, denominateur: 1 }
    return { valeur: brut, statut: 'measured', numerateur: null, denominateur: null }
  }
  const valeur = brut.valeur ?? null
  const numerateur = brut.numerateur ?? (valeur === null ? null : valeur)
  const denominateur = brut.denominateur ?? (numerateur === null ? null : 1)
  const statut = brut.statut ?? (valeur === null && numerateur === null ? 'not_available' : 'measured')
  if (statut === 'measured') {
    if (composable) {
      return {
        valeur: valeur ?? (numerateur !== null && denominateur !== null && denominateur > 0 ? numerateur / denominateur : null),
        statut,
        numerateur,
        denominateur,
      }
    }
    return { valeur: valeur ?? numerateur, statut, numerateur: null, denominateur: null }
  }
  return { valeur: null, statut, numerateur: null, denominateur: null }
}

interface DescripteurBrut {
  readonly resource_id: string
  readonly unit: string
  readonly composable: boolean
  readonly axes: ReadonlyArray<{ readonly name: string; readonly keys: readonly string[] }>
  readonly valid_combinations: ReadonlyArray<Readonly<Record<string, readonly string[]>>> | null
  readonly target_set: string
  readonly sources: readonly SourceDescripteur[]
  readonly source_sets: ReadonlyArray<readonly number[]>
  readonly reference_version: string
  readonly [champ: string]: unknown
}

function descripteurDe(def: RessourceV2Fixture): DescripteurBrut {
  const composable = def.composable ?? true
  const axes = Object.entries(def.axes ?? {}).map(([name, keys]) => ({ name, keys: [...keys] }))
  const sources = (def.sources ?? [SOURCE_DEFAUT]).map(sourceComplete)
  return {
    resource_id: def.id,
    unit: def.unit ?? '%',
    composable,
    axes,
    valid_combinations: def.validCombinations ?? null,
    target_set: 'tous_territoires',
    sources,
    source_sets: def.sourceSets ?? sources.map((_, index) => [index + 1]),
    reference_version: REFERENCE_V2_FIXTURE,
    ...(def.combinaison === undefined ? {} : { combinaison: def.combinaison }),
  }
}

function lignesDe(def: RessourceV2Fixture, membres: readonly MembreReference[]): Array<Record<string, unknown>> {
  const descripteur = descripteurDe(def)
  const coordonnees = coordonneesDesLignes(def.axes ?? {})
  const sourcesSets = descripteur.source_sets
  return coordonnees.map((coordinate) => {
    const cellules = membres.map((membre) => resoudreCellule(valeurPour(def, membre, coordinate), descripteur.composable))
    const statuses = cellules.map((cellule) => cellule.statut)
    const source_set_indexes = membres.map((_, index) => {
      const statut = statuses[index]!
      const jeu = statut === 'measured' ? 1 : Math.min(1, sourcesSets.length)
      return Math.max(1, jeu)
    })
    if (!descripteur.composable) {
      return {
        coordinate,
        values: cellules.map((cellule) => (cellule.statut === 'measured' ? cellule.valeur : null)),
        statuses,
        source_set_indexes,
      }
    }
    return {
      coordinate,
      numerators: cellules.map((cellule) => (cellule.statut === 'measured' ? cellule.numerateur : null)),
      denominators: cellules.map((cellule) => (cellule.statut === 'measured' ? cellule.denominateur : null)),
      statuses,
      source_set_indexes,
    }
  })
}

function reponseJson(corps: unknown, statut = 200): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { 'Content-Type': 'application/json' },
  })
}

export interface OptionsApiV2Fixture {
  readonly reference?: readonly Territoire[]
  /** Référence complète, y compris les niveaux AAV/UU/BV quand la spec en a besoin. */
  readonly membres?: readonly MembreReference[]
  readonly ressources: readonly RessourceV2Fixture[]
  readonly referenceVersion?: string
}

export type FakeFetchV2 = ((entree: string | URL | Request) => Promise<Response>) & {
  readonly mock: { readonly calls: Array<Array<unknown>> }
}

/**
 * Un faux fetch complet pour la couche v2. Chaque appel à `creerApiV2Fixture`
 * rend une fonction `fetch` distincte : la couche garde une session par
 * identité de fetch, donc chaque spec repart d'un cache vide.
 */
export function creerApiV2Fixture(options: OptionsApiV2Fixture): FakeFetchV2 {
  const membres = options.membres
    ? [...options.membres]
    : membresDepuisReference(options.reference ?? [])
  const version = options.referenceVersion ?? REFERENCE_V2_FIXTURE
  const descripteurs = new Map(options.ressources.map((def) => [def.id, descripteurDe(def)]))

  return vi.fn(async (entree: string | URL | Request): Promise<Response> => {
    const url = String(entree)
    if (url === '/api/v2/targets/tous_territoires'
        || url.startsWith('/api/v2/targets/tous_territoires?')) {
      return reponseJson({
        set_id: 'tous_territoires',
        reference_version: version,
        members: membres.map((membre) => ({
          territory_type: membre.type,
          territory_id: membre.id,
          name: membre.nom,
          department_id: membre.departementId,
          epci_id: membre.epciId,
          density_class_code: membre.classeDensiteCode,
          littoral_code: membre.littoralCode,
          aav_id: membre.aavId,
          aav_category_code: membre.aavCategorieCode,
          uu_id: membre.uuId,
          uu_category_code: membre.uuCategorieCode,
          bv_id: membre.bvId,
          bv_category_code: membre.bvCategorieCode,
          ze_id: membre.zeId,
        })),
      })
    }
    if (url === '/api/v2/catalogue') {
      return reponseJson({
        reference_version: version,
        resources: options.ressources.map((def) => {
          const descripteur = descripteurs.get(def.id)!
          const lignes = lignesDe(def, membres)
          return {
            descriptor: descripteur,
            content_hash: 'aa'.repeat(32),
            reference_version: version,
            target_set: 'tous_territoires',
            row_count: lignes.length,
            element_count: lignes.length * membres.length,
            published_at: '2026-12-16T10:00:00+00:00',
          }
        }),
      })
    }
    if (url.startsWith('/api/v2/values/')) {
      const [chemin, requete = ''] = url.split('?')
      const id = decodeURIComponent(chemin!.slice('/api/v2/values/'.length))
      const def = options.ressources.find((ressource) => ressource.id === id)
      const descripteur = descripteurs.get(id)
      if (!def || !descripteur) {
        return reponseJson({ detail: { code: 'resource_not_found', message: `Ressource inconnue : ${id}.` } }, 404)
      }
      let lignes = lignesDe(def, membres)
      const params = new URLSearchParams(requete)
      const cibles = params.getAll('cibles')
      const filtres = [...params.entries()].filter(([axe]) =>
        axe !== 'cibles' && axe !== 'version')
      if (def.refuseEntier && filtres.length === 0) {
        return reponseJson({ detail: { code: 'response_too_large', message: 'Réponse trop grande.' } }, 413)
      }
      if (def.refuseFiltre && filtres.length > 0) {
        return reponseJson({ detail: { code: 'response_too_large', message: 'Réponse filtrée trop grande.' } }, 413)
      }
      for (const [axe, cle] of filtres) {
        lignes = lignes.filter((ligne) => (ligne.coordinate as Record<string, string>)[axe] === cle)
        if (lignes.length === 0) {
          return reponseJson({ detail: { code: 'key_not_found', message: `Clé ${axe} inconnue : ${cle}.` } }, 404)
        }
      }
      if (cibles.length > 0) {
        if (new Set(cibles).size !== cibles.length) {
          return reponseJson({ detail: { code: 'duplicate_target', message: 'Cible répétée.' } }, 422)
        }
        const positions: number[] = []
        for (const cible of cibles) {
          if (def.ciblesAbsentes?.includes(cible)) {
            return reponseJson({
              detail: { code: 'target_not_found', message: `Cible inconnue : ${cible}.` },
            }, 404)
          }
          const position = membres.findIndex((membre) => `${membre.type}:${membre.id}` === cible)
          if (position < 0) {
            return reponseJson({
              detail: { code: 'target_not_found', message: `Cible inconnue : ${cible}.` },
            }, 404)
          }
          positions.push(position)
        }
        lignes = lignes.map((ligne) => {
          const brute = ligne as Record<string, unknown>
          const statuts = brute['statuses'] as unknown[]
          const indexes = brute['source_set_indexes'] as unknown[]
          const valeurs = brute['values'] as unknown[] | undefined
          const numerateurs = brute['numerators'] as unknown[] | undefined
          const denominateurs = brute['denominators'] as unknown[] | undefined
          return {
            ...brute,
            statuses: positions.map((position) => statuts[position]),
            source_set_indexes: positions.map((position) => indexes[position]),
            ...(valeurs === undefined ? {} : { values: positions.map((position) => valeurs[position]) }),
            ...(numerateurs === undefined
              ? {}
              : {
                  numerators: positions.map((position) => numerateurs[position]),
                  denominators: positions.map((position) => (denominateurs ?? [])[position]),
                }),
          }
        })
      }
      return reponseJson({
        resource_id: id,
        content_hash: 'aa'.repeat(32),
        reference_version: version,
        target_set: 'tous_territoires',
        descriptor: descripteur,
        rows: lignes,
        ...(cibles.length > 0 ? { targets: cibles } : {}),
      })
    }
    throw new Error(`URL v2 inattendue : ${url}`)
  }) as unknown as FakeFetchV2
}

/** Une définition de ressource synthétique à partir d'une ressource de découverte. */
export function ressourcesDepuisDecouverte(
  decouverte: ReadonlyArray<{
    readonly resource_id: string
    readonly unit?: string
    readonly cellule?: { readonly coordinates?: ReadonlyArray<{ readonly name: string; readonly values: ReadonlyArray<{ readonly value: string }> }> } | null
  }>,
): Record<string, RessourceV2Fixture> {
  const out: Record<string, RessourceV2Fixture> = {}
  for (const ressource of decouverte) {
    const axes: Record<string, string[]> = {}
    for (const coord of ressource.cellule?.coordinates ?? []) {
      const cles = coord.values.map((valeur) => valeur.value)
      if (cles.length > 0) axes[coord.name] = cles
    }
    out[ressource.resource_id] = {
      id: ressource.resource_id,
      unit: uniteV2DepuisFixture(ressource.unit),
      axes,
      composable: true,
      valeurParDefaut: 0.42,
    }
  }
  return out
}

/**
 * Faux fetch v2 construit depuis une découverte synthétique et des valeurs par
 * ressource (même forme que les anciens doubles `observationCohort`).
 */
export function apiV2DepuisDecouverte(options: {
  readonly reference: readonly Territoire[]
  readonly decouverte: ReadonlyArray<{
    readonly resource_id: string
    readonly unit?: string
    readonly label?: string
    readonly allowed_levels?: readonly string[]
    readonly cellule?: { readonly coordinates?: ReadonlyArray<{ readonly name: string; readonly values: ReadonlyArray<{ readonly value: string }> }> } | null
  }>
  readonly valeurs?: Readonly<Record<string, Partial<RessourceV2Fixture>>>
  readonly ressourcesSupplementaires?: readonly RessourceV2Fixture[]
}): FakeFetchV2 {
  const definitions = ressourcesDepuisDecouverte(options.decouverte)
  for (const [id, surcharge] of Object.entries(options.valeurs ?? {})) {
    definitions[id] = { ...(definitions[id] ?? { id }), ...surcharge, id }
  }
  for (const extra of options.ressourcesSupplementaires ?? []) definitions[extra.id] = extra
  return creerApiV2Fixture({ reference: options.reference, ressources: Object.values(definitions) })
}

export const TYPES_V2: readonly TypeTerritoire[] = TYPES_TERRITOIRE
