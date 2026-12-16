import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import { TRANSPORT_DEADLINE_MS } from '../payload/transportDeadline'
import {
  chargerReferenceTerritoires,
  territoireDemande,
  TERRITORY_REFERENCE_CHARGER_KEY,
  useTerritoryReference,
} from '../payload/territoryReference'
import type { ChargerReferenceTerritoires } from '../payload/territoryReference'
import { PayloadError, validerTerritoires } from '../payload/validate'

const referenceBrute = JSON.parse(readFileSync(
  resolve(process.cwd(), '../public/data/territoires.json'), 'utf8'))
const referenceValidee = validerTerritoires(referenceBrute, 'territoires.json')

function reponseReference(body: unknown = referenceBrute, status = 200): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
}

describe('chargeur de la référence territoire compacte (#868)', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('charge /data/territoires.json une seule fois par session et le valide', async () => {
    const fetchMock = vi.fn(async () => reponseReference())
    vi.stubGlobal('fetch', fetchMock)
    const premiere = await chargerReferenceTerritoires()
    const seconde = await chargerReferenceTerritoires()
    expect(premiere).toBe(seconde)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/data/territoires.json',
      expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(premiere.find((t) => t.territoire === '22001')?.nom).toBe('Allineuc')
  })

  it('rejette une référence mal formée, type l’erreur fetch sur 404, puis redevient utilisable', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reponseReference('{"pas":"un tableau"}'))
      .mockResolvedValueOnce(reponseReference('introuvable', 404))
      .mockResolvedValueOnce(reponseReference())
    vi.stubGlobal('fetch', fetchMock)
    await expect(chargerReferenceTerritoires()).rejects.toBeInstanceOf(PayloadError)
    await expect(chargerReferenceTerritoires()).rejects.toMatchObject({ kind: 'fetch' })
    const ok = await chargerReferenceTerritoires()
    expect(ok.length).toBeGreaterThan(1000)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('borne une réponse de référence suspendue, libère son minuteur puis relit sur demande explicite', async () => {
    vi.useFakeTimers()
    try {
      let suspendu = true
      const fetchMock = vi.fn((_url: string, init?: { signal?: AbortSignal }) => suspendu
        ? new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort',
            () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
        : Promise.resolve(reponseReference()))
      vi.stubGlobal('fetch', fetchMock)

      const enAttente = chargerReferenceTerritoires().catch((cause: unknown) => cause)
      await vi.advanceTimersByTimeAsync(TRANSPORT_DEADLINE_MS)
      const echec = await enAttente
      expect(echec).toBeInstanceOf(PayloadError)
      expect(echec).toMatchObject({ kind: 'fetch', file: 'territoires.json' })
      expect(String((echec as Error).message)).toMatch(/aucune réponse/i)
      // The deadline timer is cleared on every path, and the stalled socket is
      // aborted rather than left open.
      expect(vi.getTimerCount()).toBe(0)
      expect((fetchMock.mock.calls[0]![1] as { signal?: AbortSignal }).signal?.aborted).toBe(true)

      suspendu = false
      const reference = await chargerReferenceTerritoires()
      expect(reference.find((territoire) => territoire.territoire === '22001')?.nom).toBe('Allineuc')
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })

  it('borne aussi la lecture du corps quand les en-têtes sont arrivés', async () => {
    vi.useFakeTimers()
    try {
      const fetchMock = vi.fn((_url: string, init?: { signal?: AbortSignal }) => Promise.resolve({
        ok: true, status: 200,
        json: () => new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort',
            () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        }),
      }))
      vi.stubGlobal('fetch', fetchMock)

      const enAttente = chargerReferenceTerritoires().catch((cause: unknown) => cause)
      await vi.advanceTimersByTimeAsync(TRANSPORT_DEADLINE_MS)
      const echec = await enAttente
      expect(echec).toBeInstanceOf(PayloadError)
      expect(String((echec as Error).message)).toMatch(/aucune réponse/i)
      expect(vi.getTimerCount()).toBe(0)
    } finally { vi.useRealTimers() }
  })

  it('résout l’identité demandée et refuse type inconnu, cible absente ou type divergent', () => {
    expect(territoireDemande(referenceValidee, 'commune', '22001').nom).toBe('Allineuc')
    expect(() => territoireDemande(referenceValidee, 'bateau', '22001')).toThrow(PayloadError)
    expect(() => territoireDemande(referenceValidee, 'commune', '99999')).toThrow(/absent de la référence/)
    // 22 est un département : « commune/22 » est un type divergent, jamais une identité valide
    expect(() => territoireDemande(referenceValidee, 'commune', '22')).toThrow(/absent de la référence/)
  })
})

describe('useTerritoryReference — identité de route, relecture, réponses tardives', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  function sonde(charger: ChargerReferenceTerritoires, type: string, id: string, actifInitial = true) {
    const typeRef = ref(type)
    const idRef = ref(id)
    const actif = ref(actifInitial)
    const Probe = defineComponent({
      setup() {
        const etat = useTerritoryReference(typeRef, idRef, actif)
        // Top-level refs returned from setup are unwrapped on the instance proxy.
        return { etat, chargement: etat.chargement, erreur: etat.erreur, territory: etat.territory, typeRef, idRef, actif }
      },
      render() {
        const self = this as any
        return h('div', `${self.chargement ? 'chargement' : 'pret'}|${self.erreur ? self.erreur.kind : 'ok'}|${self.territory?.nom ?? '-'}`)
      },
    })
    const wrapper = mount(Probe, { global: { provide: { [TERRITORY_REFERENCE_CHARGER_KEY]: charger } } })
    return { wrapper, typeRef, idRef, actif }
  }

  it('valide l’identité, échoue proprement puis réessaie le même endpoint', async () => {
    const charger = vi.fn<ChargerReferenceTerritoires>()
      .mockRejectedValueOnce(new PayloadError('fetch', 'territoires.json', 'panne'))
      .mockResolvedValueOnce(referenceValidee)
    const { wrapper } = sonde(charger, 'commune', '22001')
    await flushPromises()
    expect(wrapper.text()).toBe('pret|fetch|-')
    ;(wrapper.vm as any).etat.recharger()
    await flushPromises()
    expect(wrapper.text()).toBe('pret|ok|Allineuc')
    expect(charger).toHaveBeenCalledTimes(2)
  })

  it('ignore une réponse tardive d’un ancien territoire après un changement de route', async () => {
    let resolveAncien!: (value: typeof referenceValidee) => void
    let ancienEnCours = true
    const charger = vi.fn<ChargerReferenceTerritoires>(() =>
      ancienEnCours
        ? new Promise<typeof referenceValidee>((resolve) => { resolveAncien = resolve })
        : Promise.resolve(referenceValidee))
    const { wrapper, idRef } = sonde(charger, 'commune', '22001')
    await flushPromises()
    expect(wrapper.text()).toContain('chargement')

    ancienEnCours = false
    idRef.value = '22002'
    await flushPromises()
    expect(wrapper.text()).toBe('pret|ok|Andel')

    // La réponse tardive de l’ancienne route ne doit pas écraser la nouvelle.
    resolveAncien(referenceValidee)
    await flushPromises()
    expect(wrapper.text()).toBe('pret|ok|Andel')
  })

  it('n’est jamais figée en chargement quand la référence est suspendue, et récupère sur recharger', async () => {
    vi.useFakeTimers()
    try {
      let suspendu = true
      const fetchMock = vi.fn((_url: string, init?: { signal?: AbortSignal }) => suspendu
        ? new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort',
            () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
        : Promise.resolve(reponseReference()))
      vi.stubGlobal('fetch', fetchMock)
      const typeRef = ref('commune')
      const idRef = ref('22001')
      const actif = ref(true)
      const Probe = defineComponent({
        setup() {
          const etat = useTerritoryReference(typeRef, idRef, actif)
          return { etat, chargement: etat.chargement, erreur: etat.erreur, territory: etat.territory }
        },
        render() {
          const self = this as any
          return h('div', `${self.chargement ? 'chargement' : 'pret'}|${self.erreur ? self.erreur.kind : 'ok'}|${self.territory?.nom ?? '-'}`)
        },
      })
      const wrapper = mount(Probe)
      expect(wrapper.text()).toContain('chargement')

      await vi.advanceTimersByTimeAsync(TRANSPORT_DEADLINE_MS)
      await wrapper.vm.$nextTick()
      // The bounded failure is the existing typed page error: chargement is
      // settled false, so the identity skeleton can never stay frozen.
      expect(wrapper.text()).toBe('pret|fetch|-')

      suspendu = false
      ;(wrapper.vm as any).etat.recharger()
      for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
      await wrapper.vm.$nextTick()
      expect(wrapper.text()).toBe('pret|ok|Allineuc')
      expect(fetchMock).toHaveBeenCalledTimes(2)
      wrapper.unmount()
    } finally { vi.useRealTimers() }
  })

  it('reste inerte quand la route n’est pas active', async () => {
    const charger = vi.fn<ChargerReferenceTerritoires>(async () => referenceValidee)
    const { wrapper } = sonde(charger, 'commune', '22001', false)
    await flushPromises()
    expect(charger).not.toHaveBeenCalled()
    expect(wrapper.text()).toBe('pret|ok|-')
  })
})

