import { describe, expect, it } from 'vitest'

import { CAHIER_SCHEMA_VERSION, emptyCahier, type Cahier } from '../cahier/cahier'
import type { CahierFigureSpec } from '../cahier/figure/types'
import { DEFAULT_CAHIER_TITLE } from '../cahier/content'
import { DEVICE_STORE_KEY, createDeviceCahierStore } from '../cahier/deviceStore'

/**
 * Le stockage local du Cahier en cours (#1271) : « Mes cahiers » liste, ouvre
 * et supprime les Cahiers de l'appareil. Le bord public est testé sur un
 * `Storage` en mémoire ; le contenu écrit reste un Cahier validé,
 * et une entrée corrompue est ignorée, jamais montrée à moitié.
 */
class MemoireStorage implements Storage {
  private readonly donnees = new Map<string, string>()

  get length(): number { return this.donnees.size }
  clear(): void { this.donnees.clear() }
  getItem(cle: string): string | null { return this.donnees.get(cle) ?? null }
  key(index: number): string | null { return [...this.donnees.keys()][index] ?? null }
  removeItem(cle: string): void { this.donnees.delete(cle) }
  setItem(cle: string, valeur: string): void { this.donnees.set(cle, valeur) }
}

const cahier = (id: string, title: string): Cahier => ({
  schemaVersion: CAHIER_SCHEMA_VERSION,
  id,
  title,
  pages: [
    {
      id: `${id}-page`,
      title: 'Page',
      rangees: [{
        id: `${id}-rangee`,
        alignement: 'haut',
        colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: `${id}-bloc`, markdown: 'Texte' }] }],
      }],
    },
  ],
})

describe('cahier — stockage sur l’appareil', () => {
  it('commence avec une liste vide', () => {
    const store = createDeviceCahierStore(new MemoireStorage(), () => '2026-12-02T10:00:00.000Z')
    expect(store.list()).toEqual([])
  })

  it('enregistre puis relit un Cahier à l’identique, et le liste', () => {
    const store = createDeviceCahierStore(new MemoireStorage(), () => '2026-12-02T10:00:00.000Z')
    const habitat = cahier('c1', 'Habitat')

    store.save(habitat)

    expect(store.load('c1')).toEqual(habitat)
    expect(store.list()).toEqual([{ id: 'c1', title: 'Habitat', updatedAt: '2026-12-02T10:00:00.000Z' }])
  })

  it('enregistre puis relit une Figure avec ses textes et alignements (#1306)', () => {
    const store = createDeviceCahierStore(new MemoireStorage(), () => '2026-12-02T10:00:00.000Z')
    const figure: CahierFigureSpec = {
      prereglage: 'nuage',
      mark: 'point',
      rows: { kind: 'level', level: 'commune' },
      encodings: {
        x: { resource: 'prix_m2', coordinates: { year: '2022' } },
        y: { resource: 'structure_age', coordinates: { detail: '65-79', sex: 'F' } },
      },
      display: { title: true, subtitle: true, axisTitles: true, legend: true, sources: true },
      texts: { title: 'Titre', subtitle: 'Sous-titre', x: 'X', y: 'Y', legend: 'Légende' },
      alignments: { title: 'centre', subtitle: 'gauche' },
    }
    const avecFigure: Cahier = {
      schemaVersion: CAHIER_SCHEMA_VERSION,
      id: 'c-figure',
      title: 'Figure',
      pages: [{
        id: 'p1',
        title: 'Page',
        rangees: [{
          id: 'r1',
          alignement: 'haut',
          colonnes: [{ poids: 1, blocs: [{ kind: 'figure', id: 'b1', figure }] }],
        }],
      }],
    }

    store.save(avecFigure)

    expect(store.load('c-figure')).toEqual(avecFigure)
  })

  it('met à jour un Cahier sans le dupliquer et fait remonter la date', () => {
    let maintenant = '2026-12-02T10:00:00.000Z'
    const store = createDeviceCahierStore(new MemoireStorage(), () => maintenant)
    store.save(cahier('c1', 'Brouillon'))

    maintenant = '2026-12-02T11:00:00.000Z'
    store.save(cahier('c1', 'Habitat'))

    expect(store.list()).toEqual([{ id: 'c1', title: 'Habitat', updatedAt: '2026-12-02T11:00:00.000Z' }])
    expect(store.load('c1')?.title).toBe('Habitat')
  })

  it('liste les Cahiers du plus récent au plus ancien', () => {
    let maintenant = '2026-12-02T10:00:00.000Z'
    const store = createDeviceCahierStore(new MemoireStorage(), () => maintenant)
    store.save(cahier('a', 'Ancien'))

    maintenant = '2026-12-02T11:00:00.000Z'
    store.save(cahier('b', 'Récent'))

    expect(store.list().map((entree) => entree.id)).toEqual(['b', 'a'])
  })

  it('supprime un Cahier', () => {
    const store = createDeviceCahierStore(new MemoireStorage(), () => '2026-12-02T10:00:00.000Z')
    store.save(cahier('c1', 'Habitat'))

    store.remove('c1')

    expect(store.list()).toEqual([])
    expect(store.load('c1')).toBeNull()
  })

  it('ignore une réserve corrompue au lieu de lever', () => {
    const storage = new MemoireStorage()
    storage.setItem(DEVICE_STORE_KEY, '{pas du json')
    const store = createDeviceCahierStore(storage, () => '2026-12-02T10:00:00.000Z')

    expect(store.list()).toEqual([])
    expect(store.load('c1')).toBeNull()
  })

  it('ignore une entrée qui n’est pas un Cahier valide', () => {
    const storage = new MemoireStorage()
    storage.setItem(DEVICE_STORE_KEY, JSON.stringify({
      schemaVersion: 1,
      entries: [
        { updatedAt: '2026-12-02T10:00:00.000Z', cahier: { ...cahier('c1', 'Café'), pages: [] } },
        { updatedAt: '2026-12-02T11:00:00.000Z', cahier: cahier('c2', 'Habitat') },
      ],
    }))
    const store = createDeviceCahierStore(storage, () => '2026-12-02T12:00:00.000Z')

    expect(store.list().map((entree) => entree.id)).toEqual(['c2'])
    expect(store.load('c1')).toBeNull()
  })

  it('ignore une réserve d’une version inconnue', () => {
    const storage = new MemoireStorage()
    storage.setItem(DEVICE_STORE_KEY, JSON.stringify({ schemaVersion: 2, entries: [] }))
    const store = createDeviceCahierStore(storage, () => '2026-12-02T10:00:00.000Z')

    expect(store.list()).toEqual([])
  })

  it('relit un Cahier enregistré en version 1 sous sa forme courante', () => {
    const storage = new MemoireStorage()
    storage.setItem(DEVICE_STORE_KEY, JSON.stringify({
      schemaVersion: 1,
      entries: [{
        updatedAt: '2026-12-02T10:00:00.000Z',
        cahier: {
          schemaVersion: 1,
          id: 'c-ancien',
          title: 'Ancien',
          pages: [{
            id: 'p1',
            title: 'Page',
            rangees: [{ id: 'r1', colonnes: [{ blocs: [{ kind: 'text', id: 'b1', markdown: 'Gardé' }] }] }],
          }],
        },
      }],
    }))
    const store = createDeviceCahierStore(storage, () => '2026-12-02T12:00:00.000Z')

    const charge = store.load('c-ancien')
    expect(charge?.schemaVersion).toBe(CAHIER_SCHEMA_VERSION)
    expect(charge?.pages[0]!.rangees[0]!.alignement).toBe('haut')
    expect(charge?.pages[0]!.rangees[0]!.colonnes[0]!.poids).toBe(1)
    const bloc = charge?.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0]
    expect(bloc?.kind === 'text' ? bloc.markdown : undefined).toBe('Gardé')
  })

  it('écrit un Cahier valide sous la clé du store', () => {
    const storage = new MemoireStorage()
    const store = createDeviceCahierStore(storage, () => '2026-12-02T10:00:00.000Z')
    store.save(emptyCahier('c1'))

    const brut = JSON.parse(storage.getItem(DEVICE_STORE_KEY)!)
    expect(brut.schemaVersion).toBe(1)
    expect(brut.entries[0].cahier.title).toBe(DEFAULT_CAHIER_TITLE)
  })
})
