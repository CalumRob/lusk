<script setup lang="ts">
/**
 * PROTOTYPE — l'unique disposition du dialogue « Présentation » : l'organisation
 * du dialogue Données (en-tête Type + OngletsDonnees, toile plein corps en haut,
 * puis deux colonnes liste / réglages). Jetable.
 */
import { computed, ref, watch } from 'vue'

import '@/cahier/figure/toile/toile.css'
import ProtoApercuFigure from './ProtoApercuFigure.vue'
import ProtoEnteteDimensions from './ProtoEnteteDimensions.vue'
import ProtoListeChoix from './ProtoListeChoix.vue'
import ProtoReglageDetail from './ProtoReglageDetail.vue'
import {
  basculerNue,
  type ProtoMark,
  type ProtoState,
} from './presentationProtoState'
import {
  construireGroupes,
  premiereLigne,
  trouverGroupe,
  trouverLigne,
  type ProtoDimensionId,
} from './protoReglages'

const props = defineProps<{
  state: ProtoState
  mark: ProtoMark
}>()

const dimension = ref<ProtoDimensionId>('textes')
const selection = ref('el:title')
const mobileStep = ref<'list' | 'detail'>('list')

const groupes = computed(() => construireGroupes(props.state, props.mark))
const groupeActif = computed(() => trouverGroupe(groupes.value, dimension.value))
const onglets = computed(() =>
  groupes.value.map((groupe) => ({
    id: groupe.id,
    label: groupe.label,
    choix: groupe.summary,
    actif: groupe.id === dimension.value,
  })))
const selectionRow = computed(() =>
  trouverLigne(groupes.value, selection.value) ?? groupeActif.value.rows[0] ?? null)

watch(dimension, () => {
  selection.value = premiereLigne(groupeActif.value)
  mobileStep.value = 'list'
})

watch(() => props.mark, () => {
  const rows = groupes.value.flatMap((groupe) => groupe.rows)
  if (!rows.some((row) => row.id === selection.value)) {
    selection.value = premiereLigne(groupeActif.value)
  }
})

function surOnglet(id: string): void {
  dimension.value = id as ProtoDimensionId
}

function choisir(id: string): void {
  selection.value = id
  mobileStep.value = 'detail'
}

function basculer(id: string): void {
  const row = trouverLigne(groupes.value, id)
  if (!row?.toggle) return
  if (row.toggle.kind === 'nue') basculerNue(props.state, props.mark)
  else props.state[row.toggle.key] = !props.state[row.toggle.key]
}
</script>

<template>
  <div class="pp-dc pp-dc--presentation">
    <ProtoEnteteDimensions :mark="props.mark" :onglets="onglets" @select="surOnglet" />

    <div class="choix-donnees__corps pp-dc__corps">
      <section class="pp-toile toile-canvas" aria-label="Aperçu de la figure">
        <header class="pp-toile__entete toile-entete">
          <span class="choix-donnees__label pp-toile__label">APERÇU</span>
          <p class="toile-aide">Figure complète — les réglages s’appliquent en direct.</p>
        </header>
        <ProtoApercuFigure :state="props.state" :mark="props.mark" />
      </section>

      <div
        class="choix-donnees__gauche"
        :class="{ 'choix-donnees__pane--hidden-mobile': mobileStep === 'detail' }"
      >
        <ProtoListeChoix
          :groupes="[groupeActif]"
          :selected-id="selection"
          @select="choisir"
          @basculer="basculer"
        />
      </div>

      <div
        class="choix-donnees__droite"
        :class="{ 'choix-donnees__pane--hidden-mobile': mobileStep === 'list' }"
      >
        <button type="button" class="choix-donnees__back pp-back" @click="mobileStep = 'list'">
          ← {{ groupeActif.label }}
        </button>

        <div class="choix-donnees__details">
          <p class="choix-donnees__label">RÉGLAGES</p>
          <ProtoReglageDetail
            v-if="selectionRow"
            :row="selectionRow"
            :state="props.state"
            :mark="props.mark"
          />
        </div>
      </div>
    </div>
  </div>
</template>
