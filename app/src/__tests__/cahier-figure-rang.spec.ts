/**
 * Condition Rang dans le Filtre de population d'une figure (#1656, Parmi
 * territorial revue round 11) : pour chaque candidat de la figure, le rang
 * est calculé dans SA partition territoriale (les territoires du niveau
 * mesuré partageant ses valeurs des catégories choisies — loi ADR-0053
 * unique), et le candidat passe s'il est dans la Comparaison. Cas calculés
 * à la main via l'interface publique du moteur
 * (`resoudreFiltreDepuisListe`, `analyserFiltrePourCible`) : ex æquo,
 * valeur manquante, partition propre à chaque candidat — en inclusion
 * Nuage comme en membres Barres. Même évaluateur que les Règles : jamais
 * un second calcul. Le plan de lecture ne porte que l'indicateur.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { resoudreFiltreDepuisListe, type ListeConditionsCahier } from '../cahier/conditions/listeCahier'
import { indexCohorts } from '../cahier/figure/core/cohortes'
import { analyserFiltrePourCible } from '../cahier/figure/core/filtre'
import { lecturesFiltre, resoudreFiltre } from '../cahier/figure/core/filtreNotions'
import type { ConditionRang } from '../cahier/regles/types'

const population = { resource: 'population', coordinates: {} }
const densite = { resource: 'densite', coordinates: {} }

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'A', epci: '200000001', departement: '22' },
  { territoire: '22002', type: 'commune', nom: 'B', epci: '200000001', departement: '22' },
  { territoire: '22003', type: 'commune', nom: 'C', epci: '200000001', departement: '22' },
  { territoire: '22004', type: 'commune', nom: 'D', epci: '200000001', departement: '22' },
  { territoire: '29001', type: 'commune', nom: 'E', epci: '200000002', departement: '29' },
  { territoire: '29002', type: 'commune', nom: 'F', epci: '200000002', departement: '29' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]

function cohorte(cell: { resource: string; coordinates: Record<string, string> }, level: string, rows: Array<[string, number | null]>): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`, cell, level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: level, nom: territory, value,
      status: value === null ? 'not_available' : 'measured', sources: [],
    })),
  } as AdmittedCohort
}

const cohorts = indexCohorts([
  // 22004 sans valeur : jamais compté dans sa partition, jamais retenu.
  cohorte(population, 'commune', [['22001', 100], ['22002', 100], ['22003', 50], ['22004', null], ['29001', 5], ['29002', 1]]),
  cohorte(densite, 'commune', [['22001', 500], ['22002', 600], ['22003', 700], ['29001', 800]]),
])
const discovery = [
  { resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie', indicator_id: 'population', sources: [], allowed_levels: ['commune', 'epci'], cellule: { coordinates: [], default_point: {} } },
  { resource_id: 'densite', label: 'Densité', unit: 'hab/km2', theme_id: 'demographie', indicator_id: 'densite', sources: [], allowed_levels: ['commune'], cellule: { coordinates: [], default_point: {} } },
] as never

/**
 * C = Rang population parmi [epci], top 50 %. Partitions par EPCI :
 * X (100, 100, 50, sans-valeur) → 3 éligibles, rangs 1, 1, 3, seuil 1,5 ;
 * Y (5, 1) → 2 éligibles, rangs 1, 2, seuil 1. Retenus : 22001, 22002, 29001.
 * D (densité ≥ 550) vit dans la liste mais n'est plus lue par le Rang.
 */
const listeFigure: ListeConditionsCahier = {
  entrees: {
    D: {
      condition: {
        kind: 'valeur', cellule: densite, niveauMesure: 'commune',
        condition: { kind: 'au-moins', valeur: 550 },
      },
    },
    C: {
      condition: {
        kind: 'rang', cellule: population, niveauMesure: 'commune', parmi: ['epci'],
        comparaison: { kind: 'top-pourcent', pourcentage: 50 },
      } as ConditionRang,
    },
  },
  allouees: 3,
}
const ctx = {
  reference, cohorts, discovery,
  territoireFocal: reference.find((t) => t.territoire === '22001')!,
  conditionsCahier: listeFigure,
}
const sur = (id: string): Territoire => reference.find((t) => t.territoire === id)!

describe('Rang dans le filtre de population — cas calculé à la main', () => {
  it('l\'expression « C » se résout sans refus et ne lit que l\'indicateur (aucune Cellule du « Parmi »)', () => {
    const { filtre, erreur } = resoudreFiltreDepuisListe('C', listeFigure)
    expect(erreur).toBeNull()
    expect(filtre.refus).toBeUndefined()
    const lectures = lecturesFiltre(filtre).map((l) => `${l.cell.resource}@${l.level}`).sort()
    expect(lectures).toEqual(['population@commune'])
  })

  it('inclusion Nuage : les têtes de chaque EPCI passent (ex æquo inclus), pas les autres', () => {
    const { filtre, erreur } = resoudreFiltreDepuisListe('C', listeFigure)
    expect(erreur).toBeNull()
    const { arbre } = resoudreFiltre(filtre)
    const retenues: string[] = []
    for (const ligne of reference.filter((t) => t.type === 'commune')) {
      const analyse = analyserFiltrePourCible(arbre, ligne, 'nuage', ctx)
      if (analyse.passants.some((t) => t.territoire === ligne.territoire)) retenues.push(ligne.territoire)
    }
    expect(retenues).toEqual(['22001', '22002', '29001'])
  })

  it('membres Barres : chaque EPCI ne retient que ses communes de tête', () => {
    const { filtre, erreur } = resoudreFiltreDepuisListe('C', listeFigure)
    expect(erreur).toBeNull()
    const { arbre } = resoudreFiltre(filtre)
    const analyse = analyserFiltrePourCible(arbre, sur('200000001'), 'barres', ctx)
    expect(analyse.effet).toBe('membres')
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['22001', '22002'])
    const analyseY = analyserFiltrePourCible(arbre, sur('200000002'), 'barres', ctx)
    expect(analyseY.passants.map((t) => t.territoire)).toEqual(['29001'])
  })
})
