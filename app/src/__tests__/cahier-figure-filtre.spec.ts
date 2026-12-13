/**
 * Filtre de population d'une Figure (#1089, essai propriétaire) : l'arbre
 * booléen à trois valeurs (Oui/Non/Inconnu), ses prédicats Cellule et
 * référence, sa verbalisation et ses effets selon le niveau. Cas calculés
 * à la main : Kleene, NOT Inconnu, Oui ∨ Inconnu, Oui ∧ Inconnu et
 * NOT(Non ∧ Inconnu) — seul un vrai définitif inclut.
 */
import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import { indexCohorts } from '../cahier/figure/core/cohortes'
import {
  analyserFiltrePourCible, conditionTriFiltre, effetPredicatFiltre, evaluerFiltre,
  predicatsFiltre, recalculerValeurSurPassants, verbaliserFiltre,
  type FiltreExpression, type FiltrePredicat, type ValeurTriFiltre,
} from '../cahier/figure/core/filtre'
import type { Territoire } from '@/payload/types'

const population = { resource: 'population', coordinates: {} }
const autre = { resource: 'autre_indicateur', coordinates: {} }

const pred = (over: Partial<FiltrePredicat> = {}): FiltrePredicat => ({
  kind: 'predicat',
  source: { kind: 'cellule', cellule: population, niveau: 'commune' },
  condition: { kind: 'au-moins', valeur: 20_000 },
  ...over,
})
const groupe = (operateur: 'et' | 'ou', enfants: FiltreExpression[], neg = false): FiltreExpression => ({
  kind: 'groupe', operateur, enfants, ...(neg ? { neg: true } : {}),
})
const nie = (e: FiltreExpression): FiltreExpression => ({ ...e, neg: !e.neg })

function evaluer(trisCles: ReadonlyArray<readonly [FiltrePredicat, ValeurTriFiltre]>, expr: FiltreExpression): ValeurTriFiltre {
  // Le résolveur réel lit le prédicat (source + condition), jamais son identité :
  // un NOT clone le nœud, la clé structurelle survit à la copie.
  const cle = (p: FiltrePredicat) => JSON.stringify({ source: p.source, condition: p.condition })
  const tris = new Map(trisCles.map(([p, tri]) => [cle(p), tri] as const))
  return evaluerFiltre(expr, (p) => tris.get(cle(p)) ?? 'inconnu')
}

describe('filtre — logique à trois valeurs (Kleene)', () => {
  it('prédicat seul : Oui inclut, Non et Inconnu n’incluent pas', () => {
    const a = pred()
    expect(evaluer([[a, 'oui']], a)).toBe('oui')
    expect(evaluer([[a, 'non']], a)).toBe('non')
    expect(evaluer([[a, 'inconnu']], a)).toBe('inconnu')
  })

  it('NOT Inconnu = Inconnu ; NOT Oui = Non ; NOT Non = Oui', () => {
    const a = pred()
    expect(evaluer([[a, 'inconnu']], nie(a))).toBe('inconnu')
    expect(evaluer([[a, 'oui']], nie(a))).toBe('non')
    expect(evaluer([[a, 'non']], nie(a))).toBe('oui')
  })

  it('Oui ∧ Inconnu = Inconnu ; Oui ∨ Inconnu = Oui', () => {
    const a = pred()
    const b = pred({ source: { kind: 'cellule', cellule: autre, niveau: 'commune' } })
    expect(evaluer([[a, 'oui'], [b, 'inconnu']], groupe('et', [a, b]))).toBe('inconnu')
    expect(evaluer([[a, 'oui'], [b, 'inconnu']], groupe('ou', [a, b]))).toBe('oui')
  })

  it('Non ∧ Inconnu = Non ; Non ∨ Inconnu = Inconnu', () => {
    const a = pred()
    const b = pred({ source: { kind: 'cellule', cellule: autre, niveau: 'commune' } })
    expect(evaluer([[a, 'non'], [b, 'inconnu']], groupe('et', [a, b]))).toBe('non')
    expect(evaluer([[a, 'non'], [b, 'inconnu']], groupe('ou', [a, b]))).toBe('inconnu')
  })

  it('NOT(Non ∧ Inconnu) = Oui (Non ≠ Inconnu dans l’arbre)', () => {
    const a = pred()
    const b = pred({ source: { kind: 'cellule', cellule: autre, niveau: 'commune' } })
    expect(evaluer([[a, 'non'], [b, 'inconnu']], nie(groupe('et', [a, b])))).toBe('oui')
  })

  it('imbrication : (Oui ∧ Non) ∨ Inconnu = Inconnu, NOT(Oui ∨ Inconnu) = Non', () => {
    const a = pred()
    const b = pred({ source: { kind: 'cellule', cellule: autre, niveau: 'commune' } })
    const c = pred({ source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } })
    const tris: ReadonlyArray<readonly [FiltrePredicat, ValeurTriFiltre]> = [[a, 'oui'], [b, 'non'], [c, 'inconnu']]
    expect(evaluer(tris, groupe('ou', [groupe('et', [a, b]), c]))).toBe('inconnu')
    expect(evaluer(tris, nie(groupe('ou', [a, c])))).toBe('non')
  })

  it('groupe vide = Inconnu pour l’évaluateur pur (le filtre vide est absent en amont)', () => {
    expect(evaluer([], groupe('et', []))).toBe('inconnu')
    expect(evaluer([], groupe('ou', []))).toBe('inconnu')
  })
})

describe('filtre — conditions sur une observation', () => {
  it('in-set catégoriel : présent dedans = Oui, présent dehors = Non, absent = Inconnu', () => {
    const cond = { kind: 'dans', valeurs: ['7', '5'] } as const
    expect(conditionTriFiltre(cond, '7')).toBe('oui')
    expect(conditionTriFiltre(cond, '1')).toBe('non')
    expect(conditionTriFiltre(cond, null)).toBe('inconnu')
    expect(conditionTriFiltre(cond, undefined)).toBe('inconnu')
  })

  it('≥, ≤ et entre, bornes incluses ; absent = Inconnu', () => {
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 20_000 }, 20_000)).toBe('oui')
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 20_000 }, 19_999)).toBe('non')
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 20_000 }, null)).toBe('inconnu')
    expect(conditionTriFiltre({ kind: 'au-plus', valeur: 100 }, 100)).toBe('oui')
    expect(conditionTriFiltre({ kind: 'au-plus', valeur: 100 }, 101)).toBe('non')
    expect(conditionTriFiltre({ kind: 'entre', minimum: 10, maximum: 20 }, 10)).toBe('oui')
    expect(conditionTriFiltre({ kind: 'entre', minimum: 10, maximum: 20 }, 20)).toBe('oui')
    expect(conditionTriFiltre({ kind: 'entre', minimum: 10, maximum: 20 }, 21)).toBe('non')
    expect(conditionTriFiltre({ kind: 'entre', minimum: 10, maximum: 20 }, undefined)).toBe('inconnu')
  })

  it('un type d’observation inattendu est Inconnu, jamais Oui', () => {
    expect(conditionTriFiltre({ kind: 'au-moins', valeur: 1 }, 'texte')).toBe('inconnu')
    expect(conditionTriFiltre({ kind: 'dans', valeurs: ['a'] }, 3)).toBe('inconnu')
  })
})

describe('filtre — collecte et effets par niveau', () => {
  it('predicatsFiltre traverse les groupes imbriqués dans l’ordre', () => {
    const a = pred()
    const b = pred({ source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } })
    const c = pred({ source: { kind: 'cellule', cellule: autre, niveau: 'epci' }, condition: { kind: 'au-plus', valeur: 5 } })
    const expr = groupe('ou', [groupe('et', [a, b]), nie(c)])
    expect(predicatsFiltre(expr)).toEqual([a, b, { ...c, neg: true }])
  })

  it('effet : même niveau = inclusion (Nuage), plus fin = membres, plus grossier = aucun', () => {
    const commune = pred()
    const epci = pred({ source: { kind: 'cellule', cellule: population, niveau: 'epci' } })
    expect(effetPredicatFiltre(commune, 'commune', 'nuage')).toBe('inclusion')
    expect(effetPredicatFiltre(commune, 'epci', 'nuage')).toBe('membres')
    expect(effetPredicatFiltre(epci, 'commune', 'nuage')).toBe('aucun')
    expect(effetPredicatFiltre(epci, 'epci', 'barres')).toBe('aucun')
    expect(effetPredicatFiltre(commune, 'region', 'barres')).toBe('membres')
  })
})

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
  { territoire: '29001', type: 'commune', nom: 'Commune C', epci: '200000002', departement: '29', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '200000002', type: 'epci', nom: 'EPCI Y', epci: null, departement: '29' },
  { territoire: '22', type: 'departement', nom: 'Département 22', epci: null, departement: null },
  { territoire: '29', type: 'departement', nom: 'Département 29', epci: null, departement: null },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
] as Territoire[]

const discovery = [
  { resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie', indicator_id: 'population', sources: [], allowed_levels: ['commune', 'epci'] },
  { resource_id: 'autre_indicateur', label: 'Autre indicateur', unit: '%', theme_id: 'mobilite', indicator_id: 'autre', sources: [], allowed_levels: ['commune'] },
] as any

function cohorte(cell: { resource: string; coordinates: Record<string, string> }, level: string, rows: Array<[string, number | null]>, extra?: (id: string) => Record<string, unknown>): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`, cell, level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: level, nom: territory, value,
      status: value === null ? 'not_available' : 'measured', sources: [], ...(extra?.(territory) ?? {}),
    })),
  } as AdmittedCohort
}

describe('filtre — analyse pour une cible (inclusion, membres, aucun)', () => {
  const cohorts = [
    cohorte(population, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
    cohorte(population, 'epci', [['200000001', 35_000], ['200000002', 25_000]]),
  ]
  const ctx = { reference, cohorts: indexCohorts(cohorts), discovery }
  const communeA = reference.find((t) => t.territoire === '22001')!
  const epciX = reference.find((t) => t.territoire === '200000001')!
  const bretagne = reference.find((t) => t.territoire === '53')!

  it('prédicat commune sur ligne commune : inclusion, passant = la commune elle-même', () => {
    const expr = pred() // population ≥ 20 000
    const analyseA = analyserFiltrePourCible(expr, communeA, 'nuage', ctx)
    expect(analyseA.effet).toBe('inclusion')
    expect(analyseA.passants.map((t) => t.territoire)).toEqual([])
    expect(analyseA.exclus).toBe(true)
    const communeB = reference.find((t) => t.territoire === '22002')!
    const analyseB = analyserFiltrePourCible(expr, communeB, 'nuage', ctx)
    expect(analyseB.passants.map((t) => t.territoire)).toEqual(['22002'])
    expect(analyseB.exclus).toBe(false)
  })

  it('prédicat référence classe de densité sur ligne commune, sans encodage de densité', () => {
    const expr: FiltreExpression = {
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
      condition: { kind: 'dans', valeurs: ['7'] },
    }
    expect(analyserFiltrePourCible(expr, communeA, 'nuage', ctx).passants.map((t) => t.territoire)).toEqual(['22001'])
    const communeB = reference.find((t) => t.territoire === '22002')!
    const analyseB = analyserFiltrePourCible(expr, communeB, 'nuage', ctx)
    expect(analyseB.passants).toEqual([])
    expect(analyseB.exclus).toBe(true)
  })

  it('prédicat commune sur ligne EPCI : membres = communes passantes de l’EPCI', () => {
    const analyse = analyserFiltrePourCible(pred(), epciX, 'nuage', ctx)
    expect(analyse.effet).toBe('membres')
    expect(analyse.niveauCandidats).toBe('commune')
    expect(analyse.candidats.map((t) => t.territoire)).toEqual(['22001', '22002'])
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['22002'])
  })

  it('prédicat EPCI sur lignes communes : aucun effet (sans cascade descendante)', () => {
    const expr = pred({ source: { kind: 'cellule', cellule: population, niveau: 'epci' } })
    const analyse = analyserFiltrePourCible(expr, communeA, 'nuage', ctx)
    expect(analyse.effet).toBe('aucun')
    expect(analyse.exclus).toBe(false)
    expect(analyse.exprElaguee).toBeNull()
  })

  it('Barres : prédicat au niveau propre du segment = aucun ; plus fin = membres de la région', () => {
    const propre = pred({ source: { kind: 'cellule', cellule: population, niveau: 'region' } })
    expect(analyserFiltrePourCible(propre, bretagne, 'barres', ctx).effet).toBe('aucun')
    const analyse = analyserFiltrePourCible(pred(), bretagne, 'barres', ctx)
    expect(analyse.effet).toBe('membres')
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['22002', '29001'])
  })

  it('valeur absente du prédicat = Inconnu : exclu en inclusion, mais distinct dans l’arbre', () => {
    // 29001 a une population ; commune sans ligne de cohorte : on retire 22002 de la cohorte.
    const sansB = { ...ctx, cohorts: indexCohorts([cohorte(population, 'commune', [['22001', 5_000], ['29001', 25_000]])]) }
    const communeB = reference.find((t) => t.territoire === '22002')!
    const analyse = analyserFiltrePourCible(nie(pred()), communeB, 'nuage', sansB)
    // NOT Inconnu = Inconnu : aucun passant au sommet, donc exclu de la population
    // (la distinction Non/Inconnu reste prouvée par les cas Kleene ci-dessus).
    expect(analyse.passants).toEqual([])
    expect(analyse.exclus).toBe(true)
  })

  it('recalcul filtré : Moyenne des valeurs des passants, jamais la valeur publiée', () => {
    const analyse = analyserFiltrePourCible(pred(), bretagne, 'barres', ctx)
    const mesure = recalculerValeurSurPassants(autre, analyse, ctx)
    // autre_indicateur n’a pas de cohorte commune : incomputable, jamais un repli.
    expect(mesure.valeur).toBeNull()
    const ctx2 = { ...ctx, cohorts: indexCohorts([...cohorts, cohorte(autre, 'commune', [['22001', 10], ['22002', 20], ['29001', 60]])]) }
    const mesure2 = recalculerValeurSurPassants(autre, analyserFiltrePourCible(pred(), bretagne, 'barres', ctx2), ctx2)
    // Passants 22002 (20) et 29001 (60) : moyenne des valeurs = 40.
    expect(mesure2.valeur).toBe(40)
  })

  it('recalcul filtré : composantes portées par les lignes = Moyenne poolée de la loi partagée', () => {
    const cell = { resource: 'taux', coordinates: {} }
    const rowsC = cohorte(cell, 'commune', [['22001', 0.1], ['22002', 0.5], ['29001', 0.3]], (id) =>
      id === '22002' ? { numerateur: 10, denominateur: 20 } : id === '29001' ? { numerateur: 30, denominateur: 100 } : { numerateur: 1, denominateur: 10 })
    const ctx3 = { ...ctx, cohorts: indexCohorts([...cohorts, rowsC]) }
    const mesure = recalculerValeurSurPassants(cell, analyserFiltrePourCible(pred(), bretagne, 'barres', ctx3), ctx3)
    // Poolée des passants : (10 + 30) / (20 + 100) = 1/3 — distincte de la moyenne des taux (0,4).
    expect(mesure.valeur).toBeCloseTo(1 / 3)
  })
})

describe('filtre — verbalisation du sous-titre auto', () => {
  const ctx = { reference, discovery }
  const rural: FiltreExpression = {
    kind: 'predicat',
    source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
    condition: { kind: 'dans', valeurs: ['7'] },
  }
  const pop: FiltreExpression = pred()
  const littoral: FiltreExpression = {
    kind: 'predicat',
    source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' },
    condition: { kind: 'dans', valeurs: ['C'] },
  }

  it('AND simple : « et » entre les deux prédicats, libellés jamais codes', () => {
    const texte = verbaliserFiltre(groupe('et', [rural, pop]), ctx)
    expect(texte).toContain('Classe de densité')
    expect(texte).toContain('Rural dispersé')
    expect(texte).toContain('population')
    expect(texte).toContain('≥')
    expect(texte).toMatch(/20\s000/)
    expect(texte).toContain(' et ')
    expect(texte).not.toContain('7')
  })

  it('groupe OU imbriqué dans un ET : parenthèses autour du groupe interne', () => {
    const texte = verbaliserFiltre(groupe('et', [groupe('ou', [pop, littoral]), rural]), ctx)
    expect(texte).toContain(' ou ')
    expect(texte).toMatch(/\(.+ ou .+\)/)
  })

  it('NOT : préfixe « hors » sur le prédicat et sur le groupe nié', () => {
    expect(verbaliserFiltre(nie(rural), ctx)).toMatch(/^hors /)
    const texte = verbaliserFiltre(groupe('et', [nie(groupe('ou', [pop, littoral])), rural]), ctx)
    expect(texte).toContain('hors (')
  })

  it('entre : « entre … et … » ; filtre absent ou vide : null', () => {
    const entre = pred({ condition: { kind: 'entre', minimum: 1_000, maximum: 5_000 } })
    expect(verbaliserFiltre(entre, ctx)).toContain('entre')
    expect(verbaliserFiltre(null, ctx)).toBeNull()
    expect(verbaliserFiltre(groupe('et', []), ctx)).toBeNull()
  })

  it('aucun compte dans la verbalisation', () => {
    const texte = verbaliserFiltre(groupe('et', [rural, pop]), ctx) ?? ''
    expect(texte).not.toMatch(/\d+ communes/)
    expect(texte).not.toMatch(/retenu/)
  })
})
