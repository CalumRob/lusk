/**
 * Le rattachement générateur partagé des Figures (#1487) : résolution de sa
 * source, comptage pur des membres retenus/éligibles, et déploiement du modèle
 * pour les Barres et les Courbes.
 *
 * Un générateur ne stocke jamais ses membres : sa source se résout comme un
 * rattachement ordinaire (`resoudreTerritoire`), ses membres sont les
 * descendants de cette source au niveau explicite demandé, retenus par le
 * filtre effectif via le moteur existant de `filtre.ts`. Inconnu et Non ne
 * sont jamais retenus.
 */

import type { Territoire } from '@/payload/types'

import {
  FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL, figureTerritoireDeveloppeLabel,
} from '../../content'
import type {
  FigureTerritoryBinding, FigureTerritorySource,
} from '../barres/types'
import type { FigureLevel } from '../types'
import type { CohortIndexMap } from './cohortes'
import type { ContexteFiltre, FiltreExpression } from './filtre'
import { membresAuNiveau, rangNiveau } from './filtre'
import type { FigureDiscoveryResource } from '../discovery'

/** Le territoire que la référence porte : sa région, jamais un identifiant ou un nom écrit ici. */
export function regionDeLaReference(reference: readonly Territoire[]): Territoire | null {
  return reference.find((candidate) => candidate.type === 'region') ?? null
}

export interface TerritoireResolu {
  territoire: Territoire
  niveau: FigureLevel
}

/** Résout le rattachement d'un segment ou d'une série : Cahier, fixe ou source génératrice. */
export function resoudreTerritoire(
  binding: FigureTerritoryBinding,
  cahier: Territoire | null,
  reference: readonly Territoire[],
): TerritoireResolu | null {
  if (binding.kind === 'generator') return resoudreTerritoire(binding.source, cahier, reference)
  if (binding.kind === 'fixed') {
    const trouve = reference.find((candidate) => candidate.type === binding.type && candidate.territoire === binding.id)
    return {
      territoire: trouve ?? { territoire: binding.id, type: binding.type, nom: binding.id, departement: null, epci: null },
      niveau: binding.type,
    }
  }
  const defaut = cahier ?? regionDeLaReference(reference)
  if (!defaut) return null
  return { territoire: defaut, niveau: defaut.type }
}

/** La source d'un binding : celle du générateur, ou le binding lui-même. */
export function sourceDeBinding(binding: FigureTerritoryBinding): FigureTerritorySource {
  return binding.kind === 'generator' ? binding.source : binding
}

/** Copie défensive d'une source de rattachement (jamais partagée entre deux écritures). */
export function copierSource(source: FigureTerritorySource): FigureTerritorySource {
  return source.kind === 'cahier'
    ? { kind: 'cahier' }
    : { kind: 'fixed', type: source.type, id: source.id }
}

/** Le libellé d'affichage d'un rattachement territorial (#1487), partagé par les toiles. */
export function libelleTerritoireBinding(
  binding: FigureTerritoryBinding,
  reference: readonly Territoire[],
): string {
  if (binding.kind === 'cahier') return FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL
  if (binding.kind === 'generator') {
    const source = binding.source
    const sourceLabel = source.kind === 'cahier'
      ? FIGURE_BARRES_TERRITOIRE_DEFAUT_LABEL
      : reference.find((t) => t.type === source.type && t.territoire === source.id)?.nom ?? source.id
    return figureTerritoireDeveloppeLabel(sourceLabel, binding.level)
  }
  return reference.find((t) => t.type === binding.type && t.territoire === binding.id)?.nom ?? binding.id
}

/** Le niveau de lecture d'un binding : fixe → son type, générateur → son niveau membre, Cahier → défaut. */
export function niveauLecteurBinding(
  binding: FigureTerritoryBinding,
  niveauCahier: FigureLevel,
): FigureLevel {
  if (binding.kind === 'generator') return binding.level
  if (binding.kind === 'fixed') return binding.type
  return niveauCahier
}

export interface OptionsMembresGenerateur {
  cahier?: Territoire | null
  cohorts?: CohortIndexMap
  discovery?: readonly FigureDiscoveryResource[]
  territoireFocal?: Territoire | null
}

export interface MembresGenerateur {
  eligibles: readonly Territoire[]
  retenus: readonly Territoire[]
}

/**
 * Helper pur de comptage (#1487) : retenus / éligibles par (source, niveau,
 * filtre effectif, référence). Aucune donnée n'est chargée : les candidats
 * viennent de la référence et le filtre effectif du moteur existant.
 */
export function compterMembresGenerateur(
  source: FigureTerritorySource,
  niveau: FigureLevel,
  filtreEffectif: FiltreExpression | null | undefined,
  reference: readonly Territoire[],
  options: OptionsMembresGenerateur = {},
): MembresGenerateur {
  const sourceResolu = resoudreTerritoire(source, options.cahier ?? null, reference)
  if (!sourceResolu) return { eligibles: [], retenus: [] }
  // Les membres sont strictement sous la source : même niveau ou plus haut = aucun membre.
  if (rangNiveau(niveau) >= rangNiveau(sourceResolu.niveau)) return { eligibles: [], retenus: [] }
  const ctx: ContexteFiltre = {
    reference,
    cohorts: options.cohorts ?? new Map(),
    discovery: options.discovery ?? [],
    territoireFocal: options.territoireFocal ?? options.cahier ?? null,
  }
  const { candidats, passants } = membresAuNiveau(filtreEffectif, sourceResolu.territoire, niveau, ctx)
  return { eligibles: candidats, retenus: passants }
}
