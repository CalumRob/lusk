/**
 * Port des lectures sémantiques v1 du Bac à sable AEDAR (#1505).
 *
 * Le Cahier Mobilité v2 n'utilise jamais ces lectures : elles restent le
 * chemin v1 laissé pour #1507, enregistré par son enveloppe v1
 * (`ProductionMobiliteAedar.vue`) ou par les specs du Bac à sable v1. Le
 * Cahier n'importe donc aucun client sémantique v1 dans son graphe statique.
 */
import type {
  AedarComparisonRequest,
  AedarComparisonResult,
  AedarFetchOptions,
  AedarFetchResult,
  AedarTerritoryType,
} from '@/fiche/content/aedarV2Contract'

export type AedarLegacyComparisonOptions = AedarComparisonRequest & {
  typequ: readonly string[]
  measures: readonly string[]
  expectedContentVersion: string
  expectedReferenceContentVersion: string
  signal?: AbortSignal
  expectedSummaryContentVersion?: string
  fresh?: boolean
}

export interface AedarLegacyClients {
  fetchAedarAggregates(type: AedarTerritoryType, id: string, options?: AedarFetchOptions): Promise<AedarFetchResult>
  fetchAedarComparison(
    type: AedarTerritoryType,
    id: string,
    options: AedarLegacyComparisonOptions,
  ): Promise<AedarComparisonResult>
}

let clients: AedarLegacyClients | null = null

/** Enregistre les clients v1 réels ou leurs doubles de test. */
export function enregistrerClientsLegacyAedar(valeur: AedarLegacyClients): void {
  clients = valeur
}

/** Les clients v1 enregistrés, ou null hors du chemin v1. */
export function clientsLegacyAedar(): AedarLegacyClients | null {
  return clients
}
