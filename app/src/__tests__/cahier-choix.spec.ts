import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { planifierLecturesCritiques } from '@/atelier/acquisition'
import { indexCohorts } from '@/cahier/figure/core/cohortes'
import { parseCahier } from '@/cahier/cahier'
import { CAHIER_SCHEMA_VERSION } from '@/cahier/document'
import { projeterDocumentChoix } from '@/cahier/regles/projectionChoix'
import { contexteEvaluationRegles } from '@/cahier/regles/visibilitePage'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22' } as unknown as Territoire,
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' } as unknown as Territoire,
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null } as unknown as Territoire,
]

const commune = reference[0]!
const region = reference[2]!
const ctx = contexteEvaluationRegles({ reference, cohorts: indexCohorts([]), discovery: [], territoire: commune })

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
    const projete = projeterDocumentChoix(doc, commune, ctx)
    const textes = JSON.stringify(projete)
    expect(textes).toContain('branche-commune')
    expect(textes).not.toContain('branche-sinon')
  })

  it('retombe sur Sinon quand aucune branche ne correspond', () => {
    const projete = projeterDocumentChoix(doc, region, contexteEvaluationRegles({ reference, cohorts: indexCohorts([]), discovery: [], territoire: region }))
    const textes = JSON.stringify(projete)
    expect(textes).toContain('branche-sinon')
    expect(textes).not.toContain('branche-commune')
  })

  it('sans territoire, montre Sinon en Aperçu', () => {
    const projete = projeterDocumentChoix(doc, null, contexteEvaluationRegles({ reference, cohorts: indexCohorts([]), discovery: [], territoire: null }))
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
    const projection = { territoire: commune, ctx }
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
    const plan = planifierLecturesCritiques([page], 'p1', [], 'commune', [], [], { territoire: commune, ctx })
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
