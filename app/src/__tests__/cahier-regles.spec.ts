/**
 * Règles — noyau d'évaluation partagé et registre des Conditions (#1630,
 * ADR-0059 décisions 1–4) : une Règle (Conditions lettrées + une expression)
 * évaluée sur un territoire en Oui / Non / Inconnu, sur le MÊME noyau que le
 * Filtre de population (résolution de prédicat de `filtreNotions`, parseur
 * d'expression partagé, évaluateur de Kleene de `comparaison/loi`). Cas
 * calculés à la main pour chaque kind et chaque cas Inconnu.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { conditionTriFiltre } from '../cahier/figure/core/filtreNotions'
import { indexCohorts } from '../cahier/figure/core/cohortes'
import {
  REGISTRE_CONDITIONS, cellulesLuesCondition, evaluerCondition, validerCondition, verbaliserCondition,
} from '../cahier/regles/registreConditions'
import type { ConditionRegleStockee, ConditionValeur } from '../cahier/regles/types'

describe('règles — seuil strict du noyau partagé (« au-dessous », ADR-0059 décision 2)', () => {
  it('au-dessous : strictement inférieur = Oui, égal au seuil = Non, supérieur = Non, absent = Inconnu', () => {
    const cond = { kind: 'au-dessous', valeur: 5_000 } as const
    expect(conditionTriFiltre(cond, 4_999)).toBe('oui')
    expect(conditionTriFiltre(cond, 5_000)).toBe('non')
    expect(conditionTriFiltre(cond, 5_001)).toBe('non')
    expect(conditionTriFiltre(cond, null)).toBe('inconnu')
  })

  it('au-moins reste inclusif sur le même seuil (les deux bornes ne se confondent pas)', () => {
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 5_000 }, 5_000)).toBe('oui')
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 5_000 }, 4_999)).toBe('non')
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

  it('seuil atteint : ≥ est inclusif (Oui), < est strict (Non à l’égalité)', () => {
    const auMoins = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 5_000 } })
    const auDessous = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-dessous', valeur: 5_000 } })
    expect(evalue(auMoins, communeA)).toBe('oui') // 5 000 ≥ 5 000
    expect(evalue(auDessous, communeA)).toBe('non') // 5 000 n’est pas < 5 000
    expect(evalue(auDessous, communeB)).toBe('non') // 30 000
    const strict = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-dessous', valeur: 20_000 } })
    expect(evalue(strict, communeA)).toBe('oui') // 5 000 < 20 000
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
    const cond = valeur({ kind: 'valeur', cellule: population, niveauMesure: 'region', condition: { kind: 'au-dessous', valeur: 200_000 } })
    expect(evalue(cond, communeA)).toBe('oui') // Bretagne : 100 000 < 200 000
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

  it('validateur : seuils ≥ / < / entre sains acceptés ; autre opérateur, bornes incohérentes, cellule ou niveau mauvais refusés', () => {
    const saine: ConditionRegleStockee = { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } }
    expect(validerCondition(saine)).toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'entre', minimum: 10, maximum: 20 } })).toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'dans', valeurs: ['1'] } as never })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-plus', valeur: 1 } as never })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'entre', minimum: 30, maximum: 20 } })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: Number.NaN } })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: { resource: '', coordinates: {} }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: { resource: 'population', coordinates: { axe: 3 as never } }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } })).not.toEqual([])
    expect(validerCondition({ kind: 'valeur', cellule: population, niveauMesure: 'arrondissement' as never, condition: { kind: 'au-moins', valeur: 1 } })).not.toEqual([])
  })

  it('verbalisation : même nom et même seuil que le Filtre, « < » pour le strict', () => {
    const auMoins = verbaliserCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 } }, ctx)
    expect(auMoins).toContain('population')
    expect(auMoins).toContain('≥')
    expect(auMoins).toMatch(/20\s000/)
    const auDessous = verbaliserCondition({ kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-dessous', valeur: 5_000 } }, ctx)
    expect(auDessous).toContain('<')
    expect(auDessous).not.toContain('≥')
  })

  it('Cellules lues : la Cellule au niveau mesuré, une seule fois', () => {
    expect(cellulesLuesCondition({ kind: 'valeur', cellule: population, niveauMesure: 'epci', condition: { kind: 'au-moins', valeur: 1 } }))
      .toEqual([{ cell: population, level: 'epci' }])
  })
})

describe('règles — registre des Conditions (structure)', () => {
  it('trois entrées, chacune avec validateur, évaluateur, Cellules lues et verbalisation ; slot éditeur présent', () => {
    expect(Object.keys(REGISTRE_CONDITIONS).sort()).toEqual(['attribut', 'niveau', 'valeur'])
    for (const entree of Object.values(REGISTRE_CONDITIONS)) {
      expect(typeof entree.valider).toBe('function')
      expect(typeof entree.evaluer).toBe('function')
      expect(typeof entree.cellulesLues).toBe('function')
      expect(typeof entree.verbaliser).toBe('function')
      // Slot réservé aux éditeurs des tickets suivants (#1631/#1632) : la clé
      // existe dans le contrat, sans éditeur aujourd’hui.
      expect('editeur' in entree).toBe(true)
      expect(entree.editeur).toBeUndefined()
    }
  })
})
