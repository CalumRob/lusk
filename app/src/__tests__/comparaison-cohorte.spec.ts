/**
 * La comparaison partagée au-dessus des cohortes acquises (#1366, #1505) :
 * statistiques de groupe par la loi (Moyenne poolée, Combinaison déclarée,
 * raccourci officiel) et rang orienté une seule fois, sur des cas calculés à
 * la main.
 */
import { describe, expect, it } from 'vitest'

import { comparerCohorte, kindStatistiqueCohorte } from '@/comparaison/comparaisonCohorte'
import type { AdmittedCohort, CohortSource, CohortValue } from '@/cellules/types'
import type { MembreReference, Reference } from '@/donnees'
import type { CelluleStatus } from '@/payload/celluleStatus'

const SOURCE: CohortSource = {
  sourceId: 'insee_rp', name: 'INSEE - Recensement', vintageId: '2023', version: '2023',
}

function membre(type: MembreReference['type'], id: string, extra: Partial<MembreReference> = {}): MembreReference {
  return {
    type, id, nom: id, departementId: '22', epciId: null, classeDensiteCode: null, littoralCode: null,
    aavId: null, aavCategorieCode: null, uuId: null, uuCategorieCode: null,
    bvId: null, bvCategorieCode: null, zeId: null, ...extra,
  }
}

function reference(membres: readonly MembreReference[]): Reference {
  return {
    set: 'tous_territoires',
    version: 'ref-test',
    membres,
    parCle: new Map(membres.map((m) => [`${m.type}:${m.id}`, m])),
    positionParCle: new Map(membres.map((m, index) => [`${m.type}:${m.id}`, index])),
  }
}

function valeur(territory: string, value: number | null, status: CelluleStatus = 'measured',
  components: { numerateur?: number; denominateur?: number } = {}): CohortValue {
  return { territory, type: 'commune', nom: territory, value, status, sources: [SOURCE], ...components }
}

function cohorte(
  values: readonly CohortValue[],
  options: {
    resource?: string
    level?: AdmittedCohort['level']
    composable?: boolean
    combinaison?: AdmittedCohort['combinaison']
  } = {},
): AdmittedCohort {
  return {
    key: 'cle',
    cell: { resource: options.resource ?? 'ressource', coordinates: {} },
    level: options.level ?? 'commune',
    availability: { status: 'available' },
    values: [...values],
    ...(options.composable ? { echelle: 100 } : {}),
    ...(options.combinaison ? { combinaison: options.combinaison } : {}),
  }
}

describe('comparerCohorte — la loi au-dessus des Cellules acquises', () => {
  const troisCommunes = [membre('commune', 'A'), membre('commune', 'B'), membre('commune', 'C')]

  it('compose une Moyenne poolée (Σ numérateurs / Σ dénominateurs) et oriente le rang', () => {
    const ref = reference(troisCommunes)
    const cohort = cohorte([
      valeur('A', 30, 'measured', { numerateur: 30, denominateur: 100 }),
      valeur('B', 20, 'measured', { numerateur: 10, denominateur: 50 }),
      valeur('C', 40, 'measured', { numerateur: 40, denominateur: 100 }),
    ], { composable: true })
    expect(kindStatistiqueCohorte(cohort)).toBe('moyenne_poolee')

    const plus = comparerCohorte({
      cohorte: cohort, reference: ref, groupe: [0, 1, 2], focal: { type: 'commune', id: 'A' },
      direction: 'plus-est-mieux',
    })
    expect(plus.focal).toMatchObject({ value: 30, status: 'measured', found: true })
    // (30 + 10 + 40) / (100 + 50 + 100) × 100 = 32.
    expect(plus.statistique).toMatchObject({
      kind: 'moyenne_poolee', valeur: 32, eligibles: 3,
      membresEligibles: ['A', 'B', 'C'], officiel: false, genre: 'groupe_exact',
    })
    // 40 > 30 > 20 : A est 2e sur 3.
    expect(plus.rang).toEqual({ position: 2, size: 3, ties: null })

    const moins = comparerCohorte({
      cohorte: cohort, reference: ref, groupe: [0, 1, 2], focal: { type: 'commune', id: 'A' },
      direction: 'moins-est-mieux',
    })
    expect(moins.rang).toEqual({ position: 2, size: 3, ties: null })
    const meilleur = comparerCohorte({
      cohorte: cohort, reference: ref, groupe: [0, 1, 2], focal: { type: 'commune', id: 'C' },
      direction: 'moins-est-mieux',
    })
    expect(meilleur.rang).toEqual({ position: 3, size: 3, ties: null })
  })

  it('clé les membres par territoire même pour une cohorte ordonnée par cibles (#1561)', () => {
    const quatreCommunes = [
      membre('commune', 'A'), membre('commune', 'B'),
      membre('commune', 'C'), membre('commune', 'D'),
    ]
    const ref = reference(quatreCommunes)
    // Même longueur et mêmes extrémités que la référence, ordre différent au milieu.
    const ciblesOrdonnees = cohorte([
      valeur('A', 1), valeur('C', 10), valeur('B', 100), valeur('D', 1000),
    ], { combinaison: 'somme' })
    const sousGroupe = comparerCohorte({
      cohorte: ciblesOrdonnees, reference: ref, groupe: [0, 2], focal: { type: 'commune', id: 'A' },
    })
    expect(sousGroupe.statistique).toMatchObject({ valeur: 11, eligibles: 2 })
  })

  it('applique la Combinaison déclarée d’une ressource valeur (somme, min, max, moyenne)', () => {
    const ref = reference(troisCommunes)
    const somme = cohorte([
      valeur('A', 7), valeur('B', 5), valeur('C', 3),
    ], { combinaison: 'somme' })
    const resultat = comparerCohorte({
      cohorte: somme, reference: ref, groupe: [0, 1, 2], focal: { type: 'commune', id: 'A' },
    })
    expect(resultat.statistique).toMatchObject({
      kind: 'somme', valeur: 15, eligibles: 3, genre: 'groupe_exact',
    })
    expect(resultat.rang).toEqual({ position: 1, size: 3, ties: null })

    const moyenne = cohorte([
      valeur('A', 10), valeur('B', 40),
    ], { combinaison: 'moyenne_des_valeurs' })
    const resultatMoyenne = comparerCohorte({
      cohorte: moyenne, reference: ref, groupe: [0, 1], focal: { type: 'commune', id: 'A' },
      direction: 'moins-est-mieux',
    })
    expect(resultatMoyenne.statistique).toMatchObject({
      kind: 'moyenne_des_valeurs', valeur: 25, genre: 'groupe_approche',
    })
    expect(resultatMoyenne.rang).toEqual({ position: 1, size: 2, ties: null })
  })

  it('lit le raccourci du niveau officiel : le groupe égal à l’EPCI lit la Cellule publiée', () => {
    const ref = reference([
      membre('commune', 'A', { epciId: 'E' }),
      membre('commune', 'B', { epciId: 'E' }),
      membre('commune', 'C', { epciId: 'E' }),
      membre('epci', 'E'),
    ])
    const cohort = cohorte([
      valeur('A', 30, 'measured', { numerateur: 30, denominateur: 100 }),
      valeur('B', 20, 'measured', { numerateur: 10, denominateur: 50 }),
      valeur('C', 40, 'measured', { numerateur: 40, denominateur: 100 }),
    ], { composable: true })
    const officielle = cohorte([
      { territory: 'E', type: 'epci', nom: 'E', value: 55, status: 'measured', sources: [SOURCE] },
    ], { composable: true, level: 'epci' })
    const resultat = comparerCohorte({
      cohorte: cohort, cohortesOfficielles: [officielle], reference: ref,
      groupe: [0, 1, 2], focal: { type: 'commune', id: 'A' },
    })
    expect(resultat.statistique).toMatchObject({
      kind: 'moyenne_poolee', valeur: 55, eligibles: 3,
      membresEligibles: ['A', 'B', 'C'], officiel: true, genre: 'propre',
    })
    // Le rang reste celui des valeurs des communes du groupe.
    expect(resultat.rang).toEqual({ position: 2, size: 3, ties: null })
  })

  it('exclut les statuts sans valeur ; un seul membre éligible suffit (règle de la loi)', () => {
    const ref = reference(troisCommunes)
    const cohort = cohorte([
      valeur('A', 10),
      valeur('B', null, 'suppressed'),
      valeur('C', null, 'not_available'),
    ], { combinaison: 'somme' })
    const resultat = comparerCohorte({
      cohorte: cohort, reference: ref, groupe: [0, 1, 2], focal: { type: 'commune', id: 'A' },
    })
    expect(resultat.statistique).toMatchObject({
      valeur: 10, eligibles: 1, membresEligibles: ['A'], genre: 'groupe_exact',
    })
    expect(resultat.rang).toEqual({ position: 1, size: 1, ties: null })
  })

  it('ne supprime jamais la Cellule publiée du niveau officiel, même avec un seul membre', () => {
    const ref = reference([
      membre('commune', 'A', { epciId: 'E' }),
      membre('epci', 'E'),
    ])
    const cohort = cohorte([
      valeur('A', 30, 'not_available'),
    ], { composable: true })
    const officielle = cohorte([
      { territory: 'E', type: 'epci', nom: 'E', value: 55, status: 'measured', sources: [SOURCE] },
    ], { composable: true, level: 'epci' })
    const resultat = comparerCohorte({
      cohorte: cohort, cohortesOfficielles: [officielle], reference: ref,
      groupe: [0], focal: { type: 'commune', id: 'A' },
    })
    // L'EPCI d'une seule commune lit sa valeur publiée : la règle d'éligibilité
    // du groupe ne la supprime pas.
    expect(resultat.statistique).toMatchObject({
      valeur: 55, eligibles: 0, membresEligibles: [], officiel: true, genre: 'propre',
    })
    expect(resultat.rang).toBeNull()
  })

  it('gère un focal hors du groupe : taille et ex æquo restent ceux du groupe', () => {
    const ref = reference(troisCommunes)
    const cohort = cohorte([valeur('A', 10), valeur('B', 10), valeur('C', 10)], { combinaison: 'somme' })
    const resultat = comparerCohorte({
      cohorte: cohort, reference: ref, groupe: [0, 1], focal: { type: 'commune', id: 'C' },
    })
    expect(resultat.rang).toEqual({ position: 1, size: 2, ties: 2 })
  })

  it('rend null sans cohorte disponible', () => {
    const ref = reference(troisCommunes)
    const indisponible: AdmittedCohort = {
      ...cohorte([], { combinaison: 'somme' }),
      availability: { status: 'publication_unavailable', reason: 'publication_absent', family: 'v2' },
    }
    const resultat = comparerCohorte({
      cohorte: indisponible, reference: ref, groupe: [0, 1], focal: { type: 'commune', id: 'A' },
    })
    expect(resultat.statistique).toBeNull()
    expect(resultat.rang).toBeNull()
    expect(resultat.focal).toMatchObject({ value: null, found: false })
  })
})
