import { describe, expect, it } from 'vitest'

import { cellKey } from '@/atelier/state'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { rangMembre, rangs } from '../comparaison/loi'
import type { ValeursAlignees } from '../comparaison/loi'
import { indexCohorts } from '../cahier/figure/core/cohortes'
import { resoudreFiltre } from '../cahier/figure/core/filtreNotions'
import { regleRangSurLabel } from '../cahier/content'
import { cellulesLuesConditions, descripteurCondition, evaluerCondition, porteUneCellule, remplaceCelluleCondition, resoudreGroupeRang, valeurLueCondition, verbaliserCondition, validerCondition, cellulesLuesCondition } from '../cahier/regles/registreConditions'
import { CONDITION_KINDS } from '../cahier/regles/types'
import type { ConditionRang } from '../cahier/regles/types'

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

const discovery = [{ resource_id: 'population', label: 'Population', unit: 'hab.', theme_id: 'demographie', indicator_id: 'population', sources: [], allowed_levels: ['commune' as const, 'epci' as const] }]

function cohorte(cell: { resource: string; coordinates: Record<string, string> }, level: string, rows: Array<[string, number | null]>): AdmittedCohort {
  return {
    key: `${cellKey(cell)}|${level}`, cell, level: level as AdmittedCohort['level'],
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({ territory, type: level, nom: territory, value, status: value === null ? 'not_available' : 'measured', sources: [] })),
  } as AdmittedCohort
}

const baseCohorts = indexCohorts([
  cohorte(population, 'commune', [['22001', 100], ['22002', 100], ['22003', 50], ['22004', 10], ['29001', 5], ['29002', 1]]),
  cohorte(population, 'epci', [['200000001', 260], ['200000002', 6]]),
])
const ctx = { reference, cohorts: baseCohorts, discovery }
const sur = (id: string): Territoire => reference.find((t) => t.territoire === id)!

const rangBase = (comparaison: ConditionRang['comparaison'], groupe?: ConditionRang['groupe']): ConditionRang => ({
  kind: 'rang',
  cellule: population,
  niveauMesure: 'commune',
  groupe: groupe ?? { conditions: {}, expression: '', auto: true },
  comparaison,
})

describe('Condition Rang - loi ADR-0053', () => {
  it('utilise rangMembre (pas de second calcul)', () => {
    // preuve indirecte: rangs 1,1,3,4 pour 100,100,50,10
    const g = [0,1,2,3]
    const vals: ValeursAlignees = { valeurs: [100,100,50,10], statuts: ['measured','measured','measured','measured'] }
    expect(rangs(vals, g).rangs.map(r=>r.position)).toEqual([1,1,3,4])
    expect(rangMembre(vals, g, 2)).toMatchObject({ position: 3, exAequo: 1, eligibles: 4 })
  })
})

describe('Condition Rang - top/bottom pourcent et rang n', () => {
  it('top 10% sur 43 eligibles => rangs 1-4 (seuil 4.3)', () => {
    // 43 communes, valeurs 43..1
    const ref: Territoire[] = Array.from({length:43}, (_,i)=>({ territoire: String(100+i), type:'commune', nom:'c'+i, epci:null, departement:null } as Territoire))
    const rows = ref.map((t,i)=>[t.territoire, 43-i] as [string,number])
    const c = { reference: ref, cohorts: indexCohorts([cohorte(population,'commune', rows)]), discovery }
    const cond = { ...rangBase({ kind:'top-pourcent', pourcentage: 10 }), niveauMesure:'commune' as const }
    expect(evaluerCondition(cond, ref[3]!, c)).toBe('oui')  // rang 4
    expect(evaluerCondition(cond, ref[4]!, c)).toBe('non')  // rang 5
  })

  it('bottom 10% sur 43 eligibles => 4 derniers (rangs depuis le bas)', () => {
    const ref: Territoire[] = Array.from({length:43}, (_,i)=>({ territoire: String(100+i), type:'commune', nom:'c'+i, epci:null, departement:null } as Territoire))
    const rows = ref.map((t,i)=>[t.territoire, 43-i] as [string,number])
    const c = { reference: ref, cohorts: indexCohorts([cohorte(population,'commune', rows)]), discovery }
    const cond = { ...rangBase({ kind:'bottom-pourcent', pourcentage: 10 }), niveauMesure:'commune' as const }
    expect(evaluerCondition(cond, ref[42]!, c)).toBe('oui') // valeur 1, dernier
    expect(evaluerCondition(cond, ref[39]!, c)).toBe('oui') // 4e depuis le bas
    expect(evaluerCondition(cond, ref[38]!, c)).toBe('non')
  })

  it('ex aequo: top n inclut les ex aequo au meilleur rang', () => {
    // 22001=100 rang1,22002=100 rang1,22003=50 rang3,22004=10 rang4
    expect(evaluerCondition(rangBase({ kind:'rang-max', rang: 1 }), sur('22001'), ctx)).toBe('oui')
    expect(evaluerCondition(rangBase({ kind:'rang-max', rang: 1 }), sur('22002'), ctx)).toBe('oui')
    expect(evaluerCondition(rangBase({ kind:'rang-max', rang: 1 }), sur('22003'), ctx)).toBe('non') // rang 3
    expect(evaluerCondition(rangBase({ kind:'rang-max', rang: 3 }), sur('22003'), ctx)).toBe('oui')
  })

  it('rang-min (>= n)', () => {
    expect(evaluerCondition(rangBase({ kind:'rang-min', rang: 3 }), sur('22003'), ctx)).toBe('oui')
    expect(evaluerCondition(rangBase({ kind:'rang-min', rang: 3 }), sur('22001'), ctx)).toBe('non')
  })

  it('bottom pourcent avec ex aequo en bas', () => {
    // 10,5,1,1 => rangs 1,2,3,3 ; bottom 50% = 2 derniers => les deux 1
    const ref: Territoire[] = ['a','b','c','d'].map((id)=>({ territoire:id,type:'commune',nom:id,epci:null,departement:null } as Territoire))
    const c = { reference: ref, cohorts: indexCohorts([cohorte(population,'commune',[['a',10],['b',5],['c',1],['d',1]])]), discovery }
    const cond = { ...rangBase({ kind:'bottom-pourcent', pourcentage: 50 }), niveauMesure:'commune' as const }
    expect(evaluerCondition(cond, ref[2]!, c)).toBe('oui')
    expect(evaluerCondition(cond, ref[3]!, c)).toBe('oui')
    expect(evaluerCondition(cond, ref[1]!, c)).toBe('non')
  })
})

describe('Condition Rang - groupe relatif et ancetres', () => {
  it('groupe relatif: communes du meme EPCI que le territoire', () => {
    const groupe = {
      conditions: { A: { source: { kind: 'reference', attribut: 'epci', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['@territoire'] } } },
      expression: 'A', auto: true,
    } as any
    // EPCI X: 22001=100(r1),22002=100(r1),22003=50(r3),22004=10(r4) => top 25% = rang <= 1 => 22001 oui
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 25 }, groupe)
    expect(evaluerCondition(cond, sur('22001'), { ...ctx, territoireFocal: sur('22001') })).toBe('oui')
    expect(evaluerCondition(cond, sur('22003'), { ...ctx, territoireFocal: sur('22003') })).toBe('non')
    // 29001 est dans EPCI Y (5,1) => top 50% dans EPCI Y = rang 1 sur 2
    const cond50 = rangBase({ kind: 'top-pourcent', pourcentage: 50 }, groupe)
    expect(evaluerCondition(cond50, sur('29001'), { ...ctx, territoireFocal: sur('29001') })).toBe('oui')
  })

  it('mesure sur un ancetre (EPCI) dans un groupe d EPCI', () => {
    const cond: ConditionRang = {
      kind: 'rang', cellule: population, niveauMesure: 'epci',
      groupe: { conditions: {}, expression: '', auto: true },
      comparaison: { kind: 'rang-max', rang: 1 },
    }
    // EPCI X = 260 (rang 1 sur 2), EPCI Y = 6 (rang 2)
    expect(evaluerCondition(cond, sur('22001'), ctx)).toBe('oui') // ancetre EPCI X
    expect(evaluerCondition(cond, sur('29001'), ctx)).toBe('non') // ancetre EPCI Y
  })
})

describe('Condition Rang - Inconnu', () => {
  it('territoire sans valeur => Inconnu', () => {
    const c = { ...ctx, cohorts: indexCohorts([cohorte(population,'commune',[['22001',null],['22002',10],['22003',20]])]) }
    expect(evaluerCondition(rangBase({ kind:'rang-max', rang:1 }), sur('22001'), c)).toBe('inconnu')
  })
  it('territoire pas dans le groupe => Inconnu', () => {
    const groupe = { conditions: { A: { source: { kind:'reference', attribut:'epci', niveau:'commune' }, condition: { kind:'dans', valeurs:['200000001'] } } }, expression:'A', auto:true } as any
    expect(evaluerCondition(rangBase({ kind:'rang-max', rang:1 }, groupe), sur('29001'), ctx)).toBe('inconnu')
  })
  it('moins de 2 territoires du groupe avec valeur => Inconnu', () => {
    const c = { ...ctx, cohorts: indexCohorts([cohorte(population,'commune',[['22001',100],['22002',null],['22003',null],['22004',null],['29001',5],['29002',1]])]) }
    const groupe = { conditions: { A: { source: { kind:'reference', attribut:'epci', niveau:'commune' }, condition: { kind:'dans', valeurs:['200000001'] } } }, expression:'A', auto:true } as any
    expect(evaluerCondition(rangBase({ kind:'rang-max', rang:1 }, groupe), sur('22001'), c)).toBe('inconnu')
  })
  it('ancetre introuvable => Inconnu', () => {
    const orphelin = { territoire:'99999', type:'commune', nom:'X', epci:'nope', departement:null } as Territoire
    const c = { ...ctx, reference: [...reference, orphelin] }
    const cond: ConditionRang = { kind:'rang', cellule: population, niveauMesure:'epci', groupe:{conditions:{},expression:'',auto:true}, comparaison:{kind:'rang-max',rang:1} }
    expect(evaluerCondition(cond, orphelin, c)).toBe('inconnu')
  })
  it('cellule sans resource => Inconnu', () => {
    const cond = { ...rangBase({ kind:'rang-max', rang:1 }), cellule: { resource:'', coordinates:{} } }
    expect(evaluerCondition(cond, sur('22001'), ctx)).toBe('inconnu')
  })
})

describe('Condition Rang - validation/verbalisation/cellules', () => {
  it('valide une condition saine', () => {
    expect(validerCondition(rangBase({ kind:'top-pourcent', pourcentage:10 }))).toEqual([])
    expect(validerCondition(rangBase({ kind:'rang-min', rang:3 }))).toEqual([])
  })
  it('refuse formes invalides', () => {
    expect(validerCondition(rangBase({ kind:'top-pourcent', pourcentage:0 })).length).toBeGreaterThan(0)
    expect(validerCondition(rangBase({ kind:'top-pourcent', pourcentage:101 })).length).toBeGreaterThan(0)
    expect(validerCondition(rangBase({ kind:'rang-max', rang:0 })).length).toBeGreaterThan(0)
    expect(validerCondition({ ...rangBase({ kind:'rang-max', rang:1 }), niveauMesure: 'nimporte' as any }).length).toBeGreaterThan(0)
  })

  it('cellule absente/null => erreur de validation, pas de throw (Rang)', () => {
    const base = rangBase({ kind: 'rang-max', rang: 1 })
    expect(() => validerCondition({ ...base, cellule: undefined as any })).not.toThrow()
    expect(validerCondition({ ...base, cellule: undefined as any }).length).toBeGreaterThan(0)
    expect(() => validerCondition({ ...base, cellule: null as any })).not.toThrow()
    expect(validerCondition({ ...base, cellule: null as any }).length).toBeGreaterThan(0)
  })

  it('cellule absente/null => erreur de validation, pas de throw (Valeur)', () => {
    const base = { kind: 'valeur' as const, cellule: population, niveauMesure: 'commune' as const, condition: { kind: 'au-moins' as const, valeur: 1 } }
    expect(() => validerCondition({ ...base, cellule: undefined as any })).not.toThrow()
    expect(validerCondition({ ...base, cellule: undefined as any }).length).toBeGreaterThan(0)
    expect(() => validerCondition({ ...base, cellule: null as any })).not.toThrow()
    expect(validerCondition({ ...base, cellule: null as any }).length).toBeGreaterThan(0)
  })
  it('verbalise et expose les cellules lues', () => {
    const cond = rangBase({ kind:'top-pourcent', pourcentage:10 })
    expect(verbaliserCondition(cond, ctx)).toContain('10')
    expect(cellulesLuesCondition(cond)).toEqual([{ cell: population, level: 'commune' }])
  })

  it('valeurLue : moins de 2 valeurs dans le groupe = Inconnu, jamais « rang 1 sur 1 »', () => {
    const groupe = { conditions: { A: { source: { kind:'reference', attribut:'epci', niveau:'commune' }, condition: { kind:'dans', valeurs:['200000001'] } } }, expression:'A', auto:true } as any
    const cond = rangBase({ kind:'rang-max', rang:1 }, groupe)
    const cUnSeul = { ...ctx, cohorts: indexCohorts([cohorte(population,'commune',[['22001',100],['22002',null],['22003',null],['22004',null]])]) }
    // Même cas que l’évaluation Inconnu (« moins de 2 territoires… ») : aucune valeur lue à afficher,
    // le panneau montre alors la seule lecture « Inconnu » (valeurLue null, comme Valeur/Attribut).
    expect(evaluerCondition(cond, sur('22001'), cUnSeul)).toBe('inconnu')
    expect(valeurLueCondition(cond, sur('22001'), cUnSeul)).toBeNull()
    // Groupe à 4 valeurs : le rang lu reste affiché.
    expect(valeurLueCondition(cond, sur('22001'), ctx)).toBe('rang 1 sur 4')
  })

  it('verbalisation : nomme la Cellule, la comparaison (≤/≥ réels), le groupe et le niveau mesuré', () => {
    const groupe = { conditions: { A: { source: { kind:'reference', attribut:'epci', niveau:'commune' }, condition: { kind:'dans', valeurs:['200000001'] } } }, expression:'A', auto:true } as any
    const top = verbaliserCondition(rangBase({ kind:'top-pourcent', pourcentage:10 }, groupe), ctx)
    expect(top).toContain('Population')
    expect(top).toContain('dans les 10 premiers %')
    expect(top).toContain('parmi')
    expect(top).toContain('EPCI X')
    expect(top).toContain('mesurée sur le territoire')

    const rangMax = verbaliserCondition(rangBase({ kind:'rang-max', rang:3 }, groupe), ctx)
    expect(rangMax).toContain('rang ≤ 3')
    expect(rangMax).not.toContain('<=')
    const rangMin = verbaliserCondition(rangBase({ kind:'rang-min', rang:2 }, groupe), ctx)
    expect(rangMin).toContain('rang ≥ 2')
    expect(rangMin).not.toContain('>=')

    // Sans filtre de groupe : le niveau mesuré est toujours nommé (ancêtre compris).
    const ancetre: ConditionRang = { kind:'rang', cellule: population, niveauMesure:'epci', groupe:{conditions:{},expression:'',auto:true}, comparaison:{kind:'rang-max',rang:1} }
    expect(verbaliserCondition(ancetre, ctx)).toContain('mesurée sur son EPCI')
    expect(verbaliserCondition(ancetre, ctx)).not.toContain('parmi')
  })

  it('messages de validation du Rang : accents et symboles réels, jamais l’ASCII du code', () => {
    const base = rangBase({ kind:'rang-max', rang:1 })
    expect(validerCondition({ ...base, comparaison: { kind:'rang-max', rang:0 } })[0]).toContain('≥ 1')
    expect(validerCondition({ ...base, comparaison: { kind:'rang-max', rang:0 } })[0]).not.toContain('>=')
    expect(validerCondition({ ...base, comparaison: { kind:'top-pourcent', pourcentage:10, extra:1 } as any })[0]).toContain('forme fermée')
    expect(validerCondition({ ...base, cellule: { resource:'population', coordinates:{ annee: 2024 } } as any })[0]).toContain('coordonnées')
    expect(validerCondition({ ...base, cellule: { resource:'population', coordinates:{ annee: 2024 } } as any })[0]).toContain('d’une')
    expect(validerCondition({ ...base, cellule: { resource:'', coordinates:{} } })[0]).toContain('publiée')
    expect(validerCondition({ ...base, niveauMesure: 'nimporte' as any })[0]).toContain('Niveau mesuré inconnu')
  })

  it('regleRangSurLabel : nombres formatés en français (séparateur de milliers)', () => {
    expect(regleRangSurLabel(1, 4)).toBe('rang 1 sur 4')
    expect(regleRangSurLabel(1, 1202)).toContain('1')
    expect(regleRangSurLabel(1, 1202)).not.toContain('sur 1202')
    expect(regleRangSurLabel(1, 1202)).toMatch(/sur 1\s+202/)
  })
})


describe('Condition Rang - groupe inparsable => Inconnu', () => {
  it("expression de groupe non parsable (auto=false) => Inconnu, jamais un groupe élargi", () => {
    const cond = rangBase({ kind: 'rang-max', rang: 1 }, {
      conditions: { A: { source: { kind: 'reference', attribut: 'epci', niveau: 'commune' }, condition: { kind: 'dans', valeurs: ['200000001'] } } },
      expression: 'A ET',
      auto: false,
    } as any)
    expect(evaluerCondition(cond, sur('22001'), ctx)).toBe('inconnu')
  })
})

describe('Condition Rang - résolution du groupe partagée évaluateur/éditeur', () => {
  it('candidats au niveau mesuré, passants par le filtre du groupe (absolu puis relatif au focal)', () => {
    const groupeAbsolu = { conditions: { A: { source: { kind:'reference', attribut:'epci', niveau:'commune' }, condition: { kind:'dans', valeurs:['200000001'] } } }, expression:'A', auto:true } as any
    const absolu = resoudreGroupeRang(rangBase({ kind:'rang-max', rang:1 }, groupeAbsolu), ctx)
    expect(absolu.erreur).toBeNull()
    expect(absolu.candidats.map((t) => t.territoire)).toEqual(['22001', '22002', '22003', '22004', '29001', '29002'])
    expect(absolu.passants.map((t) => t.territoire)).toEqual(['22001', '22002', '22003', '22004'])

    const groupeRelatif = { conditions: { A: { source: { kind:'reference', attribut:'epci', niveau:'commune' }, condition: { kind:'dans', valeurs:['@territoire'] } } }, expression:'A', auto:true } as any
    const relatif = resoudreGroupeRang(
      rangBase({ kind:'rang-max', rang:1 }, groupeRelatif),
      { ...ctx, territoireFocal: sur('29001') },
    )
    expect(relatif.passants.map((t) => t.territoire)).toEqual(['29001', '29002'])
  })

  it('expression de groupe inparsable : erreur du parseur partagé, aucun passant élargi', () => {
    const groupe = { conditions: { A: { source: { kind:'reference', attribut:'epci', niveau:'commune' }, condition: { kind:'dans', valeurs:['200000001'] } } }, expression:'A ET', auto:false } as any
    const resolu = resoudreGroupeRang(rangBase({ kind:'rang-max', rang:1 }, groupe), ctx)
    expect(resolu.erreur).toBe(resoudreFiltre(groupe).erreur!.message)
    expect(resolu.passants).toEqual([])
    expect(resolu.candidats).toHaveLength(6)
  })
})

describe('remplacement de cellule (registre)', () => {
  it('valeur : hook du registre -> seuil réinitialisé (frais)', () => {
    const cond: ConditionRang | { kind: 'valeur'; cellule: { resource: string; coordinates: Record<string, string> }; niveauMesure: 'commune'; condition: { kind: 'au-moins'; valeur: number } } = {
      kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1000 },
    }
    const r = remplaceCelluleCondition(cond as never, { resource: 'revenu', coordinates: {} }, 'epci')
    expect(r).toMatchObject({ kind: 'valeur', cellule: { resource: 'revenu', coordinates: {} }, niveauMesure: 'epci' })
    expect(r && 'libre' in r ? r.libre : undefined).toBe(true)
  })

  it('rang (sans hook, défaut structurel) : conserve groupe/comparaison', () => {
    const cond = rangBase({ kind: 'top-pourcent', pourcentage: 10 })
    const r = remplaceCelluleCondition(cond, { resource: 'revenu', coordinates: {} }, 'epci')
    expect(r).toMatchObject({ kind: 'rang', cellule: { resource: 'revenu', coordinates: {} }, niveauMesure: 'epci', comparaison: { kind: 'top-pourcent', pourcentage: 10 } })
    expect(r && r.kind === 'rang' ? r.groupe : undefined).toEqual(cond.groupe)
  })

  it('condition sans cellule : null', () => {
    expect(porteUneCellule({ kind: 'niveau', niveaux: ['commune'] })).toBe(false)
    expect(remplaceCelluleCondition({ kind: 'niveau', niveaux: ['commune'] }, { resource: 'x', coordinates: {} }, 'commune')).toBeNull()
  })
})

describe('Condition Rang - revue', () => {
  it('kind rang dans CONDITION_KINDS et offert comme kind selector', () => {
    expect(CONDITION_KINDS).toContain('rang')
    const d = descripteurCondition('rang')
    expect(d?.libelleKind).toContain('Rang')
    expect(d?.editeur.entreeSelecteur).toBe('kind')
    expect(d?.editeur.defaut().kind).toBe('rang')
  })

  it('refuse groupe invalide, comparaison avec cle extra et expression de groupe inparsable (même refus que l’expression de la Règle)', () => {
    const base = rangBase({ kind:'top-pourcent', pourcentage:10 })
    // groupe mal forme (condition invalide)
    expect(validerCondition({ ...base, groupe: { conditions: { A: { source: { kind:'reference', attribut:'nope', niveau:'commune' }, condition: { kind:'dans', valeurs:['x'] } } }, expression:'A', auto:true } as any }).length).toBeGreaterThan(0)
    // cle extra sur comparaison
    expect(validerCondition({ ...base, comparaison: { kind:'top-pourcent', pourcentage:10, extra:1 } as any }).length).toBeGreaterThan(0)
    // auto=false avec expression inparsable : refusée, avec le message du parseur partagé du Filtre
    // (resoudreFiltre → parserExpressionLettres, le même que resoudreRegle pour la Règle elle-même).
    const groupeInparsable = { conditions: { A: { source: { kind:'reference', attribut:'epci', niveau:'commune' }, condition: { kind:'dans', valeurs:['200000001'] } } }, expression:'A ET', auto:false } as any
    const { erreur } = resoudreFiltre(groupeInparsable)
    expect(erreur).not.toBeNull()
    expect(validerCondition({ ...base, groupe: groupeInparsable })).toContain(erreur!.message)
    // Même expression fautive ignorée en auto (le texte suit les Conditions, jamais parsé tel quel).
    expect(validerCondition({ ...base, groupe: { ...groupeInparsable, auto: true } })).toEqual([])
  })

  it('cellulesLues inclut la cellule classee et les cellules du filtre de groupe (planification)', () => {
    const pop2 = { resource: 'revenu', coordinates: {} }
    const cond: ConditionRang = {
      kind:'rang', cellule: population, niveauMesure:'commune',
      groupe: { conditions: { A: { source: { kind:'cellule', cellule: pop2, niveau:'commune' }, condition: { kind:'au-moins', valeur: 1 } } }, expression:'A', auto:true } as any,
      comparaison: { kind:'top-pourcent', pourcentage:10 },
    }
    const lues = cellulesLuesCondition(cond)
    expect(lues).toEqual(expect.arrayContaining([
      { cell: population, level: 'commune' },
      { cell: pop2, level: 'commune' },
    ]))
    // via cellulesLuesConditions (plan de regle)
    const toutes = cellulesLuesConditions({ A: { condition: cond } })
    expect(toutes.find(l=>l.cell.resource==='population')).toBeTruthy()
    expect(toutes.find(l=>l.cell.resource==='revenu')).toBeTruthy()
  })
})
