/**
 * Condition Rang (#1656, ADR-0060 décision 5 ; loi ADR-0053 inchangée) :
 * Indicateur → bascule Valeur | Rang → **Parmi** territorial (catégories de
 * référence partagées avec le territoire classé lui-même ; vide = France
 * entière) → Comparaison. Cas calculés à la main via l'interface publique
 * (`evaluerCondition`, `evaluerRegle`, `resoudreGroupeRang`,
 * `rangDuTerritoire`) : ex æquo au meilleur rang, N % premiers (rang ≤ N % ×
 * effectif), N derniers depuis le bas, deux catégories combinées, valeur de
 * catégorie manquante ⇒ Inconnu, sous 2 valeurs classées ⇒ Inconnu.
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
  cellulesLuesCondition, conditionRelativeAuTerritoire, descripteurCondition, evaluerCondition, rangAvecNiveau,
  rangDuTerritoire, resoudreGroupeRang, valeurLueCondition, validerCondition, verbaliserCondition,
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

/** Liste passée aux signatures génériques : le Rang ne lit plus aucune Condition (Parmi territorial). */
const listeVide: ListeConditionsCahier = { entrees: {}, allouees: 0 }
const ctxListe = ctx

const rangBase = (comparaison: ConditionComparaisonRang, parmi: string[] = ['epci']): ConditionRang => ({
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

describe('Condition Rang — Parmi territorial : partition par catégories partagées du territoire classé', () => {
  it('parmi [epci] : chaque commune est classée dans SON EPCI', () => {
    // EPCI X : 100, 100, 50, 10 → rangs 1, 1, 3, 4. Top 25 % = rang ≤ 1 (25 % × 4).
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 25 })
    expect(evaluerCondition(cond, sur('22001'), ctxListe, listeVide)).toBe('oui')
    expect(evaluerCondition(cond, sur('22003'), ctxListe, listeVide)).toBe('non')
    // EPCI Y : 5, 1 → top 50 % = rang ≤ 1 (50 % × 2) — la partition suit le candidat.
    const cond50 = rangBase({ kind: 'top-pourcent', pourcentage: 50 })
    expect(evaluerCondition(cond50, sur('29001'), ctxListe, listeVide)).toBe('oui')
    expect(evaluerCondition(cond50, sur('29002'), ctxListe, listeVide)).toBe('non')
    expect(rangDuTerritoire(cond, sur('22003'), ctxListe)).toEqual({ rang: 3, total: 4 })
    const groupe = resoudreGroupeRang(cond, ctxListe, sur('22001'))
    expect(groupe.passants.map((t) => t.territoire)).toEqual(['22001', '22002', '22003', '22004'])
    expect(groupe.candidats).toHaveLength(6)
    expect(groupe.complet).toBe(true)
  })

  it('parmi [] : France entière — toutes les communes au niveau mesuré', () => {
    // 100, 100, 50, 10, 5, 1 → rangs 1, 1, 3, 4, 5, 6 sur 6.
    const cond = rangBase({ kind: 'rang-max', rang: 1 }, [])
    expect(evaluerCondition(cond, sur('22001'), ctxListe, listeVide)).toBe('oui')
    expect(evaluerCondition(cond, sur('22002'), ctxListe, listeVide)).toBe('oui')
    expect(evaluerCondition(cond, sur('22003'), ctxListe, listeVide)).toBe('non')
    expect(rangDuTerritoire(cond, sur('22001'), ctxListe)).toEqual({ rang: 1, total: 6 })
    expect(valeurLueCondition(cond, sur('22001'), ctxListe, listeVide)).toBe('rang 1 sur 6')
    expect(resoudreGroupeRang(cond, ctxListe, sur('29001')).passants).toHaveLength(6)
  })

  it('deux catégories combinées (epci ET département) : intersection des partages', () => {
    // 29003 : même EPCI X que 22001-22004, mais département 29 → partition propre.
    const ref: Territoire[] = [
      ...reference,
      { territoire: '29003', type: 'commune', nom: 'G', epci: '200000001', departement: '29' } as Territoire,
    ]
    const c = {
      reference: ref,
      cohorts: indexCohorts([cohorte(population, 'commune', [['22001', 100], ['22002', 100], ['22003', 50], ['22004', 10], ['29001', 5], ['29002', 1], ['29003', 80]])]),
      discovery, territoireFocal: null,
    }
    const cond = rangBase({ kind: 'rang-max', rang: 3 }, ['epci', 'departement'])
    expect(evaluerCondition(cond, sur('22003'), c, listeVide)).toBe('oui')
    expect(rangDuTerritoire(cond, sur('22003'), c)).toEqual({ rang: 3, total: 4 })
    expect(resoudreGroupeRang(cond, c, sur('22001')).passants.map((t) => t.territoire))
      .toEqual(['22001', '22002', '22003', '22004'])
    // 29003 est seule dans (EPCI X, 29) : une seule valeur classée → Inconnu.
    expect(evaluerCondition(cond, ref.find((t) => t.territoire === '29003')!, c, listeVide)).toBe('inconnu')
  })

  it('mesuré sur un ancêtre : le rang de l’EPCI parmi les EPCI (parmi [departement] partitionne aussi)', () => {
    const condFrance: ConditionRang = {
      kind: 'rang', cellule: population, niveauMesure: 'epci', parmi: [],
      comparaison: { kind: 'rang-max', rang: 1 },
    }
    // 260 (X) devant 6 (Y) : X rang 1 sur 2.
    expect(evaluerCondition(condFrance, sur('22001'), ctx, listeVide)).toBe('oui')
    expect(rangDuTerritoire(condFrance, sur('22001'), ctx)).toEqual({ rang: 1, total: 2 })
    // Par département, chaque EPCI est seul dans sa partition → Inconnu.
    const condDept: ConditionRang = { ...condFrance, parmi: ['departement'] }
    expect(evaluerCondition(condDept, sur('22001'), ctx, listeVide)).toBe('inconnu')
  })
})

describe('Condition Rang — comparaisons (N premiers, N %, N derniers, N % derniers)', () => {
  it('ex æquo : « rang au plus 1 » inclut les deux premiers ex æquo, pas le rang 3', () => {
    const cond = rangBase({ kind: 'rang-max', rang: 1 })
    expect(evaluerCondition(cond, sur('22001'), ctxListe, listeVide)).toBe('oui')
    expect(evaluerCondition(cond, sur('22002'), ctxListe, listeVide)).toBe('oui')
    expect(evaluerCondition(cond, sur('22003'), ctxListe, listeVide)).toBe('non') // rang 3
    expect(evaluerCondition(rangBase({ kind: 'rang-max', rang: 3 }), sur('22003'), ctxListe, listeVide)).toBe('oui')
  })

  it('« N derniers » compte depuis la plus basse valeur : 10 est le dernier des 4 de l’EPCI X', () => {
    const cond = rangBase({ kind: 'rang-bas-max', rang: 1 })
    expect(evaluerCondition(cond, sur('22004'), ctxListe, listeVide)).toBe('oui') // 10, dernier
    expect(evaluerCondition(cond, sur('22003'), ctxListe, listeVide)).toBe('non') // 50, avant-dernier
    expect(evaluerCondition(rangBase({ kind: 'rang-bas-max', rang: 2 }), sur('22003'), ctxListe, listeVide)).toBe('oui')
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
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 10 }, [])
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
    const cond = rangBase({ kind: 'bottom-pourcent', pourcentage: 50 }, [])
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
    expect(evaluerCondition(rangBase({ kind: 'rang-max', rang: 1 }), sur('22001'), c, listeVide)).toBe('inconnu')
    expect(rangDuTerritoire(rangBase({ kind: 'rang-max', rang: 1 }), sur('22001'), c)).toBeNull()
  })

  it('moins de 2 valeurs classées dans la partition → Inconnu, jamais « rang 1 sur 1 »', () => {
    const c = {
      ...ctxListe,
      cohorts: indexCohorts([cohorte(population, 'commune', [['22001', 100], ['22002', null], ['22003', null], ['22004', null]])]),
    }
    const cond = rangBase({ kind: 'rang-max', rang: 1 })
    expect(evaluerCondition(cond, sur('22001'), c, listeVide)).toBe('inconnu')
    expect(valeurLueCondition(cond, sur('22001'), c, listeVide)).toBeNull()
  })

  it('valeur de catégorie manquante pour le territoire classé → Inconnu, jamais un compte faux', () => {
    // 99998 n’a pas d’EPCI : parmi [epci], elle n’a pas de partition.
    const sansEpci = { territoire: '99998', type: 'commune', nom: 'Sans EPCI', epci: null, departement: '22' } as Territoire
    const c = {
      reference: [...reference, sansEpci],
      cohorts: indexCohorts([cohorte(population, 'commune', [['22001', 100], ['22002', 100], ['22003', 50], ['22004', 10], ['29001', 5], ['29002', 1], ['99998', 500]])]),
      discovery, territoireFocal: null,
    }
    const cond = rangBase({ kind: 'rang-max', rang: 1 })
    expect(evaluerCondition(cond, sansEpci, c, listeVide)).toBe('inconnu')
    expect(rangDuTerritoire(cond, sansEpci, c)).toBeNull()
    expect(resoudreGroupeRang(cond, c, sansEpci)).toMatchObject({ passants: [], complet: false })
    // Sans catégorie choisie (France), la même commune est classée normalement (500 = rang 1).
    expect(evaluerCondition(rangBase({ kind: 'rang-max', rang: 1 }, []), sansEpci, c, listeVide)).toBe('oui')
  })

  it('cellule sans ressource (brouillon frais) → Inconnu', () => {
    const cond = { ...rangBase({ kind: 'rang-max', rang: 1 }), cellule: { resource: '', coordinates: {} } }
    expect(evaluerCondition(cond, sur('22001'), ctxListe, listeVide)).toBe('inconnu')
  })

  it('ancêtre introuvable → Inconnu', () => {
    const orphelin = { territoire: '99999', type: 'commune', nom: 'X', epci: 'introuvable', departement: null } as Territoire
    const c = { ...ctxListe, reference: [...reference, orphelin] }
    const cond: ConditionRang = {
      kind: 'rang', cellule: population, niveauMesure: 'epci', parmi: [],
      comparaison: { kind: 'rang-max', rang: 1 },
    }
    expect(evaluerCondition(cond, orphelin, c, listeVide)).toBe('inconnu')
  })
})

describe('Condition Rang — Parmi territorial : validation fermée des catégories', () => {
  it('catégorie inconnue, doublon ou forme non-liste → refus du validateur, sans jamais lancer', () => {
    const base = rangBase({ kind: 'rang-max', rang: 1 })
    expect(validerCondition({ ...base, parmi: ['inconnu'] }, listeVide).length).toBeGreaterThan(0)
    expect(validerCondition({ ...base, parmi: ['epci', 'epci'] }, listeVide).length).toBeGreaterThan(0)
    expect(validerCondition({ ...base, parmi: 'epci' as never }, listeVide).length).toBeGreaterThan(0)
    expect(validerCondition({ ...base, parmi: [42] as never }, listeVide).length).toBeGreaterThan(0)
    expect(() => validerCondition({ ...base, parmi: null as never }, listeVide)).not.toThrow()
    expect(validerCondition({ ...base, parmi: [] }, listeVide)).toEqual([])
    expect(validerCondition({ ...base, parmi: ['epci', 'departement'] }, listeVide)).toEqual([])
  })

  it('catégorie inapplicable au niveau mesuré → refusée par le validateur (loi statique, sans référence)', () => {
    // classe-densite ne s’applique qu’aux communes : mesurée sur les EPCI, elle est refusée.
    const condEpci: ConditionRang = { ...rangBase({ kind: 'rang-max', rang: 1 }), niveauMesure: 'epci', parmi: ['classe-densite'] }
    expect(validerCondition(condEpci, listeVide).length).toBeGreaterThan(0)
    const condEpciDept: ConditionRang = { ...condEpci, parmi: ['departement'] }
    expect(validerCondition(condEpciDept, listeVide)).toEqual([])
  })

  it('catégorie inconnue ou inapplicable à l’évaluation → Inconnu, jamais élargi à la France', () => {
    const inconnu = rangBase({ kind: 'rang-max', rang: 1 }, ['inconnu'])
    expect(evaluerCondition(inconnu, sur('22001'), ctxListe, listeVide)).toBe('inconnu')
    expect(rangDuTerritoire(inconnu, sur('22001'), ctxListe)).toBeNull()
    // Inapplicable mais résoluble : des EPCI portant un code de classe de densité.
    const refClasse: Territoire[] = reference.map((t) => t.type === 'epci'
      ? { ...t, classe_densite_code: t.territoire === '200000001' ? '1' : '2', classe_densite_libelle_public: 'X' }
      : t)
    const c = {
      reference: refClasse, cohorts: baseCohorts, discovery, territoireFocal: null,
    }
    const condEpci: ConditionRang = { ...rangBase({ kind: 'rang-max', rang: 1 }), niveauMesure: 'epci', parmi: ['classe-densite'] }
    expect(evaluerCondition(condEpci, sur('22001'), c, listeVide)).toBe('inconnu')
    expect(resoudreGroupeRang(condEpci, c, sur('200000001'))).toMatchObject({ passants: [], complet: false })
  })

  it('rangAvecNiveau : les catégories inapplicables au nouveau niveau tombent, les autres restent', () => {
    const cond = rangBase({ kind: 'rang-max', rang: 1 }, ['epci', 'departement'])
    expect(rangAvecNiveau(cond, 'epci')).toMatchObject({ niveauMesure: 'epci', parmi: ['departement'] })
    expect(rangAvecNiveau(cond, 'region').parmi).toEqual([])
    expect(rangAvecNiveau(cond, 'commune').parmi).toEqual(['epci', 'departement'])
  })

  it('la liste des Conditions n’intervient plus : même résultat liste vide ou non', () => {
    const cond = rangBase({ kind: 'rang-max', rang: 1 })
    expect(evaluerCondition(cond, sur('22001'), ctx, { entrees: {}, allouees: 0 })).toBe('oui')
    expect(evaluerCondition(cond, sur('22001'), ctx, listeVide)).toBe('oui')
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
    expect(desc?.editeur.defaut()).toMatchObject({ kind: 'rang', parmi: [], comparaison: { kind: 'top-pourcent', pourcentage: 10 } })
  })

  it('validation fermée : formes saines acceptées, formes cassées refusées sans throw', () => {
    expect(validerCondition(rangBase({ kind: 'top-pourcent', pourcentage: 10 }), listeVide)).toEqual([])
    expect(validerCondition(rangBase({ kind: 'rang-bas-max', rang: 2 }), listeVide)).toEqual([])
    expect(validerCondition(rangBase({ kind: 'top-pourcent', pourcentage: 10 }, []), listeVide)).toEqual([])
    expect(validerCondition(rangBase({ kind: 'top-pourcent', pourcentage: 0 }), listeVide).length).toBeGreaterThan(0)
    expect(validerCondition(rangBase({ kind: 'top-pourcent', pourcentage: 101 }), listeVide).length).toBeGreaterThan(0)
    expect(validerCondition(rangBase({ kind: 'rang-max', rang: 0 }), listeVide).length).toBeGreaterThan(0)
    expect(validerCondition(rangBase({ kind: 'rang-max', rang: 1.5 }), listeVide).length).toBeGreaterThan(0)
    expect(validerCondition({ ...rangBase({ kind: 'rang-max', rang: 1 }), cellule: undefined as never }, listeVide).length).toBeGreaterThan(0)
    expect(() => validerCondition({ ...rangBase({ kind: 'rang-max', rang: 1 }), cellule: null as never }, listeVide)).not.toThrow()
    expect(validerCondition({ ...rangBase({ kind: 'rang-max', rang: 1 }), niveauMesure: 'arrondissement' as never }, listeVide).length).toBeGreaterThan(0)
  })

  it('cellules lues : seul l’indicateur (le Parmi territorial ne lit plus aucune Cellule)', () => {
    const cond = rangBase({ kind: 'rang-max', rang: 1 }, ['epci', 'departement'])
    expect(cellulesLuesCondition(cond, listeVide)).toEqual([
      { cell: population, level: 'commune' },
    ])
    const fraisDesc = descripteurCondition('rang')
    if (!fraisDesc) throw new Error('descripteur rang attendu')
    const frais = fraisDesc.editeur.defaut() as ConditionRang
    expect(cellulesLuesCondition(frais, listeVide)).toEqual([])
  })

  it('verbalisation : indicateur, comparaison, portée territoriale et niveau mesuré nommés', () => {
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 10 }, ['epci', 'departement'])
    const texte = verbaliserCondition(cond, { discovery, reference })
    expect(texte).toContain('Population')
    expect(texte).toContain('10')
    expect(texte).toContain('parmi les communes de même EPCI et de même département')
    expect(texte).toContain('mesurée sur')
    const france = verbaliserCondition(rangBase({ kind: 'rang-max', rang: 1 }, []), { discovery, reference })
    expect(france).toContain('parmi les communes')
    expect(france).not.toContain('de même')
  })

  it('via une Règle de Page publique : « C » Oui seulement si le rang tient', () => {
    const liste: ListeConditionsCahier = {
      entrees: { C: { condition: rangBase({ kind: 'top-pourcent', pourcentage: 25 }) } },
      allouees: 3,
    }
    const c = { ...ctx, territoireFocal: sur('22001'), conditionsCahier: liste }
    expect(evaluerRegle('C', liste, sur('22001'), c)).toMatchObject({ valeur: 'oui', correspond: true })
    expect(evaluerRegle('C', liste, sur('22003'), c)).toMatchObject({ valeur: 'non', correspond: false })
  })
})

describe('Condition Rang — seuils non entiers', () => {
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
    const cond = rangBase({ kind: 'bottom-pourcent', pourcentage: 10 }, [])
    // Valeurs 43…1 : les 4 plus basses (1, 2, 3, 4) ont rangBas ≤ 4,3 ; la suivante (5) est rangBas 5.
    expect(evaluerCondition(cond, ref[42]!, c, liste)).toBe('oui') // valeur 1, rangBas 1
    expect(evaluerCondition(cond, ref[39]!, c, liste)).toBe('oui') // valeur 4, rangBas 4
    expect(evaluerCondition(cond, ref[38]!, c, liste)).toBe('non') // valeur 5, rangBas 5
  })
})

describe('Condition Rang — Choix sur la vraie liste du Cahier (revue 2)', () => {
  it('un Rang de Branche s’évalue sur la vraie liste du Cahier (son Parmi est territorial, pas une expression)', () => {
    // C (le Rang) vit dans la liste du Cahier comme les autres Conditions ;
    // le Choix n'est qu'un jeu de Branches sur ses lettres.
    const listeChoix: ListeConditionsCahier = {
      entrees: {
        C: { condition: rangBase({ kind: 'top-pourcent', pourcentage: 25 }) },
      },
      allouees: 3,
    }
    const choix = { branches: [{ expression: 'C' }, {}] }
    const res = evaluerChoix(choix, sur('22001'), { ...ctxListe, territoireFocal: sur('22001') }, listeChoix, undefined)
    expect(res).toMatchObject({ kind: 'evaluee', brancheIndex: 0 })
  })

  it('une Branche citant une lettre absente de la liste du Cahier est refusée, jamais résolue localement', () => {
    const choix = { branches: [{ expression: 'Z' }, {}] }
    const res = evaluerChoix(choix, sur('22001'), ctxListe, listeVide, undefined)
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
    const c = { reference, cohorts: cohortsComptees, discovery, territoireFocal: sur('22001'), conditionsCahier: listeVide }
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 25 })
    for (const t of reference.filter((x) => x.type === 'commune')) {
      evaluerCondition(cond, t, c, listeVide)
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
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 10 })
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

describe('Condition Rang — intégration #1675/#1677 : jamais relatif, Règle de Modèle threadée (revue round 11)', () => {
  // Le « Parmi » territorial ne cite plus de Conditions : un Rang n'est jamais
  // relatif au sens d'ADR-0060 décision 3 — légal en Règle comme en Filtre.
  // La relative directe (Attribut @territoire) reste refusée en Règle.
  const listeRelative: ListeConditionsCahier = {
    entrees: {
      A: {
        condition: {
          kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['@territoire'],
        },
      },
      B: { condition: rangBase({ kind: 'rang-max', rang: 1 }) },
    },
    allouees: 2,
  }
  const conditionDe = (liste: ListeConditionsCahier, lettre: string) => {
    const condition = liste.entrees[lettre]?.condition
    if (!condition) throw new Error(`Condition ${lettre} absente de la liste`)
    return condition
  }

  it('prédicat unique : un Rang n’est jamais relatif ; l’Attribut relatif direct l’est toujours', () => {
    expect(conditionRelativeAuTerritoire(conditionDe(listeRelative, 'A'))).toBe(true)
    const rang = conditionDe(listeRelative, 'B')
    if (rang.kind !== 'rang') throw new Error('Condition Rang B attendue')
    expect(conditionRelativeAuTerritoire(rang)).toBe(false)
    expect(conditionRelativeAuTerritoire(rangBase({ kind: 'rang-max', rang: 1 }, []))).toBe(false)
  })

  it('validateur fermé : une Règle citant le Rang passe ; citant la relative directe, refusée', () => {
    expect(regleSpecInvalidePath('B', 'regle', listeRelative)).toBeNull()
    expect(regleSpecInvalidePath('A', 'regle', listeRelative)).toContain(REGLE_CONDITION_RELATIVE_EXCLUE_TEXT)
  })

  it('Règle de Modèle : contexteEvaluationRegles threade liste et focal — le Rang y évalue, seul l’indicateur est lu', () => {
    const listeModele: ListeConditionsCahier = {
      entrees: {
        B: { condition: rangBase({ kind: 'top-pourcent', pourcentage: 25 }, ['epci']) },
      },
      allouees: 2,
    }
    const cohortsModele = [
      cohorte(population, 'commune', [['22001', 100], ['22002', 100], ['22003', 50], ['22004', 10], ['29001', 5], ['29002', 1]]),
    ]
    const contexte = contexteEvaluationRegles({
      reference, cohorts: cohortsModele, discovery, territoire: sur('22001'),
    })
    expect(contexte.territoireFocal).toEqual(sur('22001'))
    // Partition EPCI X : 100, 100, 50, 10 ; top 25 % ⇒ rang ≤ 1.
    expect(evaluerRegle('B', listeModele, sur('22001'), contexte)).toMatchObject({ valeur: 'oui', correspond: true })
    expect(evaluerRegle('B', listeModele, sur('22003'), contexte)).toMatchObject({ valeur: 'non', correspond: false })
    const cahierModele = { regle: 'B', conditions: listeModele } as unknown as Cahier
    expect(lecturesRegleModele(cahierModele, listeModele)).toEqual([
      { cell: population, level: 'commune' },
    ])
  })
})
