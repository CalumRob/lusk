<script setup lang="ts">
/**
 * Le nom du territoire du Cahier comme contrôle (#1274, décision 2026-12-09).
 *
 * Il ouvre un petit menu ancré sous le nom, bâti avec les mêmes pièces que le
 * menu de `BoutonComparaison` (mêmes classes, même fermeture à Échap et au
 * clic extérieur). La recherche est celle de `GlobalSearchBar` sous le capot
 * (`rechercherTerritoires`) : aucun balisage ni classe de la barre du site.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ChevronDown } from 'lucide-vue-next'

import AppIcon from '@/components/AppIcon.vue'
import type { Territoire } from '@/payload/types'
import { rechercherTerritoires, libelleType } from '@/search/recherche'
import {
  CAHIER_TERRITOIRE_AUCUN_RESULTAT_TEXT,
  CAHIER_TERRITOIRE_MENU_LABEL,
  CAHIER_TERRITOIRE_RECHERCHER_LABEL,
  CAHIER_TERRITOIRE_RETIRER_TEXT,
  CAHIER_TERRITOIRE_RESULTATS_LABEL,
} from '@/cahier/content'
import '@/components/fiche/comparaisonTrigger.css'

const props = defineProps<{
  /** Le nom servi ; absent, le Cahier est ouvert. */
  nom: string | null
  /** Le libellé quand aucun territoire n'est choisi. */
  libelleVide: string
  labelAccessible: string
  /** La référence des territoires déjà chargée, ou vide. */
  territoires: readonly Territoire[]
  /** Le territoire actif, pour marquer sa ligne. */
  actif?: string | null
}>()

const emit = defineEmits<{
  choisir: [territoire: Territoire]
  retirer: []
  ouvrir: []
}>()

const ouvert = ref(false)
const requete = ref('')
const debouncee = ref('')
const actif = ref(-1)
const champ = ref<HTMLInputElement | null>(null)
const root = ref<HTMLElement | null>(null)
const menuId = 'bouton-territoire-menu'
let minuteur: ReturnType<typeof setTimeout> | null = null

const resultats = computed(() => rechercherTerritoires([...props.territoires], debouncee.value, 10))
const options = computed(() => resultats.value.length + (props.nom ? 1 : 0))

watch(requete, (valeur) => {
  if (minuteur) clearTimeout(minuteur)
  actif.value = -1
  if (valeur === '') { debouncee.value = ''; return }
  minuteur = setTimeout(() => { debouncee.value = valeur }, 200)
})
watch(ouvert, async (valeur) => {
  if (!valeur) return
  requete.value = ''
  debouncee.value = ''
  actif.value = -1
  emit('ouvrir')
  await nextTick()
  champ.value?.focus()
})

function basculer(): void { ouvert.value = !ouvert.value }
function fermer(rendreFocus = true): void {
  ouvert.value = false
  if (rendreFocus) void nextTick(() => (root.value?.querySelector('.bouton-territoire__declencheur') as HTMLElement | null)?.focus())
}
function choisir(territoire: Territoire): void {
  emit('choisir', territoire)
  fermer()
}
function retirer(): void {
  emit('retirer')
  fermer()
}
function deplacer(delta: number): void {
  if (!options.value) return
  actif.value = (actif.value + delta + options.value) % options.value
}
function valider(): void {
  if (actif.value < 0) return
  if (actif.value < resultats.value.length) choisir(resultats.value[actif.value]!)
  else retirer()
}
function surTouches(event: KeyboardEvent): void {
  if (event.key === 'Escape') { event.stopPropagation(); fermer(); return }
  if (event.key === 'ArrowDown') { event.preventDefault(); deplacer(1); return }
  if (event.key === 'ArrowUp') { event.preventDefault(); deplacer(-1); return }
  if (event.key === 'Enter') { event.preventDefault(); valider() }
}
function handleDocumentPointerdown(event: PointerEvent): void {
  if (ouvert.value && !root.value?.contains(event.target as Node)) fermer(false)
}
onMounted(() => document.addEventListener('pointerdown', handleDocumentPointerdown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', handleDocumentPointerdown))
</script>

<template>
  <div ref="root" class="bouton-territoire">
    <button
      type="button"
      class="bouton-comparaison__declencheur bouton-territoire__declencheur"
      :aria-label="labelAccessible"
      aria-haspopup="menu"
      :aria-expanded="ouvert"
      :aria-controls="menuId"
      @click="basculer"
    >
      <span class="bouton-comparaison__type">{{ nom ?? libelleVide }}</span>
      <AppIcon :icone="ChevronDown" :taille="12" class="bouton-comparaison__fleche" :class="{ 'is-open': ouvert }" aria-hidden="true" />
    </button>

    <div v-if="ouvert" :id="menuId" class="bouton-comparaison__menu bouton-territoire__menu" role="menu" :aria-label="CAHIER_TERRITOIRE_MENU_LABEL">
      <input
        ref="champ"
        v-model="requete"
        class="bouton-comparaison__champ"
        type="search"
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        :aria-expanded="resultats.length > 0"
        :aria-controls="menuId + '-resultats'"
        :aria-activedescendant="actif >= 0 ? menuId + '-option-' + actif : undefined"
        :aria-label="CAHIER_TERRITOIRE_RECHERCHER_LABEL"
        :placeholder="CAHIER_TERRITOIRE_RECHERCHER_LABEL"
        @keydown="surTouches"
      />
      <div :id="menuId + '-resultats'" class="bouton-territoire__resultats" role="group" :aria-label="CAHIER_TERRITOIRE_RESULTATS_LABEL">
        <button
          v-for="(territoire, index) in resultats"
          :id="menuId + '-option-' + index"
          :key="territoire.territoire"
          type="button"
          role="menuitem"
          class="bouton-comparaison__option"
          :aria-checked="props.actif === territoire.territoire ? 'true' : undefined"
          :data-actif="actif === index ? '' : undefined"
          @click="choisir(territoire)"
          @mouseenter="actif = index"
        >
          <span class="bouton-comparaison__coche" aria-hidden="true">{{ props.actif === territoire.territoire ? '✓' : '' }}</span>
          <span class="bouton-comparaison__option-copy">
            <span class="bouton-comparaison__option-label">{{ territoire.nom }}</span>
            <span class="bouton-comparaison__option-scope">{{ libelleType(territoire.type) }}</span>
          </span>
        </button>
        <p v-if="!resultats.length && requete" class="bouton-territoire__vide">{{ CAHIER_TERRITOIRE_AUCUN_RESULTAT_TEXT }}</p>
      </div>
      <button
        v-if="nom"
        :id="menuId + '-option-' + resultats.length"
        type="button"
        role="menuitem"
        class="bouton-comparaison__option bouton-territoire__retirer"
        :data-actif="actif === resultats.length ? '' : undefined"
        @click="retirer"
        @mouseenter="actif = resultats.length"
      >
        <span class="bouton-comparaison__coche" aria-hidden="true" />
        <span class="bouton-comparaison__option-copy">
          <span class="bouton-comparaison__option-label">{{ CAHIER_TERRITOIRE_RETIRER_TEXT }}</span>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.bouton-territoire { position: relative; display: flex; align-items: center; flex: none; min-width: 0; }
.bouton-territoire .bouton-comparaison__declencheur { max-width: 100%; }
.bouton-territoire__menu { min-width: min(20rem, calc(100vw - 2 * var(--space-4))); }
/* Flex, not grid: a grid with a max-height squeezes its rows and the options overlap. */
.bouton-territoire__resultats { display: flex; flex-direction: column; max-height: 16rem; overflow-y: auto; overscroll-behavior: contain; }
.bouton-territoire__resultats > .bouton-comparaison__option { flex: none; }
.bouton-comparaison__champ::-webkit-search-cancel-button { display: none; }
.bouton-territoire__vide { margin: 0; padding: var(--space-2); color: var(--text-secondary); font: var(--type-figure-legend); }
.bouton-territoire__retirer { border-top: 1px solid var(--red-soft); }
.bouton-comparaison__option[data-actif] { background: color-mix(in srgb, var(--ink) 5%, transparent); }
</style>
