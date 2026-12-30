<script setup lang="ts">
/**
 * La page d'un Cahier publié dans le dépôt (#1279) : `/cahiers/<identité>`.
 *
 * Le fichier est relu et vérifié contre son identité de contenu avant tout
 * affichage ; ses Pages se rendent comme un Cahier, liens ordinaires
 * compris (contexte publié). « Ouvrir dans l'Atelier » ouvre une copie en
 * référence — l'identité et le territoire, jamais le contenu copié.
 *
 * Les lectures vivent dans l'Évaluation du Cahier (#1653) : une session par
 * (Cahier, territoire), un état par fait, « en attente » unique — cette vue
 * ne pilote plus ni plan, ni chargement, ni jeton de lecture.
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
import { cahierMontreSources, LISTE_CONDITIONS_VIDE, pageFigures, type Cahier } from '@/cahier/cahier'
import { encodeCahierFragment } from '@/cahier/fragment'
import { chargerCahierPublie, copieReferencePublie, estIdentiteContenu, texteRaisonChargementPublie } from '@/cahier/publication'
import { contexteEvaluationRegles } from '@/cahier/regles/visibilitePage'
import { pagesProjeteesChoix } from '@/cahier/regles/projectionChoix'
import { useEvaluationCahier } from '@/cahier/evaluation/useEvaluationCahier'
import { useReglesPages } from '@/cahier/regles/useReglesPages'
import { useRegleModele } from '@/cahier/regles/useRegleModele'
import {
  CAHIER_PUBLIE_CHARGEMENT_TEXT, EVALUATION_CHARGEMENT_LABEL, FIGURE_RETENTER_LABEL, OUVRIR_DANS_ATELIER_LABEL,
  PUBLIE_ILLISIBLE_TEXT, REGLE_AUCUNE_PAGE_TEXT, REGLE_MODELE_PUBLIE_TEXT, SOURCES_LABEL,
} from '@/cahier/content'
import { cahierSources as sourcesDesFigures } from '@/cahier/figure/grammar'
import type { Territoire } from '@/payload/types'

const props = defineProps<{ identite: string }>()

const router = useRouter()
const cahier = ref<Cahier | null>(null)
const erreur = ref<string | null>(null)

/**
 * L'Évaluation du Cahier publié (#1653) : référence, découverte, Cellules des
 * Pages et des Règles — chaque fait lu une fois, état explicite. Le territoire
 * de la session est le repli du Cahier publié (type + id) ; la référence lue
 * enrichit l'affichage sans changer l'identité de la session.
 */
const evaluation = useEvaluationCahier({
  cahier: () => cahier.value,
  territoire: () => {
    const t = cahier.value?.territoire
    return t ? { territoire: t.id, type: t.type, nom: t.nom ?? t.id, departement: null, epci: null } : null
  },
})
const reference = evaluation.reference
const discovery = evaluation.discovery
const cohorts = evaluation.cohorts
const erreurLectures = evaluation.erreurLectures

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
 * retire les Pages dont la Règle, faits réglés, n'est pas Oui sur le
 * territoire du Cahier publié. En attente de l'Évaluation, une Page garde
 * sa place : « Aucune page ne s'applique » n'apparaît jamais en avance (#1645).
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
  conditions: () => cahier.value?.conditions ?? LISTE_CONDITIONS_VIDE,
  pageEnAttente: (page) => evaluation.pageEnAttente(page),
})
const pagesVisibles = reglesPages.pagesVisibles

/**
 * Règle de Modèle (#1655) : le Cahier publié ouvert directement pour un
 * territoire où elle n’est pas Oui dit qu’il ne s’y applique pas — réglée
 * seulement ; en attente, les Pages gardent leur place (ADR-0060 §8).
 */
const regleModele = useRegleModele({
  regle: () => cahier.value?.regle,
  territoire: () => territoire.value,
  contexte: () => contexteEvaluationRegles({
    reference: reference.value ?? [],
    cohorts: cohorts.value,
    discovery: discovery.value ?? [],
    territoire: territoire.value,
  }),
  conditions: () => cahier.value?.conditions ?? LISTE_CONDITIONS_VIDE,
  enAttente: () => evaluation.regleModeleEnAttente(),
  enEchec: () => evaluation.regleModeleEnEchec.value,
})
const sourcesCahier = computed(() =>
  cahier.value ? sourcesDesFigures(pagesProjeteesChoix(
    pagesVisibles.value,
    territoire.value,
    contexteEvaluationRegles({ reference: reference.value ?? [], cohorts: cohorts.value, discovery: discovery.value ?? [], territoire: territoire.value }),
    cahier.value.conditions ?? LISTE_CONDITIONS_VIDE,
    evaluation.faitsRegles(),
  ).flatMap((page) => pageFigures(page, cahier.value?.conditions ?? LISTE_CONDITIONS_VIDE)), cohorts.value, discovery.value ?? []) : [],
)
const montreSources = computed(() => (cahier.value ? cahierMontreSources({ ...cahier.value, pages: pagesVisibles.value }) : false))

async function ouvrirDansAtelier(): Promise<void> {
  if (!cahier.value) return
  const copie = copieReferencePublie(cahier.value, props.identite)
  const hash = await encodeCahierFragment(copie)
  await router.push({ path: '/atelier', hash })
}

/**
 * Seul le fichier publié se charge ici, gardé par jeton : une réponse après
 * changement d'identité ou démontage est ignorée. Les lectures du Cahier
 * relu relèvent de l'Évaluation, pas de ce chargement.
 */
let detruit = false
let jetonFichier: object | null = null

async function charger(jeton: object): Promise<void> {
  const active = () => !detruit && jeton === jetonFichier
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
}

watch(() => props.identite, () => {
  jetonFichier = {}
  cahier.value = null
  erreur.value = null
  void charger(jetonFichier)
})

onMounted(() => { jetonFichier = {}; void charger(jetonFichier) })
onUnmounted(() => { detruit = true; jetonFichier = null })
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
          <!-- Règle de Modèle (#1655) : l’échec de lecture prime sur le verdict
               (ADR-0060 §8 — jamais « ne s’applique pas » sur une donnée
               manquante) ; réglée et non Oui, le message dit l’inapplicabilité
               au lieu des Pages. En attente, rien n’est décidé. -->
          <div v-if="regleModele.enEchec.value" class="cahier-publie-etat" role="alert">
            <p>{{ erreurLectures }}</p>
            <button type="button" class="bouton-reessayer" @click="evaluation.reessayer()">{{ FIGURE_RETENTER_LABEL }}</button>
          </div>
          <p v-else-if="regleModele.nonAppliquee.value" class="cahier-publie-etat" role="status">{{ REGLE_MODELE_PUBLIE_TEXT }}</p>
          <template v-else>
          <p v-if="regleModele.enAttente.value" class="cahier-publie-etat" role="status">{{ EVALUATION_CHARGEMENT_LABEL }}</p>
          <div v-if="pagesVisibles.length === 0 && erreurLectures" class="cahier-publie-etat" role="alert">
            <p>{{ erreurLectures }}</p>
            <button type="button" class="bouton-reessayer" @click="evaluation.reessayer()">{{ FIGURE_RETENTER_LABEL }}</button>
          </div>
          <p v-else-if="pagesVisibles.length === 0" class="cahier-publie-etat">{{ REGLE_AUCUNE_PAGE_TEXT }}</p>
          <PresentationPage
            v-for="(page, index) in pagesVisibles"
            :key="page.id"
            :page="page"
            :index="index + 1"
            :total-pages="pagesVisibles.length"
            :reference="reference ?? []"
            :cohorts="cohorts"
            :discovery="discovery ?? []"
            :loading="evaluation.enAttente.value"
            :erreur="erreurLectures"
            :conditions-du-cahier="cahier?.conditions ?? LISTE_CONDITIONS_VIDE"
            :erreur-figure="(spec) => evaluation.erreurFigure(spec)"
            :en-attente="reglesPages.estEnAttente(page.id)"
            :peut-reessayer="true"
            :territoire="territoire"
            :faits-regles="evaluation.faitsRegles()"
            liens-publies
            @reessayer="evaluation.reessayer()"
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
          </template>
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
.bouton-reessayer {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--accent-primary);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.bouton-reessayer:hover { color: var(--accent-hover); }
.bouton-reessayer:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
</style>
