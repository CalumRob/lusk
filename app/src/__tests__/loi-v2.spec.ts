import { describe, expect, it } from 'vitest'

import {
  cleTerritoire,
  type Descripteur,
  type LectureCellule,
  type LigneRessource,
  type MembreReference,
  type Reference,
  type RessourceLue,
  type TypeTerritoire,
} from '@/donnees'

import {
  COMBINAISONS_VALEUR, ErreurLoi, combinaisonLigne, combinerValeurs,
  echelleUnite, genreDeCombinaison, lireValeurPropre, moyennePoolee,
  positionOfficielleDuGroupe, rangsLigne, resoudreCohorte,
  statistiqueCohorteRessource, statistiqueGroupeRessource, valeursDesComposantes,
  valeursLigne,
  type Cohorte, type CombinaisonValeur, type ComposantesAlignees, type ContexteCohorte,
  type CritereReference, type FiltrePopulation, type ValeursAlignees,
} from '@/comparaison/loi'
import type { CelluleStatus } from '@/payload/celluleStatus'

const M: CelluleStatus = 'measured'
const S: CelluleStatus = 'suppressed'
const NA: CelluleStatus = 'not_available'

const composantes = (
  numerateurs: (number | null)[],
  denominateurs: (number | null)[],
  statuts: CelluleStatus[] = numerateurs.map(() => M),
): ComposantesAlignees => ({ numerateurs, denominateurs, statuts })

describe('échelle d’unité depuis le fichier unique unites-v2.json', () => {
  it.each([
    ['%', 100],
    ['‰/an', 1000],
    ['km / 1 000 hab.', 1000],
    ['places / 1 000 hab', 1000],
    ['hab/km²', 1],
    ['€/m²', 1],
    ['types d’équipements', 1],
  ])('%s -> ×%d', (unite, echelle) => {
    expect(echelleUnite(unite)).toBe(echelle)
  })

  it.each(['', 'unités', 'km / 1 000 habitants', ' %', 'percent', 'hab/km2'])(
    'refuse bruyamment l’unité inconnue %j',
    (unite) => {
      expect(() => echelleUnite(unite)).toThrow(ErreurLoi)
      try {
        echelleUnite(unite)
      } catch (erreur) {
        expect(erreur).toMatchObject({ code: 'unite_inconnue' })
      }
    },
  )
})

describe('Moyenne poolée × échelle de l’unité', () => {
  it('multiplie le ratio poolé par l’échelle de l’unité, une seule fois sur les sommes', () => {
    // (10 + 30) / (100 + 200) = 40 / 300 ; × 100 -> 13,333… %.
    expect(moyennePoolee(composantes([10, 30], [100, 200]), [0, 1], 100).valeur)
      .toBeCloseTo((40 / 300) * 100)
  })

  it('garde le ratio brut quand aucune échelle n’est donnée (appelants existants)', () => {
    expect(moyennePoolee(composantes([10, 30], [100, 200]), [0, 1]).valeur)
      .toBeCloseTo(40 / 300)
  })

  it('écarte les membres manquants et garde une échelle de 1 pour une unité brute', () => {
    expect(moyennePoolee(composantes([10, 999, 30], [100, 999, 200], [M, S, M]), [0, 1, 2], 1))
      .toEqual({ valeur: 40 / 300, eligibles: 2, manquants: 1, raison: null })
  })

  it('signale un débordement d’échelle, jamais une valeur finie inventée', () => {
    expect(moyennePoolee(composantes([Number.MAX_VALUE, Number.MAX_VALUE], [1, 1]), [0, 1], 1000))
      .toEqual({ valeur: null, eligibles: 2, manquants: 0, raison: 'valeur-non-finie' })
  })

  it('applique l’échelle aux valeurs alignées des composantes', () => {
    expect(valeursDesComposantes({
      numerateurs: [10, 40, 20],
      denominateurs: [100, 100, 0],
      statuts: [M, M, NA],
    }, 100)).toEqual({ valeurs: [10, 40, null], statuts: [M, M, NA] })
  })
})

/* ---------------------------------------------------------- fixtures */

const REF = 'ref-1503'

function erreurDe(fn: () => unknown): ErreurLoi {
  try {
    fn()
  } catch (erreur) {
    if (erreur instanceof ErreurLoi) return erreur
    throw erreur
  }
  throw new Error('ErreurLoi attendue')
}

function membre(
  type: TypeTerritoire,
  id: string,
  nom: string,
  champs: Partial<MembreReference> = {},
): MembreReference {
  return {
    type,
    id,
    nom,
    departementId: null,
    epciId: null,
    classeDensiteCode: null,
    littoralCode: null,
    aavId: null,
    aavCategorieCode: null,
    uuId: null,
    uuCategorieCode: null,
    bvId: null,
    bvCategorieCode: null,
    zeId: null,
    ...champs,
  }
}

const MEMBRES_REFERENCE: readonly MembreReference[] = [
  membre('commune', '29001', 'Alpha', {
    departementId: '29', epciId: 'E1', classeDensiteCode: '2', littoralCode: 'C',
    aavId: '042', aavCategorieCode: '20', uuId: '29301', uuCategorieCode: 'C',
    bvId: '29019', bvCategorieCode: '00', zeId: '5303',
  }),
  membre('commune', '29002', 'Beta', {
    departementId: '29', epciId: 'E1', classeDensiteCode: '3', littoralCode: 'NC',
    aavCategorieCode: '30', uuCategorieCode: 'H', bvId: '22119', bvCategorieCode: '20', zeId: '5305',
  }),
  membre('commune', '29003', 'Gamma', {
    departementId: '29', classeDensiteCode: '7', littoralCode: 'NC',
    aavId: '056', aavCategorieCode: '20', uuId: '56301', uuCategorieCode: 'C',
    bvId: '22119', bvCategorieCode: '20', zeId: '5307',
  }),
  membre('commune', '56001', 'Delta', {
    departementId: '56', epciId: 'E2', classeDensiteCode: '2', littoralCode: 'C',
    aavId: '056', aavCategorieCode: '20', uuId: '56301', uuCategorieCode: 'C',
    bvId: '56001', bvCategorieCode: '00', zeId: '5601',
  }),
  membre('commune', '56002', 'Epsilon', {
    departementId: '56', epciId: 'E2', classeDensiteCode: '7', littoralCode: 'NC',
    aavId: '056', aavCategorieCode: '30', uuCategorieCode: 'H',
    bvId: '56001', bvCategorieCode: '20', zeId: '5602',
  }),
  membre('epci', 'E1', 'EPCI Un', { departementId: '29' }),
  membre('epci', 'E2', 'EPCI Deux', { departementId: '56' }),
  membre('departement', '29', 'Vingt-Neuf', { departementId: '29' }),
  membre('departement', '56', 'Cinquante-Six', { departementId: '56' }),
  membre('region', '53', 'Bretagne'),
  membre('aav', '042', 'Aire Alpha'),
  membre('aav', '056', 'Aire Beta'),
  membre('uu', '29301', 'Unité Alpha'),
  membre('uu', '56301', 'Unité Beta'),
  membre('bv', '29019', 'Bassin Alpha'),
  membre('bv', '22119', 'Bassin Beta'),
  membre('bv', '56001', 'Bassin Gamma'),
]

function faireReference(membres: readonly MembreReference[] = MEMBRES_REFERENCE): Reference {
  const parCle = new Map<string, MembreReference>()
  const positionParCle = new Map<string, number>()
  membres.forEach((m, position) => {
    const cle = cleTerritoire(m.type, m.id)
    parCle.set(cle, m)
    positionParCle.set(cle, position)
  })
  return { set: 'tous_territoires', version: REF, membres, parCle, positionParCle }
}

function descripteur(options: {
  id: string
  unit: string
  composable: boolean
  combinaison?: unknown
  axes?: { name: string; keys: string[] }[]
}): Descripteur {
  return {
    resource_id: options.id,
    unit: options.unit,
    composable: options.composable,
    axes: options.axes ?? [],
    valid_combinations: null,
    target_set: 'tous_territoires',
    sources: [{
      source_id: 'src', vintage_id: '2024', observation_date: '2024-01-01',
      publication_date: null, license: null, attribution: null,
      url: 'https://example.test/src',
    }],
    source_sets: [[1]],
    reference_version: REF,
    ...(options.combinaison === undefined ? {} : { combinaison: options.combinaison }),
  }
}

function ligneValeurs(
  valeurs: readonly (number | null)[],
  statuts: readonly CelluleStatus[],
  coordonnees: Record<string, string> = {},
): LigneRessource {
  return {
    type: 'valeur', coordonnees, valeurs, statuts,
    indexJeuxSources: valeurs.map(() => 1), genre: 'propre',
  }
}

function ligneComposantes(
  numerateurs: readonly (number | null)[],
  denominateurs: readonly (number | null)[],
  statuts: readonly CelluleStatus[],
  coordonnees: Record<string, string> = {},
): LigneRessource {
  return {
    type: 'composantes', coordonnees, numerateurs, denominateurs, statuts,
    indexJeuxSources: numerateurs.map(() => 1), genre: 'propre',
  }
}

function fabriquerRessource(desc: Descripteur, lignes: readonly LigneRessource[]): RessourceLue {
  return {
    id: desc.resource_id,
    contentHash: 'aa'.repeat(32),
    referenceVersion: REF,
    targetSet: desc.target_set,
    descripteur: desc,
    cibles: null,
    lignes,
    lecture(ligneIndex: number, position: number): LectureCellule {
      const ligne = lignes[ligneIndex]
      if (ligne === undefined) throw new RangeError('Ligne absente.')
      const statut = ligne.statuts[position] ?? 'not_available'
      const indexJeuSources = ligne.indexJeuxSources[position] ?? 1
      if (ligne.type === 'valeur') {
        return {
          genre: ligne.genre, statut, indexJeuSources, composable: false,
          valeur: ligne.valeurs[position] ?? null,
        }
      }
      return {
        genre: ligne.genre, statut, indexJeuSources, composable: true,
        numerateur: ligne.numerateurs[position] ?? null,
        denominateur: ligne.denominateurs[position] ?? null,
      }
    },
  }
}

const valeurs = (
  liste: (number | null)[],
  statuts: CelluleStatus[] = liste.map(() => M),
): ValeursAlignees => ({ valeurs: liste, statuts })

/* ------------------------------------------------- combinaisons d’une valeur */

describe('Combinaisons d’une ressource valeur', () => {
  it('expose la liste fermée des quatre termes', () => {
    expect([...COMBINAISONS_VALEUR]).toEqual(['somme', 'minimum', 'maximum', 'moyenne_des_valeurs'])
    expect(genreDeCombinaison('somme')).toBe('groupe_exact')
    expect(genreDeCombinaison('minimum')).toBe('groupe_exact')
    expect(genreDeCombinaison('maximum')).toBe('groupe_exact')
    expect(genreDeCombinaison('moyenne_des_valeurs')).toBe('groupe_approche')
  })

  it('somme : somme des valeurs éligibles, membres manquants comptés et jamais zéro', () => {
    expect(combinerValeurs(valeurs([10, null, 20, 0], [M, NA, M, M]), [0, 1, 2, 3], 'somme'))
      .toEqual({ valeur: 30, eligibles: 3, manquants: 1, raison: null })
  })

  it('somme : un zéro mesuré entre dans les éligibles ; un manquant n’est pas un zéro', () => {
    expect(combinerValeurs(valeurs([0, null], [M, S]), [0, 1], 'somme'))
      .toEqual({ valeur: 0, eligibles: 1, manquants: 1, raison: null })
  })

  it('minimum : le plus petit des éligibles, la valeur manquante n’est jamais zéro', () => {
    expect(combinerValeurs(valeurs([4, null, 9], [M, S, M]), [0, 1, 2], 'minimum'))
      .toEqual({ valeur: 4, eligibles: 2, manquants: 1, raison: null })
    expect(combinerValeurs(valeurs([5, 0, null], [M, M, NA]), [0, 1, 2], 'minimum').valeur).toBe(0)
  })

  it('maximum : le plus grand des éligibles, la valeur manquante n’est jamais zéro', () => {
    expect(combinerValeurs(valeurs([4, null, 9], [M, S, M]), [0, 1, 2], 'maximum'))
      .toEqual({ valeur: 9, eligibles: 2, manquants: 1, raison: null })
    expect(combinerValeurs(valeurs([-5, 0, null], [M, M, NA]), [0, 1, 2], 'maximum').valeur).toBe(0)
  })

  it('moyenne_des_valeurs : moyenne simple des éligibles, chacun une fois', () => {
    expect(combinerValeurs(valeurs([10, 20, null, 40], [M, M, NA, M]), [0, 1, 2, 3], 'moyenne_des_valeurs'))
      .toEqual({ valeur: 70 / 3, eligibles: 3, manquants: 1, raison: null })
  })

  it('aucune valeur : null avec aucune-valeur et les comptes honnêtes', () => {
    expect(combinerValeurs(valeurs([], []), [], 'somme'))
      .toEqual({ valeur: null, eligibles: 0, manquants: 0, raison: 'aucune-valeur' })
    expect(combinerValeurs(valeurs([1, 2], [S, NA]), [0, 1], 'minimum'))
      .toEqual({ valeur: null, eligibles: 0, manquants: 2, raison: 'aucune-valeur' })
  })

  it('somme débordante : valeur-non-finie, jamais une valeur finie factice', () => {
    expect(combinerValeurs(valeurs([Number.MAX_VALUE, Number.MAX_VALUE]), [0, 1], 'somme'))
      .toEqual({ valeur: null, eligibles: 2, manquants: 0, raison: 'valeur-non-finie' })
  })

  it('applique l’échelle une fois après la Combinaison des valeurs stockées', () => {
    // Parts stockées 0–1 d’une unité % : somme 0,05 × 100 = 5 ; moyenne 0,03 × 100 = 3.
    expect(combinerValeurs(valeurs([0.02, 0.03]), [0, 1], 'somme', 100).valeur).toBeCloseTo(5)
    expect(combinerValeurs(valeurs([0.02, 0.04]), [0, 1], 'moyenne_des_valeurs', 100).valeur).toBeCloseTo(3)
  })

  it('refuse une combinaison inconnue à l’exécution', () => {
    expect(() => combinerValeurs(valeurs([1]), [0], 'total' as CombinaisonValeur)).toThrow(ErreurLoi)
  })
})

describe('Combinaison déclarée par le descripteur', () => {
  it('lit un terme unique', () => {
    expect(combinaisonLigne(descripteur({ id: 'bornes', unit: 'bornes', composable: false, combinaison: 'somme' })))
      .toBe('somme')
  })

  it('lit une carte clé -> terme sur l’axe qu’elle couvre, via la coordonnée de la ligne', () => {
    const d = descripteur({
      id: 'aedar_distribution', unit: 'équipements', composable: false,
      axes: [{ name: 'statistique', keys: ['min', 'max', 'decile1'] }],
      combinaison: { min: 'minimum', max: 'maximum', decile1: 'moyenne_des_valeurs' },
    })
    expect(combinaisonLigne(d, { statistique: 'min' })).toBe('minimum')
    expect(combinaisonLigne(d, { statistique: 'max' })).toBe('maximum')
    expect(combinaisonLigne(d, { statistique: 'decile1' })).toBe('moyenne_des_valeurs')
  })

  it('refuse une combinaison absente — aucun défaut', () => {
    const d = descripteur({ id: 'sans', unit: 'km', composable: false })
    expect(() => combinaisonLigne(d)).toThrow(ErreurLoi)
    expect(erreurDe(() => combinaisonLigne(d)).code).toBe('combinaison_absente')
  })

  it('refuse un terme inconnu ou une carte invalide', () => {
    const termeInconnu = descripteur({ id: 'x', unit: 'km', composable: false, combinaison: 'total' })
    expect(erreurDe(() => combinaisonLigne(termeInconnu)).code).toBe('combinaison_invalide')

    const carteIncomplete = descripteur({
      id: 'x', unit: 'km', composable: false,
      axes: [{ name: 'statistique', keys: ['min', 'max'] }],
      combinaison: { min: 'minimum' },
    })
    expect(erreurDe(() => combinaisonLigne(carteIncomplete, { statistique: 'min' })).code).toBe('combinaison_invalide')

    const cleHorsAxe = descripteur({
      id: 'x', unit: 'km', composable: false,
      axes: [{ name: 'statistique', keys: ['min', 'max'] }],
      combinaison: { min: 'minimum', bonus: 'maximum' },
    })
    expect(erreurDe(() => combinaisonLigne(cleHorsAxe, { statistique: 'min' })).code).toBe('combinaison_invalide')
  })
})

/* ----------------------------------------------------- loi sur la couche v2 */

describe('Loi sur la couche v2 — ressource propre et statistique de groupe', () => {
  it('lit la valeur propre d’un territoire : ressource valeur, statut mesuré ou manquant', () => {
    const desc = descripteur({ id: 'population', unit: 'hab.', composable: false, combinaison: 'somme' })
    const res = fabriquerRessource(desc, [ligneValeurs([42, null], [M, S])])
    expect(lireValeurPropre(res, 0, 0))
      .toEqual({ valeur: 42, genre: 'propre', eligibles: 1, manquants: 0, raison: null })
    expect(lireValeurPropre(res, 0, 1))
      .toEqual({ valeur: null, genre: 'propre', eligibles: 0, manquants: 1, raison: 'aucune-valeur' })
  })

  it('une ressource valeur en % est stockée en part 0–1 : 0,036 se lit 3,6', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'raccordement_courbe', unit: '%', composable: false, combinaison: 'moyenne_des_valeurs' }),
      [ligneValeurs([0.036], [M])],
    )
    expect(lireValeurPropre(res, 0, 0).valeur).toBeCloseTo(3.6)
  })

  it('lit la valeur propre d’un territoire composable : ratio × échelle de l’unité', () => {
    const pct = fabriquerRessource(
      descripteur({ id: 'part_passoires', unit: '%', composable: true }),
      [ligneComposantes([30], [100], [M])],
    )
    expect(lireValeurPropre(pct, 0, 0))
      .toEqual({ valeur: 30, genre: 'propre', eligibles: 1, manquants: 0, raison: null })

    const par1000 = fabriquerRessource(
      descripteur({ id: 'bornes_recharge_1000', unit: 'bornes / 1 000 hab', composable: true }),
      [ligneComposantes([5], [1000], [M])],
    )
    expect(lireValeurPropre(par1000, 0, 0).valeur).toBe(5)
  })

  it('refuse une unité inconnue dès qu’une composable est lue', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'etrange', unit: 'unités', composable: true }),
      [ligneComposantes([1], [2], [M])],
    )
    expect(() => lireValeurPropre(res, 0, 0)).toThrow(ErreurLoi)
    expect(erreurDe(() => lireValeurPropre(res, 0, 0)).code).toBe('unite_inconnue')
  })

  it('Moyenne poolée × échelle : Σ num / Σ den × échelle, jamais la moyenne des ratios', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'part_passoires', unit: '%', composable: true }),
      [ligneComposantes([10, 30, 999, 40], [100, 200, 999, 100], [M, M, S, M])],
    )
    // (10 + 30 + 40) / (100 + 200 + 100) × 100 = 20 ; la moyenne des ratios serait 21,67.
    expect(statistiqueGroupeRessource(res, 0, [0, 1, 2, 3])).toEqual({
      valeur: 20, genre: 'groupe_exact', eligibles: 3, manquants: 1, raison: null,
    })
  })

  it('Moyenne poolée × 1 000 : l’échelle de l’unité s’applique une seule fois', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'bornes_recharge_1000', unit: 'bornes / 1 000 hab', composable: true }),
      [ligneComposantes([5, 3], [1000, 1000], [M, M])],
    )
    // (5 + 3) / (1000 + 1000) × 1000 = 4 bornes / 1 000 hab.
    expect(statistiqueGroupeRessource(res, 0, [0, 1])).toEqual({
      valeur: 4, genre: 'groupe_exact', eligibles: 2, manquants: 0, raison: null,
    })
  })

  it('somme d’une ressource valeur : exact, genre groupe_exact', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'bornes_recharge', unit: 'bornes', composable: false, combinaison: 'somme' }),
      [ligneValeurs([10, 20, null, 0], [M, M, NA, M])],
    )
    expect(statistiqueGroupeRessource(res, 0, [0, 1, 2, 3])).toEqual({
      valeur: 30, genre: 'groupe_exact', eligibles: 3, manquants: 1, raison: null,
    })
  })

  it('minimum d’une ressource valeur : exact, genre groupe_exact', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'aedar_min', unit: 'équipements', composable: false, combinaison: 'minimum' }),
      [ligneValeurs([4, null, 9], [M, S, M])],
    )
    expect(statistiqueGroupeRessource(res, 0, [0, 1, 2])).toEqual({
      valeur: 4, genre: 'groupe_exact', eligibles: 2, manquants: 1, raison: null,
    })
  })

  it('maximum d’une ressource valeur : exact, genre groupe_exact', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'aedar_max', unit: 'équipements', composable: false, combinaison: 'maximum' }),
      [ligneValeurs([4, null, 9], [M, S, M])],
    )
    expect(statistiqueGroupeRessource(res, 0, [0, 1, 2])).toEqual({
      valeur: 9, genre: 'groupe_exact', eligibles: 2, manquants: 1, raison: null,
    })
  })

  it('moyenne des valeurs d’une ressource valeur : moyenne simple, genre groupe_approche', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'prix_m2', unit: '€/m²', composable: false, combinaison: 'moyenne_des_valeurs' }),
      [ligneValeurs([10, 20, null, 40], [M, M, NA, M])],
    )
    expect(statistiqueGroupeRessource(res, 0, [0, 1, 2, 3])).toEqual({
      valeur: 70 / 3, genre: 'groupe_approche', eligibles: 3, manquants: 1, raison: null,
    })
  })

  it('une ressource valeur en % combine les parts stockées puis applique l’échelle une fois', () => {
    const somme = fabriquerRessource(
      descripteur({ id: 'part_somme', unit: '%', composable: false, combinaison: 'somme' }),
      [ligneValeurs([0.02, 0.03, null], [M, M, NA])],
    )
    // (0,02 + 0,03) × 100 = 5.
    const rSomme = statistiqueGroupeRessource(somme, 0, [0, 1, 2])
    expect(rSomme.valeur).toBeCloseTo(5)
    expect(rSomme).toMatchObject({ genre: 'groupe_exact', eligibles: 2, manquants: 1, raison: null })

    const minimum = fabriquerRessource(
      descripteur({ id: 'part_min', unit: '%', composable: false, combinaison: 'minimum' }),
      [ligneValeurs([0.036, null, 0.014], [M, S, M])],
    )
    // min(0,036 ; 0,014) × 100 = 1,4 (le membre manquant n’est pas zéro).
    const rMin = statistiqueGroupeRessource(minimum, 0, [0, 1, 2])
    expect(rMin.valeur).toBeCloseTo(1.4)
    expect(rMin).toMatchObject({ genre: 'groupe_exact', eligibles: 2, manquants: 1, raison: null })

    const maximum = fabriquerRessource(
      descripteur({ id: 'part_max', unit: '%', composable: false, combinaison: 'maximum' }),
      [ligneValeurs([0.036, null, 0.014], [M, S, M])],
    )
    expect(statistiqueGroupeRessource(maximum, 0, [0, 1, 2]).valeur).toBeCloseTo(3.6)

    const moyenne = fabriquerRessource(
      descripteur({ id: 'part_moyenne', unit: '%', composable: false, combinaison: 'moyenne_des_valeurs' }),
      [ligneValeurs([0.02, null, 0.04], [M, NA, M])],
    )
    // (0,02 + 0,04) / 2 × 100 = 3.
    const rMoyenne = statistiqueGroupeRessource(moyenne, 0, [0, 1, 2])
    expect(rMoyenne.valeur).toBeCloseTo(3)
    expect(rMoyenne).toMatchObject({ genre: 'groupe_approche', eligibles: 2, manquants: 1, raison: null })
  })

  it('carte de combinaison par clé : chaque ligne prend sa Combinaison et son genre', () => {
    const d = descripteur({
      id: 'aedar_distribution', unit: 'équipements', composable: false,
      axes: [{ name: 'statistique', keys: ['min', 'max', 'decile1'] }],
      combinaison: { min: 'minimum', max: 'maximum', decile1: 'moyenne_des_valeurs' },
    })
    const res = fabriquerRessource(d, [
      ligneValeurs([5, 2, null], [M, M, NA], { statistique: 'min' }),
      ligneValeurs([5, 2, null], [M, M, NA], { statistique: 'max' }),
      ligneValeurs([10, 20, null], [M, M, NA], { statistique: 'decile1' }),
    ])
    expect(statistiqueGroupeRessource(res, 0, [0, 1, 2])).toEqual({
      valeur: 2, genre: 'groupe_exact', eligibles: 2, manquants: 1, raison: null,
    })
    expect(statistiqueGroupeRessource(res, 1, [0, 1, 2])).toEqual({
      valeur: 5, genre: 'groupe_exact', eligibles: 2, manquants: 1, raison: null,
    })
    expect(statistiqueGroupeRessource(res, 2, [0, 1, 2])).toEqual({
      valeur: 15, genre: 'groupe_approche', eligibles: 2, manquants: 1, raison: null,
    })
  })

  it('refuse bruyamment une ressource valeur sans Combinaison', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'population', unit: 'hab.', composable: false }),
      [ligneValeurs([100, 200, 300], [M, M, M])],
    )
    expect(() => statistiqueGroupeRessource(res, 0, [0, 1])).toThrow(ErreurLoi)
    expect(erreurDe(() => statistiqueGroupeRessource(res, 0, [0, 1])).code).toBe('combinaison_absente')
  })

  it('refuse une unité inconnue dans le groupe composable', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'etrange', unit: 'unités', composable: true }),
      [ligneComposantes([1, 2], [2, 2], [M, M])],
    )
    expect(erreurDe(() => statistiqueGroupeRessource(res, 0, [0, 1])).code).toBe('unite_inconnue')
  })

  it('valeursLigne applique l’échelle aux composables et aux valeurs', () => {
    const composable = fabriquerRessource(
      descripteur({ id: 'part', unit: '%', composable: true }),
      [ligneComposantes([10, 40], [100, 100], [M, M])],
    )
    expect(valeursLigne(composable, 0)).toEqual({ valeurs: [10, 40], statuts: [M, M] })
    const valeur = fabriquerRessource(
      descripteur({ id: 'prix', unit: '€/m²', composable: false, combinaison: 'moyenne_des_valeurs' }),
      [ligneValeurs([1500, 2200], [M, M])],
    )
    expect(valeursLigne(valeur, 0)).toEqual({ valeurs: [1500, 2200], statuts: [M, M] })
    const partValeur = fabriquerRessource(
      descripteur({ id: 'raccordement_courbe', unit: '%', composable: false, combinaison: 'moyenne_des_valeurs' }),
      [ligneValeurs([0.036, null], [M, S])],
    )
    const lues = valeursLigne(partValeur, 0)
    expect(lues.statuts).toEqual([M, S])
    expect(lues.valeurs[0]).toBeCloseTo(3.6)
    expect(lues.valeurs[1]).toBeNull()
  })
})

/* ------------------------------------------------------- raccourci officiel */

const N = MEMBRES_REFERENCE.length // 17

const STATUTS_OFFICIELS: CelluleStatus[] = [
  ...Array<CelluleStatus>(10).fill(M),
  ...Array<CelluleStatus>(N - 10).fill(NA),
]

const NUMS_PCT = [
  10, 30, 20, 40, 60, // communes 0..4
  500, 700, // EPCI E1, E2
  800, 900, // départements 29, 56
  990, // région 53
  ...Array<number | null>(N - 10).fill(null),
] as (number | null)[]

const DENS_PCT = [
  100, 200, 100, 100, 200,
  1000, 1000,
  1000, 1000,
  1000,
  ...Array<number | null>(N - 10).fill(null),
] as (number | null)[]

describe('Loi sur la couche v2 — raccourci officiel (EPCI, département, région)', () => {
  const reference = faireReference()

  it('détecte le groupe égal à un EPCI, un département, la région ou le territoire officiel lui-même', () => {
    expect(positionOfficielleDuGroupe(reference, [0, 1])).toBe(5) // EPCI E1
    expect(positionOfficielleDuGroupe(reference, [0, 1, 2])).toBe(7) // département 29
    expect(positionOfficielleDuGroupe(reference, [0, 1, 2, 3, 4])).toBe(9) // région 53
    expect(positionOfficielleDuGroupe(reference, [5])).toBe(5) // l’EPCI lui-même
    expect(positionOfficielleDuGroupe(reference, [0])).toBeNull()
    expect(positionOfficielleDuGroupe(reference, [0, 2])).toBeNull()
  })

  it('un groupe égal à un EPCI lit la valeur publiée de l’EPCI, jamais la poolée des communes', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'part_passoires', unit: '%', composable: true }),
      [ligneComposantes(NUMS_PCT, DENS_PCT, STATUTS_OFFICIELS)],
    )
    // Poolée des communes 0 et 1 = 40/300 × 100 = 13,33 ; la valeur publiée EPCI = 500/1000 × 100 = 50.
    expect(statistiqueGroupeRessource(res, 0, [0, 1], { reference })).toEqual({
      valeur: 50, genre: 'propre', eligibles: 1, manquants: 0, raison: null,
    })
  })

  it('un groupe égal à un département lit la valeur publiée du département', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'part_passoires', unit: '%', composable: true }),
      [ligneComposantes(NUMS_PCT, DENS_PCT, STATUTS_OFFICIELS)],
    )
    // Poolée des communes 0,1,2 = 60/400 × 100 = 15 ; la valeur publiée du département 29 = 80.
    expect(statistiqueGroupeRessource(res, 0, [0, 1, 2], { reference })).toEqual({
      valeur: 80, genre: 'propre', eligibles: 1, manquants: 0, raison: null,
    })
  })

  it('un groupe égal à la région lit la valeur publiée de la région', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'part_passoires', unit: '%', composable: true }),
      [ligneComposantes(NUMS_PCT, DENS_PCT, STATUTS_OFFICIELS)],
    )
    // Poolée des cinq communes = 160/700 × 100 = 22,86 ; la valeur publiée de la région = 99.
    expect(statistiqueGroupeRessource(res, 0, [0, 1, 2, 3, 4], { reference })).toEqual({
      valeur: 99, genre: 'propre', eligibles: 1, manquants: 0, raison: null,
    })
  })

  it('une cible officielle seule lit sa propre valeur ; un groupe ordinaire reste poolé', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'part_passoires', unit: '%', composable: true }),
      [ligneComposantes(NUMS_PCT, DENS_PCT, STATUTS_OFFICIELS)],
    )
    expect(statistiqueGroupeRessource(res, 0, [5], { reference })).toEqual({
      valeur: 50, genre: 'propre', eligibles: 1, manquants: 0, raison: null,
    })
    // Groupe ordinaire [0, 2] : poolée = 30/200 × 100 = 15, exacte.
    expect(statistiqueGroupeRessource(res, 0, [0, 2], { reference })).toEqual({
      valeur: 15, genre: 'groupe_exact', eligibles: 2, manquants: 0, raison: null,
    })
  })

  it('si la valeur publiée officielle est absente, la loi ne retombe jamais sur la poolée', () => {
    const statuts = STATUTS_OFFICIELS.map((statut, index) => (index === 5 ? S : statut))
    const nums = NUMS_PCT.map((valeur, index) => (index === 5 ? null : valeur))
    const dens = DENS_PCT.map((valeur, index) => (index === 5 ? null : valeur))
    const res = fabriquerRessource(
      descripteur({ id: 'part_passoires', unit: '%', composable: true }),
      [ligneComposantes(nums, dens, statuts)],
    )
    expect(statistiqueGroupeRessource(res, 0, [0, 1], { reference })).toEqual({
      valeur: null, genre: 'propre', eligibles: 0, manquants: 1, raison: 'aucune-valeur',
    })
  })

  it('le raccourci officiel s’applique aussi à une ressource valeur', () => {
    const valeursN = [
      10, 20, 30, 40, 50,
      500, 700, 800, 900, 990,
      ...Array<number | null>(N - 10).fill(null),
    ]
    const res = fabriquerRessource(
      descripteur({ id: 'bornes_recharge', unit: 'bornes', composable: false, combinaison: 'somme' }),
      [ligneValeurs(valeursN, STATUTS_OFFICIELS)],
    )
    // Somme des communes 0 et 1 = 30 ; la valeur publiée E1 = 500.
    expect(statistiqueGroupeRessource(res, 0, [0, 1], { reference })).toEqual({
      valeur: 500, genre: 'propre', eligibles: 1, manquants: 0, raison: null,
    })
    // Département 29 : communes 0,1,2 -> valeur publiée 800, jamais la somme 60.
    expect(statistiqueGroupeRessource(res, 0, [0, 1, 2], { reference }).valeur).toBe(800)
  })

  it('le raccourci officiel passe avant la Combinaison : une Combinaison absente ne refuse pas la lecture propre', () => {
    const partsN = [
      0.1, 0.2, 0.3, 0.4, 0.5,
      0.5, 0.7, 0.8, 0.9, 0.99,
      ...Array<number | null>(N - 10).fill(null),
    ]
    const res = fabriquerRessource(
      descripteur({ id: 'raccordement_courbe', unit: '%', composable: false }),
      [ligneValeurs(partsN, STATUTS_OFFICIELS)],
    )
    // Le descripteur ne porte aucune Combinaison ; lire l'EPCI E1 (0,5 × 100 = 50)
    // reste possible parce qu'un officiel lit sa propre valeur publiée.
    expect(statistiqueGroupeRessource(res, 0, [0, 1], { reference })).toEqual({
      valeur: 50, genre: 'propre', eligibles: 1, manquants: 0, raison: null,
    })
    // Et une Combinaison invalide non plus ne bloque pas la lecture officielle.
    const invalide = fabriquerRessource(
      descripteur({ id: 'raccordement_courbe', unit: '%', composable: false, combinaison: 'total' }),
      [ligneValeurs(partsN, STATUTS_OFFICIELS)],
    )
    expect(statistiqueGroupeRessource(invalide, 0, [0, 1], { reference }).valeur).toBe(50)
  })
})

/* ------------------------------------------------------------------- rangs */

describe('Rangs d’une ligne de ressource v2', () => {
  it('classe les valeurs composables à l’échelle de l’unité, ex aequo en compétition, manquants sans rang', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'part', unit: '%', composable: true }),
      [ligneComposantes([10, 40, 40, 20, null], [100, 100, 100, 100, null], [M, M, M, M, NA])],
    )
    expect(rangsLigne(res, 0, [0, 1, 2, 3, 4])).toEqual({
      rangs: [
        { position: 4, exAequo: 1 },
        { position: 1, exAequo: 2 },
        { position: 1, exAequo: 2 },
        { position: 3, exAequo: 1 },
        { position: null, exAequo: null },
      ],
      eligibles: 4,
      manquants: 1,
    })
  })

  it('classe une ressource valeur sans appliquer de direction (1 = plus grand nombre)', () => {
    const res = fabriquerRessource(
      descripteur({ id: 'prix', unit: '€/m²', composable: false, combinaison: 'moyenne_des_valeurs' }),
      [ligneValeurs([-5, -1, -10], [M, M, M])],
    )
    expect(rangsLigne(res, 0, [0, 1, 2]).rangs.map(({ position }) => position)).toEqual([2, 1, 3])
  })
})

/* ----------------------------------------------------------- cohortes v2 */

const referenceCohortes = faireReference()

const STATUTS_COMMUNES: readonly CelluleStatus[] = [
  M, M, S, M, M,
  ...Array<CelluleStatus>(N - 5).fill(NA),
]

const populationN = [
  10_000, 25_000, null, 30_000, 8_000,
  ...Array<number | null>(N - 5).fill(null),
]

const ressourcePopulation = fabriquerRessource(
  descripteur({ id: 'population', unit: 'hab.', composable: false, combinaison: 'somme' }),
  [ligneValeurs(populationN, STATUTS_COMMUNES)],
)

const ressourcePart = fabriquerRessource(
  descripteur({ id: 'part_passoires', unit: '%', composable: true }),
  [ligneComposantes(NUMS_PCT, DENS_PCT, STATUTS_OFFICIELS)],
)

const STATUTS_MIN: readonly CelluleStatus[] = [
  M, M, M, M, M,
  ...Array<CelluleStatus>(N - 5).fill(NA),
]

const ressourceMin = fabriquerRessource(
  descripteur({ id: 'aedar_min', unit: 'équipements', composable: false, combinaison: 'minimum' }),
  [ligneValeurs([4, 9, 7, 2, 5, ...Array<number | null>(N - 5).fill(null)], STATUTS_MIN)],
)

const ctxCohortes: ContexteCohorte = {
  reference: referenceCohortes,
  ressources: new Map([
    ['population', ressourcePopulation],
    ['part_passoires', ressourcePart],
  ]),
}

const predicatPopulation = (condition: Extract<FiltrePopulation, { kind: 'predicat' }>['condition']): FiltrePopulation => ({
  kind: 'predicat',
  source: { kind: 'cellule', cellule: { resource: 'population', coordinates: {} }, niveau: 'commune' },
  condition,
})

describe('Cohortes — membres depuis la référence (Appartenance / Catégorie)', () => {
  const CRITERES: ReadonlyArray<readonly [string, CritereReference, number[]]> = [
    ['aav 042', { kind: 'appartenance', attribut: 'aav', valeurs: ['042'] }, [0]],
    ['uu 56301', { kind: 'appartenance', attribut: 'uu', valeurs: ['56301'] }, [2, 3]],
    ['bv 22119', { kind: 'appartenance', attribut: 'bv', valeurs: ['22119'] }, [1, 2]],
    ['epci E1', { kind: 'appartenance', attribut: 'epci', valeurs: ['E1'] }, [0, 1]],
    ['departement 29', { kind: 'appartenance', attribut: 'departement', valeurs: ['29'] }, [0, 1, 2]],
    ['ze 5305', { kind: 'appartenance', attribut: 'ze', valeurs: ['5305'] }, [1]],
    ['classe-densite 2', { kind: 'categorie', attribut: 'classe-densite', valeurs: ['2'] }, [0, 3]],
    ['littoral C', { kind: 'categorie', attribut: 'littoral', valeurs: ['C'] }, [0, 3]],
    ['categorie-aav 30', { kind: 'categorie', attribut: 'categorie-aav', valeurs: ['30'] }, [1, 4]],
    ['categorie-uu C', { kind: 'categorie', attribut: 'categorie-uu', valeurs: ['C'] }, [0, 2, 3]],
    ['categorie-bv 20', { kind: 'categorie', attribut: 'categorie-bv', valeurs: ['20'] }, [1, 2, 4]],
  ]

  it.each(CRITERES)('critère %s -> membres %j', (_libelle, critere, attendus) => {
    expect(resoudreCohorte({ niveau: 'commune', criteres: [critere] }, ctxCohortes)).toEqual(attendus)
  })

  it('plusieurs valeurs dans un critère : OU dans le critère', () => {
    expect(resoudreCohorte({
      niveau: 'commune',
      criteres: [{ kind: 'appartenance', attribut: 'departement', valeurs: ['29', '56'] }],
    }, ctxCohortes)).toEqual([0, 1, 2, 3, 4])
  })

  it('plusieurs critères : ET entre eux', () => {
    expect(resoudreCohorte({
      niveau: 'commune',
      criteres: [
        { kind: 'categorie', attribut: 'classe-densite', valeurs: ['2'] },
        { kind: 'appartenance', attribut: 'aav', valeurs: ['042'] },
      ],
    }, ctxCohortes)).toEqual([0])
  })

  it('un critère sans valeur ne retient aucun membre', () => {
    expect(resoudreCohorte({
      niveau: 'commune',
      criteres: [{ kind: 'appartenance', attribut: 'epci', valeurs: [] }],
    }, ctxCohortes)).toEqual([])
  })

  it('une appartenance absente (commune hors attraction) n’est jamais retenue', () => {
    // Aucune commune n’a d’aavId `000` : les codes hors sont null dans la référence.
    expect(resoudreCohorte({
      niveau: 'commune',
      criteres: [{ kind: 'appartenance', attribut: 'aav', valeurs: ['000'] }],
    }, ctxCohortes)).toEqual([])
  })
})

describe('Cohortes — Filtre de population (Kleene partagé) et critères combinés', () => {
  it('filtre sur une Cellule publiée : seuil au-moins, un statut sans valeur est Inconnu et exclu', () => {
    // Population : 10 000 (Non), 25 000 (Oui), 29003 supprimée (Inconnu), 30 000 (Oui), 8 000 (Non).
    expect(resoudreCohorte({
      niveau: 'commune',
      filtre: predicatPopulation({ kind: 'au-moins', valeur: 20_000 }),
    }, ctxCohortes)).toEqual([1, 3])
  })

  it('OU de Kleene : (population ≥ 20 000) OU (littoral C) — Inconnu OU Non reste Inconnu, exclu', () => {
    const filtre: FiltrePopulation = {
      kind: 'groupe',
      operateur: 'ou',
      enfants: [
        predicatPopulation({ kind: 'au-moins', valeur: 20_000 }),
        {
          kind: 'predicat',
          source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' },
          condition: { kind: 'dans', valeurs: ['C'] },
        },
      ],
    }
    // 29001 littoral C Oui ; 29002 population Oui ; 29003 Inconnu OU Non = Inconnu ; 56001 Oui ; 56002 Non OU Non = Non.
    expect(resoudreCohorte({ niveau: 'commune', filtre }, ctxCohortes)).toEqual([0, 1, 3])
  })

  it('ET de Kleene avec négation : (population ≥ 20 000) ET NON(littoral C)', () => {
    const filtre: FiltrePopulation = {
      kind: 'groupe',
      operateur: 'et',
      enfants: [
        predicatPopulation({ kind: 'au-moins', valeur: 20_000 }),
        {
          kind: 'predicat',
          source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' },
          condition: { kind: 'dans', valeurs: ['C'] },
          neg: true,
        },
      ],
    }
    // 29002 Oui ET Oui = Oui ; 56001 Oui ET Non = Non ; 29003 Inconnu ET Oui = Inconnu.
    expect(resoudreCohorte({ niveau: 'commune', filtre }, ctxCohortes)).toEqual([1])
  })

  it('NON Inconnu = Inconnu : la négation d’une valeur absente n’inclut jamais', () => {
    const filtre: FiltrePopulation = {
      kind: 'predicat',
      source: { kind: 'cellule', cellule: { resource: 'population', coordinates: {} }, niveau: 'commune' },
      condition: { kind: 'au-moins', valeur: 20_000 },
      neg: true,
    }
    // 29003 (Inconnu) reste Inconnu ; 29001 et 56002 (Non) deviennent Oui.
    expect(resoudreCohorte({ niveau: 'commune', filtre }, ctxCohortes)).toEqual([0, 4])
  })

  it('filtre sur attribut de référence (AAV) et prédicat au niveau plus grossier résolu sur l’ancêtre unique', () => {
    const filtreAav: FiltrePopulation = {
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'aav', niveau: 'commune' },
      condition: { kind: 'dans', valeurs: ['056'] },
    }
    expect(resoudreCohorte({ niveau: 'commune', filtre: filtreAav }, ctxCohortes)).toEqual([2, 3, 4])

    const filtreDepartement: FiltrePopulation = {
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'departement', niveau: 'departement' },
      condition: { kind: 'dans', valeurs: ['29'] },
    }
    // Le prédicat mesuré au département se résout sur l’ancêtre unique de chaque commune.
    expect(resoudreCohorte({ niveau: 'commune', filtre: filtreDepartement }, ctxCohortes)).toEqual([0, 1, 2])
  })

  it('un prédicat sur une valeur % compare la valeur affichée (stockée × 100)', () => {
    const resRaccordement = fabriquerRessource(
      descripteur({ id: 'raccordement_courbe', unit: '%', composable: false, combinaison: 'moyenne_des_valeurs' }),
      [ligneValeurs(
        [0.036, 0.02, null, 0.05, 0.01, ...Array<number | null>(N - 5).fill(null)],
        [M, M, NA, M, M, ...Array<CelluleStatus>(N - 5).fill(NA)],
      )],
    )
    const ctx: ContexteCohorte = {
      reference: referenceCohortes,
      ressources: new Map([['raccordement_courbe', resRaccordement]]),
    }
    const filtre: FiltrePopulation = {
      kind: 'predicat',
      source: { kind: 'cellule', cellule: { resource: 'raccordement_courbe', coordinates: {} }, niveau: 'commune' },
      condition: { kind: 'au-moins', valeur: 3 },
    }
    // 29001: 3,6 (Oui) ; 29002: 2 (Non) ; 29003: Inconnu ; 56001: 5 (Oui) ; 56002: 1 (Non).
    expect(resoudreCohorte({ niveau: 'commune', filtre }, ctx)).toEqual([0, 3])
  })

  it('critères de référence ET Filtre de population sont combinés par ET', () => {
    const cohorte: Cohorte = {
      niveau: 'commune',
      criteres: [{ kind: 'categorie', attribut: 'classe-densite', valeurs: ['2'] }],
      filtre: predicatPopulation({ kind: 'au-moins', valeur: 20_000 }),
    }
    // Classe 2 : 29001 (10 000, Non) et 56001 (30 000, Oui) -> seul 56001.
    expect(resoudreCohorte(cohorte, ctxCohortes)).toEqual([3])
  })

  it('prédicat plus fin que la cohorte ou sans ancêtre unique : neutre, les membres restent retenus', () => {
    const plusFin: FiltrePopulation = {
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' },
      condition: { kind: 'dans', valeurs: ['C'] },
    }
    expect(resoudreCohorte({ niveau: 'epci', filtre: plusFin }, ctxCohortes)).toEqual([5, 6])

    const sansAncetre: FiltrePopulation = {
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'aav', niveau: 'aav' },
      condition: { kind: 'dans', valeurs: ['042'] },
    }
    expect(resoudreCohorte({ niveau: 'epci', filtre: sansAncetre }, ctxCohortes)).toEqual([5, 6])
  })

  it('une Cellule non fournie au contexte ou un attribut inconnu vaut Inconnu, jamais retenu', () => {
    expect(resoudreCohorte({
      niveau: 'commune',
      filtre: {
        kind: 'predicat',
        source: { kind: 'cellule', cellule: { resource: 'absente', coordinates: {} }, niveau: 'commune' },
        condition: { kind: 'au-moins', valeur: 0 },
      },
    }, { reference: referenceCohortes })).toEqual([])

    expect(resoudreCohorte({
      niveau: 'commune',
      filtre: {
        kind: 'predicat',
        source: { kind: 'reference', attribut: 'inconnu', niveau: 'commune' },
        condition: { kind: 'dans', valeurs: ['x'] },
      },
    }, ctxCohortes)).toEqual([])
  })
})

describe('Cohortes — statistique par la loi et raccourci officiel', () => {
  it('cohorte de catégorie : Moyenne poolée × échelle, genre groupe_exact', () => {
    const cohorte: Cohorte = {
      niveau: 'commune',
      criteres: [{ kind: 'categorie', attribut: 'classe-densite', valeurs: ['2'] }],
    }
    // Membres 29001 (10/100) et 56001 (40/100) : (10 + 40) / 200 × 100 = 25 %.
    expect(statistiqueCohorteRessource(ressourcePart, 0, cohorte, ctxCohortes)).toEqual({
      valeur: 25, genre: 'groupe_exact', eligibles: 2, manquants: 0, raison: null,
    })
  })

  it('cohorte filtrée par la population : Statistique sur les seuls passants', () => {
    const cohorte: Cohorte = {
      niveau: 'commune',
      filtre: predicatPopulation({ kind: 'au-moins', valeur: 20_000 }),
    }
    // Passants 29002 (30/200) et 56001 (40/100) : (30 + 40) / 300 × 100 = 23,33 %.
    const resultat = statistiqueCohorteRessource(ressourcePart, 0, cohorte, ctxCohortes)
    expect(resultat.valeur).toBeCloseTo((70 / 300) * 100)
    expect(resultat).toMatchObject({ genre: 'groupe_exact', eligibles: 2, manquants: 0, raison: null })
  })

  it('cohorte égale à un EPCI : la loi lit la valeur publiée de l’EPCI, jamais la poolée', () => {
    const cohorte: Cohorte = {
      niveau: 'commune',
      criteres: [{ kind: 'appartenance', attribut: 'epci', valeurs: ['E1'] }],
    }
    // Poolée des communes E1 = 40/300 × 100 = 13,33 ; valeur publiée E1 = 50.
    expect(statistiqueCohorteRessource(ressourcePart, 0, cohorte, ctxCohortes)).toEqual({
      valeur: 50, genre: 'propre', eligibles: 1, manquants: 0, raison: null,
    })
  })

  it('cohorte égale à un département : la loi lit la valeur publiée du département', () => {
    const cohorte: Cohorte = {
      niveau: 'commune',
      criteres: [{ kind: 'appartenance', attribut: 'departement', valeurs: ['29'] }],
    }
    // Poolée des communes du 29 = 60/400 × 100 = 15 ; valeur publiée département 29 = 80.
    expect(statistiqueCohorteRessource(ressourcePart, 0, cohorte, ctxCohortes).valeur).toBe(80)
  })

  it('cohorte sur une ressource valeur : Combinaison déclarée (minimum) sur les membres', () => {
    const cohorte: Cohorte = {
      niveau: 'commune',
      criteres: [{ kind: 'categorie', attribut: 'littoral', valeurs: ['NC'] }],
    }
    // Communes littoral NC : 29002 (9), 29003 (7), 56002 (5) -> minimum 5.
    expect(statistiqueCohorteRessource(ressourceMin, 0, cohorte, ctxCohortes)).toEqual({
      valeur: 5, genre: 'groupe_exact', eligibles: 3, manquants: 0, raison: null,
    })
  })
})
