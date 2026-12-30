<script setup lang="ts">
/**
 * L’étiquette « S’applique si… » de l’éditeur de Règle (#1655 ; entrée
 * « Conditions de la Page… » de la boîte à outils, #1631) : UNE seule
 * composition des props et du handler, montée aux deux emplacements —
 * près du titre de la Page (`portee="page"`, en « Modifier ») et dans
 * l’en-tête du Modèle (`portee="modele"`). Le contexte vient des `provide`
 * de la vue Atelier (`cahierFigureContext`, `cahierTerritoire`,
 * `reglePageCourante` / `regleModeleCourante`, `appliquerReglePage` /
 * `appliquerRegleModele`) — aucun prop à répéter aux deux sites. Le panneau
 * lui-même reste derrière le chargeur dev-only : ce wrapper ne fait que le
 * rendre quand `composantConditionsPage` existe, sinon rien (production) —
 * pour la Page, le texte verbalisé de repli (`texteRepli`) garde alors sa
 * place sous le titre, comme avant #1655.
 */
import { computed, inject, type Ref } from 'vue'

import type { CelluleRefRead } from '@/cellules'
import { composantConditionsPage } from '@/cahier/chargerComposantConditionsPage'
import { CLEF_REGLE_MODELE, type CahierPage } from '@/cahier/cahier'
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
  /** Le seul réchauffement des métadonnées (revue round 7). */
  assurerMetadonnees?: () => Promise<void>
  reessayer?: () => void
  referenceEnChargement?: Ref<boolean>
  catalogueEnChargement?: Ref<boolean>
  erreurReference?: Ref<string | null>
  erreurCatalogue?: Ref<string | null>
}

const props = withDefaults(defineProps<{
  /** La portée éditée : Page (défaut, près du titre) ou Modèle (en-tête du Cahier). */
  portee?: 'page' | 'modele'
  /** Le texte verbalisé de repli quand le panneau n’existe pas (production, Page seulement). */
  texteRepli?: string | null
}>(), { portee: 'page', texteRepli: null })

const page = inject<Ref<CahierPage> | null>('reglePageCourante', null)
const regleModeleInjectee = inject<Ref<string | null> | null>('regleModeleCourante', null)
const territoireInjecte = inject<Ref<Territoire | null> | null>('cahierTerritoire', null)
// En template, `territoireInjecte` (une ref) s'auto-déballerait avant `.value` :
// la valeur passe par un computed du script, jamais par une chaîne de template.
const territoire = computed(() => territoireInjecte?.value ?? null)
const contexte = inject<ContexteFigureAtelier | null>('cahierFigureContext', null)
const conditionsInjectees = inject<Ref<ListeConditionsCahier> | null>('conditionsCahier', null)
const conditions = computed(() => conditionsInjectees?.value ?? LISTE_CONDITIONS_VIDE)
const utilisationsInjectees = inject<Ref<Readonly<Record<string, readonly UtilisationCondition[]>>> | null>('utilisationsConditions', null)
const appliquerPage = inject<((application: ApplicationReglePage) => void) | null>('appliquerReglePage', null)
const appliquerModele = inject<((application: ApplicationReglePage) => void) | null>('appliquerRegleModele', null)

const estModele = computed(() => props.portee === 'modele')
/** La Règle et la clef de portée de l’étiquette montée ici. */
const regle = computed(() => (estModele.value ? (regleModeleInjectee?.value ?? null) : (page?.value?.regle ?? null)))
const clefRegle = computed(() => (estModele.value ? CLEF_REGLE_MODELE : page?.value ? `${page.value.id}:regle` : CLEF_REGLE_MODELE))
const visible = computed(() => Boolean(composantConditionsPage && (estModele.value || page?.value)))
</script>

<template>
  <component
    :is="composantConditionsPage"
    v-if="visible"
    :portee="portee"
    :regle="regle"
    :conditions-du-cahier="conditions"
    :clef-regle="clefRegle"
    :utilisations="utilisationsInjectees?.value ?? {}"
    :territoire="territoire"
    :reference="contexte?.reference.value ?? []"
    :cohorts="contexte?.cohorts.value ?? []"
    :discovery="contexte?.discovery.value ?? []"
    :chargement="contexte?.loadingBrouillon?.value ?? false"
    :erreur-lecture="contexte?.erreurBrouillon?.value ?? null"
    :demander-lectures="contexte?.demanderLectures"
    :assurer-metadonnees="contexte?.assurerMetadonnees"
    :reessayer-metadonnees="contexte?.reessayer"
    :metadonnees-en-chargement="(contexte?.referenceEnChargement?.value ?? false) || (contexte?.catalogueEnChargement?.value ?? false)"
    :erreur-reference="contexte?.erreurReference?.value ?? null"
    :erreur-catalogue="contexte?.erreurCatalogue?.value ?? null"
    @appliquer="(application: ApplicationReglePage) => (estModele ? appliquerModele?.(application) : appliquerPage?.(application))"
  />
  <p v-else-if="!estModele && texteRepli" class="atelier-page__regle">{{ texteRepli }}</p>
</template>

