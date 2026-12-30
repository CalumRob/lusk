/**
 * Condition Rang (#1656, ADR-0060 décision 5 ; loi ADR-0053 inchangée) :
 * Indicateur → Parmi (expression sur les Conditions du Cahier, évaluée
 * relativement au territoire du Modèle) → Comparaison. Cas calculés à la
 * main via l'interface publique (`evaluerCondition`, `evaluerRegle`,
 * `resoudreGroupeRang`, `rangDuTerritoire`) : ex æquo au meilleur rang,
 * N % premiers (rang ≤ N % × effectif), N derniers depuis le bas, Inconnu
 * sous 2 valeurs classées, Parmi illisible ou cyclique refusé.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { rangMembre, rangMembreDepuisBas, rangs, type ValeursAlignees } from '../comparaison/loi'
import { indexCohorts, type CohortIndex } from '../cahier/figure/core/cohortes'
import type { ListeConditionsCahier } from '../cahier/conditions/listeCahier'
import { lecturesRegleModele } from '@/atelier/acquisition'
import type { Cahier } from '../cahier/cahier'
import { REGLE_CONDITION_RELATIVE_EXCLUE_TEXT } from '../cahier/content'
import {
  cellulesLuesCondition, conditionRelativeAuTerritoire, descripteurCondition, evaluerCondition, rangDuTerritoire,
  resoudreGroupeRang, valeurLueCondition, validerCondition, verbaliserCondition,
} from '../cahier/regles/registreConditions'
import { evaluerChoix, evaluerRegle } from '../cahier/regles/evaluer'
import { regleSpecInvalidePath } from '../cahier/regles/validation'
import { contexteEvaluationRegles } from '../cahier/regles/visibilitePage'
import { cleIndexCohorte } from '../cahier/figure/core/cohortes'
import { CONDITION_KINDS, type ConditionComparaisonRang, type ConditionRang } from '../cahier/regles/types'

const population = { resource: 'population', coordinates: {} }

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'A', epci: '200000001', departement: '22' },
  { territoire: '22002', type: 'commune', nom: 'B', epci: '200000001', departement: '22' },
  { territoire: '22003', type: 'commune', nom: 'C', epci: '200000001', departement: '22' },
  { territoire: '22004', type: 'commune', nom: 'D', epci: '200000001', departement: '22' },
  { territoire: '29001', type: 'commune', nom: 'E', epci: '200000002', departement: '29' },
  { territoire: '29002', type: 'commune', nom: 'F', epci: '200000002', departement: '29' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '22', type: 'departement', nom: 'D22', epci: null, departement: null },
  { territoire: '29', type: 'departement', nom: 'D29', epci: null, departement: null },
] as Territoire[]

// discovery au format FigureDiscoveryResource[] (celluleTexte l'exige)
const discovery = [{
  resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie',
  indicator_id: 'population', sources: [], allowed_levels: ['commune', 'epci'],
  cellule: { coordinates: [], default_point: {} },
}] as never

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

const baseCohorts = indexCohorts([
  cohorte(population, 'commune', [['22001', 100], ['22002', 100], ['22003', 50], ['22004', 10], ['29001', 5], ['29002', 1]]),
  cohorte(population, 'epci', [['200000001', 260], ['200000002', 6]]),
])
const ctx = { reference, cohorts: baseCohorts, discovery, territoireFocal: null }
const sur = (id: string): Territoire => reference.find((t) => t.territoire === id)!

/** A = « même EPCI que le territoire » (attribut relatif) ; B = population ≥ 50. */
const listeParmi: ListeConditionsCahier = {
  entrees: {
    A: {
      condition: {
        kind: 'attribut', attribut: 'epci', niveauMesure: 'commune',
        valeurs: ['@territoire'],
      },
    },
    B: {
      condition: {
        kind: 'valeur', cellule: population, niveauMesure: 'commune',
        condition: { kind: 'au-moins', valeur: 50 },
      },
    },
  },
  allouees: 2,
}
const ctxListe = { ...ctx, conditionsCahier: listeParmi }

const rangBase = (comparaison: ConditionComparaisonRang, parmi = 'A'): ConditionRang => ({
  kind: 'rang',
  cellule: population,
  niveauMesure: 'commune',
  parmi,
  comparaison,
})

describe('Condition Rang — la loi ADR-0053 inchangée (rangMembre / rangs)', () => {
  it('ex æquo au meilleur rang : 100, 100, 50, 10 → rangs 1, 1, 3, 4', () => {
    const vals: ValeursAlignees = { valeurs: [100, 100, 50, 10], statuts: ['measured', 'measured', 'measured', 'measured'] }
    expect(rangs(vals, [0, 1, 2, 3]).rangs.map((r) => r.position)).toEqual([1, 1, 3, 4])
    expect(rangMembre(vals, [0, 1, 2, 3], 2)).toMatchObject({ position: 3, exAequo: 1, eligibles: 4 })
    // Depuis le bas : 10 → rang 1, 50 → rang 2, les deux 100 → rang 3.
    expect(rangMembreDepuisBas(vals, [0, 1, 2, 3], 3)).toMatchObject({ position: 1, eligibles: 4 })
    expect(rangMembreDepuisBas(vals, [0, 1, 2, 3], 2)).toMatchObject({ position: 2 })
    expect(rangMembreDepuisBas(vals, [0, 1, 2, 3], 0)).toMatchObject({ position: 3, exAequo: 2 })
  })
})

describe('Condition Rang — Parmi sur les Conditions du Cahier, relatif au territoire', () => {
  it('Parmi « A » (même EPCI que le territoire) : le rang se calcule dans l’EPCI du focal', () => {
    // EPCI X : 100, 100, 50, 10 → rangs 1, 1, 3, 4. Top 25 % = rang ≤ 1 (25 % × 4).
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 25 })
    expect(evaluerCondition(cond, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeParmi)).toBe('oui')
    expect(evaluerCondition(cond, sur('22003'), { ...ctxListe, territoireFocal: sur('22003') }, listeParmi)).toBe('non')
    // EPCI Y : 5, 1 → top 50 % = rang ≤ 1 (50 % × 2).
    const cond50 = rangBase({ kind: 'top-pourcent', pourcentage: 50 })
    expect(evaluerCondition(cond50, sur('29001'), { ...ctxListe, territoireFocal: sur('29001') }, listeParmi)).toBe('oui')
    expect(rangDuTerritoire(cond, sur('22003'), { ...ctxListe, territoireFocal: sur('22003') }, listeParmi)).toEqual({ rang: 3, total: 4 })
  })

  it('Parmi « B » (population ≥ 50, absolu) : le groupe est le même pour tous les territoires', () => {
    // Passants : 22001 (100), 22002 (100), 22003 (50) → rangs 1, 1, 3 sur 3.
    const cond = rangBase({ kind: 'rang-max', rang: 1 }, 'B')
    expect(evaluerCondition(cond, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeParmi)).toBe('oui')
    expect(evaluerCondition(cond, sur('22003'), { ...ctxListe, territoireFocal: sur('22003') }, listeParmi)).toBe('non')
    // 22004 n’a pas la valeur requise pour être du groupe : Inconnu, jamais Non inventé.
    expect(evaluerCondition(cond, sur('22004'), { ...ctxListe, territoireFocal: sur('22004') }, listeParmi)).toBe('inconnu')
    expect(rangDuTerritoire(cond, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeParmi)).toEqual({ rang: 1, total: 3 })
    expect(valeurLueCondition(cond, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeParmi)).toBe('rang 1 sur 3')
  })

  it('Parmi composé « A ET B » : intersection des deux Conditions', () => {
    // Dans EPCI X et ≥ 50 : 22001, 22002, 22003 → même calcul que « B » ci-dessus.
    const cond = rangBase({ kind: 'rang-max', rang: 3 }, 'A ET B')
    expect(evaluerCondition(cond, sur('22003'), { ...ctxListe, territoireFocal: sur('22003') }, listeParmi)).toBe('oui')
    expect(rangDuTerritoire(cond, sur('22003'), { ...ctxListe, territoireFocal: sur('22003') }, listeParmi)).toEqual({ rang: 3, total: 3 })
    const groupe = resoudreGroupeRang(cond, listeParmi, { ...ctxListe, territoireFocal: sur('22001') })
    expect(groupe.erreur).toBeNull()
    expect(groupe.passants.map((t) => t.territoire)).toEqual(['22001', '22002', '22003'])
    expect(groupe.candidats).toHaveLength(6)
  })

  it('mesuré sur un ancêtre : le rang de l’EPCI du territoire dans le groupe des EPCI', () => {
    // B2 = population de l’EPCI ≥ 50, mesurée au niveau EPCI : dans le groupe
    // des EPCI, seul EPCI X (260) passe — EPCI Y (6) est hors groupe.
    const listeEpci: ListeConditionsCahier = {
      entrees: {
        B: {
          condition: {
            kind: 'valeur', cellule: population, niveauMesure: 'epci',
            condition: { kind: 'au-moins', valeur: 50 },
          },
        },
      },
      allouees: 1,
    }
    const c = { ...ctx, conditionsCahier: listeEpci }
    const cond: ConditionRang = {
      kind: 'rang', cellule: population, niveauMesure: 'epci', parmi: 'B',
      comparaison: { kind: 'rang-max', rang: 1 },
    }
    const groupe = resoudreGroupeRang(cond, listeEpci, c)
    expect(groupe.passants.map((t) => t.territoire)).toEqual(['200000001'])
    // Un seul passant donc une seule valeur classée → Inconnu (jamais « rang 1 sur 1 »).
    expect(evaluerCondition(cond, sur('22001'), c, listeEpci)).toBe('inconnu')
    expect(rangDuTerritoire(cond, sur('22001'), c, listeEpci)).toBeNull()
  })
})

describe('Condition Rang — comparaisons (N premiers, N %, N derniers, N % derniers)', () => {
  it('ex æquo : « rang au plus 1 » inclut les deux premiers ex æquo, pas le rang 3', () => {
    const cond = rangBase({ kind: 'rang-max', rang: 1 })
    expect(evaluerCondition(cond, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeParmi)).toBe('oui')
    expect(evaluerCondition(cond, sur('22002'), { ...ctxListe, territoireFocal: sur('22002') }, listeParmi)).toBe('oui')
    expect(evaluerCondition(cond, sur('22003'), { ...ctxListe, territoireFocal: sur('22003') }, listeParmi)).toBe('non') // rang 3
    expect(evaluerCondition(rangBase({ kind: 'rang-max', rang: 3 }), sur('22003'), { ...ctxListe, territoireFocal: sur('22003') }, listeParmi)).toBe('oui')
  })

  it('« N derniers » compte depuis la plus basse valeur : 10 est le dernier des 4 de l’EPCI X', () => {
    const cond = rangBase({ kind: 'rang-bas-max', rang: 1 })
    expect(evaluerCondition(cond, sur('22004'), { ...ctxListe, territoireFocal: sur('22004') }, listeParmi)).toBe('oui') // 10, dernier
    expect(evaluerCondition(cond, sur('22003'), { ...ctxListe, territoireFocal: sur('22003') }, listeParmi)).toBe('non') // 50, avant-dernier
    expect(evaluerCondition(rangBase({ kind: 'rang-bas-max', rang: 2 }), sur('22003'), { ...ctxListe, territoireFocal: sur('22003') }, listeParmi)).toBe('oui')
  })

  it('N % premiers sur 43 éligibles : seuil 4,3 → rangs 1 à 4', () => {
    const ref: Territoire[] = Array.from({ length: 43 }, (_, i) => ({
      territoire: String(100 + i), type: 'commune', nom: `c${i}`, epci: null, departement: null,
    } as Territoire))
    const rows = ref.map((t, i) => [t.territoire, 43 - i] as [string, number])
    const liste: ListeConditionsCahier = {
      entrees: {
        A: {
          condition: {
            kind: 'valeur', cellule: population, niveauMesure: 'commune',
            condition: { kind: 'au-moins', valeur: 1 },
          },
        },
      },
      allouees: 1,
    }
    const c = { reference: ref, cohorts: indexCohorts([cohorte(population, 'commune', rows)]), discovery, conditionsCahier: liste, territoireFocal: null }
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 10 })
    expect(evaluerCondition(cond, ref[3]!, c, liste)).toBe('oui') // rang 4
    expect(evaluerCondition(cond, ref[4]!, c, liste)).toBe('non') // rang 5
  })

  it('N % derniers avec ex æquo en bas : les deux valeurs 1 sont dernières', () => {
    const ref: Territoire[] = ['a', 'b', 'c', 'd'].map((id) => ({
      territoire: id, type: 'commune', nom: id, epci: null, departement: null,
    } as Territoire))
    const liste: ListeConditionsCahier = {
      entrees: {
        A: {
          condition: {
            kind: 'valeur', cellule: population, niveauMesure: 'commune',
            condition: { kind: 'au-moins', valeur: 1 },
          },
        },
      },
      allouees: 1,
    }
    const c = { reference: ref, cohorts: indexCohorts([cohorte(population, 'commune', [['a', 10], ['b', 5], ['c', 1], ['d', 1]])]), discovery, conditionsCahier: liste, territoireFocal: null }
    // Rangs depuis le bas : 1, 1, 3, 4 → bottom 50 % = rangBas ≤ 2 → les deux « 1 ».
    const cond = rangBase({ kind: 'bottom-pourcent', pourcentage: 50 })
    expect(evaluerCondition(cond, ref[2]!, c, liste)).toBe('oui')
    expect(evaluerCondition(cond, ref[3]!, c, liste)).toBe('oui')
    expect(evaluerCondition(cond, ref[1]!, c, liste)).toBe('non')
  })
})

describe('Condition Rang — Inconnu', () => {
  it('territoire sans valeur classée → Inconnu', () => {
    const c = {
      ...ctxListe,
      cohorts: indexCohorts([cohorte(population, 'commune', [['22001', null], ['22002', 100], ['22003', 50]])]),
    }
    expect(evaluerCondition(rangBase({ kind: 'rang-max', rang: 1 }), sur('22001'), c, listeParmi)).toBe('inconnu')
    expect(rangDuTerritoire(rangBase({ kind: 'rang-max', rang: 1 }), sur('22001'), c, listeParmi)).toBeNull()
  })

  it('moins de 2 valeurs classées dans le groupe → Inconnu, jamais « rang 1 sur 1 »', () => {
    const c = {
      ...ctxListe,
      cohorts: indexCohorts([cohorte(population, 'commune', [['22001', 100], ['22002', null], ['22003', null], ['22004', null]])]),
    }
    const cond = rangBase({ kind: 'rang-max', rang: 1 })
    expect(evaluerCondition(cond, sur('22001'), c, listeParmi)).toBe('inconnu')
    expect(valeurLueCondition(cond, sur('22001'), c, listeParmi)).toBeNull()
  })

  it('cellule sans ressource (brouillon frais) → Inconnu', () => {
    const cond = { ...rangBase({ kind: 'rang-max', rang: 1 }), cellule: { resource: '', coordinates: {} } }
    expect(evaluerCondition(cond, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeParmi)).toBe('inconnu')
  })

  it('ancêtre introuvable → Inconnu', () => {
    const orphelin = { territoire: '99999', type: 'commune', nom: 'X', epci: 'introuvable', departement: null } as Territoire
    const c = { ...ctxListe, reference: [...reference, orphelin] }
    const cond: ConditionRang = {
      kind: 'rang', cellule: population, niveauMesure: 'epci', parmi: 'B',
      comparaison: { kind: 'rang-max', rang: 1 },
    }
    expect(evaluerCondition(cond, orphelin, c, listeParmi)).toBe('inconnu')
  })
})

describe('Condition Rang — Parmi refusé : illisible, lettre absente, cycle', () => {
  it('expression qui ne s’analyse pas → erreur nommée, aucun passant, évaluation Inconnu', () => {
    const cond = rangBase({ kind: 'rang-max', rang: 1 }, 'A ET')
    const groupe = resoudreGroupeRang(cond, listeParmi, { ...ctxListe, territoireFocal: sur('22001') })
    expect(groupe.erreur?.message.length).toBeGreaterThan(0)
    expect(groupe.passants).toEqual([])
    expect(evaluerCondition(cond, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeParmi)).toBe('inconnu')
  })

  it('lettre absente de la liste → refus nommé', () => {
    const cond = rangBase({ kind: 'rang-max', rang: 1 }, 'Z')
    const groupe = resoudreGroupeRang(cond, listeParmi, ctxListe)
    expect(groupe.erreur?.message).toContain('Z')
    expect(evaluerCondition(cond, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeParmi)).toBe('inconnu')
  })

  it('Parmi qui nomme la Condition Rang elle-même → refusé avec raison (direct)', () => {
    const liste: ListeConditionsCahier = {
      entrees: {
        A: listeParmi.entrees.A!,
        C: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'C') },
      },
      allouees: 3,
    }
    const c = { ...ctx, conditionsCahier: liste, territoireFocal: null }
    const groupe = resoudreGroupeRang(liste.entrees.C!.condition as ConditionRang, liste, c, { lettrePropre: 'C', territoireFocal: sur('22001') })
    expect(groupe.erreur?.message).toMatch(/elle-même|lui-même|renvoie/)
    expect(evaluerCondition(liste.entrees.C!.condition as ConditionRang, sur('22001'), c, liste)).toBe('inconnu')
  })

  it('cycle indirect (C parmi D, D parmi C) → refusé avec raison', () => {
    const liste: ListeConditionsCahier = {
      entrees: {
        A: listeParmi.entrees.A!,
        C: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'D') },
        D: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'C') },
      },
      allouees: 4,
    }
    const c = { ...ctx, conditionsCahier: liste, territoireFocal: null }
    const groupe = resoudreGroupeRang(liste.entrees.C!.condition as ConditionRang, liste, c, { lettrePropre: 'C', territoireFocal: sur('22001') })
    expect(groupe.erreur?.message).toMatch(/elle-même|lui-même|renvoie/)
    // Via une Règle publique, le cycle rend Inconnu — jamais une boucle ni un Oui.
    const res = evaluerRegle('C', liste, sur('22001'), c)
    expect(res).toMatchObject({ kind: 'evaluee', valeur: 'inconnu', correspond: false })
  })

  it('liste vide fournie : le « Parmi » nomme une lettre absente → Inconnu (la liste est requise, revue 4)', () => {
    expect(evaluerCondition(rangBase({ kind: 'rang-max', rang: 1 }), sur('22001'), ctx, { entrees: {}, allouees: 0 })).toBe('inconnu')
  })
})

describe('Condition Rang — registre : kind, validation, cellules, verbalisation', () => {
  it('le kind est dans le registre, masqué du sélecteur (il se choisit par la bascule Valeur | Rang)', () => {
    expect(CONDITION_KINDS).toContain('rang')
    expect(CONDITION_KINDS).toContain('territoire')
    const desc = descripteurCondition('rang')
    expect(desc?.kind).toBe('rang')
    expect(desc?.editeur.entreeSelecteur).toBe('kind')
    expect(desc?.editeur.offrirDansSelecteur).toBe(false)
    expect(desc?.clesAutorisees).toEqual(['kind', 'cellule', 'niveauMesure', 'parmi', 'comparaison'])
    expect(desc?.editeur.defaut()).toMatchObject({ kind: 'rang', parmi: '', comparaison: { kind: 'top-pourcent', pourcentage: 10 } })
  })

  it('validation fermée : formes saines acceptées, formes cassées refusées sans throw', () => {
    expect(validerCondition(rangBase({ kind: 'top-pourcent', pourcentage: 10 }), listeParmi)).toEqual([])
    expect(validerCondition(rangBase({ kind: 'rang-bas-max', rang: 2 }), listeParmi)).toEqual([])
    expect(validerCondition(rangBase({ kind: 'top-pourcent', pourcentage: 0 }), listeParmi).length).toBeGreaterThan(0)
    expect(validerCondition(rangBase({ kind: 'top-pourcent', pourcentage: 101 }), listeParmi).length).toBeGreaterThan(0)
    expect(validerCondition(rangBase({ kind: 'rang-max', rang: 0 }), listeParmi).length).toBeGreaterThan(0)
    expect(validerCondition(rangBase({ kind: 'rang-max', rang: 1.5 }), listeParmi).length).toBeGreaterThan(0)
    expect(validerCondition({ ...rangBase({ kind: 'rang-max', rang: 1 }), parmi: '' }, listeParmi).length).toBeGreaterThan(0)
    expect(validerCondition({ ...rangBase({ kind: 'rang-max', rang: 1 }), parmi: 'A ET' }, listeParmi).length).toBeGreaterThan(0)
    expect(validerCondition({ ...rangBase({ kind: 'rang-max', rang: 1 }), cellule: undefined as never }, listeParmi).length).toBeGreaterThan(0)
    expect(() => validerCondition({ ...rangBase({ kind: 'rang-max', rang: 1 }), cellule: null as never }, listeParmi)).not.toThrow()
    expect(validerCondition({ ...rangBase({ kind: 'rang-max', rang: 1 }), niveauMesure: 'arrondissement' as never }, listeParmi).length).toBeGreaterThan(0)
  })

  it('cellules lues : l’indicateur ET une Cellule DISTINCTE du Parmi sont collectées (via la liste)', () => {
    // D = densité ≥ 10 (autre ressource que l'indicateur population) : le plan
    // de lecture doit porter les DEUX Cellules, pas seulement l'indicateur.
    const densite = { resource: 'densite', coordinates: {} }
    const listeDistincte: ListeConditionsCahier = {
      entrees: {
        ...listeParmi.entrees,
        D: {
          condition: {
            kind: 'valeur', cellule: densite, niveauMesure: 'commune',
            condition: { kind: 'au-moins', valeur: 10 },
          },
        },
      },
      allouees: 4,
    }
    const cond = rangBase({ kind: 'rang-max', rang: 1 }, 'D')
    expect(cellulesLuesCondition(cond, listeDistincte)).toEqual([
      { cell: population, level: 'commune' },
      { cell: densite, level: 'commune' },
    ])
    const frais = descripteurCondition('rang')!.editeur.defaut() as ConditionRang
    expect(cellulesLuesCondition(frais, listeDistincte)).toEqual([])
  })

  it('verbalisation : indicateur, comparaison, Parmi et niveau mesuré nommés', () => {
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 10 }, 'A')
    const texte = verbaliserCondition(cond, { discovery, reference, conditionsCahier: listeParmi })
    expect(texte).toContain('Population')
    expect(texte).toContain('10')
    expect(texte.toLowerCase()).toContain('parmi')
    expect(texte).toContain('mesurée sur')
  })

  it('via une Règle de Page publique : « C » Oui seulement si le rang tient', () => {
    const liste: ListeConditionsCahier = {
      entrees: { ...listeParmi.entrees, C: { condition: rangBase({ kind: 'top-pourcent', pourcentage: 25 }) } },
      allouees: 3,
    }
    const c = { ...ctx, territoireFocal: sur('22001'), conditionsCahier: liste }
    expect(evaluerRegle('C', liste, sur('22001'), c)).toMatchObject({ valeur: 'oui', correspond: true })
    expect(evaluerRegle('C', liste, sur('22003'), c)).toMatchObject({ valeur: 'non', correspond: false })
  })
})

describe('Condition Rang — Rang imbriqué : le focal gouverne chaque « Parmi » (revue bloquant 1)', () => {
  it('C parmi B, B parmi A (@territoire) : le groupe de B suit le territoire focal, pas le candidat', () => {
    // A = même EPCI que le territoire (relatif) ; B = rang 1 parmi A ;
    // C = rang 1 parmi B. Focal = 22001 (EPCI X) : B ne retient que les
    // communes de l'EPCI X au rang 1 (22001, 22002 ex æquo à 100).
    const listeImbriquee: ListeConditionsCahier = {
      entrees: {
        A: {
          condition: {
            kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['@territoire'],
          },
        },
        B: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'A') },
        C: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'B') },
      },
      allouees: 3,
    }
    const c = { ...ctx, territoireFocal: sur('22001'), conditionsCahier: listeImbriquee }
    const condC = listeImbriquee.entrees.C!.condition as ConditionRang
    const groupeC = resoudreGroupeRang(condC, listeImbriquee, c, { lettrePropre: 'C' })
    expect(groupeC.erreur).toBeNull()
    expect(groupeC.passants.map((t) => t.territoire)).toEqual(['22001', '22002'])
    expect(evaluerCondition(condC, sur('22001'), c, listeImbriquee)).toBe('oui')
    expect(rangDuTerritoire(condC, sur('22001'), c, listeImbriquee)).toEqual({ rang: 1, total: 2 })
    // 29001 (EPCI Y) : hors du groupe de C car B se résout sur le focal (EPCI X).
    expect(evaluerCondition(condC, sur('29001'), c, listeImbriquee)).toBe('inconnu')
  })

  it('« Parmi » vide : erreur nommée et aucun passant — jamais « aucun filtre » (revue 5)', () => {
    const cond = rangBase({ kind: 'rang-max', rang: 1 }, '')
    const groupe = resoudreGroupeRang(cond, listeParmi, ctxListe)
    expect(groupe.erreur?.message.length).toBeGreaterThan(0)
    expect(groupe.passants).toEqual([])
    expect(evaluerCondition(cond, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeParmi)).toBe('inconnu')
  })

  it('N % derniers non entier : 10 % de 43 = seuil 4,3 depuis le bas (revue nit)', () => {
    const ref: Territoire[] = Array.from({ length: 43 }, (_, i) => ({
      territoire: String(100 + i), type: 'commune', nom: `c${i}`, epci: null, departement: null,
    } as Territoire))
    const rows = ref.map((t, i) => [t.territoire, 43 - i] as [string, number])
    const liste: ListeConditionsCahier = {
      entrees: {
        A: {
          condition: {
            kind: 'valeur', cellule: population, niveauMesure: 'commune',
            condition: { kind: 'au-moins', valeur: 1 },
          },
        },
      },
      allouees: 1,
    }
    const c = { reference: ref, cohorts: indexCohorts([cohorte(population, 'commune', rows)]), discovery, conditionsCahier: liste, territoireFocal: null }
    const cond = rangBase({ kind: 'bottom-pourcent', pourcentage: 10 })
    // Valeurs 43…1 : les 4 plus basses (1, 2, 3, 4) ont rangBas ≤ 4,3 ; la suivante (5) est rangBas 5.
    expect(evaluerCondition(cond, ref[42]!, c, liste)).toBe('oui') // valeur 1, rangBas 1
    expect(evaluerCondition(cond, ref[39]!, c, liste)).toBe('oui') // valeur 4, rangBas 4
    expect(evaluerCondition(cond, ref[38]!, c, liste)).toBe('non') // valeur 5, rangBas 5
  })
})

describe('Condition Rang — focal null explicite vs absent (revue 3)', () => {
  const listeRelatif: ListeConditionsCahier = {
    entrees: {
      A: {
        condition: {
          kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['@territoire'],
        },
      },
      B: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'A') },
    },
    allouees: 2,
  }
  const condB = listeRelatif.entrees.B!.condition as ConditionRang

  it('focal explicite = territoire évalué : le relatif se résout sur lui', () => {
    const focalA = { reference, cohorts: baseCohorts, discovery, territoireFocal: sur('22001'), conditionsCahier: listeRelatif }
    const focalE = { reference, cohorts: baseCohorts, discovery, territoireFocal: sur('29001'), conditionsCahier: listeRelatif }
    expect(evaluerCondition(condB, sur('22001'), focalA, listeRelatif)).toBe('oui')
    expect(evaluerCondition(condB, sur('29001'), focalE, listeRelatif)).toBe('oui')
  })

  it('focal null explicite (Cahier sans territoire) : le relatif du « Parmi » est Inconnu, jamais son propre focal', () => {
    const focalNull = { ...ctx, territoireFocal: null, conditionsCahier: listeRelatif }
    // Sans territoire du Cahier, « même EPCI que le territoire » ne se résout
    // pour personne (comme un prédicat relatif ordinaire) : groupe vide, Inconnu.
    expect(evaluerCondition(condB, sur('22001'), focalNull, listeRelatif)).toBe('inconnu')
    expect(rangDuTerritoire(condB, sur('22001'), focalNull, listeRelatif)).toBeNull()
    const groupe = resoudreGroupeRang(condB, listeRelatif, focalNull, { lettrePropre: 'B', territoireFocal: null })
    expect(groupe.passants).toEqual([])
  })
})

describe('Condition Rang — Choix sur la vraie liste du Cahier (revue 2)', () => {
  it('un Rang de Branche résout son « Parmi » contre la liste du Cahier (une seule liste, revue round 3)', () => {
    // C (le Rang) vit dans la liste du Cahier comme les autres Conditions ;
    // le Choix n'est qu'un jeu de Branches sur ses lettres.
    const listeChoix: ListeConditionsCahier = {
      entrees: {
        ...listeParmi.entrees,
        C: { condition: rangBase({ kind: 'top-pourcent', pourcentage: 25 }, 'A') },
      },
      allouees: 3,
    }
    const choix = { branches: [{ expression: 'C' }, {}] }
    const res = evaluerChoix(choix, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeChoix, undefined)
    expect(res).toMatchObject({ kind: 'evaluee', brancheIndex: 0 })
  })

  it('une Branche citant une lettre absente de la liste du Cahier est refusée, jamais résolue localement', () => {
    const choix = { branches: [{ expression: 'Z' }, {}] }
    const res = evaluerChoix(choix, sur('22001'), ctxListe, listeParmi, undefined)
    expect(res).toMatchObject({ kind: 'evaluee', brancheIndex: 1 })
    if (res.kind === 'evaluee') {
      expect(res.branches).toEqual(['inconnu'])
      expect(res.erreursExpressions[0]).toContain('Z')
    }
  })
})

describe('Condition Rang — mémoïsation du groupe (revue bloquant O(n²))', () => {
  it('le groupe et le classement sont calculés UNE fois par passe, quel que soit le nombre de candidats', () => {
    const clePopulation = cleIndexCohorte(population, 'commune')
    let lecturesCohorte = 0
    class CohortesComptees extends Map<string, CohortIndex> {
      get(cle: string) {
        if (cle === clePopulation) lecturesCohorte += 1
        return super.get(cle)
      }
    }
    const cohortsComptees = new CohortesComptees(indexCohorts([
      cohorte(population, 'commune', [['22001', 100], ['22002', 100], ['22003', 50], ['22004', 10], ['29001', 5], ['29002', 1]]),
    ]).entries())
    // UN seul objet contexte pour toute la passe (comme les compositions réelles).
    const c = { reference, cohorts: cohortsComptees, discovery, territoireFocal: sur('22001'), conditionsCahier: listeParmi }
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 25 }, 'A')
    for (const t of reference.filter((x) => x.type === 'commune')) {
      evaluerCondition(cond, t, c, listeParmi)
    }
    // Sans mémo : une lecture de cohorte par candidat (6) + un re-filtrage du
    // groupe à chaque fois. Avec mémo : exactement une résolution du groupe.
    expect(lecturesCohorte).toBe(1)
  })

  it('35 000 communes : évaluer le Rang pour chacune reste très loin d’un coût quadratique', () => {
    const NB = 35_000
    const ref35k: Territoire[] = [
      ...Array.from({ length: NB }, (_, i) => ({
        territoire: String(100000 + i), type: 'commune', nom: `c${i}`, epci: 'E1', departement: '22',
      } as Territoire)),
      { territoire: 'E1', type: 'epci', nom: 'EPCI E1', epci: null, departement: '22' } as Territoire,
    ]
    const rows35k = ref35k.map((t, i) => [t.territoire, NB - i] as [string, number])
    const liste35k: ListeConditionsCahier = {
      entrees: {
        A: {
          condition: {
            kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['E1'],
          },
        },
      },
      allouees: 1,
    }
    const c35k = {
      reference: ref35k,
      cohorts: indexCohorts([cohorte(population, 'commune', rows35k)]),
      discovery,
      territoireFocal: ref35k[0]!,
      conditionsCahier: liste35k,
    }
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 10 }, 'A')
    const debut = performance.now()
    let oui = 0
    for (const t of ref35k) {
      if (evaluerCondition(cond, t, c35k, liste35k) === 'oui') oui += 1
    }
    const dureeMs = performance.now() - debut
    // Top 10 % de 35 000 classés ⇒ seuil rang ≤ 3 500 ⇒ exactement 3 500 Oui.
    expect(oui).toBe(3_500)
    // Quadratique (ancien chemin) : ~1,2×10⁹ visites, très au-delà de 4 s.
    expect(dureeMs).toBeLessThan(4_000)
  }, 30_000)
})

describe('Condition Rang — intégration #1675/#1677 : Parmi relatif refusé en Règle, Règle de Modèle threadée', () => {
  // ADR-0060 décision 3 : une Condition relative n'entre jamais dans une Règle
  // (Page ou Modèle). Un Rang dont le « Parmi » cite une relative — directement
  // ou par une chaîne de Rang — compte donc comme relatif, par l'UNIQUE
  // prédicat `conditionRelativeAuTerritoire` (validateur fermé et panneau).
  const listeRelative: ListeConditionsCahier = {
    entrees: {
      A: {
        condition: {
          kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['@territoire'],
        },
      },
      B: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'A') },
      C: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'B') },
      D: {
        condition: {
          kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['200000001'],
        },
      },
      E: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'D') },
    },
    allouees: 5,
  }
  const conditionDe = (liste: ListeConditionsCahier, lettre: string) => {
    const condition = liste.entrees[lettre]?.condition
    if (!condition) throw new Error(`Condition ${lettre} absente de la liste relative`)
    return condition
  }
  const condDe = (lettre: string): ConditionRang => {
    const condition = conditionDe(listeRelative, lettre)
    if (condition.kind !== 'rang') throw new Error(`Condition Rang ${lettre} attendue, reçu ${condition.kind}`)
    return condition
  }

  it('prédicat unique : direct, transitif via un Rang imbriqué, absolu, et cycle qui termine', () => {
    expect(conditionRelativeAuTerritoire(conditionDe(listeRelative, 'A'))).toBe(true)
    expect(conditionRelativeAuTerritoire(condDe('B'), listeRelative)).toBe(true)
    expect(conditionRelativeAuTerritoire(condDe('C'), listeRelative)).toBe(true)
    expect(conditionRelativeAuTerritoire(condDe('E'), listeRelative)).toBe(false)
    expect(conditionRelativeAuTerritoire(condDe('B'))).toBe(false)
    const listeCycle: ListeConditionsCahier = {
      entrees: { B: { condition: rangBase({ kind: 'rang-max', rang: 1 }, 'B') } },
      allouees: 1,
    }
    const conditionCycle = conditionDe(listeCycle, 'B')
    if (conditionCycle.kind !== 'rang') throw new Error('Condition Rang B attendue dans la liste cyclique')
    expect(conditionRelativeAuTerritoire(conditionCycle, listeCycle)).toBe(false)
  })

  it('validateur fermé : une Règle citant un Rang à « Parmi » relatif est refusée au stockage', () => {
    expect(regleSpecInvalidePath('B', 'regle', listeRelative)).toContain(REGLE_CONDITION_RELATIVE_EXCLUE_TEXT)
    expect(regleSpecInvalidePath('C', 'regle', listeRelative)).toContain(REGLE_CONDITION_RELATIVE_EXCLUE_TEXT)
    expect(regleSpecInvalidePath('E', 'regle', listeRelative)).toBeNull()
    expect(regleSpecInvalidePath('D', 'regle', listeRelative)).toBeNull()
  })

  it('Règle de Modèle : contexteEvaluationRegles threade liste et focal — le Rang y évalue, ses Cellules sont lues', () => {
    const densite = { resource: 'densite', coordinates: {} }
    const listeModele: ListeConditionsCahier = {
      entrees: {
        A: {
          condition: {
            kind: 'valeur', cellule: densite, niveauMesure: 'commune',
            condition: { kind: 'au-moins', valeur: 50 },
          },
        },
        B: { condition: rangBase({ kind: 'top-pourcent', pourcentage: 25 }, 'A') },
      },
      allouees: 2,
    }
    const cohortsModele = [
      cohorte(population, 'commune', [['22001', 100], ['22002', 100], ['22003', 50], ['22004', 10], ['29001', 5], ['29002', 1]]),
      cohorte(densite, 'commune', [['22001', 80], ['22002', 80], ['22003', 80], ['22004', 80], ['29001', 5], ['29002', 1]]),
    ]
    const contexte = contexteEvaluationRegles({
      reference, cohorts: cohortsModele, discovery, territoire: sur('22001'), conditions: listeModele,
    })
    expect(contexte.conditionsCahier).toBe(listeModele)
    expect(contexte.territoireFocal).toEqual(sur('22001'))
    // Groupe = densite ≥ 50 : 22001-22004 (100, 100, 50, 10) ; top 25 % ⇒ rang ≤ 1.
    expect(evaluerRegle('B', listeModele, sur('22001'), contexte)).toMatchObject({ valeur: 'oui', correspond: true })
    expect(evaluerRegle('B', listeModele, sur('22003'), contexte)).toMatchObject({ valeur: 'non', correspond: false })
    const cahierModele = { regle: 'B', conditions: listeModele } as unknown as Cahier
    const lectures = lecturesRegleModele(cahierModele, listeModele)
    expect(lectures).toHaveLength(2)
    expect(lectures).toEqual(expect.arrayContaining([
      { cell: population, level: 'commune' },
      { cell: densite, level: 'commune' },
    ]))
  })
})
