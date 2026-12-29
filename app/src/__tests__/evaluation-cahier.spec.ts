/**
 * Évaluation du Cahier (#1653, ADR-0060 décisions 7–8, absorbe #1645) : UNE
 * session par (Cahier, territoire) — un état explicite par fait (en cours, lu,
 * échec), des plans dérivés de cet état, une génération qui invalide les
 * réponses tardives, « Réessayer » comme seul nouvel essai, et une seule
 * définition de « en attente » consommée par les Règles de Page.
 */
import { flushPromises } from '@vue/test-utils'
import { effectScope, nextTick, ref, type Ref } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'

import type { AdmittedCohort, CellRef, CelluleLevel, CelluleRefRead } from '@/cellules'
import { CAHIER_SCHEMA_VERSION, type Cahier, type CahierPage } from '@/cahier/cahier'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { CahierFigureSpec } from '@/cahier/figure/types'
import {
  FIGURE_REFERENCE_INDISPONIBLE_TEXT, FIGURE_VALEURS_INDISPONIBLES_TEXT,
} from '@/cahier/content'
import { cleIndexCohorte } from '@/cahier/figure/core/cohortes'
import type { CollectionMasque } from '@/geo/types'
import type { Territoire } from '@/payload/types'
import { useEvaluationCahier } from '@/cahier/evaluation/useEvaluationCahier'
import { contexteEvaluationRegles } from '@/cahier/regles/visibilitePage'
import { useReglesPages } from '@/cahier/regles/useReglesPages'
import type { RegleSpecData } from '@/cahier/regles/types'
import { atelierReferenceFixture } from './helpers/atelierFixtures'

const population = { resource: 'population', coordinates: {} }
const communeA = atelierReferenceFixture.find((t) => t.territoire === '22001')!
const communeC = atelierReferenceFixture.find((t) => t.territoire === '29001')!

interface Differe<T> {
  promesse: Promise<T>
  resoudre: (valeur: T) => void
  rejeter: (erreur: unknown) => void
}

function differe<T>(): Differe<T> {
  let resoudre: (valeur: T) => void = () => undefined
  let rejeter: (erreur: unknown) => void = () => undefined
  const promesse = new Promise<T>((resolve, reject) => { resoudre = resolve; rejeter = reject })
  return { promesse, resoudre, rejeter }
}

const tick = async (): Promise<void> => {
  for (let i = 0; i < 4; i += 1) { await flushPromises(); await nextTick() }
}

const cohorte = (
  cell: CellRef,
  level: CelluleLevel,
  valeurs: Array<readonly [string, number]>,
): AdmittedCohort => ({
  key: cleIndexCohorte(cell, level),
  cell,
  level,
  availability: { status: 'available' },
  values: valeurs.map(([territory, value]) => ({
    territory, type: level, nom: territory, value, status: 'measured', sources: [],
  })),
})

const pagePlain = (id: string, extra: Partial<CahierPage> = {}): CahierPage => ({
  id,
  title: `Page ${id}`,
  document: { type: 'doc', content: [] },
  ...extra,
})

const regleValeur = (seuil: number): RegleSpecData => ({
  conditions: {
    A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: seuil } } },
  },
  expression: 'A',
  auto: false,
})

const regleAttribut = (): RegleSpecData => ({
  conditions: {
    A: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['D1'] } },
  },
  expression: 'A',
  auto: false,
})

const cahierDe = (id: string, pages: CahierPage[], territoireId = '22001'): Cahier => ({
  schemaVersion: CAHIER_SCHEMA_VERSION,
  id,
  title: 'Cahier',
  pages,
  territoire: { type: 'commune', id: territoireId, nom: 'Commune A' },
})

interface FauxChargeurs {
  references: Array<Differe<Territoire[]>>
  catalogues: Array<Differe<FigureDiscoveryResource[]>>
  lectures: Array<{ reads: readonly CelluleRefRead[]; deferred: Differe<AdmittedCohort[]> }>
  contours: Array<{ niveau: string; deferred: Differe<CollectionMasque | null> }>
}

function fauxChargeurs(): FauxChargeurs {
  return { references: [], catalogues: [], lectures: [], contours: [] }
}

let scopes: Array<{ stop: () => void }> = []
afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop()
})

function monterSession(
  cahierRef: Ref<Cahier | null>,
  territoireRef: Ref<Territoire | null>,
  faux: FauxChargeurs,
  modeRef?: Ref<string>,
) {
  const scope = effectScope()
  scopes.push(scope)
  const session = scope.run(() => useEvaluationCahier({
    cahier: () => cahierRef.value,
    territoire: () => territoireRef.value,
    ...(modeRef ? { mode: () => modeRef.value } : {}),
    chargerReference: () => {
      const deferred = differe<Territoire[]>()
      faux.references.push(deferred)
      return deferred.promesse
    },
    chargerCatalogue: () => {
      const deferred = differe<FigureDiscoveryResource[]>()
      faux.catalogues.push(deferred)
      return deferred.promesse
    },
    lireCellules: (reads) => {
      const deferred = differe<AdmittedCohort[]>()
      faux.lectures.push({ reads, deferred })
      return deferred.promesse
    },
    chargerContour: (niveau) => {
      const deferred = differe<CollectionMasque | null>()
      faux.contours.push({ niveau, deferred })
      return deferred.promesse
    },
  }))!
  return session
}

describe('Évaluation du Cahier — en attente ≠ Inconnu (#1645)', () => {
  it('avant toute réponse : la Page à Règle Valeur n’est retirée ni du sommaire ni du Format ; après, elle suit sa Règle', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [
      pagePlain('sans-regle'),
      pagePlain('valeur', { regle: regleValeur(20_000) }),
    ]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)
    const scope = effectScope()
    scopes.push(scope)
    const regles = scope.run(() => useReglesPages({
      pages: () => cahierRef.value?.pages ?? [],
      territoire: () => territoireRef.value,
      contexte: () => contexteEvaluationRegles({
        reference: session.reference.value ?? [],
        cohorts: session.cohorts.value,
        discovery: session.discovery.value ?? [],
        territoire: territoireRef.value,
      }),
      pageEnAttente: (page) => session.pageEnAttente(page),
    }))!

    await tick()
    // Ni la référence, ni le catalogue, ni la Cellule n’ont répondu : la Page
    // garde sa place (jamais retirée pour Inconnu), marquée en attente.
    expect(session.pageEnAttente(cahierRef.value!.pages[1]!)).toBe(true)
    expect(regles.pagesVisibles.value.map((p) => p.id)).toEqual(['sans-regle', 'valeur'])
    expect(regles.estEnAttente('valeur')).toBe(true)

    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()
    expect(faux.lectures).toHaveLength(1)
    // Encore en vol : toujours pas retirée.
    expect(regles.pagesVisibles.value.map((p) => p.id)).toEqual(['sans-regle', 'valeur'])

    // 5 000 < 20 000 : Non définitif — la Page disparaît alors seulement.
    faux.lectures[0]!.deferred.resoudre([cohorte(population, 'commune', [['22001', 5_000], ['22002', 30_000]])])
    await tick()
    expect(session.pageEnAttente(cahierRef.value!.pages[1]!)).toBe(false)
    expect(regles.pagesVisibles.value.map((p) => p.id)).toEqual(['sans-regle'])
    expect(regles.estEnAttente('valeur')).toBe(false)
  })

  it('Condition Attribut avant l’arrivée de la référence : en attente, pas Inconnu', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('attribut', { regle: regleAttribut() })]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    expect(faux.references).toHaveLength(1)
    // La référence n’est pas arrivée : la Règle ne peut pas être jugée.
    expect(session.pageEnAttente(cahierRef.value!.pages[0]!)).toBe(true)
    expect(session.enAttente.value).toBe(true)

    faux.references[0]!.resoudre(atelierReferenceFixture)
    faux.catalogues[0]!.resoudre([])
    await tick()
    // Commune A est D1 : Oui — la Page reste, et l’attente est levée.
    expect(session.pageEnAttente(cahierRef.value!.pages[0]!)).toBe(false)
    expect(session.enAttente.value).toBe(false)
  })
})

describe('Évaluation du Cahier — chaque fait lu une fois', () => {
  it('Figure et Règle sur la même Cellule : une seule lecture, dédupliquée ; les ticks suivants ne relisent pas', async () => {
    const faux = fauxChargeurs()
    const figureSpec: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'autre', coordinates: {} } },
      display: {}, texts: {},
    }
    const pageFigure: CahierPage = {
      id: 'figure',
      title: 'Page figure',
      document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figureSpec } }] },
      regle: regleValeur(1),
    }
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pageFigure]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()

    expect(faux.lectures).toHaveLength(1)
    const reads = faux.lectures[0]!.reads
    const cles = reads.map((r) => `${r.cell.resource}|${r.level}`)
    expect(new Set(cles).size).toBe(cles.length)
    expect(cles).toContain('population|commune')

    // Plusieurs ticks / dérivations sans changement de fait : aucune relecture.
    cahierRef.value = { ...cahierRef.value!, title: 'Cahier renommé' }
    await tick()
    cahierRef.value = { ...cahierRef.value!, pages: [...cahierRef.value!.pages] }
    await tick()
    expect(faux.lectures).toHaveLength(1)

    faux.lectures[0]!.deferred.resoudre([])
    await tick()
    expect(session.etatCellule(population, 'commune')).toBe('lu')
  })

  it('contours : deux consommateurs d’un niveau ⇒ un seul appel à la source, état lu partagé', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('p1')]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    session.demanderContour('communes')
    session.demanderContour('communes')
    await tick()
    expect(faux.contours).toHaveLength(1)
    expect(faux.contours[0]!.niveau).toBe('communes')
    expect(session.etatContour('communes')?.etat).toBe('en-cours')

    const collection: CollectionMasque = { type: 'FeatureCollection', features: [] }
    faux.contours[0]!.deferred.resoudre(collection)
    await tick()
    expect(session.etatContour('communes')).toEqual({ etat: 'lu', valeur: collection })

    // Un consommateur tardif relit depuis l’état, pas depuis la source.
    session.demanderContour('communes')
    await tick()
    expect(faux.contours).toHaveLength(1)
  })
})

describe('Évaluation du Cahier — génération : une réponse tardive ne fusionne jamais', () => {
  it('changement de territoire pendant une lecture : la cohorte de l’ancienne génération est ignorée', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('valeur', { regle: regleValeur(20_000) })]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()
    expect(faux.lectures).toHaveLength(1)

    // Changement de territoire pendant la lecture en vol.
    territoireRef.value = communeC
    await tick()
    expect(faux.lectures).toHaveLength(2)

    // La réponse tardive de l’ancienne génération arrive : jamais fusionnée.
    faux.lectures[0]!.deferred.resoudre([cohorte(population, 'commune', [['29001', 99_000]])])
    await tick()
    expect(session.cohorts.value).toEqual([])
    expect(session.etatCellule(population, 'commune')).toBe('en-cours')

    faux.lectures[1]!.deferred.resoudre([cohorte(population, 'commune', [['29001', 99_000]])])
    await tick()
    expect(session.cohorts.value).toHaveLength(1)
    expect(session.etatCellule(population, 'commune')).toBe('lu')
  })

  it('changement de Cahier pendant une lecture : la réponse tardive est ignorée', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('valeur', { regle: regleValeur(20_000) })]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()
    expect(faux.lectures).toHaveLength(1)

    cahierRef.value = cahierDe('c2', [pagePlain('autre', { regle: regleValeur(1) })])
    await tick()
    faux.lectures[0]!.deferred.resoudre([cohorte(population, 'commune', [['22001', 99_000]])])
    await tick()
    expect(session.cohorts.value).toEqual([])
  })
})

describe('Évaluation du Cahier — échec réglé, « Réessayer » seul nouvel essai', () => {
  it('échec de lecture : un appel, message nommé, aucune relance automatique ; Réessayer relit une fois', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('valeur', { regle: regleValeur(20_000) })]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()
    expect(faux.lectures).toHaveLength(1)

    faux.lectures[0]!.deferred.rejeter(new Error('boom'))
    await tick()
    expect(session.etatCellule(population, 'commune')).toBe('echec')
    expect(session.erreurLectures.value).toBe(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    // Réglé : la Page est évaluée (Inconnu ⇒ absente), plus en attente.
    expect(session.pageEnAttente(cahierRef.value!.pages[0]!)).toBe(false)

    // Aucune relance automatique, même après de nouveaux ticks de dérivation.
    cahierRef.value = { ...cahierRef.value!, pages: [...cahierRef.value!.pages] }
    await tick()
    await tick()
    expect(faux.lectures).toHaveLength(1)

    session.reessayer()
    await tick()
    expect(faux.lectures).toHaveLength(2)
    faux.lectures[1]!.deferred.resoudre([cohorte(population, 'commune', [['22001', 25_000]])])
    await tick()
    expect(session.etatCellule(population, 'commune')).toBe('lu')
    expect(session.erreurLectures.value).toBeNull()
    expect(faux.lectures).toHaveLength(2)
  })

  it('échec de la référence : Attribut réglé (pas en attente), erreur nommée ; Réessayer relit la référence une fois', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('attribut', { regle: regleAttribut() })]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.references[0]!.rejeter(new Error('référence boom'))
    await tick()
    expect(session.erreurReference.value).toBe(FIGURE_REFERENCE_INDISPONIBLE_TEXT)
    expect(session.pageEnAttente(cahierRef.value!.pages[0]!)).toBe(false)

    session.reessayer()
    await tick()
    expect(faux.references).toHaveLength(2)
    faux.references[1]!.resoudre(atelierReferenceFixture)
    faux.catalogues[0]!.resoudre([])
    await tick()
    expect(session.erreurReference.value).toBeNull()
    expect(session.pageEnAttente(cahierRef.value!.pages[0]!)).toBe(false)
  })

  it('brouillon quand le catalogue échoue : la demande se règle (erreur du brouillon), jamais « en cours » bloqué', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('p1')]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    const demande = session.demanderLectures([{ cell: population, level: 'commune' }])
    await tick()
    expect(faux.catalogues).toHaveLength(1)
    faux.catalogues[0]!.rejeter(new Error('catalogue boom'))
    await tick()
    await expect(demande).resolves.toBeUndefined()
    expect(session.brouillonEnChargement.value).toBe(false)
    expect(session.brouillonErreur.value).toBe(FIGURE_VALEURS_INDISPONIBLES_TEXT)
    expect(faux.lectures).toHaveLength(0)
  })

  it('fait inexistant pour le territoire : lu sans cohorte, absent sans message', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('valeur', { regle: regleValeur(20_000) })]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()
    faux.lectures[0]!.deferred.resoudre([])
    await tick()
    expect(session.etatCellule(population, 'commune')).toBe('lu')
    expect(session.erreurLectures.value).toBeNull()
    expect(session.pageEnAttente(cahierRef.value!.pages[0]!)).toBe(false)
  })
})
