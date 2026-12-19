<script setup lang="ts">
/**
 * Le déclencheur de territoire et son menu, partagé par les toiles Barres et
 * Anneaux (#1581) : une seule implémentation du bouton, du `MenuTerritoire`
 * téléporté, du libellé du Cahier et de la conversion en rattachement.
 */
import { computed, ref } from 'vue'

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
  boutonClass?: string
}>(), {
  libelle: undefined,
  declencheurAttributs: () => ({}),
  boutonClass: undefined,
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
      class="toile-territoire__bouton"
      :class="boutonClass"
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

<style scoped>
.toile-territoire { position: relative; display: inline-flex; align-items: center; min-width: 0; max-width: 100%; flex: 0 1 auto; }
.toile-territoire__bouton { max-width: 14rem; min-height: 1.8rem; padding: 0 0.4rem; border: 1px solid color-mix(in srgb, var(--cahier-default) 25%, transparent); background: transparent; color: inherit; font: 400 0.8rem/1.2 var(--font-body); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (max-width: 760px) {
  .toile-territoire { flex: 1 1 9rem; }
  .toile-territoire__bouton { width: 100%; max-width: 100%; text-align: left; }
}
</style>
