import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { empreintePlanDocument, planifierLecturesCritiques, planifierLecturesPage } from '@/atelier/acquisition'
import { cleIndexCohorte, indexCohorts } from '@/cahier/figure/core/cohortes'
import { parseCahier } from '@/cahier/cahier'
import { CAHIER_SCHEMA_VERSION } from '@/cahier/document'
import { nouveauChoixDoc, projeterDocumentChoix } from '@/cahier/regles/projectionChoix'
import { contexteEvaluationRegles, pagesPourFormat } from '@/cahier/regles/visibilitePage'

import type { Territoire } from '@/payload/types'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22' } as unknown as Territoire,
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' } as unknown as Territoire,
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null } as unknown as Territoire,
]

const commune = reference[0]!
const region = reference[2]!
const ctx = contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: commune })

const conditionsNiveau = (niveaux: string[]) => ({
  A: { condition: { kind: 'niveau', niveaux } },
})

const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const figure = (resource: string) => ({
  type: 'figure',
  attrs: {
    spec: {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource, coordinates: {} } }, display: {}, texts: {},
    },
  },
})

const choixNode = (branches: any[], conditions: any = conditionsNiveau(['commune'])) => ({
  type: 'choix',
  attrs: { conditions },
  content: branches,
})

const branche = (expression: string | undefined, content: any[], nom?: string) => ({
  type: 'branche',
  attrs: { ...(nom ? { nom } : {}), ...(expression !== undefined ? { expression } : {}) },
  content,
})

const docAvecChoix = (choix: any) => ({ type: 'doc', content: [choix] })

function cahierBrut(pages: unknown[]) {
  return { schemaVersion: CAHIER_SCHEMA_VERSION, id: 'c1', title: 'C', pages, territoire: null }
}

describe('Choix (#1632) — validation fermée', () => {
  it('accepte un Choix valide (deux branches, dernière = Sinon)', () => {
    const page = {
      id: 'p1', title: 'P', document: docAvecChoix(choixNode([
        branche('A', [para('si commune')], 'Communes'),
        branche(undefined, [para('sinon')], 'Sinon'),
      ])),
    }
    const r = parseCahier(cahierBrut([page]))
    expect(r.ok).toBe(true)
  })

  it('rejette un Choix sans branche finale « Sinon » (expression sur la dernière)', () => {
    const page = {
      id: 'p1', title: 'P', document: docAvecChoix(choixNode([
        branche('A', [para('a')]),
        branche('A', [para('pas sinon')]),
      ])),
    }
    const r = parseCahier(cahierBrut([page]))
    expect(r.ok).toBe(false)
  })

  it('rejette un Choix imbriqué', () => {
    const inner = choixNode([branche('A', [para('x')]), branche(undefined, [para('y')])])
    const page = {
      id: 'p1', title: 'P', document: docAvecChoix(choixNode([
        branche('A', [inner]),
        branche(undefined, [para('sinon')]),
      ])),
    }
    const r = parseCahier(cahierBrut([page]))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.detail).toContain('type')
  })

  it('rejette une clé inconnue sur le choix', () => {
    const page = {
      id: 'p1', title: 'P', document: { type: 'doc', content: [{ type: 'choix', attrs: { conditions: conditionsNiveau(['commune']), surprise: true }, content: [branche('A', [para('a')]), branche(undefined, [para('s')])] }] },
    }
    const r = parseCahier(cahierBrut([page]))
    expect(r.ok).toBe(false)
  })

  it('rejette un Choix avec une seule branche (Sinon seul)', () => {
    const page = {
      id: 'p1', title: 'P', document: docAvecChoix(choixNode([
        branche(undefined, [para('sinon seul')]),
      ])),
    }
    const r = parseCahier(cahierBrut([page]))
    expect(r.ok).toBe(false)
  })

  it('accepte une Branche au contenu vide ou absent — ADR-0059 décision 5 : « Sinon » peut être vide (règle unique, les deux côtés)', () => {
    const vide = {
      id: 'p1', title: 'P',
      document: docAvecChoix(choixNode([
        { type: 'branche', attrs: { expression: 'A' }, content: [] },
        branche(undefined, [para('sinon')]),
      ])),
    }
    expect(parseCahier(cahierBrut([vide])).ok).toBe(true)

    const absent = {
      id: 'p1', title: 'P',
      document: docAvecChoix(choixNode([
        { type: 'branche', attrs: { expression: 'A' } },
        branche(undefined, [para('sinon')]),
      ])),
    }
    expect(parseCahier(cahierBrut([absent])).ok).toBe(true)

    // Cas ADR-0059 : montrer une Figure sous condition = une Branche + « Sinon » vide.
    const adr = {
      id: 'p1', title: 'P',
      document: docAvecChoix(choixNode([
        branche('A', [figure('fig-adr')]),
        { type: 'branche', attrs: {}, content: [] },
      ])),
    }
    expect(parseCahier(cahierBrut([adr])).ok).toBe(true)
  })

  it('Aperçu : une Branche retenue vide ne rend rien — ni placeholder, ni la Figure de l’autre Branche (H1)', () => {
    // Condition Non pour une commune sur « région » : « Sinon » (vide) est retenue.
    const ctxRegion2 = contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: commune })
    const docRegion = docAvecChoix(choixNode([
      branche('A', [figure('fig-a')]),
      { type: 'branche', attrs: {}, content: [] },
    ], conditionsNiveau(['region']))) as any
    const projete = projeterDocumentChoix(docRegion, commune, ctxRegion2, new Set())
    expect(JSON.stringify(projete)).not.toContain('fig-a')
    expect(JSON.stringify(projete)).not.toContain('Branche vide')
  })

  it('rejette une clé inconnue sur une branche', () => {
    const page = {
      id: 'p1', title: 'P', document: { type: 'doc', content: [{ type: 'choix', attrs: { conditions: conditionsNiveau(['commune']) }, content: [{ type: 'branche', attrs: { expression: 'A', extra: 1 }, content: [para('a')] }, branche(undefined, [para('s')])] }] },
    }
    const r = parseCahier(cahierBrut([page]))
    expect(r.ok).toBe(false)
  })
})

describe('Choix (#1632) — projection / rendu Aperçu', () => {
  const doc = docAvecChoix(choixNode([
    branche('A', [para('branche-commune'), figure('fig-commune')], 'Communes'),
    branche(undefined, [para('branche-sinon'), figure('fig-sinon')], 'Sinon'),
  ])) as any

  it('garde la première branche Oui (commune)', () => {
    const projete = projeterDocumentChoix(doc, commune, ctx, new Set())
    const textes = JSON.stringify(projete)
    expect(textes).toContain('branche-commune')
    expect(textes).not.toContain('branche-sinon')
  })

  it('retombe sur Sinon quand aucune branche ne correspond', () => {
    const projete = projeterDocumentChoix(doc, region, contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: region }), new Set())
    const textes = JSON.stringify(projete)
    expect(textes).toContain('branche-sinon')
    expect(textes).not.toContain('branche-commune')
  })

  it('sans territoire, montre Sinon en Aperçu', () => {
    const projete = projeterDocumentChoix(doc, null, contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: null }), new Set())
    const textes = JSON.stringify(projete)
    expect(textes).toContain('branche-sinon')
    expect(textes).not.toContain('branche-commune')
  })
})

describe('Choix (#1632) — lectures', () => {
  it('ne planifie pas les figures d’une branche non correspondante en vue projetée', () => {
    const page: any = {
      id: 'p1', title: 'P',
      document: docAvecChoix(choixNode([
        branche('A', [figure('fig-commune')]),
        branche(undefined, [figure('fig-sinon')]),
      ])),
    }
    const projection = { territoire: commune, ctx, clesEnVol: new Set<string>() }
    const plan = planifierLecturesCritiques([page], 'p1', [], 'commune', [], [], projection)
    const resources = plan.missing.map((r) => r.cell.resource)
    expect(resources).toContain('fig-commune')
    expect(resources).not.toContain('fig-sinon')
  })

  it('planifie les conditions du Choix (comme une Règle de Page)', () => {
    const population = { resource: 'population', coordinates: {} }
    const conditionsValeur = {
      A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } },
    }
    const page: any = {
      id: 'p1', title: 'P',
      document: docAvecChoix(choixNode([
        branche('A', [para('ok')]),
        branche(undefined, [para('sinon')]),
      ], conditionsValeur)),
    }
    const plan = planifierLecturesCritiques([page], 'p1', [], 'commune', [], [], { territoire: commune, ctx, clesEnVol: new Set<string>() })
    const resources = plan.missing.map((r) => r.cell.resource)
    expect(resources).toContain('population')
  })
})

describe('Choix (#1632) — garde dev-only', () => {
  it('l’UI de Choix n’est chargée que derrière import.meta.env.DEV', () => {
    const src = readFileSync(join(process.cwd(), 'src/views/AtelierView.vue'), 'utf8')
    expect(src).toContain("import.meta.env.DEV ? defineAsyncComponent(() => import('@/atelier/ChoixOutils.vue')) : null")
    // le panneau conditions est partagé, mais son chargement reste gardé
    const wrapper = readFileSync(join(process.cwd(), 'src/atelier/ConditionsPage.vue'), 'utf8')
    expect(wrapper).toContain('chargerComposantConditionsPage')
  })
})


describe('Choix (#1632) - en attente / echec / projection de Format', () => {
  const population = { resource: 'population-1632', coordinates: {} }
  const conditionsValeur = {
    A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } },
  }
  const doc = docAvecChoix(choixNode([
    branche('A', [para('branche-a'), figure('fig-a')]),
    branche(undefined, [para('branche-sinon'), figure('fig-sinon')]),
  ], conditionsValeur)) as any
  const page: any = { id: 'p1', title: 'P', document: doc }
  const clePop = cleIndexCohorte(population as any, 'commune')

  it('en attente (lecture en vol, valeur absente) : aucune branche rendue, aucune figure planifiee', () => {
    const ctxAttente = contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: commune })
    const enVol = new Set([clePop])
    const projete = projeterDocumentChoix(doc, commune, ctxAttente, enVol)
    expect(JSON.stringify(projete)).not.toContain('branche-a')
    expect(JSON.stringify(projete)).not.toContain('branche-sinon')
    const plan = planifierLecturesPage(page, [], 'commune', [], { territoire: commune, ctx: ctxAttente, clesEnVol: enVol })
    const resources = plan.missing.map((r) => r.cell.resource)
    expect(resources).not.toContain('fig-a')
    expect(resources).not.toContain('fig-sinon')
    expect(resources).toContain('population-1632')
  })

  it('resolution : les figures de la branche retenue sont planifiees une seule fois', () => {
    const cohortOk = {
      key: clePop, cell: population as any, level: 'commune',
      availability: { status: 'available' } as any,
      values: [{ territory: '22001', type: 'commune', nom: 'Commune A', value: 10, status: 'measured', sources: [] }] as any,
    }
    const ctxOk = contexteEvaluationRegles({ reference, cohorts: [cohortOk as any], discovery: [], territoire: commune })
    const plan = planifierLecturesPage(page, [cohortOk as any], 'commune', [], { territoire: commune, ctx: ctxOk, clesEnVol: new Set() })
    const resources = plan.missing.map((r) => r.cell.resource)
    expect(resources).toContain('fig-a')
    expect(resources).not.toContain('fig-sinon')
    expect(resources.filter((r) => r === 'fig-a')).toHaveLength(1)
  })

  it('echec regle (pas en vol, valeur absente) : retombe sur Sinon', () => {
    const ctxEchec = contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: commune })
    const projete = projeterDocumentChoix(doc, commune, ctxEchec, new Set())
    expect(JSON.stringify(projete)).toContain('branche-sinon')
    expect(JSON.stringify(projete)).not.toContain('branche-a')
  })

  it('la projection de Format (pagesPourFormat) filtre les pages et projette les Choix', () => {
    const pageMasquee = {
      id: 'p-masquee', title: 'Masquee',
      document: { type: 'doc', content: [para('invisible')] },
      regle: { conditions: { A: { condition: { kind: 'niveau', niveaux: ['region'] } } }, expression: 'A', auto: true },
    }
    const pages = [page, pageMasquee]
    const ctxOk = contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: commune })
    const visibles = pagesPourFormat(pages as any, commune, ctxOk, new Set())
    expect(visibles.map((p) => p.id)).toEqual(['p1'])
    expect(JSON.stringify(visibles[0].document)).toContain('branche-sinon')
    expect(JSON.stringify(visibles[0].document)).not.toContain('branche-a')
  })
})


describe('Choix (#1632) - actions toolbox (document)', () => {
  it('nouveauChoixDoc cree 2 branches dont la derniere est Sinon', () => {
    const n = nouveauChoixDoc([{ type: 'paragraph' }]) as any
    expect(n.type).toBe('choix')
    expect(n.content).toHaveLength(2)
    expect(n.content[0].attrs.expression).toBe('A')
    expect(n.content[1].attrs.expression).toBeUndefined()
  })

  it('mettre sous condition : la figure devient la premiere branche + Sinon vide', () => {
    const fig = figure('x')
    const n = nouveauChoixDoc([fig]) as any
    expect(n.content[0].content[0].type).toBe('figure')
    expect(n.content[1].attrs.expression).toBeUndefined()
    expect(n.content[1].content[0].type).toBe('paragraph')
  })
})

describe('Choix (#1632) - marquage (meme evaluation que la projection)', () => {
  it('territoire commune => branche 1 retenue, region => Sinon, sans territoire => null', async () => {
    const { indexBrancheChoisie, evaluerNoeudChoix } = await import('@/cahier/regles/projectionChoix')
    const doc = docAvecChoix(choixNode([
      branche('A', [para('a')]),
      branche(undefined, [para('sinon')]),
    ])) as any
    const node = doc.content[0]
    const ctxCommune = contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: commune })
    const ctxRegion = contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: region })
    expect(indexBrancheChoisie(node, commune, ctxCommune, new Set())).toBe(0)
    expect(indexBrancheChoisie(node, region, ctxRegion, new Set())).toBe(1)
    expect(indexBrancheChoisie(node, null, ctxCommune, new Set())).toBe(1)
    expect(evaluerNoeudChoix(node, commune, ctxCommune, new Set()).enAttente).toBe(false)
  })

  it('en attente (valeur en vol) => pas de branche choisie (marquage en attente)', async () => {
    const { indexBrancheChoisie, evaluerNoeudChoix } = await import('@/cahier/regles/projectionChoix')
    const population = { resource: 'pop-attente', coordinates: {} }
    const conditionsValeur = { A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 1 } } } }
    const node = choixNode([branche('A', [para('a')]), branche(undefined, [para('s')])], conditionsValeur) as any
    const cle = cleIndexCohorte(population as any, 'commune')
    const ctxAttente = contexteEvaluationRegles({ reference, cohorts: [], discovery: [], territoire: commune })
    expect(evaluerNoeudChoix(node, commune, ctxAttente, new Set([cle]))).toEqual({ indexChoisie: null, enAttente: true })
    expect(indexBrancheChoisie(node, commune, ctxAttente, new Set([cle]))).toBeNull()
  })
})


describe('Choix (#1632) - index des cohortes caché par identité de tableau (item 7)', () => {
  it('même tableau de cohortes => même index (jamais reconstruit par appel)', () => {
    const cohorts: any[] = [{
      key: cleIndexCohorte({ resource: 'population', coordinates: {} }, 'commune'),
      cell: { resource: 'population', coordinates: {} }, level: 'commune',
      availability: { status: 'available' }, values: [],
    }]
    expect(indexCohorts(cohorts)).toBe(indexCohorts(cohorts))
    const ctx1 = contexteEvaluationRegles({ reference, cohorts, discovery: [], territoire: commune })
    const ctx2 = contexteEvaluationRegles({ reference, cohorts, discovery: [], territoire: commune })
    expect(ctx1.cohorts).toBe(ctx2.cohorts)
  })
})

describe('empreintePlanDocument (#1632 J1) — seul ce qui détermine le plan compte', () => {
  const docDeBase = () => ({
    type: 'doc',
    content: [
      { type: 'paragraph', attrs: { textAlign: 'left' }, content: [{ type: 'text', text: 'avant' }] },
      {
        type: 'choix',
        attrs: { conditions: conditionsNiveau(['commune']) },
        content: [
          { type: 'branche', attrs: { nom: 'Communes', expression: 'A' }, content: [figure('fig-a')] },
          { type: 'branche', attrs: { nom: 'Sinon' }, content: [para('sinon')] },
        ],
      },
    ],
  }) as any

  it('alignement, texte, nom de Branche et couleur de Figure ne changent pas l’empreinte', () => {
    const base = empreintePlanDocument(docDeBase())
    const aligne = docDeBase()
    aligne.content[0].attrs.textAlign = 'center'
    aligne.content[0].content[0].text = 'après'
    expect(empreintePlanDocument(aligne)).toBe(base)

    const renomme = docDeBase()
    renomme.content[1].content[0].attrs.nom = 'Autre nom'
    expect(empreintePlanDocument(renomme)).toBe(base)

    const colore = docDeBase()
    colore.content[1].content[0].content[0].attrs.spec.colours = { mark: 'red' }
    expect(empreintePlanDocument(colore)).toBe(base)
  })

  it('une Cellule de Figure, une Condition ou une expression de Branche changent l’empreinte', () => {
    const base = empreintePlanDocument(docDeBase())
    const cellule = docDeBase()
    cellule.content[1].content[0].content[0].attrs.spec.encodings.x.resource = 'fig-autre'
    expect(empreintePlanDocument(cellule)).not.toBe(base)

    const condition = docDeBase()
    condition.content[1].attrs.conditions = conditionsNiveau(['region'])
    expect(empreintePlanDocument(condition)).not.toBe(base)

    const expression = docDeBase()
    expression.content[1].content[0].attrs.expression = 'NON A'
    expect(empreintePlanDocument(expression)).not.toBe(base)
  })
})

describe('Choix (#1632) - vue publiee / plan critique', () => {
  it('ne lit pas une figure de branche non correspondante (plan critique, toutes pages, comme CahierPublieView)', () => {
    const page: any = {
      id: 'p1', title: 'P',
      document: docAvecChoix(choixNode([
        branche('A', [figure('fig-commune')]),
        branche(undefined, [figure('fig-sinon')]),
      ])),
    }
    const projection = { territoire: commune, ctx, clesEnVol: new Set<string>() }
    const plan = planifierLecturesCritiques([page], null, [], 'commune', [], [], projection)
    const resources = plan.missing.map((r) => r.cell.resource)
    expect(resources).toContain('fig-commune')
    expect(resources).not.toContain('fig-sinon')
  })
})
