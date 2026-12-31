/**
 * Choix — nœud du document, Branches ordonnées, projection (#1657,
 * ADR-0060 décision 6, ADR-0059 décisions 5, 8, 9) : une Branche porte une
 * expression sur les Conditions DU CAHIER (vide = incomplète, jamais Oui,
 * sauf « Sinon ») ; la dernière est « Sinon », toujours présente, pouvant
 * être vide ; jamais de Choix dans un Choix ni dans une cellule de tableau.
 * Aperçu et publié ne montrent que la Branche qui s'applique ; sans
 * territoire, « Sinon » ; branche vide = rien.
 */
import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { effectScope, nextTick } from 'vue'

import { useEvaluationCahier } from '../cahier/evaluation/useEvaluationCahier'
import type { CelluleRefRead } from '@/cellules'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

import DocumentRenderer from '../atelier/DocumentRenderer.vue'

import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'
import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '../cahier/cahier'
import type { ListeConditionsCahier } from '../cahier/conditions/listeCahier'
import { documentInvalidPath, type CahierDocument, type CahierNode } from '../cahier/document'
import { cleIndexCohorte } from '../cahier/figure/core/cohortes'
import type { FigureDiscoveryResource } from '../cahier/figure/discovery'

/** Valeur requise d'une recherche — jamais un `!` (revue r3). */
function requis<T>(valeur: T | null | undefined, message = 'introuvable'): T {
  if (valeur === null || valeur === undefined) throw new Error(message)
  return valeur
}
import {
  evaluerNoeudChoix, lecturesConditionsChoixDoc, nouveauChoixDoc,
  projeterDocumentChoix, specChoixDuNoeud,
} from '../cahier/regles/projectionChoix'
import { contexteEvaluationRegles, type FaitsRegles } from '../cahier/regles/visibilitePage'
import { lecturesReglesChoix, planifierLecturesPage } from '../atelier/acquisition'
import type { CahierPage } from '../cahier/cahier'

const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', epci: '200000001', departement: '22', classe_densite_code: '7', classe_densite_libelle_public: 'Rural dispersé', littoral_code: 'NC' },
  { territoire: '22002', type: 'commune', nom: 'Commune B', epci: '200000001', departement: '22', classe_densite_code: '1', classe_densite_libelle_public: 'Grande ville', littoral_code: 'C' },
  { territoire: '200000001', type: 'epci', nom: 'EPCI X', epci: null, departement: '22' },
  { territoire: '53', type: 'region', nom: 'Bretagne', epci: null, departement: null },
]
const sur = (id: string): Territoire => requis(reference.find((t) => t.territoire === id), `territoire ${id}`)
const commune = sur('22001')
const epci = sur('200000001')

const population = { resource: 'population', coordinates: {} }
const LISTE: ListeConditionsCahier = {
  entrees: {
    A: { condition: { kind: 'niveau', niveaux: ['commune'] } },
    B: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 20_000 } } },
  },
  allouees: 2,
}

function cohorte(cell: { resource: string; coordinates: Record<string, string> }, level: AdmittedCohort['level'], rows: Array<[string, number | null]>): AdmittedCohort {
  return {
    key: cleIndexCohorte(cell, level),
    cell, level,
    availability: { status: 'available' },
    values: rows.map(([territory, value]) => ({
      territory, type: level, nom: territory, value,
      status: value === null ? 'not_available' : 'measured', sources: [],
    })),
  }
}
// 22001 : 5 000 hab. (B = Non) ; 22002 : 30 000 (B = Oui).
const cohorts = [cohorte(population, 'commune', [['22001', 5_000], ['22002', 30_000]])]
const ctx = contexteEvaluationRegles({ reference, cohorts, discovery: [], territoire: commune })
const faitsRegles: FaitsRegles = { referenceReglee: true, celluleReglee: () => true }

const texte = (t: string): CahierNode => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
const docAvecChoix = (branches: CahierNode[]): CahierDocument => ({
  type: 'doc',
  content: [texte('Avant'), { type: 'choix', content: branches }, texte('Après')],
})
const branche = (attrs: Record<string, unknown> | undefined, content: CahierNode[] = [texte('Branche')]): CahierNode => ({
  type: 'branche',
  ...(attrs ? { attrs } : {}),
  content,
})

describe('Choix — validateur du document (structure fermée)', () => {
  it('un Choix à deux Branches puis « Sinon » vide est valide, attributs absents ou null', () => {
    expect(documentInvalidPath(docAvecChoix([
      branche({ expression: 'A' }),
      branche(undefined, []),
    ]))).toBeNull()
    expect(documentInvalidPath(docAvecChoix([
      branche({ nom: null, expression: null }),
      branche({ nom: 'Sinon', expression: null }, []),
    ]))).toBeNull()
  })

  it('une seule Branche (pas de « Sinon ») est refusée ; aucune aussi', () => {
    expect(documentInvalidPath(docAvecChoix([branche({ expression: 'A' })]))).not.toBeNull()
    expect(documentInvalidPath(docAvecChoix([]))).not.toBeNull()
  })

  it('« Sinon » avec une expression présente est refusée, vide comprise', () => {
    expect(documentInvalidPath(docAvecChoix([
      branche({ expression: 'A' }),
      branche({ expression: 'B' }),
    ]))).not.toBeNull()
    expect(documentInvalidPath(docAvecChoix([
      branche({ expression: 'A' }),
      branche({ expression: '' }),
    ]))).not.toBeNull()
  })

  it('une Branche hors « Sinon » sans expression (incomplète) est structurellement lisible', () => {
    expect(documentInvalidPath(docAvecChoix([
      branche({ expression: null }),
      branche(undefined, []),
    ]))).toBeNull()
  })

  it('un Choix dans un Choix est refusé ; une Branche hors Choix aussi', () => {
    const imbrique = docAvecChoix([
      branche({ expression: 'A' }, [{ type: 'choix', content: [branche({ expression: 'A' }), branche(undefined, [])] }]),
      branche(undefined, []),
    ])
    expect(documentInvalidPath(imbrique)).not.toBeNull()
    expect(documentInvalidPath({ type: 'doc', content: [branche({ expression: 'A' })] })).not.toBeNull()
  })

  it('un Choix dans une cellule de tableau est refusé', () => {
    const doc: CahierDocument = {
      type: 'doc',
      content: [{
        type: 'table',
        content: [{
          type: 'tableRow',
          content: [{
            type: 'tableCell',
            content: [{ type: 'choix', content: [branche({ expression: 'A' }), branche(undefined, [])] }],
          }],
        }],
      }],
    }
    expect(documentInvalidPath(doc)).not.toBeNull()
  })

  it('un tableau DANS une Branche reste valide (une Branche tient ce qu’une Page tient, sans Choix)', () => {
    const doc = docAvecChoix([
      branche({ expression: 'A' }, [{
        type: 'table',
        content: [{
          type: 'tableRow',
          content: [{ type: 'tableCell', content: [texte('Cellule')] }],
        }],
      }]),
      branche(undefined, []),
    ])
    expect(documentInvalidPath(doc)).toBeNull()
  })

  it('attributs fermés : nom trop long, expression trop longue ou clé inconnue refusés', () => {
    expect(documentInvalidPath(docAvecChoix([
      branche({ nom: 'x'.repeat(121), expression: 'A' }),
      branche(undefined, []),
    ]))).not.toBeNull()
    expect(documentInvalidPath(docAvecChoix([
      branche({ nom: 3, expression: 'A' }),
      branche(undefined, []),
    ]))).not.toBeNull()
    expect(documentInvalidPath(docAvecChoix([
      branche({ expression: 'A', conditions: {} }),
      branche(undefined, []),
    ]))).not.toBeNull()
    expect(documentInvalidPath({
      type: 'doc',
      content: [{ type: 'choix', attrs: { conditions: {} }, content: [branche({ expression: 'A' }), branche(undefined, [])] }],
    })).not.toBeNull()
  })
})

describe('Choix — stockage (parseCahier, aller-retour identique)', () => {
  const cahierAvec = (doc: CahierDocument, conditions: ListeConditionsCahier = LISTE): Cahier => ({
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'cahier-choix',
    title: 'Cahier',
    conditions,
    pages: [{ id: 'page-1', title: 'Page', document: doc }],
  })

  it('un Cahier porteur d’un Choix se relit et se réécrit à l’identique', () => {
    const cahier = cahierAvec(docAvecChoix([
      branche({ expression: 'A ET B' }, [texte('Cas A et B')]),
      branche({ nom: 'Communes', expression: 'A' }, [texte('Communes')]),
      branche(undefined, []),
    ]))
    const relu = parseCahier(JSON.parse(JSON.stringify(cahier)))
    expect(relu.ok).toBe(true)
    if (!relu.ok) return
    expect(relu.cahier).toEqual(cahier)
    const reluBis = parseCahier(JSON.parse(JSON.stringify(relu.cahier)))
    expect(reluBis.ok && reluBis.cahier).toEqual(cahier)
  })

  it('une expression de Branche illisible, lettre absente ou Condition relative refuse le fichier', () => {
    for (const expression of ['A ET', 'Z', 'C']) {
      const liste: ListeConditionsCahier = expression === 'C'
        ? { entrees: { ...LISTE.entrees, C: { condition: { kind: 'attribut', attribut: 'epci', niveauMesure: 'commune', valeurs: ['@territoire'] } } }, allouees: 3 }
        : LISTE
      const relu = parseCahier(cahierAvec(docAvecChoix([
        branche({ expression }),
        branche(undefined, []),
      ]), liste))
      expect(relu.ok).toBe(false)
    }
  })

  it('une Branche incomplète (expression vide) se stocke : elle ne s’appliquera jamais', () => {
    const relu = parseCahier(cahierAvec(docAvecChoix([
      branche({ expression: '' }),
      branche(undefined, []),
    ])))
    expect(relu.ok).toBe(true)
  })
})

describe('Choix — projection pour l’Aperçu et le publié', () => {
  const doc = docAvecChoix([
    branche({ expression: 'B' }, [texte('Grosse commune')]),
    branche({ expression: 'A' }, [texte('Commune')]),
    branche(undefined, [texte('Autre cas')]),
  ])

  it('specChoixDuNoeud lit nom et expression des Branches, sans Conditions locales', () => {
    const noeud = requis(doc.content?.[1], 'nœud choix')
    expect(specChoixDuNoeud(noeud)).toEqual({
      branches: [
        { expression: 'B' },
        { expression: 'A' },
        {},
      ],
    })
  })

  it('la première Branche Oui gagne ; le document projeté ne porte plus aucun Choix', () => {
    const projete = projeterDocumentChoix(doc, commune, ctx, LISTE, faitsRegles)
    expect(JSON.stringify(projete)).not.toContain('"choix"')
    expect(JSON.stringify(projete)).toContain('Commune')
    expect(JSON.stringify(projete)).not.toContain('Grosse commune')
    expect(JSON.stringify(projete)).not.toContain('Autre cas')
    // Le document d'origine n'est jamais muté.
    expect(JSON.stringify(doc)).toContain('"choix"')
  })

  it('un territoire où B est Oui voit la première Branche', () => {
    const communeB = sur('22002')
    const ctxB = contexteEvaluationRegles({ reference, cohorts, discovery: [], territoire: communeB })
    const projete = projeterDocumentChoix(doc, communeB, ctxB, LISTE, faitsRegles)
    expect(JSON.stringify(projete)).toContain('Grosse commune')
  })

  it('aucune Branche Oui : « Sinon » ; sans territoire : « Sinon » aussi', () => {
    const ctxEpci = contexteEvaluationRegles({ reference, cohorts, discovery: [], territoire: epci })
    expect(JSON.stringify(projeterDocumentChoix(doc, epci, ctxEpci, LISTE, faitsRegles))).toContain('Autre cas')
    const ctxSans = contexteEvaluationRegles({ reference: [], cohorts: [], discovery: [], territoire: null })
    expect(JSON.stringify(projeterDocumentChoix(doc, null, ctxSans, LISTE))).toContain('Autre cas')
  })

  it('Branche « Sinon » vide : rien ne paraît à sa place', () => {
    const docVide = docAvecChoix([
      branche({ expression: 'A' }, [texte('Commune')]),
      branche(undefined, []),
    ])
    const projete = projeterDocumentChoix(docVide, epci, contexteEvaluationRegles({ reference, cohorts, discovery: [], territoire: epci }), LISTE, faitsRegles)
    expect(projete.content?.map((n) => n.type)).toEqual(['paragraph', 'paragraph'])
  })

  it('faits des Conditions pas encore réglés : rien n’est décidé (ni Branche, ni « Sinon »)', () => {
    const faitsEnCours: FaitsRegles = { referenceReglee: true, celluleReglee: () => false }
    const projete = projeterDocumentChoix(doc, commune, ctx, LISTE, faitsEnCours)
    expect(projete.content?.map((n) => n.type)).toEqual(['paragraph', 'paragraph'])
    const noeud = requis(doc.content?.[1], 'nœud choix')
    expect(evaluerNoeudChoix(noeud, commune, ctx, LISTE, faitsEnCours)).toMatchObject({ enAttente: true, indexChoisie: null })
  })

  it('une Branche incomplète (expression vide) ne gagne jamais, même « Sinon » renommée ne s’évalue pas', () => {
    const docIncomplet = docAvecChoix([
      branche({}, [texte('Jamais')]),
      branche({ nom: 'Repli', expression: 'A' }, [texte('Repli')]),
    ])
    const projete = projeterDocumentChoix(docIncomplet, commune, ctx, LISTE, faitsRegles)
    expect(JSON.stringify(projete)).toContain('Repli')
    expect(JSON.stringify(projete)).not.toContain('Jamais')
  })

  it('les lectures des Conditions d’un document couvrent toutes les Branches hors « Sinon »', () => {
    const lectures = lecturesConditionsChoixDoc(doc, LISTE)
    expect(lectures).toEqual([{ cell: population, level: 'commune' }])
  })

  it('plan de lecture : seules les Figures de la Branche appliquée sont lues, jamais celles des autres Branches', () => {
    const figureDe = (resource: string) => ({
      type: 'figure',
      attrs: {
        spec: {
          prereglage: 'nuage', mark: 'point',
          rows: { kind: 'level', level: 'commune' },
          encodings: { x: { resource, coordinates: {} } },
          display: {}, texts: {},
        },
      },
    })
    const page: CahierPage = {
      id: 'page-1',
      title: 'Page',
      document: {
        type: 'doc',
        content: [{
          type: 'choix',
          content: [
            { type: 'branche', attrs: { expression: 'A' }, content: [figureDe('res-commune')] },
            { type: 'branche', content: [figureDe('res-sinon')] },
          ],
        }],
      },
    }
    const discovery: FigureDiscoveryResource[] = [
      { resource_id: 'res-commune', label: 'Ressource commune', unit: '', allowed_levels: ['commune'] },
      { resource_id: 'res-sinon', label: 'Ressource sinon', unit: '', allowed_levels: ['commune'] },
    ]
    const planCommune = planifierLecturesPage(page, [], 'commune', discovery, LISTE, {
      territoire: commune, reference, faits: faitsRegles,
    })
    expect(planCommune.missing.map((r) => r.cell.resource)).toContain('res-commune')
    expect(planCommune.missing.map((r) => r.cell.resource)).not.toContain('res-sinon')
    const planRegion = planifierLecturesPage(page, [], 'region', discovery, LISTE, {
      territoire: sur('53'), reference, faits: faitsRegles,
    })
    expect(planRegion.missing.map((r) => r.cell.resource)).toContain('res-sinon')
    expect(planRegion.missing.map((r) => r.cell.resource)).not.toContain('res-commune')
    // Les Conditions des Branches, elles, sont toujours au plan (il faut les lire pour savoir) :
    // la Branche B (Valeur) du document de projection lit la Cellule population.
    expect(lecturesReglesChoix(page, LISTE)).toEqual([])
    expect(lecturesReglesChoix({ ...page, document: doc }, LISTE).map((r) => r.cell.resource)).toEqual(['population'])
  })

  it('Aperçu (DocumentRenderer) : seule la Branche appliquée paraît, comme dans le document projeté', () => {
    const props = {
      document: doc,
      reference,
      cohorts,
      discovery: [],
      territoire: commune,
      conditionsDuCahier: LISTE,
      faitsRegles,
    }
    const w = mount(DocumentRenderer, { props })
    expect(w.text()).toContain('Commune')
    expect(w.text()).not.toContain('Grosse commune')
    expect(w.text()).not.toContain('Autre cas')
    expect(w.findAll('[data-choix-onglet]')).toHaveLength(0)
    const wRegion = mount(DocumentRenderer, { props: { ...props, territoire: sur('53') } })
    expect(wRegion.text()).toContain('Autre cas')
    w.unmount()
    wRegion.unmount()
  })

  it('Évaluation composée : les ressources d’une Branche qui ne s’applique pas ne sont jamais lues', async () => {
    const figureDe = (resource: string) => ({
      type: 'figure',
      attrs: {
        spec: {
          prereglage: 'nuage', mark: 'point',
          rows: { kind: 'level', level: 'commune' },
          encodings: { x: { resource, coordinates: {} } },
          display: {}, texts: {},
        },
      },
    })
    const cahierCompose: Cahier = {
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'cahier-choix-compose',
      title: 'Cahier',
      territoire: { type: 'commune', id: '22001', nom: 'Commune A' },
      conditions: LISTE,
      pages: [{
        id: 'page-1',
        title: 'Page',
        document: {
          type: 'doc',
          content: [{
            type: 'choix',
            content: [
              { type: 'branche', attrs: { expression: 'A' }, content: [figureDe('res-commune')] },
              { type: 'branche', content: [figureDe('res-sinon')] },
            ],
          }],
        },
      }],
    }
    const discoveryCompose: FigureDiscoveryResource[] = [
      { resource_id: 'res-commune', label: 'Ressource commune', unit: '', allowed_levels: ['commune'] },
      { resource_id: 'res-sinon', label: 'Ressource sinon', unit: '', allowed_levels: ['commune'] },
    ]
    const lectures: CelluleRefRead[][] = []
    const scope = effectScope()
    const session = scope.run(() => useEvaluationCahier({
      cahier: () => cahierCompose,
      territoire: () => requis(atelierReferenceFixture.find((t) => t.territoire === '22001'), 'commune fixture'),
      chargerReference: async () => atelierReferenceFixture,
      chargerCatalogue: async () => discoveryCompose,
      lireCellules: async (reads) => {
        lectures.push([...reads])
        return reads.map((r) => cohorte(r.cell, r.level, []))
      },
    }))
    if (!session) throw new Error('session non créée')
    // Laisse le plan dériver et se régler complètement.
    for (let i = 0; i < 8; i += 1) { await flushPromises(); await nextTick() }
    const ressourcesLues = lectures.flatMap((lot) => lot.map((r) => r.cell.resource))
    expect(ressourcesLues).toContain('res-commune')
    expect(ressourcesLues).not.toContain('res-sinon')
    expect(session.enAttente.value).toBe(false)
    scope.stop()
  })

  it('nouveauChoixDoc : deux Branches, la seconde « Sinon » vide, document valide', () => {
    const noeud = nouveauChoixDoc([texte('Texte sous condition')])
    const docNeuf: CahierDocument = { type: 'doc', content: [noeud] }
    expect(documentInvalidPath(docNeuf)).toBeNull()
    expect(specChoixDuNoeud(noeud)).toEqual({ branches: [{}, {}] })
  })
})
