import { afterEach, describe, expect, it, vi } from 'vitest'

import { territoiresDepuisReference } from '../contenu/decouverteV2'
import { decoderReference } from '../donnees/contrat'
import { creerMagasinPayload } from '../payload/usePayload'
import { trouverTerritoire } from '../payload/selectors'
import type { Payload, Territoire } from '../payload/types'
import { rechercherTerritoires } from '../search/recherche'

const REF = 'ref-territoires-v2'

const membre = (type: string, id: string, nom: string, champs: Record<string, unknown> = {}) => ({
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
  membre('commune', '22004', 'Bégard', {
    department_id: '22', epci_id: '200069391', density_class_code: '5', littoral_code: 'NC',
    aav_id: '042', aav_category_code: '30', uu_id: '22101', uu_category_code: 'H',
    bv_id: '22042', bv_category_code: '20', ze_id: '5305',
  }),
  membre('commune', '29083', 'Île-de-Sein', {
    department_id: '29', epci_id: null, density_class_code: '7', littoral_code: 'C',
  }),
  membre('epci', '200069391', 'CC Guingamp-Paimpol Agglomération', { department_id: '22' }),
  membre('departement', '22', "Côtes-d'Armor"),
  membre('region', '53', 'Bretagne'),
  membre('aav', '042', 'Aire de Guingamp'),
  membre('uu', '22101', 'Unité de Guingamp'),
]

function referenceFixture() {
  return decoderReference({
    set_id: 'tous_territoires',
    reference_version: REF,
    members: membresFixture,
  }, '/api/v2/targets/tous_territoires')
}

const reponseJson = (corps: unknown) => new Response(JSON.stringify(corps), {
  status: 200,
  headers: { 'content-type': 'application/json' },
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('référence territoriale v2 — projection Territoire et lecteurs (#1507)', () => {
  it('conserve l’ordre, les libellés accentués et les types administratifs du référentiel', () => {
    const territoires = territoiresDepuisReference(referenceFixture())

    expect(territoires.map((t) => [t.territoire, t.type, t.nom])).toEqual([
      ['22004', 'commune', 'Bégard'],
      ['29083', 'commune', 'Île-de-Sein'],
      ['200069391', 'epci', 'CC Guingamp-Paimpol Agglomération'],
      ['22', 'departement', "Côtes-d'Armor"],
      ['53', 'region', 'Bretagne'],
    ])
    expect(territoires[0]).toMatchObject({
      departement: '22', epci: '200069391',
      classe_densite_code: '5', classe_densite_libelle_insee: 'Bourgs ruraux',
      classe_densite_libelle_public: 'bourgs ruraux bretons',
      littoral_code: 'NC',
      aav: '042', aav_categorie_code: '30', uu: '22101', uu_categorie_code: 'H',
      bv: '22042', bv_categorie_code: '20', ze: '5305',
    })
    expect(territoires[1]).toMatchObject({
      departement: '29', epci: null, littoral_code: 'C',
      classe_densite_code: '7', classe_densite_libelle_insee: 'Rural à habitat très dispersé',
    })
    expect(territoires[3]).toMatchObject({ departement: '22', epci: null, littoral_code: null })
    expect(territoires[4]).toMatchObject({ departement: null, epci: null })
  })

  it('alimente usePayload et les lecteurs (recherche, trouverTerritoire) depuis reference()', async () => {
    const urls: string[] = []
    const fetchMock = vi.fn(async (url: string) => {
      urls.push(url)
      if (url === '/api/v2/catalogue') {
        return reponseJson({ reference_version: REF, resources: [] })
      }
      if (url.startsWith('/api/v2/targets/tous_territoires?')) {
        expect(url).toBe(`/api/v2/targets/tous_territoires?version=${REF}`)
        return reponseJson({
          set_id: 'tous_territoires',
          reference_version: REF,
          members: membresFixture,
        })
      }
      throw new Error(`URL inattendue : ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const magasin = creerMagasinPayload(null)
    magasin.demarrer(['territoires'])
    await magasin.etats.get('territoires')!.promesse
    await new Promise((resolve) => setTimeout(resolve, 0))

    const payload = magasin.payload.value as Payload
    expect(payload.territoires.map((t: Territoire) => t.nom)).toEqual([
      'Bégard', 'Île-de-Sein', 'CC Guingamp-Paimpol Agglomération', "Côtes-d'Armor", 'Bretagne',
    ])
    expect(urls).toEqual([
      '/api/v2/catalogue',
      `/api/v2/targets/tous_territoires?version=${REF}`,
    ])
    expect(trouverTerritoire(payload, '22004')?.nom).toBe('Bégard')
    expect(trouverTerritoire(payload, '53')?.nom).toBe('Bretagne')
    expect(rechercherTerritoires(payload.territoires, 'begard', 10).map((t) => t.nom)).toEqual(['Bégard'])
  })

  it('mappe un échec de la couche v2 en PayloadError typée, jamais une référence vide silencieuse', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    vi.stubGlobal('fetch', fetchMock)

    const magasin = creerMagasinPayload(null)
    magasin.demarrer(['territoires'])
    await expect(magasin.etats.get('territoires')!.promesse).rejects.toMatchObject({
      kind: 'fetch',
      file: 'reference-territoriale',
    })
    expect(magasin.payload.value.territoires).toEqual([])
  })
})
