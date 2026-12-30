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
  EVALUATION_CATALOGUE_ECHEC_TEXT, EVALUATION_REFERENCE_ECHEC_TEXT, EVALUATION_REGLE_ECHEC_TEXT,
  FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT, FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT,
  FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT, FIGURE_VALEURS_INDISPONIBLES_TEXT,
} from '@/cahier/content'
import { cleIndexCohorte } from '@/cahier/figure/core/cohortes'
import type { CollectionMasque } from '@/geo/types'
import type { Territoire } from '@/payload/types'
import { useEvaluationCahier } from '@/cahier/evaluation/useEvaluationCahier'
import { contexteEvaluationRegles } from '@/cahier/regles/visibilitePage'
import { useReglesPages } from '@/cahier/regles/useReglesPages'
import {
  LISTE_CONDITIONS_VIDE, resoudreSpecFigure, type ListeConditionsCahier,
} from '@/cahier/conditions/listeCahier'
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

const listeValeur = (seuil: number): ListeConditionsCahier => ({
  entrees: { A: { condition: { kind: 'valeur', cellule: population, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: seuil } } } },
  allouees: 1,
})

const LISTE_ATTRIBUT: ListeConditionsCahier = {
  entrees: { A: { condition: { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['D1'] } } },
  allouees: 1,
}

const cahierDe = (
  id: string, pages: CahierPage[], territoireId = '22001', conditions?: ListeConditionsCahier,
): Cahier => ({
  schemaVersion: CAHIER_SCHEMA_VERSION,
  id,
  title: 'Cahier',
  pages,
  territoire: { type: 'commune', id: territoireId, nom: 'Commune A' },
  ...(conditions ? { conditions } : {}),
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
      pagePlain('valeur', { regle: 'A' }),
    ], '22001', listeValeur(20_000)))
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
        conditions: cahierRef.value?.conditions ?? LISTE_CONDITIONS_VIDE,
      }),
      conditions: () => cahierRef.value?.conditions ?? LISTE_CONDITIONS_VIDE,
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
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('attribut', { regle: 'A' })], '22001', LISTE_ATTRIBUT))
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
      regle: 'A',
    }
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pageFigure], '22001', listeValeur(1)))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()

    // Une lecture par ressource (isolation des échecs), mais chaque fait une
    // seule fois au total : les clés lues sont uniques, figure et Règle confondues.
    const cles = faux.lectures.flatMap((appel) => appel.reads.map((r) => `${r.cell.resource}|${r.level}`))
    expect(new Set(cles).size).toBe(cles.length)
    expect(cles).toContain('population|commune')
    expect(cles).toContain('autre|commune')

    // Plusieurs ticks / dérivations sans changement de fait : aucune relecture.
    const appelsAvant = faux.lectures.length
    cahierRef.value = { ...cahierRef.value!, title: 'Cahier renommé' }
    await tick()
    cahierRef.value = { ...cahierRef.value!, pages: [...cahierRef.value!.pages] }
    await tick()
    expect(faux.lectures).toHaveLength(appelsAvant)

    for (const appel of faux.lectures) appel.deferred.resoudre([])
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
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('valeur', { regle: 'A' })], '22001', listeValeur(20_000)))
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
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('valeur', { regle: 'A' })], '22001', listeValeur(20_000)))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()
    expect(faux.lectures).toHaveLength(1)

    cahierRef.value = cahierDe('c2', [pagePlain('autre', { regle: 'A' })], '22001', listeValeur(1))
    await tick()
    faux.lectures[0]!.deferred.resoudre([cohorte(population, 'commune', [['22001', 99_000]])])
    await tick()
    expect(session.cohorts.value).toEqual([])
  })

  it('matérialisation d’une copie en référence (nouvel id, mêmes Pages) : les faits lus sont portés, rien n’est relu (#1653 revue item 4)', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c-publie', [pagePlain('valeur', { regle: 'A' })], '22001', listeValeur(20_000)))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()
    faux.lectures[0]!.deferred.resoudre([cohorte(population, 'commune', [['22001', 25_000]])])
    await tick()
    expect(session.cohorts.value).toHaveLength(1)

    // Première édition de la copie : nouvel id, contenu identique
    // (`materialiserCopie`, publication.ts) — les faits ne repartent pas.
    cahierRef.value = cahierDe('c-materiel', cahierRef.value!.pages, '22001', listeValeur(20_000))
    await tick()
    expect(session.cohorts.value).toHaveLength(1)
    expect(session.etatCellule(population, 'commune')).toBe('lu')
    expect(faux.lectures).toHaveLength(1)
  })
})

describe('Évaluation du Cahier — échec réglé, « Réessayer » seul nouvel essai', () => {
  it('échec de lecture : un appel, message nommé, aucune relance automatique ; Réessayer relit une fois', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('valeur', { regle: 'A' })], '22001', listeValeur(20_000)))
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
    // L'échec d'une Cellule de Règle est nommé comme tel (#1653 revue item 2).
    expect(session.erreurLectures.value).toBe(EVALUATION_REGLE_ECHEC_TEXT)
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
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('attribut', { regle: 'A' })], '22001', LISTE_ATTRIBUT))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.references[0]!.rejeter(new Error('référence boom'))
    await tick()
    expect(session.erreurReference.value).toBe(EVALUATION_REFERENCE_ECHEC_TEXT)
    expect(session.erreurLectures.value).toBe(EVALUATION_REFERENCE_ECHEC_TEXT)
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

  it('brouillon quand le catalogue échoue : sa lecture part quand même, se règle en échec nommé, jamais « en cours » bloqué', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('p1')]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    const demande = session.demanderLectures([{ cell: population, level: 'commune' }])
    await tick()
    expect(faux.catalogues).toHaveLength(1)
    faux.catalogues[0]!.rejeter(new Error('catalogue boom'))
    await tick()
    // La Cellule du brouillon ne dépend pas de la découverte : elle est lue.
    expect(faux.lectures).toHaveLength(1)
    faux.lectures[0]!.deferred.rejeter(new Error('lecture boom'))
    await tick()
    await expect(demande).resolves.toBeUndefined()
    expect(session.brouillonEnChargement.value).toBe(false)
    expect(session.brouillonErreur.value).toBe(EVALUATION_REGLE_ECHEC_TEXT)
  })

  it('catalogue en échec : la Cellule de la Règle se règle (jamais en attente bloqué), Réessayer relit le catalogue puis planifie (#1653 revue item 1)', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('valeur', { regle: 'A' })], '22001', listeValeur(20_000)))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)
    const page = cahierRef.value!.pages[0]!

    await tick()
    faux.references[0]!.resoudre(atelierReferenceFixture)
    faux.catalogues[0]!.rejeter(new Error('catalogue boom'))
    await tick()

    // La lecture de la Règle part malgré le catalogue en échec ; en vol, la
    // Page est encore en attente — mais l'échec du catalogue est nommé.
    expect(faux.lectures).toHaveLength(1)
    expect(session.erreurLectures.value).toBe(EVALUATION_CATALOGUE_ECHEC_TEXT)
    expect(session.pageEnAttente(page)).toBe(true)

    faux.lectures[0]!.deferred.resoudre([cohorte(population, 'commune', [['22001', 5_000]])])
    await tick()
    // Réglée : plus d'attente bloquée à côté de l'erreur.
    expect(session.pageEnAttente(page)).toBe(false)
    expect(session.enAttente.value).toBe(false)

    session.reessayer()
    await tick()
    expect(faux.catalogues).toHaveLength(2)
    faux.catalogues[1]!.resoudre([])
    await tick()
    expect(session.erreurLectures.value).toBeNull()
    expect(session.pageEnAttente(page)).toBe(false)
    // Le fait lu n'est pas relu : le catalogue reparti suffit.
    expect(faux.lectures).toHaveLength(1)
  })

  it('catalogue en échec : les faits de figure se règlent en échec-dépendance, Réessayer les planifie normalement', async () => {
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
    }
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pageFigure]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.references[0]!.resoudre(atelierReferenceFixture)
    faux.catalogues[0]!.rejeter(new Error('catalogue boom'))
    await tick()

    expect(session.etatCellule(population, 'commune')).toBe('echec')
    expect(session.etatCellule({ resource: 'autre', coordinates: {} }, 'commune')).toBe('echec')
    expect(session.enAttente.value).toBe(false)
    expect(session.erreurLectures.value).toBe(EVALUATION_CATALOGUE_ECHEC_TEXT)
    expect(faux.lectures).toHaveLength(0)

    session.reessayer()
    await tick()
    expect(faux.catalogues).toHaveLength(2)
    faux.catalogues[1]!.resoudre([])
    await tick()
    expect(faux.lectures.length).toBeGreaterThan(0)
    for (const appel of faux.lectures) appel.deferred.resoudre([])
    await tick()
    expect(session.etatCellule(population, 'commune')).toBe('lu')
    expect(session.erreurLectures.value).toBeNull()
  })

  it('Règle sur R qui réussit, figure sur F qui échoue : la Règle se règle, seule la figure est en échec nommé, Réessayer ne relit que F (#1653 revue figure)', async () => {
    const faux = fauxChargeurs()
    const figureSpec: CahierFigureSpec = {
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'autre', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
      display: {}, texts: {},
    }
    const pageFigure: CahierPage = {
      id: 'figure',
      title: 'Page figure',
      document: { type: 'doc', content: [{ type: 'figure', attrs: { spec: figureSpec } }] },
      regle: 'A',
    }
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pageFigure], '22001', listeValeur(20_000)))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()

    const appelPopulation = faux.lectures.find((a) => a.reads.some((r) => r.cell.resource === 'population'))!
    const appelAutre = faux.lectures.find((a) => a.reads.some((r) => r.cell.resource === 'autre'))!
    appelAutre.deferred.rejeter(new Error('boom figure'))
    appelPopulation.deferred.resoudre([cohorte(population, 'commune', [['22001', 25_000]])])
    await tick()

    // La Règle (population) est lue et réglée : la Page n'est pas en attente.
    expect(session.etatCellule(population, 'commune')).toBe('lu')
    expect(session.pageEnAttente(pageFigure)).toBe(false)
    // Seule la figure est en échec, nommé côté figure — pas au niveau page.
    expect(session.etatCellule({ resource: 'autre', coordinates: {} }, 'commune')).toBe('echec')
    // Une lecture en échec se répare en relisant : « Réessayer » est offert.
    expect(session.erreurFigure(resoudreSpecFigure(figureSpec, LISTE_CONDITIONS_VIDE)))
      .toEqual({ message: FIGURE_VALEURS_INDISPONIBLES_TEXT, reessayable: true })
    expect(session.erreurLectures.value).toBeNull()

    const appelsAvant = faux.lectures.length
    session.reessayer()
    await tick()
    const nouveaux = faux.lectures.slice(appelsAvant)
    expect(nouveaux).toHaveLength(1)
    expect(nouveaux[0]!.reads.map((r) => r.cell.resource)).toEqual(['autre'])
    nouveaux[0]!.deferred.resoudre([])
    await tick()
    expect(session.erreurFigure(resoudreSpecFigure(figureSpec, LISTE_CONDITIONS_VIDE))).toBeNull()
    expect(session.erreurLectures.value).toBeNull()
  })

  it('échec d’une Cellule de figure : le message nomme les valeurs de la figure, pas la règle (#1653 revue item 2)', async () => {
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
    }
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pageFigure]))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)

    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()
    faux.lectures[0]!.deferred.rejeter(new Error('boom figure'))
    await tick()
    // L'échec de figure ne remonte pas au message de page : il est porté par la figure.
    expect(session.erreurFigure(resoudreSpecFigure(figureSpec, LISTE_CONDITIONS_VIDE)))
      .toEqual({ message: FIGURE_VALEURS_INDISPONIBLES_TEXT, reessayable: true })
    expect(session.erreurLectures.value).toBeNull()
  })

  it('filtre irrésoluble : erreurFigure nomme la condition manquante, jamais un élargissement (#1654 revue)', async () => {
    const faux = fauxChargeurs()
    const pageFigure: CahierPage = {
      id: 'figure', title: 'Page figure',
      document: {
        type: 'doc',
        content: [{
          type: 'figure',
          attrs: {
            spec: {
              prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
              encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
              display: {}, texts: {},
            },
          },
        }],
      },
    }
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pageFigure], '22001', listeValeur(20_000)))
    const territoireRef = ref<Territoire | null>(communeA)
    const session = monterSession(cahierRef, territoireRef, faux)
    await tick()
    faux.catalogues[0]!.resoudre([])
    faux.references[0]!.resoudre(atelierReferenceFixture)
    await tick()
    for (const appel of faux.lectures) appel.deferred.resoudre([])
    await tick()

    const specDe = (filtre: string): CahierFigureSpec => ({
      prereglage: 'nuage', mark: 'point', rows: { kind: 'level', level: 'commune' },
      encodings: { x: { resource: 'population', coordinates: {} }, y: { resource: 'population', coordinates: {} } },
      display: {}, texts: {}, filtre,
    })
    // Une erreur de DÉFINITION ne se répare pas en relisant : jamais « Réessayer »,
    // un message distinct par cause, chacun renvoyant à l'ouverture du filtre.
    // Lettre absente de la liste.
    expect(session.erreurFigure(resoudreSpecFigure(specDe('Z'), listeValeur(20_000))))
      .toEqual({ message: FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT, reessayable: false })
    // Condition de niveau utilisée dans un filtre de population.
    const listeNiveau: ListeConditionsCahier = {
      entrees: { A: { condition: { kind: 'niveau', niveaux: ['commune'] } } },
      allouees: 1,
    }
    expect(session.erreurFigure(resoudreSpecFigure(specDe('A'), listeNiveau)))
      .toEqual({ message: FIGURE_FILTRE_CONDITION_NIVEAU_FIGURE_TEXT, reessayable: false })
    // Expression illisible (opérateur pendant) sur une liste qui définit A.
    expect(session.erreurFigure(resoudreSpecFigure(specDe('A ET'), listeValeur(20_000))))
      .toEqual({ message: FIGURE_FILTRE_EXPRESSION_ILLISIBLE_TEXT, reessayable: false })
    // Segment de Barres au filtre irrésoluble : même loi que le filtre de figure.
    const specBarres: CahierFigureSpec = {
      prereglage: 'barres', mark: 'bar', rows: { kind: 'level', level: 'commune' },
      encodings: { colour: { kind: 'source', par: 'territoire' } }, display: {}, texts: {},
      bars: {
        bars: [{ barres: [{ segments: [{ cell: { resource: 'population', coordinates: {} }, territory: { kind: 'cahier' }, filtre: 'Z' }] }] }],
        orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
      },
    }
    expect(session.erreurFigure(resoudreSpecFigure(specBarres, listeValeur(20_000))))
      .toEqual({ message: FIGURE_FILTRE_CONDITION_MANQUANTE_TEXT, reessayable: false })
    // Filtre résoluble : aucune erreur de filtre, lecture saine.
    expect(session.erreurFigure(resoudreSpecFigure(specDe('A'), listeValeur(20_000)))).toBeNull()
  })

  it('fait inexistant pour le territoire : lu sans cohorte, absent sans message', async () => {
    const faux = fauxChargeurs()
    const cahierRef = ref<Cahier | null>(cahierDe('c1', [pagePlain('valeur', { regle: 'A' })], '22001', listeValeur(20_000)))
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
