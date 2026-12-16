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
  COMBINAISONS_VALEUR, ECHELLES_UNITES, ErreurLoi, combinaisonLigne, combinerValeurs,
  echelleUnite, genreDeCombinaison, lireValeurPropre, moyennePoolee,
  positionOfficielleDuGroupe, rangsLigne, statistiqueGroupeRessource, valeursDesComposantes,
  valeursLigne,
  type ComposantesAlignees, type CombinaisonValeur, type ValeursAlignees,
} from '@/comparaison/loi'
import type { CelluleStatus } from '@/payload/celluleStatus'

const M: CelluleStatus = 'measured'
const S: CelluleStatus = 'suppressed'
const NA: CelluleStatus = 'not_available'

/**
 * Les 23 unités du catalogue v2 vivant (API locale, référence rapport_1365,
 * 2026-12-16) et leur échelle. Un producteur qui publie une unité hors de
 * cette liste fait échouer `echelleUnite` — jamais un taux faux d'un facteur
 * 1 000.
 */
const UNITES_CATALOGUE: ReadonlyArray<readonly [string, number]> = [
  ['%', 100],
  ['adhésion', 1],
  ['bornes', 1],
  ['bornes / 1 000 hab', 1000],
  ['bornes / station', 1],
  ['ha', 1],
  ['hab.', 1],
  ['hab/km²', 1],
  ['km', 1],
  ['km / 1 000 hab', 1000],
  ['km / 1 000 hab.', 1000],
  ['m²/hab', 1],
  ['pers./ménage', 1],
  ['places / 1 000 hab', 1000],
  ['places vélo / place voiture', 1],
  ['salariés', 1],
  ['stations', 1],
  ['stations / 1 000 hab', 1000],
  ['équipements', 1],
  ['équipements / adresse', 1],
  ['‰/an', 1000],
  ['€', 1],
  ['€/m²', 1],
]

const composantes = (
  numerateurs: (number | null)[],
  denominateurs: (number | null)[],
  statuts: CelluleStatus[] = numerateurs.map(() => M),
): ComposantesAlignees => ({ numerateurs, denominateurs, statuts })

describe('échelle d’unité depuis son texte (liste fermée)', () => {
  it.each(UNITES_CATALOGUE)('%s -> ×%d', (unite, echelle) => {
    expect(echelleUnite(unite)).toBe(echelle)
  })

  it('couvre exactement les 23 unités du catalogue, sans unité en plus ni en moins', () => {
    expect(UNITES_CATALOGUE).toHaveLength(23)
    expect(Object.keys(ECHELLES_UNITES).sort()).toEqual(UNITES_CATALOGUE.map(([unite]) => unite).sort())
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
  membre('departement', '29', 'Vingt-Neuf'),
  membre('departement', '56', 'Cinquante-Six'),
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

  it('valeursLigne applique l’échelle aux composables et garde les valeurs brutes', () => {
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
