/**
 * Le stockage local des Cahiers du lecteur (#1271, ADR-0051).
 *
 * Le travail en cours et « Mes cahiers » vivent dans le `localStorage` de
 * l'appareil, jamais sur le serveur. Le store garde des documents Cahier
 * validés : une entrée corrompue ou d'une version inconnue est ignorée, et une
 * lecture ne lève jamais. L'interface publique – lister, charger, enregistrer,
 * supprimer – est la seule surface que la vue connaît ; les tests l'exercent
 * sur un `Storage` en mémoire.
 */

import { parseCahier, type Cahier } from './document'

export const DEVICE_STORE_KEY = 'lusk.cahiers.v1'
const STORE_SCHEMA_VERSION = 1 as const

export interface CahierSummary {
  id: string
  title: string
  updatedAt: string
}

export interface DeviceCahierStore {
  list(): CahierSummary[]
  load(id: string): Cahier | null
  save(cahier: Cahier): void
  remove(id: string): void
}

interface StoredCahier {
  updatedAt: string
  cahier: Cahier
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function lire(storage: Storage): StoredCahier[] {
  try {
    const raw = storage.getItem(DEVICE_STORE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.schemaVersion !== STORE_SCHEMA_VERSION || !Array.isArray(parsed.entries)) {
      return []
    }
    return parsed.entries.flatMap((entry): StoredCahier[] => {
      if (!isRecord(entry) || typeof entry.updatedAt !== 'string') return []
      const resultat = parseCahier(entry.cahier)
      return resultat.ok ? [{ updatedAt: entry.updatedAt, cahier: resultat.cahier }] : []
    })
  } catch {
    // Un JSON coupé, un quota ou un accès refusé : la liste repart vide.
    return []
  }
}

function ecrire(storage: Storage, entries: StoredCahier[]): void {
  storage.setItem(DEVICE_STORE_KEY, JSON.stringify({ schemaVersion: STORE_SCHEMA_VERSION, entries }))
}

export function createDeviceCahierStore(
  storage: Storage = window.localStorage,
  now: () => string = () => new Date().toISOString(),
): DeviceCahierStore {
  return {
    list() {
      return lire(storage)
        .map(({ cahier, updatedAt }) => ({ id: cahier.id, title: cahier.title, updatedAt }))
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
    },
    load(id) {
      return lire(storage).find((entry) => entry.cahier.id === id)?.cahier ?? null
    },
    save(cahier) {
      const entries = lire(storage).filter((entry) => entry.cahier.id !== cahier.id)
      entries.push({ updatedAt: now(), cahier })
      ecrire(storage, entries)
    },
    remove(id) {
      ecrire(storage, lire(storage).filter((entry) => entry.cahier.id !== id))
    },
  }
}
