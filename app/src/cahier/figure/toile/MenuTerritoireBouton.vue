<script setup lang="ts">
/**
 * Le déclencheur de territoire et son menu, partagé par les toiles Barres et
 * Anneaux (#1581) : une seule implémentation du bouton, du `MenuTerritoire`
 * téléporté, du libellé du Cahier et de la conversion en rattachement.
 */
import { computed, ref } from 'vue'

import './toile.css'
import type { Territoire } from '@/payload/types'
import type { FigureTerritoryBinding } from '@/cahier/figure/core/segment'
import { libelleTerritoireBinding } from '@/cahier/figure/core/generateur'
import {
  FIGURE_TERRITOIRE_MIXTE_LABEL, figureTerritoireCahierLabel,
} from '@/cahier/content'
import MenuTerritoire from '@/cahier/MenuTerritoire.vue'

const props = withDefaults(defineProps<{
  territoires: readonly Territoire[]
  cahier: Territoire | null
  /** Le rattachement courant ; null quand les parts ont des territoires mixtes. */
  binding: FigureTerritoryBinding | null
  ariaLabel: string
  /** Libellé forcé du bouton (sinon celui du rattachement). */
  libelle?: string
  /** Attributs de données du déclencheur (sélecteurs de test / de style). */
  declencheurAttributs?: Record<string, string>
}>(), {
  libelle: undefined,
  declencheurAttributs: () => ({}),
})

const emit = defineEmits<{
  choisir: [binding: FigureTerritoryBinding]
}>()

const ouvert = ref(false)
const ancre = ref<HTMLElement | null>(null)

const texte = computed(() => props.libelle ?? (props.binding
  ? libelleTerritoireBinding(props.binding, props.territoires)
  : FIGURE_TERRITOIRE_MIXTE_LABEL))
const libelleCahier = computed(() => figureTerritoireCahierLabel(props.cahier?.nom))
const cahierActif = computed(() => props.binding?.kind === 'cahier')
const fixeActif = computed<string | null>(() => (props.binding?.kind === 'fixed' ? props.binding.id : null))

function basculer(event: Event): void {
  ancre.value = event.currentTarget as HTMLElement
  ouvert.value = !ouvert.value
}
function choisirCahier(): void {
  ouvert.value = false
  emit('choisir', { kind: 'cahier' })
}
function choisir(territoire: Territoire): void {
  ouvert.value = false
  emit('choisir', { kind: 'fixed', type: territoire.type, id: territoire.territoire })
}
function fermer(): void {
  ouvert.value = false
}
</script>

<template>
  <span class="toile-territoire">
    <button
      type="button"
      class="toile-bouton toile-territoire__bouton"
      aria-haspopup="menu"
      :aria-expanded="ouvert"
      :aria-label="ariaLabel"
      v-bind="declencheurAttributs"
      @click="basculer"
    >{{ texte }}</button>
    <MenuTerritoire
      v-if="ouvert"
      :territoires="territoires"
      teleporte
      :ancre="ancre"
      :libelle-cahier="libelleCahier"
      :cahier-actif="cahierActif"
      :actif="fixeActif"
      @choisir-cahier="choisirCahier"
      @choisir="choisir"
      @fermer="fermer"
    />
  </span>
</template>
