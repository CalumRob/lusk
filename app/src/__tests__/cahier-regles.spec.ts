/**
 * Règles — noyau d'évaluation partagé et registre des Conditions (#1630,
 * ADR-0059 décisions 1–4) : une Règle (Conditions lettrées + une expression)
 * évaluée sur un territoire en Oui / Non / Inconnu, sur le MÊME noyau que le
 * Filtre de population (résolution de prédicat de `filtreNotions`, parseur
 * d'expression partagé, évaluateur de Kleene de `comparaison/loi`). Cas
 * calculés à la main pour chaque kind et chaque cas Inconnu.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { figureSpecInvalidPath } from '../cahier/document'
import {
  conditionTriFiltre, indexDe, resoudrePredicatSurTerritoire, type FiltrePredicat,
} from '../cahier/figure/core/filtreNotions'
import { indexCohorts } from '../cahier/figure/core/cohortes'
import {
  REGISTRE_CONDITIONS, cellulesLuesCondition, cellulesLuesConditions, descripteurCondition,
  evaluerCondition, validerCondition, verbaliserCondition,
} from '../cahier/regles/registreConditions'
import { evaluerChoix, evaluerConditions, evaluerRegle } from '../cahier/regles/evaluer'
import { regleSpecInvalidePath } from '../cahier/regles/validation'
import type { BrancheChoixSpec, ChoixSpecData, ConditionRegleStockee, ConditionValeur, RegleSpecData } from '../cahier/regles/types'

describe('règles — les seuils du Filtre, exactement (ADR-0059 amendé 2026-12-28)', () => {
  it('au-plus : inférieur ou égal = Oui, égal au seuil = Oui (borne incluse), supérieur = Non, absent = Inconnu', () => {
    const cond = { kind: 'au-plus', valeur: 5_000 } as const
    expect(conditionTriFiltre(cond, 4_999)).toBe('oui')
    expect(conditionTriFiltre(cond, 5_000)).toBe('oui')
    expect(conditionTriFiltre(cond, 5_001)).toBe('non')
    expect(conditionTriFiltre(cond, null)).toBe('inconnu')
  })

  it('au-moins reste inclusif sur le même seuil (les deux bornes ne se confondent pas)', () => {
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 5_000 }, 5_000)).toBe('oui')
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 5_000 }, 4_999)).toBe('non')
  })

  it('entre : bornes incluses des deux côtés, absent = Inconnu', () => {
    const cond = { kind: 'entre', minimum: 1_000, maximum: 5_000 } as const
    expect(conditionTriFiltre(cond, 1_000)).toBe('oui')
    expect(conditionTriFiltre(cond, 5_000)).toBe('oui')
    expect(conditionTriFiltre(cond, 999)).toBe('non')
    expect(conditionTriFiltre(cond, 5_001)).toBe('non')
    expect(conditionTriFiltre(cond, undefined)).toBe('inconnu')
  })
})

/* -------------------------------------------------------------- fixtures */

const population = { resource: 'population', coordinates: {} }

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  // D : EPCI absent de la référence (ancêtre introuvable) et classe de densité non résolue.
  { territoire: '29002', type: 'commune', nom: 'Commune D', epci: '200000099', departement: '29', classe_densite_code: null, classe_densite_libelle_public: null, littoral_code: null },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '22', type: 'departement', nom: 'Département 22', epci: null, departement: null },
  { territoire: '29', type: 'departement', nom: 'Département 29', epci: null, departement: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]

const discovery = [
  { resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie', indicator_id: 'population', sources: [], allowed_levels: ['commune', 'epci'] },
] as any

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

const ctx = {
  reference,
  cohorts: indexCohorts([
    cohorte(population, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000], ['29002', null]]),
    cohorte(population, 'epci', [['200000001', 35_000], ['200000002', 25_000]]),
    cohorte(population, 'region', [['53', 100_000]]),
  ]),
  discovery,
}
const sur = (id: string): Territoire => reference.find((t) => t.territoire === id)!
const communeA = sur('22001')
const communeB = sur('22002')
const communeC = sur('29001')
const communeD = sur('29002')
const epciX = sur('200000001')
const departement22 = sur('22')
const bretagne = sur('53')

const evalue = (condition: ConditionRegleStockee, territoire: Territoire) =>
  evaluerCondition(condition, territoire, ctx)

/* ------------------------------------------------------------ Niveau */

describe('règles — Condition Niveau', () => {
  it('le territoire est du niveau nommé : Oui ; autre niveau : Non', () => {
    const cond: ConditionRegleStockee = { kind: 'niveau', niveaux: ['commune'] }
    expect(evalue(cond, communeA)).toBe('oui')
    expect(evalue(cond, epciX)).toBe('non')
    expect(evalue(cond, departement22)).toBe('non')
    expect(evalue(cond, bretagne)).toBe('non')
  })

  it('plusieurs niveaux : Oui si le niveau du territoire est dans la liste', () => {
    const cond: ConditionRegleStockee = { kind: 'niveau', niveaux: ['commune', 'epci'] }
    expect(evalue(cond, communeA)).toBe('oui')
    expect(evalue(cond, epciX)).toBe('oui')
    expect(evalue(cond, departement22)).toBe('non')
  })

  it('liste vide : jamais Oui (le validateur la refuse, l’évaluateur ne l’invente pas)', () => {
    expect(evalue({ kind: 'niveau', niveaux: [] }, communeA)).toBe('non')
  })

  it('validateur : niveaux vides, inconnus ou dupliqués refusés ; liste saine acceptée', () => {
    expect(validerCondition({ kind: 'niveau', niveaux: ['commune', 'region'] })).toEqual([])
    expect(validerCondition({ kind: 'niveau', niveaux: [] })).not.toEqual([])
    expect(validerCondition({ kind: 'niveau', niveaux: ['commune', 'commune'] })).not.toEqual([])
    expect(validerCondition({ kind: 'niveau', niveaux: ['arrondissement'] as never[] })).not.toEqual([])
  })

  it('verbalisation : les niveaux nommés joints par « ou », aucun niveau = texte vide', () => {
    expect(verbaliserCondition({ kind: 'niveau', niveaux: ['commune'] }, ctx)).toBe('Commune')
    expect(verbaliserCondition({ kind: 'niveau', niveaux: ['commune', 'epci'] }, ctx)).toBe('Commune ou EPCI')
    expect(verbaliserCondition({ kind: 'niveau', niveaux: [] }, ctx)).toBe('')
  })

  it('aucune Cellule lue', () => {
    expect(cellulesLuesCondition({ kind: 'niveau', niveaux: ['commune'] })).toEqual([])
  })
})

/* ------------------------------------------------------------ Attribut */

describe('règles — Condition Attribut', () => {
  it('Catégorie territoriale sur le territoire : classe de densité dans la liste = Oui, hors liste = Non', () => {
    const cond: ConditionRegleStockee = { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] }
    expect(evalue(cond, communeA)).toBe('oui') // 22001 : classe 7
    expect(evalue(cond, communeB)).toBe('non') // 22002 : classe 1
    expect(evalue(cond, communeC)).toBe('oui') // 29001 : classe 7
  })

  it('Catégorie non résolue (ni code ni libellé portés) = Inconnu, jamais Non', () => {
    const cond: ConditionRegleStockee = { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] }
    expect(evalue(cond, communeD)).toBe('inconnu')
  })

  it('Appartenance sur le territoire : l’EPCI de la commune est dans la liste = Oui, sinon Non', () => {
    const cond: ConditionRegleStockee = { kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['200000001'] }
    expect(evalue(cond, communeA)).toBe('oui')
    expect(evalue(cond, communeC)).toBe('non')
  })

  it('mesure sur un ancêtre : l’EPCI (unique) de la commune porte le département attendu', () => {
    const cond: ConditionRegleStockee = { kind: 'attribut', attribut: 'departement', niveauMesure: 'epci', valeurs: ['22'] }
    expect(evalue(cond, communeA)).toBe('oui') // EPCI X, département 22
    expect(evalue(cond, communeC)).toBe('non') // EPCI Y, département 29
  })

  it('ancêtre introuvable (EPCI hors référence) = Inconnu', () => {
    const cond: ConditionRegleStockee = { kind: 'attribut', attribut: 'departement', niveauMesure: 'epci', valeurs: ['29'] }
    expect(evalue(cond, communeD)).toBe('inconnu')
  })

  it('niveau mesuré plus fin que le territoire (pas d’ancêtre à ce niveau) = Inconnu', () => {
    const cond: ConditionRegleStockee = { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] }
    expect(evalue(cond, epciX)).toBe('inconnu')
  })

  it('attribut inconnu du registre de référence = Inconnu, jamais Oui', () => {
    const cond: ConditionRegleStockee = { kind: 'attribut', attribut: 'attribut-inconnu', niveauMesure: 'commune', valeurs: ['7'] }
    expect(evalue(cond, communeA)).toBe('inconnu')
  })

  it('valeur relative « même catégorie que le territoire » (#1463, même résolution que le Filtre)', () => {
    const cond: ConditionRegleStockee = { kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['@territoire'] }
    const ctxFocal = { ...ctx, territoireFocal: communeA }
    expect(evaluerCondition(cond, communeB, ctxFocal)).toBe('oui') // même EPCI que 22001
    expect(evaluerCondition(cond, communeC, ctxFocal)).toBe('non') // autre EPCI
    expect(evaluerCondition(cond, communeB, ctx)).toBe('inconnu') // aucun territoire focal
  })

  it('validateur : attribut vide ou inconnu, aucun niveau/valeur, niveau inconnu refusés', () => {
    expect(validerCondition({ kind: 'attribut', attribut: 'littoral', niveauMesure: 'commune', valeurs: ['C'] })).toEqual([])
    expect(validerCondition({ kind: 'attribut', attribut: '', niveauMesure: 'commune', valeurs: ['C'] })).not.toEqual([])
    expect(validerCondition({ kind: 'attribut', attribut: 'inconnu', niveauMesure: 'commune', valeurs: ['C'] })).not.toEqual([])
    expect(validerCondition({ kind: 'attribut', attribut: 'littoral', niveauMesure: 'commune', valeurs: [] })).not.toEqual([])
    expect(validerCondition({ kind: 'attribut', attribut: 'littoral', niveauMesure: 'arrondissement' as never, valeurs: ['C'] })).not.toEqual([])
  })

  it('niveau mesuré hors des niveaux de l’attribut : jamais Oui sur aucun territoire (Inconnu partout)', () => {
    // EPCI/classe-densite/littoral ne se résolvent que sur une commune, département
    // sur une commune ou un EPCI : à tout autre niveau, resolve() est toujours null.
    for (const territoire of reference) {
      expect(evalue({ kind: 'attribut', attribut: 'epci', niveauMesure: 'region', valeurs: ['200000001'] }, territoire)).toBe('inconnu')
      expect(evalue({ kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'epci', valeurs: ['7'] }, territoire)).toBe('inconnu')
      expect(evalue({ kind: 'attribut', attribut: 'departement', niveauMesure: 'departement', valeurs: ['22'] }, territoire)).toBe('inconnu')
    }
  })

  it('validateur : un niveau mesuré où l’attribut n’est pas porté est refusé (avec le niveau valide accepté)', () => {
    expect(validerCondition({ kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['200000001'] })).toEqual([])
    expect(validerCondition({ kind: 'attribut', attribut: 'departement', niveauMesure: 'epci', valeurs: ['22'] })).toEqual([])
    const epciRegion = validerCondition({ kind: 'attribut', attribut: 'epci', niveauMesure: 'region', valeurs: ['200000001'] })
    expect(epciRegion.length).toBeGreaterThan(0)
    expect(epciRegion[0]).toContain('EPCI')
    expect(epciRegion[0]).toContain('région')
    expect(validerCondition({ kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'epci', valeurs: ['7'] }).length).toBeGreaterThan(0)
    expect(validerCondition({ kind: 'attribut', attribut: 'departement', niveauMesure: 'departement', valeurs: ['22'] }).length).toBeGreaterThan(0)
    expect(validerCondition({ kind: 'attribut', attribut: 'littoral', niveauMesure: 'region', valeurs: ['C'] }).length).toBeGreaterThan(0)
  })

  it('verbalisation : même nom que le Filtre pour la même Condition (classe de densité)', () => {
    expect(verbaliserCondition({ kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] }, ctx))
      .toBe('classe de densité : Rural dispersé')
  })

  it('aucune Cellule lue (l’attribut vient de la référence territoriale)', () => {
    expect(cellulesLuesCondition({ kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['200000001'] })).toEqual([])
  })
})

/* -------------------------------------------------------------- Valeur */

describe('règles — Condition Valeur', () => {
  const valeur = (condition: ConditionValeur): ConditionRegleStockee => condition

  it('≥ sur le territoire : au-dessus du seuil = Oui, en dessous = Non, valeur absente = Inconnu', () => {
    const cond = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 } })
    expect(evalue(cond, communeB)).toBe('oui') // 30 000
    expect(evalue(cond, communeA)).toBe('non') // 5 000
    expect(evalue(cond, communeD)).toBe('inconnu') // valeur non portée
  })

  it('seuil atteint : ≥ et ≤ sont inclusifs (Oui des deux côtés à l’égalité)', () => {
    const auMoins = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 5_000 } })
    const auPlus = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-plus', valeur: 5_000 } })
    expect(evalue(auMoins, communeA)).toBe('oui') // 5 000 ≥ 5 000
    expect(evalue(auPlus, communeA)).toBe('oui') // 5 000 ≤ 5 000 (borne incluse, amendé)
    expect(evalue(auPlus, communeB)).toBe('non') // 30 000
    const plafondLarge = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-plus', valeur: 20_000 } })
    expect(evalue(plafondLarge, communeA)).toBe('oui') // 5 000 ≤ 20 000
  })

  it('entre : bornes incluses des deux côtés', () => {
    const cond = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'entre', minimum: 10_000, maximum: 30_000 } })
    expect(evalue(cond, communeB)).toBe('oui') // 30 000 = borne haute
    expect(evalue(cond, communeC)).toBe('oui') // 25 000
    expect(evalue(cond, communeA)).toBe('non') // 5 000
    expect(evalue(cond, communeD)).toBe('inconnu')
  })

  it('mesure sur un ancêtre : la Cellule de l’EPCI unique de la commune', () => {
    const cond = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'epci', condition: { kind: 'au-moins', valeur: 30_000 } })
    expect(evalue(cond, communeA)).toBe('oui') // EPCI X : 35 000
    expect(evalue(cond, communeB)).toBe('oui') // même EPCI X
    expect(evalue(cond, communeC)).toBe('non') // EPCI Y : 25 000
  })

  it('mesure sur la région unique de la référence (chaîne d’ancêtres portée par les données)', () => {
    const cond = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'region', condition: { kind: 'au-plus', valeur: 200_000 } })
    expect(evalue(cond, communeA)).toBe('oui') // Bretagne : 100 000 ≤ 200 000
    expect(evalue(cond, epciX)).toBe('oui')
  })

  it('ancêtre introuvable (EPCI hors référence) = Inconnu', () => {
    const cond = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'epci', condition: { kind: 'au-moins', valeur: 1 } })
    expect(evalue(cond, communeD)).toBe('inconnu')
  })

  it('niveau mesuré plus fin que le territoire = Inconnu (aucun ancêtre à ce niveau)', () => {
    const cond = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } })
    expect(evalue(cond, epciX)).toBe('inconnu')
  })

  it('Cellule jamais acquise à ce niveau = Inconnu', () => {
    const cond = valeur({ kind: 'valeur', cellule: { resource: 'autre_indicateur', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } })
    expect(evalue(cond, communeA)).toBe('inconnu')
  })

  it('validateur : seuils du Filtre (≥ / ≤ / entre) sains acceptés ; « au-dessous » retiré, autre opérateur, bornes incohérentes, cellule ou niveau mauvais refusés', () => {
    const saine: ConditionRegleStockee = { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } }
    expect(validerCondition(saine)).toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-plus', valeur: 1 } })).toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'entre', minimum: 10, maximum: 20 } })).toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'dans', valeurs: ['1'] } as never })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-dessous', valeur: 1 } as never })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'entre', minimum: 30, maximum: 20 } })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: Number.NaN } })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: { resource: '', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: { resource: 'population', coordinates: { axe: 3 as never } }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'arrondissement' as never, condition: { kind: 'au-moins', valeur: 1 } })).not.toEqual([])
    // « libre » du Filtre (aucun seuil encore posé) est un état de brouillon du
    // panneau, jamais une forme stockée.
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 0 }, libre: true })).not.toEqual([])
  })

  it('validateur fermé : une Valeur stockée « libre » refuse le fichier (jamais un seuil littéral déguisé)', () => {
    const regleLibre = {
      conditions: {
        A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 0 }, libre: true } },
      },
      expression: 'A',
      auto: false,
    }
    expect(regleSpecInvalidePath(regleLibre, 'pages[0].regle')).toContain('conditions.A.condition')
    const regleSaine = {
      conditions: {
        A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } },
      },
      expression: 'A',
      auto: false,
    }
    expect(regleSpecInvalidePath(regleSaine, 'pages[0].regle')).toBeNull()
  })

  it('défaut d’une Valeur neuve : la forme libre du Filtre (`libre: true`, placeholder du helper seul)', () => {
    expect(REGISTRE_CONDITIONS.valeur.editeur.defaut()).toEqual({
      kind: 'valeur',
      cellule: { resource: '', coordinates: {} },
      niveauMesure: 'commune',
      condition: { kind: 'au-moins', valeur: 0 },
      libre: true,
    })
  })

  it('verbalisation : même nom et mêmes seuils que le Filtre, « ≤ » pour au-plus', () => {
    const auMoins = verbaliserCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 } }, ctx)
    expect(auMoins).toContain('population')
    expect(auMoins).toContain('≥')
    expect(auMoins).toMatch(/20\s000/)
    const auPlus = verbaliserCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-plus', valeur: 5_000 } }, ctx)
    expect(auPlus).toContain('≤')
    expect(auPlus).not.toContain('≥')
    // Brouillon libre : le nom de la Cellule seul (verbalisation libre du
    // Filtre), jamais « undefined » ni un seuil inventé.
    const libre = verbaliserCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 0 }, libre: true }, ctx)
    expect(libre).toContain('population')
    expect(libre).not.toContain('undefined')
    expect(libre).not.toContain('≥')
    expect(libre).not.toContain('≤')
  })

  it('Cellules lues : la Cellule au niveau mesuré, une seule fois', () => {
    expect(cellulesLuesCondition({ kind: 'valeur', cellule: population, niveauMesure: 'epci', condition: { kind: 'au-moins', valeur: 1 } }))
      .toEqual([{ cell: population, level: 'epci' }])
    // Aucune Cellule choisie encore (défaut frais du brouillon) : rien à lire — jamais de clé creuse.
    expect(cellulesLuesCondition({
      kind: 'valeur', cellule: { resource: '', coordinates: {} }, niveauMesure: 'commune',
      condition: { kind: 'au-moins', valeur: 0 }, libre: true,
    })).toEqual([])
  })
})

/* ------------------------------------------------------------ Règle */

const regleDe = (expression: string, auto = false): RegleSpecData => ({
  conditions: {
    A: { condition: { kind: 'niveau', niveaux: ['commune'] } },
    B: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 } } },
    C: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] } },
  },
  expression,
  auto,
})
// Tris calculés à la main : A = niveau commune, B = population ≥ 20 000 (commune),
// C = classe de densité 7 (commune).
//   22001 : A oui, B non (5 000), C oui (7)
//   22002 : A oui, B oui (30 000), C non (1)
//   29002 : A oui, B inconnu (valeur absente), C inconnu (classe non résolue)
//   dép. 22 : A non, B inconnu (mesure plus fine), C inconnu

describe('règles — évaluation d’une Règle', () => {
  it('valeur de chaque Condition lettrée, calculées à la main', () => {
    expect(evaluerConditions(regleDe('A').conditions, communeA, ctx)).toEqual({ A: 'oui', B: 'non', C: 'oui' })
    expect(evaluerConditions(regleDe('A').conditions, communeB, ctx)).toEqual({ A: 'oui', B: 'oui', C: 'non' })
    expect(evaluerConditions(regleDe('A').conditions, communeD, ctx)).toEqual({ A: 'oui', B: 'inconnu', C: 'inconnu' })
    expect(evaluerConditions(regleDe('A').conditions, departement22, ctx)).toEqual({ A: 'non', B: 'inconnu', C: 'inconnu' })
  })

  it('une lettre seule : Oui correspond, Non ne correspond pas', () => {
    const regle = regleDe('A ET B ET C')
    expect(evaluerRegle(regle, communeB, ctx)).toMatchObject({ kind: 'evaluee', valeur: 'non', correspond: false })
    const une = evaluerRegle({ ...regle, expression: 'B ET C', conditions: { B: regle.conditions.B!, C: regle.conditions.C! } }, communeB, ctx)
    expect(une).toMatchObject({ kind: 'evaluee', valeur: 'non', correspond: false })
    const seule = evaluerRegle({ conditions: { A: regle.conditions.A! }, expression: 'A', auto: false }, communeA, ctx)
    expect(seule).toMatchObject({ kind: 'evaluee', valeur: 'oui', correspond: true })
  })

  it('Kleene : A OU B sur 29002 (oui ∨ inconnu) = Oui — seul cas qui correspond malgré un Inconnu', () => {
    const regle = regleDe('A OU B')
    const deux = { conditions: { A: regle.conditions.A!, B: regle.conditions.B! }, expression: 'A OU B', auto: false }
    expect(evaluerRegle(deux, communeD, ctx)).toMatchObject({ valeur: 'oui', correspond: true })
    expect(evaluerRegle(deux, communeA, ctx)).toMatchObject({ valeur: 'oui', correspond: true })
  })

  it('Kleene : A ET B sur 29002 (oui ∧ inconnu) = Inconnu, jamais Oui', () => {
    const regle = regleDe('A ET B')
    const deux = { conditions: { A: regle.conditions.A!, B: regle.conditions.B! }, expression: 'A ET B', auto: false }
    expect(evaluerRegle(deux, communeD, ctx)).toMatchObject({ valeur: 'inconnu', correspond: false })
  })

  it('Kleene : NON Inconnu = Inconnu ; NON (Non ∧ Oui) = Oui', () => {
    const regle = regleDe('NON B')
    const seuleB = { conditions: { B: regle.conditions.B! }, expression: 'NON B', auto: false }
    expect(evaluerRegle(seuleB, communeD, ctx)).toMatchObject({ valeur: 'inconnu', correspond: false })
    const bc = { conditions: { B: regle.conditions.B!, C: regle.conditions.C! }, expression: 'NON (B ET C)', auto: false }
    // 22001 : B non ∧ C oui = non ; NON non = oui.
    expect(evaluerRegle(bc, communeA, ctx)).toMatchObject({ valeur: 'oui', correspond: true })
    // 29002 : inconnu ∧ inconnu = inconnu ; NON inconnu = inconnu.
    expect(evaluerRegle(bc, communeD, ctx)).toMatchObject({ valeur: 'inconnu', correspond: false })
  })

  it('précédence NON > ET > OU : « A OU B ET C » sur 22002 vaut Oui (A seul suffit)', () => {
    // 22002 : A oui, B oui, C non. Précedence correcte : oui ∨ (oui ∧ non) = oui.
    // (Ou associerait à gauche : (oui ∨ oui) ∧ non = non.)
    expect(evaluerRegle(regleDe('A OU B ET C'), communeB, ctx)).toMatchObject({ valeur: 'oui', correspond: true })
  })

  it('expression invalide : valeur Inconnu (jamais Oui), erreur nommée, Conditions quand même lues', () => {
    const resultat = evaluerRegle(regleDe('A ET'), communeA, ctx)
    expect(resultat.kind).toBe('evaluee')
    if (resultat.kind !== 'evaluee') return
    expect(resultat.valeur).toBe('inconnu')
    expect(resultat.correspond).toBe(false)
    expect(resultat.erreurExpression).toBeTruthy()
    expect(resultat.conditions).toEqual({ A: 'oui', B: 'non', C: 'oui' })
  })

  it('expression sur un sous-ensemble : une Condition inutilisée est lue et rapportée, mais ne pèse pas (décision propriétaire)', () => {
    // Revue #1635 : une Règle peut ne combiner qu’un sous-ensemble de ses
    // Conditions, comme une Branche — les lettres inutilisées seront
    // signalées par le panneau (#1631), jamais refusées ici. Le Filtre garde
    // sa loi « toutes les lettres » (specs inchangées).
    const resultat = evaluerRegle(regleDe('A'), communeA, ctx)
    expect(resultat).toEqual({
      kind: 'evaluee', valeur: 'oui', correspond: true,
      conditions: { A: 'oui', B: 'non', C: 'oui' }, erreurExpression: null,
    })
    // Un Inconnu inutilisé ne contamine pas le résultat.
    expect(evaluerRegle(regleDe('A'), communeD, ctx)).toMatchObject({ valeur: 'oui', correspond: true })
  })

  it('mode auto : l’expression suit « A ET B ET C » et ignore le texte stocké', () => {
    const regle = { ...regleDe('B'), auto: true }
    expect(evaluerRegle(regle, communeB, ctx)).toMatchObject({ valeur: 'non', correspond: false }) // A oui ∧ B oui ∧ C non
    const deux = { conditions: { A: regle.conditions.A!, B: regle.conditions.B! }, expression: 'B', auto: true }
    expect(evaluerRegle(deux, communeB, ctx)).toMatchObject({ valeur: 'oui', correspond: true })
    expect(evaluerRegle(deux, communeA, ctx)).toMatchObject({ valeur: 'non', correspond: false })
  })

  it('aucune Condition : Inconnu qui ne correspond jamais, aucune erreur d’expression', () => {
    const resultat = evaluerRegle({ conditions: {}, expression: '', auto: true }, communeA, ctx)
    expect(resultat).toEqual({ kind: 'evaluee', valeur: 'inconnu', correspond: false, conditions: {}, erreurExpression: null })
  })

  it('sans territoire : résultat distinct « sans-territoire », jamais Inconnu, rien n’est évalué', () => {
    expect(evaluerRegle(regleDe('A'), null, ctx)).toEqual({ kind: 'sans-territoire' })
    expect(evaluerRegle(regleDe('A'), undefined, ctx)).toEqual({ kind: 'sans-territoire' })
  })
})

/* ------------------------------------------------------------ Choix */

const choixDe = (branches: BrancheChoixSpec[]): ChoixSpecData => ({
  conditions: regleDe('A').conditions,
  branches,
})
// Branches types : rurales = A ET C, grosses = B, puis « Sinon ».
//   22001 : A oui, B non, C oui → branche 0
//   22002 : A oui, B oui, C non → branche 0 Non, branche 1 Oui
//   29002 : A oui, B inconnu, C inconnu → aucune branche Oui → Sinon
//   dép. 22 : A non, B inconnu, C inconnu → Sinon

describe('règles — évaluation d’un Choix', () => {
  const choix = choixDe([
    { nom: 'Communes rurales', expression: 'A ET C' },
    { expression: 'B' },
    { nom: 'Sinon' },
  ])

  it('premier Oui dans l’ordre des Branches gagne', () => {
    expect(evaluerChoix(choix, communeA, ctx)).toMatchObject({ kind: 'evaluee', brancheIndex: 0, indexSinon: 2 })
    expect(evaluerChoix(choix, communeB, ctx)).toMatchObject({ kind: 'evaluee', brancheIndex: 1, indexSinon: 2 })
  })

  it('deux Branches Oui : la première gagne, la seconde n’est pas la branche montrée', () => {
    const deux = choixDe([{ expression: 'A' }, { expression: 'A ET C' }, {}])
    const resultat = evaluerChoix(deux, communeA, ctx)
    expect(resultat).toMatchObject({ kind: 'evaluee', brancheIndex: 0 })
    if (resultat.kind === 'evaluee') expect(resultat.branches).toEqual(['oui', 'oui'])
  })

  it('Non comme Inconnu ne gagne jamais une Branche : repli sur « Sinon »', () => {
    expect(evaluerChoix(choix, communeD, ctx)).toMatchObject({ kind: 'evaluee', brancheIndex: 2 })
    expect(evaluerChoix(choix, departement22, ctx)).toMatchObject({ kind: 'evaluee', brancheIndex: 2 })
    const resultat = evaluerChoix(choix, communeD, ctx)
    if (resultat.kind === 'evaluee') {
      expect(resultat.branches).toEqual(['inconnu', 'inconnu'])
      expect(resultat.conditions).toEqual({ A: 'oui', B: 'inconnu', C: 'inconnu' })
    }
  })

  it('une Branche peut combiner un sous-ensemble des Conditions partagées', () => {
    // « A ET C » n’utilise pas B, défini sur le Choix : aucune erreur d’expression.
    const resultat = evaluerChoix(choix, communeA, ctx)
    if (resultat.kind === 'evaluee') expect(resultat.erreursExpressions).toEqual({})
  })

  it('« Sinon » est le repli, jamais une expression évaluée', () => {
    const renomme = choixDe([{ expression: 'B' }, { nom: 'Sinon renommé', expression: 'A' }])
    // 22001 : B = Non ; l’expression « A » (Oui) de la dernière Branche ne compte pas.
    const resultat = evaluerChoix(renomme, communeA, ctx)
    expect(resultat).toMatchObject({ kind: 'evaluee', brancheIndex: 1, indexSinon: 1 })
    if (resultat.kind === 'evaluee') expect(resultat.branches).toEqual(['non'])
  })

  it('Branche à expression illisible : Inconnu, erreur nommée, le Choix continue', () => {
    const casse = choixDe([{ expression: 'A ET' }, { expression: 'B' }, {}])
    const resultat = evaluerChoix(casse, communeB, ctx)
    expect(resultat).toMatchObject({ kind: 'evaluee', brancheIndex: 1 })
    if (resultat.kind === 'evaluee') {
      expect(resultat.branches).toEqual(['inconnu', 'oui'])
      expect(resultat.erreursExpressions[0]).toBeTruthy()
    }
  })

  it('Choix réduit au seul « Sinon » : toujours cette Branche', () => {
    expect(evaluerChoix(choixDe([{}]), communeA, ctx)).toMatchObject({ kind: 'evaluee', brancheIndex: 0, indexSinon: 0 })
  })

  it('aucune Branche (forme refusée par le validateur du document) : aucun index, jamais Oui inventé', () => {
    expect(evaluerChoix(choixDe([]), communeA, ctx)).toMatchObject({ kind: 'evaluee', brancheIndex: null, indexSinon: null })
  })

  it('sans territoire : résultat distinct, « Sinon » désignée mais rien d’évalué', () => {
    expect(evaluerChoix(choix, null, ctx)).toEqual({
      kind: 'sans-territoire', brancheIndex: 2, indexSinon: 2, conditions: {},
    })
    expect(evaluerChoix(choixDe([]), undefined, ctx)).toEqual({
      kind: 'sans-territoire', brancheIndex: null, indexSinon: null, conditions: {},
    })
  })
})

/* ------------------------------------------- noyau partagé avec le Filtre */

describe('règles — un seul noyau avec le Filtre de population', () => {
  it('même résolution de prédicat : la Valeur sur ancêtre égale le prédicat du Filtre lu sur l’ancêtre', () => {
    const condition: ConditionRegleStockee = {
      kind: 'valeur', cellule: population, niveauMesure: 'epci', condition: { kind: 'au-moins', valeur: 30_000 },
    }
    const predicat: FiltrePredicat = {
      kind: 'predicat',
      source: { kind: 'cellule', cellule: population, niveau: 'epci' },
      condition: { kind: 'au-moins', valeur: 30_000 },
    }
    const parId = indexDe(reference).parTypeId
    // Commune A jugée sur son EPCI X (35 000) ; commune C sur son EPCI Y (25 000).
    expect(evaluerCondition(condition, communeA, ctx))
      .toBe(resoudrePredicatSurTerritoire(predicat, epciX, ctx, parId, new Map()))
    expect(evaluerCondition(condition, communeA, ctx)).toBe('oui')
    expect(evaluerCondition(condition, communeC, ctx))
      .toBe(resoudrePredicatSurTerritoire(predicat, sur('200000002'), ctx, parId, new Map()))
    expect(evaluerCondition(condition, communeC, ctx)).toBe('non')
  })

  it('même résolution pour l’Attribut mesuré sur un ancêtre', () => {
    const condition: ConditionRegleStockee = {
      kind: 'attribut', attribut: 'departement', niveauMesure: 'epci', valeurs: ['22'],
    }
    const predicat: FiltrePredicat = {
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'departement', niveau: 'epci' },
      condition: { kind: 'dans', valeurs: ['22'] },
    }
    const parId = indexDe(reference).parTypeId
    expect(evaluerCondition(condition, communeA, ctx))
      .toBe(resoudrePredicatSurTerritoire(predicat, epciX, ctx, parId, new Map()))
    expect(evaluerCondition(condition, communeA, ctx)).toBe('oui')
  })

  it('le stockage du Filtre ne connaît toujours pas « au-dessous » : le validateur fermé du document le refuse', () => {
    // Depuis l'amendement 2026-12-28, la Condition Valeur d'une Règle partage
    // EXACTEMENT les seuils du Filtre ; « au-dessous » n'existe nulle part —
    // ni dans le type stocké du Filtre, ni dans celui de la Règle.
    const specAvecCondition = (condition: unknown) => ({
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: population },
      display: {},
      texts: {},
      filtre: {
        conditions: { A: { source: { kind: 'cellule', cellule: population, niveau: 'commune' }, condition } },
        expression: 'A', auto: true,
      },
    })
    expect(figureSpecInvalidPath(specAvecCondition({ kind: 'au-moins', valeur: 20_000 }))).toBeNull()
    const refuse = figureSpecInvalidPath(specAvecCondition({ kind: 'au-dessous', valeur: 5_000 })) ?? ''
    expect(refuse).toContain('figure.filtre.conditions.A.condition.kind')
    expect(refuse).toContain('au-dessous')
  })

  it('Cellules lues d’une Règle : union sans doublon, par lettre, niveau mesuré conservé', () => {
    const conditions = {
      A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } as ConditionRegleStockee },
      B: { condition: { kind: 'niveau', niveaux: ['commune'] } as ConditionRegleStockee },
      C: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'epci', condition: { kind: 'au-plus', valeur: 1 } } as ConditionRegleStockee },
      D: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'entre', minimum: 0, maximum: 1 } } as ConditionRegleStockee },
    }
    expect(cellulesLuesConditions(conditions)).toEqual([
      { cell: population, level: 'commune' },
      { cell: population, level: 'epci' },
    ])
  })
})

/* ------------------------------------------------- registre = seul dispatch */

describe('règles — le registre est le seul endroit qui regarde les kinds', () => {
  // Un registre factice remplace la loi Niveau : si l’évaluation, la
  // validation, les Cellules lues ou la verbalisation passaient par un
  // aiguillage écrit ailleurs, ces assertions échoueraient.
  const registreFactice = {
    ...REGISTRE_CONDITIONS,
    niveau: {
      ...REGISTRE_CONDITIONS.niveau,
      evaluer: () => 'oui' as const,
      valider: () => [] as string[],
      cellulesLues: () => [{ cell: population, level: 'commune' as const }],
      verbaliser: () => 'Niveau factice',
    },
  }
  const regionSeule: ConditionRegleStockee = { kind: 'niveau', niveaux: ['region'] }

  it('évaluateur, validateur, Cellules lues et verbalisation passent tous par l’entrée du registre', () => {
    expect(evaluerCondition(regionSeule, communeA, ctx, registreFactice)).toBe('oui') // le vrai registre dirait « non »
    expect(validerCondition({ kind: 'niveau', niveaux: [] }, registreFactice)).toEqual([]) // le vrai registre refuse
    expect(cellulesLuesCondition(regionSeule, registreFactice)).toEqual([{ cell: population, level: 'commune' }])
    expect(verbaliserCondition(regionSeule, ctx, registreFactice)).toBe('Niveau factice')
  })

  it('l’évaluation d’une Règle entière suit le registre injecté', () => {
    const regle: RegleSpecData = {
      conditions: { A: { condition: regionSeule } }, expression: 'A', auto: false,
    }
    expect(evaluerRegle(regle, communeA, ctx, registreFactice)).toMatchObject({ correspond: true })
    expect(evaluerRegle(regle, communeA, ctx)).toMatchObject({ correspond: false })
  })

  it('kind absent du registre : Inconnu / erreur nommée / rien — jamais Oui', () => {
    const futurKind = { kind: 'futur-kind', niveaux: ['commune'] } as never
    expect(evaluerCondition(futurKind, communeA, ctx)).toBe('inconnu')
    expect(validerCondition(futurKind)).toHaveLength(1)
    expect(validerCondition(futurKind)[0]).toContain('futur-kind')
    expect(cellulesLuesCondition(futurKind)).toEqual([])
    expect(verbaliserCondition(futurKind, ctx)).toBe('')
    const sansNiveau = { ...REGISTRE_CONDITIONS, niveau: undefined as never }
    expect(descripteurCondition('niveau', sansNiveau)).toBeUndefined()
    expect(evaluerCondition(regionSeule, communeA, ctx, sansNiveau)).toBe('inconnu')
  })

  it('le code d’évaluation ne contient aucun aiguillage par kind (scan du module d’évaluation)', () => {
    const evaluer = readFileSync(join(process.cwd(), 'src/cahier/regles/evaluer.ts'), 'utf8')
    // Aucun discriminant de kind, aucun littéral de kind : le seul regard sur
    // les kinds est `evaluerCondition`, qui passe par le registre.
    expect(evaluer).not.toMatch(/kind\s*===\s*'(niveau|attribut|valeur)'/)
    expect(evaluer).not.toMatch(/case\s+'(niveau|attribut|valeur)'/)
    expect(evaluer).not.toMatch(/'(niveau|attribut|valeur)'\s*:/)
    expect(evaluer).toContain('evaluerCondition(')
    expect(evaluer).toContain('parserExpressionLettres')
    // Et le registre est bien l’endroit qui déclare les trois kinds.
    const registre = readFileSync(join(process.cwd(), 'src/cahier/regles/registreConditions.ts'), 'utf8')
    for (const kind of ['niveau', 'attribut', 'valeur', 'rang']) {
      expect(registre).toContain(`kind: '${kind}'`)
    }
  })
})

describe('règles — registre des Conditions (structure)', () => {
  it('quatre entrées, chacune avec validateur, évaluateur, Cellules lues, verbalisation et éditeur', () => {
    expect(Object.keys(REGISTRE_CONDITIONS).sort()).toEqual(['attribut', 'niveau', 'rang', 'valeur'])
    for (const entree of Object.values(REGISTRE_CONDITIONS)) {
      expect(typeof entree.valider).toBe('function')
      expect(typeof entree.evaluer).toBe('function')
      expect(typeof entree.cellulesLues).toBe('function')
      expect(typeof entree.verbaliser).toBe('function')
      // Le contrat éditeur du panneau (#1631, amendé) : défaut, entrée de
      // sélecteur partagé et valeur lue — jamais un composant (le registre
      // reste au bundle prod).
      expect(entree.editeur).toBeDefined()
      expect(typeof entree.editeur.defaut).toBe('function')
      expect(['kind', 'attribut-reference', 'cellule']).toContain(entree.editeur.entreeSelecteur)
      expect(typeof entree.editeur.valeurLue).toBe('function')
      expect(entree.clesAutorisees).toContain('kind')
    }
  })
})
