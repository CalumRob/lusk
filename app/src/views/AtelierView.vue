<script setup lang="ts">
/**
 * L'Atelier (#1271) — l'unique éditeur public d'un Cahier (ADR-0051).
 *
 * Cette tranche ouvre un vrai Cahier : Pages → Rangées → Blocs de texte.
 * Les Pages s'ajoutent, se titrent, se réordonnent et se retirent ; chaque
 * Page a son ancre et sa ligne au sommaire ; les titres d'un Bloc de texte
 * sont eux aussi des ancres. La page Sources ferme toujours le Cahier et
 * n'a pas de bouton de retrait. « Ajouter une figure » est visible mais
 * attend la grammaire de figures (#1272).
 *
 * Le travail est gardé sur l'appareil (« Mes cahiers ») et reflété dans le
 * fragment d'URL ; l'ancien lien `?c=` est importé avec une notice, jamais
 * réécrit dans la requête. Le document lui-même est pur : il vient de
 * `@/cahier/document`, pas d'ici.
 */
import { BookOpen, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import {
  LINK_PARAM, decodeAtelierLink, type ProseBlock as ProseBlockState,
} from '@/atelier'
import {
  DEFAULT_CAHIER_TITLE, DEFAULT_PAGE_TITLE, emptyCahier, emptyPage, newCahierId,
  pageHasBlocs, type Cahier, type CahierPage, type TextBloc,
} from '@/cahier/document'
import { createDeviceCahierStore, type CahierSummary } from '@/cahier/deviceStore'
import { cahierFragmentToken, decodeCahierFragment, encodeCahierFragment } from '@/cahier/fragment'
import AppIcon from '@/components/AppIcon.vue'
// #1093 — le module TS est l'unique propriétaire des règles de couleur ; la
// coquille CSS ne fait que les consommer. Même carte liée que le Cahier.
import { EDITORIAL_PAGE_ROLES } from '@/styles/editorialPageRoles'
// Le style de prose de production est importé, jamais recopié (#1074/#1093).
import '@/fiche/prototype/cahierLayout.css'
// #1093 — la coquille éditoriale a un seul propriétaire, partagé avec le Cahier.
import '@/styles/editorialPage.css'

import EditableText from '../atelier/EditableText.vue'
import IconButton from '../atelier/IconButton.vue'
import ProseBlock from '../atelier/ProseBlock.vue'
import '../atelier/atelierPage.css'

const route = useRoute()
const router = useRouter()
const store = createDeviceCahierStore()

const cahier = ref<Cahier>(emptyCahier())
const notice = ref<string | undefined>()
const mesCahiers = ref<CahierSummary[]>([])
const panneauOuvert = ref(false)
const nouveauBloc = ref<string | null>(null)

let minuteur: ReturnType<typeof setTimeout> | undefined
let restauree = false

const pages = computed(() => cahier.value.pages)

function changerTitreCahier(titre: string): void {
  cahier.value = { ...cahier.value, title: titre.trim() || DEFAULT_CAHIER_TITLE }
}

function definirPages(nouvelles: CahierPage[]): void {
  cahier.value = { ...cahier.value, pages: nouvelles }
}

/* --------------------------------------------------------------- Pages */

function ajouterPage(): void {
  definirPages([...cahier.value.pages, emptyPage(undefined, 'Nouvelle page')])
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

/* --------------------------------------------------------------- Blocs */

function ajouterTexte(pageId: string): void {
  const bloc: TextBloc = { kind: 'text', id: newCahierId('bloc'), markdown: '' }
  definirPages(cahier.value.pages.map((page) => {
    if (page.id !== pageId) return page
    if (page.rangees.length === 0) {
      return { ...page, rangees: [{ id: newCahierId('rangee'), colonnes: [{ blocs: [bloc] }] }] }
    }
    const rangees = page.rangees.map((rangee, index) => {
      if (index !== page.rangees.length - 1) return rangee
      const colonnes = [...rangee.colonnes]
      const derniere = colonnes[colonnes.length - 1] ?? { blocs: [] }
      colonnes[colonnes.length - 1] = { blocs: [...derniere.blocs, bloc] }
      return { ...rangee, colonnes }
    })
    return { ...page, rangees }
  }))
  nouveauBloc.value = bloc.id
}

function enregistrerTexte(pageId: string, blocId: string, markdown: string): void {
  definirPages(cahier.value.pages.map((page) => {
    if (page.id !== pageId) return page
    return {
      ...page,
      rangees: page.rangees.map((rangee) => ({
        ...rangee,
        colonnes: rangee.colonnes.map((colonne) => ({
          blocs: colonne.blocs.map((bloc) => (bloc.id === blocId ? { ...bloc, markdown } : bloc)),
        })),
      })),
    }
  }))
  if (nouveauBloc.value === blocId) nouveauBloc.value = null
}

function retirerBloc(pageId: string, blocId: string): void {
  definirPages(cahier.value.pages.map((page) => {
    if (page.id !== pageId) return page
    const rangees = page.rangees
      .map((rangee) => ({
        ...rangee,
        colonnes: rangee.colonnes
          .map((colonne) => ({ blocs: colonne.blocs.filter((bloc) => bloc.id !== blocId) }))
          .filter((colonne) => colonne.blocs.length > 0),
      }))
      .filter((rangee) => rangee.colonnes.length > 0)
    return { ...page, rangees }
  }))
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

async function ouvrirCahier(id: string): Promise<void> {
  const charge = store.load(id)
  if (!charge) {
    notice.value = 'Ce cahier est introuvable sur cet appareil.'
    rafraichirMesCahiers()
    return
  }
  cahier.value = charge
  nouveauBloc.value = null
  panneauOuvert.value = false
  notice.value = undefined
  await persister()
}

function supprimerCahier(id: string): void {
  store.remove(id)
  if (id === cahier.value.id) {
    cahier.value = emptyCahier()
    nouveauBloc.value = null
    void persister()
  }
  rafraichirMesCahiers()
}

/* ----------------------------------------- travail local et fragment */

async function persister(): Promise<void> {
  try {
    store.save(cahier.value)
  } catch {
    notice.value = 'Enregistrement local impossible : le Cahier n’est pas gardé sur cet appareil.'
  }
  rafraichirMesCahiers()
  try {
    const hash = await encodeCahierFragment(cahier.value)
    // Le fragment, jamais la requête : un ancien `?c=` disparaît au passage.
    if (route.hash !== hash) await router.replace({ path: route.path, hash })
  } catch {
    // Un fragment impossible ne doit jamais empêcher l'enregistrement local.
  }
}

function planifierPersistance(): void {
  if (!restauree) return
  clearTimeout(minuteur)
  minuteur = setTimeout(() => { void persister() }, 400)
}

watch(cahier, planifierPersistance, { deep: true })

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
    cahier.value = importe.cahier
    notice.value = importe.notice
    return
  }
  if (cahierFragmentToken(route.hash)) {
    const decode = await decodeCahierFragment(route.hash)
    cahier.value = decode.cahier
    notice.value = decode.notice
    return
  }
  cahier.value = emptyCahier()
}

onMounted(async () => {
  await restaurer()
  restauree = true
  await persister()
})

onBeforeUnmount(() => {
  clearTimeout(minuteur)
  // Dernier filet avant de quitter la page ; le fragment, lui, est déjà à jour
  // à chaque édition différée.
  if (!restauree) return
  try {
    store.save(cahier.value)
  } catch {
    // Rien à faire au démontage : la notice appartient à la page vivante.
  }
})

</script>

<template>
  <article
    class="atelier editorial-page cahier presentation-editorial cahier--sans-grille"
    :style="EDITORIAL_PAGE_ROLES"
  >
    <div class="atelier-wrap">
      <header class="atelier-entete editorial-rule">
        <EditableText
          id="atelier-titre"
          class="atelier-titre editorial-page-title"
          tag="h1"
          label="Titre du cahier"
          :model-value="cahier.title"
          @commit="changerTitreCahier"
        />
        <div class="atelier-entete__actions">
          <button type="button" class="atelier-action atelier-mes-cahiers-bouton" @click="basculerPanneau">
            <AppIcon :icone="BookOpen" :taille="14" aria-hidden="true" />
            <span>Mes cahiers</span>
          </button>
          <button type="button" class="atelier-action atelier-ajouter-page" @click="ajouterPage">
            <AppIcon :icone="Plus" :taille="14" aria-hidden="true" />
            <span>Ajouter une page</span>
          </button>
        </div>
      </header>

      <nav class="atelier-sommaire" aria-label="Sommaire">
        <p class="atelier-sommaire__titre">Sommaire</p>
        <ol>
          <li v-for="page in pages" :key="page.id">
            <a :href="`#page-${page.id}`">{{ page.title || DEFAULT_PAGE_TITLE }}</a>
          </li>
        </ol>
      </nav>

      <p v-if="notice" class="atelier-notice" role="status">{{ notice }}</p>

      <section v-if="panneauOuvert" class="atelier-mes-cahiers" aria-labelledby="atelier-mes-cahiers-titre">
        <h2 id="atelier-mes-cahiers-titre" class="atelier-mes-cahiers__titre">Mes cahiers</h2>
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
              @click="supprimerCahier(entree.id)"
            >
              <AppIcon :icone="Trash2" :taille="14" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>

      <div class="atelier-pages">
        <section
          v-for="(page, index) in pages"
          :key="page.id"
          :id="`page-${page.id}`"
          :data-page="page.id"
          class="atelier-page editorial-sheet"
          :aria-labelledby="`page-titre-${page.id}`"
        >
          <header class="atelier-page__entete">
            <p class="atelier-page__compte">{{ index + 1 }} / {{ pages.length }}</p>
            <EditableText
              :id="`page-titre-${page.id}`"
              class="atelier-page-titre"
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
                @click="retirerPage(page.id)"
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
            Cette page est vide : ajoutez un texte ou une figure.
          </p>

          <div class="atelier-page__ajouts">
            <button
              type="button"
              class="atelier-ajouter atelier-ajouter-figure"
              disabled
              title="Disponible avec l’éditeur de figures"
            >
              <span class="atelier-ajouter__plus" aria-hidden="true">+</span>Ajouter une figure
            </button>
            <button type="button" class="atelier-ajouter atelier-ajouter-texte" @click="ajouterTexte(page.id)">
              <span class="atelier-ajouter__plus" aria-hidden="true">+</span>Ajouter un texte
            </button>
          </div>
        </section>
      </div>

      <!-- La page Sources ferme toujours le Cahier : elle n'est pas un Bloc et
           ne peut donc pas être retirée. Son contenu viendra des figures (#1272+). -->
      <section id="sources" class="atelier-page atelier-sources editorial-sheet" aria-labelledby="atelier-sources-titre">
        <header class="atelier-page__entete">
          <h2 id="atelier-sources-titre" class="atelier-page-titre">Sources</h2>
        </header>
        <p class="atelier-sources__vide">
          Les sources apparaîtront ici dès qu’une figure sera ajoutée.
        </p>
      </section>
    </div>
  </article>
</template>
