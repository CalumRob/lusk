<script setup lang="ts">
/**
 * Le nom du territoire du Cahier comme contrôle (#1274, décision 2026-12-09).
 *
 * Il ouvre un petit menu ancré sous le nom, bâti avec les mêmes pièces que le
 * menu de `BoutonComparaison` (mêmes classes, même fermeture à Échap et au
 * clic extérieur). La recherche et ses touches vivent dans `MenuTerritoire`,
 * la même pièce que le rattachement d'un segment de Barres (#1369).
 */
import { nextTick, ref, watch } from 'vue'
import { ChevronDown } from 'lucide-vue-next'

import AppIcon from '@/components/AppIcon.vue'
import type { Territoire } from '@/payload/types'
import { CAHIER_TERRITOIRE_RETIRER_TEXT } from '@/cahier/content'
import MenuTerritoire from './MenuTerritoire.vue'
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
const racine = ref<HTMLElement | null>(null)

watch(ouvert, async (valeur) => {
  if (!valeur) return
  emit('ouvrir')
  await nextTick()
})

function basculer(): void { ouvert.value = !ouvert.value }
function fermer(): void {
  ouvert.value = false
  void nextTick(() => racine.value?.querySelector<HTMLElement>('[data-territoire-declencheur]')?.focus())
}
function choisir(territoire: Territoire): void { emit('choisir', territoire); fermer() }
function retirer(): void { emit('retirer'); fermer() }
</script>

<template>
  <div ref="racine" class="bouton-territoire">
    <button
      type="button"
      class="bouton-comparaison__declencheur bouton-territoire__declencheur"
      data-territoire-declencheur
      :aria-label="labelAccessible"
      aria-haspopup="menu"
      :aria-expanded="ouvert"
      @click="basculer"
    >
      <span class="bouton-comparaison__type">{{ nom ?? libelleVide }}</span>
      <AppIcon :icone="ChevronDown" :taille="12" class="bouton-comparaison__fleche" :class="{ 'is-open': ouvert }" aria-hidden="true" />
    </button>

    <MenuTerritoire
      v-if="ouvert"
      :territoires="props.territoires"
      :actif="props.actif ?? null"
      :retirer="props.nom ? CAHIER_TERRITOIRE_RETIRER_TEXT : null"
      @choisir="choisir"
      @retirer="retirer"
      @fermer="fermer"
    />
  </div>
</template>

<style scoped>
.bouton-territoire { position: relative; display: flex; align-items: center; flex: none; min-width: 0; }
.bouton-territoire .bouton-comparaison__declencheur { max-width: 100%; }
</style>
