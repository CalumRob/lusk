<script setup lang="ts">
/**
 * La page Territoire — depuis #1505, le Cahier Mobilité sur la couche v2,
 * plus « Ouvrir dans l'Atelier ».
 *
 * La fiche ne porte plus les six onglets de thèmes v1 ni l'acquisition par
 * thème : l'identité, la référence et le catalogue viennent de la couche de
 * données v2 (`reference()`, `catalogue()`, `ressource()`), les faits du
 * Cahier Mobilité de `donneesMobiliteV2.ts` et de la loi (`comparaison/loi.ts`).
 * Les autres thèmes et leur acquisition sont retirés avec la v1 (#1507).
 *
 * States: squelette pendant la lecture de la référence et du catalogue ;
 * erreur typée avec Réessayer ; état vide honnête quand le territoire ou son
 * type est absent de la référence.
 */
import { AlertCircle, SearchX } from 'lucide-vue-next'
import { computed, provide, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AppIcon from '@/components/AppIcon.vue'
import EnTeteEditorial from '@/components/EnTeteEditorial.vue'
import type { FilArianeEntree } from '@/components/EnTeteEditorial.vue'
import { ACCUEIL_LABEL } from '@/components/enTeteContent'
import ProductionMobiliteV2 from '@/fiche/mobilite/ProductionMobiliteV2.vue'
import { acquerirMobiliteV2, resoudreMobiliteV2, type ResolutionMobiliteV2 } from '@/fiche/mobilite/donneesMobiliteV2'
import {
  acquerirAedarV2,
  appliquerSectionsAedarV2,
  cataloguePorteAedarV2,
  type DonneesAedarV2,
} from '@/fiche/mobilite/aedarMobiliteV2'
import { fetchAedarDiversityLossMapLegend } from '@/fiche/content/aedarDiversityLossMaps'
import type { AedarDiversityLossMapMetadata } from '@/fiche/content/aedarDiversityLossMaps'
import {
  catalogue as chargerCatalogueV2,
  ErreurReferencePerimee,
  etatSession,
  reference as chargerReferenceV2,
  type Catalogue,
  type Reference,
} from '@/donnees'
import { MISE_A_JOUR_REQUISE_TEXT } from '@/contenu/etatSession'
import { TERRITOIRE_TEXTES } from '@/fiche/content/territoireContent'
import {
  CONTROLE_COMPARAISON_KEY,
  PARAM_COMPARAISON,
  comparaisonTerritorialeEligible,
  contextesDepuisReference,
  libelleSelectionComparaison,
  presetsDisponibles,
  resoudreSelectionComparaison,
  serialiserSelection,
  type ControleComparaison,
  type SelectionComparaison,
} from '@/fiche/comparisonContext'
import { resolveMobiliteThemeContent } from '@/fiche/content/themeContent'
import type { TerritoryFacts } from '@/fiche/content/territoryFacts'
import { echelleContexte } from '@/fiche/echelleContexte'
import { LIENS_LISTES, NOMS_TYPES } from '@/fiche/onglets'
import { cahierPaginationFor } from '@/fiche/prototype/cahierPagination'
import type { Payload } from '@/payload/types'

const route = useRoute()
const router = useRouter()

const session = etatSession()
const miseAJourRequise = computed(() => session.value.miseAJourRequise)

const typeRoute = computed(() => String(route.params.type ?? ''))
const idRoute = computed(() => String(route.params.id ?? ''))

const referenceV2 = shallowRef<Reference | null>(null)
const catalogueV2 = shallowRef<Catalogue | null>(null)
const chargementFiche = ref(true)
const erreurFiche = ref<string | null>(null)
let sequenceFiche = 0
const retryFiche = ref(0)

async function chargerReference(): Promise<void> {
  const sequence = ++sequenceFiche
  chargementFiche.value = true
  erreurFiche.value = null
  try {
    const [reference, catalogue] = await Promise.all([chargerReferenceV2(), chargerCatalogueV2()])
    if (sequence !== sequenceFiche) return
    referenceV2.value = reference
    catalogueV2.value = catalogue
    chargementFiche.value = false
  } catch (error) {
    if (sequence !== sequenceFiche) return
    referenceV2.value = null
    catalogueV2.value = null
    erreurFiche.value = TERRITOIRE_TEXTES.erreurChargement
    chargementFiche.value = false
  }
}
watch(retryFiche, () => { void chargerReference() }, { immediate: true })

const resolution = computed<ResolutionMobiliteV2 | null>(() =>
  referenceV2.value
    ? resoudreMobiliteV2(referenceV2.value, typeRoute.value, idRoute.value, route.query[PARAM_COMPARAISON])
    : null,
)
const cible = computed(() => resolution.value?.cible ?? null)
const territoires = computed(() => resolution.value?.territoires ?? [])
const typeValide = computed(() => cible.value !== null)

const contextesComparaison = computed(() => {
  const territoire = cible.value
  return territoire ? contextesDepuisReference(territoire, territoires.value) : {}
})
const resolutionSelection = computed(() => resolution.value?.resolution ?? null)

const resolutionDefaut = computed(() => {
  const territoire = cible.value
  if (!territoire) return null
  return resoudreSelectionComparaison({
    territoire,
    demande: undefined,
    contextes: contextesComparaison.value,
    territoires: territoires.value,
  })
})
const presetsSelection = computed(() => presetsDisponibles({
  territoire: cible.value,
  contextes: contextesComparaison.value,
  territoires: territoires.value,
}))
const libelleActifSelection = computed(() => {
  const resolutionActive = resolutionSelection.value
  return resolutionActive ? libelleSelectionComparaison(resolutionActive) : null
})
const controleComparaison = computed<ControleComparaison | null>(() => {
  if (!cible.value || !comparaisonTerritorialeEligible(cible.value)) return null
  const resolutionActive = resolutionSelection.value
  const defaut = resolutionDefaut.value
  if (!resolutionActive || !defaut) return null
  return {
    focal: cible.value,
    territoires: territoires.value,
    selection: resolutionActive.selection,
    libelleActif: libelleActifSelection.value,
    presetDefaut: defaut.preset,
    presets: presetsSelection.value,
    choisir: choisirSelection,
  }
})
provide(CONTROLE_COMPARAISON_KEY, controleComparaison)

function choisirSelection(selectionChoisie: SelectionComparaison): void {
  const query = { ...route.query }
  const valeur = serialiserSelection(selectionChoisie)
  if (valeur === undefined) delete query[PARAM_COMPARAISON]
  else query[PARAM_COMPARAISON] = valeur
  void router.replace({ query, hash: route.hash })
}

watch(resolutionSelection, (resolutionActive) => {
  if (!resolutionActive?.canonicaliser) return
  const query = { ...route.query }
  const valeur = serialiserSelection(resolutionActive.selection)
  if (valeur === undefined) delete query[PARAM_COMPARAISON]
  else query[PARAM_COMPARAISON] = valeur
  void router.replace({ query, hash: route.hash })
}, { immediate: true })

const faits = shallowRef<TerritoryFacts | null>(null)
const faitsResolution = shallowRef<ResolutionMobiliteV2 | null>(null)
const donneesAedar = shallowRef<DonneesAedarV2 | null>(null)
const legendPerte = ref<AedarDiversityLossMapMetadata>({ status: 'loading', legend: null })
const statutFaits = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const erreurFaits = ref<string | null>(null)
const retryFaits = ref(0)
let sequenceFaits = 0
let sequenceLegende = 0

watch([
  referenceV2,
  catalogueV2,
  typeRoute,
  idRoute,
  () => route.query[PARAM_COMPARAISON],
  retryFaits,
], async ([reference, catalogue], _old, onCleanup) => {
  if (!reference || !catalogue || cible.value === null) {
    faits.value = null
    faitsResolution.value = null
    statutFaits.value = 'idle'
    return
  }
  const sequence = ++sequenceFaits
  let cancelled = false
  onCleanup(() => { cancelled = true })
  statutFaits.value = 'loading'
  erreurFaits.value = null
  try {
    const resultat = await acquerirMobiliteV2({
      type: typeRoute.value,
      id: idRoute.value,
      demandeComparaison: route.query[PARAM_COMPARAISON],
      reference,
      catalogue,
    })
    if (cancelled || sequence !== sequenceFaits) return
    let aedar: DonneesAedarV2 | null = null
    if (cataloguePorteAedarV2(catalogue)) {
      try {
        aedar = await acquerirAedarV2({
          reference,
          catalogue,
          cible: resultat.cible,
          focalPos: resultat.focalPos,
          comparaison: resultat.resolution.comparaison,
          territory: resultat.facts.territory,
        })
      } catch (error) {
        // Une session invalidée (409 / référence divergente) n'est jamais une
        // simple absence AEDAR : elle remonte à l'état d'erreur de la page.
        if (error instanceof ErreurReferencePerimee) throw error
        aedar = null
      }
      if (cancelled || sequence !== sequenceFaits) return
    }
    faits.value = resultat.facts
    faitsResolution.value = resultat.resolution
    donneesAedar.value = aedar
    statutFaits.value = 'ready'
  } catch (error) {
    if (cancelled || sequence !== sequenceFaits) return
    faits.value = null
    faitsResolution.value = null
    donneesAedar.value = null
    erreurFaits.value = TERRITOIRE_TEXTES.erreurDonnees
    statutFaits.value = 'error'
  }
}, { immediate: true })

// Les légendes des cartes de perte AEDAR sont des actifs statiques (sidecars
// JSON des images publiées), chargés seulement quand les figures de la page 1
// sont effectivement construites depuis la couche v2.
watch([faits, donneesAedar, retryFaits], async ([territoire, aedar], _old, onCleanup) => {
  const sequence = ++sequenceLegende
  let cancelled = false
  onCleanup(() => { cancelled = true })
  if (!territoire || !aedar) {
    legendPerte.value = { status: 'loading', legend: null }
    return
  }
  legendPerte.value = { status: 'loading', legend: null }
  try {
    const legend = await fetchAedarDiversityLossMapLegend(territoire.territory)
    if (!cancelled && sequence === sequenceLegende) {
      legendPerte.value = { status: 'ready', legend }
    }
  } catch {
    if (!cancelled && sequence === sequenceLegende) {
      legendPerte.value = { status: 'unavailable', legend: null }
    }
  }
}, { immediate: true })

const contenuMobilite = computed(() => {
  // Une comparaison qui change ne démonte pas le Cahier (le constructeur de
  // groupe reste ouvert pendant la nouvelle acquisition) : le contenu courant
  // reste affiché jusqu'au résultat, comme la capture PDF gelée.
  if (!faits.value) return null
  const base = resolveMobiliteThemeContent(faits.value, undefined, { accesV2Indisponible: !donneesAedar.value })
  return donneesAedar.value
    ? appliquerSectionsAedarV2(base, donneesAedar.value, legendPerte.value)
    : base
})
const paginationCahier = computed(() =>
  contenuMobilite.value
    ? cahierPaginationFor({} as Payload, contenuMobilite.value, true)
    : null,
)

const statutComparaisonNative = computed<'idle' | 'loading' | 'ready' | 'error' | 'unavailable'>(() => {
  if (statutFaits.value === 'error') return 'error'
  if (statutFaits.value !== 'ready') return 'loading'
  const resolutionActive = faitsResolution.value
  if (!resolutionActive) return 'unavailable'
  if (resolutionActive.membresErreur) return 'unavailable'
  return 'ready'
})
const erreurComparaisonNative = computed(() =>
  faitsResolution.value?.membresErreur ? 'La lecture de la comparaison a échoué.' : undefined,
)

const nomTerritoire = computed(() => cible.value?.nom ?? '')
const nomType = computed(() => (cible.value ? NOMS_TYPES[cible.value.type] : ''))

const echelons = computed(() => {
  const territoire = cible.value
  if (!territoire) return []
  return echelleContexte({ territoires: territoires.value } as Payload, territoire.territoire)
})

const listeLien = computed(() =>
  cible.value ? LIENS_LISTES[cible.value.type] ?? null : null,
)

const filAriane = computed<FilArianeEntree[]>(() => [
  { label: ACCUEIL_LABEL, to: '/' },
  listeLien.value
    ? { label: listeLien.value.nom, to: listeLien.value.chemin, current: true }
    : { label: 'Région', current: true },
])

function rechargerFiche(): void {
  retryFiche.value += 1
}
function rechargerFaitsMobilite(): void {
  retryFaits.value += 1
}

function retryAcquisitionTheme(): void {
  rechargerFaitsMobilite()
}
</script>

<template>
  <section
    class="fiche fiche--theme-mobilite fiche--mobilite-editoriale presentation-editorial"
    :aria-busy="chargementFiche ? 'true' : 'false'"
  >
    <EnTeteEditorial
      v-if="!chargementFiche && cible && !erreurFiche"
      :fil="filAriane"
      :titre="nomTerritoire"
      :type-label="nomType"
      :echelons="echelons"
    >
      <template #actions>
        <RouterLink class="fiche-lien-atelier" to="/atelier">Ouvrir dans l’Atelier</RouterLink>
      </template>
    </EnTeteEditorial>
    <EnTeteEditorial v-else :fil="filAriane">
      <div
        v-if="chargementFiche"
        class="fiche-chargement"
        role="status"
        :aria-label="TERRITOIRE_TEXTES.chargement"
      >
        <div class="squelette squelette--fil" />
        <div class="squelette squelette--titre" />
        <div class="squelette squelette--ligne" />
      </div>

      <div v-else-if="erreurFiche" class="etat-erreur">
        <AppIcon :icone="AlertCircle" :taille="28" class="etat-icone" />
        <p class="etat-texte">{{ erreurFiche }}</p>
        <button
          v-if="!miseAJourRequise"
          type="button"
          class="bouton-reessayer"
          @click="rechargerFiche"
        >
          {{ TERRITOIRE_TEXTES.reessayer }}
        </button>
      </div>

      <div v-else class="etat-vide">
        <AppIcon :icone="SearchX" :taille="28" class="etat-icone" />
        <p class="etat-texte">{{ TERRITOIRE_TEXTES.introuvable }}</p>
        <RouterLink class="etat-action" to="/communes">
          {{ TERRITOIRE_TEXTES.explorerCommunes }}
        </RouterLink>
      </div>
    </EnTeteEditorial>

    <p v-if="miseAJourRequise" class="fiche-notice" role="status">{{ MISE_A_JOUR_REQUISE_TEXT }}</p>

    <template v-if="typeValide && !erreurFiche">
      <div
        v-if="statutFaits === 'error'"
        class="etat-erreur"
        role="alert"
      >
        <p>{{ erreurFaits }}</p>
        <button
          v-if="!miseAJourRequise"
          type="button"
          @click="retryAcquisitionTheme"
        >
          {{ TERRITOIRE_TEXTES.reessayer }}
        </button>
      </div>
      <div class="fiche-corps">
        <div
          v-if="chargementFiche || (statutFaits === 'loading' && !contenuMobilite)"
          class="fiche-chargement-contenu"
          role="status"
          :aria-label="TERRITOIRE_TEXTES.chargementContenu"
        >
          <div class="squelette squelette--ligne" />
          <div class="squelette squelette--ligne" />
          <div class="squelette squelette--ligne" />
          <div class="squelette squelette--ligne" />
        </div>
        <template v-else-if="contenuMobilite && paginationCahier">
          <div
            id="panneau-mobilite"
            class="fiche-contenu"
            role="tabpanel"
            aria-labelledby="onglet-mobilite"
          >
            <ProductionMobiliteV2
              :content="contenuMobilite"
              :pagination="paginationCahier"
              :native-comparison-status="statutComparaisonNative"
              :native-comparison-error="erreurComparaisonNative"
              :retry-native-comparison="rechargerFaitsMobilite"
            />
          </div>
        </template>
      </div>
    </template>
  </section>
</template>

<style scoped>
.fiche {
  flex: 1;
  background: transparent;
}

.fiche-notice {
  width: fit-content;
  margin: var(--space-3) auto 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  color: var(--text-primary);
  font: var(--text-caption);
}

.fiche-corps {
  position: relative;
  isolation: isolate;
  width: 100%;
}

.fiche-contenu {
  width: 100%;
  max-width: var(--content-max-width);
  margin-inline: auto;
  padding: var(--space-6) var(--grid-margin-mobile) var(--space-12);
}

.fiche--mobilite-editoriale .fiche-contenu {
  max-width: 1640px;
}

.fiche-lien-atelier {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-primary);
  color: var(--text-primary);
  font: var(--text-caption);
  text-decoration: none;
}

.fiche-lien-atelier:hover {
  background: var(--surface-tertiary);
}
</style>
