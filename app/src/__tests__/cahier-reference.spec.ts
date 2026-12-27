import { describe, expect, it } from 'vitest'

import { CAHIER_SCHEMA_VERSION, parseCahier, type Cahier } from '../cahier/cahier'
import { createDeviceCahierStore } from '../cahier/deviceStore'
import { decodeCahierFragment, encodeCahierFragment } from '../cahier/fragment'
import type { Codec } from '../cahier/codec'

class MemoireStorage implements Storage {
  private readonly donnees = new Map<string, string>()
  get length(): number { return this.donnees.size }
  clear(): void { this.donnees.clear() }
  getItem(cle: string): string | null { return this.donnees.get(cle) ?? null }
  key(index: number): string | null { return [...this.donnees.keys()][index] ?? null }
  removeItem(cle: string): void { this.donnees.delete(cle) }
  setItem(cle: string, valeur: string): void { this.donnees.set(cle, valeur) }
}

const IDENTITE = 'a'.repeat(64)

const reference: Cahier = {
  schemaVersion: CAHIER_SCHEMA_VERSION,
  id: 'c-copie',
  title: 'Habitat',
  pages: [],
  territoire: { type: 'commune', id: '35238', nom: 'Rennes' },
  reference: { identite: IDENTITE },
}

describe('cahier en référence (#1279)', () => {
  it('est accepté par l’enveloppe, sans Pages', () => {
    expect(parseCahier(reference)).toMatchObject({ ok: true, cahier: { reference: { identite: IDENTITE } } })
  })

  it('refuse des Pages vides sans référence, et une référence avec des Pages', () => {
    expect(parseCahier({ ...reference, reference: undefined })).toMatchObject({ ok: false, detail: 'pages' })
    const avecPages = {
      ...reference,
      pages: [{ id: 'p1', title: 'Page', document: { type: 'doc', content: [{ type: 'paragraph' }] } }],
    }
    expect(parseCahier(avecPages)).toMatchObject({ ok: false, detail: 'reference' })
  })

  it('refuse une référence mal formée', () => {
    expect(parseCahier({ ...reference, reference: {} })).toMatchObject({ ok: false, detail: 'reference.identite' })
    expect(parseCahier({ ...reference, reference: { identite: IDENTITE, surplus: 1 } })).toMatchObject({ ok: false, detail: 'reference' })
  })

  it('voyage dans le stockage de l’appareil et dans le fragment', async () => {
    const store = createDeviceCahierStore(new MemoireStorage(), () => '2026-12-26T10:00:00.000Z')
    store.save(reference)
    expect(store.load('c-copie')).toEqual(reference)
    expect(store.list()).toEqual([{ id: 'c-copie', title: 'Habitat', updatedAt: '2026-12-26T10:00:00.000Z' }])

    const codecIdentite: Codec = {
      deflate: async (bytes) => bytes,
      inflate: async (bytes) => bytes,
    }
    const fragment = await encodeCahierFragment(reference, codecIdentite)
    const relu = await decodeCahierFragment(fragment, codecIdentite)
    expect(relu.notice).toBeUndefined()
    expect(relu.cahier).toEqual(reference)
  })
})
