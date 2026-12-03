<script setup lang="ts">
/**
 * L'Atelier (#1271, #1285) — l'unique éditeur public d'un Cahier (ADR-0051).
 *
 * Le Cahier est Pages → Rangées → Blocs de texte. Une seule Page est affichée
 * à la fois ; le sommaire les liste toutes, choisit celle qui est ouverte et
 * porte les commandes de Page (réordonner, ajouter). La Page choisie est
 * explicite dans le fragment d'URL, à côté du Cahier : recharger, « Partager »
 * ou suivre un lien rouvre exactement cette Page.
 *
 * L'en-tête est celui des pages de Territoire, partagé (`EnTeteEditorial`) :
 * fil d'Ariane, titre du Cahier éditable en ligne et, dessous, « Partager » ·
 * « Mes cahiers ». La bande du Cahier prend la teinte de la fiche de
 * production.
 *
 * La page Sources ferme toujours le Cahier et n'a pas de bouton de retrait.
 * « Ajouter une figure » reste absent tant que le drapeau de contenu ne
 * l'active pas (#1272).
 *
 * Un `/atelier` nu ouvre le Cahier le plus récemment modifié de l'appareil ;
 * un fragment `#c=` gagne toujours. Le travail est gardé sur l'appareil
 * (« Mes cahiers ») et reflété dans le fragment d'URL ; l'ancien lien `?c=`
 * est importé avec une notice, jamais réécrit dans la requête. Le Cahier
 * lui-même est pur : il vient de `@/cahier/cahier`, pas d'ici.
 */
import { Trash2 } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import {
  LINK_PARAM, decodeAtelierLink, type ProseBlock as ProseBlockState,
} from '@/atelier'
import SommairePages from '@/atelier/SommairePages.vue'
import type { EntreeSommaire } from '@/atelier/SommairePages.vue'
import EnTeteEditorial from '@/components/EnTeteEditorial.vue'
import type { FilArianeEntree } from '@/components/EnTeteEditorial.vue'
import {
  cahierMontreSources, emptyCahier, emptyPage, modifierBlocs, newCahierId, pageBlocCount, pageHasBlocs,
  type Cahier, type CahierPage, type TextBloc,
} from '@/cahier/cahier'
import {
  ACCUEIL_LABEL, ANNULER_LABEL, ATELIER_LABEL, CAHIER_FIGURES_ENABLED, DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE,
  EMPTY_PAGE_TEXT, LIEN_COPIE_LABEL, MES_CAHIERS_LABEL, NOUVEAU_CAHIER_LABEL, PARTAGER_LABEL, SOMMAIRE_LABEL,
  SOURCES_LABEL, SUPPRIMER_LABEL, TITRE_CAHIER_LABEL, TITRE_PAGE_LABEL,
  detailSuppressionCahier, detailSuppressionPage, pagePrecedenteLabel, pageSuivanteLabel, retirerPageLabel,
  titreSuppressionCahier, titreSuppressionPage,
} from '@/cahier/content'
import { createDeviceCahierStore, type CahierSummary } from '@/cahier/deviceStore'
import {
  cahierFragmentPage, cahierFragmentToken, decodeCahierFragment, encodeCahierFragment, withCahierPage,
} from '@/cahier/fragment'
import CahierDialog from '@/fiche/prototype/CahierDialog.vue'
import AppIcon from '@/components/AppIcon.vue'
// #1093 — le module TS est l'unique propriétaire des règles de couleur ; la
// coquille CSS ne fait que les consommer. Même carte liée que le Cahier.
import { EDITORIAL_PAGE_ROLES } from '@/styles/editorialPageRoles'
// Le style de prose de production est importé, jamais recopié (#1074/#1093).
import '@/fiche/prototype/cahierLayout.css'
// #1093 — la coquille éditoriale a un seul propriétaire, partagé avec le Cahier.
import '@/styles/editorialPage.css'
// #1271 — le spine + la grille de Pages + le sommaire ont un seul propriétaire,
// partagé avec le Cahier de production.
import '@/styles/cahierShell.css'

import EditableText from '../atelier/EditableText.vue'
import IconButton from '../atelier/IconButton.vue'
import ProseBlock from '../atelier/ProseBlock.vue'
import '../atelier/atelierPage.css'

interface DemandeSuppression {
  cible: 'page' | 'cahier'
  titre: string
  detail: string | null
  pageId?: string
  cahierId?: string
}

const route = useRoute()
const router = useRouter()
const store = createDeviceCahierStore()

/** Le fil d'Ariane de l'en-tête partagé (#1285). */
const filAriane: FilArianeEntree[] = [
  { label: ACCUEIL_LABEL, to: '/' },
  { label: ATELIER_LABEL, current: true },
]

const cahier = ref<Cahier>(emptyCahier())
const notice = ref<string | undefined>()
const mesCahiers = ref<CahierSummary[]>([])
const panneauOuvert = ref(false)
const nouveauBloc = ref<string | null>(null)
const copie = ref(false)
const suppression = ref<DemandeSuppression | null>(null)
const boutonAnnuler = ref<HTMLButtonElement | null>(null)
/** L'identité de la Page affichée, ou `sources` pour la partie finale. */
const pageSelectionnee = ref('')

let declencheurSuppression: HTMLElement | null = null
let minuteur: ReturnType<typeof setTimeout> | undefined
let minuteurCopie: ReturnType<typeof setTimeout> | undefined
let restauree = false
/** Chargement programmatique : le watcher ne doit pas le compter comme édition. */
let chargementProgramme = false
/** Un Cahier propre (ouvert, jamais édité) n'est pas réécrit dans la liste. */
let cahierPropre = true

const pages = computed(() => cahier.value.pages)
const montreSources = computed(() => cahierMontreSources(cahier.value))
const titreSuppression = computed(() => suppression.value?.titre ?? '')
const detailSuppression = computed(() => suppression.value?.detail ?? null)

const entreesSommaire = computed<EntreeSommaire[]>(() => {
  const courantes = pages.value
  const entrees: EntreeSommaire[] = courantes.map((page, index) => ({
    id: page.id,
    ancre: `page-${page.id}`,
    numero: numeroPage(index + 1),
    label: page.title || DEFAULT_PAGE_TITLE,
    page: true,
    premiere: index === 0,
    derniere: index === courantes.length - 1,
  }))
  if (montreSources.value) {
    entrees.push({
      id: 'sources',
      ancre: 'sources',
      numero: numeroPage(courantes.length + 1),
      label: SOURCES_LABEL,
      page: false,
      premiere: false,
      derniere: false,
    })
  }
  return entrees
})

const entreeSelectionnee = computed(() =>
  entreesSommaire.value.find((entree) => entree.id === pageSelectionnee.value) ?? entreesSommaire.value[0]!)
const pageCourante = computed(() =>
  pages.value.find((page) => page.id === pageSelectionnee.value) ?? pages.value[0]!)
const sourcesAffichees = computed(() => montreSources.value && pageSelectionnee.value === 'sources')
const indexSelection = computed(() =>
  entreesSommaire.value.findIndex((entree) => entree.id === entreeSelectionnee.value.id))
const entreePrecedente = computed(() =>
  indexSelection.value > 0 ? entreesSommaire.value[indexSelection.value - 1]! : null)
const entreeSuivante = computed(() =>
  indexSelection.value >= 0 && indexSelection.value < entreesSommaire.value.length - 1
    ? entreesSommaire.value[indexSelection.value + 1]!
    : null)

function numeroPage(numero: number): string {
  return String(numero).padStart(2, '0')
}

/** Les identités sélectionnables du Cahier courant, Pages puis Sources. */
function idsSelectionnables(candidate: Cahier = cahier.value): string[] {
  return [
    ...candidate.pages.map((page) => page.id),
    ...(cahierMontreSources(candidate) ? ['sources'] : []),
  ]
}

/** Une sélection qui ne désigne plus rien retombe sur la première Page. */
function normaliserSelection(): void {
  if (!idsSelectionnables().includes(pageSelectionnee.value)) {
    pageSelectionnee.value = cahier.value.pages[0]!.id
  }
}

function changerTitreCahier(titre: string): void {
  cahier.value = { ...cahier.value, title: titre.trim() || DEFAULT_CAHIER_TITLE }
}

function definirPages(nouvelles: CahierPage[]): void {
  cahier.value = { ...cahier.value, pages: nouvelles }
  normaliserSelection()
}

/** Charge un Cahier sans le marquer comme édité ni le réécrire sur l'appareil. */
function chargerCahier(nouveau: Cahier, page?: string | null): void {
  chargementProgramme = true
  cahier.value = nouveau
  const ids = idsSelectionnables(nouveau)
  pageSelectionnee.value = page && ids.includes(page) ? page : nouveau.pages[0]!.id
  cahierPropre = true
  void nextTick(() => { chargementProgramme = false })
}

/** Le focus suit le changement de Page : la tête de la Page ouverte, jamais le sommaire. */
function focusPage(id: string): void {
  if (id === 'sources') {
    document.getElementById('atelier-sources-titre')?.focus()
    return
  }
  const titre = document.getElementById(`page-titre-${id}`)
  titre?.querySelector<HTMLElement>('.atelier-titre-bouton')?.focus()
}

/* --------------------------------------------------------------- Pages */

async function choisirPage(id: string): Promise<void> {
  if (!entreesSommaire.value.some((entree) => entree.id === id)) return
  pageSelectionnee.value = id
  await nextTick()
  focusPage(id)
  await ecrireFragment()
}

async function ajouterPage(): Promise<void> {
  const page = emptyPage(undefined, DEFAULT_PAGE_TITLE)
  definirPages([...cahier.value.pages, page])
  await choisirPage(page.id)
}

function titrerPage(pageId: string, titre: string): void {
  definirPages(cahier.value.pages.map((page) =>
    page.id === pageId ? { ...page, title: titre.trim() || DEFAULT_PAGE_TITLE } : page))
}

function deplacerPage(pageId: string, delta: -1 | 1): void {
  const index = cahier.value.pages.findIndex((page) => page.id === pageId)
  const cible = index + delta
  if (index < 0 || cible < 0 || cible >= cahier.value.pages.length) return
  const suivantes = [...cahier.value.pages]
  const [deplacee] = suivantes.splice(index, 1)
  suivantes.splice(cible, 0, deplacee!)
  definirPages(suivantes)
  void ecrireFragment()
}

/** Dépose la Page glissée à la place de la Page cible, sans changer la sélection. */
function deplacerVers(pageId: string, cibleId: string): void {
  const depuis = cahier.value.pages.findIndex((page) => page.id === pageId)
  const vers = cahier.value.pages.findIndex((page) => page.id === cibleId)
  if (depuis < 0 || vers < 0 || depuis === vers) return
  const suivantes = [...cahier.value.pages]
  const [deplacee] = suivantes.splice(depuis, 1)
  suivantes.splice(vers, 0, deplacee!)
  definirPages(suivantes)
  void ecrireFragment()
}

function retirerPage(pageId: string): void {
  if (cahier.value.pages.length <= 1) return
  const index = cahier.value.pages.findIndex((page) => page.id === pageId)
  if (index < 0) return
  const etaitSelectionnee = pageSelectionnee.value === pageId
  const suivantes = cahier.value.pages.filter((page) => page.id !== pageId)
  definirPages(suivantes)
  // La Page ouverte disparaît : ouvrir sa voisine et lui donner le focus.
  if (!etaitSelectionnee) return
  const prochaine = suivantes[Math.min(index, suivantes.length - 1)]!
  void choisirPage(prochaine.id)
}

function demanderSuppressionPage(page: CahierPage): void {
  declencheurSuppression = document.activeElement instanceof HTMLElement ? document.activeElement : null
  suppression.value = {
    cible: 'page',
    pageId: page.id,
    titre: titreSuppressionPage(page.title || DEFAULT_PAGE_TITLE),
    detail: detailSuppressionPage(pageBlocCount(page)),
  }
}

function demanderSuppressionCahier(entree: CahierSummary): void {
  const cible = entree.id === cahier.value.id ? cahier.value : store.load(entree.id)
  if (!cible) {
    notice.value = 'Ce cahier est introuvable sur cet appareil.'
    rafraichirMesCahiers()
    return
  }
  declencheurSuppression = document.activeElement instanceof HTMLElement ? document.activeElement : null
  suppression.value = {
    cible: 'cahier',
    cahierId: entree.id,
    titre: titreSuppressionCahier(cible.title),
    detail: detailSuppressionCahier(cible.pages.length),
  }
}

function annulerSuppression(): void {
  const declencheur = declencheurSuppression
  declencheurSuppression = null
  suppression.value = null
  void nextTick(() => declencheur?.focus())
}

function confirmerSuppression(): void {
  const demande = suppression.value
  declencheurSuppression = null
  suppression.value = null
  if (!demande) return
  if (demande.cible === 'page' && demande.pageId) {
    retirerPage(demande.pageId)
  } else if (demande.cible === 'cahier' && demande.cahierId) {
    void supprimerCahier(demande.cahierId)
  }
}

watch(suppression, async (demande) => {
  if (!demande) return
  await nextTick()
  boutonAnnuler.value?.focus()
})

/* --------------------------------------------------------------- Blocs */

function ajouterTexte(pageId: string): void {
  const bloc: TextBloc = { kind: 'text', id: newCahierId('bloc'), markdown: '' }
  cahier.value = modifierBlocs(cahier.value, pageId, { operation: 'ajouter', bloc })
  nouveauBloc.value = bloc.id
}

function enregistrerTexte(pageId: string, blocId: string, markdown: string): void {
  const bloc: TextBloc = { kind: 'text', id: blocId, markdown }
  cahier.value = modifierBlocs(cahier.value, pageId, { operation: 'remplacer', bloc })
  if (nouveauBloc.value === blocId) nouveauBloc.value = null
}

function retirerBloc(pageId: string, blocId: string): void {
  cahier.value = modifierBlocs(cahier.value, pageId, { operation: 'retirer', blocId })
  if (nouveauBloc.value === blocId) nouveauBloc.value = null
}

/* -------------------------------------------------------- Mes cahiers */

function rafraichirMesCahiers(): void {
  mesCahiers.value = store.list()
}

function basculerPanneau(): void {
  panneauOuvert.value = !panneauOuvert.value
  if (panneauOuvert.value) rafraichirMesCahiers()
}

async function nouveauCahier(): Promise<void> {
  // Ne jamais perdre l'édition en attente du Cahier qu'on quitte.
  await flush()
  chargerCahier(emptyCahier())
  nouveauBloc.value = null
  panneauOuvert.value = false
  notice.value = undefined
  await ecrireFragment()
}

async function ouvrirCahier(id: string): Promise<void> {
  await flush()
  const charge = store.load(id)
  if (!charge) {
    notice.value = 'Ce cahier est introuvable sur cet appareil.'
    rafraichirMesCahiers()
    return
  }
  chargerCahier(charge)
  nouveauBloc.value = null
  panneauOuvert.value = false
  notice.value = undefined
  await ecrireFragment()
}

async function supprimerCahier(id: string): Promise<void> {
  // Vider d'abord l'édition en attente : supprimer ne doit pas emporter un
  // dernier mot non enregistré, même si le Cahier visé est celui qu'on quitte.
  await flush()
  let supprime = true
  try {
    store.remove(id)
  } catch {
    supprime = false
    notice.value = 'Suppression impossible : le Cahier reste sur cet appareil.'
  }
  rafraichirMesCahiers()
  if (!supprime || id !== cahier.value.id) return
  // Le Cahier courant a disparu : ouvrir le suivant, ou un Cahier vide qui ne
  // sera enregistré qu'à la première édition (jamais un fantôme dans la liste).
  const suivant = mesCahiers.value[0]
  chargerCahier((suivant ? store.load(suivant.id) : null) ?? emptyCahier())
  nouveauBloc.value = null
  await ecrireFragment()
  void nextTick(() => focusPage(pageSelectionnee.value))
}

/* ----------------------------------------- travail local et fragment */

async function ecrireFragment(): Promise<void> {
  try {
    const hash = withCahierPage(
      await encodeCahierFragment(cahier.value), pageSelectionnee.value || null)
    // Le fragment, jamais la requête : un ancien `?c=` disparaît au passage.
    if (route.hash !== hash) await router.replace({ path: route.path, hash })
  } catch {
    // Un fragment impossible ne doit jamais empêcher l'enregistrement local.
  }
}

async function persister(): Promise<void> {
  if (!cahierPropre) {
    try {
      // Écriture synchrone : c'est elle qui survit à `pagehide`.
      store.save(cahier.value)
      cahierPropre = true
    } catch {
      notice.value = 'Enregistrement local impossible : le Cahier n’est pas gardé sur cet appareil.'
    }
    rafraichirMesCahiers()
  }
  await ecrireFragment()
}

function planifierPersistance(): void {
  clearTimeout(minuteur)
  minuteur = setTimeout(() => { void persister() }, 400)
}

/** Vide le différé : dernier filet avant fermeture, masquage ou démontage. */
async function flush(): Promise<void> {
  if (!restauree) return
  clearTimeout(minuteur)
  await persister()
}

function surPagehide(): void {
  void flush()
}

function surVisibilite(): void {
  if (document.visibilityState === 'hidden') void flush()
}

watch(cahier, () => {
  if (!restauree || chargementProgramme) return
  cahierPropre = false
  planifierPersistance()
}, { deep: true })

/** Le retour à une Page depuis l'historique suit le fragment, sans le réécrire. */
watch(() => route.hash, (hash) => {
  if (!restauree || !cahierFragmentToken(hash)) return
  const page = cahierFragmentPage(hash)
  if (!page || page === pageSelectionnee.value) return
  if (!entreesSommaire.value.some((entree) => entree.id === page)) return
  pageSelectionnee.value = page
  void nextTick(() => focusPage(page))
})

/* -------------------------------------------------------------- partage */

async function partager(): Promise<void> {
  const hash = withCahierPage(
    await encodeCahierFragment(cahier.value), pageSelectionnee.value || null)
  const href = router.resolve({ path: route.path, hash }).href
  const url = `${window.location.origin}${href}`
  try {
    await navigator.clipboard.writeText(url)
    copie.value = true
    clearTimeout(minuteurCopie)
    minuteurCopie = setTimeout(() => { copie.value = false }, 2200)
  } catch {
    notice.value = 'Copie impossible : le lien est dans la barre d’adresse.'
  }
}

/* ---------------------------------------------------------- restauration */

async function importerAncienLien(encode: string): Promise<{ cahier: Cahier; notice: string }> {
  const decode = await decodeAtelierLink(encode)
  if (decode.notice) {
    return { cahier: emptyCahier(), notice: `Ancien lien Atelier : ${decode.notice}` }
  }
  const prose = decode.state.blocks.filter((bloc): bloc is ProseBlockState => bloc.kind === 'prose')
  const titre = decode.state.title.trim() || DEFAULT_CAHIER_TITLE
  const page = emptyPage(newCahierId('page'), titre)
  if (prose.length > 0) {
    page.rangees = [{
      id: newCahierId('rangee'),
      colonnes: [{ blocs: prose.map((bloc) => ({ kind: 'text', id: bloc.id, markdown: bloc.markdown })) }],
    }]
  }
  const figures = decode.state.blocks.length - prose.length
  return {
    cahier: { ...emptyCahier(), title: titre, pages: [page] },
    notice: figures > 0
      ? 'Ancien lien Atelier importé : les figures ne sont pas encore reprises.'
      : 'Ancien lien Atelier importé dans un Cahier.',
  }
}

async function restaurer(): Promise<void> {
  const ancien = route.query[LINK_PARAM]
  if (typeof ancien === 'string' && ancien) {
    const importe = await importerAncienLien(ancien)
    chargerCahier(importe.cahier)
    notice.value = importe.notice
    return
  }
  if (cahierFragmentToken(route.hash)) {
    const decode = await decodeCahierFragment(route.hash)
    chargerCahier(decode.cahier, cahierFragmentPage(route.hash))
    notice.value = decode.notice
    return
  }
  // Un `/atelier` nu ouvre le Cahier le plus récemment modifié de l'appareil ;
  // à défaut, un Cahier vide qui n'entrera dans la liste qu'à la première édition.
  rafraichirMesCahiers()
  const recent = mesCahiers.value[0]
  chargerCahier((recent ? store.load(recent.id) : null) ?? emptyCahier())
}

onMounted(async () => {
  await restaurer()
  restauree = true
  rafraichirMesCahiers()
  await ecrireFragment()
  window.addEventListener('pagehide', surPagehide)
  document.addEventListener('visibilitychange', surVisibilite)
})

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', surPagehide)
  document.removeEventListener('visibilitychange', surVisibilite)
  clearTimeout(minuteur)
  clearTimeout(minuteurCopie)
  // Le store est écrit de façon synchrone ; le fragment suit dans la mesure où
  // le navigateur laisse la promesse se terminer.
  void flush()
})
</script>

<template>
  <article
    class="atelier editorial-page presentation-editorial cahier--sans-grille"
    :style="EDITORIAL_PAGE_ROLES"
  >
    <EnTeteEditorial :fil="filAriane">
      <template #titre>
        <EditableText
          id="atelier-titre"
          class="atelier-cahier-titre"
          tag="h1"
          :label="TITRE_CAHIER_LABEL"
          :model-value="cahier.title"
          @commit="changerTitreCahier"
        />
      </template>
      <template #actions>
        <button type="button" class="atelier-lien atelier-partager" @click="partager">
          <span aria-live="polite">{{ copie ? LIEN_COPIE_LABEL : PARTAGER_LABEL }}</span>
        </button>
        <span class="atelier-lien-separateur" aria-hidden="true">·</span>
        <button type="button" class="atelier-lien atelier-mes-cahiers-bouton" @click="basculerPanneau">
          {{ MES_CAHIERS_LABEL }}
        </button>
      </template>
    </EnTeteEditorial>

    <div class="atelier-corps">
      <div class="atelier-wrap">
        <p v-if="notice" class="atelier-notice" role="status">{{ notice }}</p>

        <section v-if="panneauOuvert" class="atelier-mes-cahiers" aria-labelledby="atelier-mes-cahiers-titre">
          <div class="atelier-mes-cahiers__entete">
            <h2 id="atelier-mes-cahiers-titre" class="atelier-mes-cahiers__titre">{{ MES_CAHIERS_LABEL }}</h2>
            <button type="button" class="atelier-nouveau-cahier" @click="nouveauCahier">
              {{ NOUVEAU_CAHIER_LABEL }}
            </button>
          </div>
          <p v-if="mesCahiers.length === 0" class="atelier-mes-cahiers__vide">
            Aucun cahier sur cet appareil pour l’instant.
          </p>
          <ul v-else>
            <li v-for="entree in mesCahiers" :key="entree.id">
              <button type="button" class="atelier-ouvrir-cahier" @click="ouvrirCahier(entree.id)">
                {{ entree.title }}
              </button>
              <button
                type="button"
                class="atelier-supprimer-cahier"
                :aria-label="`Supprimer ${entree.title}`"
                @click="demanderSuppressionCahier(entree)"
              >
                <AppIcon :icone="Trash2" :taille="14" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </section>

        <div class="cahier-reader">
          <details class="mobile-index">
            <summary>{{ SOMMAIRE_LABEL }}</summary>
            <SommairePages
              :entrees="entreesSommaire"
              :selection="pageSelectionnee"
              :label="SOMMAIRE_LABEL"
              @selectionner="choisirPage"
              @monter="deplacerPage(entreeSelectionnee.id, -1)"
              @descendre="deplacerPage(entreeSelectionnee.id, 1)"
              @ajouter="ajouterPage"
              @deplacer-vers="deplacerVers"
            />
          </details>

          <aside class="cahier-spine">
            <p class="spine-title">{{ SOMMAIRE_LABEL }}</p>
            <SommairePages
              :entrees="entreesSommaire"
              :selection="pageSelectionnee"
              :label="SOMMAIRE_LABEL"
              @selectionner="choisirPage"
              @monter="deplacerPage(entreeSelectionnee.id, -1)"
              @descendre="deplacerPage(entreeSelectionnee.id, 1)"
              @ajouter="ajouterPage"
              @deplacer-vers="deplacerVers"
            />
          </aside>

          <div class="cahier-main">
            <div class="cahier-pages">
              <section
                v-if="!sourcesAffichees"
                :key="pageCourante.id"
                :id="`page-${pageCourante.id}`"
                :data-page="pageCourante.id"
                class="atelier-page editorial-sheet"
                :aria-labelledby="`page-titre-${pageCourante.id}`"
              >
                <header class="page-heading editorial-rule">
                  <EditableText
                    :id="`page-titre-${pageCourante.id}`"
                    class="atelier-page-titre editorial-page-title"
                    tag="h2"
                    :label="TITRE_PAGE_LABEL"
                    :model-value="pageCourante.title"
                    @commit="titrerPage(pageCourante.id, $event)"
                  />
                  <div class="atelier-page__actions">
                    <IconButton
                      :icon="Trash2"
                      :label="retirerPageLabel(pageCourante.title || DEFAULT_PAGE_TITLE)"
                      :disabled="pages.length === 1"
                      @click="demanderSuppressionPage(pageCourante)"
                    />
                  </div>
                </header>

                <div class="atelier-rangees">
                  <div v-for="rangee in pageCourante.rangees" :key="rangee.id" class="atelier-rangee">
                    <div v-for="(colonne, colonneIndex) in rangee.colonnes" :key="colonneIndex" class="atelier-colonne">
                      <ProseBlock
                        v-for="bloc in colonne.blocs"
                        :key="bloc.id"
                        :uid="bloc.id"
                        :text="bloc.markdown"
                        :anchor-prefix="bloc.id"
                        :start-editing="nouveauBloc === bloc.id"
                        @save="enregistrerTexte(pageCourante.id, bloc.id, $event)"
                        @remove="retirerBloc(pageCourante.id, bloc.id)"
                      />
                    </div>
                  </div>
                </div>

                <p v-if="!pageHasBlocs(pageCourante)" class="atelier-page__vide">
                  {{ EMPTY_PAGE_TEXT }}
                </p>

                <div class="atelier-page__ajouts">
                  <button
                    v-if="CAHIER_FIGURES_ENABLED"
                    type="button"
                    class="atelier-ajouter atelier-ajouter-figure"
                    title="Ajouter une figure"
                  >
                    <span class="atelier-ajouter__plus" aria-hidden="true">+</span>Ajouter une figure
                  </button>
                  <button type="button" class="atelier-ajouter atelier-ajouter-texte" @click="ajouterTexte(pageCourante.id)">
                    <span class="atelier-ajouter__plus" aria-hidden="true">+</span>Ajouter un texte
                  </button>
                </div>

                <nav
                  v-if="entreePrecedente || entreeSuivante"
                  class="atelier-page__pagination"
                  aria-label="Navigation entre les pages"
                >
                  <button
                    v-if="entreePrecedente"
                    type="button"
                    class="atelier-page__pagination-lien"
                    :aria-label="pagePrecedenteLabel(entreePrecedente.label)"
                    @click="choisirPage(entreePrecedente.id)"
                  >
                    <span aria-hidden="true">←</span> {{ entreePrecedente.label }}
                  </button>
                  <span v-else />
                  <button
                    v-if="entreeSuivante"
                    type="button"
                    class="atelier-page__pagination-lien atelier-page__pagination-lien--suivant"
                    :aria-label="pageSuivanteLabel(entreeSuivante.label)"
                    @click="choisirPage(entreeSuivante.id)"
                  >
                    {{ entreeSuivante.label }} <span aria-hidden="true">→</span>
                  </button>
                </nav>
              </section>

              <!-- Les Sources n'existent qu'une fois une Figure ou une Image
                   présente : elles ferment alors le Cahier et ne peuvent plus
                   être retirées. #1272 ajoute le type de Bloc. -->
              <section
                v-if="sourcesAffichees"
                id="sources"
                class="atelier-page atelier-sources editorial-sheet"
                aria-labelledby="atelier-sources-titre"
              >
                <header class="page-heading editorial-rule">
                  <h2 id="atelier-sources-titre" class="atelier-page-titre editorial-page-title" tabindex="-1">
                    {{ SOURCES_LABEL }}
                  </h2>
                </header>
                <p class="atelier-sources__vide">
                  Les sources apparaîtront ici dès qu’une figure sera ajoutée.
                </p>

                <nav
                  v-if="entreePrecedente || entreeSuivante"
                  class="atelier-page__pagination"
                  aria-label="Navigation entre les pages"
                >
                  <button
                    v-if="entreePrecedente"
                    type="button"
                    class="atelier-page__pagination-lien"
                    :aria-label="pagePrecedenteLabel(entreePrecedente.label)"
                    @click="choisirPage(entreePrecedente.id)"
                  >
                    <span aria-hidden="true">←</span> {{ entreePrecedente.label }}
                  </button>
                  <span v-else />
                  <button
                    v-if="entreeSuivante"
                    type="button"
                    class="atelier-page__pagination-lien atelier-page__pagination-lien--suivant"
                    :aria-label="pageSuivanteLabel(entreeSuivante.label)"
                    @click="choisirPage(entreeSuivante.id)"
                  >
                    {{ entreeSuivante.label }} <span aria-hidden="true">→</span>
                  </button>
                </nav>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>

    <CahierDialog
      class="atelier-dialog-suppression"
      :open="suppression !== null"
      :title="titreSuppression"
      labelled-by="atelier-supprimer-page-titre"
      @close="annulerSuppression"
    >
      <p v-if="detailSuppression" class="atelier-dialog__detail">{{ detailSuppression }}</p>
      <div class="atelier-dialog__actions">
        <button
          ref="boutonAnnuler"
          type="button"
          class="atelier-dialog__annuler"
          @click="annulerSuppression"
        >
          {{ ANNULER_LABEL }}
        </button>
        <button type="button" class="atelier-dialog__supprimer" @click="confirmerSuppression">
          {{ SUPPRIMER_LABEL }}
        </button>
      </div>
    </CahierDialog>
  </article>
</template>
