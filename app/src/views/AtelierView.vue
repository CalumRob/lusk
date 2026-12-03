<script setup lang="ts">
/**
 * L'Atelier (#1271) — l'unique éditeur public d'un Cahier (ADR-0051).
 *
 * Cette tranche ouvre un vrai Cahier : Pages → Rangées → Blocs de texte.
 * Les Pages s'ajoutent, se titrent, se réordonnent et se retirent ; chaque
 * Page a son ancre et sa ligne au sommaire ; les titres d'un Bloc de texte
 * sont eux aussi des ancres. La page Sources ferme toujours le Cahier et
 * n'a pas de bouton de retrait. « Ajouter une figure » reste absent tant que
 * le drapeau de contenu ne l'active pas (#1272).
 *
 * Un `/atelier` nu ouvre le Cahier le plus récemment modifié de l'appareil ;
 * un fragment `#c=` gagne toujours. Le travail est gardé sur l'appareil
 * (« Mes cahiers ») et reflété dans le fragment d'URL ; l'ancien lien `?c=`
 * est importé avec une notice, jamais réécrit dans la requête. Le Cahier
 * lui-même est pur : il vient de `@/cahier/cahier`, pas d'ici.
 */
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import {
  LINK_PARAM, decodeAtelierLink, type ProseBlock as ProseBlockState,
} from '@/atelier'
import {
  cahierMontreSources, emptyCahier, emptyPage, modifierBlocs, newCahierId, pageBlocCount, pageHasBlocs,
  type Cahier, type CahierPage, type TextBloc,
} from '@/cahier/cahier'
import {
  ANNULER_LABEL, CAHIER_FIGURES_ENABLED, DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE, EMPTY_PAGE_TEXT,
  SOMMAIRE_LABEL, SUPPRIMER_LABEL, detailSuppressionCahier, detailSuppressionPage,
  titreSuppressionCahier, titreSuppressionPage,
} from '@/cahier/content'
import { createDeviceCahierStore, type CahierSummary } from '@/cahier/deviceStore'
import { cahierFragmentToken, decodeCahierFragment, encodeCahierFragment } from '@/cahier/fragment'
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

interface EntreeSommaire {
  anchor: string
  numero: string
  label: string
}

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

const cahier = ref<Cahier>(emptyCahier())
const notice = ref<string | undefined>()
const mesCahiers = ref<CahierSummary[]>([])
const panneauOuvert = ref(false)
const nouveauBloc = ref<string | null>(null)
const copie = ref(false)
const suppression = ref<DemandeSuppression | null>(null)
const boutonAnnuler = ref<HTMLButtonElement | null>(null)
const ajoutPage = ref<HTMLButtonElement | null>(null)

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
  const entrees: EntreeSommaire[] = pages.value.map((page, index) => ({
    anchor: `page-${page.id}`,
    numero: numeroPage(index + 1),
    label: page.title || DEFAULT_PAGE_TITLE,
  }))
  if (montreSources.value) {
    entrees.push({ anchor: 'sources', numero: numeroPage(pages.value.length + 1), label: 'Sources' })
  }
  return entrees
})

function numeroPage(numero: number): string {
  return String(numero).padStart(2, '0')
}

function changerTitreCahier(titre: string): void {
  cahier.value = { ...cahier.value, title: titre.trim() || DEFAULT_CAHIER_TITLE }
}

function definirPages(nouvelles: CahierPage[]): void {
  cahier.value = { ...cahier.value, pages: nouvelles }
}

/** Charge un Cahier sans le marquer comme édité ni le réécrire sur l'appareil. */
function chargerCahier(nouveau: Cahier): void {
  chargementProgramme = true
  cahier.value = nouveau
  cahierPropre = true
  void nextTick(() => { chargementProgramme = false })
}

/* --------------------------------------------------------------- Pages */

function ajouterPage(): void {
  definirPages([...cahier.value.pages, emptyPage(undefined, DEFAULT_PAGE_TITLE)])
}

function titrerPage(pageId: string, titre: string): void {
  definirPages(cahier.value.pages.map((page) =>
    page.id === pageId ? { ...page, title: titre.trim() || DEFAULT_PAGE_TITLE } : page))
}

function deplacerPage(index: number, delta: -1 | 1): void {
  const cible = index + delta
  if (cible < 0 || cible >= cahier.value.pages.length) return
  const suivantes = [...cahier.value.pages]
  const [deplacee] = suivantes.splice(index, 1)
  suivantes.splice(cible, 0, deplacee!)
  definirPages(suivantes)
}

function retirerPage(pageId: string): void {
  if (cahier.value.pages.length <= 1) return
  definirPages(cahier.value.pages.filter((page) => page.id !== pageId))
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
    void nextTick(() => ajoutPage.value?.focus())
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
  void nextTick(() => ajoutPage.value?.focus())
}

/* ----------------------------------------- travail local et fragment */

async function ecrireFragment(): Promise<void> {
  try {
    const hash = await encodeCahierFragment(cahier.value)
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

/* -------------------------------------------------------------- partage */

async function partager(): Promise<void> {
  const hash = await encodeCahierFragment(cahier.value)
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
    chargerCahier(decode.cahier)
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
    class="atelier editorial-page cahier presentation-editorial cahier--sans-grille"
    :style="EDITORIAL_PAGE_ROLES"
  >
    <div class="atelier-wrap">
      <p v-if="notice" class="atelier-notice" role="status">{{ notice }}</p>

      <section v-if="panneauOuvert" class="atelier-mes-cahiers" aria-labelledby="atelier-mes-cahiers-titre">
        <div class="atelier-mes-cahiers__entete">
          <h2 id="atelier-mes-cahiers-titre" class="atelier-mes-cahiers__titre">Mes cahiers</h2>
          <button type="button" class="atelier-nouveau-cahier" @click="nouveauCahier">
            Nouveau cahier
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
          <nav :aria-label="SOMMAIRE_LABEL">
            <a v-for="entree in entreesSommaire" :key="entree.anchor" :href="`#${entree.anchor}`">
              <span class="spine-number">{{ entree.numero }}</span>
              <span>{{ entree.label }}</span>
            </a>
          </nav>
        </details>

        <aside class="cahier-spine" :aria-label="SOMMAIRE_LABEL">
          <p class="spine-title">{{ SOMMAIRE_LABEL }}</p>
          <ol>
            <li v-for="entree in entreesSommaire" :key="entree.anchor">
              <a :href="`#${entree.anchor}`">
                <span class="spine-number">{{ entree.numero }}</span>
                <span>{{ entree.label }}</span>
              </a>
            </li>
          </ol>
        </aside>

        <div class="cahier-main">
          <div class="atelier-running-head">
            <EditableText
              id="atelier-titre"
              class="atelier-running-head__titre"
              tag="span"
              label="Titre du cahier"
              :model-value="cahier.title"
              @commit="changerTitreCahier"
            />
            <div class="atelier-running-head__liens">
              <button type="button" class="atelier-lien atelier-partager" @click="partager">
                <span aria-live="polite">{{ copie ? 'Lien copié' : 'Partager' }}</span>
              </button>
              <button type="button" class="atelier-lien atelier-mes-cahiers-bouton" @click="basculerPanneau">
                Mes cahiers
              </button>
            </div>
          </div>

          <div class="cahier-pages">
            <section
              v-for="(page, index) in pages"
              :key="page.id"
              :id="`page-${page.id}`"
              :data-page="page.id"
              class="atelier-page editorial-sheet"
              :aria-labelledby="`page-titre-${page.id}`"
            >
            <header class="page-heading editorial-rule">
              <EditableText
                :id="`page-titre-${page.id}`"
                class="atelier-page-titre editorial-page-title"
                tag="h2"
                label="Titre de la page"
                :model-value="page.title"
                @commit="titrerPage(page.id, $event)"
              />
              <div class="atelier-page__actions">
                <IconButton
                  :icon="ChevronUp"
                  label="Monter la page"
                  :disabled="index === 0"
                  @click="deplacerPage(index, -1)"
                />
                <IconButton
                  :icon="ChevronDown"
                  label="Descendre la page"
                  :disabled="index === pages.length - 1"
                  @click="deplacerPage(index, 1)"
                />
                <IconButton
                  :icon="Trash2"
                  label="Retirer la page"
                  :disabled="pages.length === 1"
                  @click="demanderSuppressionPage(page)"
                />
              </div>
            </header>

            <div class="atelier-rangees">
              <div v-for="rangee in page.rangees" :key="rangee.id" class="atelier-rangee">
                <div v-for="(colonne, colonneIndex) in rangee.colonnes" :key="colonneIndex" class="atelier-colonne">
                  <ProseBlock
                    v-for="bloc in colonne.blocs"
                    :key="bloc.id"
                    :uid="bloc.id"
                    :text="bloc.markdown"
                    :anchor-prefix="bloc.id"
                    :start-editing="nouveauBloc === bloc.id"
                    @save="enregistrerTexte(page.id, bloc.id, $event)"
                    @remove="retirerBloc(page.id, bloc.id)"
                  />
                </div>
              </div>
            </div>

            <p v-if="!pageHasBlocs(page)" class="atelier-page__vide">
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
              <button type="button" class="atelier-ajouter atelier-ajouter-texte" @click="ajouterTexte(page.id)">
                <span class="atelier-ajouter__plus" aria-hidden="true">+</span>Ajouter un texte
              </button>
            </div>
            </section>

            <button ref="ajoutPage" type="button" class="atelier-ajouter-page atelier-page-ajout" @click="ajouterPage">
              <span aria-hidden="true">+</span> Ajouter une page
            </button>

            <!-- Les Sources n'existent qu'une fois une Figure ou une Image
                 présente : elles ferment alors le Cahier et ne peuvent plus
                 être retirées. #1272 ajoute le type de Bloc. -->
            <section
              v-if="montreSources"
              id="sources"
              class="atelier-page atelier-sources editorial-sheet"
              aria-labelledby="atelier-sources-titre"
            >
              <header class="page-heading editorial-rule">
                <h2 id="atelier-sources-titre" class="atelier-page-titre editorial-page-title">Sources</h2>
              </header>
              <p class="atelier-sources__vide">
                Les sources apparaîtront ici dès qu’une figure sera ajoutée.
              </p>
            </section>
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
    </div>
  </article>
</template>
