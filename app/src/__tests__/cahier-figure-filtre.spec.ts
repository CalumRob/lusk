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
import { cahierFigures, parseCahier } from '../cahier/cahier'
import { listeConditionsInvalidePath } from '../cahier/regles/validation'
import { figureFiltreRetenusLabel } from '../cahier/content'
import { cellulesLiees, composeFigure, figureSources } from '../cahier/figure/grammar'
import { figureReads } from '../cahier/figure/read'
import { indexCohorts } from '../cahier/figure/core/cohortes'
import type { CahierFigureSpecResolu } from '../cahier/figure/types'
import type { FigureTerritoryBinding } from '../cahier/figure/barres/types'
import {
  analyserFiltrePourCible, ancetreAuNiveau, conditionTriFiltre, compterRetenusCondition, contrepartieAuNiveau, descendantsAuNiveau, effetPredicatFiltre, evaluerFiltre,
  expressionAutomatique, indexDe, libelleConditionFiltre, parserExpressionFiltre, predicatsFiltre, recalculerValeurSurPassants, resoudreFiltre,
  resoudrePredicatSurTerritoire, texteAppercuFiltre, verbaliserFiltre,
  type FiltreCondition, type FiltreExpression, type FiltrePredicat, type ValeurTriFiltre,
} from '../cahier/figure/core/filtre'
import { ajouterCondition, LISTE_CONDITIONS_VIDE, resoudreFiltreDepuisListe } from '../cahier/conditions/listeCahier'
import { evaluerCondition } from '../cahier/regles/registreConditions'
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

/** Le stockage actuel (#1089 revue) : conditions par lettre + expression verbatim. */
const entreeDe = (p: FiltrePredicat) => ({ source: p.source, condition: p.condition })
const enSpec = (p: FiltrePredicat) => ({
  conditions: { A: entreeDe(p) }, expression: 'A', auto: true,
})
const specDe = (
  conditions: Record<string, { source: FiltrePredicat['source']; condition: FiltrePredicat['condition'] }>,
  expression?: string,
) => ({ conditions, expression: expression ?? expressionAutomatique(conditions as any), auto: expression === undefined })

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
    const cond: FiltreCondition = { kind: 'dans', valeurs: ['7', '5'] }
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
    expect(effetPredicatFiltre(epci, 'commune', 'nuage')).toBe('inclusion')
    expect(effetPredicatFiltre(epci, 'commune', 'barres')).toBe('aucun')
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

// Cohortes fabriquées APRÈS le parseur (#1089 revue B4) : les composantes
// (`numerateur`/`denominateur`) injectées ici contournent l'acquisition, qui
// ne les lit jamais du contrat v1 — elles prouvent le moteur, pas le transport.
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
  const ctx = { reference, cohorts: indexCohorts(cohorts), discovery, territoireFocal: null }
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

  it('Condition Territoire (#1665) dans un filtre de figure : dans la liste = retenue, hors liste = exclue, identité inconnue = Inconnu', () => {
    const { liste } = ajouterCondition(LISTE_CONDITIONS_VIDE, {
      kind: 'territoire',
      territoires: [{ type: 'commune', territoire: '22001' }],
    })
    const { filtre, erreur } = resoudreFiltreDepuisListe('A', liste)
    expect(erreur).toBeNull()
    const { arbre } = resoudreFiltre(filtre)
    const gardee = analyserFiltrePourCible(arbre, communeA, 'nuage', ctx)
    expect(gardee.passants.map((t) => t.territoire)).toEqual(['22001'])
    expect(gardee.exclus).toBe(false)
    const communeB = reference.find((t) => t.territoire === '22002')!
    const exclue = analyserFiltrePourCible(arbre, communeB, 'nuage', ctx)
    expect(exclue.passants).toEqual([])
    expect(exclue.exclus).toBe(true)
    // Identité inconnue : Inconnu au moteur (jamais Non), exclu au sommet comme les autres kinds.
    const predicat = predicatsFiltre(arbre)[0]!
    const inconnu = { ...communeA, territoire: '' }
    expect(resoudrePredicatSurTerritoire(predicat, inconnu, ctx, indexDe(reference).parTypeId)).toBe('inconnu')
    expect(analyserFiltrePourCible(arbre, inconnu, 'nuage', ctx).exclus).toBe(true)
    // Aucun niveau mesuré (#1675 ronde 2) : même réponse en Règle et en filtre
    // pour un candidat plus grossier que la liste — EPCI X n'est pas la commune
    // 22001 : Non des deux côtés, jamais Oui par ancêtre ni par descendants.
    expect(resoudrePredicatSurTerritoire(predicat, epciX, ctx, indexDe(reference).parTypeId)).toBe('non')
    expect(evaluerCondition(
      { kind: 'territoire', territoires: [{ type: 'commune', territoire: '22001' }] },
      epciX,
      ctx,
      liste,
    )).toBe('non')
    const gros = analyserFiltrePourCible(arbre, epciX, 'nuage', ctx)
    expect(gros.passants).toEqual([])
    expect(gros.exclus).toBe(true)
  })

  it('prédicat commune sur ligne EPCI : membres = communes passantes de l’EPCI', () => {
    const analyse = analyserFiltrePourCible(pred(), epciX, 'nuage', ctx)
    expect(analyse.effet).toBe('membres')
    expect(analyse.niveauCandidats).toBe('commune')
    expect(analyse.candidats.map((t) => t.territoire)).toEqual(['22001', '22002'])
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['22002'])
  })

  it('prédicat EPCI sur lignes communes : jugé sur l’EPCI de la commune (ancêtre unique)', () => {
    const expr = pred({ source: { kind: 'cellule', cellule: population, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 30_000 } })
    const analyse = analyserFiltrePourCible(expr, communeA, 'nuage', ctx)
    // EPCI X = 35 000 ≥ 30 000 : la commune passe par son EPCI.
    expect(analyse.effet).toBe('inclusion')
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['22001'])
    expect(analyse.exclus).toBe(false)
    const communeC = reference.find((t) => t.territoire === '29001')!
    const analyseC = analyserFiltrePourCible(expr, communeC, 'nuage', ctx)
    // EPCI Y = 25 000 < 30 000 : exclue, jamais neutre quand l’ancêtre est résolu.
    expect(analyseC.passants).toEqual([])
    expect(analyseC.exclus).toBe(true)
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
    // Règle d'essai : NOT Inconnu = Inconnu ⇒ EXCLU au sommet (seul un Oui définitif
    // inclut). La distinction Non/Inconnu reste prouvée dans l'arbre (cas Kleene) ;
    // un territoire à valeur inconnue n'est jamais inclus par un NOT.
    expect(analyse.passants).toEqual([])
    expect(analyse.exclus).toBe(true)
  })

  it('recalcul filtré sans composantes : absent avec la raison honnête, jamais une moyenne devinée', () => {
    const analyse = analyserFiltrePourCible(pred(), bretagne, 'barres', ctx)
    const mesure = recalculerValeurSurPassants(autre, analyse, ctx)
    // autre_indicateur n’a pas de cohorte commune : incomputable, jamais un repli.
    expect(mesure.valeur).toBeNull()
    const ctx2 = { ...ctx, cohorts: indexCohorts([...cohorts, cohorte(autre, 'commune', [['22001', 10], ['22002', 20], ['29001', 60]])]) }
    const mesure2 = recalculerValeurSurPassants(autre, analyserFiltrePourCible(pred(), bretagne, 'barres', ctx2), ctx2)
    // Lignes sans composantes servies : absent (décision propriétaire), pas la moyenne 40.
    expect(mesure2.valeur).toBeNull()
    expect(mesure2.raison).toContain('non calculable pour un sous-ensemble filtré')
  })

  it('recalcul départemental sur une Cellule non publiée aux communes : raison de publication, jamais « non calculable »', () => {
    const departement29 = reference.find((t) => t.territoire === '29')!
    const cohorteIndisponible: AdmittedCohort = {
      ...cohorte(autre, 'commune', []),
      availability: { status: 'publication_unavailable', reason: 'publication_absent', family: 'scalar' },
      values: [],
    }
    const ctxDept = { ...ctx, cohorts: indexCohorts([...cohorts, cohorteIndisponible]) }
    const analyse = analyserFiltrePourCible(pred(), departement29, 'barres', ctxDept)
    expect(analyse.effet).toBe('membres')
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['29001'])
    const mesure = recalculerValeurSurPassants(autre, analyse, ctxDept)
    expect(mesure.valeur).toBeNull()
    expect(mesure.raison).toBe('Publication indisponible.')
  })

  it('compte de condition seule : au-moins et entre, bornes incluses, identique aux passants du moteur', () => {
    const communes = reference.filter((t) => t.type === 'commune')
    const auMoins = compterRetenusCondition(
      { source: { kind: 'cellule', cellule: population, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 25_000 } },
      communes, ctx)
    // 25 000 (borne incluse) et 30 000 passent ; 5 000 non.
    expect(auMoins).toEqual({ retenus: 2, total: 3 })
    const entre = compterRetenusCondition(
      { source: { kind: 'cellule', cellule: population, niveau: 'commune' }, condition: { kind: 'entre', minimum: 10_000, maximum: 30_000 } },
      communes, ctx)
    // Borne haute 30 000 incluse.
    expect(entre).toEqual({ retenus: 2, total: 3 })
    // Même résolution que la figure : les passants de l'analyse pour la Bretagne.
    const analyse = analyserFiltrePourCible(
      pred({ condition: { kind: 'au-moins', valeur: 25_000 } }), bretagne, 'barres', ctx)
    expect(analyse.passants.length).toBe(auMoins!.retenus)
  })

  it('compte de condition seule : niveau mesuré EPCI, condition de référence, libre', () => {
    const mesureEpci = compterRetenusCondition(
      { source: { kind: 'cellule', cellule: population, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 30_000 } },
      reference.filter((t) => t.type === 'epci'), ctx)
    expect(mesureEpci).toEqual({ retenus: 1, total: 2 })
    const densite = compterRetenusCondition(
      { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['7'] } },
      reference.filter((t) => t.type === 'commune'), ctx)
    expect(densite).toEqual({ retenus: 2, total: 3 })
    expect(compterRetenusCondition(
      { source: { kind: 'cellule', cellule: population, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 0 }, libre: true },
      reference.filter((t) => t.type === 'commune'), ctx)).toBeNull()
  })

  it('condition « dans » vide : neutre inerte, jamais toujours-non, hors verbalisation', () => {
    const vide: FiltrePredicat = {
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
      condition: { kind: 'dans', valeurs: [] },
    }
    const seule = analyserFiltrePourCible(vide, bretagne, 'barres', ctx)
    expect(seule.effet).toBe('aucun')
    expect(seule.exclus).toBe(false)
    const mixte = analyserFiltrePourCible(groupe('et', [vide, pred()]), bretagne, 'barres', ctx)
    expect(mixte.passants.map((t) => t.territoire)).toEqual(['22002', '29001'])
    const texte = verbaliserFiltre(specDe({ A: entreeDe(vide), B: entreeDe(pred()) }, 'A ET B'), ctx) ?? ''
    expect(texte).toContain('Population')
    expect(texte).not.toContain('Classe de densité')
    expect(compterRetenusCondition(entreeDe(vide), reference.filter((t) => t.type === 'commune'), ctx)).toBeNull()
  })

  it('recalcul filtré d\u2019un comptage (population) sans composantes : absent, jamais une population moyenne', () => {
    const analyse = analyserFiltrePourCible(pred(), bretagne, 'barres', ctx)
    const mesure = recalculerValeurSurPassants(population, analyse, ctx)
    expect(mesure.valeur).toBeNull()
    expect(mesure.raison).toContain('non calculable pour un sous-ensemble filtré')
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

  it('recalcul filtré : passant supprimé sans composantes écarté par la loi, valeur sur les éligibles mesurés', () => {
    const cell = { resource: 'taux', coordinates: {} }
    const lignes = cohorte(cell, 'commune', [['22001', 0.1], ['22002', 0.2], ['29001', null]], (id) =>
      id === '22002' ? { numerateur: 10, denominateur: 50 } : { numerateur: 1, denominateur: 10 })
    // 29001 : supprimée, SANS composantes — inéligible, elle ne voide pas l'agrégat (S5).
    const supprimee: AdmittedCohort = {
      ...lignes,
      values: lignes.values.map((v) => {
        if (v.territory !== '29001') return v
        const { numerateur: _n, denominateur: _d, ...reste } = v
        return { ...reste, status: 'suppressed' as const }
      }),
    }
    const ctxS = { ...ctx, cohorts: indexCohorts([...cohorts, supprimee]) }
    const mesure = recalculerValeurSurPassants(
      cell,
      analyserFiltrePourCible(pred({ condition: { kind: 'au-moins', valeur: 10_000 } }), bretagne, 'barres', ctxS),
      ctxS,
    )
    // Passantes : 22002 (mesurée, 10/50) et 29001 (supprimée) → poolée des éligibles = 0,2.
    expect(mesure.valeur).toBeCloseTo(0.2)
    expect(mesure.eligibles).toBe(1)
  })
})

describe('filtre — verbalisation du sous-titre auto', () => {
  const ctx = { reference, discovery , territoireFocal: null }
  const rural: FiltrePredicat = {
    kind: 'predicat',
    source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
    condition: { kind: 'dans', valeurs: ['7'] },
  }
  const pop: FiltrePredicat = pred()
  const littoral: FiltrePredicat = {
    kind: 'predicat',
    source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' },
    condition: { kind: 'dans', valeurs: ['C'] },
  }
  const avec = (conditions: Record<string, FiltrePredicat>, expression: string) =>
    specDe(Object.fromEntries(Object.entries(conditions).map(([lettre, p]) => [lettre, entreeDe(p)])), expression)

  it('AND simple : « et » entre les deux prédicats, libellés jamais codes', () => {
    const texte = verbaliserFiltre(avec({ A: rural, B: pop }, 'A ET B'), ctx)
    expect(texte).toContain('Classe de densité')
    expect(texte).toContain('Rural dispersé')
    expect(texte).toContain('population')
    expect(texte).toContain('≥')
    expect(texte).toMatch(/20\s000/)
    expect(texte).toContain(' et ')
    expect(texte).not.toContain('7')
  })

  it('groupe OU imbriqué dans un ET : parenthèses autour du groupe interne', () => {
    const texte = verbaliserFiltre(avec({ A: pop, B: littoral, C: rural }, '(A OU B) ET C'), ctx)
    expect(texte).toContain(' ou ')
    expect(texte).toMatch(/\(.+ ou .+\)/)
  })

  it('NOT : préfixe « hors » sur le prédicat et sur le groupe nié', () => {
    expect(verbaliserFiltre(avec({ A: rural }, 'NON A'), ctx)).toMatch(/^Hors /)
    const texte = verbaliserFiltre(avec({ A: pop, B: littoral, C: rural }, 'NON (A OU B) ET C'), ctx)
    expect(texte).toContain('Hors (')
  })

  it('littoral seul : la catégorie sans répéter le nom de l’attribut ; casse des fragments', () => {
    expect(verbaliserFiltre(avec({ A: littoral }, 'A'), ctx)).toBe('Littorale')
    const texte = verbaliserFiltre(avec({ A: pop, B: rural }, 'A ET B'), ctx)
    expect(texte).toContain(' et classe de densité')
    expect(texte).not.toContain('Littoral :')
  })

  it('entre : « entre … et … » ; filtre absent ou vide : null', () => {
    const entre = pred({ condition: { kind: 'entre', minimum: 1_000, maximum: 5_000 } })
    expect(verbaliserFiltre(enSpec(entre), ctx)).toContain('entre')
    expect(verbaliserFiltre(null, ctx)).toBeNull()
    expect(verbaliserFiltre({ conditions: {}, expression: '', auto: true }, ctx)).toBeNull()
  })

  it('aucun compte dans la verbalisation', () => {
    const texte = verbaliserFiltre(avec({ A: rural, B: pop }, 'A ET B'), ctx) ?? ''
    expect(texte).not.toMatch(/\d+ communes/)
    expect(texte).not.toMatch(/retenu/)
  })
})

describe('filtre — prédicats relatifs au territoire (#1463)', () => {
  const communeA = reference.find((t) => t.territoire === '22001')!
  const communeC = reference.find((t) => t.territoire === '29001')!
  const bretagne = reference.find((t) => t.territoire === '53')!
  const ctxFocal = { reference, cohorts: indexCohorts([]), discovery, territoireFocal: communeA }
  const ctxSansFocal = { reference, cohorts: indexCohorts([]), discovery, territoireFocal: null }
  const relatif = (attribut: string, valeurs: string[]): FiltreExpression => ({
    kind: 'predicat',
    source: { kind: 'reference', attribut, niveau: 'commune' },
    condition: { kind: 'dans', valeurs },
  })

  it('relatif seul : même EPCI que le territoire focal (22001) — inclusion et membres', () => {
    const expr = relatif('epci', ['@territoire'])
    expect(analyserFiltrePourCible(expr, communeA, 'nuage', ctxFocal).passants.map((t) => t.territoire)).toEqual(['22001'])
    const hors = analyserFiltrePourCible(expr, communeC, 'nuage', ctxFocal)
    expect(hors.passants).toEqual([])
    expect(hors.exclus).toBe(true)
    // Cible région aux Barres : les membres retenus sont les communes de l'EPCI du focal.
    const membres = analyserFiltrePourCible(expr, bretagne, 'barres', ctxFocal)
    expect(membres.effet).toBe('membres')
    expect(membres.passants.map((t) => t.territoire)).toEqual(['22001', '22002'])
  })

  it('relatif ∪ fixe : une catégorie fixe hors EPCI du focal passe aussi', () => {
    const expr = relatif('epci', ['@territoire', '200000002'])
    const membres = analyserFiltrePourCible(expr, bretagne, 'barres', ctxFocal)
    expect(membres.passants.map((t) => t.territoire)).toEqual(['22001', '22002', '29001'])
  })

  it('focal absent à l’évaluation : relatif seul = Inconnu (exclu au sommet), fixe qui matche sauve', () => {
    const seul = analyserFiltrePourCible(relatif('epci', ['@territoire']), communeA, 'nuage', ctxSansFocal)
    expect(seul.passants).toEqual([])
    expect(seul.exclus).toBe(true)
    // Densité 7 fixe + relatif sans focal : 22001 (densité 7) passe par le fixe.
    const sauve = relatif('classe-densite', ['@territoire', '7'])
    expect(analyserFiltrePourCible(sauve, communeA, 'nuage', ctxSansFocal).passants.map((t) => t.territoire)).toEqual(['22001'])
    const communeB = reference.find((t) => t.territoire === '22002')!
    expect(analyserFiltrePourCible(sauve, communeB, 'nuage', ctxSansFocal).passants).toEqual([])
  })

  it('focal sans catégorie résolue (commune sans EPCI) : relatif = Inconnu', () => {
    const sansEpci = { ...communeC, epci: null } as Territoire
    const ctx = { ...ctxSansFocal, territoireFocal: sansEpci }
    const analyse = analyserFiltrePourCible(relatif('epci', ['@territoire']), communeA, 'nuage', ctx)
    expect(analyse.passants).toEqual([])
    expect(analyse.exclus).toBe(true)
  })

  it('compte de condition seule : les relatifs comptent comme les catégories', () => {
    const communes = reference.filter((t) => t.type === 'commune')
    expect(compterRetenusCondition(
      { source: { kind: 'reference', attribut: 'epci', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['@territoire'] } },
      communes, ctxFocal)).toEqual({ retenus: 2, total: 3 })
    expect(compterRetenusCondition(
      { source: { kind: 'reference', attribut: 'epci', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['@territoire'] } },
      communes, ctxSansFocal)).toEqual({ retenus: 0, total: 3 })
  })

  it('verbalisation : le libellé relatif en toutes lettres, jamais le sentinelle ni un code', () => {
    const ctx = { reference, discovery , territoireFocal: null }
    const epci = enSpec(relatif('epci', ['@territoire']) as FiltrePredicat)
    expect(verbaliserFiltre(epci, ctx)).toBe('Même EPCI que le territoire')
    expect(verbaliserFiltre(enSpec(relatif('classe-densite', ['@territoire']) as FiltrePredicat), ctx))
      .toBe('Même classe de densité que le territoire')
    expect(verbaliserFiltre(enSpec(relatif('departement', ['@territoire']) as FiltrePredicat), ctx))
      .toBe('Même département que le territoire')
    expect(verbaliserFiltre(enSpec(relatif('littoral', ['@territoire']) as FiltrePredicat), ctx))
      .toBe('Littoral comme le territoire')
    // Relatif + fixe : les deux libellés, le sentinelle jamais affiché.
    const mixte = verbaliserFiltre(enSpec(relatif('classe-densite', ['@territoire', '7']) as FiltrePredicat), ctx) ?? ''
    expect(mixte).toContain('même classe de densité que le territoire')
    expect(mixte).toContain('Rural dispersé')
    expect(mixte).not.toContain('@territoire')
  })

  it('validateur de la liste : sentinelle relatif accepté en attribut, sentinelles inconnus refusés par nom (#1654)', () => {
    const listeAvec = (valeurs: string[]) => ({
      entrees: { A: { condition: { kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs } } },
      allouees: 1,
    })
    // Sentinelle seul ou mêlé au fixe : stocké valide (aller-retour du stockage).
    expect(listeConditionsInvalidePath(listeAvec(['@territoire']), 'conditions')).toBeNull()
    expect(listeConditionsInvalidePath(listeAvec(['@territoire', '200000001']), 'conditions')).toBeNull()
    // Sentinelle inconnu : refusé par nom.
    const refuseInconnu = listeConditionsInvalidePath(listeAvec(['@departement-outre']), 'conditions') ?? ''
    expect(refuseInconnu).toContain('@departement-outre')
    // Une Valeur (Cellule) ne porte pas de « dans » : le sentinelle n'y a pas de sens, refusé.
    const refuseCellule = listeConditionsInvalidePath({
      entrees: { A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'dans', valeurs: ['@territoire'] } } } },
      allouees: 1,
    }, 'conditions')
    expect(refuseCellule).not.toBeNull()
  })
})

/* -------------------------------------------------------------- Nuage */

const indX = { resource: 'ind_x', coordinates: {} }
const indY = { resource: 'ind_y', coordinates: {} }
const popCellule = { resource: 'population', coordinates: {} }

const discoveryNuage = [
  { resource_id: 'ind_x', label: 'Indicateur X', unit: '', sources: [], allowed_levels: ['commune', 'epci'] },
  { resource_id: 'ind_y', label: 'Indicateur Y', unit: '', sources: [], allowed_levels: ['commune', 'epci'] },
  { resource_id: 'population', label: 'Population', unit: 'hab.', sources: [], allowed_levels: ['commune', 'epci'] },
] as any

const cohortsNuage: AdmittedCohort[] = [
  // Composantes servies (décision propriétaire) : numérateur = valeur, dénominateur 1 —
  // la moyenne poolée d'un seul passant redonne sa valeur, celle des passants leur moyenne pondérée.
  cohorte(indX, 'commune', [['22001', 10], ['22002', 20], ['29001', 30]], (id) => ({
    numerateur: id === '22001' ? 10 : id === '22002' ? 20 : 30, denominateur: 1,
  })),
  cohorte(indY, 'commune', [['22001', 1], ['22002', 2], ['29001', 3]], (id) => ({
    numerateur: id === '22001' ? 1 : id === '22002' ? 2 : 3, denominateur: 1,
  })),
  cohorte(popCellule, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
  cohorte(indX, 'epci', [['200000001', 999], ['200000002', 888]]),
  cohorte(indY, 'epci', [['200000001', 99], ['200000002', 88]]),
  cohorte(popCellule, 'epci', [['200000001', 35_000], ['200000002', 25_000]]),
]

const specNuage: CahierFigureSpecResolu = {
  prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
  encodings: { x: indX, y: indY },
  display: { },
  texts: {},
}
const composerNuage = (spec: CahierFigureSpecResolu, extra: { focal?: string | null } = {}) =>
  composeFigure({
    spec, reference, cohorts: cohortsNuage, discovery: discoveryNuage,
    focusTerritoryId: extra.focal ?? null,
  })
const ruralSeulement = enSpec({
  kind: 'predicat',
  source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
  condition: { kind: 'dans', valeurs: ['7'] },
})
const pop20000 = enSpec(pred()) // population ≥ 20 000, commune

describe('filtre Nuage — inclusion des lignes', () => {
  it('rural seulement, sans densité en encodage : exclues cachées, jamais non tracées', () => {
    const model = composerNuage({ ...specNuage, filtre: ruralSeulement })
    expect(model.points.map((p) => p.key).sort()).toEqual(['22001', '29001'])
    expect(model.nonTracees.count).toBe(0)
    expect(model.filterInfo).toMatchObject({ retenues: 2, total: 3 })
  })

  it('relatif « même EPCI » : seuls les points de l’EPCI du territoire du Cahier sont dessinés (#1463)', () => {
    const memeEpci = enSpec({
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'epci', niveau: 'commune' },
      condition: { kind: 'dans', valeurs: ['@territoire'] },
    })
    const focale = reference.find((t) => t.territoire === '22001')!
    const model = composeFigure({
      spec: { ...specNuage, filtre: memeEpci }, reference, cohorts: cohortsNuage,
      discovery: discoveryNuage, cahierTerritory: focale,
    })
    expect(model.points.map((p) => p.key).sort()).toEqual(['22001', '22002'])
    expect(model.filterInfo).toMatchObject({ retenues: 2, total: 3 })
    expect(model.subtitle).toContain('Même EPCI que le territoire')
    expect(texteAppercuFiltre(model)).toContain('2 communes retenues sur 3')
    // Sans territoire de Cahier (lecteur ouvert) : le relatif est Inconnu partout — rien n’est dessiné.
    const ouvert = composeFigure({
      spec: { ...specNuage, filtre: memeEpci }, reference, cohorts: cohortsNuage,
      discovery: discoveryNuage, cahierTerritory: null,
    })
    expect(ouvert.points).toEqual([])
  })

  it('communes > 20 000 via une Cellule non tracée (ni X, ni Y, ni Couleur)', () => {
    const model = composerNuage({ ...specNuage, filtre: pop20000 })
    expect(model.points.map((p) => p.key).sort()).toEqual(['22002', '29001'])
    expect(model.nonTracees.count).toBe(0)
    expect(model.points.map((p) => [p.x, p.y])).toEqual([[20, 2], [30, 3]])
  })

  it('compte retenu = points réellement dessinés (Y manquant sur une commune retenue)', () => {
    const sansY = cohortsNuage.map((c) => c.cell.resource === 'ind_y' && c.level === 'commune'
      ? cohorte(indY, 'commune', [['22001', 1], ['22002', 2], ['29001', null]], (id) => ({
        numerateur: id === '22001' ? 1 : id === '22002' ? 2 : 3, denominateur: 1,
      }))
      : c)
    const model = composeFigure({ spec: { ...specNuage, filtre: ruralSeulement }, reference, cohorts: sansY, discovery: discoveryNuage })
    expect(model.points.map((p) => p.key)).toEqual(['22001'])
    expect(model.filterInfo?.retenues).toBe(model.points.length)
    expect(model.nonTracees.rows.map((r) => r.territory.id)).toEqual(['29001'])
  })

  it('compte retenu = points dessinés avec un focal non tracé (focal non compté, non surligné)', () => {
    const sansY = cohortsNuage.map((c) => c.cell.resource === 'ind_y' && c.level === 'commune'
      ? cohorte(indY, 'commune', [['22001', 1], ['22002', 2], ['29001', null]], (id) => ({
        numerateur: id === '22001' ? 1 : id === '22002' ? 2 : 3, denominateur: 1,
      }))
      : c)
    const model = composeFigure({
      spec: { ...specNuage, filtre: ruralSeulement }, reference, cohorts: sansY, discovery: discoveryNuage,
      focusTerritoryId: '29001',
    })
    expect(model.points.map((p) => p.key)).toEqual(['22001'])
    expect(model.points.some((p) => p.isFocal)).toBe(false)
    expect(model.filterInfo?.retenues).toBe(model.points.length)
  })

  it('sans filtre : comportement inchangé, aucun sous-titre généré', () => {
    const model = composerNuage(specNuage)
    expect(model.points).toHaveLength(3)
    expect(model.subtitle).toBeNull()
    expect(model.subtitleVisible).toBe(false)
    expect(model.filterInfo?.verbalisation ?? null).toBeNull()
  })

  it('sous-titre auto : la verbalisation est disponible dans le modèle, aucun drapeau (#1607)', () => {
    const avec = composerNuage({ ...specNuage, filtre: ruralSeulement })
    expect(avec.subtitle).toContain('Rural dispersé')
    expect(avec.subtitleVisible).toBe(true)
    expect(specNuage.display).toEqual({})
  })

  it('sous-titre écrit : il gagne sur la verbalisation, et la présence du nœud décide', () => {
    const ecrit = composerNuage({
      ...specNuage, filtre: ruralSeulement, texts: { subtitle: 'Mon sous-titre maison' },
    })
    expect(ecrit.subtitle).toBe('Mon sous-titre maison')
    expect(ecrit.subtitleVisible).toBe(true)
    const sansFiltre = composerNuage({ ...specNuage, texts: { subtitle: 'Mon sous-titre maison' } })
    expect(sansFiltre.subtitle).toBe('Mon sous-titre maison')
    expect(sansFiltre.subtitleVisible).toBe(true)
  })

  it('filtre retiré : la ligne générée disparaît', () => {
    const avec = composerNuage({ ...specNuage, filtre: ruralSeulement })
    const sans = composerNuage({ ...specNuage, filtre: undefined })
    expect(avec.subtitle).toBeTruthy()
    expect(sans.subtitle).toBeNull()
    expect(sans.subtitleVisible).toBe(false)
  })

  it('un filtre gagné n’écrit aucun drapeau : seul le nœud de sous-titre présent reçoit le texte (#1607)', () => {
    const avecFiltre: CahierFigureSpecResolu = { ...specNuage, filtre: ruralSeulement }
    expect(avecFiltre.display).toEqual({})
    const model = composerNuage(avecFiltre)
    expect(model.subtitle).toContain('Rural dispersé')
  })
})

describe('filtre Nuage — cohorte entière et point focal (#1465)', () => {
  it('cohorte ∩ filtre : le focal passant reste en évidence, les autres passants sont dessinés', () => {
    const model = composerNuage({ ...specNuage, filtre: ruralSeulement }, { focal: '22001' })
    expect(model.points.map((p) => p.key).sort()).toEqual(['22001', '29001'])
    expect(model.points.find((p) => p.isFocal)?.key).toBe('22001')
    expect(model.filterInfo).toMatchObject({ retenues: 2, total: 3 })
  })

  it('focal échouant le filtre : absent, aucun point focal, jamais non tracé', () => {
    const model = composerNuage({ ...specNuage, filtre: pop20000 }, { focal: '22001' })
    expect(model.points.map((p) => p.key).sort()).toEqual(['22002', '29001'])
    expect(model.points.some((p) => p.isFocal)).toBe(false)
    expect(model.nonTracees.rows.map((r) => r.territory.id)).not.toContain('22001')
  })
})

describe('filtre Nuage — membres et EPCI entiers', () => {
  const specEpci: CahierFigureSpecResolu = { ...specNuage, rows: { kind: 'level', level: 'epci' } }

  it('points EPCI recalculés sur les communes passantes seulement', () => {
    const model = composerNuage({ ...specEpci, filtre: pop20000 })
    const parCle = new Map(model.points.map((p) => [p.key, p]))
    // EPCI X : seule 22002 passe (> 20 000) → valeurs de 22002, jamais les publiées 999/99.
    expect(parCle.get('200000001')).toMatchObject({ x: 20, y: 2 })
    // EPCI Y : 29001 passe → ses valeurs.
    expect(parCle.get('200000002')).toMatchObject({ x: 30, y: 3 })
    expect(model.nonTracees.count).toBe(0)
  })

  it('EPCI entiers inclus/exclus par un prédicat au niveau EPCI', () => {
    const epciPop = enSpec(pred({ source: { kind: 'cellule', cellule: popCellule, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 30_000 } }))
    const model = composerNuage({ ...specEpci, filtre: epciPop })
    expect(model.points.map((p) => p.key)).toEqual(['200000001'])
    // Niveau propre : valeur publiée intacte, aucun recalcul.
    expect(model.points[0]).toMatchObject({ x: 999, y: 99 })
    expect(model.nonTracees.count).toBe(0)
  })

  it('prédicat EPCI sur lignes communes : seules les communes d’EPCI passants sont gardées', () => {
    const epciPop = enSpec(pred({ source: { kind: 'cellule', cellule: popCellule, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 30_000 } }))
    const model = composerNuage({ ...specNuage, filtre: epciPop })
    // EPCI X (35 000) passe, EPCI Y (25 000) non : 29001 est hors population.
    expect(model.points.map((p) => p.key).sort()).toEqual(['22001', '22002'])
    expect(model.nonTracees.count).toBe(0)
    expect(model.filterInfo?.retenues).toBe(model.points.length)
  })

  it('libellé d\u2019aperçu Barres : niveau pluriel et accord, jamais « membres passants »', () => {
    expect(figureFiltreRetenusLabel(737, 1202, 'commune')).toBe('737 communes retenues sur 1\u202f202')
    expect(figureFiltreRetenusLabel(1, 61, 'epci')).toBe('1 EPCI retenu sur 61')
    expect(figureFiltreRetenusLabel(3, 4, 'departement')).toBe('3 départements retenus sur 4')
    expect(figureFiltreRetenusLabel(1, 1, 'region')).toBe('1 région retenue sur 1')
  })

  it('verbalisation : libellé irrésolu ⇒ générique honnête, jamais un code', () => {
    const ctxV = { discovery: discoveryNuage, reference , territoireFocal: null }
    const inconnu = enSpec(pred({ source: { kind: 'cellule', cellule: { resource: 'ressource-inconnue-xyz', coordinates: {} }, niveau: 'commune' } }))
    const texteInconnu = verbaliserFiltre(inconnu, ctxV) ?? ''
    expect(texteInconnu).toContain('Variable indisponible')
    expect(texteInconnu).not.toContain('ressource-inconnue-xyz')

    const attributBidon = enSpec({
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'attribut-bidon', niveau: 'commune' },
      condition: { kind: 'dans', valeurs: ['quelque-chose'] },
    })
    const texteAttribut = verbaliserFiltre(attributBidon, ctxV) ?? ''
    expect(texteAttribut).toContain('variable indisponible')
    expect(texteAttribut).not.toContain('attribut-bidon')

    const categorieBidon = enSpec({
      kind: 'predicat',
      source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' },
      condition: { kind: 'dans', valeurs: ['code-bidon-9'] },
    })
    const texteCategorie = verbaliserFiltre(categorieBidon, ctxV) ?? ''
    expect(texteCategorie).toContain('variable indisponible')
    expect(texteCategorie).not.toContain('code-bidon-9')
  })

  it('membres incomputables : ligne non tracée avec la raison du filtre, jamais la valeur publiée', () => {
    const sansMembres = cohortsNuage.filter((c) => !(c.cell.resource === 'ind_x' && c.level === 'commune'))
    const model = composeFigure({
      spec: { ...specEpci, filtre: pop20000 }, reference, cohorts: sansMembres, discovery: discoveryNuage,
    })
    expect(model.points).toEqual([])
    expect(model.nonTracees.count).toBe(2)
    expect(model.nonTracees.rows.some((r) => r.reasons.some((raison) => raison.includes('non acquise')))).toBe(true)
  })

  it('repère variable : focal exclu par le filtre ⇒ aucun repère dessiné', () => {
    const spec: CahierFigureSpecResolu = {
      ...specNuage, filtre: pop20000,
      reperes: { y: { cellule: indX } },
    }
    const model = composeFigure({
      spec, reference, cohorts: cohortsNuage, discovery: discoveryNuage, cahierTerritory: communeARef,
    })
    expect(model.reperes).toBeUndefined()
  })

  it('repère variable : effet membres sur le focal ⇒ recalcul filtré, jamais la publiée', () => {
    const specEpciRepere: CahierFigureSpecResolu = {
      ...specNuage, rows: { kind: 'level', level: 'epci' }, filtre: pop20000,
      reperes: { y: { cellule: indX } },
    }
    const epciXRef = reference.find((t) => t.territoire === '200000001')!
    const model = composeFigure({
      spec: specEpciRepere, reference, cohorts: cohortsNuage, discovery: discoveryNuage, cahierTerritory: epciXRef,
    })
    // Passantes d'EPCI X : 22002 seule (30 000 hab.) → composantes 20/1 = 20, jamais 999 (publiée EPCI).
    expect(model.reperes?.y).toEqual({ value: 20, axis: 'y' })
  })

  it('repère variable : effet membres incomputable ⇒ aucun repère, jamais la publiée', () => {
    const specEpciRepere: CahierFigureSpecResolu = {
      ...specNuage, rows: { kind: 'level', level: 'epci' }, filtre: pop20000,
      reperes: { y: { cellule: indX } },
    }
    const epciXRef = reference.find((t) => t.territoire === '200000001')!
    const sansComposantes = cohortsNuage.map((c) => c.cell.resource === 'ind_x' && c.level === 'commune'
      ? cohorte(indX, 'commune', [['22001', 10], ['22002', 20], ['29001', 30]])
      : c)
    const model = composeFigure({
      spec: specEpciRepere, reference, cohorts: sansComposantes, discovery: discoveryNuage, cahierTerritory: epciXRef,
    })
    expect(model.reperes).toBeUndefined()
  })

  it('repère variable : expression invalide ⇒ aucun repère', () => {
    const spec: CahierFigureSpecResolu = {
      ...specNuage,
      filtre: { conditions: pop20000.conditions, expression: 'Z', auto: false },
      reperes: { y: { cellule: indX } },
    }
    const model = composeFigure({
      spec, reference, cohorts: cohortsNuage, discovery: discoveryNuage, cahierTerritory: communeARef,
    })
    expect(model.reperes).toBeUndefined()
  })

  it('repère variable : focal passant à son niveau propre ⇒ valeur publiée intacte', () => {
    const communeBRef = reference.find((t) => t.territoire === '22002')!
    const spec: CahierFigureSpecResolu = {
      ...specNuage, filtre: pop20000,
      reperes: { y: { cellule: indX } },
    }
    const model = composeFigure({
      spec, reference, cohorts: cohortsNuage, discovery: discoveryNuage, cahierTerritory: communeBRef,
    })
    expect(model.reperes?.y).toEqual({ value: 20, axis: 'y' })
  })
})

/* -------------------------------------------------------------- Barres */

const voiture = { resource: 'acces_voiture', coordinates: { mode: 'voiture' } }
const discoveryBarres = [
  ...discoveryNuage,
  {
    resource_id: 'acces_voiture', label: 'Accès en voiture', unit: '%',
    cellule: { coordinates: [{ name: 'mode', values: [{ value: 'voiture', label: 'Voiture', unit: '%' }] }], default_point: { mode: 'voiture' } },
  },
] as any

const cohortsBarres: AdmittedCohort[] = [
  cohorte(voiture, 'commune', [['22001', 10], ['22002', 20], ['29001', 60]]),
  cohorte(voiture, 'region', [['53', 99]]),
  cohorte(popCellule, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
]
// Même lecture, composantes servies sur les lignes communales (décision propriétaire :
// poolée des passantes (10+30)/(50+50) = 0,4 → 40 % affiché) ; l'échelle de l'unité est celle de la loi.
const cohortsBarresPonderees: AdmittedCohort[] = [
  {
    ...cohorte(voiture, 'commune', [['22001', 10], ['22002', 20], ['29001', 60]], (id) =>
      id === '22002' ? { numerateur: 10, denominateur: 50 } : id === '29001' ? { numerateur: 30, denominateur: 50 } : { numerateur: 1, denominateur: 10 }),
    echelle: 100,
  },
  cohorte(voiture, 'region', [['53', 99]]),
  cohorte(popCellule, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
]

type BarreSpec = CahierFigureSpecResolu['bars']
function specBarres(filtre?: ReturnType<typeof enSpec>, barsList?: NonNullable<BarreSpec>['bars']): CahierFigureSpecResolu {
  return {
    prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'region' },
    encodings: {}, display: { },
    texts: {}, ...(filtre ? { filtre } : {}),
    bars: {
      bars: barsList ?? [
        { barres: [{ segments: [{ cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' } }] }] },
        { barres: [{ segments: [{ cell: voiture, territory: { kind: 'cahier' } }] }] },
      ],
      orientation: 'colonnes', sort: 'manuel', percentScale: false,
      nameSource: 'territoire',
    },
  }
}
const communeARef = reference.find((t) => t.territoire === '22001')!
const composerBarres = (spec: CahierFigureSpecResolu, cohorts = cohortsBarres) =>
  composeFigure({ spec, reference, cohorts, discovery: discoveryBarres, cahierTerritory: communeARef })
const pop10000 = enSpec(pred({ condition: { kind: 'au-moins', valeur: 10_000 } }))

describe('filtre Barres — membres seulement, jamais la liste', () => {
  it('Bretagne recalculée (poolée, composantes servies) sur les communes > 10 000 : 40, jamais la publiée 99', () => {
    const model = composerBarres(specBarres(pop10000), cohortsBarresPonderees)
    const [bretagne, commune] = model.bars!.bars
    expect(model.bars!.bars.map((b) => b.territory?.id)).toEqual(['53', '22001'])
    expect(bretagne!.total).toBe(40) // poolée des passantes (10+30)/(50+50) = 0,4 → 40 %
    expect(bretagne!.segments[0]).toMatchObject({ value: 40, passingMembers: 2, memberTotal: 3, memberLevel: 'commune' })
    // Segment au niveau propre du prédicat : valeur publiée intacte.
    expect(commune!.total).toBe(10)
    expect(commune!.segments[0]!.passingMembers).toBeUndefined()
    expect(model.filterInfo).toMatchObject({ retenues: 2, total: 3 })
  })

  it('compte Barres = membres réellement utilisés par la poolée (passant sans valeur exclu)', () => {
    const partiellementManquant: AdmittedCohort[] = [
      {
        ...cohorte(voiture, 'commune', [['22001', 10], ['22002', 20], ['29001', null]], (id) =>
          id === '22002' ? { numerateur: 10, denominateur: 50 } : id === '29001' ? { numerateur: 30, denominateur: 50 } : { numerateur: 1, denominateur: 10 }),
        echelle: 100,
      },
      cohorte(voiture, 'region', [['53', 99]]),
      cohorte(popCellule, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
    ]
    const model = composerBarres(specBarres(pop10000), partiellementManquant)
    const bretagne = model.bars!.bars[0]!
    // 29001 passe le filtre mais sa valeur est absente : seule 22002 entre dans la poolée (10/50 → 20 %).
    expect(bretagne.total).toBe(20)
    expect(bretagne.segments[0]).toMatchObject({ passingMembers: 1, memberTotal: 3, membresRetenus: 2, membresTotal: 3 })
    // L'aperçu dit les retenues (2), pas les éligibles à la poolée (1).
    expect(texteAppercuFiltre(model)).toContain('2 communes retenues sur 3')
  })

  it('Bretagne filtrée sans composantes servies : segment absent, jamais une moyenne devinée', () => {
    const model = composerBarres(specBarres(pop10000))
    const [bretagne, commune] = model.bars!.bars
    expect(model.bars!.bars.map((b) => b.territory?.id)).toEqual(['53', '22001'])
    expect(bretagne!.missing).toBe(true)
    expect(bretagne!.total).toBeNull()
    expect(bretagne!.segments[0]!.value).toBeNull()
    expect(bretagne!.segments[0]).toMatchObject({ membresRetenus: 2, membresTotal: 3, passingMembers: 0 })
    expect(bretagne!.segments[0]!.reason).toContain('non calculable pour un sous-ensemble filtré')
    expect(model.legend.entries.find((e) => e.key === bretagne!.segments[0]!.key)?.label).toContain('(non disponible)')
    // Le segment au niveau propre reste publié, intact.
    expect(commune!.total).toBe(10)
  })

  it('segment départemental filtré aux communes, Cellule publiée sans composantes : absent, compte retenu juste', () => {
    const cohortsDept: AdmittedCohort[] = [
      cohorte(voiture, 'commune', [['22001', 10], ['22002', 20], ['29001', 60]]),
      cohorte(voiture, 'departement', [['29', 55]]),
      cohorte(popCellule, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
    ]
    const model = composerBarres(specBarres(pop10000, [
      { barres: [{ segments: [{ cell: voiture, territory: { kind: 'fixed', type: 'departement', id: '29' } }] }] },
    ]), cohortsDept)
    const segment = model.bars!.bars[0]!.segments[0]!
    expect(model.bars!.bars[0]!.missing).toBe(true)
    expect(segment.value).toBeNull()
    expect(segment.reason).toContain('non calculable pour un sous-ensemble filtré')
    expect(segment).toMatchObject({ membresRetenus: 1, membresTotal: 1, passingMembers: 0 })
    const apercu = texteAppercuFiltre(model)!
    expect(apercu).toContain('1 commune retenue sur 1')
    expect(apercu).toContain('\nValeur non calculable : les composantes nécessaires ne sont pas publiées.')
  })

  it('segment départemental filtré aux communes, Cellule non publiée aux communes : raison de publication honnête, compte juste', () => {
    const indisponible: AdmittedCohort = {
      key: `${cellKey(voiture)}|commune`, cell: voiture, level: 'commune',
      availability: { status: 'publication_unavailable', reason: 'publication_absent', family: 'scalar' },
      values: [],
    }
    const cohortsDept: AdmittedCohort[] = [
      indisponible,
      cohorte(voiture, 'departement', [['29', 55]]),
      cohorte(popCellule, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
    ]
    const model = composerBarres(specBarres(pop10000, [
      { barres: [{ segments: [{ cell: voiture, territory: { kind: 'fixed', type: 'departement', id: '29' } }] }] },
    ]), cohortsDept)
    const segment = model.bars!.bars[0]!.segments[0]!
    expect(model.bars!.bars[0]!.missing).toBe(true)
    expect(segment.value).toBeNull()
    expect(segment.reason).toBe('Publication indisponible.')
    expect(segment).toMatchObject({ membresRetenus: 1, membresTotal: 1, passingMembers: 0 })
    const apercu = texteAppercuFiltre(model)!
    expect(apercu).toContain('1 commune retenue sur 1')
    expect(apercu).toContain('\nValeur non calculable : les composantes nécessaires ne sont pas publiées.')
  })

  it('prédicat au niveau propre : la barre reste, même quand le territoire échoue au filtre', () => {
    const model = composerBarres(specBarres(pop10000, [
      { barres: [{ segments: [{ cell: voiture, territory: { kind: 'cahier' } }] }] },
    ]))
    expect(model.bars!.bars).toHaveLength(1)
    expect(model.bars!.bars[0]!.total).toBe(10) // 22001 fait 5 000 hab. : aucune exclusion en Barres
    expect(model.bars!.bars[0]!.missing).toBe(false)
  })

  it('segment filtré incomputable : absent honnête, jamais la valeur non filtrée', () => {
    const sansMembres = cohortsBarres.filter((c) => !(c.cell.resource === 'acces_voiture' && c.level === 'commune'))
    const model = composerBarres(specBarres(pop10000, [
      { barres: [{ segments: [{ cell: voiture, territory: { kind: 'fixed', type: 'region', id: '53' } }] }] },
    ]), sansMembres)
    const barre = model.bars!.bars[0]!
    expect(barre.missing).toBe(true)
    expect(barre.total).toBeNull()
    expect(barre.segments[0]!.value).toBeNull()
    expect(barre.segments[0]!.reason).toBeTruthy()
    expect(model.legend.entries[0]!.label).toContain('(non disponible)')
  })

  it('aucun passant : segment absent, barre toujours à sa place', () => {
    const personne = enSpec(pred({ condition: { kind: 'au-moins', valeur: 999_999 } }))
    const model = composerBarres(specBarres(personne))
    expect(model.bars!.bars.map((b) => b.territory?.id)).toEqual(['53', '22001'])
    expect(model.bars!.bars[0]!.missing).toBe(true)
    expect(model.bars!.bars[0]!.segments[0]!.value).toBeNull()
    expect(model.bars!.bars[0]!.segments[0]!.reason).toContain('Aucun membre')
  })

  it('sous-titre Barres : verbalisation disponible dans le modèle, écrit gagne (#1607)', () => {
    const auto = composerBarres(specBarres(pop10000))
    expect(auto.subtitleVisible).toBe(true)
    expect(auto.subtitle).toContain('Population')
    const ecrit = composerBarres({
      ...specBarres(pop10000),
      texts: { subtitle: 'Bretonnes au-dessus de 10 000 habitants' },
    })
    expect(ecrit.subtitle).toBe('Bretonnes au-dessus de 10 000 habitants')
    expect(ecrit.subtitleVisible).toBe(true)
  })

  it('sans filtre : valeurs publiées Bretagne 99 et commune 10, inchangées', () => {
    const model = composerBarres(specBarres())
    expect(model.bars!.bars.map((b) => b.total)).toEqual([99, 10])
    expect(model.subtitle).toBeNull()
  })

  it('repère variable filtré : recalculé sur les passantes, jamais la publiée agrégée', () => {
    const spec = specBarres(pop10000)
    const avecRepere: CahierFigureSpecResolu = {
      ...spec,
      bars: { ...spec.bars!, reperes: { y: { cellule: voiture } } },
    }
    const model = composeFigure({
      spec: avecRepere, reference, cohorts: cohortsBarresPonderees, discovery: discoveryBarres, cahierTerritory: null,
    })
    // Région par défaut, filtre communes > 10 000 : poolée des passantes = 40 %, jamais 99.
    expect(model.bars!.repere).toEqual({ value: 40, axis: 'y' })
  })

  it('repère variable incomputable sous filtre : aucun repère, jamais la valeur non filtrée', () => {
    const spec = specBarres(pop10000)
    const avecRepere: CahierFigureSpecResolu = {
      ...spec,
      bars: { ...spec.bars!, reperes: { y: { cellule: voiture } } },
    }
    const sansMembres = cohortsBarres.filter((c) => !(c.cell.resource === 'acces_voiture' && c.level === 'commune'))
    const model = composeFigure({
      spec: avecRepere, reference, cohorts: sansMembres, discovery: discoveryBarres, cahierTerritory: null,
    })
    expect(model.bars!.repere).toBeNull()
  })

  it('repère variable au niveau propre du prédicat : valeur publiée intacte', () => {
    const spec = specBarres(pop10000)
    const avecRepere: CahierFigureSpecResolu = {
      ...spec,
      bars: { ...spec.bars!, reperes: { y: { cellule: voiture } } },
    }
    // Cahier = commune 22001 : prédicat commune = niveau propre du repère → inchangé (10 %, pas un recalcul).
    const model = composerBarres(avecRepere)
    expect(model.bars!.repere).toEqual({ value: 10, axis: 'y' })
  })
})

/* ------------------------------------------------- plan de lecture et sources */

const clesLectures = (spec: CahierFigureSpecResolu, niveauCahier?: any) =>
  figureReads(spec, niveauCahier).map((r) => `${r.cell.resource}|${r.level}`).sort()

describe('filtre — plan de lecture', () => {
  it('cellulesLiees joint les Cellules des conditions, expression invalide ou non', () => {
    const filtre = specDe({ A: pop20000.conditions.A!, B: ruralSeulement.conditions.A! }, 'A OU B')
    const liees = cellulesLiees({ ...specNuage, filtre }).map((c) => c.resource)
    expect(liees).toContain('population')
    expect(liees).toContain('ind_x')
  })

  it('Nuage commune : prédicat lu à son niveau, une fois', () => {
    expect(clesLectures({ ...specNuage, filtre: pop20000 }))
      .toEqual(['ind_x|commune', 'ind_y|commune', 'population|commune'])
  })

  it('changer un seuil sur une Cellule déjà lue ne change pas le plan (aucune requête)', () => {
    const avant = clesLectures({ ...specNuage, filtre: pop20000 })
    const apres = clesLectures({ ...specNuage, filtre: enSpec(pred({ condition: { kind: 'au-moins', valeur: 5_000 } })) })
    expect(apres).toEqual(avant)
  })

  it('Nuage EPCI sur prédicat commune : encodages relus au niveau membre pour le recalcul', () => {
    const specEpci: CahierFigureSpecResolu = { ...specNuage, rows: { kind: 'level', level: 'epci' }, filtre: pop20000 }
    expect(clesLectures(specEpci)).toEqual([
      'ind_x|commune', 'ind_x|epci', 'ind_y|commune', 'ind_y|epci', 'population|commune',
    ])
  })

  it('Barres Bretagne sur prédicat commune : segment relu au niveau membre, prédicat au sien', () => {
    const cles = clesLectures(specBarres(pop10000), 'commune')
    expect(cles).toContain('acces_voiture|region') // segment Bretagne publié (voisin non filtré)
    expect(cles).toContain('acces_voiture|commune') // recalcul sur les passantes
    expect(cles).toContain('population|commune') // prédicat
  })

  it('Barres : repère variable relu au niveau membre du prédicat (recalcul du repère)', () => {
    const spec = specBarres(pop10000)
    const avecRepere: CahierFigureSpecResolu = {
      ...spec,
      bars: { ...spec.bars!, reperes: { y: { cellule: { resource: 'ind_x', coordinates: {} } } } },
    }
    const cles = clesLectures(avecRepere, 'region')
    expect(cles).toContain('ind_x|region') // niveau propre du repère
    expect(cles).toContain('ind_x|commune') // recalcul filtré sur les passantes
  })

  it('Nuage : repère variable relu au niveau membre du prédicat (recalcul du repère)', () => {
    const spec: CahierFigureSpecResolu = {
      ...specNuage, filtre: pop20000,
      reperes: { y: { cellule: { resource: 'acces_voiture', coordinates: {} } } },
    }
    const cles = clesLectures(spec, 'region')
    expect(cles).toContain('acces_voiture|region')
    expect(cles).toContain('acces_voiture|commune')
  })

  it('les sources servies incluent la Cellule de prédicat', () => {
    const popAvecSource: AdmittedCohort = {
      ...cohorte(popCellule, 'commune', [['22001', 5_000]]),
      values: [{ territory: '22001', type: 'commune', nom: 'Commune A', value: 5_000, status: 'measured', sources: [{ sourceId: 'src-pop', name: 'Source population' }] }],
    }
    const sources = figureSources({ ...specNuage, filtre: pop20000 }, [...cohortsNuage, popAvecSource])
    expect(sources.map((s) => s.sourceId)).toContain('src-pop')
  })
})

/* ------------------------------------------- schéma du document (#1089 revue item 1) */

describe('filtre — schéma fermé du document, aller-retour réel (#1654)', () => {
  const cahierAvecFiltre = (filtre: unknown, conditions?: unknown) => ({
    schemaVersion: 3,
    id: 'cahier-filtre',
    title: 'Cahier filtré',
    ...(conditions !== undefined ? { conditions } : {}),
    pages: [{
      id: 'page-1',
      title: 'Page',
      document: {
        type: 'doc',
        content: [{
          type: 'figure',
          attrs: {
            id: 'fig-1',
            spec: {
              prereglage: 'nuage', mark: 'point',
              rows: { kind: 'level', level: 'commune' },
              encodings: { x: indX, y: indY },
              display: { },
              texts: {},
              ...(filtre !== undefined ? { filtre } : {}),
            },
          },
        }],
      },
    }],
  })
  const listeStockee = {
    entrees: {
      A: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] } },
      B: { condition: { kind: 'valeur', cellule: popCellule, niveauMesure: 'commune', condition: { kind: 'entre', minimum: 1_000, maximum: 20_000 } } },
    },
    allouees: 2,
  }

  it('liste au Cahier + expression dans la figure : aller-retour, résolution sur la liste', () => {
    const relu = parseCahier(cahierAvecFiltre('A ET NON B', listeStockee))
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(relu.cahier.conditions).toEqual(listeStockee)
    expect(cahierFigures(relu.cahier)[0]?.filtre).toEqual({
      conditions: {
        A: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['7'] } },
        B: { source: { kind: 'cellule', cellule: popCellule, niveau: 'commune' }, condition: { kind: 'entre', minimum: 1_000, maximum: 20_000 } },
      },
      expression: 'A ET NON B',
      auto: false,
    })
  })

  it('ancien format (conditions dans la figure) refusé sans conversion (décision 9)', () => {
    const relu = parseCahier(cahierAvecFiltre({
      conditions: { A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 1 } } },
      expression: 'A', auto: true,
    }, listeStockee))
    expect(relu.ok).toBe(false)
    if (relu.ok) return
    expect(relu.detail).toContain('figure.filtre')
  })

  it('ancien arbre sérialisé refusé (forme fermée du nouveau stockage)', () => {
    const relu = parseCahier(cahierAvecFiltre({ kind: 'groupe', operateur: 'et', enfants: [] }))
    expect(relu.ok).toBe(false)
    if (relu.ok) return
    expect(relu.detail).toContain('figure.filtre')
  })

  it('expression invalide mais bien formée : acceptée au schéma (la Figure montrera l’erreur)', () => {
    const relu = parseCahier(cahierAvecFiltre('A ET Z', listeStockee))
    expect(relu.ok).toBe(true)
  })

  it('condition de la liste de kind inconnu refusée et nommée', () => {
    const relu = parseCahier(cahierAvecFiltre('A', {
      entrees: { A: { condition: { kind: 'presque', valeur: 3 } } },
      allouees: 1,
    }))
    expect(relu.ok).toBe(false)
    if (relu.ok) return
    expect(relu.detail).toContain('presque')
  })

  it('attribut de référence inconnu refusé et nommé', () => {
    const relu = parseCahier(cahierAvecFiltre('A', {
      entrees: { A: { condition: { kind: 'attribut', attribut: 'attribut-bidon', niveauMesure: 'commune', valeurs: ['x'] } } },
      allouees: 1,
    }))
    expect(relu.ok).toBe(false)
    if (relu.ok) return
    expect(relu.detail).toContain('conditions.entrees.A.condition')
  })

  it('valeurs « dans » au-delà du plafond (64) refusées et nommées', () => {
    const relu = parseCahier(cahierAvecFiltre('A', {
      entrees: { A: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: Array.from({ length: 65 }, (_, i) => String(i)) } } },
      allouees: 1,
    }))
    expect(relu.ok).toBe(false)
    if (relu.ok) return
    expect(relu.detail).toContain('valeurs')
  })

  it('clé de condition qui n’est pas une lettre refusée ; AA est une lettre permanente valide', () => {
    const invalide = parseCahier(cahierAvecFiltre('1', {
      entrees: { '1': { condition: { kind: 'niveau', niveaux: ['commune'] } } },
      allouees: 2,
    }))
    expect(invalide.ok).toBe(false)
    if (invalide.ok) return
    expect(invalide.detail).toContain('entrees.1')
    const valide = parseCahier(cahierAvecFiltre('AA', {
      entrees: { AA: { condition: { kind: 'niveau', niveaux: ['commune'] } } },
      allouees: 27,
    }))
    expect(valide.ok).toBe(true)
  })

  it('Cellule de condition mal formée refusée', () => {
    const relu = parseCahier(cahierAvecFiltre('A', {
      entrees: { A: { condition: { kind: 'valeur', cellule: { resource: 'population', coordinates: { detail: 42 } }, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } } },
      allouees: 1,
    }))
    expect(relu.ok).toBe(false)
  })

  it('entre inversé refusé et nommé', () => {
    const relu = parseCahier(cahierAvecFiltre('A', {
      entrees: { A: { condition: { kind: 'valeur', cellule: popCellule, niveauMesure: 'commune', condition: { kind: 'entre', minimum: 20_000, maximum: 1_000 } } } },
      allouees: 1,
    }))
    expect(relu.ok).toBe(false)
    if (relu.ok) return
    expect(relu.detail).toContain('entrees.A.condition')
  })

  it('clé inconnue dans une condition refusée', () => {
    const relu = parseCahier(cahierAvecFiltre('A', {
      entrees: { A: { condition: { kind: 'valeur', cellule: popCellule, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 }, bidon: true } } },
      allouees: 1,
    }))
    expect(relu.ok).toBe(false)
  })

  it('condition libre refusée au stockage : le libre est un état de brouillon seulement', () => {
    const relu = parseCahier(cahierAvecFiltre('A', {
      entrees: { A: { condition: { kind: 'valeur', cellule: popCellule, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 0 }, libre: true } } },
      allouees: 1,
    }))
    expect(relu.ok).toBe(false)
  })

  it('sans filtre : le Cahier reste accepté comme avant', () => {
    const relu = parseCahier(cahierAvecFiltre(undefined))
    expect(relu.ok).toBe(true)
  })
})

/* ------------------------------------------- ancêtres multi-régions (revue item 2) */

describe('filtre — ancêtres sur référence multi-régions', () => {
  const referenceMulti: Territoire[] = [
    { territoire: '22001', type: 'commune', nom: 'A22', epci: '200000001', departement: '22' },
    { territoire: '22002', type: 'commune', nom: 'B22', epci: '200000001', departement: '22' },
    { territoire: '35001', type: 'commune', nom: 'C35', epci: '200000003', departement: '35' },
    { territoire: '44001', type: 'commune', nom: 'D44', epci: '200000004', departement: '44' },
    { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
    { territoire: '200000003', type: 'epci', nom: 'EPCI Z', epci: null, departement: '35' },
    { territoire: '200000004', type: 'epci', nom: 'EPCI W', epci: null, departement: '44' },
    { territoire: '22', type: 'departement', nom: 'Département 22', epci: null, departement: '53' },
    { territoire: '35', type: 'departement', nom: 'Département 35', epci: null, departement: '53' },
    { territoire: '44', type: 'departement', nom: 'Département 44', epci: null, departement: '52' },
    { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
    { territoire: '52', type: 'region', nom: 'Autre région', epci: null, departement: null },
  ] as Territoire[]
  const parId = (id: string) => referenceMulti.find((t) => t.territoire === id)!

  it('descendants d\u2019un département : seulement ses communes, jamais celles de l\u2019autre région', () => {
    expect(descendantsAuNiveau(parId('22'), 'commune', referenceMulti).map((t) => t.territoire))
      .toEqual(['22001', '22002'])
    expect(descendantsAuNiveau(parId('200000004'), 'commune', referenceMulti).map((t) => t.territoire))
      .toEqual(['44001'])
  })

  it('descendants de la Bretagne : ses communes seulement (22 et 35), pas 44001', () => {
    expect(descendantsAuNiveau(parId('53'), 'commune', referenceMulti).map((t) => t.territoire))
      .toEqual(['22001', '22002', '35001'])
    expect(descendantsAuNiveau(parId('52'), 'commune', referenceMulti).map((t) => t.territoire))
      .toEqual(['44001'])
  })

  it('l\u2019ancêtre région d\u2019une commune est SA région, jamais la première de la liste', () => {
    expect(ancetreAuNiveau(parId('44001'), 'region', referenceMulti)?.territoire).toBe('52')
    expect(ancetreAuNiveau(parId('22001'), 'region', referenceMulti)?.territoire).toBe('53')
    expect(ancetreAuNiveau(parId('44001'), 'departement', referenceMulti)?.territoire).toBe('44')
    expect(ancetreAuNiveau(parId('22001'), 'epci', referenceMulti)?.territoire).toBe('200000001')
  })

  it('référence mono-région (le produit) : l\u2019ancêtre région se résout quand même', () => {
    const commune = reference.find((t) => t.territoire === '22001')!
    expect(ancetreAuNiveau(commune, 'region', reference)?.territoire).toBe('53')
    const bretagne = reference.find((t) => t.territoire === '53')!
    expect(descendantsAuNiveau(bretagne, 'commune', reference).map((t) => t.territoire))
      .toEqual(['22001', '22002', '29001'])
  })

  it('contrepartieAuNiveau : ancêtre unique par les champs, jamais de raccourci première région', () => {
    expect(contrepartieAuNiveau(parId('22001'), 'epci', referenceMulti)?.territoire).toBe('200000001')
    expect(contrepartieAuNiveau(parId('22001'), 'departement', referenceMulti)?.territoire).toBe('22')
    expect(contrepartieAuNiveau(parId('22001'), 'region', referenceMulti)?.territoire).toBe('53')
    expect(contrepartieAuNiveau(parId('44001'), 'region', referenceMulti)?.territoire).toBe('52')
    expect(contrepartieAuNiveau(parId('200000001'), 'commune', referenceMulti)).toBeNull()
    expect(contrepartieAuNiveau(parId('53'), 'region', referenceMulti)?.territoire).toBe('53')
  })

  it('région mesurée, plusieurs régions sans lien : neutre (aucun effet), lignes conservées', () => {
    const referenceSansLien: Territoire[] = [
      { territoire: '56001', type: 'commune', nom: 'S56', epci: '560000005', departement: '56' },
      { territoire: '560000005', type: 'epci', nom: 'EPCI S', epci: null, departement: '56' },
      { territoire: '56', type: 'departement', nom: 'Département 56', epci: null, departement: null },
      { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
      { territoire: '52', type: 'region', nom: 'Autre région', epci: null, departement: null },
    ] as Territoire[]
    const commune = referenceSansLien.find((t) => t.territoire === '56001')!
    expect(contrepartieAuNiveau(commune, 'region', referenceSansLien)).toBeNull()
    const cohortsRegion: AdmittedCohort[] = [cohorte(population, 'region', [['53', 100_000], ['52', 100_000]])]
    const ctxSansLien = { reference: referenceSansLien, cohorts: indexCohorts(cohortsRegion), discovery, territoireFocal: null }
    const predicatRegion = pred({ source: { kind: 'cellule', cellule: population, niveau: 'region' }, condition: { kind: 'au-moins', valeur: 50_000 } })
    const analyse = analyserFiltrePourCible(predicatRegion, commune, 'nuage', ctxSansLien)
    expect(analyse.effet).toBe('aucun')
    expect(analyse.exclus).toBe(false)
  })

  it('région mesurée mono-région sur lignes communes : résolu sur l’unique région', () => {
    const commune = reference.find((t) => t.territoire === '22001')!
    expect(contrepartieAuNiveau(commune, 'region', reference)?.territoire).toBe('53')
    const cohortsRegion: AdmittedCohort[] = [cohorte(population, 'region', [['53', 100_000]])]
    const ctxMono = { reference, cohorts: indexCohorts(cohortsRegion), discovery, territoireFocal: null }
    const predicatRegion = pred({ source: { kind: 'cellule', cellule: population, niveau: 'region' }, condition: { kind: 'au-moins', valeur: 50_000 } })
    const analyse = analyserFiltrePourCible(predicatRegion, commune, 'nuage', ctxMono)
    expect(analyse.effet).toBe('inclusion')
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['22001'])
  })

  it('EPCI sur deux départements mesuré au département : ambigu, neutre (aucun effet)', () => {
    const referenceDeuxDeps: Territoire[] = [
      { territoire: '22001', type: 'commune', nom: 'A22', epci: '200000009', departement: '22' },
      { territoire: '29001', type: 'commune', nom: 'C29', epci: '200000009', departement: '29' },
      { territoire: '200000009', type: 'epci', nom: 'EPCI XY', epci: null, departement: '22' },
      { territoire: '22', type: 'departement', nom: 'Département 22', epci: null, departement: '53' },
      { territoire: '29', type: 'departement', nom: 'Département 29', epci: null, departement: '53' },
      { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
    ] as Territoire[]
    const epci = referenceDeuxDeps.find((t) => t.territoire === '200000009')!
    expect(contrepartieAuNiveau(epci, 'departement', referenceDeuxDeps)).toBeNull()
    // Sa région reste unique (les deux départements pointent la même).
    expect(contrepartieAuNiveau(epci, 'region', referenceDeuxDeps)?.territoire).toBe('53')
    const cohortsDeps: AdmittedCohort[] = [cohorte(population, 'departement', [['22', 100_000], ['29', 100_000]])]
    const ctxDeux = { reference: referenceDeuxDeps, cohorts: indexCohorts(cohortsDeps), discovery , territoireFocal: null }
    const predicatDep = pred({ source: { kind: 'cellule', cellule: population, niveau: 'departement' }, condition: { kind: 'au-moins', valeur: 50_000 } })
    const analyse = analyserFiltrePourCible(predicatDep, epci, 'nuage', ctxDeux)
    expect(analyse.effet).toBe('aucun')
    expect(analyse.exclus).toBe(false)
  })

  it('Bretagne mesurée à l’EPCI : membres = communes des EPCI passants (via leurs communes)', () => {
    const cohorts = [
      cohorte(population, 'epci', [['200000001', 35_000], ['200000002', 25_000]]),
      cohorte(population, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
    ]
    const ctxBretagne = { reference, cohorts: indexCohorts(cohorts), discovery , territoireFocal: null }
    const bretagne = reference.find((t) => t.territoire === '53')!
    const predicatEpci = pred({ source: { kind: 'cellule', cellule: population, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 30_000 } })
    const analyse = analyserFiltrePourCible(predicatEpci, bretagne, 'nuage', ctxBretagne)
    expect(analyse.effet).toBe('membres')
    expect(analyse.niveauCandidats).toBe('epci')
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['200000001'])
  })

  it('prédicat au niveau région sur une ligne Bretagne (mono-région) : portée propre résolue', () => {
    const cohortsMulti: AdmittedCohort[] = [
      cohorte(population, 'region', [['53', 100_000]]),
    ]
    const ctxMulti = { reference, cohorts: indexCohorts(cohortsMulti), discovery , territoireFocal: null }
    const bretagne = reference.find((t) => t.territoire === '53')!
    const predicatRegion = pred({ source: { kind: 'cellule', cellule: population, niveau: 'region' }, condition: { kind: 'au-moins', valeur: 50_000 } })
    const analyse = analyserFiltrePourCible(predicatRegion, bretagne, 'nuage', ctxMulti)
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['53'])
  })
})

/* ------------------------------------------- neutralité des sans-effet (revue item 3) */

describe('filtre — prédicats sans effet neutres, exclusion par une seule évaluation', () => {
  const cohorts = [
    cohorte(population, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
    cohorte(population, 'epci', [['200000001', 35_000], ['200000002', 25_000]]),
    cohorte(population, 'region', [['53', 100_000]]),
  ]
  const ctx = { reference, cohorts: indexCohorts(cohorts), discovery, territoireFocal: null }
  const bretagne = reference.find((t) => t.territoire === '53')!
  const epciX = reference.find((t) => t.territoire === '200000001')!
  const predRegion = pred({ source: { kind: 'cellule', cellule: population, niveau: 'region' }, condition: { kind: 'au-moins', valeur: 50_000 } })

  it('Barres NOT(AND(membre, propre-niveau)) : le propre est neutre, NOT s\u2019applique au membre', () => {
    // membre = population commune ≥ 20 000 ; propre = région (sans effet sur un segment région).
    const expr = nie(groupe('et', [pred(), predRegion]))
    const analyse = analyserFiltrePourCible(expr, bretagne, 'barres', ctx)
    expect(analyse.effet).toBe('membres')
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['22001']) // NOT(5000 ≥ 20000) seulement
  })

  it('Barres OR(membre, propre-niveau) : le propre neutre ne décide pas, le membre décide', () => {
    const expr = groupe('ou', [pred(), predRegion])
    const analyse = analyserFiltrePourCible(expr, bretagne, 'barres', ctx)
    expect(analyse.passants.map((t) => t.territoire)).toEqual(['22002', '29001'])
  })

  it('Barres NOT(propre) seul : sans effet, valeur publiée intacte', () => {
    const analyse = analyserFiltrePourCible(nie(predRegion), bretagne, 'barres', ctx)
    expect(analyse.effet).toBe('aucun')
  })

  it('Nuage (membreP OU propreQ=Non) avec tous les membres Non : exclusion définitive', () => {
    const propreNon = pred({ source: { kind: 'cellule', cellule: population, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 999_999 } })
    const membreNon = pred({ condition: { kind: 'au-moins', valeur: 999_999 } })
    const analyse = analyserFiltrePourCible(groupe('ou', [membreNon, propreNon]), epciX, 'nuage', ctx)
    expect(analyse.passants).toEqual([])
    expect(analyse.exclus).toBe(true)
  })

  it('Nuage (membreP OU propreQ=Non) avec membres Inconnus : Inconnu au sommet ⇒ exclu (règle d\u2019essai)', () => {
    const ctxSansMembres = { ...ctx, cohorts: indexCohorts(cohorts.filter((c) => c.level !== 'commune')) }
    const propreNon = pred({ source: { kind: 'cellule', cellule: population, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 999_999 } })
    const membreNon = pred({ condition: { kind: 'au-moins', valeur: 999_999 } })
    const analyse = analyserFiltrePourCible(groupe('ou', [membreNon, propreNon]), epciX, 'nuage', ctxSansMembres)
    // Inconnu ∨ Non = Inconnu : aucun Oui définitif ⇒ hors population, jamais inclus.
    expect(analyse.passants).toEqual([])
    expect(analyse.exclus).toBe(true)
  })

  it('lignes retenues : (membre OU propre) tous Non sur EPCI → 0 retenue, 0 non tracée', () => {
    const expr = specDe({
      A: entreeDe(pred({ condition: { kind: 'au-moins', valeur: 999_999 } })),
      B: entreeDe(pred({ source: { kind: 'cellule', cellule: popCellule, niveau: 'epci' }, condition: { kind: 'au-moins', valeur: 999_999 } })),
    }, 'A OU B')
    const model = composerNuage({ ...specNuage, rows: { kind: 'level', level: 'epci' }, filtre: expr })
    expect(model.points).toEqual([])
    expect(model.nonTracees.count).toBe(0)
    expect(model.filterInfo).toMatchObject({ retenues: 0, total: 2 })
  })
})

/* ------------------------------------------- absent sans composantes (décision propriétaire) */

describe('filtre — agrégat absent tant que les composantes ne sont pas servies', () => {
  const cohortsNuageSansComposantes: AdmittedCohort[] = [
    cohorte(indX, 'commune', [['22001', 10], ['22002', 20], ['29001', 30]]),
    cohorte(indY, 'commune', [['22001', 1], ['22002', 2], ['29001', 3]]),
    cohorte(popCellule, 'commune', [['22001', 5_000], ['22002', 30_000], ['29001', 25_000]]),
    cohorte(indX, 'epci', [['200000001', 999], ['200000002', 888]]),
    cohorte(indY, 'epci', [['200000001', 99], ['200000002', 88]]),
    cohorte(popCellule, 'epci', [['200000001', 35_000], ['200000002', 25_000]]),
  ]
  const specEpciFiltre: CahierFigureSpecResolu = {
    ...specNuage, rows: { kind: 'level', level: 'epci' }, filtre: pop20000,
  }

  it('Nuage EPCI sans composantes sur les membres : non tracées avec la raison, jamais les publiées', () => {
    const model = composeFigure({
      spec: specEpciFiltre, reference, cohorts: cohortsNuageSansComposantes, discovery: discoveryNuage,
    })
    expect(model.points).toEqual([])
    expect(model.nonTracees.count).toBe(2)
    expect(model.nonTracees.rows.every((r) => r.reasons.some((raison) => raison.includes('non calculable pour un sous-ensemble filtré')))).toBe(true)
  })

  it('aperçu du panneau : l\u2019absence est dite plainement à côté du compte', () => {
    const absent = composeFigure({
      spec: specEpciFiltre, reference, cohorts: cohortsNuageSansComposantes, discovery: discoveryNuage,
    })
    expect(texteAppercuFiltre(absent)).toContain('0 EPCI retenu sur 2')
    expect(texteAppercuFiltre(absent)).toContain('\nValeur non calculable : les composantes nécessaires ne sont pas publiées.')
    expect(texteAppercuFiltre(absent)).not.toContain('— Valeur')

    const barresAbsent = composerBarres(specBarres(pop10000))
    // Retenues réelles (2 passent) — jamais « 0 » quand des membres passent.
    expect(texteAppercuFiltre(barresAbsent)).toContain('2 communes retenues sur 3')
    expect(texteAppercuFiltre(barresAbsent)).toContain('\nValeur non calculable : les composantes nécessaires ne sont pas publiées.')
    expect(texteAppercuFiltre(barresAbsent)).not.toContain('— Valeur')

    const barresPonderees = composerBarres(specBarres(pop10000), cohortsBarresPonderees)
    expect(texteAppercuFiltre(barresPonderees)).toContain('2 communes retenues sur 3')
    expect(texteAppercuFiltre(barresPonderees)).not.toContain('non calculable')

    expect(texteAppercuFiltre(composerNuage(specNuage))).toBeNull()
  })

  it('aperçu Barres sans effet membres sur aucun segment : phrase pleine, jamais un blanc', () => {
    const sansEffet = enSpec(pred({
      source: { kind: 'cellule', cellule: popCellule, niveau: 'region' },
      condition: { kind: 'au-moins', valeur: 0 },
    }))
    const model = composerBarres(specBarres(sansEffet))
    expect(texteAppercuFiltre(model)).toBe('Ce filtre ne change pas les valeurs des barres.')
  })
})

describe('filtre — aperçu Barres avec générateur développé (#1488)', () => {
  const GEN_EPCI_X: FigureTerritoryBinding = {
    kind: 'generator',
    source: { kind: 'fixed', type: 'epci', id: '200000001' },
    level: 'commune',
  }
  function specBarresGenerateur(filtre?: ReturnType<typeof enSpec>, filtreSegment?: ReturnType<typeof enSpec>): CahierFigureSpecResolu {
    return specBarres(filtre, [{
      barres: [{
        id: 'b1',
        segments: [{
          cell: voiture, territory: GEN_EPCI_X, placement: 'dans-groupe',
          ...(filtreSegment ? { filtre: filtreSegment } : {}),
        }],
      }],
    }])
  }

  it('filtre de figure effectif : membres générés comptés sur le segment, aperçu retenu jamais sans effet', () => {
    const model = composerBarres(specBarresGenerateur(pop10000))
    expect(model.bars!.bars.map((b) => b.id)).toEqual(['b1::22002'])
    expect(model.bars!.bars[0]!.segments[0]).toMatchObject({
      membresRetenus: 1, membresTotal: 2, memberLevel: 'commune',
    })
    const apercu = texteAppercuFiltre(model)!
    expect(apercu).toContain('1 commune retenue sur 2')
    expect(apercu).not.toContain('ne change pas les valeurs des barres')
  })

  it('inclusion seule au niveau membre (filtre de barre) : Oui/Non inclut-exclut les segments générés, aperçu retenu', () => {
    const model = composerBarres(specBarresGenerateur(undefined, pop10000))
    expect(model.bars!.bars.map((b) => b.id)).toEqual(['b1::22002'])
    expect(model.bars!.bars[0]!.segments[0]).toMatchObject({
      membresRetenus: 1, membresTotal: 2, memberLevel: 'commune',
    })
    const apercu = texteAppercuFiltre(model)!
    expect(apercu).toContain('1 commune retenue sur 2')
    expect(apercu).not.toContain('ne change pas les valeurs des barres')
  })

  it('filtre qui exclut tous les membres : 0 retenu honnête, jamais la phrase sans effet', () => {
    const personne = enSpec(pred({ condition: { kind: 'au-moins', valeur: 999_999 } }))
    const model = composerBarres(specBarresGenerateur(personne))
    expect(model.bars!.bars).toEqual([])
    const apercu = texteAppercuFiltre(model)!
    expect(apercu).toContain('0 commune retenue sur 2')
    expect(apercu).not.toContain('ne change pas les valeurs des barres')
  })

  it('spéc sauvegardée avec filtre déjà appliqué : même aperçu retenu à la réouverture', () => {
    const sauvee = JSON.parse(JSON.stringify(specBarresGenerateur(pop10000))) as CahierFigureSpecResolu
    const reopened = composerBarres(sauvee)
    expect(texteAppercuFiltre(reopened)).toContain('1 commune retenue sur 2')
    expect(texteAppercuFiltre(reopened)).not.toContain('ne change pas les valeurs des barres')
  })
})

/* ------------------------------------------- expression textuelle (revue Partie 2) */

describe('filtre — parseur d\u2019expression (ET/AND, OU/OR, NON/NOT)', () => {
  const conditions = {
    A: { source: { kind: 'cellule', cellule: population, niveau: 'commune' } as const, condition: { kind: 'au-moins', valeur: 20_000 } as const },
    B: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' } as const, condition: { kind: 'dans', valeurs: ['7'] } as const },
    C: { source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' } as const, condition: { kind: 'dans', valeurs: ['C'] } as const },
  }
  const evaluerTexte = (texte: string, tris: Record<string, ValeurTriFiltre>) => {
    const resolu = parserExpressionFiltre(texte, conditions as any)
    if (!resolu.ok) throw new Error(`parse refusé : ${resolu.erreur.message}`)
    return evaluerFiltre(resolu.arbre, (p) => {
      const entree = Object.entries(conditions).find(([, c]) =>
        JSON.stringify(c.source) === JSON.stringify(p.source) && JSON.stringify(c.condition) === JSON.stringify(p.condition))
      return entree ? tris[entree[0]]! : 'inconnu'
    })
  }

  it('précédence NON > ET > OU : A OU B ET C vaut A OU (B ET C)', () => {
    expect(evaluerTexte('A OU B ET C', { A: 'non', B: 'oui', C: 'non' })).toBe('non') // B∧C=Non → Non∨Non
    expect(evaluerTexte('A OU B ET C', { A: 'non', B: 'oui', C: 'oui' })).toBe('oui')
    expect(evaluerTexte('A OU B ET C', { A: 'oui', B: 'non', C: 'non' })).toBe('oui')
  })

  it('les deux langues et la casse : « (A et B) or not C »', () => {
    expect(evaluerTexte('(A et B) or not C', { A: 'non', B: 'oui', C: 'oui' })).toBe('non')
    expect(evaluerTexte('(A et B) or not C', { A: 'oui', B: 'oui', C: 'non' })).toBe('oui')
    expect(evaluerTexte('a Et b OU C', { A: 'oui', B: 'oui', C: 'non' })).toBe('oui')
    expect(evaluerTexte('(NON A) ET B OU C', { A: 'oui', B: 'oui', C: 'non' })).toBe('non')
  })

  it('parenthèses : A ET (B OU C) ne vaut pas (A ET B) OU C', () => {
    expect(evaluerTexte('A ET (B OU C)', { A: 'non', B: 'oui', C: 'oui' })).toBe('non')
    expect(evaluerTexte('(A ET B) OU C', { A: 'non', B: 'oui', C: 'oui' })).toBe('oui')
  })

  it('erreurs positionnées : paren fermante en trop, manquante, lettre inconnue, condition inutilisée, vide', () => {
    const trop = parserExpressionFiltre('A ET B)', conditions as any)
    expect(trop.ok).toBe(false)
    if (!trop.ok) { expect(trop.erreur.position).toBe(6); expect(trop.erreur.message).toMatch(/parenthèse/i) }

    const manquante = parserExpressionFiltre('(A ET B', conditions as any)
    expect(manquante.ok).toBe(false)
    if (!manquante.ok) { expect(manquante.erreur.position).toBe(0); expect(manquante.erreur.message).toMatch(/parenthèse/i) }

    const inconnue = parserExpressionFiltre('A ET Z', conditions as any)
    expect(inconnue.ok).toBe(false)
    if (!inconnue.ok) { expect(inconnue.erreur.position).toBe(5); expect(inconnue.erreur.message).toContain('Z') }

    const inutilisee = parserExpressionFiltre('A ET B', conditions as any)
    expect(inutilisee.ok).toBe(false)
    if (!inutilisee.ok) { expect(inutilisee.erreur.message).toContain('C'); expect(inutilisee.erreur.position).toBe('A ET B'.length) }

    const vide = parserExpressionFiltre('   ', conditions as any)
    expect(vide.ok).toBe(false)
    if (!vide.ok) { expect(vide.erreur.message).toMatch(/vide/i) }

    const operateurFinal = parserExpressionFiltre('A ET', conditions as any)
    expect(operateurFinal.ok).toBe(false)
    if (!operateurFinal.ok) { expect(operateurFinal.erreur.position).toBe(2) }
  })

  it('imbrication au-delà de 100 : refus positionné, jamais RangeError (S3)', () => {
    const uneSeule = { A: entreeDe(pred()) }
    const profondes = `${'('.repeat(150)}A${')'.repeat(150)}`
    const refusees = parserExpressionFiltre(profondes, uneSeule)
    expect(refusees.ok).toBe(false)
    if (!refusees.ok) {
      expect(refusees.erreur.message).toContain('trop imbriquée')
      expect(refusees.erreur.position).toBeGreaterThan(0)
    }
    expect(parserExpressionFiltre(`${'NON '.repeat(150)}A`, uneSeule).ok).toBe(false)
    const borne = `${'('.repeat(100)}A${')'.repeat(100)}`
    expect(parserExpressionFiltre(borne, uneSeule).ok).toBe(true)
  })

  it('expression automatique : A ET B ET C dans l\u2019ordre des lettres, vide sans condition', () => {
    expect(expressionAutomatique(conditions as any)).toBe('A ET B ET C')
    expect(expressionAutomatique({})).toBe('')
    expect(expressionAutomatique({ B: conditions.B } as any)).toBe('B')
  })

  it('aller-retour verbatim : le texte stocké est celui tapé, relu tel quel', () => {
    const spec = { conditions, expression: '(a et B) OR not C', auto: false } as any
    const resolu = resoudreFiltre(spec)
    expect(resolu.erreur).toBeNull()
    expect(spec.expression).toBe('(a et B) OR not C')
    expect(resolu.arbre).not.toBeNull()
  })

  it('auto suit les conditions ; tapé une fois, figé (auto:false)', () => {
    const enAuto = resoudreFiltre({ conditions: conditions as any, expression: expressionAutomatique(conditions as any), auto: true })
    expect(enAuto.erreur).toBeNull()
    expect(enAuto.arbre).not.toBeNull()
    const fige = resoudreFiltre({ conditions: conditions as any, expression: 'C', auto: false })
    expect(fige.erreur?.message).toContain('A')
  })

  it('condition libre : hors expression automatique et verbalisation, neutre si référencée', () => {
    const avecLibre = {
      A: { source: { kind: 'cellule', cellule: population, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 0 }, libre: true },
      B: { source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['7'] } },
    } as any
    expect(expressionAutomatique(avecLibre)).toBe('B')
    expect(libelleConditionFiltre(avecLibre.A, { reference, discovery: discoveryNuage })).toBe('population')
    const seulementLibre = resoudreFiltre({ conditions: { A: avecLibre.A }, expression: '', auto: true })
    expect(seulementLibre).toEqual({ arbre: null, erreur: null })
    const texte = verbaliserFiltre(
      { conditions: avecLibre, expression: 'A ET B', auto: false },
      { reference, discovery: discoveryNuage },
    )
    expect(texte).toContain('Rural dispersé')
    expect(texte).not.toContain('population')
    const resolu = resoudreFiltre({ conditions: avecLibre, expression: 'A ET B', auto: false })
    expect(resolu.erreur).toBeNull()
    expect(resolu.arbre).toMatchObject({ kind: 'groupe', operateur: 'et' })
    if (resolu.arbre?.kind === 'groupe') {
      expect(resolu.arbre.enfants[0]).toMatchObject({ libre: true })
    }
  })

  it('condition libre seule sur une figure : aucun effet, aucune verbalisation', () => {
    const model = composerNuage({
      ...specNuage,
      filtre: {
        conditions: { A: { source: { kind: 'cellule', cellule: popCellule, niveau: 'commune' }, condition: { kind: 'au-moins', valeur: 0 }, libre: true } },
        expression: '', auto: true,
      },
    })
    expect(model.points).toHaveLength(3)
    expect(model.subtitle).toBeNull()
    expect(model.filterInfo?.verbalisation ?? null).toBeNull()
  })

  it('sous-titre : l’expression tapée en anglais est verbalisée en français', () => {
    const texte = verbaliserFiltre(
      specDe({
        A: entreeDe({ kind: 'predicat', source: { kind: 'reference', attribut: 'classe-densite', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['7'] } }),
        B: entreeDe(pred()),
        C: entreeDe({ kind: 'predicat', source: { kind: 'reference', attribut: 'littoral', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['C'] } }),
      }, '(A or B) and not C'),
      { reference, discovery: discoveryNuage },
    )
    expect(texte).toBeTruthy()
    expect(texte).toContain(' ou ')
    expect(texte).toContain('hors ')
    expect(texte).not.toMatch(/\bOR\b|\bNOT\b|\band\b/i)
    expect(texte).toContain('Rural dispersé')
  })
})

describe('filtre — expression invalide stockée : erreur honnête, jamais non filtré', () => {
  const invalide = {
    conditions: { A: entreeDe(pred()) },
    expression: 'A ET Z',
    auto: false,
  }

  it('Nuage : aucun point, le texte d’erreur tient lieu de vide, sous-titre absent', () => {
    const model = composerNuage({ ...specNuage, filtre: invalide })
    expect(model.points).toEqual([])
    expect(model.filterInfo?.erreur).toContain('Z')
    expect(model.emptyText).toContain('Z')
    expect(model.subtitle).toBeNull()
    expect(texteAppercuFiltre(model)).toContain('Z')
  })

  it('Barres : segments absents avec la raison, jamais les valeurs publiées, repère absent', () => {
    const spec = specBarres(invalide)
    const avecRepere: CahierFigureSpecResolu = { ...spec, bars: { ...spec.bars!, reperes: { y: { cellule: voiture } } } }
    const model = composeFigure({
      spec: avecRepere, reference, cohorts: cohortsBarresPonderees, discovery: discoveryBarres, cahierTerritory: null,
    })
    expect(model.bars!.bars.every((b) => b.missing)).toBe(true)
    expect(model.bars!.bars[0]!.segments[0]!.reason).toContain('Z')
    expect(model.bars!.repere).toBeNull()
    expect(model.bars!.emptyText).toContain('Z')
    expect(model.filterInfo?.erreur).toContain('Z')
  })

  it('le plan de lecture lit quand même les conditions (la correction ne coûte rien)', () => {
    expect(clesLectures({ ...specNuage, filtre: invalide })).toContain('population|commune')
  })
})
