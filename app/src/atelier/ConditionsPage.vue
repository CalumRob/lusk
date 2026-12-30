<script setup lang="ts">
/**
 * L'entrée « Conditions de la Page… » de la boîte à outils (#1631, revue
 * #1636) : UNE seule composition des props et du handler, montée aux deux
 * emplacements de la boîte (slot bureau dans l'Atelier, slot relayé dans la
 * barre téléphone de l'éditeur). Le contexte vient des `provide` de la vue
 * Atelier (`cahierFigureContext`, `cahierTerritoire`, `reglePageCourante`,
 * `appliquerReglePage`) — aucun prop à répéter aux deux sites. Le panneau
 * lui-même reste derrière le chargeur dev-only : ce wrapper ne fait que le
 * rendre quand `composantConditionsPage` existe, sinon rien (production).
 */
import { computed, inject, type Ref } from 'vue'

import type { CelluleRefRead } from '@/cellules'
import { composantConditionsPage } from '@/cahier/chargerComposantConditionsPage'
import type { CahierPage } from '@/cahier/cahier'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import { LISTE_CONDITIONS_VIDE, type ListeConditionsCahier, type UtilisationCondition } from '@/cahier/conditions/listeCahier'
import type { ApplicationReglePage } from '@/cahier/regles/types'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'

interface ContexteFigureAtelier {
  reference: Ref<readonly Territoire[] | null>
  cohorts: Ref<readonly AdmittedCohort[]>
  discovery: Ref<readonly FigureDiscoveryResource[] | null>
  loading?: Ref<boolean>
  demanderLectures?: (reads: readonly CelluleRefRead[]) => Promise<void>
  loadingBrouillon?: Ref<boolean>
  erreurBrouillon?: Ref<string | null>
}

const page = inject<Ref<CahierPage> | null>('reglePageCourante', null)
const territoireInjecte = inject<Ref<Territoire | null> | null>('cahierTerritoire', null)
// En template, `territoireInjecte` (une ref) s'auto-déballerait avant `.value` :
// la valeur passe par un computed du script, jamais par une chaîne de template.
const territoire = computed(() => territoireInjecte?.value ?? null)
const contexte = inject<ContexteFigureAtelier | null>('cahierFigureContext', null)
const conditionsInjectees = inject<Ref<ListeConditionsCahier> | null>('conditionsCahier', null)
const conditions = computed(() => conditionsInjectees?.value ?? LISTE_CONDITIONS_VIDE)
const utilisationsInjectees = inject<Ref<Readonly<Record<string, readonly UtilisationCondition[]>>> | null>('utilisationsConditions', null)
const appliquer = inject<((application: ApplicationReglePage) => void) | null>('appliquerReglePage', null)
</script>

<template>
  <component
    :is="composantConditionsPage"
    v-if="composantConditionsPage && page"
    :regle="page.regle ?? null"
    :conditions-du-cahier="conditions"
    :clef-regle="`${page.id}:regle`"
    :utilisations="utilisationsInjectees?.value ?? {}"
    :territoire="territoire"
    :reference="contexte?.reference.value ?? []"
    :cohorts="contexte?.cohorts.value ?? []"
    :discovery="contexte?.discovery.value ?? []"
    :chargement="contexte?.loadingBrouillon?.value ?? false"
    :erreur-lecture="contexte?.erreurBrouillon?.value ?? null"
    :demander-lectures="contexte?.demanderLectures"
    @appliquer="(application: ApplicationReglePage) => appliquer?.(application)"
  />
</template>
