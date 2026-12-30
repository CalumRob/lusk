/**
 * Mémo du Rang aux coutures réelles (#1656 revue round 4) : le groupe n'est
 * résolu/classé qu'UNE fois par passe même quand la figure évalue des
 * milliers de lignes — via `composeFigure` (Nuage), `evaluerSegmentFigure`
 * (Barres) et `compterRetenusCondition` (compte « Retient… » de l'éditeur de
 * filtre). Un futur rebuild du contexte par ligne casserait ces gardes.
 * 3 000 communes synthétiques par test, très loin du budget de 5 s/test.
 * Fixtures pleinement typées (revue round 5) : aucun cast, gardes nommées.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort, CohortValue } from '@/atelier/types'
import type { Territoire, TerritoireType } from '@/payload/types'
import {
  entreeFiltreDepuisTest, resoudreFiltreDepuisListe, resoudreSpecFigure,
  type ListeConditionsCahier,
} from '../cahier/conditions/listeCahier'
import {
  cleIndexCohorte, indexCohorts, type CohortIndex,
} from '../cahier/figure/core/cohortes'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'
import { compterRetenusCondition } from '../cahier/figure/core/filtreNotions'
import { composeFigure } from '../cahier/figure/grammar'
import { evaluerSegmentFigure, type ContexteEvaluationSegment } from '../cahier/figure/core/segmentEvaluation'
import type { FigureSegmentResolu } from '../cahier/figure/core/segment'
import type { CahierFigureSpec, FigureCell } from '../cahier/figure/types'
import type { ConditionRang } from '../cahier/regles/types'

const NB = 3_000
const population: FigureCell = { resource: 'population', coordinates: {} }
const clePopulation = cleIndexCohorte(population, 'commune')

function territoireFixture(id: string, type: TerritoireType, epci: string | null): Territoire {
  return { territoire: id, type, nom: id, departement: '22', epci }
}
const reference: Territoire[] = [
  ...Array.from({ length: NB }, (_, i) => territoireFixture(String(100000 + i), 'commune', 'E1')),
  territoireFixture('E1', 'epci', null),
  territoireFixture('53', 'region', null),
]
/** Garde nommée des fixtures : un id absent est une erreur de fixture, jamais un `!`. */
function territoireAssure(id: string): Territoire {
  const trouve = reference.find((t) => t.territoire === id)
  if (!trouve) throw new Error(`Territoire de fixture absent de la référence : ${id}`)
  return trouve
}
const premiereCommune = territoireAssure(String(100000))
const epciE1 = territoireAssure('E1')

const discovery: FigureDiscoveryResource[] = [{
  resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie',
  sources: [], allowed_levels: ['commune', 'epci'],
  cellule: { coordinates: [], default_point: {} },
}]

const rangC: ConditionRang = {
  kind: 'rang', cellule: population, niveauMesure: 'commune', parmi: ['epci'],
  comparaison: { kind: 'top-pourcent', pourcentage: 10 },
}
const liste: ListeConditionsCahier = {
  entrees: {
    A: {
      condition: {
        kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['E1'],
      },
    },
    C: { condition: rangC },
  },
  allouees: 3,
}

/** Une cohorte dont chaque lecture de `value` d'une ligne est comptée. */
function cohorteComptee(compteur: { lecturesValeur: number }): AdmittedCohort {
  const lignes: CohortValue[] = Array.from({ length: NB }, (_, i) => ({
    territory: String(100000 + i), type: 'commune', nom: `c${i}`,
    value: NB - i, status: 'measured', sources: [],
  }))
  return {
    key: `${cellKey(population)}|commune`, cell: population, level: 'commune',
    availability: { status: 'available' },
    values: lignes.map((ligne) => new Proxy<CohortValue>(ligne, {
      get(cible, prop, recepteur) {
        if (prop === 'value') compteur.lecturesValeur += 1
        return Reflect.get(cible, prop, recepteur)
      },
    })),
  }
}

/** Une Map de cohortes comptant les lectures de la cohorte population. */
class CohortesComptees extends Map<string, CohortIndex> {
  lectures = 0
  override get(cle: string): CohortIndex | undefined {
    if (cle === clePopulation) this.lectures += 1
    return super.get(cle)
  }
}

describe('mémo du Rang aux coutures réelles — groupe résolu une fois par passe', () => {
  it('Nuage (composeFigure) : 3 000 lignes filtrées par le Rang, lectures de valeurs linéaires', () => {
    const compteur = { lecturesValeur: 0 }
    const cohorte = cohorteComptee(compteur)
    const specStockee: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: population, y: population },
      display: {}, texts: {}, filtre: 'C',
    }
    const model = composeFigure({
      spec: resoudreSpecFigure(specStockee, liste),
      reference,
      cohorts: [cohorte],
      discovery,
      cahierTerritory: premiereCommune,
    })
    // Top 10 % de 3 000 éligibles, valeurs distinctes ⇒ exactement 300 points.
    expect(model.points).toHaveLength(300)
    expect(model.filterInfo).toMatchObject({ retenues: 300, total: NB })
    // Linéaire : alignement du mémo (N) + lectures x/y par ligne (≤ 2N).
    // Quadratique (ancien chemin) : ~N² lectures.
    expect(compteur.lecturesValeur).toBeLessThan(6 * NB)
  })

  it('Barres (evaluerSegmentFigure) : le filtre Rang du segment résout son groupe une fois pour 3 000 membres', () => {
    const cohorte = cohorteComptee({ lecturesValeur: 0 })
    const index = indexCohorts([cohorte])
    const cohortsComptees = new CohortesComptees(index.entries())
    const { filtre } = resoudreFiltreDepuisListe('C', liste)
    const segment: FigureSegmentResolu = {
      cell: population,
      territory: { kind: 'cahier' },
      filtre,
    }
    const ctxSegment: ContexteEvaluationSegment = {
      reference,
      discovery,
      index: cohortsComptees,
      parCle: new Map([[cohorte.key, cohorte]]),
      cahier: epciE1,
      filtreFigure: { conditions: {}, expression: '', auto: true },
      contexteFiltre: {
        reference, cohorts: cohortsComptees, discovery,
        territoireFocal: premiereCommune, conditionsCahier: liste,
      },
      sources: [],
      sourcesVues: new Set(),
    }
    const resultat = evaluerSegmentFigure(segment, ctxSegment)
    expect(resultat.effetMembres).toEqual({ candidats: NB, passants: 300 })
    // Lectures de la cohorte population : valeur propre du segment (1) +
    // alignement du mémo du Rang (1) + recalcul sur passants (1) = 3.
    // Par-candidat (ancien chemin) : ~3 000.
    expect(cohortsComptees.lectures).toBeLessThanOrEqual(3)
  })

  it('FiltreEditor (compterRetenusCondition) : le compte « Retient… » lit la cohorte une fois', () => {
    const cohorte = cohorteComptee({ lecturesValeur: 0 })
    const cohortsComptees = new CohortesComptees(indexCohorts([cohorte]).entries())
    const entreeRang = entreeFiltreDepuisTest(rangC, { lettre: 'C', liste })
    if (!entreeRang) throw new Error('La Condition Rang C doit se convertir en entrée de filtre')
    const compte = compterRetenusCondition(entreeRang, reference.filter((t) => t.type === 'commune'), {
      reference, cohorts: cohortsComptees, discovery,
      territoireFocal: premiereCommune, conditionsCahier: liste,
    })
    expect(compte).toEqual({ retenus: 300, total: NB })
    expect(cohortsComptees.lectures).toBe(1)
  })
})
