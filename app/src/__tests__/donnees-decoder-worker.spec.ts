import { afterEach, describe, expect, it, vi } from 'vitest'

import { ErreurReferencePerimee, ressource } from '../donnees'
import {
  traiterRequeteDecodage,
  type ReponseDecodage,
  type RequeteDecodage,
} from '../donnees/decodage.worker'
import type { Territoire } from '@/payload/types'
import { creerApiV2Fixture, REFERENCE_V2_FIXTURE } from './helpers/v2ApiFixture'

const TERRITOIRE: Territoire = {
  territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22',
  epci: '200000001', classe_densite_code: '3',
}

const fixture = () => creerApiV2Fixture({
  reference: [TERRITOIRE],
  ressources: [
    { id: 'densite', unit: '%', composable: false, valeurParDefaut: { valeur: 43, statut: 'measured' } },
    { id: 'autre', unit: '%', composable: false, valeurParDefaut: { valeur: 17, statut: 'measured' } },
  ],
})

type Comportement = 'repond' | 'erreur' | 'muet' | 'refus'

class WorkerFactice {
  static instances: WorkerFactice[] = []
  static comportement: Comportement = 'repond'
  static messages = 0
  readonly listeners = new Map<string, Array<(event: unknown) => void>>()
  terminee = false

  constructor(readonly url: URL | string, readonly options?: WorkerOptions) {
    WorkerFactice.instances.push(this)
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    const liste = this.listeners.get(type) ?? []
    liste.push(listener)
    this.listeners.set(type, liste)
  }

  postMessage(message: RequeteDecodage): void {
    WorkerFactice.messages += 1
    if (WorkerFactice.comportement === 'repond') {
      const reponse = traiterRequeteDecodage(message)
      queueMicrotask(() => this.emit('message', { data: reponse }))
    } else if (WorkerFactice.comportement === 'refus') {
      const reponse: ReponseDecodage = { id: message.id, ok: false, message: 'Réponse JSON v2 illisible.' }
      queueMicrotask(() => this.emit('message', { data: reponse }))
    } else if (WorkerFactice.comportement === 'erreur') {
      queueMicrotask(() => this.emit('error', new Error('worker boom')))
    }
  }

  terminate(): void {
    this.terminee = true
  }

  emit(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
}

function installerWorker(comportement: Comportement): void {
  WorkerFactice.instances = []
  WorkerFactice.messages = 0
  WorkerFactice.comportement = comportement
  vi.stubGlobal('Worker', WorkerFactice as unknown as typeof Worker)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('décodage des ressources hors thread (#1561)', () => {
  it('traite une requête valide dans le handler partagé et refuse un JSON illisible', async () => {
    const reponse = await fixture()('/api/v2/values/densite')
    const texte = await reponse.text()
    const resultat = traiterRequeteDecodage({
      id: 7,
      texte,
      options: { id: 'densite', chemin: '/api/v2/values/densite', referenceSet: 'tous_territoires', tailleReference: 1 },
    })
    expect(resultat.ok).toBe(true)
    if (!resultat.ok) return
    expect(resultat.id).toBe(7)
    if (resultat.donnees === null) throw new Error('Données décodées attendues')
    expect(resultat.donnees.id).toBe('densite')
    expect(resultat.donnees.lignes[0]).toMatchObject({ type: 'valeur', valeurs: [43], statuts: ['measured'] })

    const illisible = traiterRequeteDecodage({
      id: 8,
      texte: '{',
      options: { id: 'densite', chemin: '/api/v2/values/densite', referenceSet: 'tous_territoires', tailleReference: 1 },
    })
    expect(illisible).toEqual({ id: 8, ok: false, message: 'Réponse JSON v2 illisible.' })

    const divergence = traiterRequeteDecodage({
      id: 9,
      texte: JSON.stringify({ reference_version: 'ref-autre', resource_id: 'densite' }),
      options: { id: 'densite', chemin: '/api/v2/values/densite', referenceSet: 'tous_territoires', tailleReference: 1 },
      versionAttendue: REFERENCE_V2_FIXTURE,
    })
    expect(divergence).toEqual({ id: 9, ok: true, version: 'ref-autre', donnees: null })
  })

  it('décode via le Worker et rattache la lecture au résultat', async () => {
    vi.stubGlobal('fetch', fixture())
    installerWorker('repond')
    const lue = await ressource('densite')
    expect(WorkerFactice.instances).toHaveLength(1)
    expect(WorkerFactice.messages).toBe(1)
    expect(lue.lecture(0, 0)).toMatchObject({ statut: 'measured', valeur: 43 })
  })

  it('replie sur le thread principal après une erreur du Worker, sans le recréer', async () => {
    vi.stubGlobal('fetch', fixture())
    installerWorker('erreur')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const densite = await ressource('densite')
    expect(densite.lecture(0, 0)).toMatchObject({ statut: 'measured', valeur: 43 })
    const autre = await ressource('autre')
    expect(autre.lecture(0, 0)).toMatchObject({ statut: 'measured', valeur: 17 })
    expect(WorkerFactice.instances).toHaveLength(1)
    expect(WorkerFactice.instances[0]!.terminee).toBe(true)
    expect(WorkerFactice.messages).toBe(1)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).toContain('repli sur le thread principal')
  })

  it('replie après le délai de décodage quand le Worker reste muet', async () => {
    vi.stubGlobal('fetch', fixture())
    installerWorker('muet')
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const promesse = ressource('densite')
    await vi.advanceTimersByTimeAsync(16_000)
    const lue = await promesse
    expect(lue.lecture(0, 0)).toMatchObject({ statut: 'measured', valeur: 43 })
    expect(WorkerFactice.instances).toHaveLength(1)
    expect(WorkerFactice.instances[0]!.terminee).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('garde les erreurs de contrat du Worker comme des réponses, sans repli silencieux', async () => {
    vi.stubGlobal('fetch', fixture())
    installerWorker('refus')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(ressource('densite')).rejects.toThrow('Réponse JSON v2 illisible.')
    expect(WorkerFactice.instances).toHaveLength(1)
    expect(WorkerFactice.instances[0]!.terminee).toBe(false)
    expect(warn).not.toHaveBeenCalled()
  })

  it('refuse une version divergente avant toute erreur de contrat (Worker actif)', async () => {
    const base = fixture()
    const fetchMock = vi.fn(async (entree: string | URL | Request) => {
      const url = String(entree)
      if (url.startsWith('/api/v2/values/')) {
        return new Response(JSON.stringify({ reference_version: 'ref-autre', resource_id: 'densite' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return base(entree)
    })
    vi.stubGlobal('fetch', fetchMock)
    installerWorker('repond')
    const echec = await ressource('densite').catch((cause: unknown) => cause)
    expect(echec).toBeInstanceOf(ErreurReferencePerimee)
    expect(echec).toMatchObject({ code: 'reference_perimee', origine: 'reference_divergente' })
  })

  it('surface la même erreur typée quand le repli décode un JSON illisible', async () => {
    const base = fixture()
    vi.stubGlobal('fetch', vi.fn(async (entree: string | URL | Request) => {
      const url = String(entree)
      if (url.startsWith('/api/v2/values/')) {
        return new Response('{', { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      return base(entree)
    }))
    installerWorker('erreur')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(ressource('densite')).rejects.toThrow('Réponse JSON v2 illisible.')
  })
})
