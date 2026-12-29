<script setup lang="ts">
/**
 * L'entrée « Conditions de la Page… » de la boîte à outils (#1631, revue
 * #1636) : UNE seule composition des props et du handler, montée aux deux
 * emplacements de la boîte (slot bureau dans l'Atelier, slot relayé dans la
 * barre téléphone de l'éditeur). Le contexte vient des `provide` de la vue
 * Atelier — la clé typée du contexte de Figure (territoire compris, #1632
 * item 7) et les deux clés de la Règle de Page — aucun prop à répéter aux
 * deux sites. Le panneau lui-même reste derrière le chargeur dev-only : ce
 * wrapper ne fait que le rendre quand `composantConditionsPage` existe, sinon
 * rien (production).
 */
import { computed, inject, type Ref } from 'vue'

import { composantConditionsPage } from '@/cahier/chargerComposantConditionsPage'
import type { CahierPage } from '@/cahier/cahier'
import type { RegleSpecData } from '@/cahier/regles/types'
import { cleContexteFigureCahier } from './contexteFigure'

const page = inject<Ref<CahierPage> | null>('reglePageCourante', null)
const contexte = inject(cleContexteFigureCahier, null)
// En template, un ref passé en prop se déballerait avant `.value` : la valeur
// passe par un computed du script, jamais par une chaîne de template.
const territoire = computed(() => contexte?.territoire?.value ?? null)
const appliquer = inject<((regle: RegleSpecData | undefined) => void) | null>('appliquerReglePage', null)
</script>

<template>
  <component
    :is="composantConditionsPage"
    v-if="composantConditionsPage && page"
    :regle="page.regle ?? null"
    :territoire="territoire"
    :reference="contexte?.reference.value ?? []"
    :cohorts="contexte?.cohorts.value ?? []"
    :discovery="contexte?.discovery.value ?? []"
    :chargement="contexte?.loadingBrouillon?.value ?? false"
    :erreur-lecture="contexte?.erreurBrouillon?.value ?? null"
    :demander-lectures="contexte?.demanderLectures"
    @appliquer="(regle: RegleSpecData | undefined) => appliquer?.(regle)"
  />
</template>
