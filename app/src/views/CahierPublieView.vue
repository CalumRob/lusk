<script setup lang="ts">
/**
 * La page d'un Cahier publié dans le dépôt (#1279) : `/cahiers/<identité>`.
 *
 * Le fichier est relu et vérifié contre son identité de contenu avant tout
 * affichage ; ses Pages se rendent comme un Cahier, liens ordinaires
 * compris (contexte publié). « Ouvrir dans l'Atelier » ouvre une copie en
 * référence — l'identité et le territoire, jamais le contenu copié.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import '@/fiche/prototype/cahierLayout.css'
import '@/styles/editorialPage.css'
import '@/styles/cahierShell.css'
import { EDITORIAL_PAGE_ROLES } from '@/styles/editorialPageRoles'

import EnTeteEditorial from '@/components/EnTeteEditorial.vue'
import LigneSource from '@/components/LigneSource.vue'
import type { FilArianeEntree } from '@/components/EnTeteEditorial.vue'
import { ACCUEIL_LABEL } from '@/components/enTeteContent'
import PresentationPage from '@/cahier/PresentationPage.vue'
import { lecturesChoixPage, planifierLecturesCritiques } from '@/atelier/acquisition'
import { decouverteDepuisCatalogue, territoiresDepuisReference } from '@/atelier/decouverteV2'
import { useLectureOrchestration } from '@/atelier/useLectureOrchestration'
import { catalogue as chargerCatalogueV2, reference as chargerReferenceV2 } from '@/donnees'
import { cahierFigures, cahierMontreSources, pageFigures, type Cahier } from '@/cahier/cahier'
import { encodeCahierFragment } from '@/cahier/fragment'
import { chargerCahierPublie, copieReferencePublie, estIdentiteContenu, texteRaisonChargementPublie } from '@/cahier/publication'
import { contexteEvaluationRegles } from '@/cahier/regles/visibilitePage'
import { useReglesPages } from '@/cahier/regles/useReglesPages'
import {
  CAHIER_PUBLIE_CHARGEMENT_TEXT, FIGURE_REFERENCE_INDISPONIBLE_TEXT, FIGURE_VALEURS_INDISPONIBLES_TEXT,
  OUVRIR_DANS_ATELIER_LABEL, PUBLIE_ILLISIBLE_TEXT, REGLE_AUCUNE_PAGE_TEXT, SOURCES_LABEL,
} from '@/cahier/content'
import { cahierSources as sourcesDesFigures } from '@/cahier/figure/grammar'
import type { FigureDiscoveryResource } from '@/cahier/figure/discovery'
import type { AdmittedCohort } from '@/atelier/types'
import type { Territoire } from '@/payload/types'

const props = defineProps<{ identite: string }>()

const router = useRouter()
const cahier = ref<Cahier | null>(null)
const erreur = ref<string | null>(null)
const reference = ref<Territoire[] | null>(null)
const discovery = ref<FigureDiscoveryResource[] | null>(null)
const cohorts = ref<AdmittedCohort[]>([])
let detruit = false
const { lecturesEnVol, voieCritique, versionLecture, lancerLectures, annulerTout } = useLectureOrchestration({
  cohorts,
  detruit: () => detruit,
})
const lecturesEnChargement = ref(false)
const erreurLectures = ref<string | null>(null)

const filAriane = computed<FilArianeEntree[]>(() => [
  { label: ACCUEIL_LABEL, to: '/' },
  { label: cahier.value?.title ?? CAHIER_PUBLIE_CHARGEMENT_TEXT, current: true },
])

const territoire = computed<Territoire | null>(() => {
  const t = cahier.value?.territoire
  if (!t) return null
  const trouve = reference.value?.find((r) => r.type === t.type && r.territoire === t.id)
  if (trouve) return trouve
  return { territoire: t.id, type: t.type, nom: t.nom ?? t.id, departement: null, epci: null }
})

/**
 * Règles de Page (#1631) : le Cahier publié est un Format — la même
 * projection que le sommaire et l'Aperçu de l'Atelier (`useReglesPages`)
 * retire les Pages dont la Règle n'est pas Oui sur le territoire du Cahier
 * publié. Le plan de lecture ci-dessous charge d'abord les Cellules des
 * Conditions de toutes les Pages : sans elles, une Condition Valeur serait
 * jugée Inconnu — et la projection ne masque jamais une Page en attente.
 */
const reglesPages = useReglesPages({
  pages: () => cahier.value?.pages ?? [],
  territoire: () => territoire.value,
  contexte: () => contexteEvaluationRegles({
    reference: reference.value ?? [],
    cohorts: cohorts.value,
    discovery: discovery.value ?? [],
    territoire: territoire.value,
  }),
  lecturesEnVol: () => lecturesEnVol.cles.value,
})
const pagesVisibles = reglesPages.pagesVisibles
const sourcesCahier = computed(() =>
  cahier.value ? sourcesDesFigures(pagesVisibles.value.flatMap(pageFigures), cohorts.value, discovery.value ?? []) : [],
)
const montreSources = computed(() => (cahier.value ? cahierMontreSources({ ...cahier.value, pages: pagesVisibles.value }) : false))

async function ouvrirDansAtelier(): Promise<void> {
  if (!cahier.value) return
  const copie = copieReferencePublie(cahier.value, props.identite)
  const hash = await encodeCahierFragment(copie)
  await router.push({ path: '/atelier', hash })
}

/**
 * Le chargement est gardé comme dans l'Atelier : réponse après démontage ou
 * après changement d'identité ignorée — seule la génération courante parle.
 */
let generation = 0

async function charger(gen: number): Promise<void> {
  const active = () => !detruit && gen === generation
  if (!estIdentiteContenu(props.identite)) {
    if (active()) erreur.value = PUBLIE_ILLISIBLE_TEXT
    return
  }
  const lu = await chargerCahierPublie(props.identite)
  if (!active()) return
  if (!lu.ok) {
    erreur.value = texteRaisonChargementPublie(lu.raison)
    return
  }
  cahier.value = lu.cahier

  // Même acquisition que l'Aperçu de l'Atelier : référence, découverte,
  // puis les Cellules des Pages par le planificateur partagé.
  try {
    const refLue = territoiresDepuisReference(await chargerReferenceV2())
    if (active()) reference.value = refLue
  } catch {
    if (active()) erreurLectures.value = FIGURE_REFERENCE_INDISPONIBLE_TEXT
  }
  if (!active()) return
  try {
    const decouverte = decouverteDepuisCatalogue(await chargerCatalogueV2())
    if (active()) discovery.value = decouverte
  } catch {
    if (active()) erreurLectures.value = FIGURE_VALEURS_INDISPONIBLES_TEXT
    return
  }
  if (!active() || !discovery.value || (!cahierFigures(lu.cahier).length && !lu.cahier.pages.some((p) => p.regle || lecturesChoixPage(p).length > 0))) return
  await planifierFigures(lu.cahier, active)
}

// Le même plan critique que l'Atelier (revue r3) : toutes les Pages sont
// critiques ici, Figures et Conditions comprises, dédupliqué une fois.
// Multi-passe (#1632) : après un settle qui ajoute des cohortes (conditions),
// on replanifie pour charger les figures de la branche retenue.
async function planifierFigures(c: Cahier, active: () => boolean = () => !detruit): Promise<void> {
  if (!active() || !discovery.value) return
  const projection = {
    territoire: territoire.value,
    ctx: contexteEvaluationRegles({
      reference: reference.value ?? [],
      cohorts: cohorts.value,
      discovery: discovery.value,
      territoire: territoire.value,
    }),
    clesEnVol: lecturesEnVol.cles.value,
  }
  const { missing: refs } = planifierLecturesCritiques(
    c.pages, null, [], c.territoire?.type ?? null, discovery.value!, [], projection,
  )
  if (!refs.length || !active()) return
  lecturesEnChargement.value = true
  const issue = await lancerLectures(voieCritique, refs, true)
  if (!active()) return
  if (issue === 'echec') erreurLectures.value = FIGURE_VALEURS_INDISPONIBLES_TEXT
  lecturesEnChargement.value = false
}

watch(() => props.identite, () => {
  generation += 1
  // Item 6 : la lecture critique de l’identité précédente est annulée ET
  // périmée (séquences) — ses cohortes ne fusionneront jamais dans ce Cahier.
  annulerTout()
  cahier.value = null
  erreur.value = null
  reference.value = null
  discovery.value = null
  cohorts.value = []
  lecturesEnVol.reinitialiser()
  erreurLectures.value = null
  lecturesEnChargement.value = false
  void charger(generation)
})

watch(versionLecture, () => { if (cahier.value) void planifierFigures(cahier.value) })
onMounted(() => { void charger(generation) })
onUnmounted(() => { detruit = true; generation += 1; annulerTout() })
</script>

<template>
  <article class="editorial-page cahier presentation-editorial cahier--sans-grille" :style="EDITORIAL_PAGE_ROLES">
    <EnTeteEditorial :fil="filAriane">
      <template #titre>
        <h1 class="cahier-publie-titre">{{ cahier?.title ?? CAHIER_PUBLIE_CHARGEMENT_TEXT }}</h1>
      </template>
      <template #actions>
        <button
          v-if="cahier"
          type="button"
          class="entete-lien cahier-publie-ouvrir"
          @click="ouvrirDansAtelier"
        >
          {{ OUVRIR_DANS_ATELIER_LABEL }}
        </button>
      </template>
    </EnTeteEditorial>

    <p v-if="erreur" class="cahier-publie-etat" role="alert">{{ erreur }}</p>
    <p v-else-if="!cahier" class="cahier-publie-etat" role="status">{{ CAHIER_PUBLIE_CHARGEMENT_TEXT }}</p>
    <div v-else class="atelier-wrap">
      <div class="cahier-reader cahier-reader--seule">
        <div class="cahier-main">
          <div class="cahier-pages">
          <p v-if="pagesVisibles.length === 0" class="cahier-publie-etat">{{ REGLE_AUCUNE_PAGE_TEXT }}</p>
          <PresentationPage
            v-for="(page, index) in pagesVisibles"
            :key="page.id"
            :page="page"
            :index="index + 1"
            :total-pages="pagesVisibles.length"
            :reference="reference ?? []"
            :cohorts="cohorts"
            :discovery="discovery ?? []"
            :loading="lecturesEnChargement"
            :erreur="erreurLectures"
            :territoire="territoire"
            liens-publies
          />

          <section v-if="montreSources" class="atelier-page atelier-sources editorial-sheet" aria-labelledby="cahier-publie-sources-titre">
            <header class="page-heading editorial-rule">
              <h2 id="cahier-publie-sources-titre" class="atelier-page-titre editorial-page-title">{{ SOURCES_LABEL }}</h2>
            </header>
            <ul v-if="sourcesCahier.length > 0" class="atelier-sources__liste">
              <li v-for="(source, index) in sourcesCahier" :key="`${source.sourceId}-${source.vintageId ?? ''}-${source.version ?? ''}-${index}`">
                <LigneSource :source="source" />
              </li>
            </ul>
          </section>
          </div>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
/* Le reader partage, sans colonne sommaire : la feuille occupe la colonne
   principale, comme dans l'Atelier Aperçu (le sommaire est du chrome). */
.cahier-reader--seule { grid-template-columns: minmax(0, 1fr); }
.cahier-publie-titre { margin: 0; }
.cahier-publie-etat { max-width: 1640px; margin: 0 auto; padding: var(--space-8) var(--grid-margin-mobile); }
</style>
