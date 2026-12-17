import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Catalogue, Descripteur, EntreeCatalogue } from '@/donnees'
import { catalogue, reference } from '@/donnees'
import {
  acquerirCarte,
  appliquerChoixAxeCarte,
  coordonneesInitiales,
  coordonneesValides,
  echelleCarte,
  modelesRessourcesCarte,
  optionsAxeCarte,
  rangDansNiveau,
  statutsSansValeurDuNiveau,
  type RessourceCarte,
} from '@/carte/donneesCarte'
import { libelleCleV2 } from '@/contenu/libellesV2'
import { territoiresFixture } from '@/payload/fixtures'
import { creerApiV2Fixture, type RessourceV2Fixture } from './helpers/v2ApiFixture'

const SOURCE_INSEE = {
  source_id: 'insee_rp',
  vintage_id: '2023',
  observation_date: '2023-01-01',
  publication_date: '2026-06-30',
  license: null,
  attribution: 'INSEE - Recensement',
  url: null,
}

const SOURCE_SANS_ATTRIBUTION = {
  source_id: 'dpe_22',
  vintage_id: '2026-11',
  observation_date: null,
  publication_date: '2026-11-17',
  license: 'lov2',
  attribution: null,
  url: null,
}

const ressourcesFixture: RessourceV2Fixture[] = [
  {
    id: 'part_passoires',
    unit: '%',
    composable: true,
    sources: [SOURCE_INSEE],
    valeurs: (membre) => {
      if (membre.type === 'commune') {
        if (membre.id === '22001') return { numerateur: 30, denominateur: 100 }
        if (membre.id === '22002') return { numerateur: 10, denominateur: 50 }
        if (membre.id === '29001') return { statut: 'suppressed' }
        return { statut: 'not_available' }
      }
      if (membre.type === 'epci') {
        return membre.id === '200000001'
          ? { numerateur: 40, denominateur: 100 }
          : { numerateur: 20, denominateur: 100 }
      }
      if (membre.type === 'departement') {
        return membre.id === '22' ? { numerateur: 50, denominateur: 100 } : { statut: 'suppressed' }
      }
      return null
    },
  },
  {
    id: 'prix_m2',
    unit: '€/m²',
    composable: false,
    combinaison: 'moyenne_des_valeurs',
    axes: { annee: ['pool', '2023'] },
    sources: [SOURCE_SANS_ATTRIBUTION],
    valeurs: (membre, coordonnees) => {
      if (membre.type !== 'commune') return null
      if (coordonnees['annee'] !== '2023') return membre.id === '22001' ? 3000 : 2800
      if (membre.id === '22001') return 3200
      if (membre.id === '22002') return { statut: 'suppressed' }
      if (membre.id === '29001') return { statut: 'not_available' }
      return 2900
    },
  },
  {
    id: 'aedar_part',
    unit: '%',
    refuseEntier: true,
    composable: true,
    axes: {
      typequ: ['D265', 'A129'],
      horizon: ['5', '10'],
      mode: ['walk', 'transit'],
    },
    sources: [SOURCE_SANS_ATTRIBUTION],
    valeurs: (membre, coordonnees) => {
      if (membre.type !== 'commune') return null
      if (membre.id === '22001') {
        return coordonnees['typequ'] === 'D265' && coordonnees['horizon'] === '10'
          && coordonnees['mode'] === 'walk'
          ? { numerateur: 61, denominateur: 100 }
          : { numerateur: 35, denominateur: 100 }
      }
      return { numerateur: 20, denominateur: 100 }
    },
  },
]

function installer() {
  return creerApiV2Fixture({ reference: territoiresFixture, ressources: ressourcesFixture })
}

afterEach(() => { vi.unstubAllGlobals() })

describe('carte v2 — modèles de ressources depuis le catalogue', () => {
  it('cite toutes les sources déclarées par le descripteur, jamais la seule première', async () => {
    const deuxSources = ressourcesFixture.map((resource): RessourceV2Fixture =>
      resource.id !== 'part_passoires'
        ? resource
        : {
          ...resource,
          sources: [
            {
              source_id: 'source_a', vintage_id: '2023', observation_date: '2023-01-01',
              publication_date: '2026-01-01', license: 'lov2', attribution: 'Producteur A',
              url: 'https://example.test/a',
            },
            {
              source_id: 'source_b', vintage_id: '2024', observation_date: '2024-01-01',
              publication_date: '2026-02-01', license: 'odbl', attribution: 'Producteur B',
              url: 'https://example.test/b',
            },
          ],
        })
    vi.stubGlobal('fetch', creerApiV2Fixture({ reference: territoiresFixture, ressources: deuxSources }))
    const [, catalogueLue] = await Promise.all([reference(), catalogue()])
    const modele = modelesRessourcesCarte(catalogueLue).find((candidat) => candidat.id === 'part_passoires')!
    expect(modele.sources.map((source) => source.name)).toEqual(['Producteur A', 'Producteur B'])
    expect(modele.sources.map((source) => source.url)).toEqual([
      'https://example.test/a', 'https://example.test/b',
    ])
    expect(modele.sourcesLigne).toContain('Producteur A 2023')
    expect(modele.sourcesLigne).toContain('Producteur B 2024')
    expect(modele.sourcesLigne).not.toContain('source_a')
    expect(modele.sourcesLigne).not.toContain('source_b')
  })

  it('porte les libellés de la table unique et la ligne de sources du formateur de l’Atelier', async () => {
    vi.stubGlobal('fetch', installer())
    const [referenceLue, catalogueLue] = await Promise.all([reference(), catalogue()])
    const modeles = modelesRessourcesCarte(catalogueLue)
    const passoires = modeles.find((modele) => modele.id === 'part_passoires')!
    const prix = modeles.find((modele) => modele.id === 'prix_m2')!
    expect(passoires.libelle).not.toBe('')
    expect(passoires.libelle).not.toContain('part_passoires')
    expect(prix.libelle).not.toBe('')
    expect(prix.libelle).not.toContain('prix_m2')
    expect(passoires.axes).toEqual([])
    expect(prix.axes[0]?.libelle).not.toBe('')
    expect(prix.axes[0]?.libelle).not.toContain('annee')
    expect(prix.axes[0]?.cles.map((cle) => cle.libelle).join(' ')).not.toContain('pool')
    expect(passoires.sourcesLigne).toContain('INSEE - Recensement')
    expect(passoires.sourcesLigne).toContain('2023')
    expect(passoires.sourcesLigne).not.toContain('insee_rp')
    expect(passoires.sources[0]).toMatchObject({
      sourceId: 'insee_rp',
      name: 'INSEE - Recensement',
      attribution: 'INSEE - Recensement',
      url: 'https://example.test/insee-rp',
    })
    expect(passoires.sources[0]!.name).not.toContain('insee_rp')
    expect(prix.sourcesLigne).toBe('2026-11')

    // Les libellés BPE sont en casse de phrase pour l'affichage ; la table reste verbatim.
    const aedar = modeles.find((modele) => modele.id === 'aedar_part')!
    const typequ = aedar.axes.find((axe) => axe.nom === 'typequ')!
    expect(typequ.cles.find((cle) => cle.cle === 'D265')?.libelle).toBe('Médecin généraliste')
    expect(typequ.cles.find((cle) => cle.cle === 'A129')?.libelle).toBe('Mairie')
    expect(libelleCleV2('aedar_part', 'typequ', 'D265')).toBe('MÉDECIN GÉNÉRALISTE')
    expect(aedar.axes.find((axe) => axe.nom === 'mode')?.cles.find((cle) => cle.cle === 'walk')?.libelle)
      .toBe('À pied')

    const lue = await acquerirCarte({
      ressource: prix,
      coordonnees: { annee: '2023' },
      reference: referenceLue,
    })
    expect(lue.unite).toBe('€/m²')
  })
})

describe('carte v2 — coordonnées et combinaisons valides', () => {
  function catalogueAedar(): Catalogue {
    const descripteur: Descripteur = {
      resource_id: 'aedar_moyenne',
      unit: 'équipements / adresse',
      composable: true,
      axes: [
        { name: 'typequ', keys: ['D108', 'A129', 'ensemble'] },
        { name: 'horizon', keys: ['5', '10'] },
        { name: 'mode', keys: ['walk', 'transit_gain'] },
      ],
      valid_combinations: [
        { typequ: ['D108', 'A129'], horizon: ['5', '10'], mode: ['walk', 'transit_gain'] },
        { typequ: ['ensemble'], horizon: ['5', '10'], mode: ['walk'] },
      ],
      target_set: 'tous_territoires',
      sources: [SOURCE_SANS_ATTRIBUTION],
      source_sets: [[1]],
      reference_version: 'ref-v2',
    }
    const entree: EntreeCatalogue = {
      id: descripteur.resource_id,
      descripteur,
      contentHash: 'h',
      referenceVersion: 'ref-v2',
      targetSet: 'tous_territoires',
      rowCount: 6,
      elementCount: 9,
      publishedAt: '2026-12-16T10:00:00+00:00',
    }
    return { referenceVersion: 'ref-v2', ressources: [entree], parId: new Map([[entree.id, entree]]) }
  }

  it('choisit la coordonnée initiale préférée dans un bloc valide', () => {
    const [ressource] = modelesRessourcesCarte(catalogueAedar())
    const coordonnees = coordonneesInitiales(ressource!, {
      typequ: 'D108', horizon: '10', mode: 'walk',
    })
    expect(coordonnees).toEqual({ typequ: 'D108', horizon: '10', mode: 'walk' })
    expect(coordonneesValides(ressource!, coordonnees)).toBe(true)
  })

  it('restreint les options d’un axe aux blocs compatibles avec les autres axes', () => {
    const [ressource] = modelesRessourcesCarte(catalogueAedar())
    const avecEnsemble = { typequ: 'ensemble', horizon: '10', mode: 'walk' }
    expect(optionsAxeCarte(ressource!, 'mode', avecEnsemble).map((cle) => cle.cle)).toEqual(['walk'])
    expect(optionsAxeCarte(ressource!, 'mode', { typequ: 'D108', horizon: '10', mode: 'walk' }).map((cle) => cle.cle))
      .toEqual(['walk', 'transit_gain'])
  })

  it('choisir une clé incompatible bascule les autres axes sur un bloc valide', () => {
    const [ressource] = modelesRessourcesCarte(catalogueAedar())
    const initial = { typequ: 'ensemble', horizon: '10', mode: 'walk' }
    const bascule = appliquerChoixAxeCarte(ressource as RessourceCarte, initial, 'mode', 'transit_gain')
    expect(bascule.mode).toBe('transit_gain')
    expect(bascule.typequ).not.toBe('ensemble')
    expect(coordonneesValides(ressource!, bascule)).toBe(true)
    const retour = appliquerChoixAxeCarte(ressource!, bascule, 'typequ', 'ensemble')
    expect(retour.typequ).toBe('ensemble')
    expect(retour.mode).toBe('walk')
    expect(coordonneesValides(ressource!, retour)).toBe(true)
  })
})

describe('carte v2 — acquisition réelle par la couche et la loi', () => {
  it('lit une ressource composable à l’échelle de l’unité et rend les statuts sans valeur sans zéro', async () => {
    vi.stubGlobal('fetch', installer())
    const [referenceLue, catalogueLue] = await Promise.all([reference(), catalogue()])
    const ressource = modelesRessourcesCarte(catalogueLue).find((modele) => modele.id === 'part_passoires')!
    const carte = await acquerirCarte({ ressource, coordonnees: {}, reference: referenceLue })

    expect(carte.niveauxRemplis).toEqual(['communes', 'epcis', 'departements'])
    expect(carte.lignes.communes.cellules.get('22001')).toMatchObject({ statut: 'measured', valeur: 30 })
    expect(carte.lignes.communes.cellules.get('22002')).toMatchObject({ statut: 'measured', valeur: 20 })
    expect(carte.lignes.communes.cellules.get('29001')).toMatchObject({ statut: 'suppressed', valeur: null })
    expect(carte.lignes.communes.cellules.get('29002')).toMatchObject({ statut: 'not_available', valeur: null })
    expect(carte.lignes.epcis.cellules.get('200000001')?.valeur).toBe(40)
    expect(carte.lignes.departements.cellules.get('22')?.valeur).toBe(50)
    expect(carte.lignes.departements.cellules.get('29')).toMatchObject({ statut: 'suppressed', valeur: null })
    expect(statutsSansValeurDuNiveau(carte.lignes.communes)).toEqual(['suppressed', 'not_available'])

    // Rang de compétition de la loi : 1 = valeur la plus haute, jamais un zéro rang.
    expect(rangDansNiveau(carte.lignes.communes, '22001')).toEqual({ position: 1, taille: 2, exAequo: 1 })
    expect(rangDansNiveau(carte.lignes.communes, '22002')).toEqual({ position: 2, taille: 2, exAequo: 1 })
    expect(rangDansNiveau(carte.lignes.communes, '29001')).toBeNull()

    const echelle = echelleCarte(carte, 'communes', '#2f4745')
    expect(echelle.seuils.length).toBeGreaterThan(0)
    expect(echelle.couleurs.length).toBe(echelle.seuils.length + 1)
  })

  it('lit une ressource valeur non composable et ne remplit que les niveaux publiés', async () => {
    vi.stubGlobal('fetch', installer())
    const [referenceLue, catalogueLue] = await Promise.all([reference(), catalogue()])
    const ressource = modelesRessourcesCarte(catalogueLue).find((modele) => modele.id === 'prix_m2')!
    const carte = await acquerirCarte({ ressource, coordonnees: { annee: '2023' }, reference: referenceLue })
    expect(carte.niveauxRemplis).toEqual(['communes'])
    expect(carte.lignes.communes.cellules.get('22001')).toMatchObject({ statut: 'measured', valeur: 3200 })
    expect(carte.lignes.communes.cellules.get('22002')).toMatchObject({ statut: 'suppressed', valeur: null })
    expect(carte.lignes.communes.cellules.get('29001')).toMatchObject({ statut: 'not_available', valeur: null })
    expect(carte.lignes.epcis.classement.eligibles).toBe(0)
    expect([...carte.lignes.epcis.cellules.values()].every((cellule) => cellule.statut === 'not_available')).toBe(true)
  })

  it('traite un mesuré sans valeur par le prédicat de la loi : manque lisible, jamais rempli', async () => {
    vi.stubGlobal('fetch', creerApiV2Fixture({
      reference: territoiresFixture,
      ressources: [{
        id: 'part_passoires',
        unit: '%',
        composable: true,
        sources: [SOURCE_INSEE],
        valeurs: (membre) => {
          if (membre.type === 'commune') {
            return { statut: 'measured', numerateur: 1e308, denominateur: 1e-308 }
          }
          if (membre.type === 'epci') return { numerateur: 10, denominateur: 100 }
          return { statut: 'not_available' }
        },
      }],
    }))
    const [referenceLue, catalogueLue] = await Promise.all([reference(), catalogue()])
    const ressource = modelesRessourcesCarte(catalogueLue).find((modele) => modele.id === 'part_passoires')!
    const carte = await acquerirCarte({ ressource, coordonnees: {}, reference: referenceLue })

    expect(carte.lignes.communes.cellules.get('22001')).toMatchObject({ statut: 'measured', valeur: null })
    expect(carte.lignes.communes.remplies).toBe(false)
    expect(carte.niveauxRemplis).toEqual(['epcis'])
    expect(statutsSansValeurDuNiveau(carte.lignes.communes)).toEqual(['valeur_non_finie'])
    expect(carte.lignes.communes.rangs.has('22001')).toBe(false)
    expect(rangDansNiveau(carte.lignes.communes, '22001')).toBeNull()
    expect(echelleCarte(carte, 'communes', '#2f4745').seuils).toEqual([])
  })

  it('n’interroge l’AEDAR que pour le type d’équipement choisi, à la coordonnée multi-axes', async () => {
    const fetchMock = installer()
    vi.stubGlobal('fetch', fetchMock)
    const [referenceLue, catalogueLue] = await Promise.all([reference(), catalogue()])
    const ressource = modelesRessourcesCarte(catalogueLue).find((modele) => modele.id === 'aedar_part')!
    const carte = await acquerirCarte({
      ressource,
      coordonnees: { typequ: 'D265', horizon: '10', mode: 'walk' },
      reference: referenceLue,
    })
    const urlsValeurs = fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes('/api/v2/values/aedar_part'))
    const version = `version=${'aa'.repeat(32)}`
    expect(urlsValeurs).toEqual([
      `/api/v2/values/aedar_part?${version}`,
      `/api/v2/values/aedar_part?typequ=D265&${version}`,
    ])
    // 61 / 100 × échelle « % » (100) = 61.
    expect(carte.lignes.communes.cellules.get('22001')).toMatchObject({ statut: 'measured', valeur: 61 })
    expect(carte.niveauxRemplis).toEqual(['communes'])
  })
})
