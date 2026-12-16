import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  catalogue,
  cleTerritoire,
  ErreurContrat,
  ErreurDelaiDepasse,
  ErreurFiltre,
  ErreurHttp,
  ErreurIntrouvable,
  ErreurReferencePerimee,
  ErreurReponseTropGrande,
  ErreurReseau,
  etatSession,
  reference,
  ressource,
  ressourcePourCibles,
  TYPES_TERRITOIRE,
} from '../donnees'
import { TRANSPORT_DEADLINE_MS } from '../payload/transportDeadline'

const REF = 'ref-2026-1'
const CHEMIN_REFERENCE = '/api/v2/targets/tous_territoires'
const CHEMIN_CATALOGUE = '/api/v2/catalogue'
const CHEMIN_VALEURS = '/api/v2/values'
const cheminReference = (version = REF) =>
  `${CHEMIN_REFERENCE}?version=${encodeURIComponent(version)}`

type SourceBrute = {
  source_id: string
  vintage_id: string
  observation_date: string | null
  publication_date: string | null
  license: string | null
  attribution: string | null
  url: string | null
}

const source = (source_id = 'insee', vintage_id = '2024'): SourceBrute => ({
  source_id,
  vintage_id,
  observation_date: '2024-01-01',
  publication_date: null,
  license: null,
  attribution: null,
  url: `https://example.test/${source_id}`,
})

type ChampsMembre = Partial<Record<string, string | null>>
const membre = (type: string, id: string, nom: string, champs: ChampsMembre = {}) => ({
  territory_type: type,
  territory_id: id,
  name: nom,
  department_id: null,
  epci_id: null,
  density_class_code: null,
  littoral_code: null,
  aav_id: null,
  aav_category_code: null,
  uu_id: null,
  uu_category_code: null,
  bv_id: null,
  bv_category_code: null,
  ze_id: null,
  ...champs,
})

const membresFixture = [
  membre('commune', '29001', 'Alpha', {
    department_id: '29', epci_id: '242900077', density_class_code: '2', littoral_code: 'C',
    aav_id: '042', aav_category_code: '20', uu_id: '29301', uu_category_code: 'C',
    bv_id: '29019', bv_category_code: '00', ze_id: '5303',
  }),
  membre('commune', '29002', 'Beta', {
    department_id: '29', density_class_code: '3', littoral_code: 'NC',
    aav_category_code: '30', uu_category_code: 'H', bv_id: '22119', bv_category_code: '20', ze_id: '5305',
  }),
  membre('epci', '242900077', 'Gamma Agglo', { department_id: '29' }),
  membre('departement', '29', 'Finistère'),
  membre('region', '53', 'Bretagne'),
  membre('aav', '042', 'Aire de Brest (fixture)'),
  membre('uu', '29301', 'Unité de Brest (fixture)'),
  membre('bv', '29019', 'Bassin de Brest (fixture)'),
]

const N = membresFixture.length

const corpsReference = (surcharges: Record<string, unknown> = {}) => ({
  set_id: 'tous_territoires',
  reference_version: REF,
  members: membresFixture,
  ...surcharges,
})

interface OptionsDescripteur {
  composable?: boolean
  unit?: string
  axes?: Array<[string, string[]]>
  sources?: SourceBrute[]
  sourceSets?: number[][]
  targetSet?: string
  ref?: string
  extra?: Record<string, unknown>
}

function descripteur(id: string, options: OptionsDescripteur = {}) {
  const sources = options.sources ?? [source()]
  const targetSet = options.targetSet ?? 'tous_territoires'
  const ref = options.ref ?? REF
  return {
    resource_id: id,
    unit: options.unit ?? (options.composable ? '%' : 'count'),
    composable: options.composable ?? false,
    axes: (options.axes ?? []).map(([name, keys]) => ({ name, keys })),
    valid_combinations: null,
    target_set: targetSet,
    sources,
    source_sets: options.sourceSets ?? [[1]],
    reference_version: ref,
    derivation: {},
    ...(options.extra ?? {}),
  }
}

const HASH_A = 'aa'.repeat(32)
const HASH_B = 'bb'.repeat(32)

function entreeCatalogue(
  id: string,
  options: OptionsDescripteur & { contentHash?: string; rowCount?: number; elementCount?: number } = {},
) {
  const desc = descripteur(id, options)
  return {
    descriptor: desc,
    content_hash: options.contentHash ?? HASH_A,
    reference_version: options.ref ?? REF,
    target_set: options.targetSet ?? 'tous_territoires',
    row_count: options.rowCount ?? 1,
    element_count: options.elementCount ?? N,
    published_at: '2026-12-01T10:30:00+00:00',
  }
}

const corpsCatalogue = (entries: unknown[] = []) => ({
  reference_version: REF,
  resources: entries,
})

function corpsValeurs(
  id: string,
  rows: unknown[],
  options: {
    descriptor?: ReturnType<typeof descripteur>
    contentHash?: string
    ref?: string
    targetSet?: string
    targets?: unknown
  } = {},
) {
  const ref = options.ref ?? REF
  const targetSet = options.targetSet ?? 'tous_territoires'
  return {
    resource_id: id,
    content_hash: options.contentHash ?? HASH_A,
    reference_version: ref,
    target_set: targetSet,
    ...('targets' in options ? { targets: options.targets } : {}),
    descriptor: options.descriptor ?? descripteur(id, { ref, targetSet }),
    rows,
  }
}

const statuts = (measured: number[]) => Array.from({ length: N }, (_, i) =>
  measured.includes(i) ? 'measured' : i === 1 ? 'suppressed' : 'not_available')

const valeursParDefaut = (mesures: Record<number, number>) =>
  Array.from({ length: N }, (_, i) => (i in mesures ? mesures[i]! : null))

const indexSourcesParDefaut = (index = 1) => Array.from({ length: N }, () => index)

const ligneDensite = {
  coordinate: {},
  values: valeursParDefaut({ 0: 12.5, 2: 0, 3: 42, 4: 7 }),
  statuses: statuts([0, 2, 3, 4]),
  source_set_indexes: indexSourcesParDefaut(),
}

const lignePartPassoires = {
  coordinate: {},
  numerators: valeursParDefaut({ 0: 30, 2: 7, 3: 0, 4: 12 }),
  denominators: valeursParDefaut({ 0: 100, 2: 10, 3: 5, 4: 20 }),
  statuses: statuts([0, 2, 3, 4]),
  source_set_indexes: [1, 2, 1, 1, 1, 1, 1, 1],
}

const reponseJson = (corps: unknown, statut = 200): Response =>
  new Response(JSON.stringify(corps), {
    status: statut,
    headers: { 'Content-Type': 'application/json' },
  })

function installerFetch(routes: {
  reference?: () => Response | Promise<Response>
  catalogue?: () => Response | Promise<Response>
  valeurs?: (url: string) => Response | Promise<Response>
}) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit): Promise<Response> => {
    if (url === CHEMIN_REFERENCE || url.startsWith(`${CHEMIN_REFERENCE}?`)) {
      return routes.reference ? routes.reference() : reponseJson(corpsReference())
    }
    if (url === CHEMIN_CATALOGUE) {
      return routes.catalogue ? routes.catalogue() : reponseJson(corpsCatalogue())
    }
    if (url.startsWith(CHEMIN_VALEURS)) {
      if (!routes.valeurs) throw new Error(`Aucune réponse de valeurs prévue pour ${url}`)
      return routes.valeurs(url)
    }
    throw new Error(`URL inattendue : ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const urls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map((call) => call[0] as string)

describe('couche de données v2 — référence et catalogue', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('lit la référence une fois, dans son ordre, avec les appartenances servies', async () => {
    const fetchMock = installerFetch({})

    const [premiere, seconde] = await Promise.all([reference(), reference()])
    expect(premiere).toBe(seconde)
    expect(urls(fetchMock)).toEqual([CHEMIN_CATALOGUE, cheminReference()])
    expect(premiere.set).toBe('tous_territoires')
    expect(premiere.version).toBe(REF)
    expect(premiere.membres.map((m) => m.type)).toEqual([
      'commune', 'commune', 'epci', 'departement', 'region', 'aav', 'uu', 'bv',
    ])
    expect(TYPES_TERRITOIRE).toEqual(['commune', 'epci', 'departement', 'region', 'aav', 'uu', 'bv'])

    const alpha = premiere.parCle.get(cleTerritoire('commune', '29001'))
    expect(alpha).toMatchObject({
      type: 'commune', id: '29001', nom: 'Alpha', departementId: '29', epciId: '242900077',
      classeDensiteCode: '2', littoralCode: 'C', aavId: '042', aavCategorieCode: '20',
      uuId: '29301', uuCategorieCode: 'C', bvId: '29019', bvCategorieCode: '00', zeId: '5303',
    })
    expect(premiere.positionParCle.get(cleTerritoire('bv', '29019'))).toBe(7)

    // A bare code can exist under two types: identity is the (type, id) pair.
    expect(premiere.parCle.get(cleTerritoire('bv', '042'))).toBeUndefined()
    expect(premiere.parCle.get(cleTerritoire('commune', '29001'))?.id).toBe('29001')

    // A settled session reference is never refetched.
    expect(await reference()).toBe(premiere)
    expect(urls(fetchMock)).toEqual([CHEMIN_CATALOGUE, cheminReference()])
  })

  it('décode le catalogue une fois par session et conserve les faits du descripteur', async () => {
    const fetchMock = installerFetch({
      catalogue: () => reponseJson(corpsCatalogue([
        entreeCatalogue('densite', { unit: 'hab/km²' }),
        entreeCatalogue('part_passoires', {
          composable: true,
          sources: [source('dpe', '2026-v1'), source('insee', '2024')],
          sourceSets: [[1, 2], [1]],
          extra: { combinaison: { valeur: 'moyenne' } },
        }),
      ])),
    })

    const [premiere, seconde] = await Promise.all([catalogue(), catalogue()])
    expect(premiere).toBe(seconde)
    expect(urls(fetchMock)).toEqual([CHEMIN_CATALOGUE])
    expect(premiere.referenceVersion).toBe(REF)
    expect(premiere.ressources).toHaveLength(2)

    const densite = premiere.parId.get('densite')
    expect(densite).toMatchObject({
      id: 'densite', contentHash: HASH_A, referenceVersion: REF,
      targetSet: 'tous_territoires', rowCount: 1, elementCount: N,
    })
    expect(densite?.descripteur.unit).toBe('hab/km²')
    const part = premiere.parId.get('part_passoires')!
    expect(part.descripteur.composable).toBe(true)
    expect(part.descripteur.source_sets).toEqual([[1, 2], [1]])
    expect(part.descripteur.sources.map((s) => s.source_id)).toEqual(['dpe', 'insee'])
    expect(part.descripteur.sources.map((s) => s.url)).toEqual([
      'https://example.test/dpe', 'https://example.test/insee',
    ])
    // Unknown future producer facts (here combinaison, #1500) stay verbatim.
    expect(part.descripteur['combinaison']).toEqual({ valeur: 'moyenne' })

    expect(await catalogue()).toBe(premiere)
    expect(urls(fetchMock)).toEqual([CHEMIN_CATALOGUE])
  })

  it('refuse une source dont l’url manque au contrat (#1514)', async () => {
    const sansUrl = source('dpe', '2026-v1')
    delete (sansUrl as Partial<SourceBrute>).url
    installerFetch({
      catalogue: () => reponseJson(corpsCatalogue([
        entreeCatalogue('densite', { sources: [sansUrl] }),
      ])),
    })
    const echec = await catalogue().catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurContrat)
    expect(echec).toMatchObject({ code: 'contrat', chemin: CHEMIN_CATALOGUE })
  })
})

describe('couche de données v2 — lignes alignées des ressources', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('décode une ressource de valeurs en arrays alignés à l’ordre de la référence', async () => {
    const fetchMock = installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [ligneDensite])),
    })

    const lue = await ressource('densite')
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE, cheminReference(), `${CHEMIN_VALEURS}/densite`,
    ])
    expect(lue.id).toBe('densite')
    expect(lue.contentHash).toBe(HASH_A)
    expect(lue.referenceVersion).toBe(REF)
    expect(lue.targetSet).toBe('tous_territoires')
    expect(lue.descripteur.composable).toBe(false)
    expect(lue.lignes).toHaveLength(1)

    const ligne = lue.lignes[0]!
    expect(ligne.type).toBe('valeur')
    expect(ligne.genre).toBe('propre')
    expect(ligne.coordonnees).toEqual({})
    expect(ligne.statuts).toHaveLength(N)
    expect(ligne.indexJeuxSources).toHaveLength(N)
    if (ligne.type !== 'valeur') throw new Error('ligne de valeurs attendue')
    expect(ligne.valeurs).toEqual(valeursParDefaut({ 0: 12.5, 2: 0, 3: 42, 4: 7 }))
    expect(ligne.statuts[0]).toBe('measured')
    expect(ligne.statuts[1]).toBe('suppressed')

    // Reading a value says its kind (Q5: a territory's own published value).
    expect(lue.lecture(0, 0)).toEqual({
      genre: 'propre', statut: 'measured', indexJeuSources: 1,
      composable: false, valeur: 12.5,
    })
    expect(lue.lecture(0, 1)).toEqual({
      genre: 'propre', statut: 'suppressed', indexJeuSources: 1,
      composable: false, valeur: null,
    })
  })

  it('décode une ressource composable en numérateurs, dénominateurs et index de jeux de sources', async () => {
    const fetchMock = installerFetch({
      valeurs: () => reponseJson(corpsValeurs('part_passoires', [lignePartPassoires], {
        descriptor: descripteur('part_passoires', {
          composable: true,
          sources: [source('dpe', '2026-v1'), source('insee', '2024')],
          sourceSets: [[1, 2], [1]],
        }),
      })),
    })

    const lue = await ressource('part_passoires')
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE, cheminReference(), `${CHEMIN_VALEURS}/part_passoires`,
    ])
    const ligne = lue.lignes[0]!
    expect(ligne.type).toBe('composantes')
    expect(ligne.genre).toBe('propre')
    if (ligne.type !== 'composantes') throw new Error('ligne de composantes attendue')
    expect(ligne.numerateurs[0]).toBe(30)
    expect(ligne.denominateurs[0]).toBe(100)
    expect(ligne.indexJeuxSources.slice(0, 3)).toEqual([1, 2, 1])
    expect(ligne.statuts[1]).toBe('suppressed')
    expect(lue.lecture(0, 0)).toEqual({
      genre: 'propre', statut: 'measured', indexJeuSources: 1,
      composable: true, numerateur: 30, denominateur: 100,
    })
    expect(lue.lecture(0, 2)).toEqual({
      genre: 'propre', statut: 'measured', indexJeuSources: 1,
      composable: true, numerateur: 7, denominateur: 10,
    })
  })

  it('décode plusieurs lignes coordonnées dans l’ordre déclaré des axes', async () => {
    const rows = [
      {
        coordinate: { classe_dpe: 'A' },
        values: valeursParDefaut({ 0: 1, 2: 2, 3: 3, 4: 4 }),
        statuses: statuts([0, 2, 3, 4]),
        source_set_indexes: indexSourcesParDefaut(),
      },
      {
        coordinate: { classe_dpe: 'B' },
        values: valeursParDefaut({ 0: 5, 2: 6 }),
        statuses: statuts([0, 2]),
        source_set_indexes: indexSourcesParDefaut(),
      },
    ]
    installerFetch({
      valeurs: () => reponseJson(corpsValeurs('distribution_dpe', rows, {
        descriptor: descripteur('distribution_dpe', { axes: [['classe_dpe', ['A', 'B']]] }),
      })),
    })

    const lue = await ressource('distribution_dpe')
    expect(lue.lignes.map((ligne) => ligne.coordonnees)).toEqual([
      { classe_dpe: 'A' }, { classe_dpe: 'B' },
    ])
    const seconde = lue.lignes[1]!
    if (seconde.type !== 'valeur') throw new Error('ligne de valeurs attendue')
    expect(seconde.valeurs[0]).toBe(5)
    expect(seconde.valeurs[2]).toBe(6)
    expect(seconde.statuts[1]).toBe('suppressed')
    expect(seconde.statuts[2]).toBe('measured')
  })

  it('partage une seule promesse entre demandes concurrentes puis ne redemande plus', async () => {
    let liberer!: () => void
    const attente = new Promise<void>((resolve) => { liberer = resolve })
    const fetchMock = installerFetch({
      valeurs: async () => {
        await attente
        return reponseJson(corpsValeurs('densite', [ligneDensite]))
      },
    })

    const demandes = [ressource('densite'), ressource('densite'), ressource('densite')]
    liberer()
    const lues = await Promise.all(demandes)
    expect(lues[0]).toBe(lues[1])
    expect(lues[1]).toBe(lues[2])
    expect(urls(fetchMock).filter((url) => url.startsWith(CHEMIN_VALEURS))).toEqual([
      `${CHEMIN_VALEURS}/densite`,
    ])
    expect(await ressource('densite')).toBe(lues[0])
    expect(urls(fetchMock).filter((url) => url.startsWith(CHEMIN_VALEURS))).toHaveLength(1)
  })

  it('achemine le filtre AEDAR typequ et cache par couple (ressource, filtre)', async () => {
    const rowsA104 = [{
      coordinate: { typequ: 'A104', statistique: 'min' },
      values: valeursParDefaut({ 0: 10, 2: 11, 3: 12, 4: 13 }),
      statuses: statuts([0, 2, 3, 4]),
      source_set_indexes: indexSourcesParDefaut(),
    }]
    const rowsB207 = [{
      coordinate: { typequ: 'B207', statistique: 'min' },
      values: valeursParDefaut({ 0: 20, 2: 21, 3: 22, 4: 23 }),
      statuses: statuts([0, 2, 3, 4]),
      source_set_indexes: indexSourcesParDefaut(),
    }]
    const aedarDescriptor = descripteur('aedar_distribution', {
      axes: [['typequ', ['A104', 'B207']], ['statistique', ['min', 'max']]],
    })
    const fetchMock = installerFetch({
      valeurs: (url) => reponseJson(corpsValeurs('aedar_distribution', url.includes('B207') ? rowsB207 : rowsA104, {
        descriptor: aedarDescriptor,
      })),
    })

    const [a1, a2] = await Promise.all([
      ressource('aedar_distribution', { typequ: 'A104' }),
      ressource('aedar_distribution', { typequ: 'A104' }),
    ])
    expect(a1).toBe(a2)
    expect(a1.lignes[0]!.coordonnees).toEqual({ typequ: 'A104', statistique: 'min' })
    const b = await ressource('aedar_distribution', { typequ: 'B207' })
    expect(b.lignes[0]!.coordonnees.typequ).toBe('B207')
    expect(urls(fetchMock).filter((url) => url.startsWith(CHEMIN_VALEURS))).toEqual([
      `${CHEMIN_VALEURS}/aedar_distribution?typequ=A104`,
      `${CHEMIN_VALEURS}/aedar_distribution?typequ=B207`,
    ])
  })

  it('refuse une ressource republiée sous l’empreinte épinglée (409 version_perimee) et lève l’état de rechargement', async () => {
    const fetchMock = installerFetch({
      catalogue: () => reponseJson(corpsCatalogue([entreeCatalogue('densite', { contentHash: HASH_A })])),
      valeurs: () => reponseJson({
        detail: {
          code: 'version_perimee',
          message: 'resource is published at another version',
          requested_version: HASH_A,
          current_version: HASH_B,
        },
      }, 409),
    })

    const cat = await catalogue()
    expect(cat.parId.get('densite')?.contentHash).toBe(HASH_A)
    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReferencePerimee)
    expect(echec).toMatchObject({
      code: 'reference_perimee',
      origine: 'http_409',
      statut: 409,
      codeApi: 'version_perimee',
      chemin: `${CHEMIN_VALEURS}/densite?version=${HASH_A}`,
    })
    expect(etatSession().value).toEqual({ referenceVersion: REF, miseAJourRequise: true })
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE, cheminReference(), `${CHEMIN_VALEURS}/densite?version=${HASH_A}`,
    ])
  })
})

describe('couche de données v2 — session épinglée à la référence', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('refuse une réponse d’une autre référence, sans jamais la mélanger, et lève l’état de rechargement', async () => {
    const fetchMock = installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [ligneDensite], { ref: 'ref-2026-2' })),
    })
    const etat = etatSession()

    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReferencePerimee)
    expect(echec).toMatchObject({
      code: 'reference_perimee',
      origine: 'reference_divergente',
      chemin: `${CHEMIN_VALEURS}/densite`,
    })
    expect(etat.value).toEqual({ referenceVersion: REF, miseAJourRequise: true })

    // Once latched, no later call may mix or return cached data.
    await expect(ressource('densite')).rejects.toBeInstanceOf(ErreurReferencePerimee)
    await expect(ressource('une_autre')).rejects.toBeInstanceOf(ErreurReferencePerimee)
    await expect(catalogue()).rejects.toBeInstanceOf(ErreurReferencePerimee)
    await expect(reference()).rejects.toBeInstanceOf(ErreurReferencePerimee)
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE, cheminReference(), `${CHEMIN_VALEURS}/densite`,
    ])
  })

  it('épingle la session à la référence du catalogue et refuse une référence divergente', async () => {
    const fetchMock = installerFetch({
      catalogue: () => reponseJson(corpsCatalogue([
        entreeCatalogue('densite'),
      ])),
      reference: () => reponseJson(corpsReference({ reference_version: 'ref-2026-2' })),
    })
    const etat = etatSession()

    const echec = await reference().catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReferencePerimee)
    expect(echec).toMatchObject({
      origine: 'reference_divergente',
      chemin: cheminReference(),
    })
    expect(etat.value).toEqual({ referenceVersion: REF, miseAJourRequise: true })

    await expect(ressource('densite')).rejects.toBeInstanceOf(ErreurReferencePerimee)
    await expect(catalogue()).rejects.toBeInstanceOf(ErreurReferencePerimee)
    expect(urls(fetchMock)).toEqual([CHEMIN_CATALOGUE, cheminReference()])
  })

  it('refuse un 409 du serveur (référence périmée) et lève le même état de rechargement', async () => {
    const fetchMock = installerFetch({
      valeurs: () => reponseJson({
        detail: {
          code: 'stale_reference',
          message: 'resource is aligned to another reference',
          resource_reference_version: 'ref-old',
          reference_version: 'ref-new',
        },
      }, 409),
    })
    const etat = etatSession()

    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReferencePerimee)
    expect(echec).toMatchObject({
      code: 'reference_perimee',
      origine: 'http_409',
      statut: 409,
      codeApi: 'stale_reference',
      chemin: `${CHEMIN_VALEURS}/densite`,
    })
    expect(etat.value).toEqual({ referenceVersion: REF, miseAJourRequise: true })

    await expect(ressource('densite')).rejects.toBeInstanceOf(ErreurReferencePerimee)
    await expect(reference()).rejects.toBeInstanceOf(ErreurReferencePerimee)
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE, cheminReference(), `${CHEMIN_VALEURS}/densite`,
    ])
  })
})

describe('couche de données v2 — erreurs typées', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('type un 404 de ressource inconnue et un 404 de clé inconnue', async () => {
    installerFetch({
      valeurs: (url) => url.includes('?typequ=ZZZ')
        ? reponseJson({
          detail: {
            code: 'coordinate_not_found',
            message: "axis 'typequ' has no key 'ZZZ'",
            axis: 'typequ',
            key: 'ZZZ',
          },
        }, 404)
        : reponseJson({
          detail: { code: 'resource_not_found', message: "unpublished resource: 'inconnue'" },
        }, 404),
    })

    const ressourceInconnue = await ressource('inconnue').catch((cause: unknown) => cause)
    expect(ressourceInconnue).toBeInstanceOf(ErreurIntrouvable)
    expect(ressourceInconnue).toMatchObject({
      code: 'introuvable', statut: 404, codeApi: 'resource_not_found',
      chemin: `${CHEMIN_VALEURS}/inconnue`,
    })

    const cleInconnue = await ressource('aedar_distribution', { typequ: 'ZZZ' }).catch((cause: unknown) => cause)
    expect(cleInconnue).toBeInstanceOf(ErreurIntrouvable)
    expect(cleInconnue).toMatchObject({
      code: 'introuvable', statut: 404, codeApi: 'coordinate_not_found',
      chemin: `${CHEMIN_VALEURS}/aedar_distribution?typequ=ZZZ`,
    })
  })

  it('type un 413 de limite de taille (AEDAR entière refusée)', async () => {
    installerFetch({
      valeurs: () => reponseJson({
        detail: {
          code: 'response_too_large',
          message: 'Response exceeds the one size limit; filter by a coordinate axis',
          limit_bytes: 33554432,
          rows: 62040,
          elements: 102676200,
          axes: ['typequ', 'horizon', 'mode', 'statistique'],
        },
      }, 413),
    })

    const echec = await ressource('aedar_distribution').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReponseTropGrande)
    expect(echec).toMatchObject({
      code: 'reponse_trop_grande', statut: 413, codeApi: 'response_too_large',
      chemin: `${CHEMIN_VALEURS}/aedar_distribution`,
    })
  })

  it('type un 503 et tout autre refus HTTP, sans jamais rendre un vide silencieux', async () => {
    installerFetch({
      valeurs: () => reponseJson({
        detail: { code: 'database_unavailable', message: 'the v2 database is unavailable' },
      }, 503),
    })
    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurHttp)
    expect(echec).toMatchObject({
      code: 'http', statut: 503, codeApi: 'database_unavailable',
      chemin: `${CHEMIN_VALEURS}/densite`,
    })
  })

  it('type une panne réseau et prouve que la demande suivante est un essai explicite qui réussit', async () => {
    let panne = true
    const fetchMock = installerFetch({
      valeurs: () => {
        if (panne) throw new TypeError('Failed to fetch')
        return reponseJson(corpsValeurs('densite', [ligneDensite]))
      },
    })

    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReseau)
    expect(echec).toMatchObject({ code: 'reseau', chemin: `${CHEMIN_VALEURS}/densite` })

    panne = false
    const lue = await ressource('densite')
    expect(lue.id).toBe('densite')
    expect(urls(fetchMock).filter((url) => url.startsWith(CHEMIN_VALEURS))).toEqual([
      `${CHEMIN_VALEURS}/densite`,
      `${CHEMIN_VALEURS}/densite`,
    ])
  })

  it('borne la lecture par le délai partagé, abandonne le socket et relit sur demande explicite', async () => {
    vi.useFakeTimers()
    try {
      let suspendu = true
      const fetchMock = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
        if (url === CHEMIN_CATALOGUE) return reponseJson(corpsCatalogue())
        if (url === cheminReference()) return reponseJson(corpsReference())
        if (!suspendu) return reponseJson(corpsValeurs('densite', [ligneDensite]))
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort',
            () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
      })
      vi.stubGlobal('fetch', fetchMock)

      const enAttente = ressource('densite').catch((cause: unknown) => cause)
      await vi.advanceTimersByTimeAsync(TRANSPORT_DEADLINE_MS)
      const echec = await enAttente
      expect(echec).toBeInstanceOf(ErreurDelaiDepasse)
      expect(echec).toMatchObject({ code: 'delai_depasse', chemin: `${CHEMIN_VALEURS}/densite` })
      expect(vi.getTimerCount()).toBe(0)
      const signalValeurs = (fetchMock.mock.calls[2]![1] as RequestInit).signal
      expect(signalValeurs?.aborted).toBe(true)

      suspendu = false
      const lue = await ressource('densite')
      expect(lue.id).toBe('densite')
      expect(urls(fetchMock)).toEqual([
        CHEMIN_CATALOGUE, cheminReference(),
        `${CHEMIN_VALEURS}/densite`, `${CHEMIN_VALEURS}/densite`,
      ])
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('refuse une réponse hors contrat : tableau désaligné, lignes vides, statut inconnu ou cellule incohérente', async () => {
    const cas: Array<{ nom: string; rows: unknown[]; options?: { descriptor?: ReturnType<typeof descripteur> } }> = [
      {
        nom: 'tableau désaligné',
        rows: [{
          coordinate: {},
          values: valeursParDefaut({ 0: 12.5, 2: 0, 3: 42, 4: 7 }).slice(0, N - 1),
          statuses: statuts([0, 2, 3, 4]),
          source_set_indexes: indexSourcesParDefaut(),
        }],
      },
      { nom: 'aucune ligne', rows: [] },
      {
        nom: 'statut inconnu',
        rows: [{
          coordinate: {},
          values: valeursParDefaut({ 0: 12.5, 2: 0, 3: 42, 4: 7 }),
          statuses: statuts([0, 2, 3, 4]).map((s, i) => i === 0 ? 'mystere' : s),
          source_set_indexes: indexSourcesParDefaut(),
        }],
      },
      {
        nom: 'cellule mesurée sans valeur',
        rows: [{
          coordinate: {},
          values: valeursParDefaut({ 2: 0, 3: 42, 4: 7 }),
          statuses: statuts([0, 2, 3, 4]),
          source_set_indexes: indexSourcesParDefaut(),
        }],
      },
      {
        nom: 'composante mesurée sans dénominateur',
        rows: [{
          coordinate: {},
          numerators: valeursParDefaut({ 0: 30, 2: 7, 3: 0, 4: 12 }),
          denominators: valeursParDefaut({ 0: 0, 2: 10, 3: 5, 4: 20 }),
          statuses: statuts([0, 2, 3, 4]),
          source_set_indexes: [1, 1, 1, 1, 1, 1, 1, 1],
        }],
        options: {
          descriptor: descripteur('part_passoires', { composable: true, sourceSets: [[1]] }),
        },
      },
    ]

    for (const entree of cas) {
      const id = entree.options?.descriptor?.resource_id ?? 'densite'
      const fetchMock = installerFetch({
        valeurs: () => reponseJson(corpsValeurs(id, entree.rows, entree.options)),
      })
      const echec = await ressource(id).catch((cause: unknown) => cause)
      expect(echec, entree.nom).toBeInstanceOf(ErreurContrat)
      expect(echec, entree.nom).toMatchObject({ code: 'contrat', chemin: `${CHEMIN_VALEURS}/${id}` })
      expect(urls(fetchMock), entree.nom).toEqual([
        CHEMIN_CATALOGUE, cheminReference(), `${CHEMIN_VALEURS}/${id}`,
      ])
    }
  })

  it('refuse une ressource publiée sur un autre ensemble de cibles que la référence de la session', async () => {
    const fetchMock = installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [ligneDensite], { targetSet: 'communes' })),
    })
    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurContrat)
    expect(echec).toMatchObject({ code: 'contrat', chemin: `${CHEMIN_VALEURS}/densite` })
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE, cheminReference(), `${CHEMIN_VALEURS}/densite`,
    ])
  })

  it('refuse des tableaux cohérents entre eux mais plus courts que la référence', async () => {
    const courts = N - 1
    const ligneCourte = {
      coordinate: {},
      values: Array.from({ length: courts }, (_, i) => (i === 0 ? 12.5 : null)),
      statuses: Array.from({ length: courts }, (_, i) => (i === 0 ? 'measured' : 'not_available')),
      source_set_indexes: Array.from({ length: courts }, () => 1),
    }
    installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [ligneCourte])),
    })

    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurContrat)
    expect(echec).toMatchObject({ code: 'contrat', chemin: `${CHEMIN_VALEURS}/densite` })
  })

  it('refuse un filtre vide, réservé ou sans clé non vide, avant toute requête', async () => {
    const fetchMock = installerFetch({})
    await expect(ressource('aedar_distribution', { typequ: '' })).rejects.toBeInstanceOf(ErreurFiltre)
    await expect(ressource('aedar_distribution', { typequ: '' })).rejects.toMatchObject({
      code: 'filtre_invalide', chemin: CHEMIN_VALEURS,
    })
    await expect(ressource('aedar_distribution', {})).rejects.toBeInstanceOf(ErreurFiltre)
    await expect(ressource('aedar_distribution', { cibles: 'commune:29001' })).rejects.toBeInstanceOf(ErreurFiltre)
    await expect(ressource('aedar_distribution', { set: 'tous_territoires' })).rejects.toBeInstanceOf(ErreurFiltre)
    await expect(ressource('aedar_distribution', { version: 'empreinte' })).rejects.toBeInstanceOf(ErreurFiltre)
    await expect(ressource('aedar_distribution', { horizon: 15 } as never)).rejects.toBeInstanceOf(ErreurFiltre)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('achemine le filtre de tout axe déclaré (jamais un seul nom d’axe), un paramètre par axe', async () => {
    const descripteurMulti = descripteur('aedar_distribution', {
      axes: [['typequ', ['A104', 'B207']], ['horizon', ['10', '15']]],
    })
    const ligne = {
      coordinate: { typequ: 'A104', horizon: '15' },
      values: [10, 20, 30, 40, 50, 60, 70, 80],
      statuses: statuts([0, 1, 2, 3, 4, 5, 6, 7]),
      source_set_indexes: indexSourcesParDefaut(),
    }
    const fetchMock = installerFetch({
      valeurs: (url) => reponseJson(corpsValeurs('aedar_distribution', [ligne], {
        descriptor: descripteurMulti,
      }), url.includes('?') ? 200 : 500),
    })
    const lue = await ressource('aedar_distribution', { typequ: 'A104', horizon: '15' })
    expect(lue.lignes[0]!.coordonnees).toEqual({ typequ: 'A104', horizon: '15' })
    expect(urls(fetchMock).at(-1)).toBe(
      `${CHEMIN_VALEURS}/aedar_distribution?horizon=15&typequ=A104`,
    )
  })
})

describe('couche de données v2 — lecture par cibles (ressourcePourCibles, #1521)', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  const cheminCibles = (id: string, cibles: readonly string[], typequ?: string) =>
    `${CHEMIN_VALEURS}/${id}?${cibles.map((c) => `cibles=${encodeURIComponent(c)}`).join('&')}`
    + (typequ === undefined ? '' : `&typequ=${encodeURIComponent(typequ)}`)

  it('lit une seule cible, aligne les tableaux sur elle et expose les cibles lues', async () => {
    const cible = cleTerritoire('commune', '29001')
    const ligne = {
      coordinate: {},
      values: [12.5],
      statuses: ['measured'],
      source_set_indexes: [1],
    }
    const fetchMock = installerFetch({
      valeurs: (url) => reponseJson(url.includes('cibles=')
        ? corpsValeurs('densite', [ligne], { targets: [cible] })
        : corpsValeurs('densite', [ligneDensite])),
    })

    const lue = await ressourcePourCibles('densite', [cible])
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE,
      cheminReference(),
      `${CHEMIN_VALEURS}/densite?cibles=commune%3A29001`,
    ])
    expect(lue.cibles).toEqual([cible])
    expect(lue.lignes[0]!.statuts).toEqual(['measured'])
    expect(lue.lignes[0]!.indexJeuxSources).toEqual([1])
    if (lue.lignes[0]!.type !== 'valeur') throw new Error('ligne de valeurs attendue')
    expect(lue.lignes[0]!.valeurs).toEqual([12.5])
    expect(lue.lecture(0, 0)).toEqual({
      genre: 'propre', statut: 'measured', indexJeuSources: 1,
      composable: false, valeur: 12.5,
    })

    // Whole-resource reads stay the default and cache separately.
    const entiere = await ressource('densite')
    expect(entiere.cibles).toBeNull()
    expect(entiere.lignes[0]!.statuts).toHaveLength(N)
    expect(urls(fetchMock).at(-1)).toBe(`${CHEMIN_VALEURS}/densite`)
  })

  it('conserve l\'ordre des cibles et combine avec le filtre typequ', async () => {
    const cibles = [cleTerritoire('commune', '29002'), cleTerritoire('commune', '29001')]
    const descripteurAedar = descripteur('aedar_distribution', {
      axes: [['typequ', ['A104', 'B207']]],
      sourceSets: [[1], [1]],
    })
    const ligne = {
      coordinate: { typequ: 'A104' },
      values: [null, 10],
      statuses: ['not_available', 'measured'],
      source_set_indexes: [1, 2],
    }
    const fetchMock = installerFetch({
      valeurs: (url) => {
        if (!url.includes('cibles=')) throw new Error(`cibles attendues : ${url}`)
        return reponseJson(corpsValeurs('aedar_distribution', [ligne], {
          descriptor: descripteurAedar, targets: cibles,
        }))
      },
    })

    const lue = await ressourcePourCibles('aedar_distribution', cibles, { typequ: 'A104' })
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE,
      cheminReference(),
      `${CHEMIN_VALEURS}/aedar_distribution?cibles=commune%3A29002&cibles=commune%3A29001&typequ=A104`,
    ])
    expect(lue.cibles).toEqual(cibles)
    expect(lue.lignes[0]!.statuts).toEqual(['not_available', 'measured'])
    expect(lue.lignes[0]!.indexJeuxSources).toEqual([1, 2])
    if (lue.lignes[0]!.type !== 'valeur') throw new Error('ligne de valeurs attendue')
    expect(lue.lignes[0]!.valeurs).toEqual([null, 10])
    expect(lue.lecture(0, 1)).toEqual({
      genre: 'propre', statut: 'measured', indexJeuSources: 2,
      composable: false, valeur: 10,
    })
  })

  it('cache une promesse par (ressource, cibles ordonnées, filtre)', async () => {
    const a = cleTerritoire('commune', '29001')
    const b = cleTerritoire('commune', '29002')
    const ligne = (cibles: readonly string[]) => ({
      coordinate: {},
      values: cibles.map(() => 1),
      statuses: cibles.map(() => 'measured'),
      source_set_indexes: cibles.map(() => 1),
    })
    let liberer!: () => void
    const attente = new Promise<void>((resolve) => { liberer = resolve })
    const fetchMock = installerFetch({
      valeurs: async (url) => {
        const cibles = new URL(url, 'http://x.test').searchParams.getAll('cibles')
        await attente
        return reponseJson(corpsValeurs('densite', [ligne(cibles)], { targets: cibles }))
      },
    })

    const demandes = [
      ressourcePourCibles('densite', [a]),
      ressourcePourCibles('densite', [a]),
      ressourcePourCibles('densite', [a]),
    ]
    liberer()
    const lues = await Promise.all(demandes)
    expect(lues[0]).toBe(lues[1])
    expect(lues[1]).toBe(lues[2])

    const ordreInverse = await ressourcePourCibles('densite', [b, a])
    expect(ordreInverse.cibles).toEqual([b, a])
    const filtree = await ressourcePourCibles('densite', [a], { typequ: 'A104' })
    expect(filtree.cibles).toEqual([a])
    const encore = await ressourcePourCibles('densite', [a])
    expect(encore).toBe(lues[0])

    expect(urls(fetchMock).filter((url) => url.startsWith(CHEMIN_VALEURS))).toEqual([
      cheminCibles('densite', [a]),
      cheminCibles('densite', [b, a]),
      `${cheminCibles('densite', [a])}&typequ=A104`,
    ])
  })

  it('type une cible inconnue en ErreurIntrouvable 404 target_not_found', async () => {
    const cible = 'commune:99999'
    const chemin = cheminCibles('densite', [cible])
    installerFetch({
      valeurs: () => reponseJson({
        detail: {
          code: 'target_not_found', message: "target 'commune:99999' is not a member of target set 'tous_territoires'",
          target: cible, target_set: 'tous_territoires',
        },
      }, 404),
    })

    const echec = await ressourcePourCibles('densite', [cible]).catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurIntrouvable)
    expect(echec).toMatchObject({
      code: 'introuvable', statut: 404, codeApi: 'target_not_found', chemin,
    })
  })

  it('refuse localement une liste vide, un doublon ou une entrée non textuelle, sans requête', async () => {
    const fetchMock = installerFetch({})
    await expect(ressourcePourCibles('densite', [])).rejects.toBeInstanceOf(ErreurFiltre)
    await expect(ressourcePourCibles('densite', ['commune:29001', 'commune:29001'])).rejects.toMatchObject({
      code: 'filtre_invalide', chemin: CHEMIN_VALEURS,
    })
    await expect(ressourcePourCibles('densite', [42 as never])).rejects.toBeInstanceOf(ErreurFiltre)
    await expect(ressourcePourCibles('densite', undefined as never)).rejects.toBeInstanceOf(ErreurFiltre)
    await expect(ressourcePourCibles('densite', ['commune29001'])).rejects.toMatchObject({
      code: 'filtre_invalide', chemin: CHEMIN_VALEURS,
    })
    await expect(ressourcePourCibles('densite', [':29001'])).rejects.toBeInstanceOf(ErreurFiltre)
    await expect(ressourcePourCibles('densite', ['commune:'])).rejects.toBeInstanceOf(ErreurFiltre)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuse une réponse hors contrat : cibles absentes, différentes ou mal alignées', async () => {
    const a = 'commune:29001'
    const b = 'commune:29002'
    const ligne = (longueur: number) => ({
      coordinate: {},
      values: Array.from({ length: longueur }, () => 1),
      statuses: Array.from({ length: longueur }, () => 'measured'),
      source_set_indexes: Array.from({ length: longueur }, () => 1),
    })
    const cas: Array<{
      nom: string
      appliquer: () => Promise<unknown>
      chemin: string
    }> = []

    installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [ligne(2)], { targets: [b, a] })),
    })
    cas.push({
      nom: 'ordre de cibles différent',
      appliquer: () => ressourcePourCibles('densite', [a, b]),
      chemin: cheminCibles('densite', [a, b]),
    })

    installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [ligne(1)])),
    })
    cas.push({
      nom: 'cibles absentes',
      appliquer: () => ressourcePourCibles('densite', [a]),
      chemin: cheminCibles('densite', [a]),
    })

    installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [ligne(1)], { targets: a })),
    })
    cas.push({
      nom: 'cibles non tabulaires',
      appliquer: () => ressourcePourCibles('densite', [a]),
      chemin: cheminCibles('densite', [a]),
    })

    installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [ligne(2)], { targets: [a] })),
    })
    cas.push({
      nom: 'tableaux plus longs que les cibles',
      appliquer: () => ressourcePourCibles('densite', [a]),
      chemin: cheminCibles('densite', [a]),
    })

    installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [ligneDensite], { targets: [a] })),
    })
    cas.push({
      nom: 'targets sur une lecture entière',
      appliquer: () => ressource('densite'),
      chemin: `${CHEMIN_VALEURS}/densite`,
    })

    for (const entree of cas) {
      const echec = await Promise.resolve(entree.appliquer()).catch((cause: unknown) => cause)
      expect(echec, entree.nom).toBeInstanceOf(ErreurContrat)
      expect(echec, entree.nom).toMatchObject({ code: 'contrat', chemin: entree.chemin })
    }
  })

  it('épingle la session à la référence pour une lecture par cibles', async () => {
    const cible = 'commune:29001'
    const chemin = cheminCibles('densite', [cible])
    const fetchMock = installerFetch({
      valeurs: () => reponseJson(corpsValeurs('densite', [], {
        ref: 'ref-2026-2', targets: [cible],
      })),
    })
    const etat = etatSession()

    const echec = await ressourcePourCibles('densite', [cible]).catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReferencePerimee)
    expect(echec).toMatchObject({
      code: 'reference_perimee', origine: 'reference_divergente', chemin,
    })
    expect(etat.value).toEqual({ referenceVersion: REF, miseAJourRequise: true })
    await expect(ressourcePourCibles('densite', [cible])).rejects.toBeInstanceOf(ErreurReferencePerimee)
    expect(urls(fetchMock)).toEqual([CHEMIN_CATALOGUE, cheminReference(), chemin])
  })

  it('oublie la promesse en échec pour qu\'un essai explicite relise', async () => {
    const cible = 'commune:29001'
    let panne = true
    const fetchMock = installerFetch({
      valeurs: () => {
        if (panne) throw new TypeError('Failed to fetch')
        return reponseJson(corpsValeurs('densite', [{
          coordinate: {}, values: [12.5], statuses: ['measured'], source_set_indexes: [1],
        }], { targets: [cible] }))
      },
    })

    const echec = await ressourcePourCibles('densite', [cible]).catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReseau)
    panne = false
    const lue = await ressourcePourCibles('densite', [cible])
    expect(lue.cibles).toEqual([cible])
    expect(urls(fetchMock).filter((url) => url.startsWith(CHEMIN_VALEURS))).toHaveLength(2)
  })
})

describe('couche de données v2 — URLs empreintées et immuables (#1543)', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  const CHEMIN_REF_VERSION = (version: string) =>
    `${CHEMIN_REFERENCE}?version=${encodeURIComponent(version)}`

  it('envoie la version du catalogue sur toute lecture de valeurs (entière, filtrée, par cibles)', async () => {
    const aedarDescriptor = descripteur('aedar_distribution', {
      axes: [['typequ', ['A104', 'B207']]],
    })
    const ligneAedar = {
      coordinate: { typequ: 'A104' },
      values: valeursParDefaut({ 0: 12.5, 2: 0, 3: 42, 4: 7 }),
      statuses: statuts([0, 2, 3, 4]),
      source_set_indexes: indexSourcesParDefaut(),
    }
    const cible = cleTerritoire('commune', '29001')
    const ligneCible = {
      coordinate: {},
      values: [12.5],
      statuses: ['measured'],
      source_set_indexes: [1],
    }
    const fetchMock = installerFetch({
      catalogue: () => reponseJson(corpsCatalogue([
        entreeCatalogue('densite', { contentHash: HASH_A }),
        entreeCatalogue('aedar_distribution', {
          contentHash: HASH_B,
          axes: [['typequ', ['A104', 'B207']]],
        }),
      ])),
      valeurs: (url) => {
        if (url.includes('/aedar_distribution')) {
          return reponseJson(corpsValeurs('aedar_distribution', [ligneAedar], {
            contentHash: HASH_B, descriptor: aedarDescriptor,
          }))
        }
        if (url.includes('cibles=')) {
          return reponseJson(corpsValeurs('densite', [ligneCible], {
            contentHash: HASH_A, targets: [cible],
          }))
        }
        return reponseJson(corpsValeurs('densite', [ligneDensite], {
          contentHash: HASH_A,
        }))
      },
    })

    const entiere = await ressource('densite')
    expect(entiere.contentHash).toBe(HASH_A)
    const cibles = await ressourcePourCibles('densite', [cible])
    expect(cibles.cibles).toEqual([cible])
    const filtree = await ressource('aedar_distribution', { typequ: 'A104' })
    expect(filtree.lignes[0]!.coordonnees).toEqual({ typequ: 'A104' })

    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE,
      CHEMIN_REF_VERSION(REF),
      `${CHEMIN_VALEURS}/densite?version=${HASH_A}`,
      `${CHEMIN_VALEURS}/densite?cibles=${encodeURIComponent(cible)}&version=${HASH_A}`,
      `${CHEMIN_VALEURS}/aedar_distribution?typequ=A104&version=${HASH_B}`,
    ])
  })

  it('lit la référence avec la version du catalogue, puis ne la redemande plus', async () => {
    const fetchMock = installerFetch({})
    const [premiere, seconde] = await Promise.all([reference(), reference()])
    expect(premiere).toBe(seconde)
    expect(urls(fetchMock)).toEqual([CHEMIN_CATALOGUE, CHEMIN_REF_VERSION(REF)])
    expect(await reference()).toBe(premiere)
    expect(urls(fetchMock)).toEqual([CHEMIN_CATALOGUE, CHEMIN_REF_VERSION(REF)])
  })

  it('traite un 409 version_perimee d’une valeur comme l’état de rechargement existant', async () => {
    const chemin = `${CHEMIN_VALEURS}/densite?version=${HASH_A}`
    const fetchMock = installerFetch({
      catalogue: () => reponseJson(corpsCatalogue([
        entreeCatalogue('densite', { contentHash: HASH_A }),
      ])),
      valeurs: () => reponseJson({
        detail: {
          code: 'version_perimee',
          message: 'resource is published at another version',
          requested_version: HASH_A,
          current_version: HASH_B,
        },
      }, 409),
    })
    const etat = etatSession()

    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReferencePerimee)
    expect(echec).toMatchObject({
      code: 'reference_perimee',
      origine: 'http_409',
      statut: 409,
      codeApi: 'version_perimee',
      chemin,
    })
    expect(etat.value).toEqual({ referenceVersion: REF, miseAJourRequise: true })
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE, CHEMIN_REF_VERSION(REF), chemin,
    ])

    await expect(ressource('densite')).rejects.toBeInstanceOf(ErreurReferencePerimee)
    await expect(catalogue()).rejects.toBeInstanceOf(ErreurReferencePerimee)
    expect(urls(fetchMock)).toEqual([
      CHEMIN_CATALOGUE, CHEMIN_REF_VERSION(REF), chemin,
    ])
  })

  it('traite un 409 version_perimee de la référence comme l’état de rechargement existant', async () => {
    const chemin = CHEMIN_REF_VERSION(REF)
    installerFetch({
      reference: () => reponseJson({
        detail: {
          code: 'version_perimee',
          message: 'target set is published on another reference',
          requested_version: 'ref-old',
          current_version: REF,
        },
      }, 409),
    })
    const etat = etatSession()

    const echec = await reference().catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReferencePerimee)
    expect(echec).toMatchObject({
      code: 'reference_perimee',
      origine: 'http_409',
      statut: 409,
      codeApi: 'version_perimee',
      chemin,
    })
    expect(etat.value).toEqual({ referenceVersion: REF, miseAJourRequise: true })
    await expect(reference()).rejects.toBeInstanceOf(ErreurReferencePerimee)
    await expect(ressource('densite')).rejects.toBeInstanceOf(ErreurReferencePerimee)
  })

  it('relit le catalogue en no-cache et sort de la boucle périmée après republication', async () => {
    let republication = false
    const routes = {
      catalogue: () => reponseJson(corpsCatalogue([
        entreeCatalogue('densite', { contentHash: republication ? HASH_B : HASH_A }),
      ])),
      valeurs: (url: string) => {
        if (!republication) {
          return reponseJson(corpsValeurs('densite', [ligneDensite], { contentHash: HASH_A }))
        }
        if (url.includes(`version=${HASH_A}`)) {
          return reponseJson({
            detail: {
              code: 'version_perimee',
              message: 'resource republished',
              requested_version: HASH_A,
              current_version: HASH_B,
            },
          }, 409)
        }
        if (url.includes(`version=${HASH_B}`)) {
          return reponseJson(corpsValeurs('densite', [ligneDensite], { contentHash: HASH_B }))
        }
        throw new Error(`version attendue dans ${url}`)
      },
    }
    const ancienneSession = installerFetch(routes)
    expect((await catalogue()).parId.get('densite')?.contentHash).toBe(HASH_A)
    expect(ancienneSession.mock.calls[0]![1]).toMatchObject({ cache: 'no-cache' })

    republication = true
    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReferencePerimee)
    expect(echec).toMatchObject({
      code: 'reference_perimee',
      origine: 'http_409',
      codeApi: 'version_perimee',
      chemin: `${CHEMIN_VALEURS}/densite?version=${HASH_A}`,
    })
    expect(etatSession().value.miseAJourRequise).toBe(true)
    const appelReference = ancienneSession.mock.calls
      .find(([url]) => String(url).startsWith(CHEMIN_REFERENCE))
    expect(appelReference?.[1]).not.toHaveProperty('cache')

    // A fresh page uses a fresh session identity and revalidates the catalogue.
    const nouvelleSession = installerFetch(routes)
    expect((await catalogue()).parId.get('densite')?.contentHash).toBe(HASH_B)
    const lue = await ressource('densite')
    expect(lue.contentHash).toBe(HASH_B)
    expect(etatSession().value).toEqual({ referenceVersion: REF, miseAJourRequise: false })
    expect(nouvelleSession.mock.calls[0]![1]).toMatchObject({ cache: 'no-cache' })
    expect(urls(nouvelleSession)).toEqual([
      CHEMIN_CATALOGUE,
      CHEMIN_REF_VERSION(REF),
      `${CHEMIN_VALEURS}/densite?version=${HASH_B}`,
    ])
  })
})
