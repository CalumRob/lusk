<script setup lang="ts">
/**
 * Le menu de recherche d'un territoire (#1274, #1369) : le champ, les
 * résultats de `rechercherTerritoires`, la navigation clavier et la fermeture.
 *
 * Une seule implémentation pour l'en-tête du Cahier (`BoutonTerritoire`) et le
 * rattachement d'un segment de Barres : le premier porte l'option de retrait,
 * le second l'option « Territoire du Cahier » en tête.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { Territoire } from '@/payload/types'
import { libelleType, rechercherTerritoires } from '@/search/recherche'
import {
  CAHIER_TERRITOIRE_AUCUN_RESULTAT_TEXT,
  CAHIER_TERRITOIRE_MENU_LABEL,
  CAHIER_TERRITOIRE_RECHERCHER_LABEL,
  CAHIER_TERRITOIRE_RESULTATS_LABEL,
} from '@/cahier/content'
import '@/components/fiche/comparaisonTrigger.css'

const props = withDefaults(defineProps<{
  territoires: readonly Territoire[]
  /** Le libellé de l'option « Territoire du Cahier » ; null = pas d'option. */
  libelleCahier?: string | null
  /** Le rattachement au Cahier est-il l'option active ? */
  cahierActif?: boolean
  /** Le territoire fixé actif, coché. */
  actif?: string | null
  /** Le libellé de l'option de retrait ; null = pas d'option. */
  retirer?: string | null
  label?: string
}>(), {
  libelleCahier: null,
  cahierActif: false,
  actif: null,
  retirer: null,
  label: CAHIER_TERRITOIRE_MENU_LABEL,
})

const emit = defineEmits<{
  choisir: [territoire: Territoire]
  choisirCahier: []
  retirer: []
  fermer: []
}>()

let compteur = 0
const menuId = `menu-territoire-${++compteur}`

const requete = ref('')
const debouncee = ref('')
const actif = ref(-1)
const champ = ref<HTMLInputElement | null>(null)
const racine = ref<HTMLElement | null>(null)
let minuteur: ReturnType<typeof setTimeout> | null = null

const resultats = computed(() => rechercherTerritoires([...props.territoires], debouncee.value, 10))

type Option =
  | { kind: 'cahier' }
  | { kind: 'territoire'; territoire: Territoire }
  | { kind: 'retirer' }

const options = computed<Option[]>(() => [
  ...(props.libelleCahier !== null ? [{ kind: 'cahier' as const }] : []),
  ...resultats.value.map((territoire) => ({ kind: 'territoire' as const, territoire })),
  ...(props.retirer ? [{ kind: 'retirer' as const }] : []),
])

/** L'index du premier résultat (l'option Cahier occupe la place 0 si elle existe). */
const decalage = computed(() => (props.libelleCahier !== null ? 1 : 0))
const indexRetirer = computed(() => decalage.value + resultats.value.length)

watch(requete, (valeur) => {
  if (minuteur) clearTimeout(minuteur)
  actif.value = -1
  if (valeur === '') { debouncee.value = ''; return }
  minuteur = setTimeout(() => { debouncee.value = valeur }, 200)
})
onMounted(async () => {
  await nextTick()
  champ.value?.focus()
})

function fermer(rendreFocus = true): void {
  emit('fermer')
  if (rendreFocus) {
    const declencheur = racine.value?.parentElement?.querySelector<HTMLElement>('[data-territoire-declencheur]')
    declencheur?.focus()
  }
}
function choisir(option: Option): void {
  if (option.kind === 'cahier') emit('choisirCahier')
  else if (option.kind === 'territoire') emit('choisir', option.territoire)
  else emit('retirer')
  fermer()
}
function choisirIndex(index: number): void {
  const option = options.value[index]
  if (option) choisir(option)
}
function deplacer(delta: number): void {
  if (!options.value.length) return
  actif.value = (actif.value + delta + options.value.length) % options.value.length
}
function valider(): void {
  if (actif.value < 0) return
  choisirIndex(actif.value)
}
function surTouches(event: KeyboardEvent): void {
  if (event.key === 'Escape') { event.stopPropagation(); fermer(); return }
  if (event.key === 'ArrowDown') { event.preventDefault(); deplacer(1); return }
  if (event.key === 'ArrowUp') { event.preventDefault(); deplacer(-1); return }
  if (event.key === 'Enter') { event.preventDefault(); valider() }
}
function surPointerExterieur(event: PointerEvent): void {
  if (!racine.value?.contains(event.target as Node)) fermer(false)
}
onMounted(() => document.addEventListener('pointerdown', surPointerExterieur))
onBeforeUnmount(() => document.removeEventListener('pointerdown', surPointerExterieur))
</script>

<template>
  <div ref="racine" class="menu-territoire">
    <div :id="menuId" class="bouton-comparaison__menu bouton-territoire__menu" role="menu" :aria-label="label">
      <input
        ref="champ"
        v-model="requete"
        class="bouton-comparaison__champ"
        type="search"
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        :aria-expanded="options.length > 0"
        :aria-controls="menuId + '-resultats'"
        :aria-activedescendant="actif >= 0 ? menuId + '-option-' + actif : undefined"
        :aria-label="CAHIER_TERRITOIRE_RECHERCHER_LABEL"
        :placeholder="CAHIER_TERRITOIRE_RECHERCHER_LABEL"
        @keydown="surTouches"
      />
      <button
        v-if="props.libelleCahier !== null"
        :id="menuId + '-option-0'"
        type="button"
        role="menuitem"
        class="bouton-comparaison__option bouton-territoire__cahier"
        data-option-cahier
        :aria-checked="props.cahierActif ? 'true' : undefined"
        :data-actif="actif === 0 ? '' : undefined"
        @click="choisir({ kind: 'cahier' })"
        @mouseenter="actif = 0"
      >
        <span class="bouton-comparaison__coche" aria-hidden="true">{{ props.cahierActif ? '✓' : '' }}</span>
        <span class="bouton-comparaison__option-copy">
          <span class="bouton-comparaison__option-label">{{ props.libelleCahier }}</span>
        </span>
      </button>
      <div :id="menuId + '-resultats'" class="bouton-territoire__resultats" role="group" :aria-label="CAHIER_TERRITOIRE_RESULTATS_LABEL">
        <button
          v-for="(territoire, index) in resultats"
          :id="menuId + '-option-' + (decalage + index)"
          :key="territoire.territoire"
          type="button"
          role="menuitem"
          class="bouton-comparaison__option"
          :aria-checked="props.actif === territoire.territoire ? 'true' : undefined"
          :data-actif="actif === decalage + index ? '' : undefined"
          @click="choisir({ kind: 'territoire', territoire })"
          @mouseenter="actif = decalage + index"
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
        v-if="props.retirer"
        :id="menuId + '-option-' + indexRetirer"
        type="button"
        role="menuitem"
        class="bouton-comparaison__option bouton-territoire__retirer"
        :data-actif="actif === indexRetirer ? '' : undefined"
        @click="choisir({ kind: 'retirer' })"
        @mouseenter="actif = indexRetirer"
      >
        <span class="bouton-comparaison__coche" aria-hidden="true" />
        <span class="bouton-comparaison__option-copy">
          <span class="bouton-comparaison__option-label">{{ props.retirer }}</span>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.menu-territoire { min-width: 0; }
.bouton-territoire__menu { min-width: min(20rem, calc(100vw - 2 * var(--space-4))); }
/* Flex, not grid: a grid with a max-height squeezes its rows and the options overlap. */
.bouton-territoire__resultats { display: flex; flex-direction: column; max-height: 16rem; overflow-y: auto; overscroll-behavior: contain; }
.bouton-territoire__resultats > .bouton-comparaison__option { flex: none; }
.bouton-comparaison__champ::-webkit-search-cancel-button { display: none; }
.bouton-territoire__vide { margin: 0; padding: var(--space-2); color: var(--text-secondary); font: var(--type-figure-legend); }
.bouton-territoire__retirer { border-top: 1px solid var(--red-soft); }
.bouton-comparaison__option[data-actif] { background: color-mix(in srgb, var(--ink) 5%, transparent); }
</style>
