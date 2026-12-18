/**
 * The v2 data layer's decoded contract (#1501).
 *
 * Wire shapes follow API v2 (`api/v2_reads.py`, the Forme commune contract):
 * catalogue, territorial reference and whole-resource values. These types are
 * the app's decoded form of those facts: the reference in its alignment order,
 * and each published resource as rows of aligned arrays (values, or numerators
 * + denominators for a composable resource; Statuts de Cellule; 1-based
 * source-set indexes). Labels, themes and presentation stay app content.
 */

import { isCelluleStatus, porteValeur, type CelluleStatus } from '../payload/celluleStatus'
import { ErreurContrat } from './erreurs'

/** The seven territory types of the living reference (ADR-0053, #1399). */
export const TYPES_TERRITOIRE = [
  'commune', 'epci', 'departement', 'region', 'aav', 'uu', 'bv',
] as const
export type TypeTerritoire = (typeof TYPES_TERRITOIRE)[number]

/** The one identity key of a territory: the pair (type, id), never a bare code. */
export function cleTerritoire(type: TypeTerritoire, id: string): string {
  return `${type}:${id}`
}

export interface MembreReference {
  readonly type: TypeTerritoire
  readonly id: string
  readonly nom: string
  readonly departementId: string | null
  readonly epciId: string | null
  readonly classeDensiteCode: string | null
  readonly littoralCode: string | null
  readonly aavId: string | null
  readonly aavCategorieCode: string | null
  readonly uuId: string | null
  readonly uuCategorieCode: string | null
  readonly bvId: string | null
  readonly bvCategorieCode: string | null
  readonly zeId: string | null
}

export interface Reference {
  /** The target set read: `tous_territoires`. */
  readonly set: string
  readonly version: string
  /** Members in living-reference order: the order every aligned row follows. */
  readonly membres: readonly MembreReference[]
  /** Member lookup by `cleTerritoire(type, id)`. */
  readonly parCle: ReadonlyMap<string, MembreReference>
  /** 0-based position in `membres`, by `cleTerritoire(type, id)`. */
  readonly positionParCle: ReadonlyMap<string, number>
}

export interface AxeDescripteur {
  readonly name: string
  readonly keys: readonly string[]
}

export interface SourceDescripteur {
  readonly source_id: string
  readonly vintage_id: string
  readonly observation_date: string | null
  readonly publication_date: string | null
  readonly license: string | null
  readonly attribution: string | null
  readonly url: string | null
}

/** One block of `valid_combinations`: axis name -> allowed keys, as served. */
export type BlocCombinaisons = Readonly<Record<string, readonly string[]>>

/**
 * The published descriptor, facts only, served verbatim by API v2. Known
 * fields are validated and typed; later producer facts (`derivation`,
 * `combinaison`, ...) stay on the descriptor through the index signature.
 */
export interface Descripteur {
  readonly resource_id: string
  readonly unit: string
  readonly composable: boolean
  readonly axes: readonly AxeDescripteur[]
  readonly valid_combinations: readonly BlocCombinaisons[] | null
  readonly target_set: string
  readonly sources: readonly SourceDescripteur[]
  readonly source_sets: readonly (readonly number[])[]
  readonly reference_version: string
  readonly [champ: string]: unknown
}

export interface EntreeCatalogue {
  readonly id: string
  readonly descripteur: Descripteur
  readonly contentHash: string
  readonly referenceVersion: string
  readonly targetSet: string
  readonly rowCount: number
  readonly elementCount: number
  readonly publishedAt: string
}

export interface Catalogue {
  readonly referenceVersion: string
  readonly ressources: readonly EntreeCatalogue[]
  readonly parId: ReadonlyMap<string, EntreeCatalogue>
}

/**
 * The coordinate filters a resource read sends: declared axis name -> declared
 * key (`?typequ=A104`, `?annee=2023`...). The API accepts one query parameter
 * per declared axis, so the layer imposes no axis name of its own.
 */
export type FiltreRessource = Readonly<Record<string, string>>

/**
 * The kind of a number read through the layer (Q5): whether it is a
 * territory's own published value, or a cohort statistic composed by the law
 * (next ticket) — exact or approximate. Presentation is free to name it.
 */
export const GENRES_NOMBRE = ['propre', 'groupe_exact', 'groupe_approche'] as const
export type GenreNombre = (typeof GENRES_NOMBRE)[number]

/** One cell read through the layer: the kind of its number, never a bare number. */
export type LectureCellule =
  | {
    readonly genre: GenreNombre
    readonly statut: CelluleStatus
    readonly indexJeuSources: number
    readonly composable: false
    readonly valeur: number | null
  }
  | {
    readonly genre: GenreNombre
    readonly statut: CelluleStatus
    readonly indexJeuSources: number
    readonly composable: true
    readonly numerateur: number | null
    readonly denominateur: number | null
  }

interface LigneCommune {
  /** Coordinate values keyed by declared axis name. */
  readonly coordonnees: Readonly<Record<string, string>>
  /** Statut de Cellule per target, aligned to the reference order. */
  readonly statuts: readonly CelluleStatus[]
  /** 1-based index into `descripteur.source_sets`, per target. */
  readonly indexJeuxSources: readonly number[]
  /** Kind of every number of this published row. */
  readonly genre: GenreNombre
}

export interface LigneValeurs extends LigneCommune {
  readonly type: 'valeur'
  /** Non-composable resource: one value per target (null when not measured). */
  readonly valeurs: readonly (number | null)[]
}

export interface LigneComposantes extends LigneCommune {
  readonly type: 'composantes'
  /** Composable resource: the Composantes, one numerator/denominator per target. */
  readonly numerateurs: readonly (number | null)[]
  readonly denominateurs: readonly (number | null)[]
}

export type LigneRessource = LigneValeurs | LigneComposantes

export interface RessourceLue {
  readonly id: string
  readonly contentHash: string
  readonly referenceVersion: string
  readonly targetSet: string
  readonly descripteur: Descripteur
  /**
   * The ordered target keys (`cleTerritoire`) requested through
   * `ressourcePourCibles`, or null for a whole-resource read. When present,
   * every aligned array of `lignes` is aligned to this list in this order
   * (not to the reference order); when null, arrays align to the reference.
   */
  readonly cibles: readonly string[] | null
  /** Rows in declared axis-key order; each array is aligned to `cibles`, else the reference. */
  readonly lignes: readonly LigneRessource[]
  /** Read one target's cell in one row through the layer's kind contract. */
  lecture(ligneIndex: number, position: number): LectureCellule
}

// --- Decoders --------------------------------------------------------------

type Brut = Record<string, unknown>

const estObjet = (valeur: unknown): valeur is Brut =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)

/** The reference version of any v2 response payload; the one parser for layer and Worker (#1561). */
export function lireVersionBrute(brut: unknown, chemin: string): string {
  if (!estObjet(brut)) throw new ErreurContrat(chemin, 'Réponse v2 inattendue : objet attendu.')
  const version = brut['reference_version']
  if (typeof version !== 'string' || version.length === 0) {
    throw new ErreurContrat(chemin, 'Réponse v2 sans reference_version.')
  }
  return version
}

function exiger(condition: unknown, chemin: string, message: string): asserts condition {
  if (!condition) throw new ErreurContrat(chemin, message)
}

function objetBrut(valeur: unknown, chemin: string, contexte: string): Brut {
  exiger(estObjet(valeur), chemin, `${contexte} : objet attendu.`)
  return valeur
}

function chaineNonVide(valeur: unknown, chemin: string, champ: string): string {
  exiger(typeof valeur === 'string' && valeur.length > 0, chemin, `${champ} doit être une chaîne non vide.`)
  return valeur
}

function chaineOuNull(valeur: unknown, chemin: string, champ: string): string | null {
  exiger(valeur === null || typeof valeur === 'string', chemin, `${champ} doit être une chaîne ou null.`)
  return valeur
}

function entierNonNegatif(valeur: unknown, chemin: string, champ: string): number {
  exiger(
    typeof valeur === 'number' && Number.isInteger(valeur) && valeur >= 0,
    chemin,
    `${champ} doit être un entier positif ou nul.`,
  )
  return valeur
}

function lireTypeTerritoire(valeur: unknown, chemin: string, champ: string): TypeTerritoire {
  exiger(
    typeof valeur === 'string' && (TYPES_TERRITOIRE as readonly string[]).includes(valeur),
    chemin,
    `${champ} doit être l'un de ${TYPES_TERRITOIRE.join(' | ')}.`,
  )
  return valeur as TypeTerritoire
}

/** The reference endpoint payload -> the app's territory reference. */
export function decoderReference(brut: unknown, chemin: string): Reference {
  const racine = objetBrut(brut, chemin, 'Référence territoriale')
  const set = chaineNonVide(racine['set_id'], chemin, 'set_id')
  exiger(set === 'tous_territoires', chemin, `Jeu de cibles inattendu : ${set}.`)
  const version = chaineNonVide(racine['reference_version'], chemin, 'reference_version')
  const membresBruts = racine['members']
  exiger(Array.isArray(membresBruts), chemin, 'members doit être un tableau.')

  const champsMembre = [
    'territory_type', 'territory_id', 'name', 'department_id', 'epci_id',
    'density_class_code', 'littoral_code', 'aav_id', 'aav_category_code',
    'uu_id', 'uu_category_code', 'bv_id', 'bv_category_code', 'ze_id',
  ] as const
  const membres: MembreReference[] = []
  const parCle = new Map<string, MembreReference>()
  const positionParCle = new Map<string, number>()

  membresBruts.forEach((candidat, index) => {
    const membre = objetBrut(candidat, chemin, `members[${index}]`)
    for (const champ of champsMembre) {
      exiger(Object.prototype.hasOwnProperty.call(membre, champ), chemin, `members[${index}].${champ} est absent.`)
    }
    const type = lireTypeTerritoire(membre['territory_type'], chemin, `members[${index}].territory_type`)
    const id = chaineNonVide(membre['territory_id'], chemin, `members[${index}].territory_id`)
    const nom = chaineNonVide(membre['name'], chemin, `members[${index}].name`)
    const cle = cleTerritoire(type, id)
    exiger(!parCle.has(cle), chemin, `Membre en double dans la référence : ${cle}.`)
    const decode: MembreReference = {
      type,
      id,
      nom,
      departementId: chaineOuNull(membre['department_id'], chemin, `members[${index}].department_id`),
      epciId: chaineOuNull(membre['epci_id'], chemin, `members[${index}].epci_id`),
      classeDensiteCode: chaineOuNull(membre['density_class_code'], chemin, `members[${index}].density_class_code`),
      littoralCode: chaineOuNull(membre['littoral_code'], chemin, `members[${index}].littoral_code`),
      aavId: chaineOuNull(membre['aav_id'], chemin, `members[${index}].aav_id`),
      aavCategorieCode: chaineOuNull(membre['aav_category_code'], chemin, `members[${index}].aav_category_code`),
      uuId: chaineOuNull(membre['uu_id'], chemin, `members[${index}].uu_id`),
      uuCategorieCode: chaineOuNull(membre['uu_category_code'], chemin, `members[${index}].uu_category_code`),
      bvId: chaineOuNull(membre['bv_id'], chemin, `members[${index}].bv_id`),
      bvCategorieCode: chaineOuNull(membre['bv_category_code'], chemin, `members[${index}].bv_category_code`),
      zeId: chaineOuNull(membre['ze_id'], chemin, `members[${index}].ze_id`),
    }
    membres.push(decode)
    parCle.set(cle, decode)
    positionParCle.set(cle, index)
  })

  return { set, version, membres, parCle, positionParCle }
}

function decoderDescripteur(brut: unknown, chemin: string): Descripteur {
  const d = objetBrut(brut, chemin, 'descripteur')
  const resourceId = chaineNonVide(d['resource_id'], chemin, 'descriptor.resource_id')
  const unit = chaineNonVide(d['unit'], chemin, 'descriptor.unit')
  exiger(typeof d['composable'] === 'boolean', chemin, 'descriptor.composable doit être un booléen.')
  const composable = d['composable']

  const axesBruts = d['axes']
  exiger(Array.isArray(axesBruts), chemin, 'descriptor.axes doit être un tableau.')
  const axes: AxeDescripteur[] = axesBruts.map((candidat, index) => {
    const axe = objetBrut(candidat, chemin, `descriptor.axes[${index}]`)
    exiger(
      Object.keys(axe).length === 2 && 'name' in axe && 'keys' in axe,
      chemin,
      `descriptor.axes[${index}] doit porter exactement name et keys.`,
    )
    const name = chaineNonVide(axe['name'], chemin, `descriptor.axes[${index}].name`)
    const keysBrutes = axe['keys']
    exiger(
      Array.isArray(keysBrutes) && keysBrutes.length > 0,
      chemin,
      `descriptor.axes[${index}].keys doit être un tableau non vide.`,
    )
    const keys = keysBrutes.map((key, position) =>
      chaineNonVide(key, chemin, `descriptor.axes[${index}].keys[${position}]`))
    exiger(new Set(keys).size === keys.length, chemin, `descriptor.axes[${index}].keys contient un doublon.`)
    return { name, keys }
  })
  exiger(
    new Set(axes.map((axe) => axe.name)).size === axes.length,
    chemin,
    'descriptor.axes contient un axe en double.',
  )
  const clesParAxe = new Map(axes.map((axe) => [axe.name, new Set(axe.keys)]))

  const combinaisonsBrutes = d['valid_combinations']
  let validCombinations: readonly BlocCombinaisons[] | null = null
  if (combinaisonsBrutes !== null) {
    exiger(
      Array.isArray(combinaisonsBrutes),
      chemin,
      'descriptor.valid_combinations doit être null ou un tableau.',
    )
    validCombinations = combinaisonsBrutes.map((candidat, index) => {
      const bloc = objetBrut(candidat, chemin, `descriptor.valid_combinations[${index}]`)
      const decode: Record<string, readonly string[]> = {}
      for (const [nomAxe, clesBrutes] of Object.entries(bloc)) {
        const declaraison = clesParAxe.get(nomAxe)
        exiger(declaraison !== undefined, chemin, `descriptor.valid_combinations[${index}] nomme un axe inconnu : ${nomAxe}.`)
        exiger(
          Array.isArray(clesBrutes) && clesBrutes.every((cle) => typeof cle === 'string' && declaraison.has(cle)),
          chemin,
          `descriptor.valid_combinations[${index}].${nomAxe} doit lister des clés déclarées.`,
        )
        decode[nomAxe] = clesBrutes as string[]
      }
      return decode
    })
  }

  const targetSet = chaineNonVide(d['target_set'], chemin, 'descriptor.target_set')
  const sourcesBrutes = d['sources']
  exiger(
    Array.isArray(sourcesBrutes) && sourcesBrutes.length > 0,
    chemin,
    'descriptor.sources doit être un tableau non vide.',
  )
  const champsSource = [
    'source_id', 'vintage_id', 'observation_date', 'publication_date', 'license', 'attribution', 'url',
  ] as const
  const sources: SourceDescripteur[] = sourcesBrutes.map((candidat, index) => {
    const source = objetBrut(candidat, chemin, `descriptor.sources[${index}]`)
    exiger(
      Object.keys(source).length === champsSource.length &&
        champsSource.every((champ) => Object.prototype.hasOwnProperty.call(source, champ)),
      chemin,
      `descriptor.sources[${index}] doit porter exactement ${champsSource.join(', ')}.`,
    )
    return {
      source_id: chaineNonVide(source['source_id'], chemin, `descriptor.sources[${index}].source_id`),
      vintage_id: chaineNonVide(source['vintage_id'], chemin, `descriptor.sources[${index}].vintage_id`),
      observation_date: chaineOuNull(source['observation_date'], chemin, `descriptor.sources[${index}].observation_date`),
      publication_date: chaineOuNull(source['publication_date'], chemin, `descriptor.sources[${index}].publication_date`),
      license: chaineOuNull(source['license'], chemin, `descriptor.sources[${index}].license`),
      attribution: chaineOuNull(source['attribution'], chemin, `descriptor.sources[${index}].attribution`),
      url: chaineOuNull(source['url'], chemin, `descriptor.sources[${index}].url`),
    }
  })

  const jeuxBruts = d['source_sets']
  exiger(
    Array.isArray(jeuxBruts) && jeuxBruts.length > 0,
    chemin,
    'descriptor.source_sets doit être un tableau non vide.',
  )
  const sourceSets = jeuxBruts.map((candidat, index) => {
    exiger(
      Array.isArray(candidat) && candidat.length > 0,
      chemin,
      `descriptor.source_sets[${index}] doit être un tableau non vide.`,
    )
    return (candidat as unknown[]).map((entree, position) => {
      exiger(
        typeof entree === 'number' && Number.isInteger(entree) && entree >= 1 && entree <= sources.length,
        chemin,
        `descriptor.source_sets[${index}][${position}] doit désigner une source déclarée.`,
      )
      return entree
    })
  })

  const referenceVersion = chaineNonVide(d['reference_version'], chemin, 'descriptor.reference_version')

  return {
    ...d,
    resource_id: resourceId,
    unit,
    composable,
    axes,
    valid_combinations: validCombinations,
    target_set: targetSet,
    sources,
    source_sets: sourceSets,
    reference_version: referenceVersion,
  }
}

/** The catalogue endpoint payload -> entries keyed by resource id. */
export function decoderCatalogue(brut: unknown, chemin: string): Catalogue {
  const racine = objetBrut(brut, chemin, 'Catalogue v2')
  const referenceVersion = chaineNonVide(racine['reference_version'], chemin, 'reference_version')
  const ressourcesBrutes = racine['resources']
  exiger(Array.isArray(ressourcesBrutes), chemin, 'resources doit être un tableau.')
  const parId = new Map<string, EntreeCatalogue>()
  const ressources = ressourcesBrutes.map((candidat, index) => {
    const entree = objetBrut(candidat, chemin, `resources[${index}]`)
    const descripteur = decoderDescripteur(entree['descriptor'], chemin)
    const contentHash = chaineNonVide(entree['content_hash'], chemin, `resources[${index}].content_hash`)
    const referenceVersionEntree = chaineNonVide(entree['reference_version'], chemin, `resources[${index}].reference_version`)
    const targetSet = chaineNonVide(entree['target_set'], chemin, `resources[${index}].target_set`)
    const rowCount = entierNonNegatif(entree['row_count'], chemin, `resources[${index}].row_count`)
    const elementCount = entierNonNegatif(entree['element_count'], chemin, `resources[${index}].element_count`)
    const publishedAt = chaineNonVide(entree['published_at'], chemin, `resources[${index}].published_at`)
    exiger(
      descripteur.reference_version === referenceVersionEntree,
      chemin,
      `resources[${index}] : le descripteur et l'entrée ne portent pas la même référence.`,
    )
    exiger(
      descripteur.target_set === targetSet,
      chemin,
      `resources[${index}] : le descripteur et l'entrée ne portent pas le même ensemble de cibles.`,
    )
    exiger(!parId.has(descripteur.resource_id), chemin, `Ressource en double dans le catalogue : ${descripteur.resource_id}.`)
    const decode: EntreeCatalogue = {
      id: descripteur.resource_id,
      descripteur,
      contentHash,
      referenceVersion: referenceVersionEntree,
      targetSet,
      rowCount,
      elementCount,
      publishedAt,
    }
    parId.set(decode.id, decode)
    return decode
  })
  return { referenceVersion, ressources, parId }
}

function decoderNombres(
  valeur: unknown,
  longueur: number,
  chemin: string,
  champ: string,
): readonly (number | null)[] {
  exiger(Array.isArray(valeur), chemin, `${champ} doit être un tableau.`)
  exiger(valeur.length === longueur, chemin, `${champ} et statuses n'ont pas la même longueur.`)
  return valeur.map((entree, index) => {
    exiger(
      entree === null || (typeof entree === 'number' && Number.isFinite(entree)),
      chemin,
      `${champ}[${index}] doit être un nombre fini ou null.`,
    )
    return entree as number | null
  })
}

function decoderStatuts(
  valeur: unknown,
  chemin: string,
  longueurAttendue: number | undefined,
): readonly CelluleStatus[] {
  exiger(Array.isArray(valeur) && valeur.length > 0, chemin, 'statuses doit être un tableau non vide.')
  if (longueurAttendue !== undefined) {
    exiger(
      valeur.length === longueurAttendue,
      chemin,
      `Les arrays alignés portent ${valeur.length} cibles au lieu des ${longueurAttendue} attendues.`,
    )
  }
  return valeur.map((statut, index) => {
    exiger(isCelluleStatus(statut), chemin, `Statut de Cellule invalide : ${String(statut)} (position ${index}).`)
    return statut
  })
}

export interface OptionsDecoderRessource {
  readonly id: string
  readonly chemin: string
  /** The session reference's target set and size, to pin the alignment order. */
  readonly referenceSet: string
  readonly tailleReference: number
  /** Requested target keys of a `ressourcePourCibles` read, in request order. */
  readonly cibles?: readonly string[]
}

/** The values endpoint payload -> decoded aligned rows for one resource read. */
export function decoderRessourceLue(
  brut: unknown,
  options: OptionsDecoderRessource,
): RessourceLue {
  const { id, chemin } = options
  const racine = objetBrut(brut, chemin, `Valeurs de ${id}`)
  const resourceId = chaineNonVide(racine['resource_id'], chemin, 'resource_id')
  exiger(resourceId === id, chemin, `La ressource renvoyée (${resourceId}) ne correspond pas à ${id}.`)
  const contentHash = chaineNonVide(racine['content_hash'], chemin, 'content_hash')
  const referenceVersion = chaineNonVide(racine['reference_version'], chemin, 'reference_version')
  const targetSet = chaineNonVide(racine['target_set'], chemin, 'target_set')
  const descripteur = decoderDescripteur(racine['descriptor'], chemin)
  exiger(descripteur.resource_id === resourceId, chemin, 'Le descripteur ne porte pas l\'identité de la ressource.')
  exiger(
    descripteur.reference_version === referenceVersion,
    chemin,
    'Le descripteur et la réponse ne portent pas la même référence.',
  )
  exiger(
    descripteur.target_set === targetSet,
    chemin,
    'Le descripteur et la réponse ne portent pas le même ensemble de cibles.',
  )

  const lignesBrutes = racine['rows']
  exiger(Array.isArray(lignesBrutes) && lignesBrutes.length > 0, chemin, 'rows doit être un tableau non vide.')
  const axesParNom = new Map(descripteur.axes.map((axe) => [axe.name, new Set(axe.keys)]))
  exiger(
    targetSet === options.referenceSet,
    chemin,
    `La ressource ${resourceId} est publiée sur l'ensemble de cibles ${targetSet}, la session lit ${options.referenceSet}.`,
  )

  // `targets` echoes the requested cibles in request order (#1521); absent on
  // a whole-resource read, where arrays align to the whole reference.
  const ciblesAttendues = options.cibles ?? null
  const ciblesBrutes = racine['targets']
  let cibles: readonly string[] | null
  if (ciblesAttendues === null) {
    exiger(
      ciblesBrutes === undefined || ciblesBrutes === null,
      chemin,
      'targets ne doit pas être renseigné pour une lecture entière de la ressource.',
    )
    cibles = null
  } else {
    exiger(
      Array.isArray(ciblesBrutes),
      chemin,
      'targets doit être un tableau aligné sur les cibles demandées.',
    )
    exiger(
      ciblesBrutes.length === ciblesAttendues.length &&
        ciblesBrutes.every((cible, index) => cible === ciblesAttendues[index]),
      chemin,
      'La réponse ne renvoie pas les cibles demandées dans l\'ordre demandé.',
    )
    cibles = [...ciblesAttendues]
  }
  const longueurAttendue = cibles === null ? options.tailleReference : cibles.length

  const lignes: LigneRessource[] = lignesBrutes.map((candidat, index) => {
    const ligne = objetBrut(candidat, chemin, `rows[${index}]`)
    const coordonneesBrutes = objetBrut(ligne['coordinate'], chemin, `rows[${index}].coordinate`)
    exiger(
      Object.keys(coordonneesBrutes).length === descripteur.axes.length,
      chemin,
      `rows[${index}].coordinate ne porte pas exactement les axes déclarés.`,
    )
    const coordonnees: Record<string, string> = {}
    for (const axe of descripteur.axes) {
      const cle = coordonneesBrutes[axe.name]
      exiger(
        typeof cle === 'string' && axesParNom.get(axe.name)?.has(cle) === true,
        chemin,
        `rows[${index}].coordinate.${axe.name} n'est pas une clé déclarée.`,
      )
      coordonnees[axe.name] = cle
    }
    const statuts = decoderStatuts(ligne['statuses'], chemin, longueurAttendue)
    const indexesBrutes = ligne['source_set_indexes']
    exiger(
      Array.isArray(indexesBrutes) && indexesBrutes.length === statuts.length,
      chemin,
      `rows[${index}].source_set_indexes doit suivre la longueur de statuses.`,
    )
    const indexJeuxSources = indexesBrutes.map((indexSource, position) => {
      exiger(
        typeof indexSource === 'number' &&
          Number.isInteger(indexSource) &&
          indexSource >= 1 &&
          indexSource <= descripteur.source_sets.length,
        chemin,
        `rows[${index}].source_set_indexes[${position}] doit désigner un jeu de sources déclaré.`,
      )
      return indexSource
    })

    if (descripteur.composable) {
      const numerateurs = decoderNombres(ligne['numerators'], statuts.length, chemin, `rows[${index}].numerators`)
      const denominateurs = decoderNombres(ligne['denominators'], statuts.length, chemin, `rows[${index}].denominators`)
      for (let position = 0; position < statuts.length; position += 1) {
        if (porteValeur(statuts[position])) {
          exiger(
            numerateurs[position] !== null &&
              denominateurs[position] !== null &&
              denominateurs[position]! > 0,
            chemin,
            `rows[${index}] position ${position} : une cellule mesurée exige un numérateur et un dénominateur > 0.`,
          )
        } else {
          exiger(
            numerateurs[position] === null && denominateurs[position] === null,
            chemin,
            `rows[${index}] position ${position} : une cellule non mesurée n'a aucun nombre.`,
          )
        }
      }
      return {
        type: 'composantes',
        coordonnees,
        numerateurs,
        denominateurs,
        statuts,
        indexJeuxSources,
        genre: 'propre',
      }
    }

    const valeurs = decoderNombres(ligne['values'], statuts.length, chemin, `rows[${index}].values`)
    for (let position = 0; position < statuts.length; position += 1) {
      if (porteValeur(statuts[position])) {
        exiger(
          valeurs[position] !== null,
          chemin,
          `rows[${index}] position ${position} : une cellule mesurée exige une valeur finie.`,
        )
      } else {
        exiger(
          valeurs[position] === null,
          chemin,
          `rows[${index}] position ${position} : une cellule non mesurée n'a aucune valeur.`,
        )
      }
    }
    return {
      type: 'valeur',
      coordonnees,
      valeurs,
      statuts,
      indexJeuxSources,
      genre: 'propre',
    }
  })

  return attacherLectureRessource({
    id: resourceId,
    contentHash,
    referenceVersion,
    targetSet,
    descripteur,
    cibles,
    lignes,
  })
}

/** The decoded value fields of a resource read (everything but its read helper). */
export type RessourceLueDonnees = Omit<RessourceLue, 'lecture'>

/**
 * Re-attaches the layer's read helper to decoded resource data: the decoder
 * calls it too, and a payload decoded off the main thread (#1561) arrives
 * without functions and is completed here.
 */
export function attacherLectureRessource(lue: RessourceLueDonnees): RessourceLue {
  const { id: resourceId, lignes } = lue
  return {
    ...lue,
    lecture(ligneIndex: number, position: number): LectureCellule {
      const ligne = lignes[ligneIndex]
      if (ligne === undefined) {
        throw new RangeError(`Ligne ${ligneIndex} absente de la ressource ${resourceId}.`)
      }
      const statut = ligne.statuts[position]
      const indexJeuSources = ligne.indexJeuxSources[position]
      if (statut === undefined || indexJeuSources === undefined) {
        throw new RangeError(`Position ${position} absente de la ligne ${ligneIndex} de la ressource ${resourceId}.`)
      }
      if (ligne.type === 'valeur') {
        return {
          genre: ligne.genre,
          statut,
          indexJeuSources,
          composable: false,
          valeur: ligne.valeurs[position] ?? null,
        }
      }
      return {
        genre: ligne.genre,
        statut,
        indexJeuSources,
        composable: true,
        numerateur: ligne.numerateurs[position] ?? null,
        denominateur: ligne.denominateurs[position] ?? null,
      }
    },
  }
}
