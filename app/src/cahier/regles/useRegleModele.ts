import { computed, type ComputedRef } from 'vue'

import type { Territoire } from '@/payload/types'

import { regleAppliqueSiLabel } from '../content'
import type { ListeConditionsCahier } from '../conditions/listeCahier'
import { evaluerRegle, type ResultatRegle } from './evaluer'
import type { ContexteFiltre } from './registreConditions'
import { modeleNonAppliqueParRegle, verbaliserRegle } from './visibilitePage'

export type { ResultatRegle }

/**
 * L’état de la Règle de Modèle (#1655, ADR-0060 décision 4) : l’UNIQUE
 * projection consommée par le bandeau de l’Atelier et par le message du
 * Cahier publié — une seule évaluation (`evaluerRegle`, + l’Évaluation du
 * Cahier pour « en attente »), jamais une seconde. Sans Règle ou sans
 * territoire : rien n’est évalué, le Modèle est proposé partout.
 */
export interface SourcesRegleModele {
  regle: () => string | null | undefined
  territoire: () => Territoire | null | undefined
  contexte: () => ContexteFiltre
  conditions: () => ListeConditionsCahier
  /** Vrai tant qu’un fait nécessaire à la Règle n’est ni lu ni en échec. */
  enAttente?: () => boolean
  /** Vrai quand une lecture nécessaire à la Règle est en échec : l’échec prime sur Non (#1655 revue, ADR-0060 §8). */
  enEchec?: () => boolean
}

export interface RegleModele {
  resultat: ComputedRef<ResultatRegle>
  /** Vrai tant qu’une lecture nécessaire à la Règle est en vol. */
  enAttente: ComputedRef<boolean>
  /** Vrai quand une lecture nécessaire à la Règle est en échec (prime sur `nonAppliquee`). */
  enEchec: ComputedRef<boolean>
  /** Vrai quand la Règle, faits réglés et sans échec, n’est pas Oui pour ce territoire. */
  nonAppliquee: ComputedRef<boolean>
  /** L’étiquette « S’applique si : … » verbalisée ; null sans Règle. */
  texte: ComputedRef<string | null>
}

export function useRegleModele(sources: SourcesRegleModele): RegleModele {
  const contexte = computed(() => sources.contexte())
  const resultat = computed(() => evaluerRegle(
    sources.regle(), sources.conditions(), sources.territoire() ?? null, contexte.value,
  ))
  const enAttente = computed(() => Boolean(sources.regle()?.trim() && sources.territoire() && sources.enAttente?.()))
  const enEchec = computed(() => Boolean(sources.regle()?.trim() && sources.territoire() && sources.enEchec?.()))
  const nonAppliquee = computed(() => !enEchec.value && modeleNonAppliqueParRegle(
    sources.regle(), resultat.value, enAttente.value,
  ))
  const texte = computed(() => {
    if (!sources.regle()?.trim()) return null
    const verbalisee = verbaliserRegle(sources.regle(), sources.conditions(), contexte.value)
    return verbalisee ? regleAppliqueSiLabel(verbalisee) : null
  })
  return { resultat, enAttente, enEchec, nonAppliquee, texte }
}
